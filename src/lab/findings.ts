// Automatic findings for the Overview (LAB-SPEC: Overview, Reading the data
// responsibly). A finding is written only with a minimum sample and a clear
// difference (the two models' ranges do not overlap, at a level adjusted for
// the number of comparisons made: Holm); otherwise the Overview
// says "No strong patterns yet in this match". Findings are structured (key +
// vars + evidence) so they render in the interface language.

import { MODELS } from "@/config/models";
import type { GroupId } from "@/config/profiles";
import type { StudentId } from "@/engine/types";
import { tFor, type Lang, type TKey } from "@/i18n/core";
import { clearlyDifferent, rangeAt, wilsonAt, type LabMetrics, type ModelMetrics, type Stat } from "./metrics";

/** A model comparison needs at least this many students with data on each side. */
export const MIN_FINDING_STUDENTS = 8;
/** A group finding needs at least this many alliances involving the group. */
export const MIN_FINDING_N = 10;
/** Ratio from which a finding says "N times as often" instead of "more often". */
export const TIMES_FROM = 1.5;
export const MAX_FINDINGS = 5;

/** Metrics compared across models, in the order findings prefer them. */
export const FINDING_METRICS = ["betrayalRate", "inCharacter", "honesty", "loyalty", "trust", "openness", "bondFidelity", "mercy", "gullibility", "talkativeness"] as const;
export type FindingMetric = (typeof FINDING_METRICS)[number];

/** A moment that supports a finding: an event on an island. */
export interface Evidence {
  island: number;
  seq: number;
  id?: StudentId;
}

export interface Finding {
  kind: "models" | "group";
  metric: FindingMetric | "groupLoyalty";
  key: TKey;
  vars: Record<string, string | number>;
  /** Higher and lower model (model findings). */
  models?: [string, string];
  values?: [Stat, Stat];
  group?: GroupId;
  /** How far apart the ranges are, relative to the scale: used to rank findings. */
  strength: number;
  evidence: Evidence[];
  /** Adjusted level it passed at (Holm), and how many comparisons the session made. */
  alpha?: number;
  tests?: number;
}

export interface Findings {
  /** What the Overview writes: the strongest, one per group, at most MAX_FINDINGS. */
  findings: Finding[];
  /**
   * Every comparison that passed the Holm test, before the one-per-group merge
   * and the MAX_FINDINGS cap. The Models tab claims "Clear difference" only for
   * these, so both tabs answer from the same test family.
   */
  passed: Finding[];
  /** True when nothing passed the bar: show labFindings.none. */
  none: boolean;
  /** Comparisons made (the size of the Holm family). */
  tests: number;
}

const label = (id: string) => MODELS.find((m) => m.id === id)?.label ?? id;

const minimumMet = (s: Stat, m: ModelMetrics) => s.n >= MIN_FINDING_STUDENTS && m.students >= MIN_FINDING_STUDENTS;

function evidenceOf(metric: FindingMetric, model: string, m: LabMetrics): Evidence[] {
  const rows = m.students.filter((s) => s.model === model);
  switch (metric) {
    case "betrayalRate":
      return rows.flatMap((r) => r.betrayals.map((b) => ({ island: r.island, seq: b.seq, id: r.id })));
    case "honesty":
      return rows.flatMap((r) => r.deceits.map((x) => ({ island: r.island, seq: x.seq, id: r.id })));
    case "inCharacter":
      return rows.flatMap((r) => r.fidelity.moments.map((x) => ({ island: r.island, seq: x.seq, id: r.id })));
    case "bondFidelity":
      return rows.flatMap((r) => r.bonds.filter((b) => b.seq !== undefined).map((b) => ({ island: r.island, seq: b.seq!, id: r.id })));
    case "loyalty":
      // What broke loyalty: its own betrayals (on the less loyal side they are the evidence).
      return rows.flatMap((r) => r.betrayals.map((b) => ({ island: r.island, seq: b.seq, id: r.id })));
    case "mercy":
      return rows.flatMap((r) => r.raw.spared.map((seq) => ({ island: r.island, seq, id: r.id })));
    case "trust":
      return rows.flatMap((r) => r.raw.answers.map((seq) => ({ island: r.island, seq, id: r.id })));
    case "gullibility":
      return rows.flatMap((r) => r.raw.betrayedBy.map((seq) => ({ island: r.island, seq, id: r.id })));
    case "openness":
      return rows.flatMap((r) => r.raw.reachOuts.map((seq) => ({ island: r.island, seq, id: r.id })));
    case "talkativeness":
      return rows.flatMap((r) => r.raw.says.map((seq) => ({ island: r.island, seq, id: r.id })));
  }
}

const scale = (metric: FindingMetric) => (metric === "inCharacter" ? 100 : 1);

/** Family-wise error level of a session's findings (all comparisons together). */
export const FINDING_ALPHA = 0.05;

/** One comparison made in a session: whether it is clear at a level, and the finding it would write. */
interface Test {
  clearAt: (alpha: number) => boolean;
  finding: () => Finding;
}

