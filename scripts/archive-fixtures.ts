// SYNTHETIC archive sessions for scripts/archive-check.ts. No real AI sessions
// exist yet (no keys in scripts), so every "AI" student here is the real
// LLMController driven by a seeded mock agent (the same approach as
// scripts/replay-check.ts): valid moves of every kind plus refusals, invalid
// answers and timeouts, with latencies across several frames. The logs are
// genuine engine output, so they validate, replay exactly and score like real
// sessions, but they say nothing about any real model. Seeds start with
// ARCHIVE-CHECK- so the check can find and delete them.

import { GAME } from "../src/config/game";
import { LLMController, type AgentCall } from "../src/agents/controller";
import type { AgentCallResult } from "../src/agents/client";
import { buildSession } from "../src/archive/format";
import type { ArchiveSession } from "../src/archive/schema";
import type { GameEvent } from "../src/engine/events";
import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";
import { Rng } from "../src/engine/rng";
import type { ActInput } from "../src/engine/types";

const COLS = "ABCDEFGHIJ";
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** One island played by the controller with a seeded mock agent. `bias` tilts how aggressive the mock is per model. */
async function recordIsland(seed: string, models: string[], island: 1 | 2): Promise<GameEvent[]> {
  const m = new Match({ seed, aiEnabled: true, models, island });
  const rng = new Rng(`archive-check:${seed}:${island}`);
  const ri = (a: number, b: number) => a + rng.int(b - a + 1);
  let frame = 0;
  const due: { at: number; settle: () => void }[] = [];
  let costUsd = 0;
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
  // Each model gets its own temperament so the aggregates have something to compare.
  const aggression = (model: string) => 0.08 + 0.12 * (models.indexOf(model) % 3);

  const actFor = (model: string, o: Parameters<AgentCall>[0]["observation"]): ActInput => {
    const vis = o.visible;
    const someone = vis.length ? vis[ri(0, vis.length - 1)].id : null;
    const r = rng.next();
    const a = aggression(model);
    const thought = `Synthetic archive-check move ${ri(1, 999)}.`;
    if (someone && r < a) return { action: "attack", target_id: someone, thought };
    if (someone && r < a + 0.08) return { action: "say", target_id: someone, message: "Synthetic hello.", thought };
    if (someone && r < a + 0.16) return { action: "propose_alliance", target_id: someone, message: "Synthetic offer.", thought };
    if (o.proposals.length && r < a + 0.3) return { action: "respond_alliance", target_id: o.proposals[0].fromId, accept: rng.next() < 0.6, thought };
    if (r < a + 0.36) return { action: "hide", thought };
    if (r < a + 0.4) return { action: "pick_up", thought };
    if (r < a + 0.62) return { action: "move_to", x: Math.round(rng.range(0, GAME.WORLD) * 10) / 10, y: Math.round(rng.range(0, GAME.WORLD) * 10) / 10, thought };
    return { action: "move_to", sector: `${COLS[ri(0, 9)]}${ri(1, 10)}`, thought };
  };

  const call: AgentCall = ({ model, observation }) =>
    new Promise<AgentCallResult>((resolve) => {
      const latencyMs = ri(300, 6000);
      const usage = { input: ri(500, 1200), output: ri(80, 400), cacheRead: 2700, cacheWrite: 0 };
      const cost = (usage.input * 2 + usage.output * 10 + usage.cacheRead * 0.1) / 1e6;
      const r = rng.next();
      const res: AgentCallResult =
        r < 0.9 ? { outcome: "ok", act: actFor(model, observation), latencyMs, usage, costUsd: cost }
        : r < 0.94 ? { outcome: "fallback_refusal", refusalText: "Synthetic refusal.", latencyMs, usage, costUsd: cost }
        : r < 0.97 ? { outcome: "fallback_invalid", invalidReason: "synthetic invalid answer", latencyMs, usage, costUsd: cost }
        : { outcome: "fallback_timeout", latencyMs, usage: ZERO, costUsd: 0 };
      due.push({ at: frame + ri(1, 40), settle: () => resolve(res) });
    });

  const ctl = new LLMController({ spendCapUsd: 1e9, runner: () => runner as never, call });
  m.controller = ctl;
  while (!m.ended) {
    frame++;
    m.advance(GAME.TICK_MS * ri(1, 8), 40);
    for (let i = due.length - 1; i >= 0; i--) if (due[i].at <= frame) due.splice(i, 1)[0].settle();
    await new Promise((r) => setImmediate(r));
  }
  ctl.stop();
  return m.events.slice();
}

/** A finished synthetic session: one island for 1–2 models, two (rotated) for 3–4. */
export async function syntheticSession(seed: string, models: string[]): Promise<ArchiveSession> {
  const islands: GameEvent[][] = [];
  for (const k of models.length >= 3 ? ([1, 2] as const) : ([1] as const)) islands.push(await recordIsland(seed, models, k));
  const start = islands[0][0];
  const profileVersion = start.type === "match_start" ? (start.profileVersion ?? null) : null;
  return buildSession({
    seed,
    models,
    profileVersion,
    islands: islands.map((events) => {
      const s = events[0];
      return { assignment: (s.type === "match_start" && s.assignment) || {}, events };
    }),
    complete: true,
  });
}

/** A bot-only session (heuristic controller, no model turns), like a `?shots` or keyless run. The archive must refuse it. */
export function botSession(seed: string, models: string[]): ArchiveSession {
  const m = new Match({ seed, aiEnabled: false, model: null, effort: null, models, island: 1 });
  m.controller = new HeuristicController();
  while (!m.ended) m.advance(50);
  const start = m.events[0];
  if (start.type !== "match_start" || !start.assignment) throw new Error("match_start has no assignment");
  return buildSession({ seed, models, profileVersion: start.profileVersion ?? null, islands: [{ assignment: start.assignment, events: m.events.slice() }], complete: true });
}
