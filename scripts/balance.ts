// Headless balance runs, no rendering.
//
// Heuristic mode (default): N seeds with the heuristic bots. Targets:
//   ≥ 90% single winner · median duration 12:30–15:00 · zone deaths < 15% of
//   deaths · 0 deaths of students with no reachable exit · longest mid-game
//   lull (no death, alliance or zone event) ≤ 90 s.
//
// Slow-LLM mode (--slow): the real LLMController with a mock agent call that
// answers in 6–10 s with 30% timeouts, in simulated match time. Targets: 0 zone
// deaths in the school, 0 zone deaths with no reachable exit. Reports the
// fallback and zone_override rates.
//
// Usage: npx tsx scripts/balance.ts [--n 60] [--prefix BAL] [--from 0] [--slow] [--verbose]

import { Match } from "../src/engine/match";
import { HeuristicController, heuristicDecide } from "../src/engine/heuristics";
import { LLMController, type AgentCall } from "../src/agents/controller";
import { ROSTER_BY_ID } from "../src/config/roster";
import { GAME } from "../src/config/game";
import { SCHOOL, sectorAt } from "../src/engine/map";
import type { AgentCallResult } from "../src/agents/client";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const SLOW = args.includes("--slow");
const VERBOSE = args.includes("--verbose");
const N = Number(arg("n", SLOW ? "30" : "60"));
const prefix = arg("prefix", SLOW ? "SLOW" : "BAL");
const FROM = Number(arg("from", "0"));

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const med = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

const durations: number[] = [];
const decisions: number[] = [];
const lulls: number[] = [];
const reasons: Record<string, number> = {};
const causes: Record<string, number> = {};
const outcomes: Record<string, number> = {};
const archWins: Record<string, number> = {};
const aliveAt: Record<string, number[]> = {};
const marks = [0.2, 0.4, 0.6, 0.8].map((f) => [Math.round(f * GAME.MATCH_MS), fmt(Math.round(f * GAME.MATCH_MS))] as const);
for (const [, k] of marks) aliveAt[k] = [];
let schoolZoneDeaths = 0;
let trappedDeaths = 0;
let trappedAtAnnounce = 0;
let maxPerAnnounce = 0;
let minWarning = Infinity;
let maxSimultaneousActivation = 0;
const t0 = Date.now();

/** Mock agent: 6–10 s latency, 30% timeouts; answers like a bot that decided on the (stale) observation, or idles. */
function mockAgent(m: Match, pending: { due: number; done: () => void }[]): AgentCall {
  return ({ studentId, observation, timeoutMs }) =>
    new Promise<AgentCallResult>((resolve) => {
      const r = m.rng; // reuse the engine stream for reproducibility of the mock itself
      const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      const timeout = r.chance(0.3);
      const latency = 6000 + r.range(0, 4000);
      if (timeout || latency >= timeoutMs) {
        pending.push({ due: m.t + Math.min(timeoutMs, latency), done: () => resolve({ outcome: "fallback_timeout", latencyMs: timeoutMs, usage: zero, costUsd: 0 }) });
        return;
      }
      // 25% of answers just wait (an agent that dithers); the rest act on what they saw when asked.
      const act = r.chance(0.25) ? { action: "wait" as const, thought: "Not yet." } : heuristicDecide(m, studentId, observation);
      pending.push({ due: m.t + latency, done: () => resolve({ outcome: "ok", act, latencyMs: latency, usage: { input: 3000, output: 150, cacheRead: 2700, cacheWrite: 0 }, costUsd: 0.002 }) });
    });
}

