// Replay (BRLAB-13): rebuild a recorded match from its seed plus its recorded
// decisions, without calling any model. Read-only: no keys, no cost.
//
// The engine re-simulates everything it did on its own (movement, vision,
// combat, collars, zones, bot and interim moves, zone overrides), so a replay
// produces the same event log as the original, event for event, in any
// JavaScript runtime (src/engine/fmath.ts). What came from a controller is put
// back from the log, at the same point:
// - Controller decisions happen at two points only (src/agents/controller.ts):
//   inside request(), for immediate heuristics, and inside tick(), at the end of
//   each step. A replay applies a recorded controller event when the engine
//   reaches the same point and that event is next in the log.
// - Model decisions (source "llm") are applied from the record: action, target,
//   sector or x/y, message, thought, with their usage, cost, latency, detail
//   and opportunities.
// - Heuristic decisions a controller made (fallbacks, bots) are decided again by
//   heuristicDecide, which draws the same numbers from the bots' seeded stream,
//   and are checked against the record.
// - Supersede: a queued request is replaced while it waits and not after it was
//   sent, so the trigger of the decision that answered it tells which
//   replacements went through.
//
// A replay stops being exact only if the engine changed since the recording.
// The first event that differs is reported (`divergence`). Sessions carry the
// ENGINE_VERSION that recorded them (src/engine/version.ts, stored outside the
// event stream) so the app can warn before replaying an older one.

import { GAME } from "@/config/game";
import type { GameEvent } from "./events";
import { heuristicDecide } from "./heuristics";
import { Match, type Controller, type DecisionRequest, type MatchOptions } from "./match";
import type { ActInput, DecisionTrigger, StudentId } from "./types";

export { ENGINE_VERSION } from "./version";

type DecisionEvent = Extract<GameEvent, { type: "decision" }>;

/** Decisions the engine makes itself (re-simulated, never injected). */
export function isEngineDecision(e: GameEvent): boolean {
  return e.type === "decision" && (e.outcome === "zone_override" || (e.outcome === "heuristic" && !!e.detail?.startsWith("interim while the decision is pending")));
}

/** Events a controller produced: refusals and every decision the engine did not make itself. */
export function isControllerEvent(e: GameEvent | undefined): boolean {
  if (!e) return false;
  return e.type === "refusal" || (e.type === "decision" && !isEngineDecision(e));
}

/** Controller decisions made inside request() itself (immediate heuristics: bots, no key, cap already reached). */
function isImmediate(e: GameEvent): boolean {
  if (e.type !== "decision" || e.outcome !== "heuristic" || isEngineDecision(e)) return false;
  return !e.detail?.startsWith("spend cap reached") && !e.detail?.startsWith("provider key rejected");
}

/** The options that recreate a recorded match (from its match_start). */
export function replayOptions(events: readonly GameEvent[]): MatchOptions {
  const start = events[0];
  if (!start || start.type !== "match_start") throw new Error("replay: the log must start with match_start");
  return {
    seed: start.seed,
    aiEnabled: start.aiEnabled,
    model: start.model ?? null,
    effort: start.effort ?? null,
    models: start.models ?? null,
    island: start.stratification?.island === 2 ? 2 : 1,
  };
}

/** A recorded act, as the controller handed it to the engine. */
function actOf(e: DecisionEvent): ActInput {
  const act: ActInput = { action: e.action, thought: e.thought };
  if (e.targetId !== undefined) act.target_id = e.targetId;
  if (e.sector !== undefined) act.sector = e.sector;
  if (e.x !== undefined) act.x = e.x;
  if (e.y !== undefined) act.y = e.y;
  if (e.message !== undefined) act.message = e.message;
  if (e.accept !== undefined) act.accept = e.accept;
  return act;
}

function sameAct(a: ActInput, e: DecisionEvent): boolean {
  return a.action === e.action && a.thought === e.thought && a.target_id === e.targetId && a.sector === e.sector && a.message === e.message && a.accept === e.accept;
}

export interface ReplayDivergence {
  /** Index in the event log. */
  index: number;
  expected: GameEvent | null;
  actual: GameEvent | null;
  reason: string;
}

/** Puts a recorded match's controller events back while the engine re-simulates the rest. */
export class ReplayController implements Controller {
  private pendingInfo = new Map<StudentId, { orig: DecisionTrigger; final: DecisionTrigger | null; done: boolean }>();
  /** First mismatch between a re-decided heuristic act and the record (the event log check reports it too). */
  mismatch: ReplayDivergence | null = null;
  /** What the replay put back (for checks and reports). */
  readonly stats = { llm: 0, heuristic: 0, refusals: 0, superseded: 0 };

  constructor(private readonly log: readonly GameEvent[]) {}

  /**
   * The next decision or refusal in the log from the current position. A decision
   * emits its side effects first (say, hide, alliance, damage, …), then the
   * decision event, so the next event itself may be one of those.
   */
  private nextControllerish(match: Match): GameEvent | undefined {
    for (let i = match.events.length; i < this.log.length; i++) {
      const e = this.log[i];
      if (e.type === "decision" || e.type === "refusal") return e;
    }
    return undefined;
  }

