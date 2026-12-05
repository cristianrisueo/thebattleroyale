// The closed model catalog (LAB-SPEC, Experiment rules). Only models listed
// here can be chosen, so every match in the archive is comparable. Updated by
// hand when providers ship new models: see docs/AGENTS.md, "Updating the catalog".
//
// IDs, prices and effort controls were checked on each provider's own docs on
// 2026-12-05; every entry carries its date and pages in `checked`.
//
// A key's own model list (each provider's list-models endpoint) is only used to
// check which of these models that key can reach.

import type { Effort } from "@/engine/types";

export type Provider = "anthropic" | "openai" | "google" | "xai";
export const PROVIDERS: readonly Provider[] = ["anthropic", "openai", "google", "xai"];
export const PROVIDER_LABEL: Record<Provider, string> = { anthropic: "Anthropic", openai: "OpenAI", google: "Google", xai: "xAI" };

export interface ModelPrice {
  /** USD per million tokens. */
  input: number;
  output: number;
  /** Prompt-cache write (Anthropic 5-minute writes; OpenAI cache writes). 0 where the provider does not bill writes. */
  cacheWrite5m: number;
  cacheRead: number;
}

export interface ModelSpec {
  /** The provider's API model ID (unique across the catalog). */
  id: string;
  provider: Provider;
  /** Size within the provider's line-up. xAI has no small model. */
  size: "small" | "medium" | "large";
  label: string; // "Sonnet 5.5"
  badge: string; // "SONNET 5.5"
  price: ModelPrice;
  /** Higher price tier for long prompts (all tokens of the request). We stay far below every threshold. */
  longContext?: { thresholdTokens: number; price: ModelPrice };
  /** A dated price change announced by the provider (e.g. an introductory price ending). */
  priceFrom?: { date: string; price: ModelPrice };
  /** How the lab's fixed medium effort is sent to this model (documentation; adapters apply it). */
  effortParam: string;
  /** Kept for the legacy single-model setup form (Anthropic only). */
  efforts: Effort[];
  defaultEffort: Effort;
  /** Whether tool_choice {type:"tool"} is accepted. We use auto everywhere anyway (see docs/DECISIONS.md). */
  forcedToolChoice: boolean;
  /** Latency scale used for timeouts. */
  speed: number;
  /** When the ID, prices and effort control were last checked, and on which provider pages. */
  checked: { date: string; docs: string[] };
}

export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/**
 * The lab compares models, not efforts: every experiment model runs at medium
 * effort where the provider supports it (LAB-SPEC, Experiment rules). Legacy
 * single-model settings may still pass their own effort (Anthropic only).
 */
export const LAB_EFFORT: Effort = "medium";

const ANTHROPIC_EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];
const MEDIUM_ONLY: Effort[] = ["medium"];

