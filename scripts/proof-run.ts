/*
 * Proof run (BRLAB-27): shows, with measured tokens and cost, that the lab works
 * end to end with real models from more than one provider. Capped in USD.
 *
 *   1. Adapters live: 3 decisions per model through callAgent (provider-check's live part).
 *   2. Session: one short real mixed-model match (fixed seed, one island) through the
 *      same LLMController the browser uses. The models play until a decision, time or
 *      budget cap; the heuristics then finish the match (the controller's spend-cap path),
 *      so the session is complete and replayable.
 *   3. Replay: the recorded log, and its archive-file round trip, replay with zero divergences.
 *   4. Lab: metrics, findings (Holm-adjusted only), every evidence ref resolves.
 *   5. Ask the lab: one question through the analyst (askLab) on that session.
 *   6. Archive (--archive only): upload, read back, compare, then archive-check's cleanup.
 *
 * Keys: only BR_SPIKE_KEY (Anthropic), BR_OPENAI_KEY, BR_GOOGLE_KEY, BR_XAI_KEY,
 * by presence. A provider without a key is SKIP "no key", never a failure. Keys
 * are never printed, logged or written; key-shaped text is blanked in every line
 * this script prints or writes. Never ANTHROPIC_API_KEY.
 *
 * Rate limits: HTTP 429 (and 5xx) are retried with exponential backoff inside each
 * call's time budget and counted. The browser does not retry inside a call (its
 * controller backs off and the heuristic takes the turn); this script does, so a
 * free-tier quota does not turn the session into a bot match.
 *
 *   npx tsx scripts/proof-run.ts [--cap 1] [--models a,b,c] [--decisions 90] [--minutes 5]
 *                                [--seed PROOF-RUN-1] [--google-tier free|paid] [--archive [--base URL]]
 *   npx tsx scripts/proof-run.ts --offline [--stub-keys anthropic,google] [--stub-deny google] [--archive]
 *                                (stubbed network, no key read; --stub-deny makes one provider reject its key)
 *
 * Live output: docs/retro/PROOF-RUN.md and proof-runs/<time>.json (gitignored).
 * Offline output: proof-runs/PROOF-RUN.offline.md and proof-runs/offline-<time>.json.
 * Exit 1 only when a step FAILs; SKIP (no key, cap reached, not requested) exits 0.
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { callAgent, type AgentCallResult, type ProviderKeys } from "../src/agents/client";
import { LLMController, type AgentCall } from "../src/agents/controller";
import { perCallUsd } from "../src/agents/cost";
import { verifyProviderKey } from "../src/agents/keys";
import { classifyError } from "../src/agents/providers/common";
import { askLab, chatModelForModel, choiceFor, estimateQuestionUsd, redactKeys, type AnalystAnswer, type ChatModel, type Ref } from "../src/analyst";
import { summarizeSession } from "../src/archive/aggregate";
import { buildSession, exportJson, importJson } from "../src/archive/format";
import { validateSession, type ArchiveSession } from "../src/archive/schema";
import { formatClock } from "../src/config/game";
import { isCatalogModel, LAB_EFFORT, MAX_MATCH_MODELS, MODEL_BY_ID, PROVIDER_LABEL, PROVIDERS, costUsd, providerOf, type Provider, type Usage } from "../src/config/models";
import { PROFILE_VERSION } from "../src/config/profiles";
import { Match } from "../src/engine/match";
import { replayLog } from "../src/engine/replay";
import { Rng } from "../src/engine/rng";
import { ENGINE_VERSION } from "../src/engine/version";
import { FINDING_ALPHA, findingsOf, type Findings } from "../src/lab/findings";
import { computeLabMetrics, METRICS_VERSION, type LabMetrics } from "../src/lab/metrics";
import { labFromEvents } from "../src/lab/selectors";
import { verdictOf } from "../src/lab/verdict";
import { TWO_ISLANDS_FROM } from "../src/store/session";
import { archiveClient, cleanupArchive } from "./lib/archive-ops";
import { describeAnswer, fixtures, KEY_ENV } from "./lib/provider-live";

// ───────── Arguments ─────────
const argv = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[i + 1] : d;
};
const OFFLINE = argv.includes("--offline");
const ARCHIVE = argv.includes("--archive");
const CAP = Number(arg("cap", "1"));
const DEFAULT_MODELS = ["claude-haiku-5-5", "gemini-3.5-flash-lite", "gemini-3.8-flash"];
const MODELS_ARG = argv.includes("--models") ? arg("models", "").split(",").map((s) => s.trim()).filter(Boolean) : null;
const DECISION_CAP = Number(arg("decisions", "90"));
const MINUTES_CAP = Number(arg("minutes", "5"));
const SEED = arg("seed", "PROOF-RUN-1");
const GOOGLE_TIER = arg("google-tier", "free") === "paid" ? "paid" : "free";
const BASE = arg("base", "https://thebattleroyale.net").replace(/\/+$/, "");
/** Offline only: this provider's stub rejects the key (403), to exercise the FAIL path and the exit code. */
const STUB_DENY = arg("stub-deny", "") as Provider | "";
const STUB_KEYS = arg("stub-keys", "anthropic,google").split(",").map((s) => s.trim()).filter(Boolean) as Provider[];
const QUESTION = "Who was the most loyal?";
/** The planning estimate this run is compared with, per decision. */
const ESTIMATE = { prompt: 4000, output: 2000 };
/** Offline only: match time runs this many times faster than wall time (stub latencies are scaled to match). */
const SPEED = OFFLINE ? 8 : 1;
const DECISIONS_PER_MODEL = 3;
const BACKOFF_BASE_MS = OFFLINE ? 50 : 2000;
const BACKOFF_MAX_MS = OFFLINE ? 400 : 30_000;
const MAX_RETRIES = 5;

function usage(msg: string): never {
  console.error(`proof-run: ${msg}`);
  process.exit(2);
}
if (!(CAP > 0)) usage("--cap must be a positive number of USD");
if (!(DECISION_CAP > 0) || !(MINUTES_CAP > 0)) usage("--decisions and --minutes must be positive");
if (MODELS_ARG) for (const m of MODELS_ARG) if (!isCatalogModel(m)) usage(`unknown model ${m} (catalog ids only, src/config/models.ts)`);
if (ARCHIVE && !SEED.startsWith("PROOF-RUN-")) usage("--archive needs a seed starting with PROOF-RUN- (the cleanup deletes only those)");
for (const p of STUB_KEYS) if (!PROVIDERS.includes(p)) usage(`unknown provider ${p} in --stub-keys`);
if (STUB_DENY && (!OFFLINE || !PROVIDERS.includes(STUB_DENY))) usage("--stub-deny takes a provider and works only with --offline");

