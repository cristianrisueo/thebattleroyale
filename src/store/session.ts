"use client";

// Sessions: one battle of 42 with 1 or 2 models, two battles at once with 3 or
// 4 (LAB-SPEC, Two islands in parallel).
//
// - Single battle: exactly today's path (startMatch in src/store/game.ts, the
//   Match on the main thread).
// - Two islands: each battle runs in its own Web Worker (src/engine/worker.ts,
//   bundled to /workers/match.js). The main thread keeps a MatchMirror per
//   island, fed by the worker's frames (new events + a snapshot), and a
//   GameRunner per island on top of it. The island on view is the primary
//   runner: it is `runtime.runner`, feeds the useGame store, and the PA and the
//   sound follow it. The other island only updates its own log, stats and the
//   counters of what you are missing; in the Both view the UI attaches a second
//   scene to it and its effects play there.
// - Shared by both islands: seed, island map, weapons, exit order, duration.
//   Island 2 rotates the model assignment (src/engine/assignment.ts) and draws its
//   backup bots from its own stream, so the two battles go their own way.
// - The session ends when both islands end; both logs are saved as one session
//   (`sessionInput`, the format of src/archive/format.ts).
// - Falls back to running the island on the main thread when the worker cannot
//   start (no Worker support, or the bundle failed to load).

import { create } from "zustand";
import { GAME } from "@/config/game";
import { PROFILE_VERSION } from "@/config/profiles";
import { LLMController } from "@/agents/controller";
import { makeClient, type ProviderKeys } from "@/agents/client";
import { rewriteAnnouncement } from "@/agents/announcer";
import type { GameEvent } from "@/engine/events";
import { Match, type StudentState, type ZoneState } from "@/engine/match";
import { SCHOOL } from "@/engine/map";
import type { Assignment } from "@/engine/assignment";
import type { StudentId } from "@/engine/types";
import { IslandHost, emptyHostStats, snapshotOf, type FromWorker, type IslandFrame, type IslandInit, type IslandSnapshot, type ToWorker } from "@/engine/worker";
import { GameRunner, installRunner, matchModels, matchOptions, runtime, type LiveMatch, type RemoteIsland } from "./game";
import type { MatchSettings } from "./view";
import type { ArchiveSession } from "@/archive/schema";
import { createReplay, replayOptions } from "@/engine/replay";

/** Sessions with this many models or more run two islands. */
export const TWO_ISLANDS_FROM = 3;

export type IslandView = 1 | 2 | "both";

// ───────── Mirror ─────────

/** Main-thread mirror of a match running in a worker: what the runner, renderer, audio and lab read. */
export class MatchMirror implements LiveMatch {
  readonly seed: string;
  readonly aiEnabled: boolean;
  readonly students: StudentState[];
  readonly byId: Map<StudentId, StudentState>;
  readonly zones = new Map<string, ZoneState>();
  readonly events: GameEvent[] = [];
  readonly departureOrder: StudentId[];
  readonly assignment: Assignment | null;
  t = 0;
  ended = false;
  winnerId: StudentId | null = null;
  endReason: "winner" | "collars" | "all_dead" | null = null;
  private _phase: "departure" | "play" | "ended" = "departure";
  private vision = new Map<StudentId, number>();
  private listeners: ((e: GameEvent) => void)[] = [];
  private latestAnnouncement: string | null = null;
  /** Cost and scheduler figures from the island's controller. */
  stats = emptyHostStats();

  /** Built from a local Match constructed with the same options: identical match_start and opening state. */
  constructor(origin: Match) {
    this.seed = origin.seed;
    this.aiEnabled = origin.aiEnabled;
    this.departureOrder = origin.departureOrder.slice();
    this.assignment = origin.assignment;
    this.students = origin.students.map((s) => ({
      ...s,
      allies: new Set<StudentId>(),
      seen: new Set<StudentId>(),
      lastSeenAt: new Map<StudentId, number>(),
      grudges: new Set<StudentId>(),
      intent: { ...s.intent },
      memory: [],
      inbox: [],
      proposals: [],
      loots: [],
      lootedBy: [],
    }));
    this.byId = new Map(this.students.map((s) => [s.id, s]));
    this.apply({ events: origin.events.slice(), snap: snapshotOf(origin, emptyHostStats()) });
  }