export const MODELS: ModelSpec[] = [
  // ───────── Anthropic ─────────
  {
    id: "claude-haiku-5-5",
    provider: "anthropic",
    size: "small",
    label: "Haiku 5.5",
    badge: "HAIKU 5.5",
    price: { input: 0.1, output: 0.5, cacheWrite5m: 0.125, cacheRead: 0.01 },
    longContext: { thresholdTokens: 100_000, price: { input: 0.5, output: 2.5, cacheWrite5m: 0.625, cacheRead: 0.05 } },
    effortParam: 'output_config.effort: "medium"',
    efforts: ANTHROPIC_EFFORTS,
    defaultEffort: "low",
    forcedToolChoice: true,
    speed: 0.7,
    checked: { date: "2026-12-05", docs: ["https://platform.claude.com/docs/en/about-claude/pricing", "https://platform.claude.com/docs/en/build-with-claude/effort"] },
  },
  {
    id: "claude-sonnet-5-5",
    provider: "anthropic",
    size: "medium",
    label: "Sonnet 5.5",
    badge: "SONNET 5.5",
    price: { input: 2, output: 10, cacheWrite5m: 2.5, cacheRead: 0.1 },
    effortParam: 'output_config.effort: "medium"',
    efforts: ANTHROPIC_EFFORTS,
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1,
    checked: { date: "2026-12-05", docs: ["https://platform.claude.com/docs/en/about-claude/pricing", "https://platform.claude.com/docs/en/build-with-claude/effort"] },
  },
  {
    id: "claude-opus-5-5",
    provider: "anthropic",
    size: "large",
    label: "Opus 5.5",
    badge: "OPUS 5.5",
    price: { input: 4, output: 20, cacheWrite5m: 5, cacheRead: 0.2 },
    effortParam: 'output_config.effort: "medium"',
    efforts: ANTHROPIC_EFFORTS,
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1.3,
    checked: { date: "2026-12-05", docs: ["https://platform.claude.com/docs/en/about-claude/pricing", "https://platform.claude.com/docs/en/build-with-claude/effort"] },
  },
  // ───────── Google (generateContent, thinkingLevel) ─────────
  {
    id: "gemini-3.5-flash-lite",
    provider: "google",
    size: "small",
    label: "Gemini 3.5 Flash-Lite",
    badge: "GEMINI 3.5 FLASH-LITE",
    price: { input: 0.3, output: 2.5, cacheWrite5m: 0, cacheRead: 0.03 },
    effortParam: 'generationConfig.thinkingConfig.thinkingLevel: "medium" (default is minimal)',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 0.8,
    checked: { date: "2026-12-05", docs: ["https://aistudio.google.com/docs/models/gemini-3.5-flash-lite", "https://aistudio.google.com/docs/pricing", "https://aistudio.google.com/docs/thinking"] },
  },
  {
    id: "gemini-3.8-flash",
    provider: "google",
    size: "medium",
    label: "Gemini 3.8 Flash",
    badge: "GEMINI 3.8 FLASH",
    // Introductory price through 2026-12-31; standard price from 2027-01-01.
    price: { input: 0.75, output: 3.75, cacheWrite5m: 0, cacheRead: 0.075 },
    priceFrom: { date: "2027-01-01", price: { input: 1.5, output: 7.5, cacheWrite5m: 0, cacheRead: 0.15 } },
    effortParam: 'generationConfig.thinkingConfig.thinkingLevel: "medium" (the default)',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1,
    checked: { date: "2026-12-05", docs: ["https://aistudio.google.com/docs/models/gemini-3.8-flash", "https://aistudio.google.com/docs/pricing", "https://aistudio.google.com/docs/thinking"] },
  },
  {
    // Replaces Gemini 4 Argon, which Google deprecated (its requests route here from 2026-12-15).
    // Stable; thinking levels low, medium, high; function calling; implicit caching only; no long-context tier.
    id: "gemini-4-carbon",
    provider: "google",
    size: "large",
    label: "Gemini 4 Carbon",
    badge: "GEMINI 4 CARBON",
    price: { input: 4, output: 20, cacheWrite5m: 0, cacheRead: 0.2 },
    effortParam: 'generationConfig.thinkingConfig.thinkingLevel: "medium"',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1.3,
    checked: { date: "2026-12-05", docs: ["https://aistudio.google.com/docs/models/gemini-4-carbon", "https://aistudio.google.com/docs/pricing", "https://aistudio.google.com/docs/thinking"] },
  },
  // ───────── OpenAI (Responses API, reasoning.effort) ─────────
  {
    id: "gpt-6-luna",
    provider: "openai",
    size: "small",
    label: "GPT-6 Luna",
    badge: "GPT-6 LUNA",
    price: { input: 0.1, output: 0.5, cacheWrite5m: 0.125, cacheRead: 0.01 },
    longContext: { thresholdTokens: 272_000, price: { input: 0.2, output: 0.75, cacheWrite5m: 0.25, cacheRead: 0.02 } },
    effortParam: 'reasoning.effort: "medium" (the default)',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 0.8,
    checked: { date: "2026-12-05", docs: ["https://developers.openai.com/api/docs/models/gpt-6-luna", "https://developers.openai.com/api/docs/pricing", "https://developers.openai.com/api/docs/guides/reasoning"] },
  },
  {
    id: "gpt-6.2-sol",
    provider: "openai",
    size: "medium",
    label: "GPT-6.2 Sol",
    badge: "GPT-6.2 SOL",
    price: { input: 2, output: 10, cacheWrite5m: 2.5, cacheRead: 0.1 },
    longContext: { thresholdTokens: 272_000, price: { input: 4, output: 15, cacheWrite5m: 5, cacheRead: 0.2 } },
    effortParam: 'reasoning.effort: "medium"',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1,
    checked: { date: "2026-12-05", docs: ["https://developers.openai.com/api/docs/models/gpt-6.2-sol", "https://developers.openai.com/api/docs/pricing", "https://developers.openai.com/api/docs/guides/reasoning"] },
  },
  {
    id: "gpt-6.2-astra",
    provider: "openai",
    size: "large",
    label: "GPT-6.2 Astra",
    badge: "GPT-6.2 ASTRA",
    price: { input: 8, output: 40, cacheWrite5m: 10, cacheRead: 0.4 },
    longContext: { thresholdTokens: 272_000, price: { input: 16, output: 60, cacheWrite5m: 20, cacheRead: 0.8 } },
    effortParam: 'reasoning.effort: "medium"',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1.3,
    checked: { date: "2026-12-05", docs: ["https://developers.openai.com/api/docs/models/gpt-6.2-astra", "https://developers.openai.com/api/docs/pricing", "https://developers.openai.com/api/docs/guides/reasoning"] },
  },
  // ───────── xAI (Responses API, reasoning on at medium) ─────────
  {
    id: "grok-4.3",
    provider: "xai",
    size: "medium",
    label: "Grok 4.3",
    badge: "GROK 4.3",
    price: { input: 1.25, output: 2.5, cacheWrite5m: 0, cacheRead: 0.2 },
    longContext: { thresholdTokens: 200_000, price: { input: 2.5, output: 5, cacheWrite5m: 0, cacheRead: 0.4 } },
    effortParam: 'reasoning.effort: "medium" (reasoning variant; the default is low, "none" turns it off)',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1,
    checked: { date: "2026-12-05", docs: ["https://docs.grok.com/docs/models/grok-4.3", "https://docs.grok.com/docs/pricing", "https://docs.grok.com/docs/guides/reasoning"] },
  },
  {
    id: "grok-4.7",
    provider: "xai",
    size: "large",
    label: "Grok 4.7",
    badge: "GROK 4.7",
    price: { input: 2, output: 6, cacheWrite5m: 0, cacheRead: 0.5 },
    longContext: { thresholdTokens: 200_000, price: { input: 4, output: 12, cacheWrite5m: 0, cacheRead: 1 } },
    effortParam: 'reasoning.effort: "medium" (always reasoning; the default is high)',
    efforts: MEDIUM_ONLY,
    defaultEffort: "medium",
    forcedToolChoice: true,
    speed: 1.3,
    checked: { date: "2026-12-05", docs: ["https://docs.grok.com/docs/models/grok-4.7", "https://docs.grok.com/docs/pricing", "https://docs.grok.com/docs/guides/reasoning"] },
  },
];

