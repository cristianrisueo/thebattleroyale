// One real AI match, headless, in real time: every student is played by the
// model through the same LLMController the browser uses. Reports the numbers
// balance.ts reports, plus fallback and zone_override rates, effective
// concurrency and cost. The match is spend-capped like in the game.
//
// Key: process.env.BR_SPIKE_KEY (never ANTHROPIC_API_KEY). Never printed,
// logged or written anywhere.
//
// Usage: npx tsx scripts/ai-match.ts [--model claude-haiku-5-5] [--effort low] [--cap 0.50] [--seed AI-1]

import { Match } from "../src/engine/match";
import { LLMController } from "../src/agents/controller";
import { makeClient } from "../src/agents/client";
import { estimateMatch } from "../src/agents/cost";
import { GAME, formatClock } from "../src/config/game";
import { SCHOOL, sectorAt } from "../src/engine/map";
import type { Effort } from "../src/engine/types";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const MODEL = arg("model", "claude-haiku-5-5");
const EFFORT = arg("effort", "low") as Effort;
const CAP = Number(arg("cap", "0.50"));
const SEED = arg("seed", `AI-${Date.now().toString(36).toUpperCase()}`);

const key = process.env.BR_SPIKE_KEY;
if (!key) {
  console.log("BR_SPIKE_KEY missing — skipping.");
  process.exit(0);
}

