// One battle per Web Worker (LAB-SPEC, Two islands in parallel). With 3 or 4
// models a session runs two real matches at once: same seed, island, weapons,
// exit order and duration; island 2 rotates the model assignment. Each match
// runs here, off the main thread, and posts frames (new events + a snapshot of
// what the renderer and the store read) to src/store/session.ts, which mirrors
// it for the UI.
//
// `IslandHost` is the worker-agnostic core: it drives one Match and its
// controller (heuristic bots, or the LLM controller with the player's key) in
// real time and hands out frames. The same class runs inside the worker, on the
// main thread when workers are unavailable, and headless in scripts.
// Bundled by scripts/build-worker.mjs into public/workers/match.js.
//
// The player's key arrives in the init message and stays in this worker's
// memory: it is never posted back, stored or logged.

import { GAME } from "@/config/game";
import type { WeaponId } from "@/config/weapons";
import { LLMController } from "@/agents/controller";
import type { ProviderKeys } from "@/agents/client";
import type { GameEvent } from "./events";
import { HeuristicController } from "./heuristics";
import { Match, type Controller, type Intent, type ZoneState } from "./match";
import { createReplay } from "./replay";
import type { DeathCause } from "./events";
import type { Effort, StudentId } from "./types";

// ───────── Protocol ─────────

export interface IslandInit {
  seed: string;
  island: 1 | 2;
  aiEnabled: boolean;
  models: string[];
  /** Match-wide model for match_start.model (one-model matches only). */
  model: string | null;
  effort: Effort | null;
  /** AI sessions only: the Anthropic key (Phase 1 field). Kept in the worker's memory. */
  apiKey?: string;
  /** AI sessions only: one key per provider, each sent only to its own provider. Kept in the worker's memory. */
  keys?: ProviderKeys;
  /** Replay (BRLAB-13): this island's recorded event log. The island re-simulates it; no keys, no model calls. */
  replay?: GameEvent[];
  spendCapUsd: number;
}

/** What the main thread mirrors of one student (src/store/session.ts → StudentState). */
export interface StudentSnap {
  id: StudentId;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  departed: boolean;
  leftSchool: boolean;
  hiding: boolean;
  collar: "armed" | "beeping" | "detonated";
  weapon: WeaponId;
  kills: number;
  allies: StudentId[];
  intent: Intent;
  thought: { text: string; atMs: number; source: "llm" | "heuristic" } | null;
  lastSaid: { to: StudentId; text: string; atMs: number } | null;
  decisions: number;
  pending: boolean;
  stunnedUntil: number;
  cooldownUntil: number;
  bodyWeapon: WeaponId | null;
  loots: { weapon: WeaponId; dropped: WeaponId; fromId: StudentId; atMs: number }[];
  lootedBy: { id: StudentId; weapon: WeaponId; atMs: number }[];
  proposals: { fromId: StudentId; atMs: number }[];
  cause?: DeathCause;
  killedBy?: StudentId;
  killedWith?: WeaponId;
  deathMs?: number;
  deathSector?: string;
  /** Current vision radius (match.visionRadius). */
  vision: number;
}

/** Cost and scheduler figures of the island's LLM controller. */
export interface HostStats {
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
  scheduler: { concurrency: number; concurrencyMin: number; concurrencyMax: number; queueTimeouts: number } | null;
  degraded: null | "rate_limit" | "network";
  spendCapReached: boolean;
}

export interface IslandSnapshot {
  t: number;
  ended: boolean;
  winnerId: StudentId | null;
  endReason: "winner" | "collars" | "all_dead" | null;
  phase: "departure" | "play" | "ended";
  zones: ZoneState[];
  students: StudentSnap[];
  stats: HostStats;
}

export interface IslandFrame {
  events: GameEvent[];
  snap: IslandSnapshot;
}

export type ToWorker =
  | { type: "init"; init: IslandInit }
  | { type: "start" }
  | { type: "pause"; paused: boolean }
  | { type: "speed"; speed: number }
  | { type: "seek"; ms: number }
  | { type: "announcement_text"; text: string }
  /** The other island's cost, so a spend cap applies to the whole session. */
  | { type: "session_cost"; usd: number }
  | { type: "stop" };

export type FromWorker = ({ type: "frame" } & IslandFrame) | { type: "error"; message: string };

// ───────── Host ─────────

/** The snapshot the main thread mirrors (positions, HP, intents, zones, cost). */
export function snapshotOf(m: Match, stats: HostStats): IslandSnapshot {
  return {
    t: m.t,
    ended: m.ended,
    winnerId: m.winnerId,
    endReason: m.endReason,
    phase: m.phase,
    zones: [...m.zones.values()].map((z) => ({ ...z })),
    students: m.students.map((s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      hp: s.hp,
      alive: s.alive,
      departed: s.departed,
      leftSchool: s.leftSchool,
      hiding: s.hiding,
      collar: s.collar,
      weapon: s.weapon,
      kills: s.kills,
      allies: [...s.allies],
      intent: { ...s.intent },
      thought: s.thought,
      lastSaid: s.lastSaid,
      decisions: s.decisions,
      pending: s.pending,
      stunnedUntil: s.stunnedUntil,
      cooldownUntil: s.cooldownUntil,
      bodyWeapon: s.bodyWeapon,
      loots: s.loots.slice(),
      lootedBy: s.lootedBy.slice(),
      proposals: s.proposals.slice(),
      cause: s.cause,
      killedBy: s.killedBy,
      killedWith: s.killedWith,
      deathMs: s.deathMs,
      deathSector: s.deathSector,
      vision: m.visionRadius(s),
    })),
    stats: { ...stats, tokens: { ...stats.tokens }, scheduler: stats.scheduler && { ...stats.scheduler } },
  };
}