  request(match: Match, req: DecisionRequest): void {
    const at = match.events.length;
    // This student's next decision. A plain controller heuristic is only ever made
    // inside request() (answers, timeouts, cap and rejected keys carry other
    // outcomes or details), and its previous request is answered, so it is this one.
    let next: GameEvent | undefined;
    for (let i = at; i < this.log.length && !next; i++) {
      const e = this.log[i];
      if (e.type === "decision" && e.id === req.id) next = e;
    }
    if (next && next.t === match.t && isImmediate(next)) {
      this.apply(match, next);
      return;
    }
    this.pendingInfo.set(req.id, { orig: req.trigger, final: this.answerTrigger(at, req.id), done: false });
  }

  /** The trigger of the controller decision that answered this student's pending request, if any. */
  private answerTrigger(from: number, id: StudentId): DecisionTrigger | null {
    for (let i = from; i < this.log.length; i++) {
      const e = this.log[i];
      if (e.type === "decision" && e.id === id && !isEngineDecision(e)) return e.trigger;
    }
    return null;
  }

  supersede(_match: Match, req: DecisionRequest): boolean {
    const p = this.pendingInfo.get(req.id);
    if (!p || p.done) return false;
    if (p.final === null) {
      this.stats.superseded++;
      return true; // never answered (died or the match ended first): it was still queued
    }
    if (p.final === p.orig) {
      p.done = true; // sent before any replacement
      return false;
    }
    if (req.trigger === p.final) p.done = true; // the last replacement before it was sent
    this.stats.superseded++;
    return true;
  }

  /**
   * Everything a controller applied in this step's tick: the next refusals and
   * controller decisions stamped with this step's time, for students still
   * waiting. Nothing else emits during tick(), and answers never land between
   * steps, so the time stamp pins them to this point.
   */
  tick(match: Match): void {
    for (let e = this.nextControllerish(match); e && !match.ended; e = this.nextControllerish(match)) {
      if (e.t !== match.t || !isControllerEvent(e)) return;
      const id = (e as { id: StudentId }).id;
      if (!match.byId.get(id)?.pending) return;
      this.apply(match, e);
    }
  }

  private apply(match: Match, e: GameEvent) {
    if (e.type === "refusal") {
      match.recordRefusal(e.id, e.model, e.detail);
      this.stats.refusals++;
      return;
    }
    if (e.type !== "decision") return;
    this.pendingInfo.delete(e.id);
    const meta = {
      outcome: e.outcome,
      source: e.source,
      trigger: e.trigger,
      latencyMs: e.latencyMs,
      usage: e.usage,
      costUsd: e.costUsd,
      recorded: { detail: e.detail, opportunities: e.opportunities },
    };
    if (e.source === "llm") {
      this.stats.llm++;
      match.applyDecision(e.id, actOf(e), meta);
      return;
    }
    this.stats.heuristic++;
    // A controller heuristic: decide again (same draws from the bots' stream) and check it.
    const act = heuristicDecide(match, e.id, match.observe(e.id, e.trigger));
    if (!sameAct(act, e) && !this.mismatch) this.mismatch = { index: match.events.length, expected: e, actual: null, reason: `re-decided heuristic act differs (${act.action} ${act.target_id ?? act.sector ?? ""})` };
    match.applyDecision(e.id, sameAct(act, e) ? act : actOf(e), meta);
  }
}

/** A replayed match plus the check against its record. */
export interface ReplayResult {
  match: Match;
  /** Same events, same order, same content. */
  exact: boolean;
  divergence: ReplayDivergence | null;
}

/** Create a match that replays this log (drive it with advance() or runToEnd()). */
export function createReplay(log: readonly GameEvent[]): { match: Match; controller: ReplayController } {
  const match = new Match(replayOptions(log));
  const controller = new ReplayController(log);
  match.controller = controller;
  return { match, controller };
}

/** Replay a whole recorded match headlessly and compare it with the record, event for event. */
export function replayLog(log: readonly GameEvent[]): ReplayResult {
  const { match, controller } = createReplay(log);
  let divergence: ReplayDivergence | null = null;
  const off = match.onEvent((e) => {
    if (divergence) return;
    const i = match.events.length - 1;
    const want = log[i] ?? null;
    if (!want || JSON.stringify(want) !== JSON.stringify(e)) divergence = { index: i, expected: want, actual: e, reason: want ? "event differs" : "extra event" };
  });
  // One step at a time; stop at the first difference rather than simulating to the end.
  while (!match.ended && !divergence) match.advance(GAME.TICK_MS, 1);
  off();
  if (!divergence && match.events.length !== log.length) {
    const i = match.events.length;
    divergence = { index: i, expected: log[i] ?? null, actual: null, reason: "replay ended early" };
  }
  if (!divergence && controller.mismatch) divergence = controller.mismatch;
  return { match, exact: !divergence, divergence };
}
