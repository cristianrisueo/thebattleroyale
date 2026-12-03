// Headless balance runs: N seeds with heuristic bots, no rendering.
// Targets (spec §5.2): single winner in ≥90% of runs, median duration 5:30–7:00.
// Usage: npx tsx scripts/balance.ts [--n 60] [--prefix BAL]

import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";
import { ROSTER_BY_ID } from "../src/config/roster";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const N = Number(arg("n", "60"));
const prefix = arg("prefix", "BAL");

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const durations: number[] = [];
const decisions: number[] = [];
const reasons: Record<string, number> = {};
const causes: Record<string, number> = {};
const archWins: Record<string, number> = {};
const aliveAt: Record<string, number[]> = { "3:00": [], "5:00": [], "6:00": [] };
const t0 = Date.now();

for (let i = 0; i < N; i++) {
  const m = new Match({ seed: `${prefix}-${i}`, namesMode: "original" });
  m.controller = new HeuristicController();
  let dec = 0;
  m.onEvent((e) => {
    if (e.type === "decision") dec++;
    if (e.type === "death") causes[e.cause] = (causes[e.cause] ?? 0) + 1;
  });
  const marks = [[180_000, "3:00"], [300_000, "5:00"], [360_000, "6:00"]] as const;
  let mi = 0;
  while (!m.ended) {
    m.advance(50);
    while (mi < marks.length && m.t >= marks[mi][0]) {
      aliveAt[marks[mi][1]].push(m.aliveCount());
      mi++;
    }
  }
  durations.push(m.t);
  decisions.push(dec);
  reasons[m.endReason!] = (reasons[m.endReason!] ?? 0) + 1;
  if (m.winnerId) archWins[ROSTER_BY_ID[m.winnerId].archetype] = (archWins[ROSTER_BY_ID[m.winnerId].archetype] ?? 0) + 1;
}

const med = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const pct = (k: string) => (((reasons[k] ?? 0) / N) * 100).toFixed(0);
console.log(`runs ${N} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`single winner ${pct("winner")}%  collars ${pct("collars")}%  all dead ${pct("all_dead")}%`);
console.log(`duration median ${fmt(med(durations))}  min ${fmt(Math.min(...durations))}  max ${fmt(Math.max(...durations))}`);
console.log(`decisions/match median ${med(decisions)}  min ${Math.min(...decisions)}  max ${Math.max(...decisions)}`);
console.log(`alive median at 3:00 ${med(aliveAt["3:00"])}, 5:00 ${med(aliveAt["5:00"])}, 6:00 ${med(aliveAt["6:00"])}`);
console.log(`death causes`, causes);
console.log(`winner archetypes`, archWins);
