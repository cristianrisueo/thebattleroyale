/*
 * Provider check (BRLAB-6). Two parts:
 *
 * 1. Offline, always: every adapter builds its request and parses recorded
 *    response shapes (act call, refusal, text decline, bad arguments, safety
 *    stop, usage with cache and reasoning tokens), and the normalized usage is
 *    priced from the catalog. No network.
 * 2. Live, per provider whose key is set: lists the key's models, intersects
 *    them with the catalog, and runs 3 real decisions per reachable model
 *    through src/agents/client.ts (the exact path the game uses), at medium effort.
 *
 * Keys, one env var per provider (docs/OPERATIONS.md), never ANTHROPIC_API_KEY,
 * never printed or logged:
 *   BR_SPIKE_KEY (Anthropic) · BR_OPENAI_KEY · BR_GOOGLE_KEY · BR_XAI_KEY
 *
 *   npx tsx scripts/provider-check.ts [--offline] [--only openai,google] [--cap 1]
 */
import { MODELS, PROVIDERS, costUsd, type Provider, type Usage } from "../src/config/models";
import { callAgent, type AgentCallResult } from "../src/agents/client";
import { verifyProviderKey } from "../src/agents/keys";
import { anthropicRequest, parseAnthropic } from "../src/agents/providers/anthropic";
import { googleRequest, parseGoogle } from "../src/agents/providers/google";
import { parseResponses, responsesRequest } from "../src/agents/providers/responses";
import { renderObservation, sharedSystemBlock, studentSystemBlock } from "../src/agents/prompt";
import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";
import type { Observation } from "../src/engine/types";
import type Anthropic from "@anthropic-ai/sdk";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const OFFLINE = args.includes("--offline");
const ONLY = new Set(arg("--only", PROVIDERS.join(",")).split(",") as Provider[]);
const CAP = Number(arg("--cap", "1"));
const DECISIONS = 3;

