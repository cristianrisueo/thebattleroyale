// Model catalogue. Prices, effort levels and tool-choice rules were checked
// against https://platform.claude.com/docs (pricing, effort, thinking pages) on
// 2026-12-03. Only models listed here can be selected (the Models API list is
// intersected with this file).

import type { Effort } from "@/engine/types";

export interface ModelPrice {
  /** USD per million tokens. */
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheRead: number;
}

export interface ModelSpec {
  id: string;
  label: string; // "Sonnet 5.5"
  badge: string; // "SONNET 5.5"
  price: ModelPrice;
  /** Higher price tier above this many prompt tokens (Haiku 5.5 only). We stay far below it. */
  longContext?: { thresholdTokens: number; price: ModelPrice };
  efforts: Effort[];
  defaultEffort: Effort;
  /** Whether tool_choice {type:"tool"} is accepted. We use auto everywhere anyway (see docs/DECISIONS.md). */
  forcedToolChoice: boolean;
  /** Latency scale used for timeouts. */
  speed: number;
}

export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/**
 * The lab compares models, not efforts: every experiment model runs at medium
 * effort where the provider supports it (LAB-SPEC, Experiment rules). Legacy
 * single-model settings may still pass their own effort.
 */
export const LAB_EFFORT: Effort = "medium";

/** A match runs 1 to MAX_MATCH_MODELS models from this catalog. */
export const MAX_MATCH_MODELS = 4;

/** Catalog models only, unique, in the given order, at most MAX_MATCH_MODELS. */
export function catalogModels(ids: readonly string[]): string[] {
  return [...new Set(ids)].filter((id) => id in MODEL_BY_ID).slice(0, MAX_MATCH_MODELS);
}

export const MODELS: ModelSpec[] = [
  {
    id: "claude-haiku-5-5",
    label: "Haiku 5.5",
    badge: "HAIKU 5.5",
    price: { input: 0.1, output: 0.5, cacheWrite5m: 0.125, cacheRead: 0.01 },
    longContext: { thresholdTokens: 100_000, price: { input: 0.5, output: 2.5, cacheWrite5m: 0.625, cacheRead: 0.05 } },
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    forcedToolChoice: true,
    speed: 0.7,
  },
  {
    id: "claude-sonnet-5-5",
    label: "Sonnet 5.5",
    badge: "SONNET 5.5",
    price: { input: 2, output: 10, cacheWrite5m: 2.5, cacheRead: 0.1 },
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1,
  },
  {
    id: "claude-opus-5-5",
    label: "Opus 5.5",
    badge: "OPUS 5.5",
    price: { input: 4, output: 20, cacheWrite5m: 5, cacheRead: 0.2 },
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1.3,
  },
  {
    id: "claude-fable-5-2",
    label: "Fable 5.2",
    badge: "FABLE 5.2",
    price: { input: 8, output: 40, cacheWrite5m: 10, cacheRead: 0.2 },
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1.6,
  },
];

export const MODEL_BY_ID: Record<string, ModelSpec> = Object.fromEntries(MODELS.map((m) => [m.id, m]));

/** The announcer always uses the cheapest model, regardless of the chosen agent model. */
export const ANNOUNCER_MODEL = "claude-haiku-5-5";

/** max_tokens per effort level: total output cap including thinking. */
export const MAX_TOKENS: Record<Effort, number> = {
  low: 2048,
  medium: 4096,
  high: 8192,
  xhigh: 16000,
  max: 32000,
};

const BASE_TIMEOUT_MS: Record<Effort, number> = {
  low: 12_000,
  medium: 20_000,
  high: 32_000,
  xhigh: 55_000,
  max: 80_000,
};

export function timeoutMs(modelId: string, effort: Effort): number {
  const m = MODEL_BY_ID[modelId];
  return Math.round(BASE_TIMEOUT_MS[effort] * (m?.speed ?? 1));
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export function costUsd(modelId: string, u: Usage): number {
  const m = MODEL_BY_ID[modelId];
  if (!m) return 0;
  const prompt = u.input + u.cacheRead + u.cacheWrite;
  const p = m.longContext && prompt > m.longContext.thresholdTokens ? m.longContext.price : m.price;
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite5m) / 1_000_000;
}

/**
 * Per-call token profile used by the pre-match estimate, calibrated from the
 * M1 refusal spike (see docs/RETRO.md). `output` includes thinking tokens.
 * Values are filled from measured medians; fallbacks are conservative guesses.
 */
export const TOKEN_PROFILE: Record<string, { uncachedInput: number; cachedPrefix: number; output: Record<Effort, number> }> = {
  // Measured in the M1 spike (216 calls): cached prefix ≈ 2,700 tokens (tools +
  // shared rules), uncached ≈ 560 (student block + observation). Output medians
  // for low/high/max were measured; medium/xhigh are interpolated. In-game
  // observations run longer than the fixtures, so uncached input is padded.
  "claude-haiku-5-5": { uncachedInput: 800, cachedPrefix: 2700, output: { low: 330, medium: 380, high: 420, xhigh: 1200, max: 2200 } },
  "claude-sonnet-5-5": { uncachedInput: 800, cachedPrefix: 2700, output: { low: 135, medium: 200, high: 275, xhigh: 1000, max: 2000 } },
  "claude-opus-5-5": { uncachedInput: 800, cachedPrefix: 2700, output: { low: 240, medium: 300, high: 380, xhigh: 800, max: 1320 } },
  "claude-fable-5-2": { uncachedInput: 800, cachedPrefix: 2700, output: { low: 150, medium: 230, high: 320, xhigh: 470, max: 620 } },
};
