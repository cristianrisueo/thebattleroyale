// Answer depth (LAB-SPEC: Quick, Balanced, Deep). Each level takes the best
// model and effort the player's keys reach, among catalog models with tools
// and reasoning; Deep is Sonnet at high effort with an Anthropic key. Large
// models (Opus, GPT-6.2 Astra, Gemini 4 Carbon) are only offered by hand in
// "Advanced", with their cost. The per-question estimate is a token model of a
// typical tool loop (calls grow as tool results pile up); the real cost comes
// from the usage each provider reports.

import { MODELS, MODEL_BY_ID, PROVIDERS, costUsd, providerOf, type Provider } from "@/config/models";
import type { AnalystEffort, Depth, ModelChoice } from "./types";

/** Preference per level: the first one whose provider has a key wins. */
export const DEPTH_LADDER: Record<Depth, ModelChoice[]> = {
  quick: [
    { model: "claude-haiku-5-5", effort: "low" },
    { model: "gpt-6-luna", effort: "low" },
    { model: "gemini-3.5-flash-lite", effort: "low" },
    { model: "grok-4.3", effort: "low" },
  ],
  balanced: [
    { model: "claude-sonnet-5-5", effort: "medium" },
    { model: "gpt-6.2-sol", effort: "medium" },
    { model: "gemini-3.8-flash", effort: "medium" },
    { model: "grok-4.3", effort: "medium" },
  ],
  deep: [
    { model: "claude-sonnet-5-5", effort: "high" },
    { model: "gpt-6.2-sol", effort: "high" },
    { model: "gemini-3.8-flash", effort: "high" },
    { model: "grok-4.7", effort: "high" },
  ],
};

export const DEPTH_EFFORT: Record<Depth, AnalystEffort> = { quick: "low", balanced: "medium", deep: "high" };

/** Providers with a key. */
export function providersWithKeys(keys: Partial<Record<Provider, string>>): Provider[] {
  return PROVIDERS.filter((p) => !!keys[p]);
}

/** The model a depth uses with these keys, or null without any key. */
export function choiceFor(depth: Depth, providers: readonly Provider[]): ModelChoice | null {
  return DEPTH_LADDER[depth].find((c) => providers.includes(providerOf(c.model)!)) ?? null;
}

/** Every catalog model the keys reach (Advanced), in catalog order. */
export function advancedModels(providers: readonly Provider[]): string[] {
  return MODELS.filter((m) => providers.includes(m.provider)).map((m) => m.id);
}

/** Output cap per call (thinking included). */
export const MAX_TOKENS: Record<AnalystEffort, number> = { low: 4096, medium: 8192, high: 16000 };
/** Model calls per question at most (lookups plus the answer). */
export const MAX_CALLS = 8;

/** A typical question: calls, prompt size (system + tools), growth per call, output per call. */
const ESTIMATE = {
  calls: { low: 3, medium: 4, high: 5 } as Record<AnalystEffort, number>,
  base: 3600,
  grow: 1800,
  output: { low: 300, medium: 650, high: 1100 } as Record<AnalystEffort, number>,
};

/**
 * Estimated USD per question. Anthropic calls cache the prompt prefix
 * explicitly (writes at the cache-write price, reads after); OpenAI, Google
 * and xAI cache repeated prefixes on their own, so the prefix of each later
 * call is priced as a cache read.
 */
export function estimateQuestionUsd(c: ModelChoice): number {
  const spec = MODEL_BY_ID[c.model];
  if (!spec) return 0;
  const anthropic = spec.provider === "anthropic";
  let total = 0;
  for (let i = 0; i < ESTIMATE.calls[c.effort]; i++) {
    const fresh = i === 0 ? ESTIMATE.base : ESTIMATE.grow;
    const prefix = i === 0 ? 0 : ESTIMATE.base + (i - 1) * ESTIMATE.grow;
    total += costUsd(c.model, { input: anthropic ? 0 : fresh, cacheWrite: anthropic ? fresh : 0, cacheRead: prefix, output: ESTIMATE.output[c.effort] });
  }
  return total;
}
