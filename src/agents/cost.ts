// Pre-match cost estimate. Decisions per match are capped by the scheduler's
// throughput (concurrency × match length ÷ latency) and by how many decisions a
// match generates at most (heuristic balance runs: median ≈ 1,800). Latency and
// tokens per call were measured in the M1 spike (docs/RETRO.md).

import { MODEL_BY_ID, TOKEN_PROFILE, costUsd } from "@/config/models";
import type { Effort } from "@/engine/types";

export const CONCURRENCY = 6;
const MAX_DECISIONS = 1800;
const MATCH_SECONDS = 375; // median match length ≈ 6:15

/** Median seconds per call by effort (spike medians; medium/xhigh interpolated). */
const LATENCY_S: Record<string, Record<Effort, number>> = {
  "claude-haiku-5-5": { low: 2.5, medium: 2.7, high: 2.9, xhigh: 6, max: 10.9 },
  "claude-sonnet-5-5": { low: 2.1, medium: 2.7, high: 3.3, xhigh: 9, max: 15.9 },
  "claude-opus-5-5": { low: 3.4, medium: 3.9, high: 4.3, xhigh: 9, max: 15.3 },
  "claude-fable-5-2": { low: 2.6, medium: 3.0, high: 3.5, xhigh: 5.5, max: 7.5 },
};

export function perCallUsd(model: string, effort: Effort): number {
  const p = TOKEN_PROFILE[model];
  if (!p) return 0;
  return costUsd(model, { input: p.uncachedInput, output: p.output[effort], cacheRead: p.cachedPrefix, cacheWrite: 0 });
}

export function expectedDecisions(model: string, effort: Effort): number {
  const lat = LATENCY_S[model]?.[effort] ?? 4;
  return Math.min(MAX_DECISIONS, Math.round((CONCURRENCY * MATCH_SECONDS) / lat));
}

export function estimateMatch(model: string, effort: Effort): { low: number; high: number } | null {
  if (!MODEL_BY_ID[model]) return null;
  const n = expectedDecisions(model, effort);
  const call = perCallUsd(model, effort);
  // A few cache writes of the shared prefix (one per 5-minute window) and ~10 announcer calls on Haiku.
  const extras = (2 * 2700 * MODEL_BY_ID[model].price.cacheWrite5m) / 1e6 + 10 * perCallUsd("claude-haiku-5-5", "low");
  return { low: n * 0.75 * call * 0.85 + extras, high: n * call * 1.3 + extras };
}
