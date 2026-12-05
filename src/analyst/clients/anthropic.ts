// Anthropic Messages API for the analyst's tool loop, through the same SDK
// client the game uses (makeAnthropicClient, browser mode, no retries).
// - tools: our tool specs as client tools; tool_choice auto (Sonnet 5.5 and
//   Opus 5.5 reject forced tool use).
// - effort: output_config.effort; adaptive thinking stays at its default.
// - assistant turns are sent back verbatim (thinking blocks and signatures included).
// - caching: the system block (tools + system) and the latest tool results are
//   cache breakpoints, so each call of a question re-reads the earlier ones.

import Anthropic from "@anthropic-ai/sdk";
import { makeAnthropicClient } from "@/agents/providers/anthropic";
import { ProviderHttpError } from "@/agents/providers/types";
import type { ChatModel, ChatPart, ChatRequest, ChatResponse, ChatTurn, StopKind } from "../types";

const PROVIDER = "anthropic";

type Block = Record<string, unknown>;

function textOf(parts: ChatPart[]): string {
  return parts
    .filter((p): p is Extract<ChatPart, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n");
}

export function anthropicMessages(turns: ChatTurn[]): { role: "user" | "assistant"; content: string | Block[] }[] {
  const out: { role: "user" | "assistant"; content: string | Block[] }[] = [];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.text });
    else if (t.role === "assistant") out.push({ role: "assistant", content: t.provider === PROVIDER && Array.isArray(t.raw) ? (t.raw as Block[]) : textOf(t.parts) || "…" });
    else out.push({ role: "user", content: t.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) });
  }
  // Cache breakpoint on the latest block: the next call of this question re-reads everything before it.
  const last = out.at(-1);
  if (last && Array.isArray(last.content) && last.content.length) {
    const blocks = last.content as Block[];
    blocks[blocks.length - 1] = { ...blocks[blocks.length - 1], cache_control: { type: "ephemeral" } };
  }
  return out;
}

export function anthropicChatRequest(req: Omit<ChatRequest, "signal">) {
  return {
    model: req.model,
    max_tokens: req.maxTokens,
    system: [{ type: "text" as const, text: req.system, cache_control: { type: "ephemeral" as const } }],
    tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema })),
    tool_choice: { type: "auto" as const },
    output_config: { effort: req.effort },
    messages: anthropicMessages(req.turns),
  };
}

const STOP: Record<string, StopKind> = { tool_use: "tool_use", end_turn: "end", stop_sequence: "end", max_tokens: "max_tokens", refusal: "refusal" };

export function parseAnthropicChat(msg: Anthropic.Message): ChatResponse {
  const u = msg.usage;
  const parts: ChatPart[] = [];
  for (const b of msg.content) {
    if (b.type === "text" && b.text.trim()) parts.push({ type: "text", text: b.text });
    else if (b.type === "tool_use") parts.push({ type: "tool_call", id: b.id, name: b.name, input: b.input });
  }
  const stop = STOP[msg.stop_reason ?? ""] ?? "other";
  return {
    parts,
    raw: msg.content,
    provider: PROVIDER,
    usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
    stop,
    ...(stop === "refusal" ? { refusal: textOf(parts) || "refusal" } : {}),
  };
}

let cached: { key: string; client: Anthropic } | null = null;

export function anthropicChat(key: string): ChatModel {
  return {
    async complete(req) {
      if (cached?.key !== key) cached = { key, client: makeAnthropicClient(key, true) };
      try {
        const body = anthropicChatRequest(req) as unknown as Anthropic.MessageCreateParamsNonStreaming;
        const msg = await cached.client.messages.create(body, { signal: req.signal });
        return parseAnthropicChat(msg);
      } catch (e) {
        if (e instanceof Anthropic.APIUserAbortError) throw e;
        if (e instanceof Anthropic.APIConnectionError && !(e instanceof Anthropic.APIConnectionTimeoutError)) throw new TypeError(e.message);
        if (e instanceof Anthropic.APIError && typeof e.status === "number") throw new ProviderHttpError(e.status, e.message);
        throw e;
      }
    },
  };
}
