// Anthropic adapter: the Messages API through `@anthropic-ai/sdk` in browser
// mode (the SDK uses fetch, so it runs in the page and in the match worker).
// The request shape is the one Phase 1 shipped and the M1 refusal spike measured.
//
// Normalization:
// - act tool: `tool_use` block named "act"; tool_choice auto with parallel tool use off.
// - effort: `output_config.effort` (the lab sends medium; legacy single-model matches may send another level).
// - refusals: `stop_reason: "refusal"` (with `stop_details`), or a text-only decline.
// - usage: input/output/cache read/cache write map one to one; output includes thinking.

import Anthropic from "@anthropic-ai/sdk";
import type { Effort } from "@/engine/types";
import { LAB_EFFORT } from "@/config/models";
import { ACT_TOOL } from "../tool";
import { answerFromText, answerFromToolArgs } from "./common";
import { ProviderHttpError, type DecisionCall, type KeyCheck, type ParsedAnswer, type ProviderAdapter } from "./types";

export function makeAnthropicClient(apiKey: string, browser: boolean): Anthropic {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: browser, maxRetries: 0 });
}

export function anthropicRequest(call: Omit<DecisionCall, "key" | "signal">, effort: Effort) {
  return {
    model: call.model,
    max_tokens: call.maxTokens,
    system: [
      { type: "text" as const, text: call.systemShared, cache_control: { type: "ephemeral" as const } },
      { type: "text" as const, text: call.systemStudent },
    ],
    tools: [ACT_TOOL as unknown as Anthropic.Tool],
    tool_choice: { type: "auto" as const, disable_parallel_tool_use: true },
    output_config: { effort },
    messages: [{ role: "user" as const, content: call.user }],
  };
}

export function parseAnthropic(msg: Anthropic.Message): ParsedAnswer {
  const u = msg.usage;
  const usage = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
  const base = { usage, stopReason: msg.stop_reason };
  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join(" ")
    .trim();
  if (msg.stop_reason === "refusal") {
    const details = (msg as unknown as { stop_details?: { category?: string | null; explanation?: string | null } }).stop_details;
    const why = [details?.category, details?.explanation, text].filter(Boolean).join(" · ");
    return { ...base, outcome: "fallback_refusal", refusalText: (why || "refusal").slice(0, 300) };
  }
  const toolUse = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === ACT_TOOL.name);
  if (toolUse) return answerFromToolArgs(toolUse.input, base);
  return answerFromText(text, `stop: ${msg.stop_reason}`, base);
}

/** SDK errors → the shared classification (HTTP status, or a network TypeError). */
function rethrow(err: unknown): never {
  if (err instanceof Anthropic.APIConnectionError && !(err instanceof Anthropic.APIConnectionTimeoutError)) throw new TypeError(err.message);
  if (err instanceof Anthropic.APIError && typeof err.status === "number") throw new ProviderHttpError(err.status, err.message);
  throw err;
}

/** One decision with a given client (the setup form may hand the controller its own client). */
export async function anthropicDecide(client: Anthropic, call: DecisionCall & { effort?: Effort }): Promise<ParsedAnswer> {
  try {
    const msg = await client.messages.create(anthropicRequest(call, call.effort ?? LAB_EFFORT), { signal: call.signal });
    return parseAnthropic(msg);
  } catch (e) {
    rethrow(e);
  }
}

// One client per key, reused across calls (keys never leave this module's memory).
let cached: { key: string; client: Anthropic } | null = null;
function clientFor(key: string): Anthropic {
  if (cached?.key !== key) cached = { key, client: makeAnthropicClient(key, true) };
  return cached.client;
}

export const anthropicAdapter: ProviderAdapter = {
  provider: "anthropic",
  decide: (call) => anthropicDecide(clientFor(call.key), call),
  async listModels(key): Promise<KeyCheck> {
    try {
      const page = await clientFor(key).models.list({ limit: 100 });
      return { status: "valid", models: page.data.map((m) => m.id) };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: "denied" };
      return { status: "unknown", note: "Couldn't reach the Models API — showing the default list." };
    }
  },
};
