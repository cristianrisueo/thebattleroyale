// Google adapter: Gemini API `generateContent` (generativelanguage.googleapis.com),
// the key in the `x-goog-api-key` header.
//
// Normalization:
// - act tool: a `functionDeclarations` entry; the answer is the first part with
//   `functionCall.name === "act"` (`args` is already an object). Thought parts are skipped.
// - effort: `thinkingConfig.thinkingLevel: "medium"` (never together with thinkingBudget).
// - refusals: `promptFeedback.blockReason`, or a finishReason of SAFETY,
//   PROHIBITED_CONTENT, BLOCKLIST, SPII or RECITATION, or a text-only decline.
// - usage: `promptTokenCount` includes `cachedContentTokenCount`; thinking tokens
//   (`thoughtsTokenCount`) are billed as output, so output = candidates + thoughts.

import { ACT_TOOL } from "../tool";
import { answerFromText, answerFromToolArgs, fetchJson, num, ZERO_USAGE } from "./common";
import { ProviderHttpError, type DecisionCall, type KeyCheck, type ParsedAnswer, type ProviderAdapter } from "./types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Finish reasons that mean the provider's safety layer stopped the answer. */
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY"]);

/** The act tool as a Gemini function declaration (OpenAPI subset: no additionalProperties). */
export const GOOGLE_ACT_TOOL = (() => {
  const { additionalProperties: _drop, ...parameters } = ACT_TOOL.input_schema;
  void _drop;
  return { name: ACT_TOOL.name, description: ACT_TOOL.description, parameters };
})();

export function googleRequest(call: Omit<DecisionCall, "key" | "signal">) {
  return {
    systemInstruction: { parts: [{ text: call.systemShared }, { text: call.systemStudent }] },
    contents: [{ role: "user", parts: [{ text: call.user }] }],
    tools: [{ functionDeclarations: [GOOGLE_ACT_TOOL] }],
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { maxOutputTokens: call.maxTokens, thinkingConfig: { thinkingLevel: "medium" } },
  };
}

interface GoogleBody {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean; functionCall?: { name?: string; args?: unknown } }[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

export function googleUsage(u: GoogleBody["usageMetadata"]) {
  if (!u) return { ...ZERO_USAGE };
  const prompt = num(u.promptTokenCount);
  const cached = Math.min(num(u.cachedContentTokenCount), prompt);
  return { input: prompt - cached, output: num(u.candidatesTokenCount) + num(u.thoughtsTokenCount), cacheRead: cached, cacheWrite: 0 };
}

export function parseGoogle(body: unknown): ParsedAnswer {
  const b = (body ?? {}) as GoogleBody;
  const cand = b.candidates?.[0];
  const finish = cand?.finishReason ?? null;
  const base = { usage: googleUsage(b.usageMetadata), stopReason: b.promptFeedback?.blockReason ?? finish };
  if (b.promptFeedback?.blockReason) return { ...base, outcome: "fallback_refusal", refusalText: `prompt blocked: ${b.promptFeedback.blockReason}` };
  const parts = cand?.content?.parts ?? [];
  const call = parts.find((p) => p.functionCall?.name === ACT_TOOL.name);
  const text = parts
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join(" ");
  if (finish && BLOCKED.has(finish)) return { ...base, outcome: "fallback_refusal", refusalText: [finish, text].filter(Boolean).join(" · ").slice(0, 300) };
  if (call) return answerFromToolArgs(call.functionCall!.args, base);
  return answerFromText(text, `finish: ${finish ?? "?"}`, base);
}

export const googleAdapter: ProviderAdapter = {
  provider: "google",
  async decide(call) {
    const body = await fetchJson(`${BASE}/models/${encodeURIComponent(call.model)}:generateContent`, {
      headers: { "x-goog-api-key": call.key },
      body: googleRequest(call),
      signal: call.signal,
    });
    return parseGoogle(body);
  },
  async listModels(key, signal): Promise<KeyCheck> {
    try {
      const j = (await fetchJson(`${BASE}/models?pageSize=1000`, { headers: { "x-goog-api-key": key }, signal })) as { models?: { name?: string }[] };
      return { status: "valid", models: (j.models ?? []).map((m) => (m.name ?? "").replace(/^models\//, "")).filter(Boolean) };
    } catch (e) {
      // An invalid key answers 400 (API_KEY_INVALID); a key without the API enabled, 403.
      if (e instanceof ProviderHttpError && (e.status === 400 || e.status === 401 || e.status === 403)) return { status: "denied" };
      return { status: "unknown", note: "Couldn't reach the provider's model list." };
    }
  },
};
