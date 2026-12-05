"use client";
// Archive uploads from the browser. When a session finishes (every island
// ended, not stopped, not a replay) it is saved in the local history and
// uploaded to the public archive; a failed upload stays "pending" in the
// history and is retried later. Stopped sessions are saved locally by the Stop
// flow (src/app/Game.tsx) and are never uploaded. No key or personal data is
// ever sent: the body is the br-session file (seed, models, assignment, logs).

import { useGame } from "@/store/game";
import { liveSessionInput } from "@/store/session";
import { buildSession, exportJson, isComplete, sessionId, sessionQuality, type SessionInput } from "./format";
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

/** At least one turn decided by a model: bot-only sessions never go to the public archive (the server refuses them too). */
export const hasModelTurns = (s: ArchiveSession) => sessionQuality(s).total.model > 0;

/** POST one finished session to the archive. Gzipped when the browser can (sessions are 1–5 MB of JSON). */
export async function uploadSession(session: ArchiveSession): Promise<UploadResult> {
  if (!isComplete(session)) return { status: "rejected", reason: "incomplete sessions stay local" };
  if (!hasModelTurns(session)) return { status: "rejected", reason: "bot-only sessions stay local" };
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
  if (!historyAvailable()) return isComplete(session) && hasModelTurns(session) ? uploadSession(session) : null;
  const saved = await saveSession(session);
  if (!saved.complete || saved.archive.status !== "pending" || !hasModelTurns(session) || inflight.has(saved.id)) return null;
  inflight.add(saved.id);
  try {
    return await uploadStored(saved.id, session);
  } finally {
    inflight.delete(saved.id);
  }
}

/** Retry every complete session in the local history that is still waiting for an upload. */
export async function retryPendingUploads(): Promise<UploadResult[]> {
  if (!historyAvailable()) return [];
  const out: UploadResult[] = [];
  for (const s of await pendingUploads()) {
    if (inflight.has(s.id)) continue;
    const session = await loadSession(s.id);
    if (!session || !hasModelTurns(session)) continue;
    inflight.add(s.id);
    try {
      const r = await uploadStored(s.id, session);
      out.push(r);
      if (r.status === "retry") break; // offline or rate limited: stop for now
    } finally {
      inflight.delete(s.id);
    }
  }
  return out;
}

/** Local history ids with an upload in progress (StrictMode mounts twice; never upload the same session twice at once). */
const inflight = new Set<string>();
/** Sessions already handed to the archive on this page, by seed and models. */
const done = new Set<string>();
let retried = false;
let installed: (() => void) | null = null;

/**
 * Watches the game store and archives each session once, when its end screen
 * shows (every island ended). Never uploads: Stop match (stats cleared, saved
 * locally by the Stop flow), replays (`settings.replay`), bot runs including
 * `?shots` (`aiEnabled` false), or sessions without any model-decided turn.
 * Retries pending uploads once per page load.
 *
 * Idempotent: a second install while one is active returns the same
 * unsubscribe; after an unsubscribe (React StrictMode mounts, unmounts and
 * mounts again) the next install subscribes again but `done` and the
 * once-per-page retry are module state, so nothing is uploaded twice. The
 * server is idempotent on the session id as a last line.
 */
export function installArchiveUploader(): () => void {
  if (installed) return installed;
  const off = useGame.subscribe((s, prev) => {
    if (s.phase !== "ended" || prev.phase === "ended" || !s.stats || !s.settings) return;
    if (s.settings.replay || !s.settings.aiEnabled) return;
    const input = liveSessionInput(true);
    if (!input || !input.complete || !input.models.length) return;
    const key = `${input.seed}|${input.models.join(",")}`;
    if (done.has(key)) return;
    done.add(key);
    void archiveFinishedSession(input).catch(() => {});
  });
  if (!retried) {
    retried = true;
    void retryPendingUploads().catch(() => {});
  }
  installed = () => {
    off();
    installed = null;
  };
  return installed;
}

/** The id the archive and the local history share for a session (content hash). */
export { sessionId };