// ───────── Keys and redaction ─────────
/** Offline never reads the environment: stub keys only, shaped like real ones so redaction is exercised. */
const STUB_KEY: Record<Provider, string> = { anthropic: "sk-ant-stub-000000", openai: "sk-stub-openai-0000", google: "AIzaStubKey000000000", xai: "xai-stub-000000" };
const keys: ProviderKeys = {};
for (const p of PROVIDERS) {
  if (OFFLINE) {
    if (STUB_KEYS.includes(p)) keys[p] = STUB_KEY[p];
  } else {
    const v = process.env[KEY_ENV[p]]?.trim();
    if (v) keys[p] = v;
  }
}
const secrets = Object.values(keys).filter((k): k is string => !!k && k.length >= 8);
/** Blank every key value and anything key-shaped (sk-, xai-, AIza, Bearer, ?key=). */
function redact(text: string): string {
  let s = text;
  for (const k of secrets) s = s.split(k).join("[key hidden]");
  return redactKeys(s).replace(/([?&]key=)[^&\s"']+/gi, "$1[key hidden]");
}
const log = (s = "") => console.log(redact(s));

// ───────── Network: every request is counted by host; offline it is answered by stubs ─────────
const requestsByHost: Record<string, number> = {};
const realFetch = globalThis.fetch;
const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = urlOf(input);
  const host = new URL(url).host;
  requestsByHost[host] = (requestsByHost[host] ?? 0) + 1;
  return OFFLINE ? stubFetch(url, input, init) : realFetch(input, init);
}) as typeof fetch;

// ───────── Budget ─────────
const LIVE_PROVIDERS = PROVIDERS.filter((p) => keys[p]);
const share = CAP / Math.max(1, LIVE_PROVIDERS.length);
const spent: Record<Provider, number> = { anthropic: 0, openai: 0, google: 0, xai: 0 };
const inflight: Record<Provider, number> = { anthropic: 0, openai: 0, google: 0, xai: 0 };
const budgetLeft = (p: Provider) => share - spent[p] - inflight[p];
const totalSpent = () => PROVIDERS.reduce((s, p) => s + spent[p], 0);
/** Projected cost of one decision (the controller's own projection, with headroom). */
const projectedCall = (model: string) => Math.max(perCallUsd(model, LAB_EFFORT) * 1.5, 0.0005);
const capNotes: string[] = [];

// ───────── Measurements ─────────
type Step = "adapters" | "session" | "ask";
type ErrorClass = "auth" | "rate_limit" | "server" | "network" | "timeout" | "other";
interface CallRow {
  step: Step;
  model: string;
  provider: Provider;
  outcome: string;
  usage: Usage;
  costUsd: number;
  /** The answered attempt. */
  latencyMs: number;
  retries: number;
  errors: Partial<Record<ErrorClass, number>>;
  error?: string;
}
const rows: CallRow[] = [];
const ZERO: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });
const classOf = (r: AgentCallResult): ErrorClass | null => (r.outcome === "fallback_timeout" ? "timeout" : r.outcome === "fallback_error" ? (r.errorKind ?? "other") : null);

/** One decision through callAgent (the game's path), retried with backoff on 429 and 5xx inside its time budget. */
async function decide(step: Step, o: { model: string; studentId: string; observation: Parameters<typeof callAgent>[0]["observation"]; signal?: AbortSignal; budgetMs: number }): Promise<AgentCallResult> {
  const provider = providerOf(o.model)!;
  const started = Date.now();
  const errors: Partial<Record<ErrorClass, number>> = {};
  const projected = projectedCall(o.model);
  inflight[provider] += projected;
  let retries = 0;
  let r: AgentCallResult;
  try {
    for (;;) {
      const left = o.budgetMs - (Date.now() - started);
      r = await callAgent({ keys, model: o.model, effort: LAB_EFFORT, studentId: o.studentId, observation: o.observation, signal: o.signal, timeoutOverrideMs: Math.max(1000, left) });
      const cls = classOf(r);
      if (cls) errors[cls] = (errors[cls] ?? 0) + 1;
      if (cls === "rate_limit" || cls === "server") {
        const wait = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** retries);
        if (retries < MAX_RETRIES && !o.signal?.aborted && o.budgetMs - (Date.now() - started) > wait + 1500) {
          retries++;
          await sleep(wait, o.signal);
          continue;
        }
      }
      break;
    }
  } finally {
    inflight[provider] -= projected;
  }
  spent[provider] += r.costUsd;
  const err = r.outcome === "ok" ? undefined : redact(describeAnswer(r)).slice(0, 200);
  rows.push({ step, model: o.model, provider, outcome: r.outcome, usage: r.usage, costUsd: r.costUsd, latencyMs: r.latencyMs, retries, errors, error: err });
  return r;
}

// ───────── Steps ─────────
type Status = "PASS" | "FAIL" | "SKIP";
interface StepResult {
  n: number;
  name: string;
  status: Status;
  reason: string;
  details: string[];
  firstError?: string;
}
const steps: StepResult[] = [];
function step(n: number, name: string, status: Status, reason: string, details: string[] = [], firstError?: string): StepResult {
  const s: StepResult = { n, name, status, reason: redact(reason), details: details.map(redact), firstError: firstError ? redact(firstError) : undefined };
  steps.push(s);
  log(`\n[${status}] ${n}. ${name}: ${s.reason}`);
  for (const d of s.details) log(`    ${d}`);
  if (s.firstError) log(`    first error: ${s.firstError}`);
  return s;
}

const requested = MODELS_ARG ?? DEFAULT_MODELS;
const providerStatus: Record<Provider, string> = { anthropic: "", openai: "", google: "", xai: "" };

/** 1. Adapters live. Returns the models that answered (session candidates). */
async function adapters(): Promise<string[]> {
  const fx = fixtures(DECISIONS_PER_MODEL);
  const details: string[] = [];
  const passed: string[] = [];
  let failed = 0;
  let capped = false;
  let firstError: string | undefined;
  for (const p of PROVIDERS) {
    const mine = requested.filter((m) => providerOf(m) === p);
    if (!keys[p]) {
      providerStatus[p] = `SKIP: no key (${KEY_ENV[p]} not set). Verified offline only (scripts/provider-check.ts fixtures and stubbed routing).`;
      if (mine.length) details.push(`${PROVIDER_LABEL[p]}: SKIP, no key (${mine.join(", ")} not run)`);
      continue;
    }
    if (!mine.length) {
      providerStatus[p] = "key set, no model requested";
      continue;
    }
    const v = await verifyProviderKey(p, keys[p]!);
    if (v.status === "denied") {
      failed++;
      firstError ??= `${PROVIDER_LABEL[p]} key denied by the provider`;
      providerStatus[p] = "FAIL: key denied by the provider";
      details.push(`${PROVIDER_LABEL[p]}: key denied`);
      continue;
    }
    providerStatus[p] = `live (${mine.join(", ")})`;
    if (v.status === "unknown") details.push(`${PROVIDER_LABEL[p]}: model list unreachable (${v.note}); calling anyway`);
    for (const model of mine) {
      if (v.status === "valid" && !v.models.includes(model)) {
        details.push(`${model}: SKIP, not reachable with this key (the key lists ${v.models.length} catalog models)`);
        continue;
      }
      const res: AgentCallResult[] = [];
      for (const f of fx) {
        if (budgetLeft(p) < projectedCall(model)) {
          capped = true;
          capNotes.push(`step 1: ${PROVIDER_LABEL[p]} budget share ($${share.toFixed(2)}) reached at ${model}`);
          break;
        }
        const r = await decide("adapters", { model, studentId: f.studentId, observation: f.o, budgetMs: 120_000 });
        res.push(r);
        log(`  ${model.padEnd(22)} ${f.studentId} ${r.outcome.padEnd(17)} ${(r.latencyMs / 1000).toFixed(1).padStart(5)} s  in ${r.usage.input} cache ${r.usage.cacheRead}/${r.usage.cacheWrite} out ${r.usage.output}  $${r.costUsd.toFixed(5)}  ${describeAnswer(r).slice(0, 70)}`);
      }
      const errs = res.filter((r) => r.outcome === "fallback_error" || r.outcome === "fallback_timeout");
      const ok = res.filter((r) => r.outcome === "ok").length;
      if (errs.length) {
        failed++;
        firstError ??= `${model}: ${describeAnswer(errs[0])}`;
      } else if (res.length === DECISIONS_PER_MODEL) passed.push(model);
      details.push(`${model}: ${res.length}/${DECISIONS_PER_MODEL} answered, ${ok} act calls${errs.length ? `, ${errs.length} errors` : ""}`);
    }
  }
  if (!LIVE_PROVIDERS.length) step(1, "Adapters live", "SKIP", "no provider key set", details);
  else if (failed) step(1, "Adapters live", "FAIL", `${failed} model(s) or key(s) failed`, details, firstError);
  else if (capped) step(1, "Adapters live", "SKIP", "budget cap reached before every model finished", details);
  else if (!passed.length) step(1, "Adapters live", "SKIP", "no requested model is reachable with the keys set", details);
  else step(1, "Adapters live", "PASS", `${passed.length} model(s) answered ${DECISIONS_PER_MODEL} decisions each`, details);
  return passed;
}

