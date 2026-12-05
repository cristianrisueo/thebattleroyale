// Session format shared by the global archive (POST /api/archive), the local
// history and JSON export/import. One session = one or two islands that share
// the seed. Pure TypeScript: no React, DOM or Node APIs, so the server and the
// browser run the same validator.

import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { ROSTER } from "@/config/roster";
import { MODEL_BY_ID } from "@/config/models";
import { GAME } from "@/config/game";

export const SESSION_FORMAT = "br-session";
export const SESSION_SCHEMA_VERSION = 1;

/** Limits the server enforces. Raw body is capped below Vercel's 4.5 MB request limit. */
export const LIMITS = {
  /** Request body as sent (gzip or plain JSON). */
  maxBodyBytes: 4_000_000,
  /** JSON after gunzip. */
  maxJsonBytes: 24_000_000,
  maxEventsPerIsland: 60_000,
  maxStringChars: 4_000,
  maxModels: 4,
  /** Match clock can overrun MATCH_MS by the final collar tick; allow a minute. */
  maxDurationMs: GAME.MATCH_MS + 60_000,
} as const;

export interface SessionConfig {
  /** Catalog model ids (src/config/models.ts), 1 to 4, distinct. */
  models: string[];
  /** Version of src/config/profiles.ts used to read the match, or null. */
  profileVersion: number | null;
}

export interface SessionIsland {
  /** Every student's model on this island. */
  assignment: Record<StudentId, string>;
  /** The full event log, match_start first and match_end last. */
  events: GameEvent[];
}

/** Who decided the turns: counts by decision source (src/lab/selectors.ts `decisionSource`). */
export interface QualityCounts {
  decisions: number;
  /** Turns the model decided (`outcome: "ok"`). */
  model: number;
  /** Heuristic turns: bot students, interim moves, fallbacks. */
  backup: number;
  /** Zone rescues (`zone_override`). */
  rescue: number;
  refusals: number;
  /** model / decisions, 0 when there are no decisions. */
  modelShare: number;
}

/** Data quality, derived from the logs. Always recomputed on save and import, never trusted. */
export interface SessionQuality {
  total: QualityCounts;
  /** Per island, in island order. */
  islands: QualityCounts[];
  /** Per model id, across islands (decisions of the students that model played). */
  models: Record<string, QualityCounts>;
}

export interface ArchiveSession {
  format: typeof SESSION_FORMAT;
  schemaVersion: typeof SESSION_SCHEMA_VERSION;
  seed: string;
  config: SessionConfig;
  /** One island with 1 or 2 models, two with 3 or 4. */
  islands: SessionIsland[];
  /**
   * False for a session stopped before the end (Stop match): kept in the local
   * history only, never archived. Absent means complete.
   */
  complete?: boolean;
  /** When the session was saved, ISO 8601. Informational; the archive keeps its own time. */
  createdAt?: string;
  /**
   * Engine version that recorded the logs (src/archive/engine-version.ts). A
   * replay is exact only on the same engine version; null when unknown.
   */
  engineVersion?: number | null;
  /** Derived (src/archive/format.ts). The archive drops it and recomputes. */
  quality?: SessionQuality;
}

export interface ValidateOptions {
  /** Accept `complete: false` sessions (local history and import). The archive never does. */
  allowIncomplete?: boolean;
}

export type ValidationResult = { ok: true; session: ArchiveSession } | { ok: false; errors: string[] };

const STUDENT_IDS: readonly StudentId[] = ROSTER.map((r) => r.id);
const STUDENTS = new Set<string>(STUDENT_IDS);
export const CLASS_SIZE = STUDENT_IDS.length;

// Strings that look like provider or Supabase credentials. A session must never carry one.
const KEY_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{16,}/,
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/,
  /\bAIza[0-9A-Za-z_-]{30,}/,
  /\bxai-[A-Za-z0-9]{32,}/,
  /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{16,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./,
];

type Field = "id" | "id?" | "str" | "str?" | "num" | "num?" | "bool" | "bool?" | "obj" | "arr";

