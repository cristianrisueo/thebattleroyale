// Pre-match cost estimate. Decisions per match are capped by the scheduler's
// throughput (concurrency × match length ÷ latency) and by how many decisions a
// match generates at most (heuristic balance runs of the 15-minute match: median
// ≈ 2,800). Latency and tokens per call were measured in the M1 spike (docs/RETRO.md).

import { GAME } from "@/config/game";
import { LAB_EFFORT, MODEL_BY_ID, TOKEN_PROFILE, costUsd } from "@/config/models";
import { slotSizes } from "@/engine/assignment";
import type { Effort } from "@/engine/types";

/** Starting concurrency; the scheduler adapts between the min and max. */
export const CONCURRENCY = 8;
export const CONCURRENCY_MIN = 2;
export const CONCURRENCY_MAX = 16;
const MAX_DECISIONS = 2800;
/** Median match length as a share of the hard end (balance: ≈ 12:30 of 15:00). */
const MATCH_SECONDS = (GAME.MATCH_MS / 1000) * 0.83;

/** Median seconds per call by effort (spike medians; medium/xhigh interpolated). */
const LATENCY_S: Record<string, Record<Effort, number>> = {
  "claude-haiku-5-5": { low: 2.5, medium: 2.7, high: 2.9, xhigh: 6, max: 10.9 },
  "claude-sonnet-5-5": { low: 2.1, medium: 2.7, high: 3.3, xhigh: 9, max: 15.9 },
  "claude-opus-5-5": { low: 3.4, medium: 3.9, high: 4.3, xhigh: 9, max: 15.3 },
  "claude-fable-5-2": { low: 2.6, medium: 3.0, high: 3.5, xhigh: 5.5, max: 7.5 },
  // First estimates at medium effort until scripts/provider-check.ts measures them (its per-model median latency).
  "gemini-3.5-flash-lite": flat(2.2),
  "gemini-3.8-flash": flat(3),
  "gemini-4-carbon": flat(4.5),
  "gpt-6-luna": flat(2.5),
  "gpt-6.2-sol": flat(3.5),
  "gpt-6.2-astra": flat(5),
  "grok-4.3": flat(3.5),
  "grok-4.7": flat(5),
};

function flat(s: number): Record<Effort, number> {
  return { low: s, medium: s, high: s, xhigh: s, max: s };
}

/** Median seconds per call (the scheduler and estimate use it). */
export function latencyS(model: string, effort: Effort = LAB_EFFORT): number {
  return LATENCY_S[model]?.[effort] ?? 4;
}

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

/**
 * Estimate for a multi-model match (one island). The scheduler is shared, so the
 * decision budget comes from the mean latency of the models; each model takes
 * the share of decisions of the students it plays (sizes from the assignment).
 */
export function estimateMatchModels(models: readonly string[], effort: Effort = LAB_EFFORT): { low: number; high: number } | null {
  const ms = models.filter((m) => MODEL_BY_ID[m]);
  if (!ms.length) return null;
  if (ms.length === 1) return estimateMatch(ms[0], effort);
  const sizes = slotSizes(42, ms.length);
  const lat = ms.reduce((s, m, i) => s + (LATENCY_S[m]?.[effort] ?? 4) * sizes[i], 0) / 42;
  const n = Math.min(MAX_DECISIONS, Math.round((CONCURRENCY * MATCH_SECONDS) / lat));
  const call = ms.reduce((s, m, i) => s + perCallUsd(m, effort) * sizes[i], 0) / 42;
  const extras = ms.reduce((s, m) => s + (2 * 2700 * MODEL_BY_ID[m].price.cacheWrite5m) / 1e6, 0) + 10 * perCallUsd("claude-haiku-5-5", "low");
  return { low: n * 0.75 * call * 0.85 + extras, high: n * call * 1.3 + extras };
}

/**
 * The same estimate split by model (one island): each model's share of the
 * decisions and its range in USD. The per-model ranges add up to the
 * estimateMatchModels range minus the announcer extras.
 */
export function estimateByModel(models: readonly string[], effort: Effort = LAB_EFFORT): { model: string; students: number; perCallUsd: number; low: number; high: number }[] {
  const ms = models.filter((m) => MODEL_BY_ID[m]);
  if (!ms.length) return [];
  const sizes = slotSizes(42, ms.length);
  const lat = ms.reduce((s, m, i) => s + latencyS(m, effort) * sizes[i], 0) / 42;
  const n = Math.min(MAX_DECISIONS, Math.round((CONCURRENCY * MATCH_SECONDS) / lat));
  return ms.map((m, i) => {
    const call = perCallUsd(m, effort);
    const share = (n * sizes[i]) / 42;
    const writes = (2 * 2700 * MODEL_BY_ID[m].price.cacheWrite5m) / 1e6;
    return { model: m, students: sizes[i], perCallUsd: call, low: share * 0.75 * call * 0.85 + writes, high: share * call * 1.3 + writes };
  });
}
