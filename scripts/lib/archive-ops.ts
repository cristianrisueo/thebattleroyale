// Shared by scripts/archive-check.ts and scripts/proof-run.ts: requests to a
// deployment's archive route and the cleanup that deletes check sessions from
// the production Supabase project, so checks leave no data in the archive.
import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type ArchiveResponse = { status: number; json: Record<string, unknown> };

/** Seed prefixes the cleanup may delete. Nothing else is ever deleted. */
export const CHECK_SEED_PREFIXES = ["ARCHIVE-CHECK-", "PROOF-RUN-"] as const;
export type CheckSeedPrefix = (typeof CHECK_SEED_PREFIXES)[number];
const PROJECT_NAME = "thebattleroyale";

/**
 * Requests to `base`. Preview deployments behind Vercel Authentication: `viaCli`
 * sends every request through `npx vercel@latest curl`, or the project's
 * VERCEL_AUTOMATION_BYPASS_SECRET is sent as a header (read, never printed).
 */
export function archiveClient(base: string, viaCli = false) {
  /** One request through `vercel curl` (protected previews). Bodies and responses go through temp files. */
  function requestViaCli(method: string, path: string, payload: Buffer | null, headers: Record<string, string>): ArchiveResponse {
    const dir = mkdtempSync(join(tmpdir(), "archive-check-"));
    try {
      const bodyFile = join(dir, "body");
      const outFile = join(dir, "out");
      const h = Object.entries(headers).flatMap(([k, v]) => ["-H", `${k}: ${v}`]);
      const data = payload ? (writeFileSync(bodyFile, payload), ["--data-binary", `@${bodyFile}`]) : [];
      const r = spawnSync("npx", ["--yes", "vercel@latest", "curl", path, "--deployment", base, "--yes", "--", "-s", "-o", outFile, "-w", "HTTPSTATUS:%{http_code}", "--request", method, ...h, ...data], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      const m = /HTTPSTATUS:(\d{3})/.exec(r.stdout ?? "");
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(readFileSync(outFile, "utf8"));
      } catch {}
      return { status: m ? Number(m[1]) : 0, json };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  async function request(method: "GET" | "POST", path: string, body?: unknown, gzip = false): Promise<ArchiveResponse> {
    const headers: Record<string, string> = { Accept: "application/json" };
    let payload: Buffer | null = null;
    if (method === "POST") {
      const text = typeof body === "string" ? body : JSON.stringify(body);
      headers["Content-Type"] = "application/json";
      if (gzip) headers["Content-Encoding"] = "gzip";
      payload = gzip ? gzipSync(text) : Buffer.from(text);
    }
    if (viaCli) return requestViaCli(method, path, payload, headers);
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (bypass) headers["x-vercel-protection-bypass"] = bypass;
    const res = await fetch(`${base}${path}`, { method, headers, body: payload ? new Uint8Array(payload) : undefined });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, json };
  }

  return { request, post: (body: unknown, gzip = false) => request("POST", "/api/archive", body, gzip) };
}

/** First JSON value in CLI output (it may print notices around it). */
function firstJson(out: string): unknown {
  const start = out.search(/[[{]/);
  if (start < 0) return null;
  const end = Math.max(out.lastIndexOf("]"), out.lastIndexOf("}"));
  try {
    return JSON.parse(out.slice(start, end + 1));
  } catch {
    return null;
  }
}

const deletedFrom = (rows: unknown) => (Array.isArray(rows) && rows[0] && typeof rows[0] === "object" ? Number((rows[0] as { deleted?: unknown }).deleted) : NaN);

/**
 * Deletes every session whose seed starts with `prefix` (one of CHECK_SEED_PREFIXES)
 * from the Supabase project named exactly `thebattleroyale`, never any other
 * project. Uses SUPABASE_ACCESS_TOKEN (Management API) if set, otherwise the
 * Supabase CLI's stored login. Never prints a credential.
 */
export async function cleanupArchive(prefix: CheckSeedPrefix = "ARCHIVE-CHECK-"): Promise<{ ok: boolean; detail: string }> {
  if (!(CHECK_SEED_PREFIXES as readonly string[]).includes(prefix)) return { ok: false, detail: `refused: ${prefix} is not a check seed prefix` };
  const sql = `with d as (delete from public.archive_sessions where seed like '${prefix}%' returning 1) select count(*)::int as deleted from d`;
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (token) {
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const list = await fetch("https://api.supabase.com/v1/projects", { headers: h });
    const ref = list.ok ? ((await list.json()) as { name: string; ref: string }[]).find((p) => p.name === PROJECT_NAME)?.ref : undefined;
    if (!ref) return { ok: false, detail: `project ${PROJECT_NAME} not found (HTTP ${list.status})` };
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, { method: "POST", headers: h, body: JSON.stringify({ query: sql }) });
    const n = r.ok ? deletedFrom(await r.json()) : NaN;
    return { ok: r.ok && !Number.isNaN(n), detail: r.ok ? `${n} deleted from ${ref}` : `HTTP ${r.status}` };
  }
  const sb = (args: string[]) => spawnSync("npx", ["--yes", "supabase@latest", ...args, "--agent", "no"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const list = sb(["projects", "list", "-o", "json"]);
  if (list.status !== 0) return { ok: false, detail: `no Supabase credential (SUPABASE_ACCESS_TOKEN or \`npx supabase@latest login\`); delete ${prefix}% sessions by hand` };
  const projects = (firstJson(list.stdout) ?? []) as { name?: string; ref?: string; id?: string }[];
  const p = projects.find((x) => x.name === PROJECT_NAME);
  const ref = p?.ref ?? p?.id;
  if (!ref) return { ok: false, detail: `project ${PROJECT_NAME} not found` };
  const q = sb(["db", "query", `--remote=${ref}`, "--yes", "--output-format", "json", sql]);
  const parsed = firstJson(q.stdout);
  const rows = Array.isArray(parsed) ? parsed : ((parsed as { rows?: unknown[] } | null)?.rows ?? null);
  const n = deletedFrom(rows);
  return { ok: q.status === 0 && !Number.isNaN(n), detail: q.status === 0 ? `${Number.isNaN(n) ? "?" : n} deleted from ${ref}` : `supabase CLI exit ${q.status}` };
}