const stats = { costUsd: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
let capReachedAt: number | null = null;
let scheduler: { concurrency: number; concurrencyMin: number; concurrencyMax: number; queueTimeouts: number } | null = null;
const m = new Match({ seed: SEED, aiEnabled: true, model: MODEL, effort: EFFORT });
const runner = {
  stats,
  addUsage(u: typeof stats.tokens, c: number) {
    stats.costUsd += c;
    for (const k of Object.keys(u) as (keyof typeof u)[]) stats.tokens[k] += u[k];
  },
  setSpendCapReached(v: boolean) {
    if (v && capReachedAt === null) capReachedAt = m.t;
  },
  setDegraded() {},
  setConcurrency(s: NonNullable<typeof scheduler>) {
    scheduler = { ...s };
  },
};
const controller = new LLMController({ client: makeClient(key, false), model: MODEL, effort: EFFORT, spendCapUsd: CAP, runner: () => runner as never });
m.controller = controller;

const outcomes: Record<string, number> = {};
const causes: Record<string, number> = {};
const llmOutcomes: Record<string, number> = {};
let schoolZoneDeaths = 0;
let trappedDeaths = 0;
const trapped = new Set<string>();
let lastLively = GAME.LAST_DEPARTURE_MS;
let lull = 0;
let latencySum = 0;
const killerOf = new Map<string, string>();
const loots = { total: 0, byKiller: 0, byScavenger: 0, llm: 0, lines: [] as string[] };
const lastSource = new Map<string, string>();
let latencyN = 0;
m.onEvent((e) => {
  if (e.type === "pickup") {
    loots.total++;
    const fromKiller = killerOf.get(e.fromId) === e.id;
    if (fromKiller) loots.byKiller++;
    else loots.byScavenger++;
    if (lastSource.get(e.id) === "llm") loots.llm++;
    loots.lines.push(`${formatClock(e.t)} ${e.id} took ${e.weapon} from ${e.fromId} (left ${e.dropped}) · ${fromKiller ? "killer" : "scavenger"} · ${lastSource.get(e.id) ?? "?"}`);
  }
  if (e.type === "decision" && e.action === "pick_up") lastSource.set(e.id, e.source);
  if (e.type === "decision") {
    outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
    if (capReachedAt === null || e.t < capReachedAt) llmOutcomes[e.outcome] = (llmOutcomes[e.outcome] ?? 0) + 1;
    if (e.latencyMs) {
      latencySum += e.latencyMs;
      latencyN++;
    }
  }
  if (e.type === "death") {
    if (e.killerId) killerOf.set(e.id, e.killerId);
    causes[e.cause] = (causes[e.cause] ?? 0) + 1;
    if (e.cause === "zone" && e.sector === SCHOOL.name) schoolZoneDeaths++;
    if (e.cause === "zone" && trapped.has(e.id)) trappedDeaths++;
    console.log(`  ${formatClock(e.t)} death ${e.id} · ${e.cause} · ${e.sector} · ${m.aliveCount()} left`);
  }
  if (e.type === "zone_announced") {
    for (const s of m.students) {
      if (!s.alive || !s.departed || !e.sectors.includes(sectorAt(s.x, s.y).name)) continue;
      const esc = m.escapeFor(s);
      if (!esc || esc.etaMs > e.activatesAt - e.t + GAME.ZONE_GRACE_MS) trapped.add(s.id);
    }
  }
  const lively = e.type === "death" || e.type === "zone_announced" || e.type === "zone_active" || e.type === "alliance_proposed" || e.type === "alliance_formed" || e.type === "alliance_declined" || e.type === "betrayal";
  if (lively && e.t > GAME.LAST_DEPARTURE_MS && m.aliveCount() > 3) {
    lull = Math.max(lull, e.t - lastLively);
    lastLively = e.t;
  }
});

const est = estimateMatch(MODEL, EFFORT) ?? { low: 0, high: 0 };
console.log(`seed ${SEED} · ${MODEL} · effort ${EFFORT} · cap $${CAP.toFixed(2)} · estimate $${est.low.toFixed(2)}–$${est.high.toFixed(2)}`);

const t0 = performance.now();
let last = t0;
const timer = setInterval(() => {
  const now = performance.now();
  m.advance(now - last);
  last = now;
  if (m.ended) {
    clearInterval(timer);
    clearInterval(progress);
    controller.stop();
    report();
  }
}, 50);
const progress = setInterval(() => {
  console.log(`[${formatClock(m.t)}] alive ${m.aliveCount()} · $${stats.costUsd.toFixed(3)} · concurrency ${scheduler?.concurrency ?? 8} · decisions ${Object.values(outcomes).reduce((a, b) => a + b, 0)}`);
}, 30_000);

function report() {
  const total = Object.values(outcomes).reduce((a, b) => a + b, 0);
  const llmTotal = Object.values(llmOutcomes).reduce((a, b) => a + b, 0);
  const pct = (n: number, d: number) => `${((n / Math.max(1, d)) * 100).toFixed(1)}%`;
  const fallbacks = (o: Record<string, number>) => (o.fallback_timeout ?? 0) + (o.fallback_refusal ?? 0) + (o.fallback_invalid ?? 0) + (o.fallback_error ?? 0);
  const deaths = Object.values(causes).reduce((a, b) => a + b, 0);
  console.log("\n— result —");
  console.log(`end ${m.endReason} · duration ${formatClock(m.t)} · winner ${m.winnerId ?? "none"}`);
  console.log(`deaths`, causes, `· zone deaths ${pct(causes.zone ?? 0, deaths)}`);
  console.log(`zone deaths in the school ${schoolZoneDeaths} · zone deaths with no reachable exit ${trappedDeaths}`);
  console.log(`longest mid-game lull ${(lull / 1000).toFixed(0)} s`);
  console.log(`decisions ${total} · outcomes`, outcomes);
  console.log(`before the cap: ${llmTotal} decisions · ok ${pct(llmOutcomes.ok ?? 0, llmTotal)} · fallback ${pct(fallbacks(llmOutcomes), llmTotal)} (timeout ${llmOutcomes.fallback_timeout ?? 0}, refusal ${llmOutcomes.fallback_refusal ?? 0}, invalid ${llmOutcomes.fallback_invalid ?? 0}, error ${llmOutcomes.fallback_error ?? 0}) · interim ${llmOutcomes.heuristic ?? 0} · zone_override ${pct(llmOutcomes.zone_override ?? 0, llmTotal)}`);
  console.log(`zone_override total ${outcomes.zone_override ?? 0} · mean latency ${(latencySum / Math.max(1, latencyN) / 1000).toFixed(1)} s`);
  console.log(`concurrency`, scheduler ?? { concurrency: 8, note: "never changed" }, `· queue timeouts ${controller.stats.queueTimeouts}`);
  console.log(`loots ${loots.total} · by the killer ${loots.byKiller} · by a scavenger ${loots.byScavenger} · decided by the model ${loots.llm}`);
  for (const l of loots.lines) console.log(`  ${l}`);
  console.log(`cost $${stats.costUsd.toFixed(3)} · cap ${capReachedAt === null ? "not reached" : `reached at ${formatClock(capReachedAt)}`} · tokens`, stats.tokens);
  process.exit(0);
}