async function runOne(i: number) {
  const m = new Match({ seed: `${prefix}-${i}`, aiEnabled: SLOW, model: SLOW ? "claude-haiku-5-5" : null, effort: SLOW ? "high" : null });
  const pending: { due: number; done: () => void }[] = [];
  const runner = { stats: { costUsd: 0 }, addUsage() {}, setSpendCapReached() {}, setDegraded() {}, setConcurrency() {} };
  m.controller = SLOW
    ? new LLMController({ model: "claude-haiku-5-5", effort: "high", spendCapUsd: 1e9, runner: () => runner as never, call: mockAgent(m, pending) })
    : new HeuristicController();
  let dec = 0;
  const trapped = new Set<string>();
  let lastEventT = GAME.LAST_DEPARTURE_MS;
  let lull = 0;
  const activationsAt = new Map<number, number>();
  m.onEvent((e) => {
    if (e.type === "decision") {
      dec++;
      outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
    }
    if (e.type === "death") {
      causes[e.cause] = (causes[e.cause] ?? 0) + 1;
      if (e.cause === "zone" && e.sector === SCHOOL.name) schoolZoneDeaths++;
      if (e.cause === "zone" && trapped.has(e.id)) trappedDeaths++;
      if (VERBOSE && e.cause === "zone") {
        const st = m.byId.get(e.id)!;
        const recent = m.events.filter((x) => x.type === "decision" && x.id === e.id && x.outcome !== "zone_override").slice(-8).map((x) => x.type === "decision" ? `${fmt(x.t)} ${x.trigger}/${x.outcome} ${x.action} ${x.sector ?? x.targetId ?? ""} ${x.detail ?? ""}` : "");
        const zones = [...m.zones.values()].filter((z) => z.sector === e.sector).map((z) => `${z.sector} ${z.state} @${fmt(z.activatesAt)}`);
        console.log(`[zone death] ${prefix}-${i} ${fmt(e.t)} ${e.id} in ${e.sector} hp ${Math.round(st.hp)} intent ${st.intent.kind} "${st.intent.label}" · ${zones.join(",")}\n   ${recent.join("\n   ")}`);
      }
    }
    if (e.type === "zone_announced") {
      if (e.reason !== "school") maxPerAnnounce = Math.max(maxPerAnnounce, e.sectors.length);
      minWarning = Math.min(minWarning, e.activatesAt - e.t);
      // Anyone inside who cannot reach safe land within the warning is trapped.
      for (const s of m.students) {
        if (!s.alive || !s.departed || !e.sectors.includes(sectorAt(s.x, s.y).name)) continue;
        const esc = m.escapeFor(s);
        if (!esc || esc.etaMs > e.activatesAt - e.t + GAME.ZONE_GRACE_MS) {
          trapped.add(s.id);
          trappedAtAnnounce++;
        }
      }
    }
    if (e.type === "zone_active") {
      activationsAt.set(e.t, (activationsAt.get(e.t) ?? 0) + e.sectors.length);
      maxSimultaneousActivation = Math.max(maxSimultaneousActivation, activationsAt.get(e.t)!);
    }
    // Lull guard: mid-game stretches with no death, alliance or zone event.
    const lively = e.type === "death" || e.type === "zone_announced" || e.type === "zone_active" || e.type === "alliance_proposed" || e.type === "alliance_formed" || e.type === "alliance_declined" || e.type === "betrayal";
    if (lively && e.t > GAME.LAST_DEPARTURE_MS && m.aliveCount() > 3) {
      lull = Math.max(lull, e.t - lastEventT);
      lastEventT = e.t;
    }
  });
  let mi = 0;
  const inZone = new Map<string, boolean>();
  while (!m.ended) {
    m.advance(50);
    if (VERBOSE) {
      for (const st of m.students) {
        if (!st.alive || !st.departed) continue;
        const z = m.zones.get(sectorAt(st.x, st.y).name);
        const now = !!z && z.state === "active";
        if (now && !inZone.get(st.id)) console.log(`   [enter] ${fmt(m.t)} ${st.id} into active ${z!.sector} · intent ${st.intent.kind} "${st.intent.label}" chosen=${!!st.intent.chosen}`);
        inZone.set(st.id, now);
      }
    }
    if (pending.length) {
      let fired = false;
      for (let k = pending.length - 1; k >= 0; k--) {
        if (pending[k].due <= m.t) {
          pending.splice(k, 1)[0].done();
          fired = true;
        }
      }
      if (fired) await new Promise((r) => setImmediate(r)); // let the controller's .then run
    }
    while (mi < marks.length && m.t >= marks[mi][0]) {
      aliveAt[marks[mi][1]].push(m.aliveCount());
      mi++;
    }
  }
  durations.push(m.t);
  decisions.push(dec);
  lulls.push(lull);
  reasons[m.endReason!] = (reasons[m.endReason!] ?? 0) + 1;
  if (m.winnerId) archWins[ROSTER_BY_ID[m.winnerId].archetype] = (archWins[ROSTER_BY_ID[m.winnerId].archetype] ?? 0) + 1;
}

(async () => {
  for (let i = FROM; i < FROM + N; i++) await runOne(i);
  const pct = (k: string) => (((reasons[k] ?? 0) / N) * 100).toFixed(0);
  const deaths = Object.values(causes).reduce((a, b) => a + b, 0);
  const totalDec = Object.values(outcomes).reduce((a, b) => a + b, 0);
  const share = (k: string) => `${(((outcomes[k] ?? 0) / Math.max(1, totalDec)) * 100).toFixed(1)}%`;
  console.log(`${SLOW ? "SLOW-LLM (mock 6–10 s, 30% timeouts)" : "HEURISTIC"} · runs ${N} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`single winner ${pct("winner")}%  collars ${pct("collars")}%  all dead ${pct("all_dead")}%`);
  console.log(`duration median ${fmt(med(durations))}  min ${fmt(Math.min(...durations))}  max ${fmt(Math.max(...durations))}`);
  console.log(`decisions/match median ${med(decisions)}  min ${Math.min(...decisions)}  max ${Math.max(...decisions)}`);
  console.log(`alive median at ${marks.map(([, k]) => `${k} ${med(aliveAt[k])}`).join(", ")}`);
  console.log(`death causes`, causes, `· zone deaths ${(((causes.zone ?? 0) / Math.max(1, deaths)) * 100).toFixed(1)}% of ${deaths}`);
  console.log(`zone deaths in the school ${schoolZoneDeaths} · zone deaths with no reachable exit ${trappedDeaths} (students trapped at announcement: ${trappedAtAnnounce})`);
  console.log(`max sectors per announcement ${maxPerAnnounce} · min warning ${(minWarning / 1000).toFixed(0)} s · max sectors activating at once ${maxSimultaneousActivation}`);
  console.log(`longest mid-game lull median ${(med(lulls) / 1000).toFixed(0)} s, max ${(Math.max(...lulls) / 1000).toFixed(0)} s`);
  console.log(`zone_override ${outcomes.zone_override ?? 0} (${(((outcomes.zone_override ?? 0) / N)).toFixed(1)} per match)`);
  if (SLOW) console.log(`outcomes: ok ${share("ok")} · fallback_timeout ${share("fallback_timeout")} · heuristic (interim) ${share("heuristic")} · zone_override ${share("zone_override")}`);
  console.log(`winner archetypes`, archWins);
})();
