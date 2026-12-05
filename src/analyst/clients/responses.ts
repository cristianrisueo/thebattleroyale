// OpenAI and xAI Responses API for the analyst's tool loop (same shape as the
// game's adapter: POST /v1/responses, function tools, reasoning.effort,
// store: false). Earlier turns are rebuilt as plain items (messages,
// function_call, function_call_output) without ids or reasoning items, so
// nothing has to be stored server-side between calls.

import { fetchJson, ZERO_USAGE } from "@/agents/providers/common";
import { responsesUsage } from "@/agents/providers/responses";
import type { ChatModel, ChatPart, ChatRequest, ChatResponse, ChatTurn, StopKind } from "../types";

export function responsesInput(turns: ChatTurn[]): Record<string, unknown>[] {
  const items: Record<string, unknown>[] = [];
  for (const t of turns) {
    if (t.role === "user") items.push({ role: "user", content: t.text });
    else if (t.role === "assistant") {
      for (const p of t.parts) {
        if (p.type === "text") items.push({ role: "assistant", content: p.text });
        else items.push({ type: "function_call", call_id: p.id, name: p.name, arguments: JSON.stringify(p.input ?? {}) });
      }
    } else for (const r of t.results) items.push({ type: "function_call_output", call_id: r.id, output: r.content });
  }
  return items;
}

export function responsesChatRequest(req: Omit<ChatRequest, "signal">) {
  return {
    model: req.model,
    instructions: req.system,
    input: responsesInput(req.turns),
    tools: req.tools.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: t.input_schema, strict: false })),
    tool_choice: "auto",
    reasoning: { effort: req.effort },
    max_output_tokens: req.maxTokens,
    store: false,
  };
}

interface Body {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: { type?: string; name?: string; call_id?: string; arguments?: unknown; content?: { type?: string; text?: string; refusal?: string }[] }[];
  usage?: Parameters<typeof responsesUsage>[0];
}

export function parseResponsesChat(body: unknown, provider: string): ChatResponse {
  const b = (body ?? {}) as Body;
  const parts: ChatPart[] = [];
  let refusal: string | undefined;
  for (const it of Array.isArray(b.output) ? b.output : []) {
    if (it.type === "function_call") {
      let input: unknown = {};
      try {
        input = typeof it.arguments === "string" ? JSON.parse(it.arguments || "{}") : (it.arguments ?? {});
      } catch {
        input = { _invalid: String(it.arguments).slice(0, 200) };
      }
      parts.push({ type: "tool_call", id: it.call_id ?? `call_${parts.length}`, name: it.name ?? "", input });
    } else if (it.type === "message" && Array.isArray(it.content)) {
      for (const c of it.content) {
        if (c.type === "output_text" && c.text?.trim()) parts.push({ type: "text", text: c.text });
        if (c.type === "refusal") refusal = c.refusal || "refusal";
      }
    }
  }
  const reason = b.incomplete_details?.reason;
  const stop: StopKind = refusal || reason === "content_filter" ? "refusal" : parts.some((p) => p.type === "tool_call") ? "tool_use" : reason === "max_output_tokens" ? "max_tokens" : b.status === "completed" ? "end" : "other";
  return { parts, raw: b.output ?? [], provider, usage: b.usage ? responsesUsage(b.usage) : { ...ZERO_USAGE }, stop, ...(stop === "refusal" ? { refusal: refusal ?? reason ?? "refusal" } : {}) };
}

export function responsesChat(provider: "openai" | "xai", key: string): ChatModel {
  const base = provider === "openai" ? "https://api.openai.com/v1" : "https://api.x.ai/v1";
  return {
    async complete(req) {
      const body = await fetchJson(`${base}/responses`, { headers: { authorization: `Bearer ${key}` }, body: responsesChatRequest(req), signal: req.signal });
      return parseResponsesChat(body, provider);
    },
  };
}

