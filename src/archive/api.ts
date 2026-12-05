// The public archive API: response types and browser readers. Anyone can read
// the archive, with or without a key; only finished sessions are in it.
//
//   GET  /api/archive                 list (newest first), ?model=&limit=&before=&all=1
//   GET  /api/archive/<id>            one session, ready for startReplay()
//   GET  /api/archive/aggregates      per-model totals and "A versus B", ?metricsVersion=&profileVersion=
//   POST /api/archive                 upload (src/archive/upload.ts)

import type { ArchiveAggregates, StoredFinding } from "./aggregate";
import type { ArchiveSession } from "./schema";
import type { Quality } from "@/lab/metrics";

/** One row of the archive list. */
export interface ArchiveListItem {
  id: string;
  createdAt: string;
  seed: string;
  models: string[];
  islandCount: number;
  costUsd: number | null;
  /** The strongest Holm-passed finding (render with findingText), or null: "No strong patterns yet". */
  mainFinding: StoredFinding | null;
  /** Share of model-decided turns (data quality). */
  qualityShare: number | null;
  durationsMs: number[];
  winners: (string | null)[];
  engineVersion: number | null;
  metricsVersion: number | null;
  profileVersion: number | null;
  /** Consistent on replay: the server replayed the logs from seed + recorded decisions and got them back event for event. Not proof that a model made them: uploads are self-reported. */
  replayVerified: boolean;
}

export interface ArchiveList {
  items: ArchiveListItem[];
  /** Pass as `before` for the next page; null on the last page. */
  next: string | null;
}

/** One archived session: `session` goes straight to startReplay(). */
export interface ArchiveEntry {
  id: string;
  createdAt: string;
  /** Engine that recorded it. Compare with ENGINE_VERSION before replaying: another engine may not replay exactly. */
  engineVersion: number | null;
  metricsVersion: number | null;
  profileVersion: number | null;
  replayVerified: boolean;
  quality: Quality | null;
  mainFinding: StoredFinding | null;
  costUsd: number | null;
  session: ArchiveSession;
}

export type { ArchiveAggregates };

export class ArchiveApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`archive API ${status} ${code}`);
  }
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ArchiveApiError(res.status, body.error ?? "error");
  return body as T;
}

/** `all` adds sessions the server could not replay (recorded by an older engine); they are never in the aggregates. */
export function fetchArchiveList(opts: { model?: string; limit?: number; before?: string | null; all?: boolean } = {}): Promise<ArchiveList> {
  const q = new URLSearchParams();
  if (opts.all) q.set("all", "1");
  if (opts.model) q.set("model", opts.model);
  if (opts.limit) q.set("limit", String(opts.limit));
  if (opts.before) q.set("before", opts.before);
  return getJson(`/api/archive${q.size ? `?${q}` : ""}`);
}

export function fetchArchivedSession(id: string): Promise<ArchiveEntry> {
  return getJson(`/api/archive/${encodeURIComponent(id)}`);
}

/** Defaults to the current metrics and profile versions on the server. */
export function fetchArchiveAggregates(opts: { metricsVersion?: number; profileVersion?: number } = {}): Promise<ArchiveAggregates> {
  const q = new URLSearchParams();
  if (opts.metricsVersion !== undefined) q.set("metricsVersion", String(opts.metricsVersion));
  if (opts.profileVersion !== undefined) q.set("profileVersion", String(opts.profileVersion));
  return getJson(`/api/archive/aggregates${q.size ? `?${q}` : ""}`);
}
