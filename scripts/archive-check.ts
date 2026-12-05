// Archive check (BRLAB-4, BRLAB-15). Builds SYNTHETIC sessions (the real
// controller with a seeded mock agent: scripts/archive-fixtures.ts), runs the
// shared validator on valid and malformed variants, and checks the server-side
// analysis locally: replay of every island, an edited log that no longer
// replays, summaries, and aggregates ("A versus B" after three shared sessions,
// pending pairs, per-model totals, no mixing of profile versions). With --base
// it then uploads them to a deployment (201, duplicates, 400s including an
// edited log and a newer engine version; an older engine version is stored
// unverified and hidden from the default list), lists them, fetches one for
// replay and checks it replays event for event, reads the aggregates, and
// deletes what it uploaded. Replay checks consistency only: it cannot prove a
// model made the decisions (these synthetic ones are hand-made and replay).
//
//   npx tsx scripts/archive-check.ts                       # local checks, no network
//   npx tsx scripts/archive-check.ts --base https://<preview>.vercel.app [--vercel-curl]
//
// Preview deployments behind Vercel Authentication: add --vercel-curl to send
// every request through `npx vercel@latest curl`, which handles the protection
// bypass with the logged-in CLI, or export the project's "Protection Bypass for
// Automation" secret as VERCEL_AUTOMATION_BYPASS_SECRET (read, never printed).
// Rerunning is safe: each run uses a fresh seed, so the valid uploads are new
// sessions. Each run creates three and the limit is 6 per hour per IP: at most two runs an hour.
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
import { replayLog } from "../src/engine/replay";
import { ENGINE_VERSION } from "../src/engine/version";
import { PROFILE_VERSION } from "../src/config/profiles";
import { METRICS_VERSION } from "../src/lab/metrics";
import { aggregateArchive, MIN_PAIR_SESSIONS, summarizeSession, type ArchiveAggregates } from "../src/archive/aggregate";
import { botSession, syntheticSession } from "./archive-fixtures";
import { sessionId, sessionQuality } from "../src/archive/format";
import { ROSTER } from "../src/config/roster";
import { MODELS } from "../src/config/models";
import { validateSession, type ArchiveSession } from "../src/archive/schema";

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

// SYNTHETIC sessions (scripts/archive-fixtures.ts): the real controller with a
// seeded mock agent. Models A and B share three sessions, so "A versus B" must
// appear in the aggregates; C plays once with them (pending pair).
const [A, B, C] = ["claude-haiku-5-5", "gpt-6-luna", "gemini-3.8-flash"];
const g = globalThis as unknown as { cancelAnimationFrame?: (h: number) => void };
g.cancelAnimationFrame ??= () => {};

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ids = MODELS.map((m) => m.id);

let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
};

/** Malformed variants of a valid session; each breaks exactly one rule. */
function malformed(one: ArchiveSession, two: ArchiveSession): [string, unknown][] {
  return [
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
    ["unfinished (complete: false)", (() => { const s = clone(one); s.complete = false; s.islands[0].events.pop(); return s; })()],
  ];
}

/** A structurally valid log someone edited: one attack does more damage than the engine dealt. */
function forged(one: ArchiveSession): ArchiveSession {
  const s = clone(one);
  const hit = s.islands[0].events.find((e) => e.type === "attack" && e.hit);
  if (hit && hit.type === "attack") hit.damage += 7;
  return s;
}

