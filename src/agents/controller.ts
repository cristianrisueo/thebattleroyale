// LLM controller: schedules agent calls from the browser.
// - Concurrency 6. One pending decision per student (the engine guarantees it).
// - Priority queue by trigger (damaged first), oldest first within a priority.
// - The observation is rebuilt at dispatch time, so queue waits never feed stale data.
// - Every failure (timeout, refusal, invalid, error) falls back to the heuristic
//   for that one decision; the outcome is recorded on the decision event.
// - Spend cap: once actual + in-flight projected cost would pass the cap, all
//   remaining decisions go to the heuristics.

import type Anthropic from "@anthropic-ai/sdk";
import type { Effort, NamesMode } from "@/engine/types";
import { heuristicDecide } from "@/engine/heuristics";
import type { Controller, DecisionRequest, Match } from "@/engine/match";
import type { GameRunner } from "@/store/game";
import { callAgent } from "./client";
import { CONCURRENCY, perCallUsd } from "./cost";

const PRIORITY: Record<string, number> = { damaged: 7, alliance_proposal: 6, message: 5, spotted: 4, zone_threat: 3, arrived: 2, heartbeat: 1 };

export class LLMController implements Controller {
  private queue: DecisionRequest[] = [];
  private inflight = 0;
  private aborts = new Set<AbortController>();
  private capReached = false;
  private authFailed = false;
  private backoffUntil = 0;
  private degradedTimer: ReturnType<typeof setTimeout> | null = null;
  private match: Match | null = null;
  private readonly callUsd: number;

  constructor(
    private opts: {
      client: Anthropic;
      model: string;
      effort: Effort;
      mode: NamesMode;
      spendCapUsd: number;
      runner: () => GameRunner | null;
    },
  ) {
    this.callUsd = perCallUsd(opts.model, opts.effort);
  }

  request(match: Match, req: DecisionRequest): void {
    this.match = match;
    if (this.capReached || this.authFailed) return this.heuristic(match, req, "heuristic", undefined);
    this.queue.push(req);
    this.pump();
  }

  stop() {
    for (const a of this.aborts) a.abort();
    this.aborts.clear();
    this.queue = [];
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

  private pump() {
    const match = this.match;
    if (!match) return;
    while (this.inflight < CONCURRENCY && this.queue.length) {
      if (match.ended) {
        this.queue = [];
        return;
      }
      if (this.checkCap()) return;
      if (Date.now() < this.backoffUntil) {
        setTimeout(() => this.pump(), this.backoffUntil - Date.now() + 10);
        return;
      }
      // Highest priority, then oldest.
      let bi = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i], b = this.queue[bi];
        if (PRIORITY[a.trigger] > PRIORITY[b.trigger] || (PRIORITY[a.trigger] === PRIORITY[b.trigger] && a.atMs < b.atMs)) bi = i;
      }
      const req = this.queue.splice(bi, 1)[0];
      const s = match.byId.get(req.id);
      if (!s || !s.alive) {
        if (s) s.pending = false;
        continue;
      }
      this.dispatch(match, req);
    }
  }

  private dispatch(match: Match, req: DecisionRequest) {
    this.inflight++;
    const abort = new AbortController();
    this.aborts.add(abort);
    const observation = match.observe(req.id, req.trigger);
    callAgent({ client: this.opts.client, model: this.opts.model, effort: this.opts.effort, studentId: req.id, mode: this.opts.mode, observation, signal: abort.signal })
      .then((res) => {
        this.aborts.delete(abort);
        this.inflight--;
        if (abort.signal.aborted) return;
        const r = this.opts.runner();
        r?.addUsage(res.usage, res.costUsd);
        const extra = { latencyMs: res.latencyMs, usage: res.usage, costUsd: res.costUsd };
        const s = match.byId.get(req.id);
        if (match.ended || !s || !s.alive) {
          if (s) s.pending = false;
        } else if (res.outcome === "ok" && res.act) {
          match.applyDecision(req.id, res.act, { outcome: "ok", source: "llm", trigger: req.trigger, ...extra });
        } else if (res.outcome === "fallback_refusal") {
          match.recordRefusal(req.id, this.opts.model, res.refusalText);
          this.heuristic(match, req, "fallback_refusal", res.refusalText, extra);
        } else if (res.outcome === "fallback_timeout") {
          this.heuristic(match, req, "fallback_timeout", `no answer within ${Math.round(res.latencyMs / 1000)} s`, extra);
        } else if (res.outcome === "fallback_invalid") {
          this.heuristic(match, req, "fallback_invalid", res.invalidReason, extra);
        } else {
          if (res.errorKind === "auth") this.authFailed = true;
          if (res.errorKind === "rate_limit") {
            this.backoffUntil = Date.now() + 4000;
            this.degrade("rate_limit");
          } else if (res.errorKind === "network" || res.errorKind === "server") {
            this.backoffUntil = Date.now() + 2000;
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