  get phase() {
    return this._phase;
  }

  /** Apply a frame: state first (effects read positions), then the new events in order. */
  apply(f: IslandFrame) {
    this.applySnap(f.snap);
    for (const e of f.events) {
      if (e.seq < this.events.length) continue; // already have it (the worker resends match_start)
      this.events.push(e);
      if (e.type === "announcement") this.latestAnnouncement = e.text;
      for (const l of this.listeners) l(e);
    }
  }

  private applySnap(sn: IslandSnapshot) {
    this.t = sn.t;
    this.ended = sn.ended;
    this.winnerId = sn.winnerId;
    this.endReason = sn.endReason;
    this._phase = sn.phase;
    this.stats = sn.stats;
    this.zones.clear();
    for (const z of sn.zones) this.zones.set(z.sector, z);
    for (const p of sn.students) {
      const s = this.byId.get(p.id);
      if (!s) continue;
      s.x = p.x;
      s.y = p.y;
      s.hp = p.hp;
      s.alive = p.alive;
      s.departed = p.departed;
      s.leftSchool = p.leftSchool;
      s.hiding = p.hiding;
      s.collar = p.collar;
      s.weapon = p.weapon;
      s.kills = p.kills;
      s.allies = new Set(p.allies);
      s.intent = p.intent;
      s.thought = p.thought;
      s.lastSaid = p.lastSaid;
      s.decisions = p.decisions;
      s.pending = p.pending;
      s.stunnedUntil = p.stunnedUntil;
      s.cooldownUntil = p.cooldownUntil;
      s.bodyWeapon = p.bodyWeapon;
      s.loots = p.loots;
      s.lootedBy = p.lootedBy;
      s.proposals = p.proposals;
      s.cause = p.cause;
      s.killedBy = p.killedBy;
      s.killedWith = p.killedWith;
      s.deathMs = p.deathMs;
      s.deathSector = p.deathSector;
      this.vision.set(p.id, p.vision);
    }
  }

  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  get(id: StudentId): StudentState {
    const s = this.byId.get(id);
    if (!s) throw new Error(`unknown student ${id}`);
    return s;
  }

  aliveCount(): number {
    let n = 0;
    for (const s of this.students) if (s.alive) n++;
    return n;
  }

  nextZone(): { sector: string; inMs: number } | null {
    let best: ZoneState | null = null;
    for (const z of this.zones.values()) if (z.state === "announced" && z.sector !== SCHOOL.name && (!best || z.activatesAt < best.activatesAt)) best = z;
    return best ? { sector: best.sector, inMs: best.activatesAt - this.t } : null;
  }

  school(): { sector: string; inMs: number } | null {
    const z = this.zones.get(SCHOOL.name);
    return z && z.state === "announced" ? { sector: z.sector, inMs: z.activatesAt - this.t } : null;
  }

  alliancePairs(): [StudentId, StudentId][] {
    const out: [StudentId, StudentId][] = [];
    for (const s of this.students) {
      if (!s.alive) continue;
      for (const a of s.allies) if (s.id < a && this.byId.get(a)?.alive) out.push([s.id, a]);
    }
    return out;
  }

  visionRadius(s: StudentState): number {
    return this.vision.get(s.id) ?? GAME.VISION;
  }

  modelOf(id: StudentId): string | null {
    return this.assignment?.byStudent[id] ?? null;
  }

  /** The announcer's rewrite of the latest PA (the worker gets it too, see IslandBridge). */
  replaceLatestAnnouncementText(text: string) {
    this.latestAnnouncement = text;
  }
}

// ───────── Worker bridge ─────────