/** One request through `vercel curl` (protected previews). Bodies and responses go through temp files. */
function requestViaCli(method: string, path: string, payload: Buffer | null, headers: Record<string, string>): { status: number; json: Record<string, unknown> } {
  const dir = mkdtempSync(join(tmpdir(), "archive-check-"));
  try {
    const bodyFile = join(dir, "body");
    const outFile = join(dir, "out");
    const h = Object.entries(headers).flatMap(([k, v]) => ["-H", `${k}: ${v}`]);
    const data = payload ? (writeFileSync(bodyFile, payload), ["--data-binary", `@${bodyFile}`]) : [];
    const r = spawnSync("npx", ["--yes", "vercel@latest", "curl", path, "--deployment", BASE!, "--yes", "--", "-s", "-o", outFile, "-w", "HTTPSTATUS:%{http_code}", "--request", method, ...h, ...data], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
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

async function request(method: "GET" | "POST", path: string, body?: unknown, gzip = false): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: Buffer | null = null;
  if (method === "POST") {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    headers["Content-Type"] = "application/json";
    if (gzip) headers["Content-Encoding"] = "gzip";
    payload = gzip ? gzipSync(text) : Buffer.from(text);
  }
  if (VIA_CLI) return requestViaCli(method, path, payload, headers);
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload ? new Uint8Array(payload) : undefined });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}
const post = (body: unknown, gzip = false) => request("POST", "/api/archive", body, gzip);

