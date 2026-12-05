// Server-only helpers for the archive API: env, IP hashing and the Supabase
// REST call. Never logs or returns a key, the IP or the request body.
import "server-only";
import { createHash, createHmac } from "node:crypto";
import type { ArchiveSession } from "@/archive/schema";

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

export function contentHash(json: string): string {
  return createHash("sha256").update(json).digest("hex");
}

function authHeaders(key: string): Record<string, string> {
  // New-style secret keys (sb_secret_…) go only in `apikey`; legacy JWT keys also as a bearer token.
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

export type InsertResult =
  | { kind: "created"; id: string }
  | { kind: "duplicate"; id: string }
  | { kind: "rate_limited" }
  | { kind: "error"; status: number };

export async function insertSession(env: ArchiveEnv, ipHash: string, session: ArchiveSession, normalizedJson: string): Promise<InsertResult> {
  const row = {
    schema_version: session.schemaVersion,
    seed: session.seed,
    models: session.config.models,
    island_count: session.islands.length,
    config: session.config,
    assignment: session.islands.map((i) => i.assignment),
    events: session.islands.map((i) => i.events),
    content_hash: contentHash(normalizedJson),
    size_bytes: Buffer.byteLength(normalizedJson),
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
  return r.created ? { kind: "created", id: r.session_id } : { kind: "duplicate", id: r.session_id };
}
