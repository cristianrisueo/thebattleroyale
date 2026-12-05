// Two islands in parallel, headless self-check (BRLAB-7). Node has no Web
// Workers, so this exercises the same IslandHost the worker runs, the
// main-thread mirror and the Session (which falls back to in-thread hosts here).
//
//   1. A 4-model bot session runs both islands to the end with independent outcomes;
//      both share seed, weapons, exit order; island 2 is the rotated assignment.
//   2. Bot sessions are deterministic per seed (both islands, twice).
//   3. Island 1 of a session is the same match as a single battle with the same options.
//   4. The mirror rebuilt from frames matches the worker-side match (events and state).
//   5. A Session (store + runners + mirrors) seeks both islands to the end, ends once
//      both ended, counts unseen deaths on the hidden island, and its archive input
//      validates (src/archive).
//
// Usage: npx tsx scripts/session-check.ts [--seeds 4]

import { createHash } from "node:crypto";
import { MODELS } from "../src/config/models";
import { HeuristicController } from "../src/engine/heuristics";
import { Match } from "../src/engine/match";
import { IslandHost, type IslandFrame, type IslandInit } from "../src/engine/worker";
import { MatchMirror, startSession, useSession } from "../src/store/session";
import { runtime, useGame } from "../src/store/game";
import { buildSession } from "../src/archive/format";
import { validateSession } from "../src/archive/schema";

// Node has no animation frames; the runners' loops are not started here.
const g = globalThis as unknown as { cancelAnimationFrame?: (h: number) => void };
g.cancelAnimationFrame ??= () => {};

const args = process.argv.slice(2);
const SEEDS = Number(args[args.indexOf("--seeds") + 1] || 4);
const MODELS4 = MODELS.slice(0, 4).map((m) => m.id);

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`FAIL ${m}`);
};
const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 12);
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

const init = (seed: string, island: 1 | 2, models = MODELS4): IslandInit => ({ seed, island, aiEnabled: false, models, model: null, effort: null, spendCapUsd: 0 });

function runIsland(seed: string, island: 1 | 2) {
  const host = new IslandHost(init(seed, island), () => {});
  host.runToEnd();
  return host.match;
}

// 1–3
for (let i = 0; i < SEEDS; i++) {
  const seed = `SESSION-${i}`;
  const a = runIsland(seed, 1), b = runIsland(seed, 2);
  const a2 = runIsland(seed, 1), b2 = runIsland(seed, 2);
  const deathsA = a.events.filter((e) => e.type === "death").map((e) => (e.type === "death" ? e.id : "")).join();
  const deathsB = b.events.filter((e) => e.type === "death").map((e) => (e.type === "death" ? e.id : "")).join();
  console.log(`${seed}: island 1 ${a.endReason} ${a.winnerId ?? "-"} at ${fmt(a.t)} (${a.events.length} events) · island 2 ${b.endReason} ${b.winnerId ?? "-"} at ${fmt(b.t)} (${b.events.length} events)`);
  if (!a.ended || !b.ended) fail(`${seed}: an island did not end`);
  if (deathsA === deathsB) fail(`${seed}: both islands had the same deaths in the same order`);
  if (hash(a.events) !== hash(a2.events) || hash(b.events) !== hash(b2.events)) fail(`${seed}: not deterministic`);
  const sa = a.events[0], sb = b.events[0];
  if (sa.type !== "match_start" || sb.type !== "match_start") fail(`${seed}: no match_start`);
  else {
    if (hash(sa.weapons) !== hash(sb.weapons) || sa.departureOrder.join() !== sb.departureOrder.join() || sa.seed !== sb.seed) fail(`${seed}: islands do not share weapons, exit order or seed`);
    if (sa.stratification?.island !== 1 || sb.stratification?.island !== 2) fail(`${seed}: stratification islands wrong`);
    for (const id of Object.keys(sa.assignment ?? {})) {
      const k = MODELS4.indexOf(sa.assignment![id]);
      if (sb.assignment![id] !== MODELS4[(k + 1) % 4]) {
        fail(`${seed}: island 2 is not the rotation for ${id}`);
        break;
      }
    }
  }
  // Island 1 equals a single battle with the same options.
  const single = new Match({ seed, aiEnabled: false, models: MODELS4, island: 1 });
  single.controller = new HeuristicController();
  single.runToEnd();
  if (hash(single.events) !== hash(a.events)) fail(`${seed}: island 1 differs from a single battle with the same options`);
}

