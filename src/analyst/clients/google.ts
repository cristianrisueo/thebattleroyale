// Google Gemini generateContent for the analyst's tool loop (key in the
// x-goog-api-key header, as in the game's adapter).
// - tools: functionDeclarations in the OpenAPI subset (no additionalProperties,
//   enums only on strings).
// - effort: thinkingConfig.thinkingLevel.
// - the model's own content is sent back verbatim, so thought signatures on
//   function calls survive (Gemini needs them on the next call).

import { fetchJson } from "@/agents/providers/common";
import { googleUsage } from "@/agents/providers/google";
import type { ChatModel, ChatPart, ChatRequest, ChatResponse, ChatTurn, StopKind } from "../types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const PROVIDER = "google";
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

/** JSON Schema to Gemini's OpenAPI subset. */
export function geminiSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(geminiSchema);
  if (!s || typeof s !== "object") return s;
  const o = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "additionalProperties") continue;
    if (k === "enum" && o.type !== "string") continue;
    out[k] = k === "properties" && v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, geminiSchema(pv)])) : geminiSchema(v);
  }
  return out;
}

export function geminiContents(turns: ChatTurn[]): Record<string, unknown>[] {
  return turns.map((t) => {
    if (t.role === "user") return { role: "user", parts: [{ text: t.text }] };
    if (t.role === "assistant") {
      if (t.provider === PROVIDER && t.raw && typeof t.raw === "object") return t.raw as Record<string, unknown>;
      return { role: "model", parts: t.parts.filter((p) => p.type === "text").map((p) => ({ text: (p as { text: string }).text })) };
    }
    return {
      role: "user",
      parts: t.results.map((r) => {
        let result: unknown = r.content;
        try {
          result = JSON.parse(r.content);
        } catch {
          /* plain text result */
        }
        return { functionResponse: { name: r.name, ...(r.id.startsWith("g:") ? {} : { id: r.id }), response: { result } } };
      }),
    };
  });
}

export function geminiChatRequest(req: Omit<ChatRequest, "signal" | "model">) {
  return {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: geminiContents(req.turns),
    tools: [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.input_schema) })) }],
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { maxOutputTokens: req.maxTokens, thinkingConfig: { thinkingLevel: req.effort } },
  };
}

interface Body {
  candidates?: { finishReason?: string; content?: { role?: string; parts?: { text?: string; thought?: boolean; functionCall?: { id?: string; name?: string; args?: unknown } }[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: Parameters<typeof googleUsage>[0];
}

export function parseGeminiChat(body: unknown): ChatResponse {
  const b = (body ?? {}) as Body;
  const cand = b.candidates?.[0];
  const parts: ChatPart[] = [];
  (cand?.content?.parts ?? []).forEach((p, i) => {
    if (p.functionCall?.name) parts.push({ type: "tool_call", id: p.functionCall.id ?? `g:${i}`, name: p.functionCall.name, input: p.functionCall.args ?? {} });
    else if (p.text && !p.thought && p.text.trim()) parts.push({ type: "text", text: p.text });
  });
  const finish = cand?.finishReason ?? "";
  const blocked = b.promptFeedback?.blockReason ?? (BLOCKED.has(finish) ? finish : undefined);
  const stop: StopKind = blocked ? "refusal" : parts.some((p) => p.type === "tool_call") ? "tool_use" : finish === "MAX_TOKENS" ? "max_tokens" : finish === "STOP" ? "end" : "other";
  return { parts, raw: cand?.content ?? { role: "model", parts: [] }, provider: PROVIDER, usage: googleUsage(b.usageMetadata), stop, ...(blocked ? { refusal: blocked } : {}) };
}

export function googleChat(key: string): ChatModel {
  return {
    async complete(req) {
      const body = await fetchJson(`${BASE}/models/${encodeURIComponent(req.model)}:generateContent`, { headers: { "x-goog-api-key": key }, body: geminiChatRequest(req), signal: req.signal });
      return parseGeminiChat(body);
    },
  };
}
