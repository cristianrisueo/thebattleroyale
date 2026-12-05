// Responses API core, shared by OpenAI (api.openai.com) and xAI (api.x.ai),
// which serve the same shape: `POST /v1/responses` with function tools,
// `reasoning.effort`, `store: false` (nothing kept server-side), and
// `GET /v1/models` to list what a key can reach.
//
// Normalization:
// - act tool: the first `function_call` item named "act"; `arguments` is a JSON string.
// - refusals: a message content part `{type: "refusal"}`, `incomplete_details.reason:
//   "content_filter"`, or a text-only decline.
// - usage: `input_tokens` includes cache reads (`input_tokens_details.cached_tokens`) and,
//   on OpenAI, cache writes (`input_tokens_details.cache_write_tokens`, 1.25x input);
//   output = `total_tokens - input_tokens`, which counts reasoning tokens on both
//   providers (OpenAI includes them in `output_tokens`, xAI reports them apart).

import { ACT_TOOL } from "../tool";
import { answerFromText, answerFromToolArgs, fetchJson, num, ZERO_USAGE } from "./common";
import { ProviderHttpError, type DecisionCall, type KeyCheck, type ParsedAnswer, type Provider, type ProviderAdapter } from "./types";

interface ResponsesConfig {
  provider: Provider;
  baseUrl: string;
}

/** The act tool in Responses form (non-strict: most fields are optional by action). */
export const RESPONSES_ACT_TOOL = {
  type: "function" as const,
  name: ACT_TOOL.name,
  description: ACT_TOOL.description,
  parameters: ACT_TOOL.input_schema,
  strict: false,
};

export function responsesRequest(call: Omit<DecisionCall, "key" | "signal">) {
  return {
    model: call.model,
    // Shared rules first, so the provider's automatic prompt cache reuses the prefix across students.
    instructions: `${call.systemShared}\n\n${call.systemStudent}`,
    input: [{ role: "user", content: call.user }],
    tools: [RESPONSES_ACT_TOOL],
    tool_choice: "auto",
    parallel_tool_calls: false,
    reasoning: { effort: "medium" },
    max_output_tokens: call.maxTokens,
    store: false,
  };
}

interface ResponsesBody {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: { type?: string; name?: string; arguments?: unknown; content?: { type?: string; text?: string; refusal?: string }[] }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
  };
}

export function responsesUsage(u: ResponsesBody["usage"]) {
  if (!u) return { ...ZERO_USAGE };
  const inputAll = num(u.input_tokens);
  const cached = Math.min(num(u.input_tokens_details?.cached_tokens), inputAll);
  const written = Math.min(num(u.input_tokens_details?.cache_write_tokens), inputAll - cached);
  const total = num(u.total_tokens);
  const output = total > inputAll ? total - inputAll : num(u.output_tokens) + num(u.output_tokens_details?.reasoning_tokens);
  return { input: inputAll - cached - written, output, cacheRead: cached, cacheWrite: written };
}

export function parseResponses(body: unknown): ParsedAnswer {
  const b = (body ?? {}) as ResponsesBody;
  const base = { usage: responsesUsage(b.usage), stopReason: b.incomplete_details?.reason ?? b.status ?? null };
  const items = Array.isArray(b.output) ? b.output : [];
  const texts: string[] = [];
  for (const it of items) {
    if (it.type !== "message" || !Array.isArray(it.content)) continue;
    for (const c of it.content) {
      if (c.type === "refusal") return { ...base, outcome: "fallback_refusal", refusalText: (c.refusal || "refusal").slice(0, 300) };
      if (c.type === "output_text" && c.text) texts.push(c.text);
    }
  }
  if (b.incomplete_details?.reason === "content_filter") return { ...base, outcome: "fallback_refusal", refusalText: ["content_filter", ...texts].join(" · ").slice(0, 300) };
  const call = items.find((it) => it.type === "function_call" && it.name === ACT_TOOL.name);
  if (call) return answerFromToolArgs(call.arguments, base);
  return answerFromText(texts.join(" "), `status: ${b.status ?? "?"}${b.incomplete_details?.reason ? `, ${b.incomplete_details.reason}` : ""}`, base);
}

export function responsesAdapter(cfg: ResponsesConfig): ProviderAdapter {
  return {
    provider: cfg.provider,
    async decide(call) {
      const body = await fetchJson(`${cfg.baseUrl}/responses`, {
        headers: { authorization: `Bearer ${call.key}` },
        body: responsesRequest(call),
        signal: call.signal,
      });
      return parseResponses(body);
    },
    async listModels(key, signal): Promise<KeyCheck> {
      try {
        const j = (await fetchJson(`${cfg.baseUrl}/models`, { headers: { authorization: `Bearer ${key}` }, signal })) as { data?: { id?: string }[] };
        return { status: "valid", models: (j.data ?? []).map((m) => m.id ?? "").filter(Boolean) };
      } catch (e) {
        // xAI answers an unknown key with 400; OpenAI with 401.
        if (e instanceof ProviderHttpError && (e.status === 400 || e.status === 401 || e.status === 403)) return { status: "denied" };
        return { status: "unknown", note: "Couldn't reach the provider's model list." };
      }
    },
  };
}

export const openaiAdapter = responsesAdapter({ provider: "openai", baseUrl: "https://api.openai.com/v1" });
export const xaiAdapter = responsesAdapter({ provider: "xai", baseUrl: "https://api.x.ai/v1" });