// 4. Mirror fidelity: frames in chunks of real time.
{
  const seed = "MIRROR-1";
  const frames: IslandFrame[] = [];
  const host = new IslandHost(init(seed, 2), (f) => frames.push(f));
  const mirror = new MatchMirror(new Match({ seed, aiEnabled: false, models: MODELS4, island: 2 }));
  let seen = 0;
  mirror.onEvent(() => seen++);
  host.flush();
  while (!host.match.ended) {
    host.match.advance(275, 400);
    host.flush();
  }
  for (const f of frames) mirror.apply(f);
  const m = host.match;
  if (hash(mirror.events) !== hash(m.events)) fail("mirror events differ from the worker-side match");
  if (seen !== m.events.length - 1) fail(`mirror delivered ${seen} events to listeners, expected ${m.events.length - 1}`);
  const pick = (s: { id: string; x: number; y: number; hp: number; alive: boolean; kills: number; deathMs?: number; weapon: string }) => [s.id, s.x, s.y, s.hp, s.alive, s.kills, s.deathMs, s.weapon];
  if (hash(mirror.students.map(pick)) !== hash(m.students.map(pick))) fail("mirror students differ from the worker-side match");
  if (mirror.winnerId !== m.winnerId || mirror.ended !== m.ended || mirror.aliveCount() !== m.aliveCount()) fail("mirror outcome differs");
  console.log(`mirror: ${frames.length} frames, ${mirror.events.length} events, state identical`);
}

// 5. Session (main-thread fallback in Node).
async function sessionCheck() {
  const settings = { seed: "SESSION-STORE", aiEnabled: false, model: null, effort: null, models: MODELS4, spendCapUsd: 0, estimate: null };
  const { runner, session } = startSession(settings);
  if (!session) fail("4 models did not start a two-island session");
  else {
    const st = useSession.getState().session!;
    if (!st || st.islands.length !== 2 || runtime.runner !== runner || st.islands.some((i) => i.mode !== "main")) fail("session state not published");
    console.log(`session ${st.id}: keys ${st.islands.map((i) => i.key).join(", ")}`);
    runner.seek(60 * 60_000); // seeks both islands to the end
    await new Promise((r) => setTimeout(r, 3000)); // end screen delay (2.6 s)
    const s2 = useSession.getState().session!;
    if (!s2.ended || !s2.islands.every((i) => i.ended)) fail("session did not end with both islands");
    if (useGame.getState().phase !== "ended") fail(`store phase ${useGame.getState().phase}, expected ended`);
    const hidden = s2.islands[1];
    const deaths2 = session.mirrors[1].events.filter((e) => e.type === "death").length;
    if (hidden.unseenDeaths !== deaths2) fail(`hidden island counted ${hidden.unseenDeaths} unseen deaths, expected ${deaths2}`);
    session.setView(2);
    if (runtime.runner !== session.runner(2) || useSession.getState().session!.islands[1].unseenDeaths !== 0) fail("switching to island 2 did not move the primary or reset its counter");
    const input = session.sessionInput();
    const v = validateSession(buildSession(input));
    if (!v.ok) fail(`archive validation: ${v.errors.slice(0, 3).join("; ")}`);
    else console.log(`archive: 2 islands, ${input.islands.map((i) => i.events.length).join(" + ")} events, valid`);
    runtime.runner?.stop();
    if (useSession.getState().session !== null) fail("stopping the runner did not stop the session");
  }
  // 2 models: a single battle, as today.
  const one = startSession({ ...settings, models: MODELS4.slice(0, 2) });
  if (one.session || runtime.runner !== one.runner || one.runner.island !== null) fail("2 models should be a single battle");
  one.runner.stop();
}

sessionCheck().then(() => {
if (failures) {
  console.log(`\n${failures} failure(s).`);
  process.exit(1);
}
console.log("All session checks passed.");
process.exit(0);
});