export const emptyHostStats = (): HostStats => ({ tokens: ZERO_TOKENS(), costUsd: 0, scheduler: null, degraded: null, spendCapReached: false });

const ZERO_TOKENS = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export class IslandHost {
  readonly match: Match;
  private readonly controller: Controller;
  private readonly llm: LLMController | null = null;
  private sent = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;
  private speed = 1;
  private paused = false;
  private running = false;
  private sessionCostOther = 0;
  readonly stats: HostStats = emptyHostStats();

  constructor(
    init: IslandInit,
    private readonly post: (f: IslandFrame) => void,
    /** Real-time clock (ms). Injectable for scripts. */
    private readonly now: () => number = () => performance.now(),
  ) {
    if (init.replay) {
      const r = createReplay(init.replay);
      this.match = r.match;
      this.controller = r.controller;
      return;
    }
    this.match = new Match({ seed: init.seed, aiEnabled: init.aiEnabled, model: init.model, effort: init.effort, models: init.models, island: init.island });
    const keys: ProviderKeys = { ...init.keys, ...(init.apiKey && !init.keys?.anthropic ? { anthropic: init.apiKey } : {}) };
    if (init.aiEnabled && Object.values(keys).some(Boolean)) {
      // The controller's "runner": usage, cap and scheduler figures stay here and travel in frames.
      const host = this;
      const runner = {
        get stats() {
          return { costUsd: host.stats.costUsd + host.sessionCostOther };
        },
        addUsage(u: HostStats["tokens"], cost: number) {
          const t = host.stats.tokens;
          t.input += u.input;
          t.output += u.output;
          t.cacheRead += u.cacheRead;
          t.cacheWrite += u.cacheWrite;
          host.stats.costUsd += cost;
        },
        setSpendCapReached(v: boolean) {
          host.stats.spendCapReached = v;
        },
        setDegraded(d: HostStats["degraded"]) {
          host.stats.degraded = d;
        },
        setConcurrency(st: NonNullable<HostStats["scheduler"]>) {
          host.stats.scheduler = { ...st };
        },
      };
      this.llm = new LLMController({
        keys,
        model: init.model,
        effort: init.effort,
        spendCapUsd: init.spendCapUsd,
        runner: () => runner as never,
      });
      this.controller = this.llm;
    } else {
      this.controller = new HeuristicController();
    }
    this.match.controller = this.controller;
  }

  /** Everything not yet posted, plus the current snapshot. */
  frame(): IslandFrame {
    const events = this.match.events.slice(this.sent);
    this.sent = this.match.events.length;
    return { events, snap: this.snapshot() };
  }

  flush() {
    this.post(this.frame());
  }

  snapshot(): IslandSnapshot {
    return snapshotOf(this.match, this.stats);
  }

  /** Real-time loop: advance by elapsed time × speed, post a frame whenever the match moved. */
  start() {
    if (this.running) return;
    this.running = true;
    this.last = this.now();
    const loop = () => {
      if (!this.running) return;
      const ts = this.now();
      const dt = Math.min(ts - this.last, 100);
      this.last = ts;
      const before = this.match.events.length;
      const tBefore = this.match.t;
      if (!this.paused && !this.match.ended) {
        this.match.advance(dt * this.speed, 200);
      }
      if (this.match.t !== tBefore || this.match.events.length !== before) this.flush();
      if (this.match.ended) {
        this.running = false;
        return;
      }
      this.timer = setTimeout(loop, 16);
    };
    this.timer = setTimeout(loop, 0);
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  setSpeed(v: number) {
    this.speed = v;
  }

  setSessionCost(otherUsd: number) {
    this.sessionCostOther = otherUsd;
  }

  /** Jump forward to a match time (dev and scripts). */
  seek(ms: number) {
    while (!this.match.ended && this.match.t < ms) this.match.advance(GAME.TICK_MS, 1);
    this.flush();
  }

  /** Headless: run to the end synchronously (bot islands). */
  runToEnd() {
    this.match.runToEnd();
    this.flush();
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.llm?.stop();
  }

  handle(msg: ToWorker) {
    switch (msg.type) {
      case "start":
        this.start();
        break;
      case "pause":
        this.setPaused(msg.paused);
        break;
      case "speed":
        this.setSpeed(msg.speed);
        break;
      case "seek":
        this.seek(msg.ms);
        break;
      case "announcement_text":
        this.match.replaceLatestAnnouncementText(msg.text);
        break;
      case "session_cost":
        this.setSessionCost(msg.usd);
        break;
      case "stop":
        this.stop();
        break;
    }
  }
}

// ───────── Worker bootstrap ─────────
// Only inside a dedicated worker (no window, a postMessage-capable global scope).

interface WorkerScope {
  postMessage(m: FromWorker): void;
  onmessage: ((e: { data: ToWorker }) => void) | null;
}

const scope = (typeof self !== "undefined" ? self : undefined) as unknown as WorkerScope | undefined;
if (scope && typeof window === "undefined" && typeof (scope as { importScripts?: unknown }).importScripts === "function") {
  let host: IslandHost | null = null;
  scope.onmessage = (e) => {
    const msg = e.data;
    try {
      if (msg.type === "init") {
        host?.stop();
        host = new IslandHost(msg.init, (f) => scope.postMessage({ type: "frame", ...f }));
        host.flush(); // match_start and the opening snapshot
        return;
      }
      host?.handle(msg);
    } catch (err) {
      scope.postMessage({ type: "error", message: err instanceof Error ? err.message.slice(0, 200) : "worker error" });
    }
  };
}
