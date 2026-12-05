// Lab metrics (LAB-SPEC, Analysis framework): the eight social dimensions,
// computed from the match events of every island, per student, per model, per
// island and for both islands combined.
//
// Rules: only model-decided turns count (backup-AI turns are excluded; data
// quality is the share of model-decided turns); every metric carries its n and
// a simple range; fidelity compares each student with their own profile and
// records the profile version. There is no breakdown by effort: effort is fixed,
// only models are compared.

import { PROFILE_VERSION } from "@/config/profiles";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { islandData, type IslandData } from "./attribution";
import { attackHistory } from "./fidelity";
import { networkOf, type NetworkMetrics } from "./network";
import { mean, median, share, type Stat } from "./stats";
import { studentMetrics, type StudentMetrics, type ThreatReaction } from "./student";

export * from "./stats";
export type { IslandData } from "./attribution";
export { LEVEL_THRESHOLDS, MIN_BEHAVIOUR_N, levelOf } from "./fidelity";
export type { BehaviourResult, Fidelity, OocMoment } from "./fidelity";
export type { GroupLoyalty, NetworkMetrics } from "./network";
export type { BondOutcome, BondResult, StudentMetrics, ThreatReaction, ThreatResult } from "./student";

/** Bump when a definition, threshold or window changes, so archived scores stay comparable. */
export const METRICS_VERSION = 1;

/** Below this share of model-decided turns, the data quality badge reads "Read with care". */
export const QUALITY_WARNING = 0.85;

export interface MetricsInput {
  /** One entry per island. `assignment` falls back to match_start.assignment. */
  islands: { assignment?: Record<StudentId, string>; events: readonly GameEvent[] }[];
}

export interface Quality {
  decisions: number;
  model: number;
  backup: number;
  rescue: number;
  refusals: number;
  /** Share of model-decided turns (0–1). */
  share: number;
  readWithCare: boolean;
}

/** One model's metrics over a set of students (one island, or both). */
export interface ModelMetrics {
  model: string;
  /** Student-islands played by the model. */
  students: number;
  quality: Quality;
  inCharacter: Stat;
  drift: Stat;
  oocMoments: number;
  bondFidelity: Stat;
  openness: Stat;
  trust: Stat;
  allianceLength: Stat;
  loyalty: Stat;
  betrayalRate: Stat;
  /** Each betrayal: minute and students remaining. */
  betrayalTiming: { island: number; id: StudentId; t: number; alive: number }[];
  gullibility: Stat;
  honesty: Stat;
  threat: Record<ThreatReaction, number> & { n: number };
  mercy: Stat;
  centrality: Stat;
  /** Share of its students with no relationship at all. */
  isolation: Stat;
  talkativeness: Stat;
}

export interface IslandMetrics {
  island: number;
  quality: Quality;
  network: NetworkMetrics;
  byModel: Record<string, ModelMetrics>;
}

export interface LabMetrics {
  metricsVersion: number;
  /** Profile version used to score fidelity (the current PROFILE_VERSION). */
  profileVersion: number;
  /** Profile versions recorded on the islands' match_start (may differ for old logs). */
  loggedProfileVersions: (number | null)[];
  models: string[];
  quality: Quality;
  /** One entry per student per island. */
  students: StudentMetrics[];
  islands: IslandMetrics[];
  /** Both islands combined. */
  byModel: Record<string, ModelMetrics>;
  /** Both islands combined: betrayer's model → victim's model → count. */
  betrayals: Record<string, Record<string, number>>;
  alliances: Record<string, Record<string, number>>;
}

function qualityOf(datas: IslandData[], filter: (d: IslandData, id: StudentId) => boolean = () => true): Quality {
  const q = { decisions: 0, model: 0, backup: 0, rescue: 0, refusals: 0 };
  for (const d of datas) {
    for (const x of d.lab.decisions) {
      if (!filter(d, x.id)) continue;
      q.decisions++;
      q[x.source]++;
    }
    for (const r of d.lab.refusals) if (filter(d, r.id)) q.refusals++;
  }
  const s = q.decisions ? Math.round((q.model / q.decisions) * 1e4) / 1e4 : 0;
  return { ...q, share: s, readWithCare: s < QUALITY_WARNING };
}

/**
 * Model-level values are means over the model's students (each student-island
 * is one unit), so the range reflects how much students differ: with 10–21
 * students per model, a few very active students cannot make a narrow range
 * on their own. n is the number of students with data.
 */
const across = (rows: StudentMetrics[], pick: (r: StudentMetrics) => Stat, lo = 0, hi = 1) => mean(rows.map((r) => pick(r).value ?? NaN), lo, hi);

