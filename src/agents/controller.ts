// LLM controller: schedules agent calls from the browser.
// - One pending decision per student (the engine guarantees it). A more urgent
//   trigger replaces a request that is still waiting in the queue.
// - Priority: zone_threat, damaged, spotted, alliance events, arrived, heartbeat;
//   oldest first within a priority.
// - Timeouts count from enqueue, not from send: a queued request older than its
//   timeout is dropped and the heuristic acts (fallback_timeout). A request sent
//   late gets only the time it has left.
// - Concurrency starts at 8 and adapts: halves on 429 / overload, ramps up by one
//   after a run of healthy answers. The effective value is in the match stats.
// - The observation is rebuilt at dispatch time, so queue waits never feed stale data.
// - Every failure (timeout, refusal, invalid, error) falls back to the heuristic
//   for that one decision; the outcome is recorded on the decision event.
// - Spend cap: once actual + in-flight projected cost would pass the cap, all
//   remaining decisions go to the heuristics.
// - Per-student models (experiment assignment, src/engine/assignment.ts): each
//   student's decisions go to match.modelOf(id), falling back to opts.model for
//   matches without an assignment. Timeouts, projected cost and refusals are per
//   model. The request never says which model plays anyone else.
// - Controller decisions happen at two points only, so a replay can put them back
//   exactly (src/engine/replay.ts): inside request() (immediate heuristics: no
//   key, cap reached) and inside tick(), at the end of each engine step. Answers
//   that arrive between steps wait in `arrived` and are applied at the next tick,
//   in arrival order. Dispatching, queue timeouts and the cap check also run in tick().
// Clock: match time (match.t), so the scheduler runs the same in the browser and
// in the headless slow-LLM balance mode.

import type Anthropic from "@anthropic-ai/sdk";
import type { Effort, Observation } from "@/engine/types";
import { LAB_EFFORT, providerOf, timeoutMs, type Provider } from "@/config/models";
import { heuristicDecide } from "@/engine/heuristics";
import { TRIGGER_PRIORITY, type Controller, type DecisionRequest, type Match } from "@/engine/match";
import type { GameRunner } from "@/store/game";
import { callAgent, type AgentCallResult, type ProviderKeys } from "./client";
import { CONCURRENCY, CONCURRENCY_MAX, CONCURRENCY_MIN, perCallUsd } from "./cost";

/** One agent call; injectable so the balance script can mock latency and timeouts. */
export type AgentCall = (o: { studentId: string; model: string; effort: Effort; observation: Observation; signal: AbortSignal; timeoutMs: number }) => Promise<AgentCallResult>;

/** Minimum time worth sending a request with; less than this left in its budget → heuristic. */
const MIN_SEND_MS = 1500;
/** Healthy answers in a row before concurrency grows by one. */
const RAMP_AFTER = 12;

type Queued = DecisionRequest & { enqueuedAt: number };

/** An answer (or client error: res null) waiting for the next tick. */
interface Arrived {
  req: Queued;
  model: string;
  usd: number;
  abort: AbortController;
  observation: Observation;
  res: AgentCallResult | null;
}

export interface SchedulerStats {
  concurrency: number;
  concurrencyMin: number;
  concurrencyMax: number;
  queueTimeouts: number;
}

export class LLMController implements Controller {
  private queue: Queued[] = [];
  private arrived: Arrived[] = [];
  private inflight = 0;
  private aborts = new Set<AbortController>();
  private capReached = false;
  /** Providers whose key was rejected: their students play heuristics for the rest of the match. */
  private authFailed = new Set<Provider | "unknown">();
  private backoffUntilT = 0;
  private degradedTimer: ReturnType<typeof setTimeout> | null = null;
  private match: Match | null = null;
  /** Projected cost of the calls in flight (per-model prices). */
  private inflightUsd = 0;
  private readonly effort: Effort;
  private readonly call: AgentCall;
  private healthy = 0;
  readonly stats: SchedulerStats = { concurrency: CONCURRENCY, concurrencyMin: CONCURRENCY, concurrencyMax: CONCURRENCY, queueTimeouts: 0 };

  constructor(
    private opts: {
      client?: Anthropic;
      /** One key per provider (browser only); each is sent only to its own provider. */
      keys?: ProviderKeys;
      /** Model for students without an assignment (legacy single-model matches). */
      model?: string | null;
      /** Defaults to LAB_EFFORT (medium): the lab compares models, not efforts. */
      effort?: Effort | null;
      spendCapUsd: number;
      runner: () => GameRunner | null;
      call?: AgentCall;
    },
  ) {
    this.effort = opts.effort ?? LAB_EFFORT;
    this.call =
      opts.call ??
      ((o) => callAgent({ client: opts.client, keys: opts.keys, model: o.model, effort: o.effort, studentId: o.studentId, observation: o.observation, signal: o.signal, timeoutOverrideMs: o.timeoutMs }));
  }

