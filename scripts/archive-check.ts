// Archive check: builds fixture sessions from real headless bot matches, runs the
// shared validator on valid and malformed variants, and (with --base) posts them
// to POST /api/archive expecting 201 for valid sessions and 400 for malformed ones.
//
//   npx tsx scripts/archive-check.ts                       # validator only, no network
//   npx tsx scripts/archive-check.ts --base https://<preview>.vercel.app [--vercel-curl]
//
// Preview deployments behind Vercel Authentication: add --vercel-curl to send
// every request through `npx vercel@latest curl`, which handles the protection
// bypass with the logged-in CLI, or export the project's "Protection Bypass for
// Automation" secret as VERCEL_AUTOMATION_BYPASS_SECRET (read, never printed).
// Rerunning is safe: each run uses a fresh seed, so the valid uploads are new
// sessions (the limit is 6 per hour per IP).
//
// Cleanup: after posting, the run deletes every `ARCHIVE-CHECK-%` session from
// the Supabase project named exactly `thebattleroyale` (never any other
// project), so checks leave no data in the archive. It uses
// SUPABASE_ACCESS_TOKEN (Management API) if set, otherwise the Supabase CLI's
// stored login. If cleanup fails the run fails. `--keep` skips it.

import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";
import { ROSTER } from "../src/config/roster";
import { MODELS } from "../src/config/models";
import { SESSION_FORMAT, SESSION_SCHEMA_VERSION, validateSession, type ArchiveSession } from "../src/archive/schema";
import type { GameEvent } from "../src/engine/events";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const BASE = arg("base")?.replace(/\/+$/, "");
const VIA_CLI = process.argv.includes("--vercel-curl");
const KEEP = process.argv.includes("--keep");
const PROJECT_NAME = "thebattleroyale";
const CLEANUP_SQL = "with d as (delete from public.archive_sessions where seed like 'ARCHIVE-CHECK-%' returning 1) select count(*)::int as deleted from d";
const SEED = arg("seed") ?? `ARCHIVE-CHECK-${Date.now().toString(36)}`;

/** A headless bot match with the experiment assignment (src/engine/assignment.ts) recorded in match_start. */
function runMatch(seed: string, models: string[], island: 1 | 2): { assignment: Record<string, string>; events: GameEvent[]; profileVersion: number | null } {
  const m = new Match({ seed, aiEnabled: false, model: null, effort: null, models, island });
  m.controller = new HeuristicController();
  while (!m.ended) m.advance(50);
  const start = m.events[0];
  if (start.type !== "match_start" || !start.assignment) throw new Error("match_start has no assignment");
  return { assignment: start.assignment, events: m.events.slice(), profileVersion: start.profileVersion ?? null };
}

function session(models: string[], seed: string): ArchiveSession {
  const islands = Array.from({ length: models.length >= 3 ? 2 : 1 }, (_, k) => runMatch(seed, models, (k + 1) as 1 | 2));
  return {
    format: SESSION_FORMAT,
    schemaVersion: SESSION_SCHEMA_VERSION,
    seed,
    config: { models, profileVersion: islands[0].profileVersion },
    islands: islands.map(({ assignment, events }) => ({ assignment, events })),
  };
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ids = MODELS.map((m) => m.id);
const one = session(ids.slice(0, 2), SEED);
const two = session(ids.slice(0, 3), `${SEED}-2`);

// Each malformed variant breaks exactly one rule.
const bad: [string, unknown][] = [
  ["not an object", [1, 2, 3]],
  ["wrong format", { ...clone(one), format: "something-else" }],
  ["future schema version", { ...clone(one), schemaVersion: 99 }],
  ["unknown model", (() => { const s = clone(one); s.config.models = ["gpt-0-fake", ids[0]]; return s; })()],
  ["41 students in the assignment", (() => { const s = clone(one); delete s.islands[0].assignment[ROSTER[0].id]; return s; })()],
  ["41 students depart", (() => { const s = clone(one); s.islands[0].events = s.islands[0].events.filter((e, i) => !(e.type === "depart" && i === s.islands[0].events.findIndex((x) => x.type === "depart"))).map((e, i) => ({ ...e, seq: i })); return s; })()],
  ["time goes backwards", (() => { const s = clone(one); const ev = s.islands[0].events; ev[Math.floor(ev.length / 2)].t = ev[Math.floor(ev.length / 2) - 1].t - 1000; return s; })()],
  ["match_end missing", (() => { const s = clone(one); s.islands[0].events.pop(); return s; })()],
  ["winner already dead", (() => { const s = clone(one); const end = s.islands[0].events.at(-1)!; const d = s.islands[0].events.find((e) => e.type === "death")!; if (end.type === "match_end" && d.type === "death") end.winnerId = d.id; return s; })()],
  ["key in a thought", (() => { const s = clone(one); const d = s.islands[0].events.find((e) => e.type === "decision")!; if (d.type === "decision") d.thought = `sk-ant-api03-${"x".repeat(40)}`; return s; })()],
  ["two islands for two models", (() => { const s = clone(one); s.islands.push(clone(s.islands[0])); return s; })()],
  ["assignment differs from match_start", (() => { const s = clone(one); const a = s.islands[0].assignment; const [x, y] = [ROSTER[0].id, ROSTER.find((r) => a[r.id] !== a[ROSTER[0].id])!.id]; [a[x], a[y]] = [a[y], a[x]]; return s; })()],
  ["profileVersion differs from match_start", (() => { const s = clone(one); s.config.profileVersion = (s.config.profileVersion ?? 0) + 1; return s; })()],
  ["island 2 not rotated", (() => { const s = clone(two); s.islands[1].assignment = clone(s.islands[0].assignment); return s; })()],
];

let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
};

