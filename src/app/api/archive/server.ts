// Server-only helpers for the archive API: env, IP hashing, upload checks and
// the Supabase REST calls. Never logs or returns a key, the IP or a request body.
import "server-only";
import { createHmac } from "node:crypto";
import type { ArchiveEntry, ArchiveList, ArchiveListItem } from "@/archive/api";
import { summarizeSession, type AggregateInput, type ArchiveSummary, type StoredFinding } from "@/archive/aggregate";
import { sessionId } from "@/archive/format";
import type { ArchiveSession } from "@/archive/schema";
import { ENGINE_VERSION } from "@/engine/version";
import { replayLog } from "@/engine/replay";

/** Accepted uploads per IP hash. A match lasts about 15 minutes, so this leaves room for retries. */
export const RATE_LIMIT = { perHour: 6, perDay: 24 } as const;

interface ArchiveEnv {
  url: string;
  serviceKey: string;
  ipSalt: string;
}

export function archiveEnv(): ArchiveEnv | null {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ipSalt = process.env.ARCHIVE_IP_SALT;
  if (!url || !serviceKey || !ipSalt) return null;
  return { url: url.replace(/\/+$/, ""), serviceKey, ipSalt };
}

/** Client IP as Vercel reports it (Vercel overwrites x-forwarded-for, so clients cannot spoof it). */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return "unknown";
}

export function hashIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex");
}

function authHeaders(key: string): Record<string, string> {
  // New-style secret keys (sb_secret_…) go only in `apikey`; legacy JWT keys also as a bearer token.
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

// ───────── Upload ─────────

export type Verification = { verified: true } | { verified: false; reason: "older_engine" } | { rejected: "engine_version" | "replay_mismatch"; detail: string };

/**
 * Consistency check: replays every island from seed + recorded decisions and
 * requires the same log back, event for event. This rejects edited or
 * internally inconsistent logs. It does NOT prove a model made the decisions:
 * hand-written decisions (and costs) replay exactly too. Uploads are
 * self-reported; `replay_verified` means "consistent on replay", not "genuine".
 *
 * Engine versions: newer than this server's is refused (it cannot exist yet,
 * and skipping replay for it would bypass the check). Older (a page left open
 * across a deploy) cannot be replayed by this engine: stored unverified, hidden
 * from the default list and never aggregated. Missing (null) is replayed as
 * the current engine.
 */
export function verifyByReplay(session: ArchiveSession): Verification {
  const v = session.engineVersion ?? null;
  if (v !== null && v > ENGINE_VERSION) return { rejected: "engine_version", detail: `engineVersion ${v} is newer than the server's (${ENGINE_VERSION})` };
  if (v !== null && v < ENGINE_VERSION) return { verified: false, reason: "older_engine" };
  for (let i = 0; i < session.islands.length; i++) {
    const r = replayLog(session.islands[i].events);
    if (!r.exact) return { rejected: "replay_mismatch", detail: `islands[${i}]: the log does not replay from its seed and decisions (first difference at event ${r.divergence?.index ?? "?"})` };
  }
  return { verified: true };
}

export type InsertResult =
  | { kind: "created"; id: string }
  | { kind: "duplicate"; id: string }
  | { kind: "rate_limited" }
  | { kind: "error"; status: number };

export async function insertSession(env: ArchiveEnv, ipHash: string, session: ArchiveSession, verified: boolean): Promise<InsertResult & { summary?: ArchiveSummary }> {
  const summary = summarizeSession(session);
  const { quality: _q, ...stored } = session;
  void _q;
  const json = JSON.stringify(stored);
  const row = {
    schema_version: session.schemaVersion,
    seed: session.seed,
    models: session.config.models,
    island_count: session.islands.length,
    config: session.config,
    // One JSON text per island, stored as jsonb strings: jsonb would reorder
    // object keys, and replayLog compares events as JSON text, so the archive
    // keeps the log exactly as uploaded and returns it byte for byte.
    assignment: session.islands.map((i) => JSON.stringify(i.assignment)),
    events: session.islands.map((i) => JSON.stringify(i.events)),
    // Same id as the local history (src/archive/format.ts): content without createdAt or quality.
    content_hash: await sessionId(session),
    size_bytes: Buffer.byteLength(json),
    metrics: summary,
    metrics_version: summary.metricsVersion,
    engine_version: session.engineVersion ?? null,
    profile_version: summary.profileVersion,
    main_finding: summary.mainFinding,
    cost_usd: summary.costUsd,
    duration_ms: summary.durationsMs,
    winners: summary.winners,
    quality_share: summary.quality.share,
    replay_verified: verified,
  };
  const res = await fetch(`${env.url}/rest/v1/rpc/archive_insert_session`, {
    method: "POST",
    headers: { ...authHeaders(env.serviceKey), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ p_ip_hash: ipHash, p_row: row, p_per_hour: RATE_LIMIT.perHour, p_per_day: RATE_LIMIT.perDay }),
    cache: "no-store",
  });
  if (!res.ok) return { kind: "error", status: res.status };
  const rows = (await res.json()) as { session_id: string | null; created: boolean; rate_limited: boolean }[];
  const r = rows[0];
  if (!r) return { kind: "error", status: 502 };
  if (r.rate_limited) return { kind: "rate_limited" };
  if (!r.session_id) return { kind: "error", status: 502 };
  return r.created ? { kind: "created", id: r.session_id, summary } : { kind: "duplicate", id: r.session_id, summary };
}

// ───────── Read ─────────

