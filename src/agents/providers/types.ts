// Shared shapes of the provider adapters (one per provider: Anthropic, OpenAI,
// Google, xAI). Each adapter turns one agent decision into a request to its
// provider and the answer back into the game's format: the act tool call, a
// refusal, or an invalid answer, plus token usage normalized to `Usage`.
// Adapters use fetch only (no DOM), so they run in the page and in the match worker.

import type { ActInput, Effort } from "@/engine/types";
import type { Provider, Usage } from "@/config/models";

export type { Provider };

/** The player's keys, one per provider. Kept in the browser; each is sent only to its own provider. */
export type ProviderKeys = Partial<Record<Provider, string>>;

export type DecisionOutcome = "ok" | "fallback_timeout" | "fallback_refusal" | "fallback_invalid" | "fallback_error";

export interface AgentCallResult {
  outcome: DecisionOutcome;
  act?: ActInput;
  rawInput?: unknown;
  latencyMs: number;
  usage: Usage;
  costUsd: number;
  refusalText?: string;
  invalidReason?: string;
  errorKind?: "auth" | "rate_limit" | "network" | "server" | "other";
  errorMessage?: string;
  stopReason?: string | null;
}

/** One decision for one student, provider-agnostic. */
export interface DecisionCall {
  model: string;
  key: string;
  /** Shared rules (identical for every student: the providers' prompt caches reuse it). */
  systemShared: string;
  /** The student's own block. */
  systemStudent: string;
  /** The rendered observation. */
  user: string;
  maxTokens: number;
  signal: AbortSignal;
  /** Anthropic only (legacy single-model matches); every other adapter sends medium. */
  effort?: Effort;
}

/** What an adapter makes of a provider response (pure: testable on recorded responses). */
export type ParsedAnswer = Omit<AgentCallResult, "latencyMs" | "costUsd">;

export type KeyCheck = { status: "valid"; models: string[] } | { status: "denied" } | { status: "unknown"; note: string };

export interface ProviderAdapter {
  provider: Provider;
  /** One decision. Throws ProviderHttpError / network errors; the caller classifies them. */
  decide(call: DecisionCall): Promise<ParsedAnswer>;
  /** The provider's model IDs this key can use (the catalog is intersected with it). */
  listModels(key: string, signal?: AbortSignal): Promise<KeyCheck>;
}

export class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
