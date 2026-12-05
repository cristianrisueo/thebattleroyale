// Running a checked replay in the game (BRLAB-18). Kept apart from replay.ts so
// the archive pages can build replay links without pulling in the game store.

import { GAME } from "@/config/game";
import { runtime, useGame } from "@/store/game";
import { currentSession, startReplay } from "@/store/session";
import { useReplay, type ReplaySource } from "./replay";

/**
 * Start the replay of a checked session. By default it opens on the full record
 * (the simulation jumps to the end, the lab has the whole match, the end screen
 * stays folded); `fromStart` plays it from the first departure instead.
 */
export function runReplay(source: ReplaySource, fromStart = false): void {
  useReplay.setState({ source });
  startReplay(source.session);
  // No opening memo for a replay: straight to the board.
  useGame.setState({ phase: "playing", reviewing: !fromStart });
  runtime.runner?.start();
  if (fromStart) return;
  const end = Math.max(...source.session.islands.map((i) => i.events.at(-1)?.t ?? 0));
  const session = currentSession();
  if (session) session.seenUntil = end;
  runtime.runner?.seek(Math.min(end + GAME.TICK_MS * 2, GAME.MATCH_MS + 60_000));
}

/** Leave the replay: stop every island and clear the game. */
export function closeReplay(): void {
  runtime.runner?.stop();
  currentSession()?.stop();
  runtime.runner = null;
  useReplay.setState({ source: null });
  useGame.setState({ phase: "pregame", settings: null, hud: null, students: [], zones: [], stats: null, winnerId: null, reviewing: false, selectedId: null });
}

/** Where "back" goes from a replay. */
export const replayBackHref = (source: ReplaySource | null) => (source?.origin === "archive" ? "/archive" : "/?play");
