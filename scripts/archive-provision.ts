// Provisions the global archive. Every step is safe to run again.
//   1. Finds or creates the Supabase project `thebattleroyale` (eu-central-1).
//   2. Waits until it is healthy and applies supabase/migrations/*.sql in order
//      (the SQL is idempotent), then checks that RLS is on.
//   3. Finds (or, with a token, creates) a secret API key for the server, and
//      checks that the public (publishable/anon) key cannot write or read.
//   4. Sets SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ARCHIVE_IP_SALT on Vercel
//      for Production and Preview as sensitive variables (the salt only if missing).
//
//   npx tsx scripts/archive-provision.ts [--skip-vercel] [--org <slug>]
//
// Supabase credentials, in order:
//   - SUPABASE_ACCESS_TOKEN in the environment: Management API over HTTPS.
//   - otherwise the Supabase CLI's stored session from `npx supabase@latest login`:
//     every call goes through `npx supabase@latest …` (orgs list, projects
//     list/create/api-keys, db query --remote).
// Never prints, logs or writes a token, key or password: output is names and
// statuses, and CLI output that can hold keys is parsed in memory and dropped.
// The database password is generated, used once to create the project and not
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
const ORG = arg("org") ?? process.env.SUPABASE_ORG_SLUG;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fail(msg: string, code = 1): never {
  console.error(`FAIL  ${msg}`);
  process.exit(code);
}

/** Removes anything key-shaped from text we are about to print (CLI/API error lines). */
function redact(text: string): string {
  return text
    .replace(/sb_(secret|publishable)_[A-Za-z0-9_-]+/g, "sb_$1_[redacted]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]")
    .replace(/sbp_[A-Za-z0-9]+/g, "sbp_[redacted]")
    .slice(0, 300);
}

interface Project { ref: string; name: string; region: string; status: string }
interface ApiKey { api_key?: string; type?: string | null; name: string }
interface Org { slug: string; name: string }

/** The operations provisioning needs, over the Management API or the CLI. */
interface Supabase {
  label: string;
  orgs(): Promise<Org[]>;
  projects(): Promise<Project[]>;
  createProject(org: string, dbPass: string): Promise<Project | null>;
  healthy(ref: string): Promise<boolean>;
  sql(ref: string, query: string, readOnly: boolean): Promise<unknown[]>;
  apiKeys(ref: string): Promise<ApiKey[]>;
  /** null when the backend cannot create keys. */
  createSecretKey(ref: string): Promise<ApiKey | null>;
}

// ───────── Management API (SUPABASE_ACCESS_TOKEN) ─────────

function httpBackend(token: string): Supabase {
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
      data = { message: text };
    }
    return { status: res.status, data: data as T };
  }
  const msg = (d: unknown) => (d && typeof d === "object" && "message" in d ? redact(String((d as { message: unknown }).message)) : "");
  const ok = (s: number) => s === 200 || s === 201;
  return {
    label: "Management API (SUPABASE_ACCESS_TOKEN)",
    async orgs() {
      const r = await api<Org[]>("GET", "/v1/organizations");
      if (!ok(r.status)) fail(`list organizations: HTTP ${r.status} ${msg(r.data)}`);
      return r.data;
    },
    async projects() {
      const r = await api<Project[]>("GET", "/v1/projects");
      if (!ok(r.status)) fail(`list projects: HTTP ${r.status} ${msg(r.data)}`);
      return r.data;
    },
    async createProject(org, dbPass) {
      const r = await api<Project>("POST", "/v1/projects", { name: PROJECT_NAME, organization_slug: org, region: REGION, db_pass: dbPass, data_api_revoke_default_privileges: true });
      if (!ok(r.status)) fail(`create project in org ${org}: HTTP ${r.status} ${msg(r.data)}`, 3);
      return r.data;
    },
    async healthy(ref) {
      const p = await api<Project>("GET", `/v1/projects/${ref}`);
      if (p.status === 200 && ["INIT_FAILED", "REMOVED", "INACTIVE"].includes(p.data.status)) fail(`project status ${p.data.status}`);
      if (p.status !== 200 || p.data.status !== "ACTIVE_HEALTHY") return false;
      const h = await api<{ healthy: boolean }[]>("GET", `/v1/projects/${ref}/health?services=db,rest`);
      return h.status === 200 && h.data.every((s) => s.healthy);
    },
    async sql(ref, query, readOnly) {
      const r = await api<unknown[]>("POST", `/v1/projects/${ref}/database/query`, { query, read_only: readOnly });
      if (!ok(r.status)) fail(`SQL: HTTP ${r.status} ${msg(r.data)}`);
      return Array.isArray(r.data) ? r.data : [];
    },
    async apiKeys(ref) {
      const r = await api<ApiKey[]>("GET", `/v1/projects/${ref}/api-keys?reveal=true`);
      if (!ok(r.status)) fail(`list API keys: HTTP ${r.status}`);
      return r.data;
    },
    async createSecretKey(ref) {
      const r = await api<ApiKey>("POST", `/v1/projects/${ref}/api-keys?reveal=true`, { type: "secret", name: SERVER_KEY_NAME, description: "POST /api/archive on Vercel" });
      return ok(r.status) && r.data.api_key ? r.data : null;
    },
  };
}

