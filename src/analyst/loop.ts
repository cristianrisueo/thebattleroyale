// The analyst's tool loop: the model looks things up with the tools, then
// calls give_answer. The loop runs each tool on the lab data, keeps every ref
// it handed out, and checks the final answer against them: refs no tool
// returned are removed, and caveats the cited data forces (small samples, low
// data quality) are added even if the model left them out.

import { classifyError } from "@/agents/providers/common";
import { costUsd, type Usage } from "@/config/models";
import type { Lang } from "@/i18n/core";
import { findingsOf, type Findings } from "@/lab/findings";
import { MAX_CALLS, MAX_TOKENS } from "./depth";
import { systemPrompt } from "./prompt";
import { RefRegistry, checkCitations } from "./refs";
import { ANSWER_TOOL, runTool, stepStudent, toolsFor, type AnalystData, type ArchiveSource, type ToolEnv } from "./tools";
import { CAVEATS, type AnalystAnswer, type AnalystErrorKind, type AnswerStatus, type AskContext, type AskStep, type Caveat, type ChatModel, type ChatTurn, type ModelChoice, type Scope } from "./types";

/**
 * Blank anything shaped like a provider key (Anthropic and OpenAI `sk-…`, xAI
 * `xai-…`, Google `AIza…`, a Bearer token), whole or masked, before error text
 * is stored or shown: some providers echo part of the key in their errors.
 */
export function redactKeys(text: string): string {
  return text.replace(/\b(?:sk-|xai-|AIza)[^\s"'`,;)\]]*/g, "[key hidden]").replace(/\bBearer\s+\S+/gi, "Bearer [key hidden]");
}

export class AnalystError extends Error {
  constructor(
    readonly kind: AnalystErrorKind,
    message: string,
  ) {
    super(redactKeys(message));
  }
}

export interface AskOptions {
  question: string;
  data: AnalystData;
  /** The session's findings (computed from data.metrics when omitted). */
  findings?: Findings | null;
  scope: Scope;
  context: AskContext;
  lang: Lang;
  choice: ModelChoice;
  model: ChatModel;
  archive?: ArchiveSource | null;
  /** Earlier questions and answers of this conversation (refs are stripped: they belonged to other lookups). */
  history?: { question: string; answer: string }[];
  signal?: AbortSignal;
  onStep?: (step: AskStep) => void;
}

const STATUSES: AnswerStatus[] = ["answered", "partial", "cannot_answer"];
const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite });
const stripRefs = (s: string) => s.replace(/\s*\[[^\]]*\]/g, "");

export async function askLab(o: AskOptions): Promise<AnalystAnswer> {
  const question = o.question.trim();
  const hasMatch = !!o.data.metrics;
  const refs = new RefRegistry();
  const findings = o.findings !== undefined ? o.findings : o.data.metrics ? findingsOf(o.data.metrics) : null;
  const env: ToolEnv = { data: o.data, findings, scope: o.scope, archive: o.archive ?? null, refs, context: o.context };
  const tools = toolsFor(o.scope, hasMatch);
  const system = systemPrompt({ lang: o.lang, scope: o.scope, context: o.context, islands: o.data.events.length, hasMatch });

  const turns: ChatTurn[] = [];
  for (const h of (o.history ?? []).slice(-3)) {
    turns.push({ role: "user", text: h.question });
    turns.push({ role: "assistant", parts: [{ type: "text", text: stripRefs(h.answer) }], raw: null, provider: "history" });
  }
  turns.push({ role: "user", text: question });

  let usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let cost = 0;
  const steps: AskStep[] = [];

  const finish = (text: string, status: AnswerStatus, caveats: Caveat[], calls: number): AnalystAnswer => {
    const checked = checkCitations(text, refs);
    const forced = new Set<Caveat>(caveats);
    for (const r of checked.cited.map((x) => refs.get(x)!)) if ((r.kind === "metric" || r.kind === "archive") && r.small && r.stat.value !== null) forced.add("small_sample");
    if (hasMatch && o.data.metrics!.quality.readWithCare && checked.cited.some((x) => x.startsWith("M") || x.startsWith("K"))) forced.add("low_quality");
    return {
      question,
      text: checked.text,
      status,
      caveats: CAVEATS.filter((c) => forced.has(c)),
      cited: checked.cited,
      refs: checked.cited.map((x) => refs.get(x)!),
      dropped: checked.dropped,
      model: o.choice.model,
      effort: o.choice.effort,
      usage,
      costUsd: cost,
      calls,
      steps,
    };
  };

  for (let call = 0; call < MAX_CALLS; call++) {
    if (o.signal?.aborted) throw new AnalystError("aborted", "stopped");
    const last = call === MAX_CALLS - 1;
    let res;
    try {
      res = await o.model.complete({ model: o.choice.model, effort: o.choice.effort, system, turns, tools: last ? [ANSWER_TOOL] : tools, maxTokens: MAX_TOKENS[o.choice.effort], signal: o.signal });
    } catch (e) {
      if (o.signal?.aborted) throw new AnalystError("aborted", "stopped");
      const c = classifyError(e);
      throw new AnalystError(c.errorKind ?? "other", c.errorMessage ?? "error");
    }
    usage = addUsage(usage, res.usage);
    cost += costUsd(o.choice.model, res.usage);
    turns.push({ role: "assistant", parts: res.parts, raw: res.raw, provider: res.provider });
    if (res.stop === "refusal") throw new AnalystError("refusal", res.refusal ?? "refusal");

    const calls = res.parts.filter((p): p is Extract<typeof p, { type: "tool_call" }> => p.type === "tool_call");
    const answer = calls.find((c) => c.name === ANSWER_TOOL.name);
    if (answer) {
      const a = (answer.input ?? {}) as { answer?: unknown; status?: unknown; caveats?: unknown };
      const status = STATUSES.includes(a.status as AnswerStatus) ? (a.status as AnswerStatus) : "answered";
      const caveats = Array.isArray(a.caveats) ? (a.caveats.filter((c) => CAVEATS.includes(c as Caveat)) as Caveat[]) : [];
      return finish(typeof a.answer === "string" ? a.answer : "", status, caveats, call + 1);
    }
    if (!calls.length) {
      const text = res.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n").trim();
      if (text) return finish(text, "answered", [], call + 1);
      if (res.stop === "max_tokens") throw new AnalystError("other", "the model ran out of room before answering");
      continue;
    }
    const results: Extract<ChatTurn, { role: "tool" }>["results"] = [];
    for (const c of calls) {
      const step = { tool: c.name, student: stepStudent(c.name, c.input) };
      steps.push(step);
      o.onStep?.(step);
      let content: string;
      let isError = false;
      try {
        const out = await runTool(env, c.name, c.input);
        isError = "error" in out;
        content = JSON.stringify(out);
      } catch (e) {
        isError = true;
        content = JSON.stringify({ error: `The tool failed: ${redactKeys(e instanceof Error ? e.message : String(e)).slice(0, 120)}` });
      }
      results.push({ id: c.id, name: c.name, content, ...(isError ? { isError } : {}) });
    }
    turns.push({ role: "tool", results });
  }
  throw new AnalystError("other", "no answer after the lookups");
}
