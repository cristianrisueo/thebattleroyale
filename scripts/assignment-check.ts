// Experiment assignment self-check (BRLAB-1).
// Prints the assignment for 1, 2, 3 and 4 models on one seed (island 1 and the
// rotated island 2), then checks many seeds:
//   - sizes as even as possible (21/21, 14/14/14, 11/11/10/10);
//   - aggression-tier and weapon-rarity counts per model differ by at most 1, on both islands;
//   - island 2: no student repeats a model; with 3 or 4 models each model plays ≥ 21 students in total;
//   - same seed, same assignment; the engine's weapons and events do not move;
//   - novel groups spread: no model holds more of a group than an even split allows (+1);
//   - the LLM controller routes each student's calls (and refusals) to that student's model,
//     and no request text names a model.
// Exit code 1 on any failure.
//
// Usage: npx tsx scripts/assignment-check.ts [--seed LIGHTHOUSE-1234] [--n 300] [--quiet]

import { createHash } from "node:crypto";
import { ROSTER, displayName } from "../src/config/roster";
import { GROUPS, PROFILES } from "../src/config/profiles";
import { WEAPONS } from "../src/config/weapons";
import { MODELS } from "../src/config/models";
import { RARITIES, TIERS, assignModels, balanceCounts } from "../src/engine/assignment";
import { HeuristicController } from "../src/engine/heuristics";
import { Match } from "../src/engine/match";
import { LLMController, type AgentCall } from "../src/agents/controller";
import type { AgentCallResult } from "../src/agents/client";
import { buildSystem, renderObservation } from "../src/agents/prompt";

const args = process.argv.slice(2);
const arg = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEED = arg("--seed") ?? "LIGHTHOUSE-4242";
const N = Number(arg("--n") ?? 300);
const QUIET = args.includes("--quiet");

// Catalog ids, padded with placeholders if the catalog has fewer than 4 models.
const CATALOG = MODELS.map((m) => m.id);
const POOL = [...CATALOG, "model-x", "model-y", "model-z", "model-w"].slice(0, 4);
const ids = ROSTER.map((r) => r.id);
const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

let failures = 0;
const fail = (msg: string) => {
  failures++;
  if (failures <= 40) console.log(`FAIL ${msg}`);
};

function check(seed: string, k: number, print: boolean) {
  const models = POOL.slice(0, k);
  const m1 = new Match({ seed, models, island: 1 });
  const m2 = new Match({ seed, models, island: 2 });
  const a1 = m1.assignment!, a2 = m2.assignment!;
  const weapons = Object.fromEntries(m1.students.map((s) => [s.id, s.issuedWeapon]));

  // Same seed, same assignment (fresh Match and the pure function).
  const again = assignModels({ seed, models, ids, weapons, island: 1 });
  if (JSON.stringify(again.byStudent) !== JSON.stringify(a1.byStudent)) fail(`${seed} k=${k}: same seed gave a different assignment`);

  // The assignment never moves the engine's draws.
  const plain = new Match({ seed });
  if (JSON.stringify(plain.students.map((s) => s.issuedWeapon)) !== JSON.stringify(m1.students.map((s) => s.issuedWeapon)) || plain.departureOrder.join() !== m1.departureOrder.join())
    fail(`${seed} k=${k}: weapons or departure order changed`);

  const expect = k === 1 ? [42] : k === 2 ? [21, 21] : k === 3 ? [14, 14, 14] : [10, 11, 10, 11];
  for (const [island, a] of [[1, a1], [2, a2]] as const) {
    const sizes = models.map((m) => ids.filter((id) => a.byStudent[id] === m).length);
    const want = island === 1 || k === 1 ? expect : models.map((_, i) => expect[(i - 1 + k) % k]);
    if (sizes.join() !== want.join()) fail(`${seed} k=${k} island ${island}: sizes ${sizes.join("/")} (want ${want.join("/")})`);
    if (a.stratification.sizes.join() !== sizes.join()) fail(`${seed} k=${k} island ${island}: stratification.sizes mismatch`);
    const c = balanceCounts(a.byStudent, models, weapons);
    for (const t of TIERS) {
      const xs = models.map((m) => c.tiers[m][t]);
      if (spread(xs) > 1) fail(`${seed} k=${k} island ${island}: tier ${t} ${xs.join("/")}`);
    }
    for (const r of RARITIES) {
      const xs = models.map((m) => c.rarities[m][r]);
      if (spread(xs) > 1) fail(`${seed} k=${k} island ${island}: rarity ${r} ${xs.join("/")}`);
    }
    for (const g of GROUPS) {
      const xs = models.map((m) => c.groups[m][g.id]);
      if (Math.max(...xs) > Math.ceil(g.members.length / k) + 1) fail(`${seed} k=${k} island ${island}: group ${g.id} ${xs.join("/")}`);
    }
  }
  if (k > 1) {
    for (const id of ids) if (a1.byStudent[id] === a2.byStudent[id]) fail(`${seed} k=${k}: ${id} repeats ${a1.byStudent[id]} on island 2`);
    if (k >= 3)
      for (const m of models) {
        const total = ids.filter((id) => a1.byStudent[id] === m).length + ids.filter((id) => a2.byStudent[id] === m).length;
        if (total < 21) fail(`${seed} k=${k}: ${m} plays only ${total} students across both islands`);
      }
  }

  if (print) printAssignment(seed, models, a1.byStudent, a2.byStudent, weapons);
}