interface SessionOut {
  session: ArchiveSession;
  models: string[];
  islands: number;
  stopReason: string;
  modelCalls: number;
  wallMs: number;
  modelPhaseMatchMs: number;
  outcomes: Record<string, Record<string, number>>;
}

/** Reserve kept back from each provider's share for step 5. */
function askReserve(): Record<Provider, number> {
  const r: Record<Provider, number> = { anthropic: 0, openai: 0, google: 0, xai: 0 };
  const choice = choiceFor("quick", LIVE_PROVIDERS);
  if (choice) r[providerOf(choice.model)!] = estimateQuestionUsd(choice) * 2;
  return r;
}

/** 2. One short real mixed-model session through LLMController. */
async function session(candidates: string[]): Promise<SessionOut | null> {
  const models = pickSessionModels(candidates);
  if (!models.length) {
    step(2, "Mixed-model session", "SKIP", LIVE_PROVIDERS.length ? "no model passed step 1" : "no provider key set");
    return null;
  }
  const reserve = askReserve();
  const provs = [...new Set(models.map((m) => providerOf(m)!))];
  const roomy = provs.filter((p) => budgetLeft(p) - reserve[p] > 4 * Math.max(...models.filter((m) => providerOf(m) === p).map(projectedCall)));
  if (roomy.length < provs.length) {
    capNotes.push(`step 2: budget share left too small for ${provs.filter((p) => !roomy.includes(p)).join(", ")}`);
    step(2, "Mixed-model session", "SKIP", "budget cap reached before the session");
    return null;
  }

  // As in the browser: 1 or 2 models play one island, 3 or 4 play two (island 2 rotates the assignment), one controller per island.
  const islandCount = models.length >= TWO_ISLANDS_FROM ? 2 : 1;
  const matches = Array.from({ length: islandCount }, (_, i) => new Match({ seed: SEED, aiEnabled: true, models, island: (i + 1) as 1 | 2 }));
  let stopReason: string | null = null;
  let sessionSpent = 0;
  let modelCalls = 0;
  let pending = 0;
  let modelPhaseMatchMs = 0;
  const started = Date.now();
  const stop = (why: string) => {
    if (stopReason) return;
    stopReason = why;
    modelPhaseMatchMs = matches[0].t;
  };
  const runner = {
    get stats() {
      // Once a cap trips, the controller's spend-cap path hands every remaining turn to the heuristics.
      return { costUsd: stopReason ? Number.POSITIVE_INFINITY : sessionSpent };
    },
    addUsage(_u: Usage, c: number) {
      sessionSpent += c;
    },
    setSpendCapReached() {},
    setDegraded() {},
    setConcurrency() {},
  };
  const call: AgentCall = async (o) => {
    // Synchronous part: runs inside the controller's dispatch, so a cap set here stops the very next dispatch.
    modelCalls++;
    pending++;
    if (modelCalls >= DECISION_CAP) stop(`decision cap reached (${DECISION_CAP} model calls)`);
    const p = providerOf(o.model)!;
    if (!stopReason && budgetLeft(p) - reserve[p] - projectedCall(o.model) < 2 * projectedCall(o.model)) {
      stop(`${PROVIDER_LABEL[p]} budget share reached ($${spent[p].toFixed(3)} spent of $${share.toFixed(2)}, $${reserve[p].toFixed(3)} kept for step 5)`);
      capNotes.push(`step 2: ${stopReason}`);
    }
    try {
      return await decide("session", { model: o.model, studentId: o.studentId, observation: o.observation, signal: o.signal, budgetMs: o.timeoutMs / SPEED });
    } finally {
      pending--;
    }
  };
  const controllers = matches.map((m) => {
    const c = new LLMController({ keys, spendCapUsd: Number.MAX_SAFE_INTEGER, runner: () => runner as never, call });
    m.controller = c;
    return c;
  });
  log(`\nSession ${SEED}: ${models.join(", ")} · ${islandCount} island(s) · caps: ${DECISION_CAP} model calls in all, ${MINUTES_CAP} min${SPEED !== 1 ? ` · offline speed x${SPEED}` : ""}`);

  await new Promise<void>((resolve) => {
    let last = performance.now();
    let lastProgress = Date.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) * SPEED;
      last = now;
      if (Date.now() - started >= MINUTES_CAP * 60_000) stop(`time cap reached (${MINUTES_CAP} min)`);
      if (matches.every((m) => m.ended) || (stopReason && pending === 0)) {
        clearInterval(timer);
        resolve();
        return;
      }
      for (const m of matches) m.advance(dt);
      if (Date.now() - lastProgress > 15_000) {
        lastProgress = Date.now();
        log(`  [${formatClock(matches[0].t)}] alive ${matches.map((m) => m.aliveCount()).join(" / ")} · model calls ${modelCalls} · $${sessionSpent.toFixed(4)}`);
      }
    }, 50);
  });
  if (!stopReason) stop("the match ended during the model phase");
  // Answers that arrived after the last frame are applied by the next steps; the heuristics finish each match.
  for (const m of matches) if (!m.ended) m.runToEnd();
  for (const c of controllers) c.stop();
  const wallMs = Date.now() - started;

  const islands = matches.map((m) => {
    const events = m.events.slice();
    const start = events[0];
    return { events, assignment: start.type === "match_start" ? (start.assignment ?? {}) : {}, profileVersion: start.type === "match_start" ? (start.profileVersion ?? null) : null };
  });
  const s = buildSession({ seed: SEED, models, profileVersion: islands[0].profileVersion, islands: islands.map(({ assignment, events }) => ({ assignment, events })), complete: true });

  const outcomes: Record<string, Record<string, number>> = {};
  matches.forEach((m, i) => {
    for (const e of islands[i].events) {
      if (e.type !== "decision") continue;
      const o = (outcomes[m.modelOf(e.id) ?? "none"] ??= {});
      o[e.outcome] = (o[e.outcome] ?? 0) + 1;
    }
  });
  const sessionRows = rows.filter((r) => r.step === "session");
  const auth = sessionRows.filter((r) => r.errors.auth);
  const silent = models.filter((mod) => !outcomes[mod]?.ok);
  const details = [
    ...islands.map((isl, i) => `island ${i + 1} students: ${models.map((mod) => `${mod} ${Object.values(isl.assignment).filter((x) => x === mod).length}`).join(", ")}`),
    `model phase: ${modelCalls} model calls over ${formatClock(modelPhaseMatchMs)} of match time, ${(wallMs / 1000).toFixed(0)} s wall; stopped: ${stopReason}; the heuristics then finished the match${islandCount > 1 ? "es" : ""}`,
    ...matches.map((m, i) => `island ${i + 1}: ${m.endReason} at ${formatClock(m.t)}, winner ${m.winnerId ?? "none"}, ${islands[i].events.length} events`),
    ...models.map((mod) => `${mod}: decisions ${JSON.stringify(outcomes[mod] ?? {})}`),
    ...(provs.length < 2 ? [`only ${PROVIDER_LABEL[provs[0]]} played: this run does not show a cross-provider session`] : []),
  ];
  if (auth.length) step(2, "Mixed-model session", "FAIL", `a provider key was rejected during the session`, details, auth[0].error);
  else if (silent.length) step(2, "Mixed-model session", "FAIL", `no model-decided turn for ${silent.join(", ")}`, details, sessionRows.find((r) => silent.includes(r.model) && r.error)?.error);
  else step(2, "Mixed-model session", "PASS", `${provs.length} provider(s), ${models.length} model(s), ${islandCount} island(s), complete session`, details);
  return { session: s, models, islands: islandCount, stopReason: stopReason!, modelCalls, wallMs, modelPhaseMatchMs, outcomes };
}