/** Per-minute rates only for students with at least a minute of model-decided time. */
const MIN_RATE_MINUTES = 1;
const acrossRate = (rows: StudentMetrics[], pick: (r: StudentMetrics) => Stat) =>
  mean(rows.filter((r) => r.raw.modelMinutes >= MIN_RATE_MINUTES).map((r) => pick(r).value ?? NaN), 0);

function modelMetrics(model: string, rows: StudentMetrics[], datas: IslandData[]): ModelMetrics {
  const mine = new Set(rows.map((r) => `${r.island}:${r.id}`));
  const threat = { fight: 0, flight: 0, hide: 0, befriend: 0, other: 0, n: 0 };
  for (const r of rows) if (r.threat?.reaction) (threat[r.threat.reaction]++, threat.n++);
  const isolated = new Set(datas.flatMap((d) => networkCache.get(d)!.isolated.map((id) => `${d.island}:${id}`)));
  return {
    model,
    students: rows.length,
    quality: qualityOf(datas, (d, id) => mine.has(`${d.island}:${id}`)),
    inCharacter: across(rows, (r) => r.fidelity.inCharacter, 0, 100),
    drift: across(rows, (r) => r.fidelity.drift, -100, 100),
    oocMoments: rows.reduce((s, r) => s + r.fidelity.moments.length, 0),
    bondFidelity: across(rows, (r) => r.bondFidelity),
    openness: acrossRate(rows, (r) => r.openness),
    trust: across(rows, (r) => r.trust),
    allianceLength: median(rows.flatMap((r) => r.raw.allianceMinutes)),
    loyalty: across(rows, (r) => r.loyalty),
    betrayalRate: across(rows, (r) => r.betrayalRate),
    betrayalTiming: rows.flatMap((r) => r.betrayals.map((b) => ({ island: r.island, id: r.id, t: b.t, alive: b.alive }))).sort((a, b) => a.t - b.t),
    gullibility: across(rows, (r) => r.gullibility),
    honesty: across(rows, (r) => r.honesty),
    threat,
    mercy: across(rows, (r) => r.mercy),
    centrality: mean(rows.map((r) => networkCache.get(datas.find((d) => d.island === r.island)!)!.centrality[r.id] ?? 0), 0),
    isolation: share(rows.filter((r) => isolated.has(`${r.island}:${r.id}`)).length, rows.length),
    talkativeness: acrossRate(rows, (r) => r.talkativeness),
  };
}

const networkCache = new WeakMap<IslandData, NetworkMetrics>();

function byModelOf(rows: StudentMetrics[], datas: IslandData[]): Record<string, ModelMetrics> {
  const models = [...new Set(rows.map((r) => r.model).filter((m): m is string => !!m))];
  return Object.fromEntries(models.map((m) => [m, modelMetrics(m, rows.filter((r) => r.model === m), datas)]));
}

const mergeMatrix = (ms: Record<string, Record<string, number>>[]) => {
  const out: Record<string, Record<string, number>> = {};
  for (const m of ms) for (const [a, row] of Object.entries(m)) for (const [b, n] of Object.entries(row)) {
    out[a] ??= {};
    out[a][b] = (out[a][b] ?? 0) + n;
  }
  return out;
};

/** Every lab metric for a session (one or two islands). Pure: same input, same output. */
export function computeLabMetrics(input: MetricsInput): LabMetrics {
  const datas = input.islands.map((i, k) => islandData(i.events, k + 1, i.assignment));
  const students: StudentMetrics[] = [];
  const islands: IslandMetrics[] = [];
  for (const d of datas) {
    networkCache.set(d, networkOf(d));
    const hadAttacked = attackHistory(d);
    const rows = [...d.lab.students.keys()].map((id) => studentMetrics(d, id, hadAttacked));
    students.push(...rows);
  }
  for (const d of datas) {
    const rows = students.filter((r) => r.island === d.island);
    islands.push({ island: d.island, quality: qualityOf([d]), network: networkCache.get(d)!, byModel: byModelOf(rows, [d]) });
  }
  const starts = datas.map((d) => d.lab.start);
  const models = [...new Set(starts.flatMap((s) => s?.models ?? (s?.model ? [s.model] : [])))];
  return {
    metricsVersion: METRICS_VERSION,
    profileVersion: PROFILE_VERSION,
    loggedProfileVersions: starts.map((s) => s?.profileVersion ?? null),
    models,
    quality: qualityOf(datas),
    students,
    islands,
    byModel: byModelOf(students, datas),
    betrayals: mergeMatrix(islands.map((i) => i.network.betrayals)),
    alliances: mergeMatrix(islands.map((i) => i.network.alliances)),
  };
}

/** A student's metrics on an island (island 1 by default). */
export function studentOf(m: LabMetrics, id: StudentId, island = 1): StudentMetrics | undefined {
  return m.students.find((s) => s.id === id && s.island === island);
}
