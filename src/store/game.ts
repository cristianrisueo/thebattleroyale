"use client";

// Game store (zustand) + the runner that drives a Match in real time.
// The Match is mutable and lives outside React; the store holds view
// snapshots refreshed ~10×/s plus discrete UI state (toasts, PA banner, phase).

import { create } from "zustand";
import { GAME, formatClock, worldClock } from "@/config/game";
import { ROSTER, ROSTER_BY_ID, classLabel, displayName, resolveText } from "@/config/roster";
import { WEAPONS } from "@/config/weapons";
import { LAB_EFFORT, catalogModels } from "@/config/models";
import type { GameEvent } from "@/engine/events";
import { HeuristicController } from "@/engine/heuristics";
import { Match, type Controller } from "@/engine/match";
import { sectorAt } from "@/engine/map";
import type { StudentId } from "@/engine/types";
import type { IslandScene, SceneState } from "@/render/scene";
import { MatchLog } from "./log";
import type { WeaponId } from "@/config/weapons";

/** Map a weapon to its on-map attack effect. */
function attackStyle(w: WeaponId): "pistol" | "smg" | "shotgun" | "crossbow" | "thrown" | "melee" {
  const W = WEAPONS[w];
  if (W.category === "thrown") return "thrown";
  if (W.category !== "firearm") return "melee";
  if (W.icon === "smg") return "smg";
  if (W.icon === "shotgun") return "shotgun";
  if (W.icon === "crossbow") return "crossbow";
  return "pistol";
}
import type { AnnouncementView, HudView, MatchSettings, MatchStats, StudentView, ToastView, ZoneView } from "./view";

export type Phase = "pregame" | "opening" | "playing" | "ended";

export interface GameStore {
  phase: Phase;
  settings: MatchSettings | null;
  hud: HudView | null;
  students: StudentView[];
  zones: ZoneView[];
  toasts: ToastView[];
  announcement: AnnouncementView | null;
  selectedId: StudentId | null;
  stats: MatchStats | null;
  winnerId: StudentId | null;
  devOpen: boolean;
  eventTail: GameEvent[];
  /** Bumped when the runner's MatchLog changes (Program Log, dossier activity). */
  logVersion: number;
  /** End screen dismissed to review the board (log + dossiers). */
  reviewing: boolean;
  set: (p: Partial<GameStore>) => void;
}

export const useGame = create<GameStore>((set) => ({
  phase: "pregame",
  settings: null,
  hud: null,
  students: [],
  zones: [],
  toasts: [],
  announcement: null,
  selectedId: null,
  stats: null,
  winnerId: null,
  devOpen: false,
  eventTail: [],
  logVersion: 0,
  reviewing: false,
  set: (p) => set(p),
}));

let toastId = 1;
let runnerSeq = 0;
let annId = 1;

function emptyStats(estimate: MatchSettings["estimate"]): MatchStats {
  return { durationMs: 0, decisions: 0, byOutcome: {}, refusals: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0, estimate, scheduler: null, overrides: 0 };
}

/** Drives one match: real-time loop, snapshots, effects, toasts. */
export class GameRunner {
  /** Unique per runner (each match, each rerun). */
  readonly id = ++runnerSeq;
  readonly match: Match;
  readonly settings: MatchSettings;
  /** Program Log + per-student activity, derived from the event stream. */
  readonly log: MatchLog;
  scene: IslandScene | null = null;
  speed = 1;
  paused = false;
  stats: MatchStats;
  private raf = 0;
  private last = 0;
  private lastSnap = 0;
  private departing: { id: StudentId; until: number } | null = null;
  private timeDeaths = 0;
  private degraded: HudView["degraded"] = null;
  private spendCapReached = false;
  private off: () => void;
  /** AI mode: rewrites each PA announcement before it is shown (resolves to null to keep the template). */
  announcer: ((e: Extract<GameEvent, { type: "announcement" }>) => Promise<string | null>) | null = null;
  onStop: (() => void) | null = null;

  constructor(settings: MatchSettings, controller?: Controller) {
    this.settings = settings;
    this.stats = emptyStats(settings.estimate);
    const models = matchModels(settings);
    this.match = new Match({
      seed: settings.seed,
      aiEnabled: settings.aiEnabled,
      model: models.length === 1 ? models[0] : null,
      effort: models.length ? (settings.models ? LAB_EFFORT : (settings.effort ?? LAB_EFFORT)) : settings.effort,
      models: models.length ? models : null,
      island: settings.island,
    });
    this.match.controller = controller ?? new HeuristicController();
    this.log = new MatchLog();
    // match_start is emitted in the Match constructor, before any listener.
    for (const e of this.match.events) this.log.ingest(e);
    this.off = this.match.onEvent((e) => this.onEvent(e));
  }

