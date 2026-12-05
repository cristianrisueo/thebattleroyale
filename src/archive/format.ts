// The session file: building, data quality, export and import. One format
// (`br-session` v1, src/archive/schema.ts) serves the local history
// (IndexedDB), the archive upload and JSON export/import. Pure TypeScript: runs
// in the browser, on the server and in scripts.

import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { decisionSource } from "@/lab/selectors";
import {
  SESSION_FORMAT,
  SESSION_SCHEMA_VERSION,
  validateSession,
  type ArchiveSession,
  type QualityCounts,
  type SessionQuality,
} from "./schema";
import { RECORDING_ENGINE_VERSION } from "./engine-version";

export interface SessionInput {
  seed: string;
  models: string[];
  profileVersion: number | null;
  islands: { assignment: Record<StudentId, string>; events: readonly GameEvent[] }[];
  /** False when the player stopped the match before the end. */
  complete: boolean;
  /** Defaults to now. */
  createdAt?: Date;
  /** Defaults to the running engine's version (src/archive/engine-version.ts). */
  engineVersion?: number | null;
}

/** Builds a session from the live matches (or fixtures), with its data quality. */
export function buildSession(input: SessionInput): ArchiveSession {
  const session: ArchiveSession = {
    format: SESSION_FORMAT,
    schemaVersion: SESSION_SCHEMA_VERSION,
    seed: input.seed,
    config: { models: [...input.models], profileVersion: input.profileVersion },
    islands: input.islands.map((i) => ({ assignment: { ...i.assignment }, events: [...i.events] })),
    ...(input.complete ? {} : { complete: false }),
    createdAt: (input.createdAt ?? new Date()).toISOString(),
    engineVersion: input.engineVersion === undefined ? RECORDING_ENGINE_VERSION : input.engineVersion,
  };
  return withQuality(session);
}

export const isComplete = (s: ArchiveSession) => s.complete !== false;

// ───────── Data quality ─────────

const emptyCounts = (): QualityCounts => ({ decisions: 0, model: 0, backup: 0, rescue: 0, refusals: 0, modelShare: 0 });

function addTo(c: QualityCounts, e: GameEvent) {
  if (e.type === "decision") {
    c.decisions++;
    c[decisionSource(e.outcome)]++;
  } else if (e.type === "refusal") c.refusals++;
}

const finish = (c: QualityCounts): QualityCounts => ({ ...c, modelShare: c.decisions ? Math.round((c.model / c.decisions) * 1e4) / 1e4 : 0 });

/** Who decided the turns, per island, per model and in total. Derived from the logs only. */
export function sessionQuality(session: Pick<ArchiveSession, "islands" | "config">): SessionQuality {
  const total = emptyCounts();
  const models: Record<string, QualityCounts> = Object.fromEntries(session.config.models.map((m) => [m, emptyCounts()]));
  const islands = session.islands.map((island) => {
    const c = emptyCounts();
    for (const e of island.events) {
      if (e.type !== "decision" && e.type !== "refusal") continue;
      addTo(c, e);
      addTo(total, e);
      const m = island.assignment[e.id];
      if (m && models[m]) addTo(models[m], e);
    }
    return finish(c);
  });
  return {
    total: finish(total),
    islands,
    models: Object.fromEntries(Object.entries(models).map(([k, v]) => [k, finish(v)])),
  };
}

export const withQuality = (s: ArchiveSession): ArchiveSession => ({ ...s, quality: sessionQuality(s) });

// ───────── Export ─────────

/** The file contents for one session, or a JSON array of sessions for several. */
export function exportJson(sessions: ArchiveSession | ArchiveSession[]): string {
  return JSON.stringify(sessions);
}

/** `battle-royale-<seed>-<yyyymmdd-hhmm>.json`, safe on every filesystem. */
export function exportFilename(session: ArchiveSession): string {
  const d = session.createdAt ? new Date(session.createdAt) : new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const seed = session.seed.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 40);
  return `battle-royale-${seed}-${stamp}${isComplete(session) ? "" : "-incomplete"}.json`;
}

// ───────── Import ─────────

export interface ImportResult {
  sessions: ArchiveSession[];
  /** One line per rejected session ("session 2: …"), empty when everything imported. */
  errors: string[];
}

/**
 * Parses an exported file: one session object or an array of them. Each one is
 * validated (incomplete sessions allowed) and gets its data quality recomputed.
 */
export function importJson(text: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { sessions: [], errors: ["not a JSON file"] };
  }
  const list = Array.isArray(parsed) && parsed.every((x) => typeof x === "object" && x !== null && !Array.isArray(x)) ? parsed : [parsed];
  const sessions: ArchiveSession[] = [];
  const errors: string[] = [];
  list.forEach((item, i) => {
    const r = validateSession(item, { allowIncomplete: true });
    if (r.ok) sessions.push(withQuality(r.session));
    else errors.push(`${list.length > 1 ? `session ${i + 1}: ` : ""}${r.errors[0]}${r.errors.length > 1 ? ` (+${r.errors.length - 1} more)` : ""}`);
  });
  return { sessions, errors };
}

/**
 * Stable id for a session: SHA-256 of its normalized content (no quality, no
 * createdAt), so saving or importing the same session twice keeps one entry.
 */
export async function sessionId(session: ArchiveSession): Promise<string> {
  const { quality: _q, createdAt: _c, ...content } = session;
  void _q;
  void _c;
  const bytes = new TextEncoder().encode(JSON.stringify(content));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
