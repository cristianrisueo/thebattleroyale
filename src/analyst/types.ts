// Shared shapes of "Ask the lab" (LAB-SPEC, The conversational analyst):
// answer depth, scopes, the provider-neutral chat transcript the tool loop
// runs on, and the answer it returns.

import type { Usage } from "@/config/models";
import type { Ref } from "./refs";

export type Depth = "quick" | "balanced" | "deep";
export const DEPTHS: readonly Depth[] = ["quick", "balanced", "deep"];

/** "This match" or "All matches" (the global archive). */
export type Scope = "match" | "all";

/** Reasoning effort sent to the analyst's model (each provider's own control). */
export type AnalystEffort = "low" | "medium" | "high";

export interface ModelChoice {
  model: string;
  effort: AnalystEffort;
}

/** Where the user is in the lab when they ask. */
export interface AskContext {
  tab: string;
  /** Student whose file is open, if any. */
  studentId?: string | null;
  island?: "all" | 1 | 2;
}

// ───────── Tools ─────────

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the input (object). */
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
}

// ───────── Transcript (provider-neutral) ─────────

export type ChatPart = { type: "text"; text: string } | { type: "tool_call"; id: string; name: string; input: unknown };

export interface UserTurn {
  role: "user";
  text: string;
}
export interface AssistantTurn {
  role: "assistant";
  parts: ChatPart[];
  /** The provider's own assistant content, sent back verbatim on the next call (thinking blocks, signatures). */
  raw: unknown;
  /** Which provider produced `raw` (raw is only replayed to the same provider). */
  provider: string;
}
export interface ToolTurn {
  role: "tool";
  results: { id: string; name: string; content: string; isError?: boolean }[];
}
export type ChatTurn = UserTurn | AssistantTurn | ToolTurn;

export interface ChatRequest {
  model: string;
  effort: AnalystEffort;
  system: string;
  turns: ChatTurn[];
  tools: ToolSpec[];
  maxTokens: number;
  signal?: AbortSignal;
}

export type StopKind = "tool_use" | "end" | "max_tokens" | "refusal" | "other";

export interface ChatResponse {
  parts: ChatPart[];
  raw: unknown;
  provider: string;
  usage: Usage;
  stop: StopKind;
  refusal?: string;
}

/** One model behind the analyst: a provider client, or a scripted fake for checks. */
export interface ChatModel {
  complete(req: ChatRequest): Promise<ChatResponse>;
}

// ───────── Answer ─────────

export type AnswerStatus = "answered" | "partial" | "cannot_answer";
export type Caveat = "small_sample" | "low_quality" | "no_clear_difference" | "unverified_sessions";
export const CAVEATS: readonly Caveat[] = ["small_sample", "low_quality", "no_clear_difference", "unverified_sessions"];

/** A step of the loop, for the "thinking" line (tool and the student it looked at). */
export interface AskStep {
  tool: string;
  student?: string;
}

export type AnalystErrorKind = "no_key" | "auth" | "rate_limit" | "network" | "server" | "refusal" | "aborted" | "other";

export interface AnalystAnswer {
  question: string;
  /** Answer text with `[REF]` markers (only refs the tools returned survive). */
  text: string;
  status: AnswerStatus;
  /** Caveats the model gave plus the ones the cited data forces. */
  caveats: Caveat[];
  /** Refs cited in the text, in order of first appearance. */
  cited: string[];
  /** What each cited ref points at (moment, metric or archive aggregate), for the evidence cards. */
  refs: Ref[];
  /** Refs the model wrote that no tool returned: removed from the text. */
  dropped: string[];
  model: string;
  effort: AnalystEffort;
  usage: Usage;
  costUsd: number;
  calls: number;
  steps: AskStep[];
}
