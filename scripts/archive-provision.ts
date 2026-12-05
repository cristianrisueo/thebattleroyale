// Provisions the global archive. Every step is safe to run again.
//   1. Finds or creates the Supabase project `thebattleroyale` (eu-central-1).
//   2. Waits until it is healthy and applies supabase/migrations/*.sql in order
//      (the SQL is idempotent) through the Management API.
//   3. Finds or creates a secret API key for the server, and checks that the
//      public (publishable/anon) key cannot write or read the archive.
//   4. Sets SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ARCHIVE_IP_SALT on Vercel
//      for Production and Preview as sensitive variables (the salt only if missing).
//
//   SUPABASE_ACCESS_TOKEN=… npx tsx scripts/archive-provision.ts [--skip-vercel] [--org <slug>]
//
// Reads the Supabase personal access token from SUPABASE_ACCESS_TOKEN. Never
// prints, logs or writes a token, key or password: output is names and statuses.
// The database password is generated, sent once to create the project, and not
// kept anywhere (nothing here needs it; reset it in the dashboard if ever needed).
// Vercel uses the logged-in CLI (`npx vercel@latest`) and the linked project.

import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const API = "https://api.supabase.com";
const PROJECT_NAME = "thebattleroyale";
const REGION = "eu-central-1";
const SERVER_KEY_NAME = "vercel_archive_api";
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const SKIP_VERCEL = process.argv.includes("--skip-vercel");

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error("SUPABASE_ACCESS_TOKEN is not set (Supabase personal access token). Nothing done.");
  process.exit(2);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 200) };
  }
  return { status: res.status, data: data as T };
}

/** Error text from the API without echoing request bodies (they may hold the password). */
const apiMessage = (d: unknown) => (d && typeof d === "object" && "message" in d ? String((d as { message: unknown }).message).slice(0, 300) : "");

function fail(msg: string, code = 1): never {
  console.error(`FAIL  ${msg}`);
  process.exit(code);
}

interface Project { id: string; ref: string; name: string; region: string; status: string; organization_slug?: string }
interface ApiKey { api_key?: string; id?: string; type?: "legacy" | "publishable" | "secret" | null; name: string }

async function findOrCreateProject(): Promise<Project> {
  const list = await api<Project[]>("GET", "/v1/projects");
  if (list.status !== 200) fail(`list projects: HTTP ${list.status} ${apiMessage(list.data)}`);
  const existing = list.data.find((p) => p.name === PROJECT_NAME);
  if (existing) {
    console.log(`ok    project ${PROJECT_NAME} exists (ref ${existing.ref}, ${existing.region}, ${existing.status})`);
    return existing;
  }

  const orgs = await api<{ slug: string; name: string }[]>("GET", "/v1/organizations");
  if (orgs.status !== 200) fail(`list organizations: HTTP ${orgs.status} ${apiMessage(orgs.data)}`);
  const wanted = arg("org") ?? process.env.SUPABASE_ORG_SLUG;
  const org = wanted ? orgs.data.find((o) => o.slug === wanted) : orgs.data.length === 1 ? orgs.data[0] : undefined;
  if (!org) fail(`pick an organization with --org <slug>: ${orgs.data.map((o) => o.slug).join(", ") || "(none)"}`);

  const created = await api<Project>("POST", "/v1/projects", {
    name: PROJECT_NAME,
    organization_slug: org.slug,
    region: REGION,
    db_pass: randomBytes(32).toString("base64url"),
    data_api_revoke_default_privileges: true,
  });
  if (created.status !== 201 && created.status !== 200) {
    // A plan's project limit lands here: report and stop.
    fail(`create project in org ${org.slug}: HTTP ${created.status} ${apiMessage(created.data)}`, 3);
  }
  console.log(`ok    project ${PROJECT_NAME} created (ref ${created.data.ref}, ${REGION}, org ${org.slug})`);
  return created.data;
}

async function waitHealthy(ref: string) {
  for (let i = 0; i < 90; i++) {
    const p = await api<Project>("GET", `/v1/projects/${ref}`);
    if (p.status === 200 && p.data.status === "ACTIVE_HEALTHY") {
      const h = await api<{ name: string; healthy: boolean }[]>("GET", `/v1/projects/${ref}/health?services=db,rest`);
      if (h.status === 200 && h.data.every((s) => s.healthy)) {
        console.log("ok    project healthy (db, rest)");
        return;
      }
    }
    if (p.status === 200 && ["INIT_FAILED", "REMOVED", "INACTIVE"].includes(p.data.status)) fail(`project status ${p.data.status}`);
    await sleep(10_000);
  }
  fail("project not healthy after 15 minutes");
}

async function applyMigrations(ref: string) {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const r = await api("POST", `/v1/projects/${ref}/database/query`, { query: readFileSync(join(MIGRATIONS, f), "utf8") });
    if (r.status !== 201 && r.status !== 200) fail(`migration ${f}: HTTP ${r.status} ${apiMessage(r.data)}`);
    console.log(`ok    migration ${f} applied`);
  }
  const q = await api<{ relname: string; relrowsecurity: boolean }[]>("POST", `/v1/projects/${ref}/database/query`, {
    query: "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('archive_sessions','archive_submissions') order by relname",
    read_only: true,
  });
  if (q.status !== 201 && q.status !== 200) fail(`RLS check: HTTP ${q.status}`);
  const rls = q.data.map((r) => `${r.relname} rls=${r.relrowsecurity ? "on" : "OFF"}`).join(", ");
  if (q.data.length !== 2 || !q.data.every((r) => r.relrowsecurity)) fail(`RLS check: ${rls}`);
  console.log(`ok    ${rls}`);
}

