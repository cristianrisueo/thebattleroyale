// Deterministic bot match logs for /playground and checks (scripts/lab-fixture.ts).
// Same seed, same events: `new Match({ seed })` + HeuristicController, run headless.

import { GAME } from "@/config/game";
import type { GameEvent } from "@/engine/events";
import { HeuristicController } from "@/engine/heuristics";
import { Match } from "@/engine/match";

export const LAB_FIXTURE_SEED = "LAB-FIXTURE-1";

/** The event log of a bot match, to the end or up to `untilMs` of match time. */
export function fixtureEvents(seed: string = LAB_FIXTURE_SEED, untilMs?: number): GameEvent[] {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  if (untilMs === undefined) m.runToEnd();
  else while (!m.ended && m.t < untilMs) m.advance(GAME.TICK_MS, 1);
  return [...m.events];
}