/** Runs one island in a Web Worker, or on the main thread if the worker cannot start. */
class IslandBridge implements RemoteIsland {
  private worker: Worker | null = null;
  private host: IslandHost | null = null;
  private gotFrame = false;
  private started = false;
  private stopped = false;
  private speed = 1;
  private paused = false;
  /** "worker" or "main" once known. */
  mode: "worker" | "main" = "worker";
  error: string | null = null;

  constructor(
    private readonly init: IslandInit,
    private readonly mirror: MatchMirror,
    private readonly onFrame: () => void,
  ) {
    if (typeof Worker === "undefined") {
      this.fallback();
      return;
    }
    try {
      const w = new Worker("/workers/match.js"); // bundled by scripts/build-worker.mjs
      w.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data;
        if (msg.type === "frame") {
          this.gotFrame = true;
          this.mirror.apply(msg);
          this.onFrame();
        } else this.error = msg.message;
      };
      w.onerror = (ev) => {
        ev.preventDefault?.();
        if (!this.gotFrame) this.fallback();
        else this.error = "worker failed";
      };
      w.postMessage({ type: "init", init } satisfies ToWorker);
      this.worker = w;
    } catch {
      this.fallback();
    }
  }

  /** Same host, on the main thread (no worker support, or the bundle failed to load). */
  private fallback() {
    if (this.host || this.stopped) return;
    this.worker?.terminate();
    this.worker = null;
    this.mode = "main";
    this.host = new IslandHost(this.init, (f) => {
      this.mirror.apply(f);
      this.onFrame();
    });
    this.host.setSpeed(this.speed);
    this.host.setPaused(this.paused);
    this.host.flush();
    if (this.started) this.host.start();
  }

  private send(msg: ToWorker) {
    if (this.host) this.host.handle(msg);
    else this.worker?.postMessage(msg);
  }

  start() {
    this.started = true;
    this.send({ type: "start" });
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.send({ type: "stop" });
    this.worker?.terminate();
    this.worker = null;
  }
  setPaused(paused: boolean) {
    this.paused = paused;
    this.send({ type: "pause", paused });
  }
  setSpeed(speed: number) {
    this.speed = speed;
    this.send({ type: "speed", speed });
  }
  seek(ms: number) {
    this.send({ type: "seek", ms });
  }
  replaceAnnouncementText(text: string) {
    this.mirror.replaceLatestAnnouncementText(text);
    this.send({ type: "announcement_text", text });
  }
  setSessionCost(usd: number) {
    this.send({ type: "session_cost", usd });
  }
}

// ───────── Session ─────────

export interface IslandState {
  island: 1 | 2;
  /** Stable key for the lab data layer: attachLabMatch(key, source). */
  key: string;
  runnerId: number;
  /** Where the battle runs. */
  mode: "worker" | "main";
  ended: boolean;
  winnerId: StudentId | null;
  alive: number;
  /** Deaths since this island was last on view (0 while on view). */
  unseenDeaths: number;
  error: string | null;
}

export interface SessionState {
  /** The two-island session, or null for a single battle / pre-game. */
  session: { id: string; seed: string; models: string[]; view: IslandView; primary: 1 | 2; islands: IslandState[]; ended: boolean } | null;
}

/** Two-island session state for the UI (top bar island selector, Both view). */
export const useSession = create<SessionState>(() => ({ session: null }));

let sessionSeq = 0;

export class Session {
  readonly id: string;
  readonly settings: MatchSettings;
  readonly models: string[];
  readonly runners: [GameRunner, GameRunner];
  readonly mirrors: [MatchMirror, MatchMirror];
  private readonly bridges: [IslandBridge, IslandBridge];
  private readonly unseen: [number, number] = [0, 0];
  private view: IslandView = 1;
  private primaryIsland: 1 | 2 = 1;
  /** Deaths up to this match time count as seen: a replay that opens on the full record has nothing unseen. */
  seenUntil = -1;
  private stopped = false;
  private offs: (() => void)[] = [];