// Minimal required shape per known event type (docs/EVENTS.md). Extra fields are
// allowed so engine additions stay backward compatible; unknown event types only
// get the base checks for the same reason.
const EVENT_FIELDS: Record<string, Record<string, Field>> = {
  match_start: { seed: "str", aiEnabled: "bool", weapons: "obj", departureOrder: "arr" },
  depart: { id: "id", weapon: "str" },
  decision: { id: "id", trigger: "str", action: "str", thought: "str", targetId: "id?", sector: "str?", message: "str?", accept: "bool?", outcome: "str", source: "str", latencyMs: "num?", costUsd: "num?", detail: "str?" },
  refusal: { id: "id", model: "str", detail: "str?" },
  spotted: { id: "id", targetId: "id", distance: "num" },
  attack: { id: "id", targetId: "id", weapon: "str", hit: "bool", damage: "num", distance: "num", targetHp: "num" },
  stun: { id: "id", targetId: "id", seconds: "num" },
  death: { id: "id", cause: "str", killerId: "id?", weapon: "str?", sector: "str", x: "num", y: "num" },
  say: { id: "id", targetId: "id", text: "str" },
  alliance_proposed: { id: "id", targetId: "id" },
  alliance_formed: { id: "id", targetId: "id" },
  alliance_declined: { id: "id", targetId: "id" },
  betrayal: { id: "id", targetId: "id" },
  pickup: { id: "id", weapon: "str", dropped: "str", fromId: "id" },
  hide: { id: "id", hiding: "bool" },
  zone_announced: { sectors: "arr", activatesAt: "num", reason: "str" },
  zone_active: { sectors: "arr" },
  collar: { id: "id", state: "str", sector: "str" },
  announcement: { text: "str", speaker: "str", source: "str", dead: "arr", sectors: "arr" },
  match_end: { reason: "str", durationMs: "num" },
};

/** Events whose `id` is the student acting: a dead student cannot emit them later. */
const ACTOR_EVENTS = new Set(["decision", "spotted", "attack", "stun", "say", "alliance_proposed", "alliance_formed", "alliance_declined", "betrayal", "pickup", "hide", "depart"]);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

class Errors {
  list: string[] = [];
  add(msg: string) {
    if (this.list.length < 20) this.list.push(msg);
  }
  get full() {
    return this.list.length >= 20;
  }
}

function checkField(v: unknown, kind: Field): boolean {
  const optional = kind.endsWith("?");
  if (v === undefined) return optional;
  switch (kind.replace("?", "")) {
    case "id": return typeof v === "string" && STUDENTS.has(v);
    case "str": return typeof v === "string";
    case "num": return typeof v === "number" && Number.isFinite(v);
    case "bool": return typeof v === "boolean";
    case "obj": return isObj(v);
    case "arr": return Array.isArray(v);
  }
  return false;
}

/** Walks every string in the value: length cap and credential scan. */
function scanStrings(v: unknown, where: string, err: Errors, depth = 0): void {
  if (err.full) return;
  if (depth > 8) return err.add(`${where}: nested too deep`);
  if (typeof v === "string") {
    if (v.length > LIMITS.maxStringChars) err.add(`${where}: string longer than ${LIMITS.maxStringChars} characters`);
    else if (KEY_PATTERNS.some((p) => p.test(v))) err.add(`${where}: contains what looks like an API key`);
    return;
  }
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length && !err.full; i++) scanStrings(v[i], where, err, depth + 1);
    return;
  }
  if (isObj(v)) for (const k in v) scanStrings(v[k], where, err, depth + 1);
}

function sameIdSet(ids: unknown[], where: string, err: Errors) {
  if (ids.length !== CLASS_SIZE || new Set(ids).size !== CLASS_SIZE || !ids.every((x) => typeof x === "string" && STUDENTS.has(x))) {
    err.add(`${where}: must list each of the ${CLASS_SIZE} students exactly once`);
  }
}

function validateAssignment(a: unknown, models: string[], where: string, err: Errors): a is Record<string, string> {
  if (!isObj(a)) return err.add(`${where}: must be an object`), false;
  sameIdSet(Object.keys(a), where, err);
  const counts = new Map(models.map((m) => [m, 0]));
  for (const [id, m] of Object.entries(a)) {
    if (typeof m !== "string" || !counts.has(m)) return err.add(`${where}.${id}: model not in config.models`), false;
    counts.set(m, counts.get(m)! + 1);
  }
  const n = [...counts.values()];
  if (Math.min(...n) === 0) err.add(`${where}: every model must play at least one student`);
  if (Math.max(...n) - Math.min(...n) > 1) err.add(`${where}: unbalanced (${n.join("/")}); students must be split as evenly as possible`);
  return true;
}