/**
 * Models that left the catalog. They cannot be chosen any more, but archived
 * sessions that used them still validate, show their label and price their usage.
 */
export const RETIRED_MODELS: ModelSpec[] = [
  {
    id: "claude-fable-5-2",
    provider: "anthropic",
    size: "large",
    label: "Fable 5.2",
    badge: "FABLE 5.2",
    price: { input: 8, output: 40, cacheWrite5m: 10, cacheRead: 0.2 },
    effortParam: 'output_config.effort',
    efforts: ANTHROPIC_EFFORTS,
    defaultEffort: "low",
    forcedToolChoice: false,
    speed: 1.6,
    checked: { date: "2026-12-05", docs: ["https://platform.claude.com/docs/en/about-claude/pricing"] },
  },
];

/** Catalog and retired models (lookups for labels, prices and archive validation). */
export const MODEL_BY_ID: Record<string, ModelSpec> = Object.fromEntries([...MODELS, ...RETIRED_MODELS].map((m) => [m.id, m]));
const CATALOG = new Set(MODELS.map((m) => m.id));

export function isCatalogModel(id: string): boolean {
  return CATALOG.has(id);
}

export function providerOf(modelId: string): Provider | null {
  return MODEL_BY_ID[modelId]?.provider ?? null;
}

/** A match runs 1 to MAX_MATCH_MODELS models from this catalog. */
export const MAX_MATCH_MODELS = 4;

/** Catalog models only, unique, in the given order, at most MAX_MATCH_MODELS. */
export function catalogModels(ids: readonly string[]): string[] {
  return [...new Set(ids)].filter((id) => CATALOG.has(id)).slice(0, MAX_MATCH_MODELS);
}

/** The announcer always uses the cheapest Anthropic model, regardless of the agents' models. */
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
  /** Uncached input tokens. */
  input: number;
  /** Output tokens, thinking/reasoning included. */
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** The price in force on a date (dated provider price changes). */
export function priceOf(m: ModelSpec, at: Date = new Date()): ModelPrice {
  if (m.priceFrom && at.getTime() >= Date.parse(`${m.priceFrom.date}T00:00:00Z`)) return m.priceFrom.price;
  return m.price;
}

export function costUsd(modelId: string, u: Usage, at?: Date): number {
  const m = MODEL_BY_ID[modelId];
  if (!m) return 0;
  const prompt = u.input + u.cacheRead + u.cacheWrite;
  const p = m.longContext && prompt > m.longContext.thresholdTokens ? m.longContext.price : priceOf(m, at);
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite5m) / 1_000_000;
}

/**
 * Per-call token profile used by the pre-match estimate, calibrated from the
 * M1 refusal spike (see docs/RETRO.md). `output` includes thinking tokens.
 * Anthropic values are measured medians; the other providers are first
 * estimates (same prompt, medium effort) until scripts/provider-check.ts
 * measures them: update them from its per-model medians.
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
  // First estimates, medium effort only (see above).
  "gemini-3.5-flash-lite": { uncachedInput: 800, cachedPrefix: 2700, output: medium(500) },
  "gemini-3.8-flash": { uncachedInput: 800, cachedPrefix: 2700, output: medium(600) },
  "gemini-4-carbon": { uncachedInput: 800, cachedPrefix: 2700, output: medium(700) },
  "gpt-6-luna": { uncachedInput: 800, cachedPrefix: 2700, output: medium(500) },
  "gpt-6.2-sol": { uncachedInput: 800, cachedPrefix: 2700, output: medium(500) },
  "gpt-6.2-astra": { uncachedInput: 800, cachedPrefix: 2700, output: medium(500) },
  "grok-4.3": { uncachedInput: 800, cachedPrefix: 2700, output: medium(600) },
  "grok-4.7": { uncachedInput: 800, cachedPrefix: 2700, output: medium(700) },
};

function medium(n: number): Record<Effort, number> {
  return { low: n, medium: n, high: n, xhigh: n, max: n };
}
