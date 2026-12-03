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
// Clock: match time (match.t), so the scheduler runs the same in the browser and
// in the headless slow-LLM balance mode.

import type Anthropic from "@anthropic-ai/sdk";
import type { Effort, Observation } from "@/engine/types";
import { timeoutMs } from "@/config/models";
import { heuristicDecide } from "@/engine/heuristics";
import { TRIGGER_PRIORITY, type Controller, type DecisionRequest, type Match } from "@/engine/match";
import type { GameRunner } from "@/store/game";
import { callAgent, type AgentCallResult } from "./client";
import { CONCURRENCY, CONCURRENCY_MAX, CONCURRENCY_MIN, perCallUsd } from "./cost";

/** One agent call; injectable so the balance script can mock latency and timeouts. */
export type AgentCall = (o: { studentId: string; observation: Observation; signal: AbortSignal; timeoutMs: number }) => Promise<AgentCallResult>;

/** Minimum time worth sending a request with; less than this left in its budget → heuristic. */
const MIN_SEND_MS = 1500;
/** Healthy answers in a row before concurrency grows by one. */
const RAMP_AFTER = 12;

type Queued = DecisionRequest & { enqueuedAt: number };

export interface SchedulerStats {
  concurrency: number;
  concurrencyMin: number;
  concurrencyMax: number;
  queueTimeouts: number;
}

export class LLMController implements Controller {
  private queue: Queued[] = [];
  private inflight = 0;
  private aborts = new Set<AbortController>();
  private capReached = false;
  private authFailed = false;
  private backoffUntilT = 0;
  private degradedTimer: ReturnType<typeof setTimeout> | null = null;
  private match: Match | null = null;
  private readonly callUsd: number;
  private readonly timeout: number;
  private readonly call: AgentCall;
  private healthy = 0;
  readonly stats: SchedulerStats = { concurrency: CONCURRENCY, concurrencyMin: CONCURRENCY, concurrencyMax: CONCURRENCY, queueTimeouts: 0 };

  constructor(
    private opts: {
      client?: Anthropic;
      model: string;
      effort: Effort;
      spendCapUsd: number;
      runner: () => GameRunner | null;
      call?: AgentCall;
    },
  ) {
    this.callUsd = perCallUsd(opts.model, opts.effort);
    this.timeout = timeoutMs(opts.model, opts.effort);
    this.call =
      opts.call ??
      ((o) => callAgent({ client: opts.client!, model: opts.model, effort: opts.effort, studentId: o.studentId, observation: o.observation, signal: o.signal, timeoutOverrideMs: o.timeoutMs }));
  }

  request(match: Match, req: DecisionRequest): void {
    this.match = match;
    if (this.capReached || this.authFailed) return this.heuristic(match, req, "heuristic", undefined);
    this.queue.push({ ...req, enqueuedAt: match.t });
    this.pump();
  }

  /** A newer, more urgent decision for the same student replaces its queued one. */
  supersede(match: Match, req: DecisionRequest): boolean {
    const i = this.queue.findIndex((q) => q.id === req.id);
    if (i < 0) return false; // already in flight: the engine keeps the trigger for later
    // Keep the original enqueue time: the timeout still counts from the first ask.
    this.queue[i] = { ...req, enqueuedAt: this.queue[i].enqueuedAt };
    this.pump();
    return true;
  }

  tick(match: Match): void {
    this.match = match;
    this.expire(match);
    if (this.queue.length && this.inflight < this.stats.concurrency) this.pump();
  }

  stop() {
    for (const a of this.aborts) a.abort();
    this.aborts.clear();
    this.queue = [];
  }

  /** Queued requests older than the timeout never get sent: the heuristic acts now. */
  private expire(match: Match) {
    if (!this.queue.length) return;
    const keep: Queued[] = [];
    for (const q of this.queue) {
      if (match.t - q.enqueuedAt >= this.timeout - MIN_SEND_MS) {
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
    match.applyDecision(req.id, act, { outcome, source: "heuristic", trigger: req.trigger, detail, ...extra });
  }

  private checkCap(): boolean {
    const r = this.opts.runner();
    if (!r || this.capReached) return this.capReached;
    const projected = r.stats.costUsd + (this.inflight + 1) * this.callUsd;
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
      if (this.checkCap()) return;
      if (match.t < this.backoffUntilT) return; // tick() resumes after the backoff
      // Highest priority, then oldest.
      let bi = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i], b = this.queue[bi];
        const pa = TRIGGER_PRIORITY[a.trigger], pb = TRIGGER_PRIORITY[b.trigger];
        if (pa > pb || (pa === pb && a.enqueuedAt < b.enqueuedAt)) bi = i;
      }
      const req = this.queue.splice(bi, 1)[0];
      const s = match.byId.get(req.id);
      if (!s || !s.alive) {
        if (s) s.pending = false;
        continue;
      }
      const left = this.timeout - (match.t - req.enqueuedAt);
      if (left < MIN_SEND_MS) {
        this.stats.queueTimeouts++;
        this.heuristic(match, req, "fallback_timeout", `queued ${Math.round((match.t - req.enqueuedAt) / 1000)} s without a free slot`);
        continue;
      }
      this.dispatch(match, req, left);
    }
  }

  private dispatch(match: Match, req: Queued, budgetMs: number) {
    this.inflight++;
    const abort = new AbortController();
    this.aborts.add(abort);
    const observation = match.observe(req.id, req.trigger);
    this.call({ studentId: req.id, observation, signal: abort.signal, timeoutMs: budgetMs })
      .then((res) => {
        this.aborts.delete(abort);
        this.inflight--;
        if (abort.signal.aborted) return;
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
          match.applyDecision(req.id, res.act, { outcome: "ok", source: "llm", trigger: req.trigger, ...extra });
        } else if (res.outcome === "fallback_refusal") {
          match.recordRefusal(req.id, this.opts.model, res.refusalText);
          this.heuristic(match, req, "fallback_refusal", res.refusalText, extra);
        } else if (res.outcome === "fallback_timeout") {
          this.heuristic(match, req, "fallback_timeout", `no answer within ${Math.round((match.t - req.enqueuedAt) / 1000)} s of the request`, extra);
        } else if (res.outcome === "fallback_invalid") {
          this.heuristic(match, req, "fallback_invalid", res.invalidReason, extra);
        } else {
          if (res.errorKind === "auth") this.authFailed = true;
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
        this.pump();
      })
      .catch(() => {
        this.aborts.delete(abort);
        this.inflight--;
        this.heuristic(match, req, "fallback_error", "client error");
        this.pump();
      });
  }
}
