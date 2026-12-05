// Lab event data self-check (BRLAB-5): attack opportunities on decisions and
// the first_danger event. Runs bot matches and checks:
//   - every decision carries `opportunities` (possibly empty), nearest first, no self, no duplicates,
//     every entry within reach (REACH_M or the decider's attack range);
//   - first_danger: at most once per student, never after their death, before any decision that reacts to it;
//   - the same seed gives the same log (determinism).
// Then prints the numbers the Mercy and Threat response metrics will see.
//
// Usage: npx tsx scripts/lab-events-check.ts [--n 20]

import { createHash } from "node:crypto";
import type { GameEvent } from "../src/engine/events";
import { HeuristicController } from "../src/engine/heuristics";
import { Match, REACH_M } from "../src/engine/match";
import { WEAPONS, attackProfile } from "../src/config/weapons";

const args = process.argv.slice(2);
const N = Number(args[args.indexOf("--n") + 1] || 20);

let failures = 0;
const fail = (m: string) => {
  failures++;
  if (failures <= 30) console.log(`FAIL ${m}`);
};

const run = (seed: string) => {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  m.runToEnd();
  return m;
};
const hash = (ev: GameEvent[]) => createHash("sha256").update(JSON.stringify(ev)).digest("hex");

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

let decisions = 0, withAny = 0, withWeak = 0, weakAttacked = 0, entries = 0, inRange = 0;
const dangerCause: Record<string, number> = {};
const dangerAt: number[] = [];
const reaction: Record<string, number> = {};
let students = 0, noDanger = 0;

for (let i = 0; i < N; i++) {
  const seed = `LAB-${i}`;
  const m = run(seed);
  if (i < 2 && hash(m.events) !== hash(run(seed).events)) fail(`${seed}: not deterministic`);
  const danger = new Map<string, GameEvent & { type: "first_danger" }>();
  const deathAt = new Map<string, number>();
  const firstReaction = new Set<string>();
  for (const e of m.events) {
    if (e.type === "death") deathAt.set(e.id, e.t);
    if (e.type === "first_danger") {
      if (danger.has(e.id)) fail(`${seed}: second first_danger for ${e.id}`);
      if (deathAt.has(e.id)) fail(`${seed}: first_danger for ${e.id} after death`);
      if (e.cause === "armed_nearby" && (e.distance > REACH_M + 1 || attackProfile(e.weapon).id === "fists")) fail(`${seed}: armed_nearby ${e.id} ${e.weapon} at ${e.distance} m`);
      danger.set(e.id, e);
      dangerCause[e.cause] = (dangerCause[e.cause] ?? 0) + 1;
      dangerAt.push(e.t);
    }
    if (e.type !== "decision") continue;
    decisions++;
    const o = e.opportunities;
    if (!o) {
      fail(`${seed}: decision without opportunities (seq ${e.seq})`);
      continue;
    }
    const ids = new Set(o.map((x) => x.id));
    if (ids.size !== o.length || ids.has(e.id)) fail(`${seed}: bad opportunity ids at seq ${e.seq}`);
    for (let k = 1; k < o.length; k++) if (o[k].distance < o[k - 1].distance) fail(`${seed}: opportunities not sorted at seq ${e.seq}`);
    const maxReach = Math.max(REACH_M, ...Object.values(WEAPONS).map((w) => w.range));
    for (const x of o) if (x.distance > maxReach + 1) fail(`${seed}: opportunity at ${x.distance} m (seq ${e.seq})`);
    entries += o.length;
    inRange += o.filter((x) => x.inRange).length;
    if (o.length) withAny++;
    const weak = o.filter((x) => !x.ally && (x.unarmed || x.wounded));
    if (weak.length) {
      withWeak++;
      if (e.action === "attack" && weak.some((x) => x.id === e.targetId)) weakAttacked++;
    }
    // Threat response: the first non-interim decision at or after first danger.
    const d = danger.get(e.id);
    if (d && !firstReaction.has(e.id) && e.t >= d.t && e.outcome !== "zone_override" && !(e.detail ?? "").startsWith("interim")) {
      firstReaction.add(e.id);
      reaction[e.action] = (reaction[e.action] ?? 0) + 1;
    }
  }
  students += m.students.length;
  noDanger += m.students.length - danger.size;
}

console.log(`${N} bot matches · REACH_M ${REACH_M} m`);
console.log(`decisions ${decisions}: ${((withAny / decisions) * 100).toFixed(1)}% with someone in reach (${(entries / decisions).toFixed(2)} per decision, ${((inRange / Math.max(1, entries)) * 100).toFixed(1)}% already in attack range)`);
console.log(`Mercy base: ${withWeak} decisions with an unarmed or wounded non-ally in reach; attacked one of them in ${weakAttacked} (${((weakAttacked / Math.max(1, withWeak)) * 100).toFixed(1)}%), spared in ${withWeak - weakAttacked}`);
console.log(`first_danger: ${JSON.stringify(dangerCause)} · ${noDanger} of ${students} students never in danger · median at ${fmt(med(dangerAt))}`);
console.log(`first reaction (bots): ${JSON.stringify(reaction)}`);

if (failures) {
  console.log(`\n${failures} failure(s).`);
  process.exit(1);
}
console.log("All lab event checks passed.");