  constructor(settings: MatchSettings, opts: SessionKeys & { replay?: [GameEvent[], GameEvent[]] } = {}) {
    const keys = keysOf(opts);
    const replay = opts.replay;
    this.settings = settings;
    // A replay keeps the recorded models as they were (even ones retired from the catalog since).
    this.models = replay ? [...(settings.models ?? [])] : matchModels(settings);
    this.id = `S${++sessionSeq}-${settings.seed}`;
    const islands = [1, 2] as const;
    const optionsOf = (island: 1 | 2, i: number) => (replay ? replayOptions(replay[i]) : matchOptions(settings, island));
    const mirrors = islands.map((island, i) => new MatchMirror(new Match(optionsOf(island, i)))) as [MatchMirror, MatchMirror];
    this.mirrors = mirrors;
    const bridges = islands.map((island, i) => {
      const o = optionsOf(island, i);
      const init: IslandInit = {
        seed: o.seed,
        island,
        aiEnabled: !!o.aiEnabled,
        models: o.models ?? [],
        model: o.model ?? null,
        effort: (o.effort ?? null) as IslandInit["effort"],
        keys: settings.aiEnabled && !replay ? keys : undefined,
        spendCapUsd: settings.spendCapUsd,
        replay: replay?.[i],
      };
      return new IslandBridge(init, mirrors[i], () => this.onFrame(i));
    }) as [IslandBridge, IslandBridge];
    this.bridges = bridges;
    this.runners = islands.map((island, i) => new GameRunner(settings, undefined, { island, match: mirrors[i], remote: bridges[i] })) as [GameRunner, GameRunner];
    const [r1, r2] = this.runners;
    r1.siblings = [r2];
    r2.siblings = [r1];
    for (const r of this.runners) {
      r.allEnded = () => this.mirrors.every((m) => m.ended);
      r.sessionCost = () => this.totalCost();
      r.onEnded = () => this.onIslandEnded();
      // Stopping any island (new game, rerun) stops the whole session.
      r.onStop = () => this.stop();
    }
    r2.primary = false;
    this.offs = this.mirrors.map((m, i) =>
      m.onEvent((e) => {
        if (e.type === "death" && e.t > this.seenUntil && !this.onView((i + 1) as 1 | 2)) {
          this.unseen[i]++;
          this.publish();
        }
      }),
    );
    // The announcer is an Anthropic model: PA rewrites need the Anthropic key.
    if (settings.aiEnabled && keys.anthropic) this.attachAnnouncer(keys.anthropic);
  }

  /** The runner of an island. */
  runner(island: 1 | 2): GameRunner {
    return this.runners[island - 1];
  }

  /** Stable lab keys: `session:<id>:island-1` and `:island-2`. */
  labKey(island: 1 | 2): string {
    return `session:${this.id}:island-${island}`;
  }

  /** The event source of an island, for attachLabMatch(labKey(island), source(island)). */
  source(island: 1 | 2): LiveMatch {
    return this.mirrors[island - 1];
  }

  private onView(island: 1 | 2) {
    return this.view === "both" || this.view === island;
  }

  start() {
    for (const r of this.runners) r.start();
  }

  /**
   * Show island 1, island 2 or both. The primary island (store, PA, sound, end
   * screen) is the one on view; in Both it stays the last single one.
   */
  setView(view: IslandView) {
    this.view = view;
    if (view !== "both" && view !== this.primaryIsland) {
      const from = this.runner(this.primaryIsland), to = this.runner(view);
      to.scene = from.scene; // the main map follows the island on view
      from.scene = null;
      from.setPrimary(false);
      this.primaryIsland = view;
      runtime.runner = to;
      to.setPrimary(true);
    }
    for (const i of [1, 2] as const) if (this.onView(i)) this.unseen[i - 1] = 0;
    this.publish();
  }

  totalCost(): number {
    return this.mirrors.reduce((s, m) => s + m.stats.costUsd, 0);
  }

  private lastCostSent = [0, 0];

