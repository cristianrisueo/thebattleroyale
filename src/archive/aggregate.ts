// Archive analysis, recomputed on the server from the uploaded logs with the
// lab's own code (src/lab), never from numbers the browser sends.
//
// - summarizeSession: what one archived session stores next to its logs: the
//   model metrics, data quality, the Holm-passed findings and the main finding
//   (the lab Overview's first finding, so "main finding" means the same thing
//   on the archive list as in the lab), cost, durations and winners.
// - aggregateArchive: per-model totals across the whole archive (always, with n
//   and an "against different opponents" note) and "A versus B" once two models
//   have played in the same session at least MIN_PAIR_SESSIONS times, whatever
//   other models joined them. Never mixes metrics or profile versions.
//
// Pure TypeScript: the server, scripts and the browser can all run it.

import type { GameEvent } from "@/engine/events";
import { findingsOf, type Evidence, type Finding } from "@/lab/findings";
import { computeLabMetrics, mean, type ModelMetrics, type Quality, type Stat } from "@/lab/metrics";
import type { ArchiveSession } from "./schema";

export const SUMMARY_VERSION = 1;
/** "A versus B" needs at least this many sessions where both models played. */
export const MIN_PAIR_SESSIONS = 3;
/** Evidence moments kept per stored finding (the full list is recomputed from the log on replay). */
const STORED_EVIDENCE = 5;

/** A finding as stored in the archive: same fields, evidence capped. */
export type StoredFinding = Omit<Finding, "evidence"> & { evidence: Evidence[] };

export interface ArchiveSummary {
  summaryVersion: number;
  metricsVersion: number;
  /** Profile version the fidelity scores were computed with. */
  profileVersion: number;
  /** Profile versions recorded on each island's match_start. */
  loggedProfileVersions: (number | null)[];
  engineVersion: number | null;
  models: string[];
  quality: Quality;
  islandQuality: Quality[];
  byModel: Record<string, ModelMetrics>;
  findings: { tests: number; none: boolean; passed: StoredFinding[] };
  /** The strongest Holm-passed finding (the lab Overview's first), or null. */
  mainFinding: StoredFinding | null;
  /** Sum of the recorded model-call costs, USD. */
  costUsd: number;
  durationsMs: number[];
  winners: (string | null)[];
}

const capEvidence = (f: Finding): StoredFinding => ({ ...f, evidence: f.evidence.slice(0, STORED_EVIDENCE) });

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

function costOf(islands: readonly { events: readonly GameEvent[] }[]): number {
  let c = 0;
  for (const i of islands) for (const e of i.events) if (e.type === "decision" && typeof e.costUsd === "number" && Number.isFinite(e.costUsd)) c += e.costUsd;
  return round6(c);
}

/** Everything the archive stores about a session besides its logs. Deterministic for a given log. */
export function summarizeSession(session: ArchiveSession): ArchiveSummary {
  const m = computeLabMetrics({ islands: session.islands });
  const f = findingsOf(m);
  return {
    summaryVersion: SUMMARY_VERSION,
    metricsVersion: m.metricsVersion,
    profileVersion: m.profileVersion,
    loggedProfileVersions: m.loggedProfileVersions,
    engineVersion: session.engineVersion ?? null,
    models: [...session.config.models],
    quality: m.quality,
    islandQuality: m.islands.map((i) => i.quality),
    byModel: m.byModel,
    findings: { tests: f.tests, none: f.none, passed: f.passed.map(capEvidence) },
    mainFinding: f.findings[0] ? capEvidence(f.findings[0]) : null,
    costUsd: costOf(session.islands),
    durationsMs: session.islands.map((i) => i.events.at(-1)?.t ?? 0),
    winners: session.islands.map((i) => {
      const end = i.events.at(-1);
      return end?.type === "match_end" ? end.winnerId : null;
    }),
  };
}

// ───────── Aggregates ─────────

/** Model metrics aggregated across sessions, with the scale each one lives on. */
export const AGGREGATE_METRICS = {
  inCharacter: [0, 100],
  drift: [-100, 100],
  bondFidelity: [0, 1],
  openness: [0, Infinity],
  trust: [0, 1],
  allianceLength: [0, Infinity],
  loyalty: [0, 1],
  betrayalRate: [0, 1],
  gullibility: [0, 1],
  honesty: [0, 1],
  mercy: [0, 1],
  centrality: [0, Infinity],
  isolation: [0, 1],
  talkativeness: [0, Infinity],
} as const satisfies Partial<Record<keyof ModelMetrics, readonly [number, number]>>;
export type AggregateMetric = keyof typeof AGGREGATE_METRICS;

/**
 * A metric across sessions: the mean of the per-session model values (each
 * session is one unit, so n is the number of sessions with data and the range
 * reflects how much sessions differ), plus `units`, the total underlying sample
 * (students, alliances… summed over those sessions).
 */