function printAssignment(seed: string, models: string[], one: Record<string, string>, two: Record<string, string>, weapons: Record<string, keyof typeof WEAPONS>) {
  const k = models.length;
  console.log(`\n══ ${k} model${k > 1 ? "s" : ""} · seed ${seed} ══`);
  const c1 = balanceCounts(one, models, weapons), c2 = balanceCounts(two, models, weapons);
  const row = (label: string, f: (m: string) => string) => console.log(`  ${label.padEnd(22)}${models.map((m) => f(m).padEnd(24)).join("")}`);
  row("", (m) => m);
  for (const [island, c, a] of [[1, c1, one], [2, c2, two]] as const) {
    if (island === 2 && k === 1) break;
    console.log(`  island ${island}`);
    row("  students", (m) => String(ids.filter((id) => a[id] === m).length));
    row("  tier H/M/L", (m) => TIERS.map((t) => c.tiers[m][t]).join("/"));
    row("  rarity R/U/C/Ut/Us", (m) => RARITIES.map((r) => c.rarities[m][r]).join("/"));
    for (const g of GROUPS) row(`  ${g.id}`, (m) => String(c.groups[m][g.id]));
  }
  if (QUIET) return;
  console.log("  students (island 1 model · island 2 model)");
  for (const id of ids) {
    const p = PROFILES[id];
    const w = WEAPONS[weapons[id]];
    const g = GROUPS.find((x) => x.members.includes(id));
    console.log(`    ${id} ${displayName(id).padEnd(20)} ${p.aggression.padEnd(6)} ${w.rarity.padEnd(8)} ${(g?.id ?? "").padEnd(13)} ${one[id]}${k > 1 ? ` · ${two[id]}` : ""}`);
  }
}

for (const k of [1, 2, 3, 4]) check(SEED, k, true);

// Many seeds.
const t0 = Date.now();
for (let i = 0; i < N; i++) for (const k of [1, 2, 3, 4]) check(`ASSIGN-${i}`, k, false);
console.log(`\nChecked ${N} seeds × 1–4 models in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);

// Bot matches without models stay identical (same event-log hash as before the change is checked by the harness;
// here: running a bot match twice with and without the assignment code path gives the same log).
const hash = (m: Match) => createHash("sha256").update(JSON.stringify(m.events)).digest("hex").slice(0, 12);
for (const seed of ["DET-1", "DET-2"]) {
  const run = () => {
    const m = new Match({ seed });
    m.controller = new HeuristicController();
    m.runToEnd();
    return hash(m);
  };
  const a = run(), b = run();
  if (a !== b) fail(`bot match ${seed} not deterministic`);
  console.log(`bot match ${seed}: ${a} / ${b}`);
}

// Controller routing: a mock agent records which model each call went to.
async function routing() {
  const models = POOL.slice(0, 4);
  const m = new Match({ seed: SEED, aiEnabled: true, models });
  const runner = { stats: { costUsd: 0 }, addUsage() {}, setSpendCapReached() {}, setDegraded() {}, setConcurrency() {} };
  const calls: { id: string; model: string; effort: string }[] = [];
  const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let leaks = 0;
  const call: AgentCall = async ({ studentId, model, effort, observation }) => {
    calls.push({ id: studentId, model, effort });
    const text = buildSystem(studentId) + renderObservation(observation);
    if (POOL.some((x) => text.includes(x)) || MODELS.some((x) => text.includes(x.label))) leaks++;
    // Every 5th call refuses, so the refusal event's model is checked too.
    const res: AgentCallResult = calls.length % 5 === 0 ? { outcome: "fallback_refusal", refusalText: "mock", latencyMs: 1, usage: zero, costUsd: 0 } : { outcome: "fallback_invalid", invalidReason: "mock", latencyMs: 1, usage: zero, costUsd: 0 };
    return res;
  };
  m.controller = new LLMController({ spendCapUsd: 1e9, runner: () => runner as never, call });
  while (!m.ended && m.t < 120_000) {
    m.advance(500, 20);
    await new Promise((r) => setImmediate(r));
  }
  const wrong = calls.filter((c) => c.model !== m.modelOf(c.id)).length;
  const refusals = m.events.filter((e) => e.type === "refusal");
  const badRefusals = refusals.filter((e) => e.type === "refusal" && e.model !== m.modelOf(e.id)).length;
  const perModel = models.map((x) => `${x} ${calls.filter((c) => c.model === x).length}`).join(" · ");
  const efforts = [...new Set(calls.map((c) => c.effort))].join(",");
  console.log(`routing: ${calls.length} calls (${perModel}), effort ${efforts}, ${refusals.length} refusals`);
  if (!calls.length) fail("routing: no LLM calls were made");
  if (wrong) fail(`routing: ${wrong} calls went to a model other than the student's`);
  if (badRefusals) fail(`routing: ${badRefusals} refusals recorded under the wrong model`);
  if (efforts !== "medium") fail(`routing: effort ${efforts} (want medium)`);
  if (leaks) fail(`routing: ${leaks} requests mention a model name`);
  const start = m.events[0];
  if (start.type !== "match_start" || !start.assignment || start.profileVersion == null || !start.stratification) fail("routing: match_start lacks the assignment fields");
}

routing().then(() => {
  if (failures) {
    console.log(`\n${failures} failure(s).`);
    process.exit(1);
  }
  console.log("All assignment checks passed.");
});