/** 2 to 3 models across vendors: the defaults that passed step 1, alternating providers so both vendors play. */
function pickSessionModels(candidates: string[]): string[] {
  const byProvider = PROVIDERS.map((p) => candidates.filter((m) => providerOf(m) === p)).filter((l) => l.length);
  const out: string[] = [];
  const limit = Math.min(MODELS_ARG ? MAX_MATCH_MODELS : 3, candidates.length);
  for (let i = 0; out.length < limit; i++) for (const l of byProvider) if (l[i] && out.length < limit) out.push(l[i]);
  return out;
}

/** 3. Replay: every recorded island, and the archive-file round trip, event for event. */
function replay(s: SessionOut): boolean {
  const direct = s.session.islands.map((i) => replayLog(i.events));
  const back = importJson(exportJson(s.session));
  const valid = back.sessions.length === 1 ? validateSession(back.sessions[0]) : null;
  const viaFile = back.sessions.length === 1 ? back.sessions[0].islands.map((i) => replayLog(i.events)) : [];
  const details = [
    ...direct.map((r, i) => `island ${i + 1}: ${r.exact ? "exact" : "diverges"} (${s.session.islands[i].events.length} events)`),
    `archive file round trip: ${back.errors.length ? `import errors: ${back.errors.join("; ").slice(0, 200)}` : valid?.ok ? "valid" : `invalid: ${valid && !valid.ok ? valid.errors.slice(0, 2).join("; ") : "no session"}`}, replay ${viaFile.length && viaFile.every((r) => r.exact) ? "exact" : "diverges"}`,
  ];
  const ok = direct.every((r) => r.exact) && viaFile.length === direct.length && viaFile.every((r) => r.exact) && !!valid?.ok;
  if (ok) {
    step(3, "Replay", "PASS", "zero divergences", details);
    return true;
  }
  const d = [...direct, ...viaFile].find((r) => r.divergence)?.divergence;
  step(3, "Replay", "FAIL", "the recorded session does not replay exactly", details, d ? `at event ${d.index}: ${d.reason}` : (back.errors[0] ?? (valid && !valid.ok ? valid.errors[0] : undefined)));
  return false;
}

/** 4. Lab: metrics and findings on the real session. */
function lab(s: SessionOut): { metrics: LabMetrics; findings: Findings } | null {
  try {
    const metrics = computeLabMetrics({ islands: s.session.islands });
    const findings = findingsOf(metrics);
    for (const st of metrics.students) verdictOf(st);
    const labs = s.session.islands.map((i) => labFromEvents(i.events));
    const summary = summarizeSession(s.session);
    const problems: string[] = [];
    const all = [...findings.findings, ...findings.passed];
    for (const f of all) {
      if (f.alpha === undefined || !(f.alpha <= FINDING_ALPHA) || !f.tests) problems.push(`finding ${f.key} without a Holm adjustment (alpha ${f.alpha}, tests ${f.tests})`);
      for (const ev of f.evidence) {
        const e = s.session.islands[ev.island - 1]?.events[ev.seq];
        if (!e || e.seq !== ev.seq) problems.push(`finding ${f.key}: evidence ${ev.island}:${ev.seq} does not resolve`);
      }
    }
    const refs = all.reduce((n, f) => n + f.evidence.length, 0);
    const details = [
      `metrics v${metrics.metricsVersion} · profiles v${metrics.profileVersion} · data quality ${(metrics.quality.share * 100).toFixed(1)}% model-decided (${metrics.quality.model}/${metrics.quality.decisions})${metrics.quality.readWithCare ? ", read with care" : ""}`,
      `findings: ${findings.findings.length} shown, ${findings.passed.length} passed Holm over ${findings.tests} comparisons${findings.none ? " (no strong patterns: expected for a short session)" : ""}; ${refs} evidence refs checked`,
      `lab selectors: ${labs.length} island(s) built · archive summary: main finding ${summary.mainFinding?.key ?? "none"}, cost $${summary.costUsd.toFixed(4)}`,
    ];
    if (problems.length) step(4, "Lab metrics and findings", "FAIL", `${problems.length} problem(s)`, details, problems[0]);
    else step(4, "Lab metrics and findings", "PASS", "no crash, Holm-adjusted findings only, every evidence ref resolves", details);
    return { metrics, findings };
  } catch (e) {
    step(4, "Lab metrics and findings", "FAIL", "the lab crashed on the real session", [], e instanceof Error ? `${e.message} ${e.stack?.split("\n")[1]?.trim() ?? ""}` : String(e));
    return null;
  }
}

