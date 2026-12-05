// "This device" (BRLAB-18): the sessions in this browser's history and what the
// lab makes of them. Each session is read once from IndexedDB and analysed with
// lab-data (computeLabMetrics + findingsOf); the result is kept in memory for
// the page's life, so reopening the tab or comparing costs nothing. The logs
// themselves are not kept: a replay or an export loads them again.

import { create } from "zustand";
import { exportHistory, exportSession, historyAvailable, importFile, listSessions, loadSession, type ImportOutcome, type SessionSummary } from "@/archive/local";
import type { ArchiveSession } from "@/archive/schema";
import type { StudentId } from "@/engine/types";
import { findingsOf, type Finding } from "@/lab/findings";
import { computeLabMetrics, type LabMetrics } from "@/lab/metrics";
import { engineVersionOf } from "./replay";

export interface Analysis {
  metrics: LabMetrics;
  /** The strongest finding of the session, or null ("No strong patterns yet"). */
  mainFinding: Finding | null;
  /** What the session cost in model calls, USD (sum of the recorded decision costs). */
  costUsd: number;
  engineVersion: number | null;
  /** Each island's deaths: student → match time and killer. */
  deaths: Map<StudentId, { t: number; killerId: StudentId | null }>[];
}

export type DeviceStatus = "idle" | "loading" | "ready" | "unavailable";

export interface DeviceState {
  status: DeviceStatus;
  /** Newest first. */
  rows: SessionSummary[];
  analyses: Record<string, Analysis | "error">;
  /** Sessions analysed so far in the current pass, and how many there are. */
  progress: { done: number; total: number };
}

export const useDevice = create<DeviceState>(() => ({ status: "idle", rows: [], analyses: {}, progress: { done: 0, total: 0 } }));

const cache = new Map<string, Analysis | "error">();

/** Read the decisions' costs and the deaths of a session's logs (no metric: what the record says). */
export function analyse(session: ArchiveSession): Analysis {
  const metrics = computeLabMetrics({ islands: session.islands });
  let costUsd = 0;
  const deaths = session.islands.map((i) => {
    const out = new Map<StudentId, { t: number; killerId: StudentId | null }>();
    for (const e of i.events) {
      if (e.type === "decision" && typeof e.costUsd === "number" && Number.isFinite(e.costUsd)) costUsd += e.costUsd;
      else if (e.type === "death") out.set(e.id, { t: e.t, killerId: e.killerId ?? null });
    }
    return out;
  });
  return { metrics, mainFinding: findingsOf(metrics).findings[0] ?? null, costUsd, engineVersion: engineVersionOf(session), deaths };
}

let pass = 0;

/** List the history and analyse every session not analysed yet, one at a time, yielding between them. */
export async function refreshDevice(): Promise<void> {
  if (!historyAvailable()) return void useDevice.setState({ status: "unavailable" });
  const mine = ++pass;
  useDevice.setState((s) => ({ status: s.rows.length ? s.status : "loading" }));
  let rows: SessionSummary[];
  try {
    rows = await listSessions();
  } catch {
    return void useDevice.setState({ status: "unavailable" });
  }
  if (mine !== pass) return;
  const analyses = Object.fromEntries(rows.flatMap((r) => (cache.has(r.id) ? [[r.id, cache.get(r.id)!]] : [])));
  const todo = rows.filter((r) => !cache.has(r.id));
  useDevice.setState({ status: "ready", rows, analyses, progress: { done: 0, total: todo.length } });
  for (let k = 0; k < todo.length; k++) {
    const id = todo[k].id;
    let a: Analysis | "error";
    try {
      const session = await loadSession(id);
      a = session ? analyse(session) : "error";
    } catch {
      a = "error";
    }
    cache.set(id, a);
    if (mine !== pass) return;
    useDevice.setState((s) => ({ analyses: { ...s.analyses, [id]: a }, progress: { done: k + 1, total: todo.length } }));
    await new Promise((r) => setTimeout(r, 0));
  }
}

function download(file: { filename: string; blob: Blob }) {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportOne(id: string): Promise<boolean> {
  const f = await exportSession(id);
  if (f) download(f);
  return !!f;
}

export async function exportAll(): Promise<void> {
  download(await exportHistory());
}

/** Import one or more exported files (each one session or an array). */
export async function importSessions(files: Blob[]): Promise<ImportOutcome> {
  const out: ImportOutcome = { imported: [], errors: [] };
  for (const f of files) {
    const r = await importFile(f);
    out.imported.push(...r.imported);
    out.errors.push(...r.errors);
  }
  await refreshDevice();
  return out;
}