// ───────── Supabase CLI (stored `supabase login` session) ─────────

function cli(args: string[], opts: { secret?: boolean } = {}): { status: number; stdout: string; stderr: string } {
  const r = spawnSync("npx", ["--yes", "supabase@latest", ...args, "--agent", "no"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  const status = r.status ?? 1;
  // Keys can only be in stdout of `projects api-keys --reveal`; stderr is redacted anyway.
  return { status, stdout: r.stdout ?? "", stderr: opts.secret ? "" : redact((r.stderr ?? "").replace(/npm notice[^\n]*\n?/g, "").trim()) };
}

/** First JSON value in CLI output (it may print notices around it). */
function parseJson<T>(out: string, what: string): T {
  const start = out.search(/[[{]/);
  if (start < 0) fail(`${what}: no JSON in CLI output`);
  try {
    return JSON.parse(out.slice(start)) as T;
  } catch {
    const end = Math.max(out.lastIndexOf("]"), out.lastIndexOf("}"));
    try {
      return JSON.parse(out.slice(start, end + 1)) as T;
    } catch {
      fail(`${what}: could not parse CLI JSON output`);
    }
  }
}

function cliBackend(): Supabase {
  const run = (args: string[], what: string) => {
    const r = cli(args);
    if (r.status !== 0) fail(`${what}: supabase CLI exit ${r.status} ${r.stderr}`);
    return r.stdout;
  };
  const toProject = (p: Record<string, unknown>): Project => ({
    ref: String(p.ref ?? p.id ?? ""),
    name: String(p.name ?? ""),
    region: String(p.region ?? ""),
    status: String(p.status ?? ""),
  });
  const list = () => parseJson<Record<string, unknown>[]>(run(["projects", "list", "-o", "json"], "projects list"), "projects list").map(toProject);
  return {
    label: "Supabase CLI (stored login session)",
    async orgs() {
      const rows = parseJson<Record<string, unknown>[]>(run(["orgs", "list", "-o", "json"], "orgs list"), "orgs list");
      return rows.map((o) => ({ slug: String(o.slug ?? o.id ?? ""), name: String(o.name ?? "") }));
    },
    async projects() {
      return list();
    },
    async createProject(org, dbPass) {
      const r = cli(["projects", "create", PROJECT_NAME, "--org-id", org, "--region", REGION, "--db-password", dbPass, "--yes", "-o", "json"]);
      if (r.status !== 0) fail(`create project in org ${org}: supabase CLI exit ${r.status} ${r.stderr}`, 3);
      return list().find((p) => p.name === PROJECT_NAME) ?? null;
    },
    async healthy(ref) {
      const p = list().find((x) => x.ref === ref);
      if (p && ["INIT_FAILED", "REMOVED", "INACTIVE"].includes(p.status)) fail(`project status ${p.status}`);
      if (!p || p.status !== "ACTIVE_HEALTHY") return false;
      // The database answers queries once it is really up.
      return cli(["db", "query", `--remote=${ref}`, "--read-only", "select 1"]).status === 0;
    },
    async sql(ref, query, readOnly) {
      if (readOnly) {
        const out = run(["db", "query", `--remote=${ref}`, "--read-only", "--output-format", "json", query], "SQL query");
        const parsed = parseJson<unknown>(out, "SQL query");
        if (Array.isArray(parsed)) return parsed;
        const rows = (parsed as { rows?: unknown[]; data?: unknown[] }).rows ?? (parsed as { data?: unknown[] }).data;
        return Array.isArray(rows) ? rows : [];
      }
      // Migrations: pass the file path so the SQL never sits in argv.
      run(["db", "query", `--remote=${ref}`, "--file", query, "--yes"], "SQL migration");
      return [];
    },
    async apiKeys(ref) {
      const r = cli(["projects", "api-keys", `--remote=${ref}`, "--reveal", "-o", "json"], { secret: true });
      if (r.status !== 0) fail(`projects api-keys: supabase CLI exit ${r.status}`);
      return parseJson<ApiKey[]>(r.stdout, "projects api-keys");
    },
    async createSecretKey() {
      return null;
    },
  };
}

async function backend(): Promise<Supabase> {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (token) return httpBackend(token);
  const r = cli(["projects", "list", "-o", "json"]);
  if (r.status !== 0) fail("no Supabase credential: SUPABASE_ACCESS_TOKEN is unset and the Supabase CLI has no login session (run `npx supabase@latest login`). Nothing done.", 2);
  return cliBackend();
}

// ───────── Steps ─────────

async function findOrCreateProject(sb: Supabase): Promise<Project> {
  const existing = (await sb.projects()).find((p) => p.name === PROJECT_NAME);
  if (existing) {
    console.log(`ok    project ${PROJECT_NAME} exists (ref ${existing.ref}, ${existing.region}, ${existing.status})`);
    return existing;
  }
  const orgs = await sb.orgs();
  const org = ORG ? orgs.find((o) => o.slug === ORG) : orgs.length === 1 ? orgs[0] : undefined;
  if (!org) fail(`pick an organization with --org <slug> or SUPABASE_ORG_SLUG: ${orgs.map((o) => o.slug).join(", ") || "(none)"}`);
  const created = await sb.createProject(org.slug, randomBytes(32).toString("base64url"));
  if (!created?.ref) fail("project created but not found in the project list");
  console.log(`ok    project ${PROJECT_NAME} created (ref ${created.ref}, ${REGION}, org ${org.slug})`);
  return created;
}

async function waitHealthy(sb: Supabase, ref: string) {
  for (let i = 0; i < 90; i++) {
    if (await sb.healthy(ref)) return console.log("ok    project healthy");
    await sleep(10_000);
  }
  fail("project not healthy after 15 minutes");
}

async function applyMigrations(sb: Supabase, ref: string, viaFile: boolean) {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const path = join(MIGRATIONS, f);
    await sb.sql(ref, viaFile ? path : readFileSync(path, "utf8"), false);
    console.log(`ok    migration ${f} applied`);
  }
  const rows = (await sb.sql(ref, "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('archive_sessions','archive_submissions') order by relname", true)) as { relname: string; relrowsecurity: boolean | string }[];
  const on = (v: boolean | string) => v === true || v === "t" || v === "true";
  const rls = rows.map((r) => `${r.relname} rls=${on(r.relrowsecurity) ? "on" : "OFF"}`).join(", ");
  if (rows.length !== 2 || !rows.every((r) => on(r.relrowsecurity))) fail(`RLS check: ${rls || "tables not found"}`);
  console.log(`ok    ${rls}`);
}

async function keys(sb: Supabase, ref: string): Promise<{ server: string; pub: string }> {
  const list = await sb.apiKeys(ref);
  let server = list.find((k) => k.type === "secret" && k.name === SERVER_KEY_NAME);
  if (server) console.log(`ok    secret key ${SERVER_KEY_NAME} exists`);
  else {
    const created = await sb.createSecretKey(ref);
    if (created) {
      server = created;
      console.log(`ok    secret key ${SERVER_KEY_NAME} created`);
    } else {
      server = list.find((k) => k.type === "secret") ?? list.find((k) => k.type === "legacy" && k.name === "service_role");
      if (server) console.log(`ok    using the project's existing ${server.type} key "${server.name}" (create "${SERVER_KEY_NAME}" in the dashboard to rotate it on its own)`);
    }
  }
  const pub = list.find((k) => k.type === "publishable") ?? list.find((k) => k.type === "legacy" && k.name === "anon");
  if (!server?.api_key) fail("no server key available");
  if (!pub?.api_key) fail("no publishable/anon key found");
  return { server: server.api_key, pub: pub.api_key };
}

const keyHeaders = (k: string): Record<string, string> => (k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` });

async function checkAccess(url: string, k: { server: string; pub: string }) {
  const rest = `${url}/rest/v1`;
  const json = { "Content-Type": "application/json", Prefer: "return=minimal" };
  const tries: [string, () => Promise<Response>][] = [
    ["public key insert into archive_sessions", () => fetch(`${rest}/archive_sessions`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ schema_version: 1, seed: "x", models: ["x"], island_count: 1, config: {}, assignment: [], events: [], content_hash: `anon-check-${Date.now()}`, size_bytes: 1 }) })],
    ["public key insert into archive_submissions", () => fetch(`${rest}/archive_submissions`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ ip_hash: "anon-check" }) })],
    ["public key call archive_insert_session", () => fetch(`${rest}/rpc/archive_insert_session`, { method: "POST", headers: { ...keyHeaders(k.pub), ...json }, body: JSON.stringify({ p_ip_hash: "anon-check", p_row: {}, p_per_hour: 99, p_per_day: 99 }) })],
    ["public key read archive_submissions", () => fetch(`${rest}/archive_submissions?select=ip_hash&limit=1`, { headers: keyHeaders(k.pub) })],
  ];
  for (const [label, req] of tries) {
    const r = await req();
    await r.text();
    if (r.ok) fail(`${label} succeeded (HTTP ${r.status}); RLS or grants are wrong`);
    console.log(`ok    ${label} rejected (HTTP ${r.status})`);
  }
  const s = await fetch(`${rest}/archive_sessions?select=id&limit=1`, { headers: keyHeaders(k.server) });
  await s.text();
  if (!s.ok) fail(`server key read archive_sessions: HTTP ${s.status}`);
  console.log(`ok    server key can read archive_sessions (HTTP ${s.status})`);
}

// ───────── Vercel ─────────

function vercel(args: string[], input?: string): { status: number; stdout: string } {
  const r = spawnSync("npx", ["--yes", "vercel@latest", ...args], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  return { status: r.status ?? 1, stdout: r.stdout ?? "" };
}

/** Names and targets only: values in the JSON are dropped right after parsing. */
function vercelEnvTargets(): Map<string, Set<string>> {
  const r = vercel(["env", "ls", "--json"]);
  if (r.status !== 0) fail("vercel env ls failed (is the CLI logged in and the project linked?)");
  const parsed = parseJson<{ envs?: { key: string; target?: string[] | string }[] }>(r.stdout, "vercel env ls");
  const out = new Map<string, Set<string>>();
  for (const e of parsed.envs ?? []) {
    const t = Array.isArray(e.target) ? e.target : e.target ? [e.target] : [];
    const set = out.get(e.key) ?? new Set<string>();
    t.forEach((x) => set.add(x));
    out.set(e.key, set);
  }
  return out;
}

/** The value goes to the CLI through stdin, never argv or output. */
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
  const sb = await backend();
  console.log(`using ${sb.label}`);
  const project = await findOrCreateProject(sb);
  await waitHealthy(sb, project.ref);
  await applyMigrations(sb, project.ref, sb.label.startsWith("Supabase CLI"));
  const url = `https://${project.ref}.supabase.co`;
  const k = await keys(sb, project.ref);
  await checkAccess(url, k);
  if (SKIP_VERCEL) return console.log("skip  vercel env (--skip-vercel)");
  setVercelEnv("SUPABASE_URL", url, true);
  setVercelEnv("SUPABASE_SERVICE_ROLE_KEY", k.server, true);
  setVercelEnv("ARCHIVE_IP_SALT", randomBytes(32).toString("hex"), false);
  console.log("done");
})().catch((e) => fail(`unexpected error: ${e instanceof Error ? e.name : "unknown"}`));