/** Sends one POST through `vercel curl` (protected previews). Body and response go through temp files. */
function postViaCli(payload: Buffer, headers: Record<string, string>): { status: number; json: Record<string, unknown> } {
  const dir = mkdtempSync(join(tmpdir(), "archive-check-"));
  try {
    const bodyFile = join(dir, "body");
    const outFile = join(dir, "out");
    writeFileSync(bodyFile, payload);
    const h = Object.entries(headers).flatMap(([k, v]) => ["-H", `${k}: ${v}`]);
    const r = spawnSync("npx", ["--yes", "vercel@latest", "curl", "/api/archive", "--deployment", BASE!, "--yes", "--", "-s", "-o", outFile, "-w", "HTTPSTATUS:%{http_code}", "--request", "POST", ...h, "--data-binary", `@${bodyFile}`], { encoding: "utf8" });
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

async function post(body: unknown, gzip = false): Promise<{ status: number; json: Record<string, unknown> }> {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  if (gzip) headers["Content-Encoding"] = "gzip";
  if (VIA_CLI) {
    delete headers["x-vercel-protection-bypass"];
    return postViaCli(gzip ? gzipSync(text) : Buffer.from(text), headers);
  }
  const res = await fetch(`${BASE}/api/archive`, { method: "POST", headers, body: gzip ? gzipSync(text) : text });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

(async () => {
  const kb = (s: unknown) => `${Math.round(JSON.stringify(s).length / 1024)} KB, gzip ${Math.round(gzipSync(JSON.stringify(s)).length / 1024)} KB`;
  console.log(`fixtures: 1 island ${kb(one)} · 2 islands ${kb(two)} · seed ${SEED}`);

  for (const [label, s] of [["valid, 1 island", one], ["valid, 2 islands", two]] as const) {
    const r = validateSession(s);
    check(`validator accepts ${label}`, r.ok, r.ok ? "" : r.errors.slice(0, 3).join("; "));
  }
  for (const [label, s] of bad) {
    const r = validateSession(s);
    check(`validator rejects ${label}`, !r.ok, r.ok ? "" : r.errors[0]);
  }

  if (BASE) {
    const a = await post(one);
    check("POST valid 1-island session (plain JSON) returns 201", a.status === 201, `status ${a.status}`);
    const again = await post(one);
    check("POST same session again returns 200 duplicate", again.status === 200 && again.json.duplicate === true, `status ${again.status}`);
    const b = await post(two, true);
    check("POST valid 2-island session (gzip) returns 201", b.status === 201, `status ${b.status}`);
    for (const [label, s] of bad.slice(0, 4)) {
      const r = await post(s);
      check(`POST ${label} returns 400`, r.status === 400, `status ${r.status}`);
    }
    const broken = await post("{not json");
    check("POST broken JSON returns 400", broken.status === 400, `status ${broken.status}`);
  }

  if (BASE && !KEEP) {
    const r = await cleanup();
    check("cleanup deletes the check sessions from the archive", r.ok, r.detail);
  }

  console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
  process.exit(failed ? 1 : 0);
})();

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

/** Deletes every ARCHIVE-CHECK-% session from the `thebattleroyale` project only. Never prints a credential. */
async function cleanup(): Promise<{ ok: boolean; detail: string }> {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (token) {
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const list = await fetch("https://api.supabase.com/v1/projects", { headers: h });
    const ref = list.ok ? ((await list.json()) as { name: string; ref: string }[]).find((p) => p.name === PROJECT_NAME)?.ref : undefined;
    if (!ref) return { ok: false, detail: `project ${PROJECT_NAME} not found (HTTP ${list.status})` };
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, { method: "POST", headers: h, body: JSON.stringify({ query: CLEANUP_SQL }) });
    const n = r.ok ? deletedFrom(await r.json()) : NaN;
    return { ok: r.ok && !Number.isNaN(n), detail: r.ok ? `${n} deleted from ${ref}` : `HTTP ${r.status}` };
  }
  const sb = (args: string[]) => spawnSync("npx", ["--yes", "supabase@latest", ...args, "--agent", "no"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const list = sb(["projects", "list", "-o", "json"]);
  if (list.status !== 0) return { ok: false, detail: "no Supabase credential (SUPABASE_ACCESS_TOKEN or `npx supabase@latest login`); delete ARCHIVE-CHECK-% sessions by hand" };
  const projects = (firstJson(list.stdout) ?? []) as { name?: string; ref?: string; id?: string }[];
  const p = projects.find((x) => x.name === PROJECT_NAME);
  const ref = p?.ref ?? p?.id;
  if (!ref) return { ok: false, detail: `project ${PROJECT_NAME} not found` };
  const q = sb(["db", "query", `--remote=${ref}`, "--yes", "--output-format", "json", CLEANUP_SQL]);
  const parsed = firstJson(q.stdout);
  const rows = Array.isArray(parsed) ? parsed : ((parsed as { rows?: unknown[] } | null)?.rows ?? null);
  const n = deletedFrom(rows);
  return { ok: q.status === 0 && !Number.isNaN(n), detail: q.status === 0 ? `${Number.isNaN(n) ? "?" : n} deleted from ${ref}` : `supabase CLI exit ${q.status}` };
}