  name(id: StudentId) {
    return displayName(id);
  }

  start() {
    this.last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(ts - this.last, 100);
      this.last = ts;
      if (!this.paused && !this.match.ended) this.match.advance(dt * this.speed, 200);
      if (ts - this.lastSnap > 100 || this.match.ended) {
        this.lastSnap = ts;
        this.snapshot();
      }
      if (!this.match.ended) this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.off();
    this.onStop?.();
  }

  /** Dev/shots helper: jump the simulation forward to a match time. */
  seek(ms: number) {
    while (!this.match.ended && this.match.t < ms) this.match.advance(GAME.TICK_MS, 1);
    this.snapshot();
  }

  setDegraded(d: HudView["degraded"]) {
    this.degraded = d;
  }

  /** The collar-death toast that simultaneous deaths join (see the death case). */
  private deathGroup: { key: string; t: number; names: string[]; toastId: number } | null = null;

  setSpendCapReached(v: boolean) {
    this.spendCapReached = v;
  }

  /** Called by the LLM controller whenever its effective concurrency changes. */
  setConcurrency(st: NonNullable<MatchStats["scheduler"]>) {
    this.stats.scheduler = { ...st };
  }

  /** Called by the LLM controller to account for each decision's cost. */
  addUsage(u: { input: number; output: number; cacheRead: number; cacheWrite: number }, cost: number) {
    this.stats.tokens.input += u.input;
    this.stats.tokens.output += u.output;
    this.stats.tokens.cacheRead += u.cacheRead;
    this.stats.tokens.cacheWrite += u.cacheWrite;
    this.stats.costUsd += cost;
  }

  // ───────── Events → effects, toasts, banner ─────────

