// /api/archive
//
// POST: one finished session (one or two islands), plain JSON or gzip
// (Content-Encoding: gzip), in the br-session format (src/archive/schema.ts).
// Validated, replayed from seed + recorded decisions (a consistency check:
// edited or inconsistent logs are refused, but replay cannot authenticate that
// a model made the decisions; uploads are self-reported), scored on the server
// with the lab's code (src/archive/aggregate.ts), then stored. Nothing the
// browser computed is kept: quality and metrics are recomputed. Idempotent on
// the session id (content hash). The abuse guards are the size limits and the
// per-IP rate limit.
//   201 {id, sessionId} created · 200 {id, sessionId, duplicate} · 400 invalid,
//   unfinished, bot-only (no model-decided turn), newer engine or not replaying · 413 too large · 415 not JSON · 429 rate limited · 502 · 503
//
// GET: the archive list, newest first: ?model=<catalog id>&limit=1..100&before=<cursor>.
// Sessions consistent on replay only; ?all=1 adds unverified ones (older engine).

import { gunzipSync } from "node:zlib";
import { sessionId, sessionQuality } from "@/archive/format";
import { LIMITS, validateSession } from "@/archive/schema";
import { MODEL_BY_ID } from "@/config/models";
import { archiveEnv, clientIp, hashIp, insertSession, listSessions, verifyByReplay } from "./server";

// Uploads replay up to two islands on the server (about a second each).
export const maxDuration = 60;

const json = (status: number, body: Record<string, unknown>, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request): Promise<Response> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return json(415, { error: "content_type", detail: "send application/json" });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > LIMITS.maxBodyBytes) return json(413, { error: "too_large", maxBytes: LIMITS.maxBodyBytes });

  let raw: Buffer;
  try {
    raw = Buffer.from(await request.arrayBuffer());
  } catch {
    return json(400, { error: "unreadable_body" });
  }
  if (raw.byteLength > LIMITS.maxBodyBytes) return json(413, { error: "too_large", maxBytes: LIMITS.maxBodyBytes });

  const encoding = (request.headers.get("content-encoding") ?? "").toLowerCase();
  let text: string;
  try {
    text = encoding === "gzip" ? gunzipSync(raw, { maxOutputLength: LIMITS.maxJsonBytes }).toString("utf8") : raw.toString("utf8");
  } catch (e) {
    if (e instanceof RangeError) return json(413, { error: "too_large", maxJsonBytes: LIMITS.maxJsonBytes });
    return json(400, { error: "bad_encoding" });
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "invalid_json" });
  }

  // Finished sessions only: the archive default rejects `complete: false`.
  const result = validateSession(body);
  if (!result.ok) return json(400, { error: "invalid_session", details: result.errors });

  // Every lab match is an AI match: a session no model decided a turn in (bot runs) is not archived.
  if (sessionQuality(result.session).total.model === 0) return json(400, { error: "no_model_turns", details: ["no turn was decided by a model: bot-only sessions are not archived"] });

  const env = archiveEnv();
  if (!env) return json(503, { error: "archive_unavailable" });

  const check = verifyByReplay(result.session);
  if ("rejected" in check) return json(400, { error: check.rejected, details: [check.detail] });

  const ipHash = hashIp(clientIp(request.headers), env.ipSalt);
  let stored;
  try {
    stored = await insertSession(env, ipHash, result.session, check.verified);
  } catch {
    console.error("archive: insert failed (network)");
    return json(502, { error: "archive_error" });
  }
  const key = await sessionId(result.session);
  switch (stored.kind) {
    case "created":
      return json(201, { id: stored.id, sessionId: key, replayVerified: check.verified });
    case "duplicate":
      return json(200, { id: stored.id, sessionId: key, duplicate: true });
    case "rate_limited":
      return json(429, { error: "rate_limited" }, { "Retry-After": "3600" });
    case "error":
      console.error(`archive: insert failed (status ${stored.status})`);
      return json(502, { error: "archive_error" });
  }
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const model = url.searchParams.get("model") ?? undefined;
  if (model && !MODEL_BY_ID[model]) return json(400, { error: "unknown_model" });
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? "30") || 30));
  const before = url.searchParams.get("before") ?? undefined;

  const env = archiveEnv();
  if (!env) return json(503, { error: "archive_unavailable" });
  const all = url.searchParams.get("all") === "1";
  const list = await listSessions(env, { model, limit, before, all });
  if (!list) return json(before ? 400 : 502, { error: before ? "bad_cursor" : "archive_error" });
  return Response.json(list, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300" } });
}