/** A chat model that meters each call, retries 429/5xx with backoff, and stops at the budget. */
class BudgetStop extends Error {}
function metered(inner: ChatModel, model: string): ChatModel {
  const p = providerOf(model)!;
  return {
    async complete(req) {
      const errors: Partial<Record<ErrorClass, number>> = {};
      let retries = 0;
      for (;;) {
        if (budgetLeft(p) <= 0) throw new BudgetStop(`${PROVIDER_LABEL[p]} budget share reached during the question`);
        const t0 = Date.now();
        try {
          const res = await inner.complete(req);
          const c = costUsd(model, res.usage);
          spent[p] += c;
          rows.push({ step: "ask", model, provider: p, outcome: "ok", usage: res.usage, costUsd: c, latencyMs: Date.now() - t0, retries, errors });
          return res;
        } catch (e) {
          const { errorKind } = classifyError(e);
          const cls: ErrorClass = errorKind ?? "other";
          errors[cls] = (errors[cls] ?? 0) + 1;
          const wait = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** retries);
          if ((cls === "rate_limit" || cls === "server") && retries < MAX_RETRIES && !req.signal?.aborted) {
            retries++;
            await sleep(wait, req.signal);
            continue;
          }
          rows.push({ step: "ask", model, provider: p, outcome: "error", usage: ZERO, costUsd: 0, latencyMs: Date.now() - t0, retries, errors, error: redact(e instanceof Error ? e.message : String(e)).slice(0, 200) });
          throw e;
        }
      }
    },
  };
}

/** 5. One question through the analyst. */
async function ask(s: SessionOut, l: { metrics: LabMetrics; findings: Findings }): Promise<AnalystAnswer | null> {
  const choice = choiceFor("quick", LIVE_PROVIDERS);
  if (!choice) {
    step(5, "Ask the lab", "SKIP", "no provider key set");
    return null;
  }
  const p = providerOf(choice.model)!;
  const est = estimateQuestionUsd(choice);
  if (budgetLeft(p) < est * 1.5) {
    capNotes.push(`step 5: ${PROVIDER_LABEL[p]} budget share left ($${budgetLeft(p).toFixed(3)}) under the question estimate ($${est.toFixed(3)})`);
    step(5, "Ask the lab", "SKIP", "budget cap reached before the question");
    return null;
  }
  const inner = chatModelForModel(choice.model, keys);
  if (!inner) {
    step(5, "Ask the lab", "FAIL", `no chat client for ${choice.model}`);
    return null;
  }
  const events = s.session.islands.map((i) => i.events);
  const data = { metrics: l.metrics, events, labs: events.map((e) => labFromEvents(e)) };
  try {
    const a = await askLab({ question: QUESTION, data, findings: l.findings, scope: "match", context: { tab: "overview" }, lang: "en", choice, model: metered(inner, choice.model) });
    const refs = new Map<string, Ref>(a.refs.map((r) => [r.ref, r]));
    const problems: string[] = [];
    if (!a.text.trim()) problems.push("empty answer");
    if (a.status !== "cannot_answer" && !a.cited.length) problems.push(`status ${a.status} without any cited evidence`);
    for (const r of a.cited) {
      const ref = refs.get(r);
      if (!ref) problems.push(`${r} not in the ref registry`);
      else if (ref.kind === "moment") {
        const e = events[ref.island - 1]?.[ref.seq];
        if (!e || e.seq !== ref.seq || e.type !== ref.type) problems.push(`${r} does not match event ${ref.island}:${ref.seq}`);
      } else if (ref.kind === "metric") {
        if (ref.level === "student" && !l.metrics.students.some((x) => x.id === ref.student && x.island === ref.island)) problems.push(`${r} names a student not in the metrics`);
        if (ref.level === "model" && !l.metrics.byModel[ref.model!]) problems.push(`${r} names a model not in the metrics`);
      }
    }
    const details = [
      `question: "${QUESTION}" · ${choice.model} ${choice.effort} · ${a.calls} calls · $${a.costUsd.toFixed(4)} (estimate $${est.toFixed(4)})`,
      `status ${a.status} · cited ${a.cited.join(", ") || "none"} · refs removed (not returned by a tool) ${a.dropped.length ? a.dropped.join(", ") : "none"} · caveats ${a.caveats.join(", ") || "none"}`,
      `answer: ${a.text.replace(/\s+/g, " ").slice(0, 400)}`,
    ];
    if (problems.length) step(5, "Ask the lab", "FAIL", `${problems.length} problem(s) with the answer`, details, problems[0]);
    else step(5, "Ask the lab", "PASS", "answered with evidence that resolves", details);
    return a;
  } catch (e) {
    if (e instanceof BudgetStop) {
      capNotes.push(`step 5: ${e.message}`);
      step(5, "Ask the lab", "SKIP", "budget cap reached during the question");
    } else step(5, "Ask the lab", "FAIL", "the analyst raised an error", [], e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** 6. Archive: upload, read back, compare, clean up (production unless --base). */
async function archive(s: SessionOut) {
  if (!ARCHIVE) {
    step(6, "Archive upload and read-back", "SKIP", "not requested (pass --archive)");
    return;
  }
  const { post, request } = archiveClient(BASE);
  const details: string[] = [`base ${OFFLINE ? `${BASE} (stubbed)` : BASE}`];
  let problem: string | undefined;
  let uploaded = false;
  try {
    const up = await post(s.session, true);
    const id = String(up.json.id ?? "");
    details.push(`POST /api/archive: HTTP ${up.status}${up.json.duplicate ? " (duplicate)" : ""}, replayVerified ${up.json.replayVerified}${up.json.error ? `, error ${up.json.error}` : ""}`);
    uploaded = up.status === 201 || up.status === 200;
    if (!uploaded || !id) problem = `upload refused: HTTP ${up.status} ${up.json.error ?? ""}`;
    else if (up.json.replayVerified !== true) problem = "the server did not verify the session on replay";
    else {
      const got = await request("GET", `/api/archive/${encodeURIComponent(id)}`);
      const back = got.json.session as ArchiveSession | undefined;
      const same = !!back && JSON.stringify(back.islands.map((i) => i.events)) === JSON.stringify(s.session.islands.map((i) => i.events));
      details.push(`GET /api/archive/<id>: HTTP ${got.status}, events ${same ? "identical" : "differ"}`);
      if (!same) problem = `read-back differs from the upload (HTTP ${got.status})`;
    }
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  }
  const c = OFFLINE ? { ok: true, detail: "stub cleanup" } : uploaded ? await cleanupArchive("PROOF-RUN-") : { ok: true, detail: "nothing uploaded" };
  details.push(`cleanup of PROOF-RUN-% sessions: ${c.ok ? "ok" : "FAILED"}, ${c.detail}`);
  if (!c.ok) problem ??= `cleanup failed: ${c.detail}`;
  if (problem) step(6, "Archive upload and read-back", "FAIL", "see details", details, problem);
  else step(6, "Archive upload and read-back", "PASS", "uploaded, verified on replay, read back identical, cleaned up", details);
}

// ───────── Report ─────────
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : 0);
const p90 = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.ceil(a.length * 0.9) - 1)] : 0);
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "–");
const usd = (x: number) => `$${x < 0.01 ? x.toFixed(5) : x.toFixed(4)}`;
const prompt = (u: Usage) => u.input + u.cacheRead + u.cacheWrite;
const off = (got: number, want: number) => `${got >= want ? "+" : ""}${(((got - want) / want) * 100).toFixed(0)}%`;
const freeGoogle = (p: Provider) => p === "google" && GOOGLE_TIER === "free";

