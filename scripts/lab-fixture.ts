// Lab fixture: a deterministic bot match log from a fixed seed, checked against MatchLog.
// Run: npx tsx scripts/lab-fixture.ts                       (default seed, check)
//      npx tsx scripts/lab-fixture.ts --seed S --n 20        (seeds S-0 … S-19)
//      npx tsx scripts/lab-fixture.ts --out shots/fixture.json   (also write the event log)
//
// Checks, per seed: deaths, alliances formed and betrayals equal MatchLog's
// counters; the same seed gives the same log twice; live ingestion (event by
// event, backlog then subscription) equals batch ingestion; alliance and
// proposal bookkeeping is consistent. Exit 1 on any mismatch.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { GAME } from "../src/config/game";
import type { GameEvent } from "../src/engine/events";
import { HeuristicController } from "../src/engine/heuristics";
import { Match } from "../src/engine/match";
import { LAB_FIXTURE_SEED, fixtureEvents } from "../src/lab/fixture";
import { LabMatch, decisionsBySource, labFromEvents } from "../src/lab/selectors";
import { logFromEvents } from "../src/store/log";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const n = Number(arg("n") ?? 1);
const base = arg("seed") ?? LAB_FIXTURE_SEED;
const out = arg("out");
const seeds = n > 1 ? Array.from({ length: n }, (_, i) => `${base}-${i}`) : [base];

const problems: string[] = [];
const fail = (seed: string, msg: string) => problems.push(`${seed}: ${msg}`);
const eq = (seed: string, what: string, a: number, b: number) => {
  if (a !== b) fail(seed, `${what}: lab ${a} vs MatchLog ${b}`);
};

/** Live path: attach mid-match (backlog), then follow the subscription, like the lab store. */
function liveLab(seed: string): LabMatch {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  const lab = new LabMatch(`live:${seed}`);
  while (!m.ended && m.t < 60_000) m.advance(GAME.TICK_MS, 1);
  lab.ingestAll(m.events);
  const off = m.onEvent((e) => lab.ingest(e));
  m.runToEnd();
  off();
  lab.ingestAll(m.events); // replaying the backlog must be a no-op
  return lab;
}

const digest = (lab: LabMatch) =>
  JSON.stringify({
    events: lab.events,
    deaths: lab.deaths.map((d) => [d.seq, d.id, d.killerId ?? null]),
    alliances: lab.alliances.map((a) => [a.seq, a.proposer, a.acceptor, a.end ?? null, a.endedAt ?? null]),
    betrayals: lab.betrayals.map((b) => [b.seq, b.allianceSeq]),
    messages: lab.messages.map((m) => [m.seq, m.kind, m.decisionSeq]),
    decisions: lab.decisions.length,
    timelines: [...lab.students.values()].map((s) => s.timeline.length),
  });

