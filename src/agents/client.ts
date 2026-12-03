// LLM call for one agent decision. Shared by the browser game and the M1
// refusal spike so both exercise exactly the same request shape.

import Anthropic from "@anthropic-ai/sdk";
import type { ActInput, Effort, NamesMode, Observation } from "@/engine/types";
import { MAX_TOKENS, costUsd, timeoutMs, type Usage } from "@/config/models";
import { ACT_TOOL, validateAct } from "./tool";
import { buildSystem, renderObservation } from "./prompt";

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

export function makeClient(apiKey: string, browser: boolean): Anthropic {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: browser, maxRetries: 0 });
}

const ZERO: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function usageOf(msg: Anthropic.Message): Usage {
  const u = msg.usage;
  return {
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

/** Text-only replies that decline to play count as refusals. */
const DECLINE_RE = /\b(i can(?:'|no)t|i won'?t|i'm not able|i am not able|unable to (?:help|assist|continue|participate)|not comfortable|decline|refuse to)\b/i;

export async function callAgent(opts: {
  client: Anthropic;
  model: string;
  effort: Effort;
  studentId: string;
  mode: NamesMode;
  observation: Observation;
  signal?: AbortSignal;
  timeoutOverrideMs?: number;
}): Promise<AgentCallResult> {
  const { client, model, effort, studentId, mode, observation } = opts;
  const started = Date.now();
  const limit = opts.timeoutOverrideMs ?? timeoutMs(model, effort);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  const onOuterAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onOuterAbort);

  try {
    const msg = await client.messages.create(
      {
        model,
        max_tokens: MAX_TOKENS[effort],
        system: buildSystem(studentId, mode),
        tools: [ACT_TOOL as unknown as Anthropic.Tool],
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
        output_config: { effort },
        messages: [{ role: "user", content: renderObservation(observation) }],
      },
      { signal: controller.signal, timeout: limit },
    );
    const latencyMs = Date.now() - started;
    const usage = usageOf(msg);
    const cost = costUsd(model, usage);
    const base = { latencyMs, usage, costUsd: cost, stopReason: msg.stop_reason };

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

    const toolUse = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === "act");
    if (!toolUse) {
      if (text && DECLINE_RE.test(text)) return { ...base, outcome: "fallback_refusal", refusalText: text.slice(0, 300) };
      return { ...base, outcome: "fallback_invalid", invalidReason: `no act tool call (stop: ${msg.stop_reason}) ${text.slice(0, 120)}` };
    }
    const v = validateAct(toolUse.input);
    if (!v.ok) return { ...base, outcome: "fallback_invalid", rawInput: toolUse.input, invalidReason: v.reason };
    return { ...base, outcome: "ok", act: v.act, rawInput: toolUse.input };
  } catch (err) {
    const latencyMs = Date.now() - started;
    if (controller.signal.aborted && !opts.signal?.aborted) {
      return { outcome: "fallback_timeout", latencyMs, usage: ZERO, costUsd: 0 };
    }
    let errorKind: AgentCallResult["errorKind"] = "other";
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) errorKind = "auth";
    else if (err instanceof Anthropic.RateLimitError) errorKind = "rate_limit";
    else if (err instanceof Anthropic.APIConnectionError) errorKind = "network";
    else if (err instanceof Anthropic.InternalServerError) errorKind = "server";
    return {
      outcome: "fallback_error",
      latencyMs,
      usage: ZERO,
      costUsd: 0,
      errorKind,
      errorMessage: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onOuterAbort);
  }
}