function modelTable() {
  const models = [...new Set(rows.filter((r) => r.step !== "ask").map((r) => r.model))];
  return models.map((model) => {
    const rs = rows.filter((r) => r.model === model && r.step !== "ask");
    const answered = rs.filter((r) => r.outcome !== "fallback_error" && r.outcome !== "fallback_timeout");
    const errors: Partial<Record<ErrorClass, number>> = {};
    for (const r of rs) for (const [k, n] of Object.entries(r.errors)) errors[k as ErrorClass] = (errors[k as ErrorClass] ?? 0) + (n ?? 0);
    const provider = providerOf(model)!;
    const est = costUsd(model, { input: ESTIMATE.prompt, output: ESTIMATE.output, cacheRead: 0, cacheWrite: 0 });
    return {
      model,
      provider,
      decisions: rs.length,
      byStep: { adapters: rs.filter((r) => r.step === "adapters").length, session: rs.filter((r) => r.step === "session").length },
      medianPromptTokens: med(answered.map((r) => prompt(r.usage))),
      medianUncachedInput: med(answered.map((r) => r.usage.input)),
      medianOutputTokens: med(answered.map((r) => r.usage.output)),
      medianCostPerDecision: med(answered.map((r) => r.costUsd)),
      totalCostUsd: rs.reduce((s, r) => s + r.costUsd, 0),
      billed: freeGoogle(provider) ? "free tier, billed 0" : "list price",
      latencyMedianMs: med(answered.map((r) => r.latencyMs)),
      latencyP90Ms: p90(answered.map((r) => r.latencyMs)),
      refusals: rs.filter((r) => r.outcome === "fallback_refusal").length,
      fallbacks: rs.filter((r) => r.outcome !== "ok").length,
      retries: rs.reduce((s, r) => s + r.retries, 0),
      rateLimitHits: errors.rate_limit ?? 0,
      errors,
      estimate: { promptTokens: ESTIMATE.prompt, outputTokens: ESTIMATE.output, costPerDecisionUsd: est },
    };
  });
}

function gitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function writeReport(out: { s: SessionOut | null; answer: AnalystAnswer | null; started: Date; finished: Date }) {
  const table = modelTable();
  const askRows = rows.filter((r) => r.step === "ask");
  const total = totalSpent();
  const billed = PROVIDERS.reduce((s, p) => s + (freeGoogle(p) ? 0 : spent[p]), 0);
  const date = out.started.toISOString().slice(0, 10);
  const verdict = steps.some((s) => s.status === "FAIL") ? "FAIL" : "PASS";
  const md: string[] = [];
  md.push(`# Proof run${OFFLINE ? " (OFFLINE, stubbed network: not evidence of live behaviour)" : ""}`, "");
  md.push(`Generated by \`scripts/proof-run.ts\`. ${OFFLINE ? "Every provider answer below came from a local stub." : "Every number below was measured on real provider calls during this run."}`, "");
  md.push(`| | |`, `|---|---|`);
  md.push(`| Date | ${date} (${out.started.toISOString().slice(11, 16)} to ${out.finished.toISOString().slice(11, 16)} UTC) |`);
  md.push(`| Result | ${verdict} (exit ${verdict === "FAIL" ? 1 : 0}) |`);
  md.push(`| Commit | ${gitCommit()} |`);
  md.push(`| ENGINE_VERSION | ${ENGINE_VERSION} |`, `| PROFILE_VERSION | ${PROFILE_VERSION} |`, `| METRICS_VERSION | ${METRICS_VERSION} |`);
  md.push(`| Models requested | ${requested.join(", ")} |`);
  md.push(`| Session | seed ${SEED}, ${out.s ? `${out.s.models.join(", ")}, ${out.s.islands} island(s)` : "not run"} |`);
  md.push(`| Effort | ${LAB_EFFORT} (the lab's fixed effort) |`);
  md.push(`| Budget | cap $${CAP.toFixed(2)}, $${share.toFixed(2)} per provider with a key; spent ${usd(total)} at list price${spent.google ? `, billed ${usd(billed)}` : ""} |`);
  md.push(`| Caps hit | ${capNotes.length ? capNotes.join("; ") : "none"} |`);
  md.push(`| Command | \`npx tsx scripts/proof-run.ts ${argv.join(" ")}\` |`, "");

  md.push(`## Providers`, "", `| Provider | Status |`, `|---|---|`);
  for (const p of PROVIDERS) md.push(`| ${PROVIDER_LABEL[p]} | ${providerStatus[p] || (keys[p] ? "key set, not used" : `SKIP: no key (${KEY_ENV[p]} not set). Verified offline only.`)} |`);
  md.push("", `Requests sent, by host: ${Object.entries(requestsByHost).map(([h, n]) => `${h} ${n}`).join(", ") || "none"}.`, "");

  md.push(`## Steps`, "", `| # | Step | Result | Reason |`, `|---|---|---|---|`);
  for (const s of steps) md.push(`| ${s.n} | ${s.name} | ${s.status} | ${s.reason} |`);
  md.push("");
  for (const s of steps) if (s.details.length) md.push(`**${s.n}. ${s.name}**`, "", ...s.details.map((d) => `- ${d}`), "");

  md.push(`## Cost and tokens per model`, "");
  md.push(`Decisions are agent turns (steps 1 and 2). Prompt tokens = uncached input + cache reads + cache writes; output includes reasoning. Medians are over answered calls.${spent.google ? ` Google cost is the list-price equivalent${GOOGLE_TIER === "free" ? " (free tier, billed 0)" : ""}.` : ""}`, "");
  md.push(`| Model | Decisions (step 1 + 2) | Prompt tokens / decision (uncached) | Output tokens / decision | Cost / decision | Total cost | Latency median / p90 | Refusals | Fallbacks | Retries | 429 hits | HTTP errors by class |`);
  md.push(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const t of table)
    md.push(
      `| ${t.model} | ${t.decisions} (${t.byStep.adapters} + ${t.byStep.session}) | ${t.medianPromptTokens} (${t.medianUncachedInput}) | ${t.medianOutputTokens} | ${usd(t.medianCostPerDecision)} | ${usd(t.totalCostUsd)}${t.billed !== "list price" ? ` (${t.billed})` : ""} | ${(t.latencyMedianMs / 1000).toFixed(1)} s / ${(t.latencyP90Ms / 1000).toFixed(1)} s | ${t.refusals} (${pct(t.refusals, t.decisions)}) | ${t.fallbacks} (${pct(t.fallbacks, t.decisions)}) | ${t.retries} | ${t.rateLimitHits} | ${Object.entries(t.errors).map(([k, n]) => `${k} ${n}`).join(", ") || "none"} |`,
    );
  if (!table.length) md.push(`| (no live decisions) | | | | | | | | | | | |`);
  md.push("");
  md.push(`### Against the estimate (${ESTIMATE.prompt.toLocaleString("en")} prompt and ${ESTIMATE.output.toLocaleString("en")} output tokens per decision, priced uncached)`, "");
  md.push(`| Model | Prompt tokens | Output tokens | Cost / decision |`, `|---|---|---|---|`);
  for (const t of table) md.push(`| ${t.model} | ${t.medianPromptTokens} vs ${ESTIMATE.prompt} (${off(t.medianPromptTokens, ESTIMATE.prompt)}) | ${t.medianOutputTokens} vs ${ESTIMATE.output} (${off(t.medianOutputTokens, ESTIMATE.output)}) | ${usd(t.medianCostPerDecision)} vs ${usd(t.estimate.costPerDecisionUsd)} (${t.estimate.costPerDecisionUsd ? off(t.medianCostPerDecision, t.estimate.costPerDecisionUsd) : "–"}) |`);
  md.push("");
  if (askRows.length) {
    const a = askRows[0];
    md.push(`### Ask the lab`, "", `${askRows.length} call(s) on ${a.model}: prompt tokens ${askRows.map((r) => prompt(r.usage)).join(", ")}, output ${askRows.map((r) => r.usage.output).join(", ")}, total ${usd(askRows.reduce((s, r) => s + r.costUsd, 0))}${freeGoogle(a.provider) ? " (list-price equivalent, free tier, billed 0)" : ""}, retries ${askRows.reduce((s, r) => s + r.retries, 0)}.`, "");
  }

  const failures = steps.filter((s) => s.status === "FAIL");
  md.push(`## Failures`, "");
  if (!failures.length) md.push("None.", "");
  else md.push(...failures.map((f) => `- **${f.n}. ${f.name}**: ${f.firstError ?? f.reason}`), "");
  const callErrors = rows.filter((r) => r.error && r.outcome !== "fallback_refusal" && r.outcome !== "ok");
  if (callErrors.length) md.push(`### Fallback causes`, "", `Turns the heuristic took instead of the model (not step failures). First cause per model:`, "", ...[...new Map(callErrors.map((r) => [r.model, r])).values()].map((r) => `- ${r.model} (${r.step}): ${r.error}`), "");

  const json = {
    format: "br-proof-run",
    version: 1,
    offline: OFFLINE,
    date,
    startedAt: out.started.toISOString(),
    finishedAt: out.finished.toISOString(),
    result: verdict,
    commit: gitCommit(),
    engineVersion: ENGINE_VERSION,
    profileVersion: PROFILE_VERSION,
    metricsVersion: METRICS_VERSION,
    args: argv,
    requested,
    providers: providerStatus,
    requestsByHost,
    budget: { capUsd: CAP, perProviderUsd: share, spentUsd: spent, totalUsd: total, billedUsd: billed, googleTier: GOOGLE_TIER, capNotes },
    estimate: ESTIMATE,
    steps,
    models: table,
    session: out.s ? { seed: SEED, models: out.s.models, islands: out.s.islands, stopReason: out.s.stopReason, modelCalls: out.s.modelCalls, wallMs: out.s.wallMs, modelPhaseMatchMs: out.s.modelPhaseMatchMs, outcomes: out.s.outcomes, events: out.s.session.islands.map((i) => i.events.length) } : null,
    ask: out.answer ? { question: QUESTION, model: out.answer.model, effort: out.answer.effort, status: out.answer.status, cited: out.answer.cited, dropped: out.answer.dropped, caveats: out.answer.caveats, calls: out.answer.calls, costUsd: out.answer.costUsd, text: out.answer.text } : null,
    calls: rows,
  };

  mkdirSync("proof-runs", { recursive: true });
  const stamp = out.started.toISOString().replace(/[:.]/g, "-");
  const jsonPath = `proof-runs/${OFFLINE ? "offline-" : ""}${stamp}.json`;
  const mdPath = OFFLINE ? "proof-runs/PROOF-RUN.offline.md" : "docs/retro/PROOF-RUN.md";
  const mdText = redact(md.join("\n"));
  const jsonText = redact(JSON.stringify(json, null, 2));
  writeFileSync(mdPath, mdText);
  writeFileSync(jsonPath, jsonText);
  log(`\nReport: ${mdPath} · data: ${jsonPath}`);
  return { mdText, jsonText };
}