const sameEvents = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const t0 = performance.now();
  const s1 = await syntheticSession(SEED, [A, B]);
  const s2 = await syntheticSession(`${SEED}-2`, [A, B, C]);
  const s3 = await syntheticSession(`${SEED}-3`, [A, B]);
  const bots = botSession(`${SEED}-bots`, [A, B]);
  const kb = (s: unknown) => `${Math.round(JSON.stringify(s).length / 1024)} KB, gzip ${Math.round(gzipSync(JSON.stringify(s)).length / 1024)} KB`;
  console.log(`SYNTHETIC fixtures (seeded mock agent, not real models), ${((performance.now() - t0) / 1000).toFixed(1)} s: 1 island ${kb(s1)} · 2 islands ${kb(s2)} · seed ${SEED}\n`);

  // ── Validator ──
  for (const [label, s] of [["valid, 1 island", s1], ["valid, 2 islands", s2]] as const) {
    const r = validateSession(s);
    check(`validator accepts ${label}`, r.ok, r.ok ? "" : r.errors.slice(0, 3).join("; "));
  }
  const bad = malformed(s1, s2);
  for (const [label, s] of bad) {
    const r = validateSession(s);
    check(`validator rejects ${label}`, !r.ok, r.ok ? "" : r.errors[0]);
  }

  check("a bot-only run (?shots, no key) is a valid file but has no model turns", validateSession(bots).ok && sessionQuality(bots).total.model === 0 && sessionQuality(s1).total.model > 0);

  check("other engine versions are valid files (the server decides: newer refused, older stored unverified)", validateSession({ ...clone(s1), engineVersion: ENGINE_VERSION + 1 }).ok && validateSession({ ...clone(s1), engineVersion: ENGINE_VERSION - 1 }).ok);

  // ── Server-side analysis, locally ──
  check("replay rebuilds each synthetic island event for event", [s1, s2, s3].every((s) => s.islands.every((i) => replayLog(i.events).exact)));
  const fake = forged(s1);
  check("an edited log passes the validator but does not replay", validateSession(fake).ok && !replayLog(fake.islands[0].events).exact);
  const sums = [s1, s2, s3].map(summarizeSession);
  check("summaries carry versions, cost and quality", sums.every((x) => x.metricsVersion === METRICS_VERSION && x.profileVersion === PROFILE_VERSION && x.engineVersion === ENGINE_VERSION && x.costUsd > 0 && x.quality.decisions > 0), `cost ${sums.map((x) => x.costUsd.toFixed(3)).join(", ")} USD · model share ${sums.map((x) => x.quality.share).join(", ")} · main finding ${sums.map((x) => x.mainFinding?.key ?? "none").join(", ")}`);
  const agg = aggregateArchive(sums, METRICS_VERSION, PROFILE_VERSION);
  const pairAB = agg.pairs.find((p) => p.a === [A, B].sort()[0] && p.b === [A, B].sort()[1]);
  check(`aggregates: "A versus B" after ${MIN_PAIR_SESSIONS} shared sessions`, !!pairAB && pairAB.sessions === 3, pairAB ? `${A} vs ${B}: ${pairAB.sessions} sessions, betrayal rate ${pairAB.metrics[A].betrayalRate.value} vs ${pairAB.metrics[B].betrayalRate.value}` : "missing");
  check("aggregates: pairs with fewer sessions stay pending", agg.pendingPairs.some((p) => [p.a, p.b].includes(C) && p.sessions === 1) && !agg.pairs.some((p) => [p.a, p.b].includes(C)));
  const totA = agg.models.find((m) => m.model === A);
  check("aggregates: per-model totals with n and the opponents note", !!totA && totA.sessions === 3 && totA.note === "against_different_opponents" && totA.students > 0, totA ? `${A}: ${totA.sessions} sessions, ${totA.students} student-islands, opponents ${JSON.stringify(totA.opponents)}` : "");
  const other = { ...sums[0], profileVersion: PROFILE_VERSION + 1 };
  check("aggregates never mix profile versions", aggregateArchive([...sums, other], METRICS_VERSION, PROFILE_VERSION).sessions === 3);

  if (BASE) {
    console.log("");
    // ── Upload ──
    const a = await post(s1);
    check("POST synthetic 1-island session (plain JSON) returns 201, consistent on replay", a.status === 201 && a.json.replayVerified === true, `status ${a.status} ${a.json.error ?? ""}`);
    const again = await post(s1);
    check("POST same session again returns 200 duplicate", again.status === 200 && again.json.duplicate === true && again.json.id === a.json.id, `status ${again.status}`);
    const restamped = await post({ ...clone(s1), createdAt: new Date(Date.now() + 60_000).toISOString() });
    check("POST the same session saved at another time is still a duplicate (idempotent on session id)", restamped.status === 200 && restamped.json.id === a.json.id, `status ${restamped.status}`);
    const b = await post(s2, true);
    check("POST synthetic 2-island session (gzip) returns 201", b.status === 201, `status ${b.status} ${b.json.error ?? ""}`);
    const c = await post(s3, true);
    check("POST a third A+B session returns 201", c.status === 201, `status ${c.status} ${c.json.error ?? ""}`);
    const newer = await post({ ...clone(s1), engineVersion: ENGINE_VERSION + 1 }, true);
    check("POST a session from a newer engine returns 400 engine_version (no replay bypass)", newer.status === 400 && newer.json.error === "engine_version", `status ${newer.status} ${newer.json.error ?? ""}`);
    const older = await post({ ...clone(s3), engineVersion: ENGINE_VERSION - 1 }, true);
    check("POST a session from an older engine returns 201, stored unverified", older.status === 201 && older.json.replayVerified === false, `status ${older.status} ${older.json.error ?? ""}`);
    const nb = await post(bots, true);
    check("POST a bot-only session returns 400 no_model_turns", nb.status === 400 && nb.json.error === "no_model_turns", `status ${nb.status} ${nb.json.error ?? ""}`);
    const f = await post(fake, true);
    check("POST an edited log returns 400 replay_mismatch", f.status === 400 && f.json.error === "replay_mismatch", `status ${f.status} ${f.json.error ?? ""}`);
    for (const [label, s] of [...bad.slice(0, 4), bad.at(-1)!]) {
      const r = await post(s);
      check(`POST ${label} returns 400`, r.status === 400, `status ${r.status}`);
    }
    const broken = await post("{not json");
    check("POST broken JSON returns 400", broken.status === 400, `status ${broken.status}`);

    // ── Read: list ──
    const mine = new Set([a.json.id, b.json.id, c.json.id].map(String));
    const list = await request("GET", "/api/archive?limit=50");
    const items = (list.json.items ?? []) as { id: string; models: string[]; costUsd: number | null; seed: string; createdAt: string; mainFinding: unknown; replayVerified: boolean; engineVersion: number | null }[];
    const ours = items.filter((x) => mine.has(x.id));
    check("GET /api/archive lists the uploaded sessions with models, cost, seed, date and main finding", list.status === 200 && ours.length === 3 && ours.every((x) => x.models.length >= 2 && (x.costUsd ?? 0) > 0 && x.seed.startsWith("ARCHIVE-CHECK-") && !!x.createdAt && "mainFinding" in x && x.replayVerified && x.engineVersion === ENGINE_VERSION), `status ${list.status}, ${ours.length}/3 found`);
    check("GET /api/archive hides the older-engine session by default", !items.some((x) => x.id === older.json.id));
    const withAll = await request("GET", "/api/archive?limit=50&all=1");
    const oldRow = ((withAll.json.items ?? []) as { id: string; replayVerified: boolean }[]).find((x) => x.id === older.json.id);
    check("GET /api/archive?all=1 shows it, marked unverified", withAll.status === 200 && !!oldRow && oldRow.replayVerified === false, `status ${withAll.status}`);
    const byC = await request("GET", `/api/archive?model=${C}&limit=50`);
    const cItems = ((byC.json.items ?? []) as { id: string }[]).filter((x) => mine.has(x.id));
    check(`GET /api/archive?model=${C} filters by model`, byC.status === 200 && cItems.length === 1 && cItems[0].id === b.json.id, `${cItems.length} of ours`);
    const p1 = await request("GET", "/api/archive?limit=1");
    const p2 = p1.json.next ? await request("GET", `/api/archive?limit=1&before=${encodeURIComponent(String(p1.json.next))}`) : null;
    const id1 = (p1.json.items as { id: string }[] | undefined)?.[0]?.id, id2 = (p2?.json.items as { id: string }[] | undefined)?.[0]?.id;
    check("GET /api/archive pages with a cursor", !!id1 && !!id2 && id1 !== id2);
    const badCursor = await request("GET", "/api/archive?before=x%27%29%3Bdrop");
    check("GET /api/archive rejects a malformed cursor", badCursor.status === 400, `status ${badCursor.status}`);

    // ── Read: one session, for replay ──
    const one = await request("GET", `/api/archive/${b.json.id}`);
    const entry = one.json as { session?: ArchiveSession; engineVersion?: number | null; replayVerified?: boolean };
    const got = entry.session;
    check("GET /api/archive/<id> returns the session with its engine version", one.status === 200 && !!got && entry.engineVersion === ENGINE_VERSION && entry.replayVerified === true, `status ${one.status}`);
    check("fetched session is valid and identical to the upload, event for event", !!got && validateSession(got).ok && got.islands.length === 2 && got.islands.every((i, k) => sameEvents(i.events, s2.islands[k].events) && sameEvents(i.assignment, s2.islands[k].assignment)));
    check("fetched session has the upload's session id (same content, same key order)", !!got && (await sessionId(got)) === (await sessionId(s2)));
    check("fetched session replays exactly (what startReplay needs)", !!got && got.islands.every((i) => replayLog(i.events).exact));
    const missing = await request("GET", "/api/archive/00000000-0000-4000-8000-000000000000");
    check("GET /api/archive/<unknown id> returns 404", missing.status === 404, `status ${missing.status}`);

    // ── Read: aggregates ──
    const ag = await request("GET", "/api/archive/aggregates");
    const live = ag.json as unknown as ArchiveAggregates;
    const livePair = live.pairs?.find((p) => [p.a, p.b].sort().join() === [A, B].sort().join());
    check("GET /api/archive/aggregates shows A versus B and per-model totals", ag.status === 200 && live.metricsVersion === METRICS_VERSION && live.profileVersion === PROFILE_VERSION && !!livePair && livePair.sessions >= 3 && live.models.some((m) => m.model === A && m.sessions >= 3), `status ${ag.status}, ${live.sessions} sessions, pairs ${live.pairs?.length ?? 0}`);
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