async function keys(ref: string): Promise<{ server: string; pub: string }> {
  const list = await api<ApiKey[]>("GET", `/v1/projects/${ref}/api-keys?reveal=true`);
  if (list.status !== 200) fail(`list API keys: HTTP ${list.status} ${apiMessage(list.data)}`);
  let server = list.data.find((k) => k.type === "secret" && k.name === SERVER_KEY_NAME);
  if (!server) {
    const c = await api<ApiKey>("POST", `/v1/projects/${ref}/api-keys?reveal=true`, { type: "secret", name: SERVER_KEY_NAME, description: "POST /api/archive on Vercel" });
    if ((c.status === 201 || c.status === 200) && c.data.api_key) {
      server = c.data;
      console.log(`ok    secret key ${SERVER_KEY_NAME} created`);
    } else {
      server = list.data.find((k) => k.type === "legacy" && k.name === "service_role");
      if (server) console.log(`warn  could not create a secret key (HTTP ${c.status}); using the legacy service_role key`);
    }
  } else console.log(`ok    secret key ${SERVER_KEY_NAME} exists`);
  const pub = list.data.find((k) => k.type === "publishable") ?? list.data.find((k) => k.type === "legacy" && k.name === "anon");
  if (!server?.api_key) fail("no server key available");
  if (!pub?.api_key) fail("no publishable/anon key found");
  return { server: server.api_key, pub: pub.api_key };
}

const keyHeaders = (k: string): Record<string, string> => (k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` });

async function checkAccess(url: string, k: { server: string; pub: string }) {
  const rest = `${url}/rest/v1`;
  const json = { "Content-Type": "application/json", Prefer: "return=minimal" };
  const tries: [string, Promise<Response>][] = [
    ["public key insert into archive_sessions", fetch(`${rest}/archive_sessions`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ schema_version: 1, seed: "x", models: ["x"], island_count: 1, config: {}, assignment: [], events: [], content_hash: `anon-check-${Date.now()}`, size_bytes: 1 }) })],
    ["public key insert into archive_submissions", fetch(`${rest}/archive_submissions`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ ip_hash: "anon-check" }) })],
    ["public key call archive_insert_session", fetch(`${rest}/rpc/archive_insert_session`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ p_ip_hash: "anon-check", p_row: {}, p_per_hour: 99, p_per_day: 99 }) })],
    ["public key read archive_submissions", fetch(`${rest}/archive_submissions?select=ip_hash&limit=1`, { headers: keyHeaders(k.pub) })],
  ];
  for (const [label, p] of tries) {
    const r = await p;
    await r.text();
    if (r.ok) fail(`${label} succeeded (HTTP ${r.status}); RLS or grants are wrong`);
    console.log(`ok    ${label} rejected (HTTP ${r.status})`);
  }
  const s = await fetch(`${rest}/archive_sessions?select=id&limit=1`, { headers: keyHeaders(k.server) });
  await s.text();
  if (!s.ok) fail(`server key read archive_sessions: HTTP ${s.status}`);
  console.log(`ok    server key can read archive_sessions (HTTP ${s.status})`);
}

function vercel(args: string[], input?: string): { status: number; stdout: string } {
  const r = spawnSync("npx", ["--yes", "vercel@latest", ...args], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  return { status: r.status ?? 1, stdout: r.stdout ?? "" };
}

/** Names and targets only: values in the JSON are dropped right after parsing. */
function vercelEnvTargets(): Map<string, Set<string>> {
  const r = vercel(["env", "ls", "--json"]);
  if (r.status !== 0) fail("vercel env ls failed (is the CLI logged in and the project linked?)");
  const start = r.stdout.indexOf("{");
  const parsed = JSON.parse(r.stdout.slice(start)) as { envs?: { key: string; target?: string[] | string }[] };
  const out = new Map<string, Set<string>>();
  for (const e of parsed.envs ?? []) {
    const t = Array.isArray(e.target) ? e.target : e.target ? [e.target] : [];
    const set = out.get(e.key) ?? new Set<string>();
    t.forEach((x) => set.add(x));
    out.set(e.key, set);
  }
  return out;
}

function setVercelEnv(name: string, value: string, overwrite: boolean) {
  const have = vercelEnvTargets().get(name) ?? new Set();
  for (const target of ["production", "preview"]) {
    if (have.has(target) && !overwrite) {
      console.log(`ok    vercel ${name} (${target}) already set, kept`);
      continue;
    }
    const r = vercel(["env", "add", name, "--environment", target, "--sensitive", "--yes", ...(have.has(target) ? ["--force"] : [])], value);
    if (r.status !== 0) fail(`vercel env add ${name} (${target}) failed`);
    console.log(`ok    vercel ${name} (${target}) ${have.has(target) ? "updated" : "added"} as sensitive`);
  }
}

(async () => {
  const project = await findOrCreateProject();
  await waitHealthy(project.ref);
  await applyMigrations(project.ref);
  const url = `https://${project.ref}.supabase.co`;
  const k = await keys(project.ref);
  await checkAccess(url, k);
  if (SKIP_VERCEL) return console.log("skip  vercel env (--skip-vercel)");
  setVercelEnv("SUPABASE_URL", url, true);
  setVercelEnv("SUPABASE_SERVICE_ROLE_KEY", k.server, true);
  setVercelEnv("ARCHIVE_IP_SALT", randomBytes(32).toString("hex"), false);
  console.log("done");
})().catch((e) => fail(`unexpected error: ${e instanceof Error ? e.name : "unknown"}`));
