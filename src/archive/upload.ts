"use client";
// Archive uploads from the browser. When a session finishes (every island
// ended, not stopped, not a replay) it is saved in the local history and
// uploaded to the public archive; a failed upload stays "pending" in the
// history and is retried later. Stopped sessions are saved locally by the Stop
// flow (src/app/Game.tsx) and are never uploaded. No key or personal data is
// ever sent: the body is the br-session file (seed, models, assignment, logs).

import { create } from "zustand";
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

/** Why a finished session was not sent to the archive. */
export type SkipReason = "replay" | "bots" | "no_model_turns";

/**
 * What happened to the current finished session in the archive, for the end
 * screen. "idle" until a session finishes and again once a new match starts.
 * Stopped sessions get no status (the end screen knows it was stopped).
 */
export interface ArchiveUploadState {
  status: "idle" | "uploading" | "added" | "retry" | "rejected" | "skipped";
  /** retry/rejected: the server's error or a network note; skipped: a SkipReason. */
  reason?: string;
  /** added: the archive id (link to /archive). */
  archiveId?: string;
  /** added: the archive already had this exact session. */
  duplicate?: boolean;
}

export const useArchiveUpload = create<ArchiveUploadState>(() => ({ status: "idle" }));

const setUpload = (s: ArchiveUploadState) => useArchiveUpload.setState(s, true);

function stateOf(r: UploadResult): ArchiveUploadState {
  if (r.status === "uploaded") return { status: "added", archiveId: r.archiveId, duplicate: r.duplicate };
  return { status: r.status, reason: r.reason };
}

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

/** Sessions handed to the archive on this page, by session id (content hash): never posted twice at once. */
const posted = new Map<string, Promise<UploadResult | { status: "skipped"; reason: SkipReason }>>();

/**
 * A session that just finished: save it in the local history and, if it is
 * complete and a model decided at least one turn, upload it. Without IndexedDB
 * it is still uploaded. Returns what happened (null for an incomplete session).
 */
export async function archiveFinishedSession(input: SessionInput): Promise<UploadResult | { status: "skipped"; reason: SkipReason } | null> {
  const session = buildSession(input);
  if (!isComplete(session)) {
    if (historyAvailable()) await saveSession(session);
    return null;
  }
  const id = await sessionId(session);
  const known = posted.get(id);
  if (known) return known;
  const run = (async () => {
    if (!input.models.length || !hasModelTurns(session)) {
      if (historyAvailable()) await saveSession(session);
      return { status: "skipped" as const, reason: "no_model_turns" as const };
    }
    if (!historyAvailable()) return uploadSession(session);
    const saved = await saveSession(session);
    // Already settled in an earlier visit: report it, do not post again.
    if (saved.archive.status === "uploaded") return { status: "uploaded" as const, archiveId: saved.archive.archiveId, duplicate: true };
    if (saved.archive.status === "rejected") return { status: "rejected" as const, reason: saved.archive.reason };
    inflight.add(saved.id);
    try {
      return await uploadStored(saved.id, session);
    } finally {
      inflight.delete(saved.id);
    }
  })();
  posted.set(id, run);
  return run;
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

/** Local history ids with an upload in progress (the retry pass and a fresh end must not post the same session at once). */
const inflight = new Set<string>();
let retried = false;
let installed: (() => void) | null = null;

/**
 * Watches the game store and archives each session once, when its end screen
 * shows (every island ended), and publishes the outcome in useArchiveUpload.
 * Never uploads: Stop match (stats cleared, saved locally by the Stop flow, no
 * status), replays (`settings.replay`, skipped), bot runs including `?shots`
 * (`aiEnabled` false, skipped), or sessions without any model-decided turn
 * (skipped). The status goes back to "idle" when the phase leaves "ended".
 * Retries pending uploads once per page load (no status: those are older
 * sessions).
 *
 * Idempotent: a second install while one is active returns the same
 * unsubscribe; after an unsubscribe (React StrictMode mounts, unmounts and
 * mounts again) the next install subscribes again, but uploads are keyed by
 * session id in module state (`posted`, `inflight`) and the retry pass runs
 * once per page, so nothing is uploaded twice. The server is idempotent on the
 * session id as a last line. A rerun of the same seed is a different log, so it
 * is a new session.
 */
export function installArchiveUploader(): () => void {
  if (installed) return installed;
  let seq = 0;
  const off = useGame.subscribe((s, prev) => {
    if (s.phase !== "ended") {
      if (prev.phase === "ended") {
        seq++;
        setUpload({ status: "idle" });
      }
      return;
    }
    if (prev.phase === "ended" || !s.stats || !s.settings) return;
    if (s.settings.replay) return setUpload({ status: "skipped", reason: "replay" });
    if (!s.settings.aiEnabled) return setUpload({ status: "skipped", reason: "bots" });
    const input = liveSessionInput(true);
    if (!input || !input.complete) return;
    const mine = ++seq;
    setUpload({ status: "uploading" });
    archiveFinishedSession(input)
      .then((r) => {
        if (mine !== seq) return; // a new match started meanwhile
        setUpload(r === null ? { status: "idle" } : r.status === "skipped" ? { status: "skipped", reason: r.reason } : stateOf(r));
      })
      .catch(() => {
        if (mine === seq) setUpload({ status: "retry", reason: "error" });
      });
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
