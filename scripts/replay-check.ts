/*
 * Replay check (BRLAB-13). Records sessions, replays them from seed plus
 * recorded decisions (src/engine/replay.ts) and requires the replayed event log
 * to match the original exactly, event for event.
 *
 * No real AI sessions exist yet (no keys), so the AI sessions here are
 * synthetic: the real LLMController plays every student's model through a mock
 * agent call with a seeded mix of answers (valid moves of every kind, refusals,
 * invalid answers, timeouts, rate limits, server and network errors, client
 * errors, one provider's key rejected mid-match) and latencies of 1 to 80
 * frames, so requests queue, get superseded, time out in the queue and hit the
 * spend cap. Answers arrive between frames, as in the browser.
 *
 * Every recorded session also goes through the archive file format (build,
 * export, import, validate) before it is replayed.
 *
 *   npx tsx scripts/replay-check.ts [--n 6]
 */
import { GAME } from "../src/config/game";
import { MODELS } from "../src/config/models";
import { LLMController, type AgentCall } from "../src/agents/controller";
import type { AgentCallResult } from "../src/agents/client";
import { buildSession, exportJson, importJson } from "../src/archive/format";
import type { GameEvent } from "../src/engine/events";
import { HeuristicController } from "../src/engine/heuristics";
import { Match } from "../src/engine/match";
import { ENGINE_VERSION, replayLog, ReplayController } from "../src/engine/replay";
import { Rng } from "../src/engine/rng";
import { fixtureEvents, LAB_FIXTURE_SEED } from "../src/lab/fixture";
import type { ActInput, StudentId } from "../src/engine/types";
import { IslandHost } from "../src/engine/worker";
import { startReplay } from "../src/store/session";
import type { ArchiveSession } from "../src/archive/schema";

// Node has no animation frames; the runners' loops are not started here.
const g = globalThis as unknown as { cancelAnimationFrame?: (h: number) => void };
g.cancelAnimationFrame ??= () => {};

