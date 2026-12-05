// POST /api/archive: receives one finished session (one or two islands),
// validates it and stores it in the public archive. Body: the session JSON
// (src/archive/schema.ts), plain or gzip (Content-Encoding: gzip).
//
// 201 created · 200 already archived (same content) · 400 invalid · 413 too
// large · 415 not JSON · 429 rate limited · 503 archive not configured.

import { gunzipSync } from "node:zlib";
import { LIMITS, validateSession } from "@/archive/schema";
import { archiveEnv, clientIp, hashIp, insertSession } from "./server";

const json = (status: number, body: Record<string, unknown>, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request): Promise<Response> {
  const env = archiveEnv();
  if (!env) return json(503, { error: "archive_unavailable" });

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

  const result = validateSession(body);
  if (!result.ok) return json(400, { error: "invalid_session", details: result.errors });

  const normalized = JSON.stringify(result.session);
  const ipHash = hashIp(clientIp(request.headers), env.ipSalt);
  let stored;
  try {
    stored = await insertSession(env, ipHash, result.session, normalized);
  } catch {
    console.error("archive: insert failed (network)");
    return json(502, { error: "archive_error" });
  }
  switch (stored.kind) {
    case "created":
      return json(201, { id: stored.id });
    case "duplicate":
      return json(200, { id: stored.id, duplicate: true });
    case "rate_limited":
      return json(429, { error: "rate_limited" }, { "Retry-After": "3600" });
    case "error":
      console.error(`archive: insert failed (status ${stored.status})`);
      return json(502, { error: "archive_error" });
  }
}