  /** The model that plays this student (its assignment, else the match-wide model). */
  modelFor(match: Match, id: string): string | null {
    return match.modelOf(id) ?? this.opts.model ?? null;
  }

  private timeoutFor(match: Match, id: string): number {
    const m = this.modelFor(match, id);
    return m ? timeoutMs(m, this.effort) : timeoutMs("", this.effort);
  }

  private callUsdFor(match: Match, id: string): number {
    const m = this.modelFor(match, id);
    return m ? perCallUsd(m, this.effort) : 0;
  }

  /** A model can be called when its provider has a key (or a custom call is injected) and that key was not rejected. */
  canCall(model: string): boolean {
    const p = providerOf(model) ?? "unknown";
    if (this.authFailed.has(p)) return false;
    if (this.opts.call) return true;
    if (p === "unknown") return false;
    return !!this.opts.keys?.[p] || (p === "anthropic" && !!this.opts.client);
  }

  request(match: Match, req: DecisionRequest): void {
    this.match = match;
    const model = this.modelFor(match, req.id);
    if (this.capReached || !model || !this.canCall(model)) return this.heuristic(match, req, "heuristic", undefined);
    // Dispatch waits for this step's tick().
    this.queue.push({ ...req, enqueuedAt: match.t });
  }

  /** A newer, more urgent decision for the same student replaces its queued one. */
  supersede(match: Match, req: DecisionRequest): boolean {
    const i = this.queue.findIndex((q) => q.id === req.id);
    if (i < 0) return false; // already in flight: the engine keeps the trigger for later
    // Keep the original enqueue time: the timeout still counts from the first ask.
    this.queue[i] = { ...req, enqueuedAt: this.queue[i].enqueuedAt };
    return true;
  }

  tick(match: Match): void {
    this.match = match;
    // Answers first (as if applied the moment they arrived), then timeouts, then dispatch.
    const ready = this.arrived.splice(0);
    for (const a of ready) this.settle(match, a);
    this.expire(match);
    if (this.queue.length && this.inflight < this.stats.concurrency) this.pump();
  }

  stop() {
    for (const a of this.aborts) a.abort();
    this.aborts.clear();
    this.queue = [];
    this.arrived = [];
  }

  /** Queued requests older than the timeout never get sent: the heuristic acts now. */
  private expire(match: Match) {
    if (!this.queue.length) return;
    const keep: Queued[] = [];
    for (const q of this.queue) {
      if (match.t - q.enqueuedAt >= this.timeoutFor(match, q.id) - MIN_SEND_MS) {
        this.stats.queueTimeouts++;
        this.heuristic(match, q, "fallback_timeout", `queued ${Math.round((match.t - q.enqueuedAt) / 1000)} s without a free slot`);
      } else keep.push(q);
    }
    this.queue = keep;
  }

  private heuristic(match: Match, req: DecisionRequest, outcome: "heuristic" | "fallback_timeout" | "fallback_refusal" | "fallback_invalid" | "fallback_error", detail?: string, extra?: { latencyMs?: number; usage?: { input: number; output: number; cacheRead: number; cacheWrite: number }; costUsd?: number }) {
    const s = match.byId.get(req.id);
    if (!s || !s.alive || match.ended) {
      if (s) s.pending = false;
      return;
    }
    const obs = match.observe(req.id, req.trigger);
    const act = heuristicDecide(match, req.id, obs);
    match.applyDecision(req.id, act, { outcome, source: "heuristic", trigger: req.trigger, detail, ...extra, observation: obs });
  }

  private checkCap(nextUsd: number): boolean {
    const r = this.opts.runner();
    if (!r || this.capReached) return this.capReached;
    const projected = r.stats.costUsd + this.inflightUsd + nextUsd;
    if (projected > this.opts.spendCapUsd) {
      this.capReached = true;
      r.setSpendCapReached(true);
      // Everyone still waiting gets a heuristic decision now.
      const waiting = this.queue.splice(0);
      if (this.match) for (const q of waiting) this.heuristic(this.match, q, "heuristic", "spend cap reached");
    }
    return this.capReached;
  }

  private degrade(kind: "rate_limit" | "network") {
    const r = this.opts.runner();
    r?.setDegraded(kind);
    if (this.degradedTimer) clearTimeout(this.degradedTimer);
    this.degradedTimer = setTimeout(() => this.opts.runner()?.setDegraded(null), 15_000);
  }

  private setConcurrency(n: number) {
    const c = Math.max(CONCURRENCY_MIN, Math.min(CONCURRENCY_MAX, n));
    this.stats.concurrency = c;
    this.stats.concurrencyMin = Math.min(this.stats.concurrencyMin, c);
    this.stats.concurrencyMax = Math.max(this.stats.concurrencyMax, c);
    this.opts.runner()?.setConcurrency?.(this.stats);
  }