/** Env var per provider. Read by presence and passed straight to the adapter; never printed. */
const ENV: Record<Provider, string> = { anthropic: "BR_SPIKE_KEY", openai: "BR_OPENAI_KEY", google: "BR_GOOGLE_KEY", xai: "BR_XAI_KEY" };

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`);
}

// ───────── Fixtures: real observations from a seeded bot match ─────────
function fixtures(): { studentId: string; o: Observation }[] {
  const m = new Match({ seed: "PROVIDER-CHECK" });
  m.controller = new HeuristicController();
  while (m.t < 180_000 && !m.ended) m.advance(1000);
  const alive = m.students.filter((s) => s.alive);
  // Prefer students who see someone (the decisions that matter most), then anyone.
  const scored = alive.map((s) => ({ s, o: m.observe(s.id, "spotted") })).sort((a, b) => b.o.visible.length - a.o.visible.length);
  return scored.slice(0, DECISIONS).map(({ s, o }) => ({ studentId: s.id, o }));
}

// ───────── Part 1: offline shape checks ─────────
function offline() {
  console.log("\n# Offline: request shapes and recorded responses\n");
  const fx = fixtures()[0];
  const call = { model: "", systemShared: sharedSystemBlock(), systemStudent: studentSystemBlock(fx.studentId), user: renderObservation(fx.o), maxTokens: 8192 };
  const act = { action: "move_to", thought: "The village has cover.", sector: "F5" };
  const sameUsage = (a: Usage, b: Usage) => a.input === b.input && a.output === b.output && a.cacheRead === b.cacheRead && a.cacheWrite === b.cacheWrite;

  // Anthropic. Fixture format: Messages API response (content blocks, stop_reason, stop_details, usage), per
  // https://platform.claude.com/docs/en/api/messages and https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons, checked 2026-12-05.
  {
    const req = anthropicRequest({ ...call, model: "claude-haiku-5-5" }, "medium");
    check("anthropic request: act tool, auto choice, medium effort, cached shared block", req.tools[0].name === "act" && req.tool_choice.disable_parallel_tool_use && req.output_config.effort === "medium" && !!req.system[0].cache_control);
    const msg = (content: unknown[], stop: string, extra: object = {}) =>
      ({ content, stop_reason: stop, usage: { input_tokens: 600, output_tokens: 300, cache_read_input_tokens: 2700, cache_creation_input_tokens: 0 }, ...extra }) as unknown as Anthropic.Message;
    const ok = parseAnthropic(msg([{ type: "tool_use", name: "act", input: act }], "tool_use"));
    check("anthropic act call", ok.outcome === "ok" && ok.act?.sector === "F5" && sameUsage(ok.usage, { input: 600, output: 300, cacheRead: 2700, cacheWrite: 0 }));
    const ref = parseAnthropic(msg([], "refusal", { stop_details: { category: "violence", explanation: "x" } }));
    check("anthropic refusal stop", ref.outcome === "fallback_refusal" && !!ref.refusalText?.includes("violence"));
    const dec = parseAnthropic(msg([{ type: "text", text: "I can't take part in this." }], "end_turn"));
    check("anthropic text decline", dec.outcome === "fallback_refusal");
  }

  // OpenAI and xAI (Responses). Fixture format: Response object (output items function_call / message with
  // output_text or refusal parts, status, incomplete_details, usage with input_tokens_details and
  // output_tokens_details), per https://developers.openai.com/api/docs/api-reference/responses/object,
  // https://developers.openai.com/api/docs/guides/reasoning, https://developers.openai.com/api/docs/guides/prompt-caching
  // and https://docs.grok.com/docs/api-reference (xAI usage reports reasoning_tokens apart from output_tokens), checked 2026-12-05.
  {
    const req = responsesRequest({ ...call, model: "gpt-6.2-sol" });
    check("responses request: function tool, auto, no parallel calls, reasoning medium, store off", req.tools[0].type === "function" && req.tools[0].name === "act" && req.tool_choice === "auto" && req.parallel_tool_calls === false && req.reasoning.effort === "medium" && req.store === false);
    const usage = { input_tokens: 3500, input_tokens_details: { cached_tokens: 2700, cache_write_tokens: 0 }, output_tokens: 420, output_tokens_details: { reasoning_tokens: 300 }, total_tokens: 3920 };
    const ok = parseResponses({ status: "completed", output: [{ type: "reasoning" }, { type: "function_call", name: "act", call_id: "c1", arguments: JSON.stringify(act) }], usage });
    check("openai act call (reasoning inside output_tokens)", ok.outcome === "ok" && ok.act?.sector === "F5" && sameUsage(ok.usage, { input: 800, output: 420, cacheRead: 2700, cacheWrite: 0 }), JSON.stringify(ok.usage));
    // xAI reports reasoning apart from output_tokens; total includes it.
    const xusage = { input_tokens: 3500, input_tokens_details: { cached_tokens: 2700 }, output_tokens: 120, output_tokens_details: { reasoning_tokens: 300 }, total_tokens: 3920 };
    const xok = parseResponses({ status: "completed", output: [{ type: "function_call", name: "act", arguments: JSON.stringify(act) }], usage: xusage });
    check("xai act call (reasoning outside output_tokens)", xok.outcome === "ok" && xok.usage.output === 420, JSON.stringify(xok.usage));
    const writes = parseResponses({ status: "completed", output: [{ type: "function_call", name: "act", arguments: JSON.stringify(act) }], usage: { input_tokens: 3500, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 2700 }, output_tokens: 400, total_tokens: 3900 } });
    check("openai cache writes split from input", sameUsage(writes.usage, { input: 800, output: 400, cacheRead: 0, cacheWrite: 2700 }), JSON.stringify(writes.usage));
    const ref = parseResponses({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "I can't help with that." }] }] });
    check("responses refusal part", ref.outcome === "fallback_refusal");
    const filt = parseResponses({ status: "incomplete", incomplete_details: { reason: "content_filter" }, output: [] });
    check("responses content_filter stop", filt.outcome === "fallback_refusal");
    const cut = parseResponses({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] });
    check("responses max_output_tokens is invalid", cut.outcome === "fallback_invalid");
    const bad = parseResponses({ status: "completed", output: [{ type: "function_call", name: "act", arguments: "{not json" }] });
    check("responses bad arguments is invalid", bad.outcome === "fallback_invalid");
  }

  // Google. Fixture format: GenerateContentResponse (candidates[].content.parts[] with functionCall / thought
  // parts, finishReason, promptFeedback.blockReason, usageMetadata), per
  // https://aistudio.google.com/api-reference/generate-content and https://aistudio.google.com/docs/thinking, checked 2026-12-05.
  {
    const req = googleRequest({ ...call, model: "gemini-3.8-flash" });
    const params = req.tools[0].functionDeclarations[0].parameters as Record<string, unknown>;
    check("google request: function declaration without additionalProperties, AUTO, thinkingLevel medium", req.tools[0].functionDeclarations[0].name === "act" && !("additionalProperties" in params) && req.toolConfig.functionCallingConfig.mode === "AUTO" && req.generationConfig.thinkingConfig.thinkingLevel === "medium");
    const usageMetadata = { promptTokenCount: 3500, cachedContentTokenCount: 2700, candidatesTokenCount: 80, thoughtsTokenCount: 340, totalTokenCount: 3920 };
    const ok = parseGoogle({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "thinking", thought: true }, { functionCall: { id: "f1", name: "act", args: act } }] } }], usageMetadata });
    check("google act call (thoughts billed as output)", ok.outcome === "ok" && ok.act?.sector === "F5" && sameUsage(ok.usage, { input: 800, output: 420, cacheRead: 2700, cacheWrite: 0 }), JSON.stringify(ok.usage));
    const blocked = parseGoogle({ promptFeedback: { blockReason: "SAFETY" } });
    check("google blocked prompt", blocked.outcome === "fallback_refusal");
    const safety = parseGoogle({ candidates: [{ finishReason: "PROHIBITED_CONTENT", content: { parts: [] } }] });
    check("google safety stop", safety.outcome === "fallback_refusal");
    const malformed = parseGoogle({ candidates: [{ finishReason: "MALFORMED_FUNCTION_CALL", content: { parts: [] } }] });
    check("google malformed call is invalid", malformed.outcome === "fallback_invalid");
  }

  // Prices
  {
    const u = { input: 800, output: 420, cacheRead: 2700, cacheWrite: 0 };
    const sol = costUsd("gpt-6.2-sol", u);
    check("price gpt-6.2-sol", Math.abs(sol - (800 * 2 + 420 * 10 + 2700 * 0.1) / 1e6) < 1e-12, `$${sol.toFixed(6)}/call`);
    const flashNow = costUsd("gemini-3.8-flash", u, new Date("2026-12-05T00:00:00Z"));
    const flashLater = costUsd("gemini-3.8-flash", u, new Date("2027-01-02T00:00:00Z"));
    check("gemini-3.8-flash price doubles on 2027-01-01", Math.abs(flashLater - 2 * flashNow) < 1e-12, `$${flashNow.toFixed(6)} then $${flashLater.toFixed(6)}`);
    const long = costUsd("grok-4.3", { input: 210_000, output: 0, cacheRead: 0, cacheWrite: 0 });
    check("grok-4.3 long-context tier above 200k", Math.abs(long - (210_000 * 2.5) / 1e6) < 1e-12);
    check("catalog: 11 models, xAI has no small model", MODELS.length === 11 && !MODELS.some((m) => m.provider === "xai" && m.size === "small"));
  }
}

// ───────── Part 1b: routing through callAgent with a stubbed fetch ─────────
/** Each model's request must reach its own provider's host with its own key only, and errors must classify. */
async function routing() {
  console.log("\n# Offline: routing and key isolation (stubbed fetch)\n");
  const fx = fixtures()[0];
  const keys = { anthropic: "test-anthropic", openai: "test-openai", google: "test-google", xai: "test-xai" } as const;
  const HOST: Record<Provider, string> = { anthropic: "api.anthropic.com", openai: "api.openai.com", google: "generativelanguage.googleapis.com", xai: "api.x.ai" };
  const act = { action: "hide", thought: "Stay low." };
  const realFetch = globalThis.fetch;
  let seen: { url: string; headers: string } | null = null;
  let status = 200;
  const reply = (url: string) => {
    if (url.includes("anthropic")) return { id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "tool_use", id: "t", name: "act", input: act }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } };
    if (url.includes("googleapis")) return { candidates: [{ finishReason: "STOP", content: { parts: [{ functionCall: { name: "act", args: act } }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
    return { status: "completed", output: [{ type: "function_call", name: "act", arguments: JSON.stringify(act) }], usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } };
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    seen = { url, headers: [...h.entries()].map(([k, v]) => `${k}=${v}`).join(";") };
    const body = status === 200 ? reply(url) : { error: { message: "stub error" } };
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "r" } });
  }) as typeof fetch;
  try {
    for (const m of MODELS) {
      seen = null;
      const r = await callAgent({ keys, model: m.id, effort: "medium", studentId: fx.studentId, observation: fx.o });
      const s = seen as { url: string; headers: string } | null;
      const own = keys[m.provider];
      const others = PROVIDERS.filter((p) => p !== m.provider).map((p) => keys[p]);
      const isolated = !!s && s.url.includes(HOST[m.provider]) && s.headers.includes(own) && !others.some((k) => s.headers.includes(k) || s.url.includes(k));
      check(`${m.id}: request goes to ${HOST[m.provider]} with its own key only, act parsed`, isolated && r.outcome === "ok" && r.act?.action === "hide", r.outcome !== "ok" ? `${r.outcome} ${r.errorKind ?? ""} ${r.errorMessage ?? r.invalidReason ?? ""}` : "");
    }
    for (const [code, kind] of [[401, "auth"], [429, "rate_limit"], [503, "server"]] as const) {
      status = code;
      for (const model of ["claude-haiku-5-5", "gpt-6-luna", "gemini-3.8-flash", "grok-4.3"]) {
        const r = await callAgent({ keys, model, effort: "medium", studentId: fx.studentId, observation: fx.o });
        check(`${model}: HTTP ${code} classifies as ${kind}`, r.outcome === "fallback_error" && r.errorKind === kind, `${r.outcome} ${r.errorKind}`);
      }
    }
    status = 200;
    const none = await callAgent({ keys: { anthropic: keys.anthropic }, model: "gpt-6-luna", effort: "medium", studentId: fx.studentId, observation: fx.o });
    check("model without its provider key never calls out", none.outcome === "fallback_error" && none.errorKind === "auth");
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ───────── Part 2: live decisions ─────────
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

async function live() {
  console.log("\n# Live: 3 decisions per reachable catalog model (medium effort)\n");
  const fx = fixtures();
  let spent = 0;
  const notRun: string[] = [];
  for (const p of PROVIDERS) {
    if (!ONLY.has(p)) continue;
    const key = process.env[ENV[p]];
    if (!key) {
      notRun.push(`${p} (${ENV[p]} not set)`);
      continue;
    }
    const v = await verifyProviderKey(p, key);
    if (v.status !== "valid") {
      check(`${p} key`, false, v.status === "denied" ? "denied by the provider" : v.note);
      continue;
    }
    const catalog = MODELS.filter((m) => m.provider === p).map((m) => m.id);
    const missing = catalog.filter((id) => !v.models.includes(id));
    console.log(`${p}: key reaches ${v.models.length}/${catalog.length} catalog models${missing.length ? ` (not reachable: ${missing.join(", ")})` : ""}`);
    for (const model of v.models) {
      const rows: AgentCallResult[] = [];
      for (const f of fx) {
        if (spent >= CAP) {
          console.log(`  budget cap $${CAP} reached, stopping`);
          break;
        }
        const r = await callAgent({ keys: { [p]: key }, model, effort: "medium", studentId: f.studentId, observation: f.o, timeoutOverrideMs: 120_000 });
        spent += r.costUsd;
        rows.push(r);
        const what = r.outcome === "ok" ? `${r.act?.action}${r.act?.target_id ? ` ${r.act.target_id}` : ""}${r.act?.sector ? ` ${r.act.sector}` : ""}` : (r.refusalText ?? r.invalidReason ?? `${r.errorKind}: ${r.errorMessage}`);
        console.log(`  ${model.padEnd(22)} ${f.studentId} ${r.outcome.padEnd(17)} ${(r.latencyMs / 1000).toFixed(1).padStart(5)} s  in ${r.usage.input} cache ${r.usage.cacheRead}/${r.usage.cacheWrite} out ${r.usage.output}  $${r.costUsd.toFixed(5)}  ${String(what).slice(0, 70)}`);
      }
      const ok = rows.filter((r) => r.outcome === "ok").length;
      check(`${model}: ${DECISIONS} decisions answered`, rows.length === DECISIONS && rows.every((r) => r.outcome !== "fallback_error"), `${ok}/${rows.length} act calls · median ${(med(rows.map((r) => r.latencyMs)) / 1000).toFixed(1)} s · median output ${med(rows.map((r) => r.usage.output))} tokens · median $${med(rows.map((r) => r.costUsd)).toFixed(5)}/call`);
    }
  }
  console.log(`\nspent $${spent.toFixed(4)}`);
  if (notRun.length) console.log(`not exercised live: ${notRun.join(", ")}`);
}

(async () => {
  offline();
  await routing();
  if (!OFFLINE) await live();
  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})();