function validateEvents(events: unknown, seed: string, assignment: Record<string, string> | null, profileVersion: number | null, complete: boolean, where: string, err: Errors) {
  if (!Array.isArray(events) || events.length < (complete ? 2 : 1)) return err.add(`${where}: must be an array with match_start${complete ? " and match_end" : ""}`);
  if (events.length > LIMITS.maxEventsPerIsland) return err.add(`${where}: more than ${LIMITS.maxEventsPerIsland} events`);

  const departed = new Set<string>();
  const deadAt = new Map<string, number>();
  let lastT = 0;
  for (let i = 0; i < events.length && !err.full; i++) {
    const e = events[i];
    const at = `${where}[${i}]`;
    if (!isObj(e) || typeof e.type !== "string") { err.add(`${at}: not an event`); continue; }
    if (e.seq !== i) err.add(`${at}: seq must be ${i}`);
    if (!isInt(e.t) || e.t < 0) { err.add(`${at}: t must be a non-negative integer`); continue; }
    if (e.t < lastT) err.add(`${at}: time goes backwards`);
    lastT = e.t;
    if ((e.type === "match_start") !== (i === 0)) err.add(`${at}: match_start must be the first event and only the first`);
    // An incomplete (stopped) log just has no match_end.
    if (e.type === "match_end" ? i !== events.length - 1 : complete && i === events.length - 1) err.add(`${at}: match_end must be the last event and only the last`);

    const fields = EVENT_FIELDS[e.type];
    if (fields) for (const [k, kind] of Object.entries(fields)) if (!checkField(e[k], kind)) err.add(`${at} (${e.type}): bad or missing "${k}"`);

    const id = typeof e.id === "string" ? e.id : null;
    if (id && ACTOR_EVENTS.has(e.type) && deadAt.has(id) && e.t > deadAt.get(id)!) err.add(`${at}: ${id} acts after dying`);
    if (e.type === "depart" && id) {
      if (departed.has(id)) err.add(`${at}: ${id} departs twice`);
      departed.add(id);
    }
    if (e.type === "death" && id) {
      if (deadAt.has(id)) err.add(`${at}: ${id} dies twice`);
      deadAt.set(id, e.t);
    }
    if (e.type === "match_start") {
      if (e.seed !== seed) err.add(`${at}: seed differs from the session seed`);
      if (isObj(e.weapons)) sameIdSet(Object.keys(e.weapons), `${at}.weapons`, err);
      if (Array.isArray(e.departureOrder)) sameIdSet(e.departureOrder, `${at}.departureOrder`, err);
      // Once the engine records the assignment in match_start, it must agree with the island's.
      if (isObj(e.assignment) && assignment) {
        for (const sid of STUDENT_IDS) if (e.assignment[sid] !== assignment[sid]) { err.add(`${at}.assignment: differs from the island assignment`); break; }
      }
      if (e.profileVersion !== undefined && e.profileVersion !== profileVersion) err.add(`${at}.profileVersion: differs from config.profileVersion`);
    }
    if (e.type === "match_end") {
      if (e.durationMs !== e.t) err.add(`${at}: durationMs must equal the final event time`);
      if (!isInt(e.durationMs) || e.durationMs > LIMITS.maxDurationMs) err.add(`${at}: implausible duration`);
      const dead = deadAt.size;
      if (e.reason === "winner") {
        if (typeof e.winnerId !== "string" || !STUDENTS.has(e.winnerId) || deadAt.has(e.winnerId)) err.add(`${at}: winner must be a living student`);
        if (dead !== CLASS_SIZE - 1) err.add(`${at}: a winner needs ${CLASS_SIZE - 1} deaths, found ${dead}`);
      } else if (e.reason === "collars" || e.reason === "all_dead") {
        if (e.winnerId !== null) err.add(`${at}: no winner expected for "${e.reason}"`);
        if (dead !== CLASS_SIZE) err.add(`${at}: "${e.reason}" needs ${CLASS_SIZE} deaths, found ${dead}`);
      } else err.add(`${at}: unknown end reason`);
    }
  }
  if (complete && departed.size !== CLASS_SIZE && !err.full) err.add(`${where}: ${departed.size} students departed, expected ${CLASS_SIZE}`);
}

/**
 * Validates an uploaded or imported session and returns a normalized copy that
 * keeps only the known top-level fields: `quality`, client-side metrics and
 * anything else are dropped (derived data is recomputed from the logs).
 * `complete: false` is kept only when false, and accepted only with
 * `allowIncomplete` (local history); the archive rejects it.
 */
