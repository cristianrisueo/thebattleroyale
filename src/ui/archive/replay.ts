// Replay view state (BRLAB-18): which archived session the game is replaying,
// read-only, and the check that runs before its board is shown.
//
// A replay re-simulates the seed with the recorded decisions (src/engine/replay.ts).
// Before showing the board we replay every island headlessly against its record,
// in time slices so the page stays responsive, and stop at the first differing
// event: a session that does not reproduce on this engine is reported, never
// shown as a different match. This mirrors replayLog() (same comparison, same
// end checks), sliced.

import { create } from "zustand";
import { GAME } from "@/config/game";
import type { ArchiveSession } from "@/archive/schema";
import type { GameEvent } from "@/engine/events";
import { createReplay } from "@/engine/replay";
import { fetchArchivedSession } from "@/archive/api";
import { loadSession } from "@/archive/local";

export type ReplayOrigin = "device" | "archive";

export interface ReplaySource {
  origin: ReplayOrigin;
  /** Local history id or archive id. */
  id: string;
  session: ArchiveSession;
  /** Engine version that recorded it, when known (the archive stores it; local history does not). */
  engineVersion: number | null;
  /** Archive sessions: whether the server replayed and verified it (BRLAB-15). Local sessions: undefined. */
  replayVerified?: boolean;
}

interface ReplayState {
  /** The session being replayed, or null for a live match. */
  source: ReplaySource | null;
}

export const useReplay = create<ReplayState>(() => ({ source: null }));

export interface Divergence {
  island: number;
  /** Index of the first differing event in the island's log. */
  index: number;
  /** Match time of the recorded event there (ms), when there is one. */
  t: number | null;
  reason: string;
}

/** Replays each island headlessly against its record. Resolves null when every island reproduces exactly. */
export async function verifyReplay(session: ArchiveSession, onProgress?: (share: number) => void, sliceMs = 24): Promise<Divergence | null> {
  const logs = session.islands.map((i) => i.events);
  const total = logs.reduce((a, l) => a + l.length, 0) || 1;
  let done = 0;
  for (let k = 0; k < logs.length; k++) {
    const log = logs[k];
    const d = await verifyIsland(log, (n) => onProgress?.((done + n) / total), sliceMs);
    if (d) return { island: k + 1, index: d.index, t: (log[d.index] as GameEvent | undefined)?.t ?? null, reason: d.reason };
    done += log.length;
  }
  onProgress?.(1);
  return null;
}

async function verifyIsland(log: readonly GameEvent[], progress: (n: number) => void, sliceMs: number): Promise<{ index: number; reason: string } | null> {
  let match: ReturnType<typeof createReplay>["match"], controller: ReturnType<typeof createReplay>["controller"];
  try {
    ({ match, controller } = createReplay(log));
  } catch {
    return { index: 0, reason: "no match_start" };
  }
  let divergence: { index: number; reason: string } | null = null;
  const off = match.onEvent((e) => {
    if (divergence) return;
    const i = match.events.length - 1;
    const want = log[i] ?? null;
    if (!want || JSON.stringify(want) !== JSON.stringify(e)) divergence = { index: i, reason: want ? "event differs" : "extra event" };
  });
  try {
    while (!match.ended && !divergence) {
      const until = performance.now() + sliceMs;
      while (!match.ended && !divergence && performance.now() < until) match.advance(GAME.TICK_MS, 1);
      progress(match.events.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    off();
  }
  if (divergence) return divergence;
  if (match.events.length !== log.length) return { index: match.events.length, reason: "replay ended early" };
  if (controller.mismatch) return { index: controller.mismatch.index, reason: controller.mismatch.reason };
  return null;
}

/** The URL that opens a session's replay in the game. */
export const replayHref = (origin: ReplayOrigin, id: string) => `/?play&replay=${origin === "device" ? "local" : "archive"}:${encodeURIComponent(id)}`;

/** Parses the game's `replay` query parameter. */
export function parseReplayParam(v: string | null): { origin: ReplayOrigin; id: string } | null {
  if (!v) return null;
  const m = /^(local|archive):(.+)$/.exec(v);
  return m ? { origin: m[1] === "local" ? "device" : "archive", id: decodeURIComponent(m[2]) } : null;
}

/** The engine version a session file carries (sessions saved before it was recorded have none). */
export const engineVersionOf = (s: ArchiveSession): number | null => s.engineVersion ?? null;

/** A session from this device's history. */
export async function loadDeviceSource(id: string): Promise<ReplaySource | null> {
  const session = await loadSession(id);
  return session ? { origin: "device", id, session, engineVersion: engineVersionOf(session) } : null;
}

/** A session from the public archive, with its verification and the engine the archive recorded. */
export async function loadArchiveSource(id: string): Promise<ReplaySource | null> {
  try {
    const e = await fetchArchivedSession(id);
    return { origin: "archive", id, session: e.session, engineVersion: e.engineVersion ?? engineVersionOf(e.session), replayVerified: e.replayVerified };
  } catch {
    return null;
  }
}
