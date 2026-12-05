// Local history: every session this browser played, in IndexedDB, in the same
// `br-session` format as the archive and export files. Browser only.
//
// Two object stores keyed by the session id (src/archive/format.ts sessionId):
//   - "summaries": small rows for the history list (no event logs);
//   - "sessions": the full session, loaded only when one is opened or exported.
// Incomplete sessions (Stop match) are stored with `complete: false` and never
// uploaded; `archive` tracks the upload state of complete ones.

import { exportFilename, exportJson, importJson, isComplete, sessionId, withQuality } from "./format";
import { validateSession, type ArchiveSession, type SessionQuality } from "./schema";

const DB_NAME = "br-lab";
const DB_VERSION = 1;
const SUMMARIES = "summaries";
const SESSIONS = "sessions";

export type ArchiveState =
  /** Incomplete: never leaves this browser. */
  | { status: "local_only" }
  /** Complete and not uploaded yet (or the upload failed and can be retried). */
  | { status: "pending"; error?: string }
  | { status: "uploaded"; archiveId: string; at: string }
  /** The archive refused it for good (invalid, does not replay): kept here, never retried. */
  | { status: "rejected"; reason: string };

export interface SessionSummary {
  id: string;
  /** Epoch ms when it was first saved here. */
  savedAt: number;
  createdAt: string | null;
  seed: string;
  models: string[];
  islandCount: number;
  complete: boolean;
  /** Final match time per island, ms. */
  durationsMs: number[];
  /** Winner per island, or null (no survivor or incomplete). */
  winners: (string | null)[];
  quality: SessionQuality;
  archive: ArchiveState;
  /** True when it came from an imported file rather than a match played here. */
  imported: boolean;
}

interface StoredSession {
  id: string;
  session: ArchiveSession;
}

export const historyAvailable = () => typeof indexedDB !== "undefined";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!historyAvailable()) return Promise.reject(new Error("IndexedDB is not available"));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SUMMARIES)) db.createObjectStore(SUMMARIES, { keyPath: "id" }).createIndex("savedAt", "savedAt");
      if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: "id" });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading the schema: close so it can proceed; reopen on next call.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("could not open IndexedDB"));
    };
    req.onblocked = () => reject(new Error("IndexedDB upgrade blocked by another tab"));
  });
  return dbPromise;
}

/** Runs `fn` in one transaction and resolves when it commits. */
async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => T | Promise<T>): Promise<T> {
  const db = await openDb();
  const t = db.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error("IndexedDB transaction failed"));
    t.onabort = () => reject(t.error ?? new Error("IndexedDB transaction aborted"));
  });
  const result = await fn(t);
  await done;
  return result;
}

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function summarize(id: string, s: ArchiveSession, prev: SessionSummary | undefined, imported: boolean): SessionSummary {
  const complete = isComplete(s);
  return {
    id,
    savedAt: prev?.savedAt ?? Date.now(),
    createdAt: s.createdAt ?? null,
    seed: s.seed,
    models: [...s.config.models],
    islandCount: s.islands.length,
    complete,
    durationsMs: s.islands.map((i) => i.events.at(-1)?.t ?? 0),
    winners: s.islands.map((i) => {
      const end = i.events.at(-1);
      return end?.type === "match_end" ? end.winnerId : null;
    }),
    quality: s.quality!,
    // Keep a previous upload; an incomplete session can never be pending.
    archive: prev?.archive.status === "uploaded" ? prev.archive : complete ? (prev?.archive ?? { status: "pending" }) : { status: "local_only" },
    imported: prev?.imported ?? imported,
  };
}

async function put(session: ArchiveSession, imported: boolean): Promise<SessionSummary> {
  const v = validateSession(session, { allowIncomplete: true });
  if (!v.ok) throw new Error(`invalid session: ${v.errors[0]}`);
  const normalized = withQuality(v.session);
  const id = await sessionId(normalized);
  return tx([SUMMARIES, SESSIONS], "readwrite", async (t) => {
    const prev = await req<SessionSummary | undefined>(t.objectStore(SUMMARIES).get(id));
    const summary = summarize(id, normalized, prev, imported);
    t.objectStore(SUMMARIES).put(summary);
    t.objectStore(SESSIONS).put({ id, session: normalized } satisfies StoredSession);
    return summary;
  });
}

/** Saves a finished or stopped session. Saving the same session again keeps one entry. */
export function saveSession(session: ArchiveSession): Promise<SessionSummary> {
  return put(session, false);
}

/** The history, newest first, without event logs. */
export async function listSessions(): Promise<SessionSummary[]> {
  if (!historyAvailable()) return [];
  const all = await tx([SUMMARIES], "readonly", (t) => req<SessionSummary[]>(t.objectStore(SUMMARIES).getAll()));
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

export async function getSummary(id: string): Promise<SessionSummary | null> {
  return (await tx([SUMMARIES], "readonly", (t) => req<SessionSummary | undefined>(t.objectStore(SUMMARIES).get(id)))) ?? null;
}

/** The full session with its event logs. */
export async function loadSession(id: string): Promise<ArchiveSession | null> {
  const row = await tx([SESSIONS], "readonly", (t) => req<StoredSession | undefined>(t.objectStore(SESSIONS).get(id)));
  return row?.session ?? null;
}

export async function deleteSession(id: string): Promise<void> {
  await tx([SUMMARIES, SESSIONS], "readwrite", (t) => {
    t.objectStore(SUMMARIES).delete(id);
    t.objectStore(SESSIONS).delete(id);
  });
}

/** Records the outcome of an archive upload. Incomplete sessions stay local_only. */
export async function setArchiveState(id: string, state: Exclude<ArchiveState, { status: "local_only" }>): Promise<SessionSummary | null> {
  return tx([SUMMARIES], "readwrite", async (t) => {
    const s = await req<SessionSummary | undefined>(t.objectStore(SUMMARIES).get(id));
    if (!s) return null;
    if (!s.complete) return s;
    const next = { ...s, archive: state };
    t.objectStore(SUMMARIES).put(next);
    return next;
  });
}

/** Complete sessions that still need an upload (retry after a failure or offline). */
export async function pendingUploads(): Promise<SessionSummary[]> {
  return (await listSessions()).filter((s) => s.complete && s.archive.status === "pending");
}

// ───────── Export / import ─────────

export interface ExportFile {
  filename: string;
  blob: Blob;
}

/** One session as a JSON file. */
export async function exportSession(id: string): Promise<ExportFile | null> {
  const s = await loadSession(id);
  if (!s) return null;
  return { filename: exportFilename(s), blob: new Blob([exportJson(s)], { type: "application/json" }) };
}

/** The whole history as one JSON file (an array of sessions). */
export async function exportHistory(): Promise<ExportFile> {
  const ids = (await listSessions()).map((s) => s.id);
  const sessions: ArchiveSession[] = [];
  for (const id of ids) {
    const s = await loadSession(id);
    if (s) sessions.push(s);
  }
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return { filename: `battle-royale-history-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`, blob: new Blob([exportJson(sessions)], { type: "application/json" }) };
}

export interface ImportOutcome {
  imported: SessionSummary[];
  errors: string[];
}

/** Imports an exported file (one session or an array). Valid sessions are saved; the rest are reported. */
export async function importFile(file: Blob): Promise<ImportOutcome> {
  const { sessions, errors } = importJson(await file.text());
  const imported: SessionSummary[] = [];
  for (const s of sessions) {
    try {
      imported.push(await put(s, true));
    } catch (e) {
      errors.push(e instanceof Error ? e.message : "could not save a session");
    }
  }
  return { imported, errors };
}