export type AggregateStat = Stat & { units: number };

export interface ModelTotal {
  model: string;
  sessions: number;
  /** Student-islands the model played across those sessions. */
  students: number;
  /** Share of model-decided turns, across sessions. */
  quality: Stat;
  metrics: Record<AggregateMetric, AggregateStat>;
  /** Sessions shared with each other model. */
  opponents: Record<string, number>;
  /** Always set: these totals pool sessions against different mixes of rivals. */
  note: "against_different_opponents";
}

export interface PairComparison {
  /** Alphabetical: a < b. */
  a: string;
  b: string;
  /** Sessions where both played. */
  sessions: number;
  /** Each model's metrics over those shared sessions only. */
  metrics: Record<string, Record<AggregateMetric, AggregateStat>>;
}

export interface ArchiveAggregates {
  metricsVersion: number;
  profileVersion: number;
  /** Sessions aggregated (same metrics and profile version, consistent on replay). */
  sessions: number;
  models: ModelTotal[];
  /** Pairs with at least MIN_PAIR_SESSIONS shared sessions. */
  pairs: PairComparison[];
  /** Pairs that have played together, but not enough yet. */
  pendingPairs: { a: string; b: string; sessions: number }[];
  minPairSessions: number;
}

/** The part of a stored summary the aggregates read. */
export type AggregateInput = Pick<ArchiveSummary, "metricsVersion" | "profileVersion" | "byModel">;

function aggregateStat(stats: Stat[], [lo, hi]: readonly [number, number]): AggregateStat {
  const s = mean(stats.map((x) => x.value ?? NaN), lo, hi);
  return { ...s, units: stats.reduce((n, x) => n + (x.value === null ? 0 : x.n), 0) };
}

function metricsOver(rows: ModelMetrics[]): Record<AggregateMetric, AggregateStat> {
  const out = {} as Record<AggregateMetric, AggregateStat>;
  for (const [k, scale] of Object.entries(AGGREGATE_METRICS) as [AggregateMetric, readonly [number, number]][]) out[k] = aggregateStat(rows.map((r) => r[k] as Stat), scale);
  return out;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/**
 * Aggregates over archived summaries of one metrics version and one profile
 * version. Summaries of any other version are ignored, never mixed.
 */
export function aggregateArchive(rows: readonly AggregateInput[], metricsVersion: number, profileVersion: number): ArchiveAggregates {
  const same = rows.filter((r) => r.metricsVersion === metricsVersion && r.profileVersion === profileVersion);
  const byModel = new Map<string, ModelMetrics[]>();
  const opponents = new Map<string, Map<string, number>>();
  const pairs = new Map<string, { a: string; b: string; rows: Record<string, ModelMetrics>[] }>();

  for (const r of same) {
    const models = Object.keys(r.byModel).sort();
    for (const m of models) {
      byModel.set(m, [...(byModel.get(m) ?? []), r.byModel[m]]);
      const opp = opponents.get(m) ?? new Map<string, number>();
      for (const o of models) if (o !== m) opp.set(o, (opp.get(o) ?? 0) + 1);
      opponents.set(m, opp);
    }
    for (let i = 0; i < models.length; i++)
      for (let j = i + 1; j < models.length; j++) {
        const key = pairKey(models[i], models[j]);
        const p = pairs.get(key) ?? { a: models[i], b: models[j], rows: [] };
        p.rows.push({ [models[i]]: r.byModel[models[i]], [models[j]]: r.byModel[models[j]] });
        pairs.set(key, p);
      }
  }

  const models: ModelTotal[] = [...byModel.entries()]
    .map(([model, rs]) => ({
      model,
      sessions: rs.length,
      students: rs.reduce((n, x) => n + x.students, 0),
      quality: mean(rs.map((x) => x.quality.share), 0, 1),
      metrics: metricsOver(rs),
      opponents: Object.fromEntries([...(opponents.get(model) ?? new Map()).entries()].sort(([a], [b]) => a.localeCompare(b))),
      note: "against_different_opponents" as const,
    }))
    .sort((a, b) => b.sessions - a.sessions || a.model.localeCompare(b.model));

  const all = [...pairs.values()].sort((x, y) => y.rows.length - x.rows.length || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
  return {
    metricsVersion,
    profileVersion,
    sessions: same.length,
    models,
    pairs: all
      .filter((p) => p.rows.length >= MIN_PAIR_SESSIONS)
      .map((p) => ({ a: p.a, b: p.b, sessions: p.rows.length, metrics: { [p.a]: metricsOver(p.rows.map((r) => r[p.a])), [p.b]: metricsOver(p.rows.map((r) => r[p.b])) } })),
    pendingPairs: all.filter((p) => p.rows.length < MIN_PAIR_SESSIONS).map((p) => ({ a: p.a, b: p.b, sessions: p.rows.length })),
    minPairSessions: MIN_PAIR_SESSIONS,
  };
}