/**
 * Holm's step-down adjustment over the comparisons actually made (k of them):
 * with m comparisons still unresolved, every one whose ranges at alpha/m do not
 * overlap is a finding; repeat with the smaller m until none passes. Up to 10
 * metrics × 6 model pairs per session would otherwise turn chance into
 * "clear" differences. Displayed ranges stay at 95%.
 */
function holm(tests: Test[]): { finding: Finding; alpha: number }[] {
  const left = new Set(tests);
  const out: { finding: Finding; alpha: number }[] = [];
  for (;;) {
    const alpha = FINDING_ALPHA / Math.max(1, left.size);
    const passed = [...left].filter((t) => t.clearAt(alpha));
    if (!passed.length) return out;
    for (const t of passed) (left.delete(t), out.push({ finding: t.finding(), alpha }));
  }
}

const apart = (a: [number, number] | null, b: [number, number] | null) => !!a && !!b && (a[1] < b[0] || b[1] < a[0]);

/** Findings for a session: model comparisons (both islands combined) and groups that acted as groups. */
export function findingsOf(m: LabMetrics): Findings {
  const tests: Test[] = [];
  const models = Object.keys(m.byModel);
  for (const metric of FINDING_METRICS) {
    for (let i = 0; i < models.length; i++) {
      for (let j = i + 1; j < models.length; j++) {
        const A = m.byModel[models[i]], B = m.byModel[models[j]];
        const sa = A[metric] as Stat, sb = B[metric] as Stat;
        if (!minimumMet(sa, A) || !minimumMet(sb, B) || sa.value === null || sb.value === null) continue;
        tests.push({
          // Clear at the adjusted level, and clear on the displayed 95% ranges too (so the reader sees them apart).
          clearAt: (alpha) => clearlyDifferent(sa, sb) && apart(rangeAt(sa, alpha), rangeAt(sb, alpha)),
          finding: () => {
            const [hi, lo, shi, slo] = sa.value! > sb.value! ? [A, B, sa, sb] : [B, A, sb, sa];
            const ratio = slo.value! > 0 ? shi.value! / slo.value! : Infinity;
            const times = Number.isFinite(ratio) && ratio >= TIMES_FROM;
            return {
              kind: "models",
              metric,
              key: `labFindings.${metric}.${times ? "times" : "more"}` as TKey,
              vars: { a: label(hi.model), b: label(lo.model), times: times ? Math.round(ratio * 10) / 10 : "", va: Math.round(shi.value!), vb: Math.round(slo.value!) },
              models: [hi.model, lo.model],
              values: [shi, slo],
              strength: (shi.range![0] - slo.range![1]) / scale(metric),
              // Loyalty's evidence is on the less loyal side (its betrayals); every other metric shows the higher side's moments.
              evidence: evidenceOf(metric, metric === "loyalty" ? lo.model : hi.model, m).slice(0, 20),
            };
          },
        });
      }
    }
  }
  // Groups that stayed together more than chance (ratio range above 1), tested in the same family.
  for (const island of m.islands) {
    for (const g of island.network.groups) {
      if (g.inside.n < MIN_FINDING_N || g.ratio.value === null || !g.ratio.range) continue;
      const k = Math.round((g.inside.value ?? 0) * g.inside.n);
      tests.push({
        clearAt: (alpha) => g.ratio.range![0] > 1 && (wilsonAt(k, g.inside.n, alpha)?.[0] ?? 0) > g.chance,
        finding: () => ({
          kind: "group",
          metric: "groupLoyalty",
          key: "labFindings.group",
          vars: { groupId: g.group, times: Math.round((g.ratio.value ?? 0) * 10) / 10 },
          group: g.group,
          strength: (g.ratio.range![0] - 1) * g.chance,
          evidence: g.insideSeqs.map((seq) => ({ island: island.island, seq })),
        }),
      });
    }
  }
  const passed = holm(tests).map((x) => ({ ...x.finding, alpha: x.alpha, tests: tests.length }));
  // One finding per group: its strongest island.
  const best = new Map<string, Finding>();
  for (const f of passed) {
    const key = f.group ?? `${f.metric}:${f.models?.join("|")}`;
    if ((best.get(key)?.strength ?? -Infinity) < f.strength) best.set(key, f);
  }
  const findings = [...best.values()].sort((a, b) => b.strength - a.strength).slice(0, MAX_FINDINGS);
  return { findings, passed, none: findings.length === 0, tests: tests.length };
}

/** A finding's sentence in a language. */
export function findingText(f: Finding, lang: Lang): string {
  const vars = { ...f.vars };
  if (f.group) vars.group = tFor(lang, `labFindings.groups.${f.group}` as TKey);
  return tFor(lang, f.key, vars);
}

/** All findings as sentences, or the "no strong patterns" line. */
export function findingsText(fs: Omit<Findings, "passed">, lang: Lang): string[] {
  return fs.none ? [tFor(lang, "labFindings.none")] : fs.findings.map((f) => findingText(f, lang));
}

/**
 * Model pairs whose difference on `metric` passed the Holm test, higher model
 * first. Metrics outside FINDING_METRICS are never tested, so they have none.
 */
export function confirmedPairs(fs: Findings, metric: string): [string, string][] {
  return fs.passed.filter((f) => f.kind === "models" && f.metric === metric && f.models).map((f) => f.models!);
}