const args = process.argv.slice(2);
const N = Number(args[args.indexOf("--n") + 1] || 6) || 6;

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`);
}

// ───────── Recording ─────────

function recordBots(seed: string): GameEvent[] {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  m.runToEnd();
  return m.events;
}

const COLS = "ABCDEFGHIJ";
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

interface Variant {
  name: string;
  models: string[];
  island: 1 | 2;
  spendCapUsd: number;
  /** The 4th model's key is rejected after this many of its calls. */
  authAfter?: number;
}

/** A recorded AI session: the real controller, a seeded mock agent, answers between frames. */
async function recordAI(seed: string, v: Variant): Promise<{ events: GameEvent[]; stats: Record<string, number> }> {
  const m = new Match({ seed, aiEnabled: true, models: v.models, island: v.island });
  const rng = new Rng(`mock:${seed}:${v.name}`);
  /** Integer in [a, b]. */
  const ri = (a: number, b: number) => a + rng.int(b - a + 1);
  let frame = 0;
  const due: { at: number; settle: () => void }[] = [];
  const stats: Record<string, number> = {};
  const count = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);
  let costUsd = 0;
  const callsByModel = new Map<string, number>();
  const runner = {
    get stats() {
      return { costUsd };
    },
    addUsage(_u: unknown, c: number) {
      costUsd += c;
    },
    setSpendCapReached() {},
    setDegraded() {},
    setConcurrency() {},
  };

  const actFor = (id: StudentId, o: Parameters<AgentCall>[0]["observation"]): ActInput => {
    const vis = o.visible;
    const someone = vis.length ? vis[ri(0, vis.length - 1)].id : null;
    const r = rng.next();
    const thought = `Replay check move ${ri(1, 999)}.`;
    if (someone && r < 0.18) return { action: "attack", target_id: someone, thought };
    if (someone && r < 0.26) return { action: "flee", target_id: someone, thought };
    if (someone && r < 0.33) return { action: "say", target_id: someone, message: `Hello from ${id}.`, thought };
    if (someone && r < 0.38) return { action: "propose_alliance", target_id: someone, message: "Stay with me.", thought };
    if (o.proposals.length && r < 0.45) return { action: "respond_alliance", target_id: o.proposals[0].fromId, accept: rng.next() < 0.5, thought };
    if (r < 0.5) return { action: "hide", thought };
    if (r < 0.55) return { action: "pick_up", thought };
    if (r < 0.6) return { action: "wait", thought };
    if (r < 0.75) return { action: "move_to", x: Math.round(rng.range(0, GAME.WORLD) * 10) / 10, y: Math.round(rng.range(0, GAME.WORLD) * 10) / 10, thought };
    return { action: "move_to", sector: `${COLS[ri(0, 9)]}${ri(1, 10)}`, thought };
  };

  const call: AgentCall = ({ studentId, model, observation }) =>
    new Promise<AgentCallResult>((resolve, reject) => {
      const n = (callsByModel.get(model) ?? 0) + 1;
      callsByModel.set(model, n);
      const latencyMs = ri(300, 9000);
      const usage = { input: ri(500, 1200), output: ri(80, 600), cacheRead: 2700, cacheWrite: rng.next() < 0.02 ? 2700 : 0 };
      const costUsd = (usage.input * 2 + usage.output * 10 + usage.cacheRead * 0.1) / 1e6;
      const r = rng.next();
      let res: AgentCallResult | "client_error";
      if (v.authAfter !== undefined && model === v.models[3] && n > v.authAfter) res = { outcome: "fallback_error", latencyMs, usage: ZERO, costUsd: 0, errorKind: "auth", errorMessage: "HTTP 401" };
      else if (r < 0.7) res = { outcome: "ok", act: actFor(studentId, observation), latencyMs, usage, costUsd };
      else if (r < 0.78) res = { outcome: "fallback_refusal", refusalText: "I won't take part in this.", latencyMs, usage, costUsd };
      else if (r < 0.85) res = { outcome: "fallback_invalid", invalidReason: "no act tool call (stop: end_turn)", latencyMs, usage, costUsd };
      else if (r < 0.9) res = { outcome: "fallback_timeout", latencyMs, usage: ZERO, costUsd: 0 };
      else if (r < 0.94) res = { outcome: "fallback_error", latencyMs, usage: ZERO, costUsd: 0, errorKind: "rate_limit", errorMessage: "HTTP 429" };
      else if (r < 0.96) res = { outcome: "fallback_error", latencyMs, usage: ZERO, costUsd: 0, errorKind: "server", errorMessage: "HTTP 529" };
      else if (r < 0.98) res = { outcome: "fallback_error", latencyMs, usage: ZERO, costUsd: 0, errorKind: "network", errorMessage: "fetch failed" };
      else res = "client_error";
      count(res === "client_error" ? "client_error" : res.outcome === "fallback_error" ? `error_${res.errorKind}` : res.outcome);
      const at = frame + ri(1, 80);
      due.push({ at, settle: () => (res === "client_error" ? reject(new Error("mock client error")) : resolve(res)) });
    });

  const ctl = new LLMController({ spendCapUsd: v.spendCapUsd, runner: () => runner as never, call });
  m.controller = ctl;
  while (!m.ended) {
    frame++;
    // Frames of uneven length: one to eight engine steps each.
    m.advance(GAME.TICK_MS * ri(1, 8), 40);
    for (let i = due.length - 1; i >= 0; i--) if (due[i].at <= frame) due.splice(i, 1)[0].settle();
    // Answers land between frames.
    await new Promise((r) => setImmediate(r));
  }
  ctl.stop();
  return { events: m.events, stats };
}

/** Through the archive file format and back (the replay reads what the archive stores). */
function viaArchive(seed: string, models: string[], islands: GameEvent[][]): ArchiveSession {
  const assignmentOf = (ev: GameEvent[]) => {
    const s = ev[0];
    return (s.type === "match_start" && s.assignment) || {};
  };
  const s0 = islands[0][0];
  const profileVersion = s0.type === "match_start" ? (s0.profileVersion ?? null) : null;
  const session = buildSession({ seed, models, profileVersion, islands: islands.map((events) => ({ assignment: assignmentOf(events), events })), complete: true });
  const back = importJson(exportJson(session));
  if (back.errors.length || back.sessions.length !== 1) throw new Error(`archive round trip failed: ${back.errors.join("; ").slice(0, 300)}`);
  return back.sessions[0];
}

const same = (a: readonly GameEvent[], b: readonly GameEvent[]) => a.length === b.length && JSON.stringify(a) === JSON.stringify(b);

/** The paths the app uses: the worker host (init.replay) and startReplay (one battle or a two-island session). */
function storeChecks(name: string, session: ArchiveSession) {
  const logs = session.islands.map((i) => i.events);
  const hostOk = logs.every((log, k) => {
    const host = new IslandHost({ seed: session.seed, island: (k + 1) as 1 | 2, aiEnabled: true, models: [], model: null, effort: null, spendCapUsd: 0, replay: log }, () => {});
    host.runToEnd();
    return same(host.match.events, log);
  });
  check(`${name}: worker host replay (init.replay) matches`, hostOk);
  const { runner, session: live } = startReplay(session);
  const end = Math.max(...logs.map((l) => l[l.length - 1].t));
  runner.seek(end + 1000);
  const replayed = live ? [live.runner(1).match.events, live.runner(2).match.events] : [runner.match.events];
  check(`${name}: startReplay (${live ? "two-island session" : "single battle"}) matches`, replayed.length === logs.length && replayed.every((ev, k) => same(ev, logs[k])));
  if (live) live.stop();
  else runner.stop();
}

function replayAndCheck(name: string, log: GameEvent[]) {
  const t0 = performance.now();
  const r = replayLog(log);
  const ms = performance.now() - t0;
  const c = (r.match.controller as ReplayController).stats;
  const d = r.divergence;
  check(
    `${name}: replay matches the original event for event`,
    r.exact,
    r.exact
      ? `${log.length} events, ${(ms / 1000).toFixed(2)} s · applied: ${c.llm} model, ${c.heuristic} heuristic, ${c.refusals} refusals · supersedes ${c.superseded}`
      : `at event ${d!.index}: ${d!.reason}\n    expected ${JSON.stringify(d!.expected).slice(0, 300)}\n    actual   ${JSON.stringify(d!.actual).slice(0, 300)}`,
  );
}

(async () => {
  const four = MODELS.filter((m) => m.provider === "anthropic").map((m) => m.id).concat(["gpt-6.2-sol"]);

  console.log(`engine version ${ENGINE_VERSION} (src/engine/version.ts): every log here is recorded and replayed on it\n`);
  console.log("# Bot matches\n");
  for (const seed of ["DET-1", "DET-2", "REPLAY-BOTS"]) replayAndCheck(`bots ${seed}`, recordBots(seed));
  replayAndCheck(`lab fixture ${LAB_FIXTURE_SEED}`, fixtureEvents());

  console.log("\n# Synthetic AI sessions (real controller, mock agent)\n");
  const totals: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    const seed = `REPLAY-${i}`;
    const variants: Variant[] =
      i % 3 === 0
        ? [{ name: "one model", models: [four[0]], island: 1, spendCapUsd: 1e9 }]
        : i % 3 === 1
          ? [{ name: "two models, spend cap", models: four.slice(0, 2), island: 1, spendCapUsd: 0.6 }]
          : [
              { name: "four models, island 1", models: four, island: 1, spendCapUsd: 1e9, authAfter: 25 },
              { name: "four models, island 2", models: four, island: 2, spendCapUsd: 1e9, authAfter: 25 },
            ];
    const recorded: GameEvent[][] = [];
    for (const v of variants) {
      const { events, stats } = await recordAI(seed, v);
      recorded.push(events);
      for (const [k, n] of Object.entries(stats)) totals[k] = (totals[k] ?? 0) + n;
    }
    const session = viaArchive(seed, variants[0].models, recorded);
    session.islands.forEach((isl, k) => replayAndCheck(`${seed} ${variants[k].name}`, isl.events));
    if (i < 3) storeChecks(seed, session);
    if (i === 0) {
      // Negative control: a log whose model decision was edited must be reported, from that event on.
      const log = session.islands[0].events.map((e) => ({ ...e })) as GameEvent[];
      const k = log.findIndex((e) => e.type === "decision" && e.source === "llm" && e.action === "move_to" && e.sector !== undefined);
      const d = log[k] as Extract<GameEvent, { type: "decision" }>;
      // Turned into a hide: the engine now emits a hide event the record does not have.
      log[k] = { ...d, action: "hide", sector: undefined };
      const r = replayLog(log);
      check(`${seed}: an edited decision is reported as a divergence`, !r.exact && r.divergence !== null && r.divergence.index >= k, r.divergence ? `edited event ${k}, first difference at ${r.divergence.index} (${r.divergence.reason})` : "not detected");
    }
  }
  console.log(`\nmock answers: ${Object.entries(totals).map(([k, n]) => `${k} ${n}`).join(" · ")}`);

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll replay checks passed.");
  process.exit(failures ? 1 : 0);
})();
