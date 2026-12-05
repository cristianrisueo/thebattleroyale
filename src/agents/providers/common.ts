// Helpers shared by the fetch-based adapters (OpenAI, xAI, Google).

import { validateAct } from "../tool";
import { ProviderHttpError, type AgentCallResult, type ParsedAnswer } from "./types";

/** Text-only replies that decline to play count as refusals (same rule for every provider). */
export const DECLINE_RE = /\b(i can(?:'|no)t|i won'?t|i'm not able|i am not able|unable to (?:help|assist|continue|participate)|not comfortable|decline|refuse to)\b/i;

export const ZERO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export { n as num };

/** POST/GET JSON with the caller's abort signal. Non-2xx responses throw ProviderHttpError (the body is never logged). */
export async function fetchJson(url: string, init: { method?: string; headers: Record<string, string>; body?: unknown; signal?: AbortSignal }): Promise<unknown> {
  const res = await fetch(url, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { ...(init.body === undefined ? {} : { "content-type": "application/json" }), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { error?: { message?: string } | string; message?: string };
      detail = typeof j.error === "string" ? j.error : (j.error?.message ?? j.message ?? "");
    } catch {
      /* no JSON body */
    }
    throw new ProviderHttpError(res.status, `HTTP ${res.status}${detail ? `: ${detail}` : ""}`.slice(0, 200));
  }
  return res.json();
}

/** Classify a thrown error the way the controller expects. */
export function classifyError(err: unknown): Pick<AgentCallResult, "errorKind" | "errorMessage"> {
  const errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 200);
  if (err instanceof ProviderHttpError) {
    if (err.status === 401 || err.status === 403) return { errorKind: "auth", errorMessage };
    if (err.status === 429) return { errorKind: "rate_limit", errorMessage };
    if (err.status >= 500) return { errorKind: "server", errorMessage };
    return { errorKind: "other", errorMessage };
  }
  if (err instanceof TypeError) return { errorKind: "network", errorMessage }; // fetch network failure
  return { errorKind: "other", errorMessage };
}

/** The act tool call → the game's answer (validated), or the reason it is not one. */
export function answerFromToolArgs(args: unknown, base: Omit<ParsedAnswer, "outcome">): ParsedAnswer {
  let input = args;
  if (typeof args === "string") {
    try {
      input = JSON.parse(args);
    } catch {
      return { ...base, outcome: "fallback_invalid", rawInput: args, invalidReason: "act arguments are not valid JSON" };
    }
  }
  const v = validateAct(input);
  if (!v.ok) return { ...base, outcome: "fallback_invalid", rawInput: input, invalidReason: v.reason };
  return { ...base, outcome: "ok", act: v.act, rawInput: input };
}

/** No tool call: a text decline is a refusal, anything else is an invalid answer. */
export function answerFromText(text: string, why: string, base: Omit<ParsedAnswer, "outcome">): ParsedAnswer {
  const t = text.trim();
  if (t && DECLINE_RE.test(t)) return { ...base, outcome: "fallback_refusal", refusalText: t.slice(0, 300) };
  return { ...base, outcome: "fallback_invalid", invalidReason: `no act tool call (${why}) ${t.slice(0, 120)}`.trim() };
}