  private pump() {
    const match = this.match;
    if (!match) return;
    while (this.inflight < this.stats.concurrency && this.queue.length) {
      if (match.ended) {
        this.queue = [];
        return;
      }
      if (match.t < this.backoffUntilT) return; // tick() resumes after the backoff
      // Highest priority, then oldest.
      let bi = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i], b = this.queue[bi];
        const pa = TRIGGER_PRIORITY[a.trigger], pb = TRIGGER_PRIORITY[b.trigger];
        if (pa > pb || (pa === pb && a.enqueuedAt < b.enqueuedAt)) bi = i;
      }
      if (this.checkCap(this.callUsdFor(match, this.queue[bi].id))) return;
      const req = this.queue.splice(bi, 1)[0];
      const s = match.byId.get(req.id);
      if (!s || !s.alive) {
        if (s) s.pending = false;
        continue;
      }
      if (!this.canCall(this.modelFor(match, req.id) ?? "")) {
        // Its provider's key was rejected while this request waited.
        this.heuristic(match, req, "heuristic", "provider key rejected");
        continue;
      }
      const left = this.timeoutFor(match, req.id) - (match.t - req.enqueuedAt);
      if (left < MIN_SEND_MS) {
        this.stats.queueTimeouts++;
        this.heuristic(match, req, "fallback_timeout", `queued ${Math.round((match.t - req.enqueuedAt) / 1000)} s without a free slot`);
        continue;
      }
      this.dispatch(match, req, left);
    }
  }

  private dispatch(match: Match, req: Queued, budgetMs: number) {
    const model = this.modelFor(match, req.id)!;
    const usd = perCallUsd(model, this.effort);
    this.inflight++;
    this.inflightUsd += usd;
    const abort = new AbortController();
    this.aborts.add(abort);
    const observation = match.observe(req.id, req.trigger);
    this.call({ studentId: req.id, model, effort: this.effort, observation, signal: abort.signal, timeoutMs: budgetMs })
      .then((res) => {
        if (!abort.signal.aborted) this.arrived.push({ req, model, usd, abort, observation, res });
      })
      .catch(() => {
        if (!abort.signal.aborted) this.arrived.push({ req, model, usd, abort, observation, res: null });
      });
  }

  /** Apply one answer at tick time (see the header: answers never land between steps). */
  private settle(match: Match, a: Arrived) {
    const { req, model, usd, abort, observation, res } = a;
    this.aborts.delete(abort);
    this.inflight--;
    this.inflightUsd = Math.max(0, this.inflightUsd - usd);
    if (!res) {
      this.heuristic(match, req, "fallback_error", "client error");
      return;
    }
    const r = this.opts.runner();
    r?.addUsage(res.usage, res.costUsd);
    const extra = { latencyMs: res.latencyMs, usage: res.usage, costUsd: res.costUsd };
    const s = match.byId.get(req.id);
    if (res.outcome === "ok" || res.outcome === "fallback_refusal" || res.outcome === "fallback_invalid") {
      // The API is healthy: ramp up slowly.
      if (++this.healthy >= RAMP_AFTER) {
        this.healthy = 0;
        this.setConcurrency(this.stats.concurrency + 1);
      }
    }
    if (match.ended || !s || !s.alive) {
      if (s) s.pending = false;
    } else if (res.outcome === "ok" && res.act) {
      // Attack opportunities are recorded as of what the model saw.
      match.applyDecision(req.id, res.act, { outcome: "ok", source: "llm", trigger: req.trigger, ...extra, observation });
    } else if (res.outcome === "fallback_refusal") {
      match.recordRefusal(req.id, model, res.refusalText);
      this.heuristic(match, req, "fallback_refusal", res.refusalText, extra);
    } else if (res.outcome === "fallback_timeout") {
      this.heuristic(match, req, "fallback_timeout", `no answer within ${Math.round((match.t - req.enqueuedAt) / 1000)} s of the request`, extra);
    } else if (res.outcome === "fallback_invalid") {
      this.heuristic(match, req, "fallback_invalid", res.invalidReason, extra);
    } else {
      if (res.errorKind === "auth") this.authFailed.add(providerOf(model) ?? "unknown");
      if (res.errorKind === "rate_limit" || res.errorKind === "server") {
        // 429 or overload: back off and halve the concurrency.
        this.healthy = 0;
        this.setConcurrency(Math.floor(this.stats.concurrency / 2));
        this.backoffUntilT = match.t + (res.errorKind === "rate_limit" ? 4000 : 2000);
        this.degrade(res.errorKind === "rate_limit" ? "rate_limit" : "network");
      } else if (res.errorKind === "network") {
        this.backoffUntilT = match.t + 2000;
        this.degrade("network");
      }
      this.heuristic(match, req, "fallback_error", `${res.errorKind}: ${res.errorMessage ?? ""}`.slice(0, 160), extra);
    }
  }
}