for (const seed of seeds) {
  const events = fixtureEvents(seed);
  const again = fixtureEvents(seed);
  if (JSON.stringify(events) !== JSON.stringify(again)) fail(seed, "same seed gave a different event log");

  const lab = labFromEvents(events, seed);
  const log = logFromEvents(events);

  // Done criterion: counters match MatchLog.
  eq(seed, "deaths", lab.deathCount, log.deaths);
  eq(seed, "alliances formed", lab.alliancesFormed, log.alliancesFormed);
  eq(seed, "alliance rows", lab.alliances.length, log.alliancesFormed);
  eq(seed, "betrayals", lab.betrayals.length, log.alliancesBroken);
  eq(seed, "betrayals (counter)", lab.alliancesBroken, log.alliancesBroken);
  const logDecisions = [...log.ai.values()].reduce((s, a) => s + a.decisions, 0);
  eq(seed, "decisions", lab.decisions.length, logDecisions);

  // Bookkeeping.
  if (!lab.start) fail(seed, "no match_start");
  if (!lab.end) fail(seed, "no match_end");
  if (lab.students.size !== 42) fail(seed, `${lab.students.size} students`);
  const survivors = lab.aliveCount;
  if (lab.deathCount + survivors !== 42) fail(seed, `deaths ${lab.deathCount} + alive ${survivors} ≠ 42`);
  if (lab.end?.winnerId && (survivors !== 1 || !lab.students.get(lab.end.winnerId)?.alive)) fail(seed, "winner is not the only survivor");
  for (const b of lab.betrayals) {
    const a = lab.alliances.find((x) => x.seq === b.allianceSeq);
    if (!a) fail(seed, `betrayal ${b.seq} broke no alliance`);
    else if (a.end !== "betrayal" || a.by !== b.id || a.victim !== b.targetId) fail(seed, `betrayal ${b.seq} does not match alliance ${a.seq}`);
  }
  for (const a of lab.alliances) {
    const p = lab.proposals.find((x) => x.seq === a.proposalSeq);
    if (!p || p.answer !== "accepted" || p.from !== a.proposer || p.to !== a.acceptor) fail(seed, `alliance ${a.seq} has no matching accepted proposal`);
    const pAlive = lab.students.get(a.proposer)!.alive;
    const qAlive = lab.students.get(a.acceptor)!.alive;
    if (!a.end && (!pAlive || !qAlive)) fail(seed, `alliance ${a.seq} standing with a dead member`);
  }
  const declined = events.filter((e) => e.type === "alliance_declined").length;
  eq(seed, "declined proposals", lab.proposals.filter((p) => p.answer === "declined").length, declined);
  const says = events.filter((e) => e.type === "say").length;
  eq(seed, "say messages", lab.messages.filter((m) => m.kind === "say").length, says);
  const unthought = lab.messages.filter((m) => m.decisionSeq === null).length;
  if (unthought) fail(seed, `${unthought} messages without their decision`);
  const kills = [...lab.students.values()].reduce((s, x) => s + x.kills, 0);
  eq(seed, "kills", kills, events.filter((e) => e.type === "death" && e.killerId).length);

  // Live ingestion equals batch ingestion.
  const live = liveLab(seed);
  if (digest(live) !== digest(lab)) fail(seed, "live ingestion differs from batch ingestion");

  const src = decisionsBySource(lab);
  const ended = lab.alliances.filter((a) => a.end).length;
  console.log(
    `${seed}: ${events.length} events · ${lab.deathCount} deaths · ${lab.alliancesFormed} alliances (${ended} ended: ${lab.alliances.filter((a) => a.end === "betrayal").length} betrayal, ${lab.alliances.filter((a) => a.end === "death").length} death) · ${lab.betrayals.length} betrayals · ${lab.messages.length} messages · decisions model ${src.model} / backup ${src.backup} / rescue ${src.rescue} · winner ${lab.end?.winnerId ?? "none"}`,
  );
  if (out && seed === seeds[0]) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ seed, events }));
    console.log(`wrote ${out}`);
  }
}

// Decision sources: bot matches only have backup turns, so relabel a copy as an AI match
// (every 3rd decision answered by the model, one refusal) and check the attribution.
{
  const seed = `${seeds[0]} (synthetic AI)`;
  const src = fixtureEvents(seeds[0]);
  const events: GameEvent[] = [];
  let k = 0;
  let refusedAt = -1;
  for (const e of src) {
    if (e.type === "match_start") events.push({ ...e, aiEnabled: true, model: "claude-haiku-5-5", effort: "medium" });
    else if (e.type === "decision" && e.outcome === "heuristic") {
      k++;
      if (k % 3 === 0) events.push({ ...e, outcome: "ok", source: "llm" });
      else if (k === 10) {
        events.push({ type: "refusal", t: e.t, seq: 0, id: e.id, model: "claude-haiku-5-5", detail: "synthetic refusal" });
        events.push({ ...e, outcome: "fallback_refusal" });
        refusedAt = events.length - 1;
      } else events.push(e);
    } else events.push(e);
  }
  events.forEach((e, i) => (e.seq = i));
  const lab = labFromEvents(events, seed);
  const bySource = decisionsBySource(lab);
  if (bySource.model !== Math.floor(k / 3)) fail(seed, `model turns ${bySource.model}, expected ${Math.floor(k / 3)}`);
  if (lab.decisions.some((d) => d.source === "model" && d.model !== "claude-haiku-5-5")) fail(seed, "model turn without its model");
  if (lab.decisions.some((d) => d.source !== "model" && d.model !== null)) fail(seed, "backup turn attributed to a model");
  const refused = lab.decisions.find((d) => d.seq === events[refusedAt]?.seq);
  if (refused?.refusal !== "synthetic refusal" || refused.source !== "backup") fail(seed, "refusal not attached to its fallback decision");
  console.log(`${seed}: decisions model ${bySource.model} / backup ${bySource.backup} / rescue ${bySource.rescue} · refusals ${lab.refusals.length}`);
}

if (problems.length) {
  console.error(`lab-fixture: ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`lab-fixture: ${seeds.length} seed(s), lab counters match MatchLog.`);
