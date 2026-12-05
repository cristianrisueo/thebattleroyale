"use client";

// Game store (zustand) + the runner that drives a Match in real time.
// The Match is mutable and lives outside React; the store holds view
// snapshots refreshed ~10×/s plus discrete UI state (toasts, PA banner, phase).

import { create } from "zustand";
import { GAME, formatClock, worldClock } from "@/config/game";
import { ROSTER, ROSTER_BY_ID, classLabel, displayName, resolveText } from "@/config/roster";
import { WEAPONS } from "@/config/weapons";
import { LAB_EFFORT, catalogModels } from "@/config/models";
import type { GameEvent, ZoneReason } from "@/engine/events";
import { HeuristicController } from "@/engine/heuristics";
import { Match, type Controller, type MatchOptions } from "@/engine/match";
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
import type { AnnouncementView, HudView, MatchSettings, MatchStats, StudentView, ToastMsg, ToastView, ZoneView } from "./view";

/** The activation time as the engine's PA template writes it (rounded m:ss, src/engine/match.ts clockLabel). */
function paClock(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * What the runner, the renderer, the audio director and the lab read of a live
 * match: a local Match, or the main-thread mirror of a match running in a Web
 * Worker (src/store/session.ts).
 */
export type LiveMatch = Pick<
  Match,
  | "seed"
  | "aiEnabled"
  | "students"
  | "byId"
  | "zones"
  | "events"
  | "t"
  | "ended"
  | "winnerId"
  | "endReason"
  | "departureOrder"
  | "assignment"
  | "phase"
  | "onEvent"
  | "get"
  | "aliveCount"
  | "nextZone"
  | "school"
  | "alliancePairs"
  | "visionRadius"
  | "modelOf"
  | "replaceLatestAnnouncementText"
>;

/** Controls of a match running elsewhere (a Web Worker): the runner forwards its loop state. */
export interface RemoteIsland {
  start(): void;
  stop(): void;
  setPaused(paused: boolean): void;
  setSpeed(speed: number): void;
  seek(ms: number): void;
  replaceAnnouncementText(text: string): void;
}

/** A runner bound to one island of a two-island session (src/store/session.ts). */
export interface IslandBinding {
  island: 1 | 2;
  match: LiveMatch;
  remote: RemoteIsland | null;
  /** A local Match (main-thread fallback when workers are unavailable). */
  local?: Match;
}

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
  readonly match: LiveMatch;
  /** The Match this runner advances itself (null when it runs in a worker). */
  private readonly local: Match | null;
  /** The worker running this match, if any. */
  readonly remote: RemoteIsland | null;
  /** Island of a two-island session (null for a single battle). */
  readonly island: 1 | 2 | null;
  /**
   * The primary runner feeds the useGame store (HUD, toasts, PA banner, end
   * screen) and is `runtime.runner`, so PA and sound follow it. Scene effects play
   * on whichever runner has a scene attached.
   */
  primary = true;
  /** Session hooks: whether every island has ended, the session's total cost, called once this island ended. */
  allEnded: () => boolean = () => true;
  sessionCost: (() => number) | null = null;
  onEnded: ((r: GameRunner) => void) | null = null;
  /** The other islands of the session: they follow the primary's speed, pause and seek. */
  siblings: GameRunner[] = [];
  private endShown = false;
  private started = false;
  private sentSpeed = 1;
  private sentPaused = false;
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

  /**
   * `binding`: one island of a two-island session, or `{ local }`: a single
   * battle on a Match built elsewhere (replay mode: src/engine/replay.ts).
   */
  constructor(settings: MatchSettings, controller?: Controller, binding?: IslandBinding | { local: Match }) {
    this.settings = settings;
    this.stats = emptyStats(settings.estimate);
    const island = binding && "island" in binding ? binding : null;
    this.island = island?.island ?? null;
    this.remote = island?.remote ?? null;
    if (island) {
      this.match = island.match;
      this.local = island.local ?? null;
    } else {
      const local = binding?.local ?? new Match(matchOptions(settings));
      local.controller = controller ?? local.controller ?? new HeuristicController();
      this.match = local;
      this.local = local;
    }
    this.log = new MatchLog();
    // match_start is emitted in the Match constructor, before any listener.
    for (const e of this.match.events) this.log.ingest(e);
    this.off = this.match.onEvent((e) => this.onEvent(e));
  }

  name(id: StudentId) {
    return displayName(id);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.last = performance.now();
    this.remote?.start();
    // The opening sequence starts runtime.runner: the session's other island starts with it.
    for (const r of this.siblings) r.start();
    const loop = (ts: number) => {
      const dt = Math.min(ts - this.last, 100);
      this.last = ts;
      // Islands of a session follow the primary's dev controls.
      const lead = this.primary ? this : (this.siblings.find((r) => r.primary) ?? this);
      const speed = lead.speed, paused = lead.paused;
      if (this.local && !this.remote) {
        if (!paused && !this.local.ended) this.local.advance(dt * speed, 200);
      } else if (this.remote) {
        // The worker keeps time; forward the dev controls when they change.
        if (speed !== this.sentSpeed) this.remote.setSpeed((this.sentSpeed = speed));
        if (paused !== this.sentPaused) this.remote.setPaused((this.sentPaused = paused));
      }
      if (this.primary && (ts - this.lastSnap > 100 || this.match.ended)) {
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
    this.remote?.stop();
    this.onStop?.();
  }

  /** Dev/shots helper: jump the simulation forward to a match time. */
  seek(ms: number, alone = false) {
    if (this.remote) this.remote.seek(ms);
    else if (this.local) while (!this.local.ended && this.local.t < ms) this.local.advance(GAME.TICK_MS, 1);
    if (!alone) for (const r of this.siblings) r.seek(ms, true);
    if (this.primary) this.snapshot();
  }

  /** Make this runner the one the store, PA and sound follow (two-island sessions). */
  setPrimary(primary: boolean) {
    if (this.primary === primary) return;
    this.primary = primary;
    if (!primary) return;
    const m = this.match;
    useGame.setState({
      toasts: [],
      announcement: null,
      eventTail: m.events.slice(-300),
      winnerId: m.ended ? m.winnerId : null,
    });
    this.snapshot();
  }

  /** The end screen, once (two-island sessions wait until both islands ended). */
  showEnd() {
    if (this.endShown || !this.primary) return;
    this.endShown = true;
    this.snapshot();
    useGame.setState({ phase: "ended", stats: { ...this.stats }, selectedId: null, winnerId: this.match.winnerId });
  }

  setDegraded(d: HudView["degraded"]) {
    this.degraded = d;
  }

  /** The collar-death toast that simultaneous deaths join (see the death case). */
  private deathGroup: { key: string; t: number; names: string[]; ids: StudentId[]; toastId: number } | null = null;
  /** For the PA view: the zones the next announcement names, and how many came before. */
  private lastZones: { activatesAt: number; reason: ZoneReason } | null = null;
  private announcements = 0;
  private deaths = 0;
  /** The PA view on screen, so match_end (and a late LLM rewrite) can complete it. */
  private paView: AnnouncementView | null = null;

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
    const primary = this.primary;
    const store = useGame.getState();
    this.log.ingest(e);
    // PA template facts, tracked on every island (the view may switch to it later).
    let paFacts: Pick<AnnouncementView, "dead" | "sectors" | "atLabel" | "first" | "reason" | "remaining"> | null = null;
    if (e.type === "death") this.deaths++;
    else if (e.type === "zone_announced") this.lastZones = { activatesAt: e.activatesAt, reason: e.reason };
    else if (e.type === "announcement") {
      const z = e.sectors.length ? this.lastZones : null;
      paFacts = {
        dead: [...e.dead],
        sectors: [...e.sectors],
        atLabel: z ? paClock(z.activatesAt) : null,
        first: this.announcements++ === 0,
        reason: z?.reason ?? null,
        // From the events: a worker island's mirrored students can lag behind its events.
        remaining: this.match.students.length - this.deaths,
      };
      this.log.setAnnouncementFacts(e.seq, paFacts);
    }
    if (!primary) {
      // Not the island on view: stats and scene effects (if it has a scene) only; no store, toasts, PA.
      this.onHiddenEvent(e, sc);
      return;
    }
    const tail = store.eventTail.length > 400 ? store.eventTail.slice(-300) : store.eventTail.slice();
    tail.push(e);
    const patch: Partial<GameStore> = { eventTail: tail };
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
            g.ids.push(e.id);
            const n = g.names.length;
            const title = e.cause === "zone" ? `${n} students — collar detonated in forbidden zone ${e.sector}` : `${n} students — collars detonated at the time limit`;
            const detail = n <= 3 ? g.names.join(" · ") : `${g.names.slice(0, 3).join(" · ")} and ${n - 3} more`;
            const msg: ToastMsg = e.cause === "zone" ? { kind: "collarZone", ids: [...g.ids], sector: e.sector } : { kind: "collarTime", ids: [...g.ids] };
            const list = (patch.toasts ?? store.toasts).map((x) => (x.id === g.toastId ? { ...x, title, detail, msg } : x));
            patch.toasts = list;
            break;
          }
          this.deathGroup = { key, t: e.t, names: [this.name(e.id)], ids: [e.id], toastId: toastId };
        }
        const t: ToastView =
          e.cause === "combat"
            ? { id: toastId++, kind: "combat", title: `${nm} — eliminated`, detail: e.killerId ? `${classLabel(e.killerId)} ${this.name(e.killerId)} · ${WEAPONS[e.weapon ?? "fists"].name}` : "", atMs: e.t, msg: { kind: "eliminated", id: e.id, killerId: e.killerId, weapon: e.killerId ? (e.weapon ?? "fists") : undefined } }
            : e.cause === "zone"
              ? { id: toastId++, kind: "collar", title: `Collar detonated — forbidden zone ${e.sector}`, detail: nm, atMs: e.t, msg: { kind: "collarZone", ids: [e.id], sector: e.sector } }
              : { id: toastId++, kind: "collar", title: `Collar detonated — time limit`, detail: nm, atMs: e.t, msg: { kind: "collarTime", ids: [e.id] } };
        patch.toasts = [...store.toasts, t].slice(-3);
        const tid = t.id;
        setTimeout(() => useGame.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== tid) })), 5200);
        break;
      }
      case "zone_announced": {
        if (e.reason === "school") break;
        const t: ToastView = {
          id: toastId++,
          kind: "zone",
          title: `Forbidden zone${e.sectors.length > 1 ? "s" : ""} announced`,
          detail: `${e.sectors.join(" · ")} at ${formatClock(e.activatesAt)}`,
          atMs: e.t,
          msg: { kind: "zoneAnnounced", sectors: [...e.sectors], activatesAt: e.activatesAt },
        };
        patch.toasts = [...(patch.toasts ?? store.toasts), t].slice(-3);
        const tid = t.id;
        setTimeout(() => useGame.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== tid) })), 4200);
        break;
      }
      case "announcement": {
        const id = annId++;
        const view: AnnouncementView = { id, atMs: e.t, speaker: e.speaker, text: e.text, source: e.source, ...paFacts, end: null };
        this.paView = view;
        const show = (text: string, source: "llm" | "template") => {
          this.log.setAnnouncementText(e.seq, text, source);
          // Keep what match_end may have added meanwhile.
          const v = this.paView?.id === id ? this.paView : view;
          this.paView = { ...v, text, source };
          useGame.setState({ announcement: this.paView, logVersion: this.log.version });
        };
        if (!this.announcer) {
          patch.announcement = view;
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
        // The closing announcement went out in the same step, just before.
        if (this.paView && this.paView.atMs === e.t && !this.paView.sectors?.length) {
          this.paView = { ...this.paView, end: { winnerId: e.winnerId, reason: e.reason } };
          if (store.announcement?.id === this.paView.id || patch.announcement?.id === this.paView.id) patch.announcement = this.paView;
        }
        // Final beat: effects slow to 0.3× and the camera settles on the winner.
        sc?.finale(e.winnerId, 2400);
        // Let the final death and announcement land before the end screen.
        setTimeout(() => {
          this.onEnded?.(this);
          if (this.allEnded()) this.showEnd();
          else if (this.primary) this.snapshot();
        }, 2600);
        break;
    }
    useGame.setState(patch);
  }

  /** Events of an island that is not on view. */
  private onHiddenEvent(e: GameEvent, sc: IslandScene | null) {
    switch (e.type) {
      case "decision":
        this.stats.decisions++;
        this.stats.byOutcome[e.outcome] = (this.stats.byOutcome[e.outcome] ?? 0) + 1;
        if (e.outcome === "zone_override") this.stats.overrides++;
        break;
      case "refusal":
        this.stats.refusals++;
        break;
      case "attack":
        if (sc) sc.attack(this.match.get(e.id), this.match.get(e.targetId), attackStyle(e.weapon), e.hit);
        break;
      case "death":
        sc?.deathFlash(e.x, e.y, { big: false, collar: e.cause !== "combat", delay: 0 });
        break;
      case "match_end":
        this.stats.durationMs = e.durationMs;
        sc?.finale(e.winnerId, 2400);
        setTimeout(() => {
          this.onEnded?.(this);
          if (this.allEnded()) this.showEnd();
        }, 2600);
        break;
    }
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
      costUsd: this.sessionCost ? this.sessionCost() : this.stats.costUsd,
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
export function studentViewsOf(m: LiveMatch): StudentView[] {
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

/** Match options for a settings object (a single battle, or one island of a session). */
export function matchOptions(settings: MatchSettings, island?: 1 | 2): MatchOptions {
  const models = matchModels(settings);
  return {
    seed: settings.seed,
    aiEnabled: settings.aiEnabled,
    model: models.length === 1 ? models[0] : null,
    effort: models.length ? (settings.models ? LAB_EFFORT : (settings.effort ?? LAB_EFFORT)) : settings.effort,
    models: models.length ? models : null,
    island: island ?? settings.island,
  };
}

/**
 * The models a match runs (catalog only, 1–4, wheel order): `settings.models`,
 * else the legacy single `model` (AI only). Empty for legacy bot matches.
 */
export function matchModels(settings: MatchSettings): string[] {
  // Explicit `models` count in bot sessions too (assignment recorded, bots decide); a legacy `model` only with AI.
  if (settings.models?.length) return catalogModels(settings.models);
  if (!settings.aiEnabled) return [];
  return catalogModels(settings.model ? [settings.model] : []);
}

// Scripts hook (scripts/perf.ts, like `window.__br` in Game.tsx): load the session
// module on demand to start a two-island session without UI. Lazy, so the
// session code stays out of the page until something asks for it.
if (typeof window !== "undefined") {
  (window as unknown as { __brSession?: () => Promise<typeof import("./session")> }).__brSession = () => import("./session");
}

/** The single live runner (module scope, outside React). */
export const runtime: { runner: GameRunner | null } = { runner: null };

export function startMatch(settings: MatchSettings, controller?: Controller): GameRunner {
  runtime.runner?.stop();
  const runner = new GameRunner(settings, controller);
  installRunner(runner, settings);
  return runner;
}

/** Make `runner` the live one and reset the store for a new match (single battle or session). */
export function installRunner(runner: GameRunner, settings: MatchSettings): void {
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
}