  private onEvent(e: GameEvent) {
    const sc = this.scene;
    const store = useGame.getState();
    const tail = store.eventTail.length > 400 ? store.eventTail.slice(-300) : store.eventTail.slice();
    tail.push(e);
    const patch: Partial<GameStore> = { eventTail: tail };
    this.log.ingest(e);
    switch (e.type) {
      case "decision":
        this.stats.decisions++;
        this.stats.byOutcome[e.outcome] = (this.stats.byOutcome[e.outcome] ?? 0) + 1;
        if (e.outcome === "zone_override") this.stats.overrides++;
        break;
      case "refusal":
        this.stats.refusals++;
        break;
      case "depart":
        this.departing = { id: e.id, until: e.t + 700 };
        sc?.depart();
        break;
      case "attack": {
        const a = this.match.get(e.id), b = this.match.get(e.targetId);
        sc?.attack(a, b, attackStyle(e.weapon), e.hit);
        break;
      }
      case "betrayal":
        sc?.betrayal(e.id, e.targetId);
        break;
      case "say":
        sc?.speech(e.id);
        break;
      case "alliance_declined":
        sc?.declined(e.id, e.targetId);
        break;
      case "zone_active":
        for (const s of e.sectors) sc?.sectorFlash(s);
        break;
      case "death": {
        {
          const left = this.match.students.filter((x) => x.alive).length;
          // the collar sweep at the time limit detonates everyone at once: stagger the marks
          const delay = e.cause === "collar" ? (this.timeDeaths++ % 12) * 140 : 0;
          sc?.deathFlash(e.x, e.y, { big: e.cause !== "collar" && (left <= 3 || e.id === store.selectedId), collar: e.cause !== "combat", delay });
        }
        const nm = `${classLabel(e.id)} ${this.name(e.id)}`;
        // Simultaneous collar deaths (same cause and sector, within 1 s): one toast, like the log.
        if (e.cause !== "combat") {
          const key = e.cause === "zone" ? `zone:${e.sector}` : "collar";
          const g = this.deathGroup;
          if (g && g.key === key && e.t - g.t <= 1000) {
            g.t = e.t;
            g.names.push(this.name(e.id));
            const n = g.names.length;
            const title = e.cause === "zone" ? `${n} students — collar detonated in forbidden zone ${e.sector}` : `${n} students — collars detonated at the time limit`;
            const detail = n <= 3 ? g.names.join(" · ") : `${g.names.slice(0, 3).join(" · ")} and ${n - 3} more`;
            const list = (patch.toasts ?? store.toasts).map((x) => (x.id === g.toastId ? { ...x, title, detail } : x));
            patch.toasts = list;
            break;
          }
          this.deathGroup = { key, t: e.t, names: [this.name(e.id)], toastId: toastId };
        }
        const t: ToastView =
          e.cause === "combat"
            ? { id: toastId++, kind: "combat", title: `${nm} — eliminated`, detail: e.killerId ? `${classLabel(e.killerId)} ${this.name(e.killerId)} · ${WEAPONS[e.weapon ?? "fists"].name}` : "", atMs: e.t }
            : e.cause === "zone"
              ? { id: toastId++, kind: "collar", title: `Collar detonated — forbidden zone ${e.sector}`, detail: nm, atMs: e.t }
              : { id: toastId++, kind: "collar", title: `Collar detonated — time limit`, detail: nm, atMs: e.t };
        patch.toasts = [...store.toasts, t].slice(-3);
        const tid = t.id;
        setTimeout(() => useGame.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== tid) })), 5200);
        break;
      }
      case "zone_announced": {
        if (e.reason === "school") break;
        const t: ToastView = { id: toastId++, kind: "zone", title: `Forbidden zone${e.sectors.length > 1 ? "s" : ""} announced`, detail: `${e.sectors.join(" · ")} at ${formatClock(e.activatesAt)}`, atMs: e.t };
        patch.toasts = [...(patch.toasts ?? store.toasts), t].slice(-3);
        const tid = t.id;
        setTimeout(() => useGame.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== tid) })), 4200);
        break;
      }
      case "announcement": {
        const id = annId++;
        const show = (text: string, source: "llm" | "template") => {
          this.log.setAnnouncementText(e.seq, text, source);
          useGame.setState({ announcement: { id, atMs: e.t, speaker: e.speaker, text, source }, logVersion: this.log.version });
        };
        if (!this.announcer) {
          patch.announcement = { id, atMs: e.t, speaker: e.speaker, text: e.text, source: e.source };
          break;
        }
        // Hold the banner briefly for the rewrite; fall back to the template.
        let done = false;
        const fallback = setTimeout(() => {
          if (!done) {
            done = true;
            show(e.text, "template");
          }
        }, 3500);
        this.announcer(e)
          .then((text) => {
            if (done) return;
            done = true;
            clearTimeout(fallback);
            if (text) this.match.replaceLatestAnnouncementText(text);
            show(text ?? e.text, text ? "llm" : "template");
          })
          .catch(() => undefined);
        break;
      }
      case "match_end":
        this.stats.durationMs = e.durationMs;
        patch.winnerId = e.winnerId;
        // Final beat: effects slow to 0.3× and the camera settles on the winner.
        sc?.finale(e.winnerId, 2400);
        // Let the final death and announcement land before the end screen.
        setTimeout(() => {
          this.snapshot();
          useGame.setState({ phase: "ended", stats: { ...this.stats }, selectedId: null });
        }, 2600);
        break;
    }
    useGame.setState(patch);
  }

  // ───────── Snapshots ─────────

  studentViews(): StudentView[] {
    return studentViewsOf(this.match);
  }

  /** Flash a sector on the map (clicked sector codes). */
  highlightSector(sector: string) {
    this.scene?.highlightSector(sector);
  }

  hud(): HudView {
    const m = this.match;
    const wc = worldClock(m.t);
    return {
      matchMs: m.t,
      totalMs: GAME.MATCH_MS,
      remaining: m.aliveCount(),
      total: ROSTER.length,
      worldClock: wc.label,
      dayFrac: wc.dayFrac,
      nextZone: m.nextZone(),
      school: m.school(),
      departing: this.departing && m.t < this.departing.until ? this.departing.id : null,
      costUsd: this.stats.costUsd,
      spendCapReached: this.spendCapReached,
      degraded: this.degraded,
      phase: m.phase,
    };
  }

  snapshot() {
    const m = this.match;
    const zones: ZoneView[] = [...m.zones.values()].map((z) => ({ sector: z.sector, state: z.state, activatesAtMs: z.activatesAt }));
    useGame.setState({ students: this.studentViews(), hud: this.hud(), zones, logVersion: this.log.version });
  }

  sceneState(selectedId: StudentId | null): SceneState {
    const m = this.match;
    const sel = selectedId ? m.byId.get(selectedId) : undefined;
    return {
      students: m.students.map((s) => ({ id: s.id, x: s.x, y: s.y, alive: s.alive, departed: s.departed, beeping: s.collar === "beeping", hiding: s.hiding, hp: s.hp, tag: displayName(s.id).split(" ").pop()!.toUpperCase() })),
      zones: [...m.zones.values()].map((z) => ({ sector: z.sector, state: z.state, activatesAtMs: z.activatesAt })),
      proposals: m.students.filter((s) => s.alive).flatMap((s) => s.proposals.map((p) => [p.fromId, s.id] as [string, string])),
      matchMs: m.t,
      // Long lines between far-apart allies read as noise; keep nearby pairs and the selected student's.
      alliances: m.alliancePairs().filter(([a, b]) => {
        const sa = m.get(a), sb = m.get(b);
        return a === sel?.id || b === sel?.id || Math.hypot(sa.x - sb.x, sa.y - sb.y) < 140;
      }),
      deaths: m.students.filter((s) => !s.alive && s.departed).map((s) => ({ id: s.id, x: s.x, y: s.y, cause: s.cause, atMs: s.deathMs, weapon: s.bodyWeapon && s.bodyWeapon !== "fists" ? s.bodyWeapon : null })),
      dayFrac: worldClock(m.t).dayFrac,
      selectedId: sel ? sel.id : null,
      hoverId: null,
      intent: sel && sel.alive && sel.intent.kind !== "wait" && sel.intent.kind !== "hide" ? { x: sel.intent.x, y: sel.intent.y, attack: sel.intent.kind === "attack" } : null,
      visionRadius: sel && sel.alive ? m.visionRadius(sel) : 0,
    };
  }
}

