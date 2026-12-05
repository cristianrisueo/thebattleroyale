// LLM call for one agent decision, routed to the model's provider adapter
// (src/agents/providers). Shared by the browser game, the match worker and the
// scripts, so all of them exercise exactly the same request shapes.

import type Anthropic from "@anthropic-ai/sdk";
import type { Effort, Observation } from "@/engine/types";
import { LAB_EFFORT, MAX_TOKENS, costUsd, providerOf, timeoutMs } from "@/config/models";
import { renderObservation, sharedSystemBlock, studentSystemBlock } from "./prompt";
import { ADAPTERS, anthropicDecide, makeAnthropicClient, type AgentCallResult, type DecisionCall, type ProviderKeys } from "./providers";
import { classifyError, ZERO_USAGE } from "./providers/common";

export type { AgentCallResult, DecisionOutcome, ProviderKeys } from "./providers";

/** Anthropic SDK client (kept for the Phase 1 setup form and scripts). */
export function makeClient(apiKey: string, browser: boolean): Anthropic {
  return makeAnthropicClient(apiKey, browser);
}

/**
 * Output cap for non-Anthropic models at medium effort. Their caps count
 * reasoning tokens (OpenAI, Google), so they get more headroom than
 * MAX_TOKENS.medium; only tokens actually produced are billed.
 */
export const REASONING_MAX_TOKENS = 8192;

export async function callAgent(opts: {
  /** Anthropic client; when absent, `keys.anthropic` is used. */
  client?: Anthropic | null;
  /** The player's keys, one per provider; each is only sent to its own provider. */
  keys?: ProviderKeys;
  model: string;
  effort: Effort;
  studentId: string;
  observation: Observation;
  signal?: AbortSignal;
  timeoutOverrideMs?: number;
}): Promise<AgentCallResult> {
  const { model, studentId, observation } = opts;
  const provider = providerOf(model);
  // The lab fixes medium effort; only Anthropic accepts the legacy per-match effort.
  const effort = provider === "anthropic" ? opts.effort : LAB_EFFORT;
  const started = Date.now();
  const limit = opts.timeoutOverrideMs ?? timeoutMs(model, effort);
  const key = provider ? opts.keys?.[provider] : undefined;
  if (!provider || (!key && !(provider === "anthropic" && opts.client))) {
    return { outcome: "fallback_error", latencyMs: 0, usage: { ...ZERO_USAGE }, costUsd: 0, errorKind: "auth", errorMessage: provider ? `no ${provider} key` : `unknown model ${model}` };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  const onOuterAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onOuterAbort);

  const call: DecisionCall = {
    model,
    key: key ?? "",
    systemShared: sharedSystemBlock(),
    systemStudent: studentSystemBlock(studentId),
    user: renderObservation(observation),
    maxTokens: provider === "anthropic" ? MAX_TOKENS[effort] : REASONING_MAX_TOKENS,
    signal: controller.signal,
    effort,
  };

  try {
    const parsed = provider === "anthropic" && opts.client ? await anthropicDecide(opts.client, call) : await ADAPTERS[provider].decide(call);
    return { ...parsed, latencyMs: Date.now() - started, costUsd: costUsd(model, parsed.usage) };
  } catch (err) {
    const latencyMs = Date.now() - started;
    if (controller.signal.aborted && !opts.signal?.aborted) return { outcome: "fallback_timeout", latencyMs, usage: { ...ZERO_USAGE }, costUsd: 0 };
    return { outcome: "fallback_error", latencyMs, usage: { ...ZERO_USAGE }, costUsd: 0, ...classifyError(err) };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onOuterAbort);
  }
}
