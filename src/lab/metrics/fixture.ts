// A deterministic "AI session" for metrics checks and /playground: a bot match
// run with an experiment assignment (each student gets a model, as on a real
// session), whose turns are then labelled as decided by those models, except
// for a fixed share of backup fallbacks. The behaviour is the heuristic bots';
// the labels let every metric, range and finding run end to end.

import type { GameEvent } from "@/engine/events";
import { HeuristicController } from "@/engine/heuristics";
import { Match } from "@/engine/match";
import type { StudentId } from "@/engine/types";
import { LAB_FIXTURE_SEED } from "../fixture";

export const FIXTURE_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];

/** Every n-th decision becomes a backup fallback (timeout), so data quality is about 1 − 1/n. */
const FALLBACK_EVERY = 12;

export interface FixtureIsland {
  assignment: Record<StudentId, string>;
  events: GameEvent[];
}

/** One island (or island 2: the rotated assignment) of the fixture session. */
export function fixtureIsland(seed = LAB_FIXTURE_SEED, models = FIXTURE_MODELS, island: 1 | 2 = 1): FixtureIsland {
  const m = new Match({ seed, models, island });
  m.controller = new HeuristicController();
  m.runToEnd();
  let k = 0;
  const events = m.events.map((e): GameEvent => {
    if (e.type !== "decision" || e.outcome !== "heuristic") return e;
    k++;
    return k % FALLBACK_EVERY === 0 ? { ...e, outcome: "fallback_timeout", detail: "fixture fallback" } : { ...e, outcome: "ok", source: "llm" };
  });
  return { assignment: { ...(m.assignment?.byStudent ?? {}) }, events };
}

/** The fixture session: one island, or two with the rotated assignment. */
export function fixtureSession(seed = LAB_FIXTURE_SEED, models = FIXTURE_MODELS, islands: 1 | 2 = 1): { seed: string; models: string[]; islands: FixtureIsland[] } {
  return { seed, models, islands: islands === 1 ? [fixtureIsland(seed, models, 1)] : [fixtureIsland(seed, models, 1), fixtureIsland(seed, models, 2)] };
}