/** View models for every student of a match (live runner and playground). */
export function studentViewsOf(m: Match): StudentView[] {
  return m.students.map((s) => {
    const r = ROSTER_BY_ID[s.id];
    const name = displayName(s.id);
    return {
      id: s.id,
      number: s.number,
      gender: s.gender,
      name,
      tags: r.tags,
      pitch: resolveText(r.pitch),
      archetype: r.archetype,
      weaponId: s.weapon,
      issuedWeaponId: s.issuedWeapon,
      loots: s.loots.map((l) => ({ weaponId: l.weapon, droppedId: l.dropped, fromId: l.fromId })),
      lootedBy: s.lootedBy.map((l) => ({ id: l.id, weaponId: l.weapon })),
      hp: Math.max(0, s.hp),
      kills: s.kills,
      allies: [...s.allies],
      alive: s.alive,
      departed: s.departed,
      cause: s.cause,
      killedBy: s.killedBy,
      killedWith: s.killedWith,
      deathSector: s.deathSector,
      deathMs: s.deathMs,
      sector: sectorAt(s.x, s.y).name,
      x: s.x,
      y: s.y,
      collar: s.collar,
      hiding: s.hiding,
      intent: s.alive && s.intent.kind !== "wait" ? { x: s.intent.x, y: s.intent.y, label: s.intent.label } : s.alive ? { x: s.x, y: s.y, label: s.intent.label } : undefined,
      lastSaid: s.lastSaid ?? undefined,
      thought: s.thought ?? undefined,
      decisions: s.decisions,
      pending: s.pending,
    };
  });
}

/**
 * The models a match runs (catalog only, 1–4, wheel order): `settings.models`,
 * else the legacy single `model`. Empty for bot matches.
 */
export function matchModels(settings: MatchSettings): string[] {
  if (!settings.aiEnabled) return [];
  return catalogModels(settings.models?.length ? settings.models : settings.model ? [settings.model] : []);
}

/** The single live runner (module scope, outside React). */
export const runtime: { runner: GameRunner | null } = { runner: null };

export function startMatch(settings: MatchSettings, controller?: Controller): GameRunner {
  runtime.runner?.stop();
  const runner = new GameRunner(settings, controller);
  runtime.runner = runner;
  useGame.setState({
    settings,
    phase: "opening",
    toasts: [],
    announcement: null,
    selectedId: null,
    stats: null,
    winnerId: null,
    reviewing: false,
    eventTail: runner.match.events.slice(),
    logVersion: runner.log.version,
  });
  runner.snapshot();
  return runner;
}