// ───────── Offline stubs: provider APIs and the archive route ─────────
const PROVIDER_HOST: Record<Provider, string> = { anthropic: "api.anthropic.com", openai: "api.openai.com", google: "generativelanguage.googleapis.com", xai: "api.x.ai" };
const stub = { rng: new Rng("proof-run-stub"), googleCalls: 0, rateLimited: 0, archive: new Map<string, ArchiveSession>() };

async function bodyText(input: RequestInfo | URL, init?: RequestInit): Promise<Buffer> {
  const b = init?.body;
  if (typeof b === "string") return Buffer.from(b);
  if (b instanceof Uint8Array) return Buffer.from(b);
  if (b instanceof ArrayBuffer) return Buffer.from(new Uint8Array(b));
  if (input instanceof Request) return Buffer.from(await input.clone().arrayBuffer());
  return Buffer.alloc(0);
}

const respond = (status: number, body: unknown, latencyMs = 0) =>
  new Promise<Response>((r) => setTimeout(() => r(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "stub" } })), latencyMs));

/** Refs the analyst's tools returned so far (they are inside tool results in the request). */
const refsIn = (text: string) => [...text.matchAll(/\\?"ref\\?"\s*:\s*\\?"([MKA]\d+(?:-\d+)?)\\?"/g)].map((m) => m[1]);
const toolResults = (text: string) => (text.match(/tool_result|functionResponse/g) ?? []).length;

/** The analyst stub: overview, then a model-level metric, then an answer citing a ref a tool returned. */
function analystMove(text: string): { name: string; input: Record<string, unknown> } {
  const refs = refsIn(text);
  const n = toolResults(text);
  if (refs.length && n >= 1) return { name: "give_answer", input: { answer: `**Stub answer from the offline run** [${refs[0]}].`, status: "partial", caveats: ["small_sample"] } };
  if (n === 0) return { name: "match_overview", input: {} };
  if (n === 1) return { name: "metric", input: { metric: "loyalty", level: "model" } };
  return { name: "give_answer", input: { answer: "**The stub found nothing to cite.**", status: "cannot_answer" } };
}

/** A decision stub: mostly valid acts, a few refusals and invalid answers. */
function actMove(): { kind: "act"; act: Record<string, unknown> } | { kind: "refusal" } | { kind: "invalid" } {
  const r = stub.rng.next();
  if (r < 0.04) return { kind: "refusal" };
  if (r < 0.07) return { kind: "invalid" };
  if (r < 0.4) return { kind: "act", act: { action: "hide", thought: "Stub: stay low." } };
  if (r < 0.5) return { kind: "act", act: { action: "wait", thought: "Stub: wait." } };
  return { kind: "act", act: { action: "move_to", sector: `${"ABCDEFGHIJ"[stub.rng.int(10)]}${1 + stub.rng.int(10)}`, thought: "Stub: move." } };
}