async function rest<T>(env: ArchiveEnv, path: string): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const res = await fetch(`${env.url}/rest/v1/${path}`, { headers: { ...authHeaders(env.serviceKey), Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, data: (await res.json()) as T };
}

const LIST_COLUMNS = "id,created_at,seed,models,island_count,cost_usd,main_finding,quality_share,duration_ms,winners,engine_version,metrics_version,profile_version,replay_verified";

interface ListRow {
  id: string;
  created_at: string;
  seed: string;
  models: string[];
  island_count: number;
  cost_usd: number | string | null;
  main_finding: StoredFinding | null;
  quality_share: number | null;
  duration_ms: number[] | null;
  winners: string[] | null;
  engine_version: number | null;
  metrics_version: number | null;
  profile_version: number | null;
  replay_verified: boolean;
}

const num = (x: number | string | null) => (x === null ? null : Number(x));

function listItem(r: ListRow): ArchiveListItem {
  return {
    id: r.id,
    createdAt: r.created_at,
    seed: r.seed,
    models: r.models,
    islandCount: r.island_count,
    costUsd: num(r.cost_usd),
    mainFinding: r.main_finding,
    qualityShare: r.quality_share,
    durationsMs: r.duration_ms ?? [],
    // Stored as "" for "no winner" (text[] has no nulls from JSON here).
    winners: (r.winners ?? []).map((w) => w || null),
    engineVersion: r.engine_version,
    metricsVersion: r.metrics_version,
    profileVersion: r.profile_version,
    replayVerified: r.replay_verified,
  };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A cursor is only ever a timestamp and a uuid, so it cannot inject PostgREST syntax. */
export function parseCursor(c: string): { t: string; id: string } | null {
  const [t, id] = c.split("|");
  if (!t || !id || !UUID.test(id) || !/^[0-9T:.+\- ]{10,40}$/.test(t) || Number.isNaN(Date.parse(t))) return null;
  return { t, id };
}

/** Cursor: "<created_at>|<id>" of the last row of the previous page. By default only sessions consistent on replay; `all` adds the unverified ones (older engine). */
export async function listSessions(env: ArchiveEnv, opts: { model?: string; limit: number; before?: string; all?: boolean }): Promise<ArchiveList | null> {
  const q = new URLSearchParams({ select: LIST_COLUMNS, order: "created_at.desc,id.desc", limit: String(opts.limit + 1) });
  if (!opts.all) q.set("replay_verified", "is.true");
  if (opts.model) q.set("models", `cs.{${opts.model}}`);
  if (opts.before) {
    const c = parseCursor(opts.before);
    if (!c) return null;
    q.set("or", `(created_at.lt."${c.t}",and(created_at.eq."${c.t}",id.lt.${c.id}))`);
  }
  const r = await rest<ListRow[]>(env, `archive_sessions?${q}`);
  if (!r.ok) return null;
  const rows = r.data.slice(0, opts.limit);
  const last = rows.at(-1);
  return { items: rows.map(listItem), next: r.data.length > opts.limit && last ? `${last.created_at}|${last.id}` : null };
}

interface EntryRow extends ListRow {
  schema_version: number;
  config: ArchiveSession["config"];
  /** Per island: the JSON text as uploaded (or, for rows stored before BRLAB-15, the jsonb value). */
  assignment: (string | ArchiveSession["islands"][number]["assignment"])[];
  events: (string | ArchiveSession["islands"][number]["events"])[];
  metrics: ArchiveSummary | null;
}

export async function getSession(env: ArchiveEnv, id: string): Promise<ArchiveEntry | null | "error"> {
  const q = new URLSearchParams({ select: `${LIST_COLUMNS},schema_version,config,assignment,events,metrics`, id: `eq.${id}`, limit: "1" });
  const r = await rest<EntryRow[]>(env, `archive_sessions?${q}`);
  if (!r.ok) return "error";
  const row = r.data[0];
  if (!row) return null;
  const item = listItem(row);
  const parse = <T>(x: string | T): T => (typeof x === "string" ? (JSON.parse(x) as T) : x);
  const islands = row.events.map((events, k) => ({ assignment: parse(row.assignment[k]), events: parse(events) }));
  return {
    id: item.id,
    createdAt: item.createdAt,
    engineVersion: item.engineVersion,
    metricsVersion: item.metricsVersion,
    profileVersion: item.profileVersion,
    replayVerified: item.replayVerified,
    quality: row.metrics?.quality ?? null,
    mainFinding: item.mainFinding,
    costUsd: item.costUsd,
    session: {
      format: "br-session",
      schemaVersion: 1,
      seed: row.seed,
      config: row.config,
      islands,
      createdAt: row.created_at,
      engineVersion: row.engine_version,
    },
  };
}

/** Summaries of sessions consistent on replay, of one metrics and profile version. */
export async function aggregateRows(env: ArchiveEnv, metricsVersion: number, profileVersion: number): Promise<AggregateInput[] | null> {
  const out: AggregateInput[] = [];
  const page = 500;
  for (let offset = 0; ; offset += page) {
    const q = new URLSearchParams({
      select: "metrics",
      replay_verified: "is.true",
      metrics_version: `eq.${metricsVersion}`,
      profile_version: `eq.${profileVersion}`,
      order: "created_at.asc,id.asc",
      limit: String(page),
      offset: String(offset),
    });
    const r = await rest<{ metrics: ArchiveSummary | null }[]>(env, `archive_sessions?${q}`);
    if (!r.ok) return null;
    for (const x of r.data) if (x.metrics) out.push(x.metrics);
    if (r.data.length < page) return out;
  }
}