  private onFrame(i: number) {
    // The in-thread fallback posts its first frame while the session is still being built.
    const m = this.mirrors?.[i], r = this.runners?.[i];
    if (!m || !r) return;
    r.stats.tokens = { ...m.stats.tokens };
    r.stats.costUsd = m.stats.costUsd;
    r.stats.scheduler = m.stats.scheduler;
    r.setDegraded(m.stats.degraded);
    r.setSpendCapReached(m.stats.spendCapReached);
    // A spend cap covers the whole session: each island learns the other's cost.
    const other = this.mirrors[1 - i].stats.costUsd;
    if (other !== this.lastCostSent[i]) {
      this.lastCostSent[i] = other;
      this.bridges[i].setSessionCost(other);
    }
  }

  private onIslandEnded() {
    this.publish();
    if (this.mirrors.every((m) => m.ended)) this.runner(this.primaryIsland).showEnd();
  }

  /** PA rewrites by the announcer model, for the island on view only (the hidden one keeps the template). */
  private attachAnnouncer(apiKey: string) {
    const client = makeClient(apiKey, true);
    this.runners.forEach((runner, i) => {
      runner.announcer = async (e) => {
        const m = this.mirrors[i];
        const at = /at (\d+:\d{2})/.exec(e.text)?.[1] ?? null;
        const res = await rewriteAnnouncement(client, { dead: e.dead, sectors: e.sectors, atLabel: at, remaining: m.aliveCount(), final: m.ended, winner: m.ended ? m.winnerId : null, template: e.text });
        runner.addUsage(res.usage, res.costUsd);
        if (res.text) this.bridges[i].replaceAnnouncementText(res.text);
        return res.text;
      };
    });
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    for (const off of this.offs) off();
    for (const b of this.bridges) b.stop();
    for (const r of this.runners) if (r !== runtime.runner) r.stop();
    if (current === this) {
      current = null;
      useSession.setState({ session: null });
    }
  }

  /** Both islands as one session, in the archive's input format (src/archive/format.ts). */
  sessionInput(complete = this.mirrors.every((m) => m.ended)) {
    return {
      seed: this.settings.seed,
      models: [...this.models],
      profileVersion: PROFILE_VERSION,
      islands: this.mirrors.map((m) => ({ assignment: { ...(m.assignment?.byStudent ?? {}) }, events: m.events.slice() })),
      complete,
    };
  }

  private publish() {
    if (this.stopped) return;
    useSession.setState({
      session: {
        id: this.id,
        seed: this.settings.seed,
        models: [...this.models],
        view: this.view,
        primary: this.primaryIsland,
        ended: this.mirrors.every((m) => m.ended),
        islands: ([1, 2] as const).map((island) => {
          const m = this.mirrors[island - 1], b = this.bridges[island - 1];
          return {
            island,
            key: this.labKey(island),
            runnerId: this.runner(island).id,
            mode: b.mode,
            ended: m.ended,
            winnerId: m.winnerId,
            alive: m.aliveCount(),
            unseenDeaths: this.unseen[island - 1],
            error: b.error,
          };
        }),
      },
    });
  }

  /** Called after construction, once the runners are installed. */
  announce() {
    this.publish();
  }
}

let current: Session | null = null;

/** The running two-island session, if any. */
export function currentSession(): Session | null {
  return current;
}

export interface SessionKeys {
  /** Phase 1 field: the Anthropic key. */
  apiKey?: string;
  /** One key per provider; each is only sent to its own provider. */
  keys?: ProviderKeys;
}

/** Non-empty keys, with the Phase 1 Anthropic key folded in. */
function keysOf(opts: SessionKeys): ProviderKeys {
  const out: ProviderKeys = {};
  for (const [p, k] of Object.entries({ ...opts.keys, ...(opts.apiKey && !opts.keys?.anthropic ? { anthropic: opts.apiKey } : {}) })) if (k) out[p as keyof ProviderKeys] = k;
  return out;
}