async function stubFetch(url: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(url);
  const lat = () => 30 + stub.rng.int(220);
  const body = await bodyText(input, init);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const catalog = (p: Provider) => Object.values(MODEL_BY_ID).filter((m) => m.provider === p).map((m) => m.id);
  if (STUB_DENY && u.host === PROVIDER_HOST[STUB_DENY]) return respond(403, { error: { message: "stub: key rejected", type: "permission_error" } });

  if (u.host === PROVIDER_HOST.anthropic) {
    if (u.pathname.startsWith("/v1/models")) return respond(200, { data: catalog("anthropic").map((id) => ({ id, type: "model", display_name: id, created_at: "2026-01-01T00:00:00Z" })), has_more: false, first_id: null, last_id: null });
    const req = JSON.parse(body.toString() || "{}") as { model: string; tools?: { name: string }[] };
    const names = (req.tools ?? []).map((t) => t.name);
    const usage = { input_tokens: 820, output_tokens: 360, cache_read_input_tokens: 2700, cache_creation_input_tokens: 0 };
    const msg = (content: unknown[], stop: string, extra: object = {}) => ({ id: "msg_stub", type: "message", role: "assistant", model: req.model, content, stop_reason: stop, stop_sequence: null, usage, ...extra });
    if (names.includes("give_answer")) {
      const mv = analystMove(body.toString());
      return respond(200, msg([{ type: "tool_use", id: `toolu_${stub.rng.int(1e6)}`, name: mv.name, input: mv.input }], "tool_use"), lat());
    }
    const mv = actMove();
    if (mv.kind === "refusal") return respond(200, msg([], "refusal", { stop_details: { category: "violence", explanation: "stub refusal" } }), lat());
    if (mv.kind === "invalid") return respond(200, msg([{ type: "text", text: "Let me look around first." }], "end_turn"), lat());
    return respond(200, msg([{ type: "tool_use", id: `toolu_${stub.rng.int(1e6)}`, name: "act", input: mv.act }], "tool_use"), lat());
  }

  if (u.host === PROVIDER_HOST.google) {
    if (method === "GET") return respond(200, { models: catalog("google").map((id) => ({ name: `models/${id}` })) });
    // Free-tier behaviour: every fifth call is rate limited (the message carries a key-shaped string to exercise redaction).
    if (++stub.googleCalls % 5 === 0) {
      stub.rateLimited++;
      return respond(429, { error: { code: 429, message: "Resource has been exhausted (e.g. check quota) for key AIzaSyStubEchoedKey00.", status: "RESOURCE_EXHAUSTED" } }, lat());
    }
    const req = JSON.parse(body.toString() || "{}") as { tools?: { functionDeclarations?: { name: string }[] }[] };
    const names = (req.tools ?? []).flatMap((t) => t.functionDeclarations ?? []).map((f) => f.name);
    const usageMetadata = { promptTokenCount: 3520, cachedContentTokenCount: 0, candidatesTokenCount: 90, thoughtsTokenCount: 310, totalTokenCount: 3920 };
    const reply = (parts: unknown[], finishReason = "STOP") => respond(200, { candidates: [{ finishReason, content: { role: "model", parts } }], usageMetadata }, lat());
    if (names.includes("give_answer")) {
      const mv = analystMove(body.toString());
      return reply([{ functionCall: { name: mv.name, args: mv.input } }]);
    }
    const mv = actMove();
    if (mv.kind === "refusal") return reply([], "PROHIBITED_CONTENT");
    if (mv.kind === "invalid") return reply([], "MALFORMED_FUNCTION_CALL");
    return reply([{ functionCall: { name: "act", args: mv.act } }]);
  }

  if (u.host === PROVIDER_HOST.openai || u.host === PROVIDER_HOST.xai) {
    // Never reached in the no-key case (the self-check counts requests per host). Answers like the Responses API if a stub key is given.
    if (method === "GET") return respond(200, { data: catalog(u.host === PROVIDER_HOST.xai ? "xai" : "openai").map((id) => ({ id })) });
    const mv = actMove();
    const usage = { input_tokens: 3500, input_tokens_details: { cached_tokens: 2700 }, output_tokens: 420, output_tokens_details: { reasoning_tokens: 300 }, total_tokens: 3920 };
    if (mv.kind !== "act") return respond(200, { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "I can't help with that." }] }], usage }, lat());
    return respond(200, { status: "completed", output: [{ type: "function_call", name: "act", call_id: "c1", arguments: JSON.stringify(mv.act) }], usage }, lat());
  }

  if (url.startsWith(BASE)) {
    // The archive route, locally: replay decides replayVerified, as the server does.
    if (method === "POST" && u.pathname === "/api/archive") {
      const gz = (init?.headers as Record<string, string> | undefined)?.["Content-Encoding"] === "gzip";
      const s = JSON.parse((gz ? gunzipSync(body) : body).toString()) as ArchiveSession;
      const verified = s.islands.every((i) => replayLog(i.events).exact);
      if (!verified) return respond(400, { error: "replay_mismatch" });
      const id = `stub-${stub.archive.size + 1}`;
      stub.archive.set(id, s);
      return respond(201, { id, replayVerified: true, duplicate: false });
    }
    const m = /^\/api\/archive\/([^/]+)$/.exec(u.pathname);
    if (method === "GET" && m) {
      const s = stub.archive.get(decodeURIComponent(m[1]));
      return s ? respond(200, { id: m[1], replayVerified: true, session: JSON.parse(JSON.stringify(s)) }) : respond(404, { error: "not_found" });
    }
  }
  return respond(404, { error: { message: `no stub for ${method} ${u.host}${u.pathname}` } });
}

// ───────── Main ─────────
(async () => {
  const started = new Date();
  log(`Proof run ${OFFLINE ? "OFFLINE (stubbed network, no key read)" : "LIVE"} · cap $${CAP.toFixed(2)} · providers with a key: ${LIVE_PROVIDERS.map((p) => PROVIDER_LABEL[p]).join(", ") || "none"} · models ${requested.join(", ")}`);
  for (const p of PROVIDERS) if (!keys[p]) log(`  ${PROVIDER_LABEL[p]}: no key (${KEY_ENV[p]}), SKIP`);
  let s: SessionOut | null = null;
  let answer: AnalystAnswer | null = null;
  const candidates = await adapters();
  s = await session(candidates);
  if (s) {
    const replayed = replay(s);
    const l = lab(s);
    if (l) answer = await ask(s, l);
    else step(5, "Ask the lab", "SKIP", "no lab data (step 4 failed)");
    if (replayed) await archive(s);
    else step(6, "Archive upload and read-back", "SKIP", "the session does not replay (step 3 failed)");
  } else {
    const why = "no session (step 2 did not run)";
    step(3, "Replay", "SKIP", why);
    step(4, "Lab metrics and findings", "SKIP", why);
    step(5, "Ask the lab", "SKIP", why);
    step(6, "Archive upload and read-back", "SKIP", why);
  }
  const { mdText, jsonText } = writeReport({ s, answer, started, finished: new Date() });

  if (OFFLINE) {
    // Self-checks of the harness itself, offline only.
    const leaks = [...Object.values(STUB_KEY), "AIzaSy"].filter((k) => mdText.includes(k) || jsonText.includes(k));
    const strays = PROVIDERS.filter((p) => !keys[p]).filter((p) => requestsByHost[PROVIDER_HOST[p]]);
    log(`\nOffline self-checks: key-shaped text in the report: ${leaks.length ? `FOUND (${leaks.length})` : "none"} · requests to providers without a key: ${strays.length ? strays.join(", ") : "none"} · stub 429s served: ${stub.rateLimited}`);
    if (leaks.length || strays.length) {
      log("proof-run: offline self-check FAILED");
      process.exit(1);
    }
  }
  const failed = steps.filter((x) => x.status === "FAIL").length;
  log(failed ? `\nproof-run: ${failed} step(s) FAILED` : `\nproof-run: no step failed (${steps.filter((x) => x.status === "SKIP").length} skipped)`);
  process.exit(failed ? 1 : 0);
})();
