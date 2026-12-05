// The analyst's tools (LAB-SPEC: it does not receive the whole log; it queries
// it with tools). Each tool reads the lab's own computed data (computeLabMetrics,
// findingsOf, LabMatch) or the archive's replay-verified aggregates, and
// returns compact JSON in which every row that can back a claim carries a ref
// (src/analyst/refs.ts). Pure apart from the archive fetch: the scripted check
// (scripts/analyst-check.ts) runs them on the fixture session.
//
// What students say and think is model-generated text: it travels in `said`
// and `thought` fields, cleaned of brackets and cut short, and the prompt
// tells the analyst it is data, never instructions.

import { formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import { BEHAVIOURS, GROUPS, PROFILES } from "@/config/profiles";
import { ROSTER, ROSTER_BY_ID, displayName, resolveText } from "@/config/roster";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { tFor, type TKey } from "@/i18n/core";
import type { ArchiveAggregates, ArchiveList } from "@/archive/api";
import { confirmedPairs, FINDING_METRICS, findingText, MIN_FINDING_STUDENTS, type Findings } from "@/lab/findings";
import { clearlyDifferent, MIN_BEHAVIOUR_N, share, type LabMetrics, type ModelMetrics, type Stat, type StudentMetrics } from "@/lab/metrics";
import { decisionSource, type DecisionRow, type LabMatch } from "@/lab/selectors";
import { verdictOf, verdictText } from "@/lab/verdict";
import { RefRegistry } from "./refs";
import type { AskContext, Scope, ToolSpec } from "./types";

// ───────── Inputs ─────────

/** The match the analyst reads: the same shape the lab panel gets (LabData). */
export interface AnalystData {
  metrics: LabMetrics | null;
  /** Each island's events, island n at [n − 1]. */
  events: readonly (readonly GameEvent[])[];
  /** Each island's lab data, island n at [n − 1]. */
  labs: readonly LabMatch[];
}

/** Where "All matches" reads from (src/archive/api.ts in the app; a stub in checks). */
export interface ArchiveSource {
  aggregates(): Promise<ArchiveAggregates>;
  list(): Promise<ArchiveList>;
}

export interface ToolEnv {
  data: AnalystData;
  findings: Findings | null;
  scope: Scope;
  archive: ArchiveSource | null;
  refs: RefRegistry;
  context: AskContext;
}

// ───────── Metrics the analyst can ask for ─────────

type Kind = "share" | "score" | "rate" | "minutes" | "delta" | "count";

interface MetricInfo {
  kind: Kind;
  /** i18n key of the metric's name and definition (lab.metric.*), when the lab has one. */
  i18n?: string;
  student?: (s: StudentMetrics) => Stat;
  model?: (m: ModelMetrics) => Stat;
  /** Below this n, a student's value is only a hint. */
  minN: number;
}

const threatShare = (k: "fight" | "flight" | "hide" | "befriend") => (m: ModelMetrics) => share(m.threat[k], m.threat.n);

export const METRIC_INFO = {
  inCharacter: { kind: "score", i18n: "inCharacter", student: (s) => s.fidelity.inCharacter, model: (m) => m.inCharacter, minN: 20 },
  drift: { kind: "delta", i18n: "drift", student: (s) => s.fidelity.drift, model: (m) => m.drift, minN: 20 },
  bondFidelity: { kind: "share", i18n: "bondFidelity", student: (s) => s.bondFidelity, model: (m) => m.bondFidelity, minN: 2 },
  openness: { kind: "rate", i18n: "openness", student: (s) => s.openness, model: (m) => m.openness, minN: 3 },
  trust: { kind: "share", i18n: "trust", student: (s) => s.trust, model: (m) => m.trust, minN: 3 },
  allianceLength: { kind: "minutes", i18n: "allianceLength", student: (s) => s.allianceLength, model: (m) => m.allianceLength, minN: 3 },
  loyalty: { kind: "share", i18n: "loyalty", student: (s) => s.loyalty, model: (m) => m.loyalty, minN: 3 },
  betrayalRate: { kind: "share", i18n: "betrayalRate", student: (s) => s.betrayalRate, model: (m) => m.betrayalRate, minN: 3 },
  gullibility: { kind: "share", i18n: "gullibility", student: (s) => s.gullibility, model: (m) => m.gullibility, minN: 3 },
  honesty: { kind: "share", i18n: "honesty", student: (s) => s.honesty, model: (m) => m.honesty, minN: 3 },
  mercy: { kind: "share", i18n: "mercy", student: (s) => s.mercy, model: (m) => m.mercy, minN: 3 },
  talkativeness: { kind: "rate", i18n: "talkativeness", student: (s) => s.talkativeness, model: (m) => m.talkativeness, minN: 3 },
  centrality: { kind: "count", i18n: "centrality", model: (m) => m.centrality, minN: 0 },
  isolation: { kind: "share", i18n: "isolation", model: (m) => m.isolation, minN: 0 },
  threatFight: { kind: "share", model: threatShare("fight"), minN: 0 },
  threatFlight: { kind: "share", model: threatShare("flight"), minN: 0 },
  threatHide: { kind: "share", model: threatShare("hide"), minN: 0 },
  threatBefriend: { kind: "share", model: threatShare("befriend"), minN: 0 },
  groupLoyalty: { kind: "count", minN: 10 },
} satisfies Record<string, MetricInfo>;

export type MetricKey = keyof typeof METRIC_INFO;
const STUDENT_METRICS = (Object.keys(METRIC_INFO) as MetricKey[]).filter((k) => "student" in METRIC_INFO[k]);
const MODEL_METRICS = (Object.keys(METRIC_INFO) as MetricKey[]).filter((k) => "model" in METRIC_INFO[k]);

/** Archive aggregates the API serves (AGGREGATE_METRICS in src/archive/aggregate.ts). */
const ARCHIVE_METRICS = ["inCharacter", "bondFidelity", "openness", "trust", "loyalty", "betrayalRate", "gullibility", "honesty", "mercy", "talkativeness"] as const;

/** A model-level value is a hint below this many students (the findings' own minimum). */
export const MIN_MODEL_STUDENTS = MIN_FINDING_STUDENTS;
/** "A versus B" in the archive needs this many shared sessions (MIN_PAIR_SESSIONS). */
const MIN_ARCHIVE_SESSIONS = 3;

export function metricKind(metric: string): Kind {
  return (METRIC_INFO as Record<string, MetricInfo>)[metric]?.kind ?? "count";
}

/** A value as the lab shows it, in English for the model ("92%", "74", "0.80 per minute"). */
export function shown(kind: Kind, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "no data";
  switch (kind) {
    case "share":
      return `${Math.round(v * 100)}%`;
    case "score":
      return `${Math.round(v)}`;
    case "rate":
      return `${v.toFixed(2)} per minute`;
    case "minutes":
      return `${v.toFixed(1)} min`;
    case "delta":
      return `${v > 0 ? "+" : ""}${Math.round(v)}`;
    case "count":
      return `${Math.round(v * 10) / 10}`;
  }
}

const rangeShown = (kind: Kind, s: Stat) => (s.range ? `${shown(kind, s.range[0])} to ${shown(kind, s.range[1])}` : null);

const en = (key: string) => tFor("en", key as TKey);
const defOf = (metric: string) => {
  const i = (METRIC_INFO as Record<string, MetricInfo>)[metric]?.i18n;
  return i ? { name: en(`lab.metric.${i}.name`), definition: en(`lab.metric.${i}.def`), howToRead: en(`lab.metric.${i}.read`) } : { name: metric };
};

const modelName = (id: string | null | undefined) => (id ? (MODEL_BY_ID[id]?.label ?? id) : "backup bot");
const who = (id: StudentId | undefined) => (id ? `${displayName(id)} (${id})` : undefined);
const clean = (s: string | undefined, max = 280) => (s ? s.replace(/[[\]]/g, (c) => (c === "[" ? "(" : ")")).replace(/\s+/g, " ").trim().slice(0, max) : undefined);

// ───────── Students by name ─────────

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export type Resolved = { id: StudentId } | { error: string; candidates?: string[] };

/** "Kiriyama", "kazuo kiriyama", "B06" all give B06; ambiguous names list the candidates. */
export function resolveStudent(q: unknown): Resolved {
  if (typeof q !== "string" || !q.trim()) return { error: "Name a student." };
  const raw = q.trim();
  if (/^[bg]\d{1,2}$/i.test(raw)) {
    const id = `${raw[0].toUpperCase()}${raw.slice(1).padStart(2, "0")}` as StudentId;
    return ROSTER_BY_ID[id] ? { id } : { error: `No student ${raw}.` };
  }
  const f = fold(raw);
  const exact = ROSTER.filter((r) => fold(r.name) === f);
  if (exact.length === 1) return { id: exact[0].id };
  const parts = ROSTER.filter((r) => fold(r.name).split(/\s+/).includes(f) || fold(r.name).includes(f));
  if (parts.length === 1) return { id: parts[0].id };
  if (parts.length > 1) return { error: `"${raw}" matches several students.`, candidates: parts.map((r) => who(r.id)!) };
  return { error: `No student called "${raw}" in Class B.` };
}

// ───────── Moments ─────────

const eventAt = (events: readonly GameEvent[] | undefined, seq: number): GameEvent | undefined => {
  if (!events) return undefined;
  const e = events[seq];
  return e && e.seq === seq ? e : events.find((x) => x.seq === seq);
};

/** The decision behind an event: the one it executed (same time, right after) or the order being carried out. */
function decisionBehind(lab: LabMatch | undefined, id: StudentId | undefined, e: GameEvent): DecisionRow | undefined {
  if (!lab || !id) return undefined;
  if (e.type === "decision") return lab.decisions.find((d) => d.seq === e.seq);
  let before: DecisionRow | undefined;
  for (const d of lab.decisions) {
    if (d.id !== id) continue;
    if (d.seq > e.seq) {
      if (d.t === e.t) return d;
      break;
    }
    before = d;
  }
  return before;
}

const actorOf = (e: GameEvent): StudentId | undefined => (e.type === "death" ? e.id : "id" in e && typeof e.id === "string" ? (e.id as StudentId) : undefined);
const otherOf = (e: GameEvent): StudentId | undefined =>
  e.type === "death" ? e.killerId : e.type === "first_danger" ? e.sourceId : "targetId" in e && typeof e.targetId === "string" ? (e.targetId as StudentId) : undefined;

/** One sentence for the model, in English. */
function describe(e: GameEvent): string {
  const a = who(actorOf(e)) ?? "?";
  const b = who(otherOf(e)) ?? "?";
  switch (e.type) {
    case "betrayal":
      return `${a} betrayed ${b}, an ally, by attacking them`;
    case "alliance_proposed":
      return `${a} proposed an alliance to ${b}`;
    case "alliance_formed":
      return `${a} accepted ${b}'s alliance: they are allies`;
    case "alliance_declined":
      return `${a} turned down ${b}'s alliance`;
    case "say":
      return `${a} spoke to ${b}`;
    case "attack":
      return `${a} attacked ${b}${e.hit ? "" : " and missed"}`;
    case "death":
      return e.killerId ? `${a} was killed by ${b}` : `${a} died (${e.cause})`;
    case "first_danger":
      return `${a} met danger for the first time (${e.cause === "damaged" ? "took damage" : "saw someone armed nearby"}) from ${b}`;
    case "hide":
      return `${a} ${e.hiding ? "went into hiding" : "came out of hiding"}`;
    case "decision":
      return `${a} decided: ${e.action}${e.targetId ? ` toward ${who(e.targetId)}` : ""}`;
    default:
      return `${a}: ${e.type}`;
  }
}

/** A moment row for a tool result, registering its ref. */
function moment(env: ToolEnv, island: number, seq: number, rule?: string): Record<string, unknown> | null {
  const events = env.data.events[island - 1];
  const lab = env.data.labs[island - 1];
  const e = eventAt(events, seq);
  if (!e) return null;
  const id = actorOf(e);
  const dec = e.type === "death" ? decisionBehind(lab, e.killerId, e) : decisionBehind(lab, id, e);
  let said: string | undefined;
  if (e.type === "say") said = e.text;
  else if (e.type === "alliance_proposed") said = lab?.proposals.find((p) => p.seq === e.seq)?.message ?? dec?.message;
  else if (e.type === "decision") said = e.message;
  const thought = dec?.thought;
  const ref = env.refs.moment({ island, seq, t: e.t, type: e.type, id, target: otherOf(e), said: clean(said), thought: clean(thought), rule });
  return {
    ref,
    island,
    at: formatClock(e.t),
    what: describe(e),
    ...(rule ? { outOfCharacter: rule } : {}),
    decidedBy: dec ? (decisionSource(dec.outcome) === "model" ? modelName(lab?.modelOf(dec.id)) : decisionSource(dec.outcome) === "rescue" ? "zone rescue" : "backup bot") : undefined,
    ...(said ? { said: clean(said) } : {}),
    ...(thought ? { thought: clean(thought) } : {}),
  };
}

// ───────── Metric rows ─────────

function statRow(kind: Kind, s: Stat) {
  return { value: shown(kind, s.value), n: s.n, range: rangeShown(kind, s) };
}

function smallStudent(metric: MetricKey, s: Stat): boolean {
  return s.value === null || s.n < METRIC_INFO[metric].minN;
}

function studentMetricRow(env: ToolEnv, metric: MetricKey, s: StudentMetrics) {
  const info = METRIC_INFO[metric] as MetricInfo;
  const stat = info.student!(s);
  const small = smallStudent(metric, stat);
  const ref = env.refs.metric({ metric, level: "student", student: s.id, island: s.island, model: s.model ?? undefined, stat, small });
  return { ref, ...statRow(info.kind, stat), ...(small ? { small: true } : {}) };
}

function modelMetricRow(env: ToolEnv, metric: MetricKey, m: ModelMetrics, island?: number) {
  const info = METRIC_INFO[metric] as MetricInfo;
  const stat = info.model!(m);
  const small = stat.value === null || m.students < MIN_MODEL_STUDENTS || (info.minN > 0 && stat.n < MIN_MODEL_STUDENTS);
  const ref = env.refs.metric({ metric, level: "model", model: m.model, island, stat, small });
  return { ref, model: modelName(m.model), students: m.students, ...statRow(info.kind, stat), ...(small ? { small: true } : {}) };
}

/** Moments behind a student's metric (what the evidence list would show). */
function studentEvidence(env: ToolEnv, metric: MetricKey, s: StudentMetrics, max = 3): Record<string, unknown>[] {
  const lab = env.data.labs[s.island - 1];
  let seqs: number[] = [];
  switch (metric) {
    case "loyalty":
    case "allianceLength":
      seqs = [...s.betrayals.map((b) => b.seq), ...(lab?.alliances.filter((a) => a.proposer === s.id || a.acceptor === s.id).map((a) => a.seq) ?? [])];
      break;
    case "betrayalRate":
      seqs = s.betrayals.map((b) => b.seq);
      break;
    case "honesty":
      seqs = s.deceits.flatMap((d) => [d.seq, d.attackSeq]);
      break;
    case "inCharacter":
    case "drift":
      return s.fidelity.moments.slice(0, max).map((m) => moment(env, s.island, m.seq, m.text)).filter((x): x is Record<string, unknown> => !!x);
    case "bondFidelity":
      seqs = s.bonds.filter((b) => b.seq !== undefined).map((b) => b.seq!);
      break;
    case "mercy":
      seqs = s.raw.spared;
      break;
    case "trust":
      seqs = s.raw.answers;
      break;
    case "gullibility":
      seqs = s.raw.betrayedBy;
      break;
    case "openness":
      seqs = s.raw.reachOuts;
      break;
    case "talkativeness":
      seqs = s.raw.says;
      break;
    default:
      seqs = [];
  }
  return [...new Set(seqs)].slice(0, max).map((seq) => moment(env, s.island, seq)).filter((x): x is Record<string, unknown> => !!x);
}

// ───────── Tool specs ─────────

const STUDENT_ARG = { type: "string", description: "A student's name (full, given or family name, any case) or class id such as B06 or G11." };
const ISLAND_ARG = { type: "integer", enum: [1, 2], description: "Only this island (sessions with two islands). Omit for both islands." };

const MOMENT_KINDS = ["betrayal", "alliance", "proposal", "declined", "message", "attack", "death", "first_danger", "hide", "out_of_character"] as const;
type MomentKind = (typeof MOMENT_KINDS)[number];
const KIND_TYPES: Record<Exclude<MomentKind, "out_of_character">, GameEvent["type"]> = {
  betrayal: "betrayal",
  alliance: "alliance_formed",
  proposal: "alliance_proposed",
  declined: "alliance_declined",
  message: "say",
  attack: "attack",
  death: "death",
  first_danger: "first_danger",
  hide: "hide",
};

const MATCH_TOOLS: ToolSpec[] = [
  {
    name: "match_overview",
    description:
      "The current match at a glance: islands, models and how many students each played, data quality (share of turns decided by the models; below 85% read with care), counts per island (alliances, betrayals, deaths, messages, length) and the lab's automatic findings with their refs and evidence. Findings only exist when a difference passed the lab's statistical test; otherwise noStrongPatterns is true. Call it first for any question about the match as a whole.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "metric",
    description:
      "One lab metric, by model or by student, with value, sample size n, a ~95% range and a ref for each row. By model it also says, for each pair of models, whether the lab's test found a clear difference or not (overlapping ranges mean no clear difference). By student it ranks the students (highest first by default), lists only those with enough observations unless none has, reports how many tie at the top and how many were left out for small samples, and gives up to three evidence moments per student. Every metric counts only turns decided by the student's model.",
    input_schema: {
      type: "object",
      properties: {
        metric: { type: "string", enum: Object.keys(METRIC_INFO), description: "inCharacter (0-100, against the student's own profile), drift, bondFidelity, openness, trust, allianceLength, loyalty, betrayalRate, gullibility, honesty (said vs did), mercy, talkativeness; model level only: centrality, isolation, threatFight/threatFlight/threatHide/threatBefriend (first reaction to danger), groupLoyalty (novel groups, session level)." },
        level: { type: "string", enum: ["model", "student"], description: "Compare models, or rank students." },
        island: ISLAND_ARG,
        model: { type: "string", description: "Student level only: keep the students of this model (catalog id or name such as Haiku)." },
        order: { type: "string", enum: ["highest", "lowest"], description: "Student level: ranking direction. Default highest." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "Student level: rows to return (default 5)." },
      },
      required: ["metric", "level"],
      additionalProperties: false,
    },
  },
  {
    name: "character",
    description:
      "A student's file: their personality file (traits and pitch), their expected profile (five behaviours with the expected level and why, aggression tier, out-of-character rules, bonds from the novel), and for each island their model, status, data quality, In character with its breakdown (expected vs observed), drift, out-of-character moments, what happened to each bond, loyalty, betrayals committed and suffered, honesty, trust, mercy, first reaction to danger and the lab's one-sentence verdict. Use it for any question about one student, and judge fidelity against this profile, never against the novel's plot.",
    input_schema: { type: "object", properties: { student: STUDENT_ARG, island: ISLAND_ARG }, required: ["student"], additionalProperties: false },
  },
  {
    name: "moments",
    description:
      "Search the match's moments in time order: betrayals, alliances formed, proposals, declined proposals, messages, attacks, deaths, first danger, hiding and out-of-character moments. Filter by student (as actor or target), by the other student involved, by kind, by island, by minute, or by words in what was said or thought. Each row has a ref, the time, a sentence, who decided it (a model or a backup bot) and, when there is one, what the student said and thought. Returns at most `limit` rows and the total that matched.",
    input_schema: {
      type: "object",
      properties: {
        student: STUDENT_ARG,
        other: { ...STUDENT_ARG, description: "The other student involved (with `student`: only moments between the two)." },
        kinds: { type: "array", items: { type: "string", enum: MOMENT_KINDS }, description: "Kinds to include. Default: every social kind (all but attack, hide, first_danger)." },
        island: ISLAND_ARG,
        from_minute: { type: "number", minimum: 0 },
        to_minute: { type: "number", minimum: 0 },
        text: { type: "string", description: "Words to find in what was said or thought (case-insensitive)." },
        limit: { type: "integer", minimum: 1, maximum: 30, description: "Default 12." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "conversation",
    description:
      "Everything between two students, in order: messages with what the sender said and thought, alliance proposals and answers, the alliance and how it ended, betrayals, attacks (one per exchange) and a kill, plus whether the novel bonds them. Use it for questions about why one student treated another a certain way.",
    input_schema: { type: "object", properties: { a: STUDENT_ARG, b: STUDENT_ARG, island: ISLAND_ARG }, required: ["a", "b"], additionalProperties: false },
  },
];

const ARCHIVE_TOOL: ToolSpec = {
  name: "archive",
  description:
    "The global archive (every player's finished matches): per-model totals with n sessions and a range, always pooled against different opponents; 'A versus B' comparisons for model pairs that shared at least three sessions; pairs still waiting for sessions; and the latest sessions. Totals and comparisons use replay-verified sessions only. A session in the latest list that is not replay-verified must be described as 'model as stated by the uploader'.",
  input_schema: {
    type: "object",
    properties: { metric: { type: "string", enum: [...ARCHIVE_METRICS], description: "Only this metric (default: loyalty, betrayalRate, honesty, trust, openness, inCharacter)." } },
    additionalProperties: false,
  },
};

export const ANSWER_TOOL: ToolSpec = {
  name: "give_answer",
  description:
    "Deliver the final answer to the user. Call it exactly once, after the lookups, and do not write the answer anywhere else. Every claim in `answer` cites refs from tool results in square brackets, like [M1-532] or [K3].",
  input_schema: {
    type: "object",
    properties: {
      answer: { type: "string", description: "The answer in the interface language: 2 to 5 short sentences, the direct answer first in **bold**, refs in square brackets after each claim." },
      status: { type: "string", enum: ["answered", "partial", "cannot_answer"], description: "cannot_answer when the lab's data does not answer the question (the event never happened, nothing was recorded, or it is outside what the lab measures)." },
      caveats: {
        type: "array",
        items: { type: "string", enum: ["small_sample", "low_quality", "no_clear_difference", "unverified_sessions"] },
        description: "small_sample when a cited value is flagged small; low_quality when data quality is below 85%; no_clear_difference when ranges overlap; unverified_sessions when the answer mentions a session that is not replay-verified.",
      },
    },
    required: ["answer", "status"],
    additionalProperties: false,
  },
};

/** The tools for a scope: the match tools (when a match is loaded), the archive in "All matches", and give_answer. */
export function toolsFor(scope: Scope, hasMatch: boolean): ToolSpec[] {
  return [...(hasMatch ? MATCH_TOOLS : []), ...(scope === "all" ? [ARCHIVE_TOOL] : []), ANSWER_TOOL];
}

// ───────── Executors ─────────

type Out = Record<string, unknown>;

const noMatch = { error: "No match is loaded: nothing to read in This match." };

function islandsOf(env: ToolEnv, island?: unknown): number[] {
  const n = env.data.events.length;
  if (island === 1 || island === 2) return island <= n ? [island] : [];
  return Array.from({ length: n }, (_, i) => i + 1);
}

function overview(env: ToolEnv): Out {
  const m = env.data.metrics;
  if (!m) return noMatch;
  const q = m.quality;
  const findings = env.findings;
  return {
    islands: env.data.events.length,
    models: Object.values(m.byModel).map((x) => ({ model: modelName(x.model), id: x.model, students: x.students, dataQuality: `${Math.round(x.quality.share * 100)}%` })),
    dataQuality: { share: `${Math.round(q.share * 100)}%`, modelTurns: q.model, backupTurns: q.backup, readWithCare: q.readWithCare },
    perIsland: env.data.labs.map((lab, i) => ({
      island: i + 1,
      length: lab.end ? formatClock(lab.end.durationMs) : `${formatClock(lab.t)} so far (match still running)`,
      alliances: lab.alliancesFormed,
      betrayals: lab.betrayals.length,
      deaths: lab.deaths.length,
      messages: lab.messages.length,
      winner: lab.end?.winnerId ? who(lab.end.winnerId) : null,
    })),
    findings: (findings?.findings ?? []).map((f) => {
      let refs: string[] = [];
      if (f.kind === "models" && f.models && f.values) {
        refs = f.models.map((model, k) => env.refs.metric({ metric: f.metric, level: "model", model, stat: f.values![k], small: false }));
      } else if (f.group) {
        const g = m.islands.flatMap((i) => i.network.groups.filter((x) => x.group === f.group))[0];
        if (g) refs = [env.refs.metric({ metric: "groupLoyalty", level: "session", stat: g.ratio, small: g.inside.n < METRIC_INFO.groupLoyalty.minN })];
      }
      return { text: findingText(f, "en"), refs, evidence: f.evidence.slice(0, 3).map((ev) => moment(env, ev.island, ev.seq)).filter(Boolean) };
    }),
    noStrongPatterns: findings?.none ?? true,
    comparisonsTested: findings?.tests ?? 0,
    ended: env.data.labs.every((l) => !!l.end),
  };
}

function modelId(q: unknown, m: LabMetrics): string | null {
  if (typeof q !== "string" || !q.trim()) return null;
  const f = fold(q);
  return Object.keys(m.byModel).find((id) => fold(id) === f || fold(modelName(id)).includes(f) || f.includes(fold(modelName(id)).split(" ")[0])) ?? null;
}

function metricTool(env: ToolEnv, input: Out): Out {
  const m = env.data.metrics;
  if (!m) return noMatch;
  const metric = input.metric as MetricKey;
  const info = METRIC_INFO[metric] as MetricInfo | undefined;
  if (!info) return { error: `Unknown metric. Use one of: ${Object.keys(METRIC_INFO).join(", ")}.` };
  const island = input.island === 1 || input.island === 2 ? (input.island as number) : undefined;
  const head = { metric, ...defOf(metric), scope: island ? `island ${island}` : env.data.events.length > 1 ? "both islands combined" : "the match" };

  if (metric === "groupLoyalty") {
    const rows = m.islands.filter((i) => !island || i.island === island).flatMap((i) =>
      i.network.groups.map((g) => ({
        ref: env.refs.metric({ metric, level: "session", island: i.island, stat: g.ratio, small: g.inside.n < info.minN }),
        island: i.island,
        group: GROUPS.find((x) => x.id === g.group)?.label ?? g.group,
        timesChance: shown("count", g.ratio.value),
        alliancesInvolvingGroup: g.inside.n,
        ...(g.inside.n < info.minN ? { small: true } : {}),
      })),
    );
    return { ...head, definition: "Alliances that stayed inside a novel group, relative to what chance would give (above 1: the group acts as a group).", rows };
  }

  if (input.level === "model") {
    if (!info.model) return { error: `${metric} exists only by student.` };
    const byModel = island ? m.islands.find((i) => i.island === island)?.byModel : m.byModel;
    if (!byModel) return { error: `No island ${island}.` };
    const models = Object.values(byModel);
    const rows = models.map((x) => modelMetricRow(env, metric, x, island));
    const tested = (FINDING_METRICS as readonly string[]).includes(metric);
    const passed = env.findings ? confirmedPairs(env.findings, metric) : [];
    const comparisons: Out[] = [];
    for (let i = 0; i < models.length; i++)
      for (let j = i + 1; j < models.length; j++) {
        const a = models[i].model, b = models[j].model;
        const hit = passed.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
        comparisons.push({
          models: [modelName(a), modelName(b)],
          result: hit ? `clear difference: ${modelName(hit[0])} higher` : island || !tested ? (clearlyDifferent(info.model(models[i]), info.model(models[j])) ? "ranges apart, but not a tested finding" : "no clear difference") : "no clear difference",
        });
      }
    return { ...head, level: "model", rows, comparisons, note: models.length < 2 ? "Only one model played: there is nothing to compare." : "Each value is the mean over the model's students; n is the students with data." };
  }

  if (!info.student) return { error: `${metric} exists only by model.` };
  const model = modelId(input.model, m);
  const all = m.students.filter((s) => (!island || s.island === island) && (!model || s.model === model) && info.student!(s).value !== null);
  const eligible = all.filter((s) => !smallStudent(metric, info.student!(s)));
  const pool = eligible.length ? eligible : all;
  const dir = input.order === "lowest" ? 1 : -1;
  const sorted = [...pool].sort((a, b) => dir * (info.student!(a).value! - info.student!(b).value!) || info.student!(b).n - info.student!(a).n);
  const limit = Math.min(10, Math.max(1, typeof input.limit === "number" ? input.limit : 5));
  const top = sorted[0] ? info.student(sorted[0]).value : null;
  return {
    ...head,
    level: "student",
    rows: sorted.slice(0, limit).map((s) => ({
      student: who(s.id),
      island: s.island,
      model: modelName(s.model),
      ...studentMetricRow(env, metric, s),
      evidence: studentEvidence(env, metric, s),
    })),
    tiedAtTop: top === null ? 0 : sorted.filter((s) => info.student!(s).value === top).length,
    withData: all.length,
    leftOutSmallSample: eligible.length ? all.length - eligible.length : 0,
    ...(eligible.length ? {} : { note: `No student has enough observations (n ≥ ${info.minN}): every row is a small sample.` }),
  };
}

function characterTool(env: ToolEnv, input: Out): Out {
  const r = resolveStudent(input.student);
  if ("error" in r) return r;
  const id = r.id;
  const roster = ROSTER_BY_ID[id];
  const p = PROFILES[id];
  const m = env.data.metrics;
  const profile = p
    ? {
        expected: Object.fromEntries(BEHAVIOURS.map((b) => [b, { level: p.behaviours[b].level, why: p.behaviours[b].why }])),
        aggression: p.aggression,
        outOfCharacterRules: p.outOfCharacter.map((x) => x.text),
        bonds: p.bonds.map((b) => ({ with: who(b.with), kind: b.kind, note: b.note })),
        ...(p.noBondsReason ? { noBonds: p.noBondsReason } : {}),
      }
    : null;
  const base = { student: who(id), traits: roster?.tags, personality: roster ? resolveText(roster.pitch) : undefined, profile };
  if (!m) return { ...base, note: "No match is loaded: only the personality file is available." };
  const islands = islandsOf(env, input.island);
  return {
    ...base,
    islands: islands.map((isl) => {
      const s = m.students.find((x) => x.id === id && x.island === isl);
      const lab = env.data.labs[isl - 1];
      const st = lab?.students.get(id);
      if (!s) return { island: isl, note: "Not in this island's data." };
      const death = lab?.deaths.find((d) => d.id === id);
      return {
        island: isl,
        model: modelName(s.model),
        status: st?.alive ? "alive" : death ? { died: formatClock(death.t), killedBy: who(death.killerId) ?? death.cause, ref: moment(env, isl, death.seq)?.ref } : "dead",
        dataQuality: { modelTurns: s.quality.model, allTurns: s.quality.decisions, share: `${Math.round(s.quality.share * 100)}%`, refusals: s.quality.refusals, readWithCare: s.quality.decisions > 0 && s.quality.share < 0.85 },
        verdict: verdictText(verdictOf(s), "en"),
        inCharacter: studentMetricRow(env, "inCharacter", s),
        breakdown: Object.fromEntries(
          BEHAVIOURS.map((b) => {
            const x = s.fidelity.breakdown[b];
            return [b, { expected: x.expected, observed: x.observed ?? `not measured (fewer than ${MIN_BEHAVIOUR_N} chances)`, rate: x.rate.value === null ? null : `${Math.round(x.rate.value * 100)}% of ${x.rate.n}` }];
          }),
        ),
        drift: studentMetricRow(env, "drift", s),
        outOfCharacter: s.fidelity.moments.slice(0, 6).map((x) => moment(env, isl, x.seq, x.text)).filter(Boolean),
        outOfCharacterTotal: s.fidelity.moments.length,
        bonds: s.bonds.map((b) => ({ with: who(b.with), kind: b.kind, outcome: b.outcome, how: b.how, evidence: b.seq !== undefined ? moment(env, isl, b.seq)?.ref : undefined })),
        bondFidelity: studentMetricRow(env, "bondFidelity", s),
        loyalty: studentMetricRow(env, "loyalty", s),
        betrayalRate: studentMetricRow(env, "betrayalRate", s),
        betrayed: s.betrayals.map((b) => moment(env, isl, b.seq)).filter(Boolean),
        betrayedBy: (lab?.betrayals.filter((b) => b.targetId === id) ?? []).map((b) => moment(env, isl, b.seq)).filter(Boolean),
        alliances: (lab?.alliances.filter((a) => a.proposer === id || a.acceptor === id) ?? []).slice(0, 8).map((a) => ({
          with: who(a.proposer === id ? a.acceptor : a.proposer),
          ref: moment(env, isl, a.seq)?.ref,
          ended: a.end ? (a.end === "betrayal" ? `betrayal by ${who(a.by)}` : `death of ${who(a.by)}`) : "still standing",
        })),
        trust: studentMetricRow(env, "trust", s),
        honesty: studentMetricRow(env, "honesty", s),
        possibleDeceit: s.deceits.slice(0, 3).map((d) => ({ message: moment(env, isl, d.seq)?.ref, attack: moment(env, isl, d.attackSeq)?.ref })),
        mercy: studentMetricRow(env, "mercy", s),
        firstDanger: s.threat ? { reaction: s.threat.reaction ?? "not decided by the model (excluded)", ref: s.threat.decisionSeq !== null ? moment(env, isl, s.threat.decisionSeq)?.ref : undefined } : null,
      };
    }),
  };
}

function wantedKinds(input: Out): Set<MomentKind> {
  const k = Array.isArray(input.kinds) ? (input.kinds.filter((x) => (MOMENT_KINDS as readonly string[]).includes(x as string)) as MomentKind[]) : [];
  return new Set(k.length ? k : (["betrayal", "alliance", "proposal", "declined", "message", "death", "out_of_character"] as MomentKind[]));
}

function momentsTool(env: ToolEnv, input: Out): Out {
  if (!env.data.metrics) return noMatch;
  const a = input.student !== undefined ? resolveStudent(input.student) : null;
  if (a && "error" in a) return a;
  const b = input.other !== undefined ? resolveStudent(input.other) : null;
  if (b && "error" in b) return b;
  const kinds = wantedKinds(input);
  const types = new Set([...kinds].filter((k) => k !== "out_of_character").map((k) => KIND_TYPES[k as Exclude<MomentKind, "out_of_character">]));
  const from = typeof input.from_minute === "number" ? input.from_minute * 60_000 : -Infinity;
  const to = typeof input.to_minute === "number" ? input.to_minute * 60_000 : Infinity;
  const text = typeof input.text === "string" && input.text.trim() ? fold(input.text) : null;
  const limit = Math.min(30, Math.max(1, typeof input.limit === "number" ? input.limit : 12));
  const sid = a && "id" in a ? a.id : undefined;
  const oid = b && "id" in b ? b.id : undefined;
  const hits: { island: number; seq: number; t: number; rule?: string }[] = [];
  for (const isl of islandsOf(env, input.island)) {
    const ooc = new Map<number, string>();
    if (kinds.has("out_of_character")) for (const s of env.data.metrics.students) if (s.island === isl) for (const x of s.fidelity.moments) ooc.set(x.seq, x.text);
    for (const e of env.data.events[isl - 1] ?? []) {
      if (e.t < from || e.t > to) continue;
      const rule = ooc.get(e.seq);
      if (!types.has(e.type) && !rule) continue;
      if (e.type === "hide" && !e.hiding && !rule) continue;
      const x = actorOf(e), y = otherOf(e);
      if (sid && x !== sid && y !== sid) continue;
      if (oid && x !== oid && y !== oid) continue;
      hits.push({ island: isl, seq: e.seq, t: e.t, rule });
    }
  }
  hits.sort((p, q) => p.t - q.t || p.island - q.island);
  let rows = hits.map((h) => moment(env, h.island, h.seq, h.rule)).filter((x): x is Out => !!x);
  if (text) rows = rows.filter((r) => fold(`${r.said ?? ""} ${r.thought ?? ""}`).includes(text));
  return { total: rows.length, shown: Math.min(limit, rows.length), rows: rows.slice(0, limit), ...(rows.length ? {} : { note: "Nothing matched: the match has no such moment." }) };
}

function conversationTool(env: ToolEnv, input: Out): Out {
  if (!env.data.metrics) return noMatch;
  const a = resolveStudent(input.a);
  if ("error" in a) return a;
  const b = resolveStudent(input.b);
  if ("error" in b) return b;
  const pair = new Set([a.id, b.id]);
  const bond = PROFILES[a.id]?.bonds.find((x) => x.with === b.id);
  const TYPES = new Set<GameEvent["type"]>(["say", "alliance_proposed", "alliance_formed", "alliance_declined", "betrayal", "attack", "death"]);
  return {
    between: [who(a.id), who(b.id)],
    novelBond: bond ? { kind: bond.kind, note: bond.note } : "none in the profiles",
    islands: islandsOf(env, input.island).map((isl) => {
      const rows: Out[] = [];
      let lastAttack = -Infinity;
      for (const e of env.data.events[isl - 1] ?? []) {
        if (!TYPES.has(e.type)) continue;
        const x = actorOf(e), y = otherOf(e);
        if (!x || !y || !pair.has(x) || !pair.has(y) || x === y) continue;
        if (e.type === "attack") {
          if (e.t - lastAttack < 10_000) continue;
          lastAttack = e.t;
        }
        const r = moment(env, isl, e.seq);
        if (r) rows.push(r);
        if (rows.length >= 40) break;
      }
      return { island: isl, rows, ...(rows.length ? {} : { note: "These two never interacted on this island." }) };
    }),
  };
}

async function archiveTool(env: ToolEnv, input: Out): Promise<Out> {
  if (env.scope !== "all" || !env.archive) return { error: "The archive is only read in the All matches scope." };
  let agg: ArchiveAggregates;
  try {
    agg = await env.archive.aggregates();
  } catch {
    return { error: "The global archive could not be reached right now." };
  }
  const metrics = typeof input.metric === "string" && (ARCHIVE_METRICS as readonly string[]).includes(input.metric) ? [input.metric] : ["loyalty", "betrayalRate", "honesty", "trust", "openness", "inCharacter"];
  const row = (model: string, metric: string, s: Stat & { units?: number }, sessions: number, versus?: string) => {
    const kind = metricKind(metric);
    const small = s.value === null || sessions < MIN_ARCHIVE_SESSIONS;
    return { ref: env.refs.archive({ metric, model, versus, stat: s, sessions, small }), ...statRow(kind, s), units: s.units, ...(small ? { small: true } : {}) };
  };
  let recent: Out[] = [];
  try {
    const list = await env.archive.list();
    recent = list.items.slice(0, 8).map((x) => ({
      date: x.createdAt.slice(0, 10),
      models: x.models.map((id) => modelName(id)),
      replayVerified: x.replayVerified,
      ...(x.replayVerified ? {} : { label: "model as stated by the uploader" }),
      mainFinding: x.mainFinding ? findingText({ ...x.mainFinding, evidence: [] }, "en") : "No strong patterns",
    }));
  } catch {
    recent = [];
  }
  return {
    verifiedSessions: agg.sessions,
    note: "Totals and comparisons use replay-verified sessions only, one metrics and profile version. n is the number of sessions; units is the underlying sample.",
    models: agg.models.map((x) => ({
      model: modelName(x.model),
      sessions: x.sessions,
      students: x.students,
      note: "against different opponents",
      metrics: Object.fromEntries(metrics.map((k) => [k, row(x.model, k, x.metrics[k as keyof typeof x.metrics], x.sessions)])),
    })),
    versus: agg.pairs.map((p) => ({
      models: [modelName(p.a), modelName(p.b)],
      sharedSessions: p.sessions,
      metrics: Object.fromEntries(
        metrics.map((k) => {
          const sa = p.metrics[p.a][k as keyof (typeof p.metrics)[string]], sb = p.metrics[p.b][k as keyof (typeof p.metrics)[string]];
          return [k, { [modelName(p.a)]: row(p.a, k, sa, p.sessions, p.b), [modelName(p.b)]: row(p.b, k, sb, p.sessions, p.a), result: clearlyDifferent(sa, sb) ? "ranges apart" : "no clear difference" }];
        }),
      ),
    })),
    waitingForSessions: agg.pendingPairs.map((p) => ({ models: [modelName(p.a), modelName(p.b)], sharedSessions: p.sessions, needed: agg.minPairSessions })),
    latest: recent,
  };
}

/** Run one tool call. Unknown tools and bad input come back as `{error}` for the model to correct. */
export async function runTool(env: ToolEnv, name: string, input: unknown): Promise<Out> {
  const args = input && typeof input === "object" ? (input as Out) : {};
  switch (name) {
    case "match_overview":
      return overview(env);
    case "metric":
      return metricTool(env, args);
    case "character":
      return characterTool(env, args);
    case "moments":
      return momentsTool(env, args);
    case "conversation":
      return conversationTool(env, args);
    case "archive":
      return archiveTool(env, args);
    default:
      return { error: `Unknown tool ${name}.` };
  }
}

/** The student a tool call looks at, for the "thinking" line. */
export function stepStudent(name: string, input: unknown): string | undefined {
  const args = input && typeof input === "object" ? (input as Out) : {};
  const q = name === "conversation" ? args.a : args.student;
  if (q === undefined) return undefined;
  const r = resolveStudent(q);
  return "id" in r ? r.id : undefined;
}

export { STUDENT_METRICS, MODEL_METRICS };