/**
 * Start a session: a single battle with 1 or 2 models (or none: bots), two
 * islands with 3 or 4. `keys` are the player's keys for AI sessions, one per
 * provider (`apiKey` is the Phase 1 Anthropic key); memory only.
 * The opening sequence then calls `runtime.runner.start()`, which starts both islands.
 */
export function startSession(settings: MatchSettings, opts: SessionKeys = {}): { runner: GameRunner; session: Session | null } {
  runtime.runner?.stop();
  current?.stop();
  const models = matchModels(settings);
  if (models.length < TWO_ISLANDS_FROM) {
    useSession.setState({ session: null });
    let controller: LLMController | undefined;
    let client: ReturnType<typeof makeClient> | null = null;
    const keys = keysOf(opts);
    if (settings.aiEnabled && Object.values(keys).some(Boolean)) {
      client = keys.anthropic ? makeClient(keys.anthropic, true) : null;
      controller = new LLMController({ client: client ?? undefined, keys, model: models.length === 1 ? models[0] : settings.model, effort: settings.models ? null : settings.effort, spendCapUsd: settings.spendCapUsd, runner: () => runtime.runner });
    }
    const runner = new GameRunner(settings, controller);
    if (controller) runner.onStop = () => controller!.stop();
    if (client) {
      const c = client;
      runner.announcer = async (e) => {
        const m = runner.match;
        const at = /at (\d+:\d{2})/.exec(e.text)?.[1] ?? null;
        const res = await rewriteAnnouncement(c, { dead: e.dead, sectors: e.sectors, atLabel: at, remaining: m.aliveCount(), final: m.ended, winner: m.ended ? m.winnerId : null, template: e.text });
        runner.addUsage(res.usage, res.costUsd);
        return res.text;
      };
    }
    installRunner(runner, settings);
    return { runner, session: null };
  }
  const session = new Session(settings, opts);
  current = session;
  installRunner(session.runner(1), settings);
  session.announce();
  return { runner: session.runner(1), session };
}

/**
 * Replay an archived session (BRLAB-13): one island as a single battle, two as
 * a two-island session (one worker per island, as live). Each island
 * re-simulates its seed with the recorded decisions (src/engine/replay.ts), so
 * it shows the same events, in the same order, as the original. Read-only: no
 * keys, no model calls, no cost, and PA texts stay the engine's templates.
 */
export function startReplay(archived: ArchiveSession): { runner: GameRunner; session: Session | null } {
  runtime.runner?.stop();
  current?.stop();
  const logs = archived.islands.map((i) => i.events);
  const start = logs[0]?.[0];
  if (!start || start.type !== "match_start") throw new Error("replay: the session has no match_start");
  const settings: MatchSettings = {
    seed: archived.seed,
    aiEnabled: start.aiEnabled,
    model: start.model ?? null,
    effort: (start.effort ?? null) as MatchSettings["effort"],
    models: [...archived.config.models],
    spendCapUsd: 0,
    estimate: null,
    replay: true,
  };
  if (logs.length < 2) {
    useSession.setState({ session: null });
    const { match, controller } = createReplay(logs[0]);
    const runner = new GameRunner(settings, controller, { local: match });
    installRunner(runner, settings);
    return { runner, session: null };
  }
  const session = new Session(settings, { replay: [logs[0], logs[1]] });
  current = session;
  installRunner(session.runner(1), settings);
  session.announce();
  return { runner: session.runner(1), session };
}

/** The live match(es) as one archive session input: both islands of a session, or the single battle. */
export function liveSessionInput(complete?: boolean) {
  if (current) return current.sessionInput(complete);
  const r = runtime.runner;
  if (!r) return null;
  const m = r.match;
  const models = matchModels(r.settings);
  return {
    seed: r.settings.seed,
    models,
    profileVersion: m.assignment?.profileVersion ?? PROFILE_VERSION,
    islands: [{ assignment: { ...(m.assignment?.byStudent ?? {}) }, events: m.events.slice() }],
    complete: complete ?? m.ended,
  };
}