export function validateSession(input: unknown, opts: ValidateOptions = {}): ValidationResult {
  const err = new Errors();
  if (!isObj(input)) return { ok: false, errors: ["body must be a JSON object"] };
  if (input.format !== SESSION_FORMAT) return { ok: false, errors: [`format must be "${SESSION_FORMAT}"`] };
  if (input.schemaVersion !== SESSION_SCHEMA_VERSION) return { ok: false, errors: [`unsupported schemaVersion (expected ${SESSION_SCHEMA_VERSION})`] };

  const seed = input.seed;
  if (typeof seed !== "string" || seed.length < 1 || seed.length > 128) err.add("seed must be a string of 1 to 128 characters");

  const config = input.config;
  let models: string[] = [];
  let profileVersion: number | null = null;
  if (!isObj(config)) err.add("config must be an object");
  else {
    if (!Array.isArray(config.models) || config.models.length < 1 || config.models.length > LIMITS.maxModels) err.add(`config.models must list 1 to ${LIMITS.maxModels} models`);
    else if (new Set(config.models).size !== config.models.length) err.add("config.models must be distinct");
    else if (!config.models.every((m) => typeof m === "string" && MODEL_BY_ID[m])) err.add("config.models: unknown model id");
    else models = config.models as string[];
    if (config.profileVersion !== null && !(isInt(config.profileVersion) && config.profileVersion >= 0)) err.add("config.profileVersion must be a non-negative integer or null");
    else profileVersion = config.profileVersion as number | null;
  }

  if (input.complete !== undefined && typeof input.complete !== "boolean") err.add("complete must be a boolean");
  const complete = input.complete !== false;
  if (!complete && !opts.allowIncomplete) err.add("incomplete session: stopped matches stay in the local history and are not archived");
  let engineVersion: number | null | undefined;
  if (input.engineVersion !== undefined) {
    if (input.engineVersion !== null && !(isInt(input.engineVersion) && input.engineVersion >= 0)) err.add("engineVersion must be a non-negative integer or null");
    else engineVersion = input.engineVersion as number | null;
  }
  let createdAt: string | undefined;
  if (input.createdAt !== undefined) {
    if (typeof input.createdAt !== "string" || input.createdAt.length > 40 || Number.isNaN(Date.parse(input.createdAt))) err.add("createdAt must be an ISO 8601 date");
    else createdAt = input.createdAt;
  }

  const islands = input.islands;
  const expectedIslands = models.length >= 3 ? 2 : 1;
  if (!Array.isArray(islands)) err.add("islands must be an array");
  else if (models.length && islands.length !== expectedIslands) err.add(`islands: ${models.length} model(s) play ${expectedIslands} island(s), got ${islands.length}`);
  if (err.list.length) return { ok: false, errors: err.list };

  const isl = islands as unknown[];
  const assignments: (Record<string, string> | null)[] = [];
  isl.forEach((island, i) => {
    const where = `islands[${i}]`;
    if (!isObj(island)) return err.add(`${where}: must be an object`);
    const a = validateAssignment(island.assignment, models, `${where}.assignment`, err) ? (island.assignment as Record<string, string>) : null;
    assignments.push(a);
    validateEvents(island.events, seed as string, a, profileVersion, complete, `${where}.events`, err);
    scanStrings(island.events, `${where}.events`, err);
  });
  // Island 2 rotates the assignment: no student keeps their model.
  if (assignments.length === 2 && assignments[0] && assignments[1]) {
    const [a, b] = assignments;
    if (STUDENT_IDS.some((id) => a[id] === b[id])) err.add("islands: on island 2 every student must play a different model than on island 1");
  }
  scanStrings(seed, "session", err);
  if (err.list.length) return { ok: false, errors: err.list };

  return {
    ok: true,
    session: {
      format: SESSION_FORMAT,
      schemaVersion: SESSION_SCHEMA_VERSION,
      seed: seed as string,
      config: { models, profileVersion },
      islands: isl.map((island) => {
        const o = island as Record<string, unknown>;
        return { assignment: o.assignment as Record<StudentId, string>, events: o.events as GameEvent[] };
      }),
      ...(complete ? {} : { complete: false }),
      ...(createdAt ? { createdAt } : {}),
      ...(engineVersion !== undefined ? { engineVersion } : {}),
    },
  };
}
