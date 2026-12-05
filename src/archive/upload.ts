"use client";
// Archive uploads from the browser. When a session finishes (every island
// ended, not stopped, not a replay) it is saved in the local history and
// uploaded to the public archive; a failed upload stays "pending" in the
// history and is retried later. Stopped sessions are saved locally by the Stop
// flow (src/app/Game.tsx) and are never uploaded. No key or personal data is
// ever sent: the body is the br-session file (seed, models, assignment, logs).

import { useGame } from "@/store/game";
import { liveSessionInput } from "@/store/session";
import { buildSession, exportJson, isComplete, sessionId, type SessionInput } from "./format";
import { historyAvailable, loadSession, pendingUploads, saveSession, setArchiveState } from "./local";
import type { ArchiveSession } from "./schema";

export type UploadResult =
  | { status: "uploaded"; archiveId: string; duplicate: boolean }
  /** The archive refused it for good (invalid, unfinished, does not replay): do not retry. */
  | { status: "rejected"; reason: string }
  /** Try again later (offline, rate limited, server error). */
  | { status: "retry"; reason: string };

async function gzip(text: string): Promise<Blob | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

/** POST one finished session to the archive. Gzipped when the browser can (sessions are 1–5 MB of JSON). */
export async function uploadSession(session: ArchiveSession): Promise<UploadResult> {
  if (!isComplete(session)) return { status: "rejected", reason: "incomplete sessions stay local" };
  const { quality: _q, ...body } = session; // the server recomputes quality
  void _q;
  const text = exportJson(body as ArchiveSession);
  const packed = await gzip(text);
  let res: Response;
  try {
    res = await fetch("/api/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(packed ? { "Content-Encoding": "gzip" } : {}) },
      body: packed ?? text,
    });
  } catch {
    return { status: "retry", reason: "network" };
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; duplicate?: boolean; error?: string; details?: string[] };
  if ((res.status === 201 || res.status === 200) && json.id) return { status: "uploaded", archiveId: json.id, duplicate: !!json.duplicate };
  if (res.status === 400 || res.status === 413 || res.status === 415) return { status: "rejected", reason: json.details?.[0] ?? json.error ?? `HTTP ${res.status}` };
  return { status: "retry", reason: json.error ?? `HTTP ${res.status}` };
}

/** Upload a session already in the local history and record the outcome there. */
async function uploadStored(id: string, session: ArchiveSession): Promise<UploadResult> {
  const r = await uploadSession(session);
  if (r.status === "uploaded") await setArchiveState(id, { status: "uploaded", archiveId: r.archiveId, at: new Date().toISOString() });
  else if (r.status === "rejected") await setArchiveState(id, { status: "rejected", reason: r.reason });
  else await setArchiveState(id, { status: "pending", error: r.reason });
  return r;
}

/**
 * A session that just finished: save it in the local history and, if it is
 * complete, upload it. Without IndexedDB it is still uploaded.
 */
export async function archiveFinishedSession(input: SessionInput): Promise<UploadResult | null> {
  if (!input.models.length) return null;
  const session = buildSession(input);
  if (!historyAvailable()) return isComplete(session) ? uploadSession(session) : null;
  const saved = await saveSession(session);
  if (!saved.complete || saved.archive.status !== "pending") return null;
  return uploadStored(saved.id, session);
}

/** Retry every complete session in the local history that is still waiting for an upload. */
export async function retryPendingUploads(): Promise<UploadResult[]> {
  if (!historyAvailable()) return [];
  const out: UploadResult[] = [];
  for (const s of await pendingUploads()) {
    const session = await loadSession(s.id);
    if (!session) continue;
    const r = await uploadStored(s.id, session);
    out.push(r);
    if (r.status === "retry") break; // offline or rate limited: stop for now
  }
  return out;
}

let installed: (() => void) | null = null;
const done = new Set<string>();

/**
 * Watches the game store and archives each session once, when its end screen
 * shows (every island ended). Stop match (stats cleared) and replays are
 * skipped. Also retries pending uploads once at install. Returns an unsubscribe
 * function; installing twice is a no-op.
 */
export function installArchiveUploader(): () => void {
  if (installed) return installed;
  const off = useGame.subscribe((s, prev) => {
    if (s.phase !== "ended" || prev.phase === "ended" || !s.stats || !s.settings || s.settings.replay) return;
    const input = liveSessionInput(true);
    if (!input || !input.complete) return;
    const key = `${input.seed}|${input.models.join(",")}`;
    if (done.has(key)) return;
    done.add(key);
    void archiveFinishedSession(input).catch(() => {});
  });
  void retryPendingUploads().catch(() => {});
  installed = () => {
    off();
    installed = null;
  };
  return installed;
}

/** The id the archive and the local history share for a session (content hash). */
export { sessionId };
