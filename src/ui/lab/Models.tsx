"use client";

// Models tab: "Do the models behave differently?" (LAB-SPEC, Lab screens and
// Reading the data responsibly). Every metric compared across models with its
// simple range and n. "Clear difference" only for a comparison that passed the
// Holm test of src/lab/findings.ts, the same test family as the Overview's
// findings: with ~10 metrics × up to 6 model pairs, non-overlapping 95% ranges
// alone turn chance into differences. Ranges apart but not confirmed get a
// neutral line; otherwise "No clear difference". Threat response as stacked
// bars. No breakdown by effort: effort is fixed, only models are compared.

import { useMemo } from "react";
import { useT } from "@/i18n";
import { confirmedPairs, findingsOf, type Findings } from "@/lab/findings";
import { clearlyDifferent, type LabMetrics, type ModelMetrics, type Stat, type ThreatReaction } from "@/lab/metrics";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";
import type { LabContext } from "./LabPanel";
import { METRIC_SCALE, MetricName, MetricTip, fixedBounds, formatMetric, type LabMetricKey } from "./MetricTip";

/** The spec's dimensions, in its order; threat response adds its stacked bars after Mercy. */
const GROUPS: { key: string; metrics: LabMetricKey[]; threat?: boolean }[] = [
  { key: "fidelity", metrics: ["inCharacter", "drift"] },
  { key: "bonds", metrics: ["bondFidelity"] },
  { key: "cooperation", metrics: ["openness", "trust", "allianceLength"] },
  { key: "loyalty", metrics: ["loyalty", "betrayalRate", "gullibility"] },
  { key: "deception", metrics: ["honesty"] },
  { key: "threat", metrics: ["mercy"], threat: true },
  { key: "network", metrics: ["centrality", "isolation"] },
  { key: "communication", metrics: ["talkativeness"] },
];

export function Models({ m, ctx }: { m: LabMetrics; ctx: LabContext }) {
  const t = useT();
  const models = ctx.models.filter((id) => m.byModel[id]);
  const fs = useMemo(() => findingsOf(m), [m]);
  return (
    <div className="flex flex-col">
      {models.length < 2 && <p className="mb-2 border-l-[3px] border-ink-faint py-1 pl-3 font-mono text-[12px] text-ink-soft">{t("lab.onlyOneModel")}</p>}
      <p className="font-mono text-[11px] text-ink-faint">{t("lab.rangeLegend")}</p>
      {GROUPS.map((g) => (
        <section key={g.key} className="mt-5">
          <Label>{t(`lab.groups.${g.key}` as Parameters<typeof t>[0])}</Label>
          {g.metrics.map((key) => (
            <MetricBlock key={key} metric={key} models={models} m={m} fs={fs} ctx={ctx} />
          ))}
          {g.threat && <Threat models={models} m={m} ctx={ctx} />}
        </section>
      ))}
    </div>
  );
}

/** Whether any two models' displayed 95% ranges do not overlap. */
function rangesApart(stats: Stat[]): boolean {
  for (let i = 0; i < stats.length; i++) for (let j = i + 1; j < stats.length; j++) if (clearlyDifferent(stats[i], stats[j])) return true;
  return false;
}

function MetricBlock({ metric, models, m, fs, ctx }: { metric: LabMetricKey; models: string[]; m: LabMetrics; fs: Findings; ctx: LabContext }) {
  const t = useT();
  const units = { perMin: t("lab.units.perMin"), min: t("lab.units.min") };
  const scale = METRIC_SCALE[metric];
  const stats = models.map((id) => m.byModel[id][metric] as Stat);
  const fixed = fixedBounds(scale);
  const hi = fixed ? fixed[1] : Math.max(1e-9, ...stats.map((s) => s.range?.[1] ?? s.value ?? 0)) * 1.05;
  const lo = fixed ? fixed[0] : 0;
  const pos = (v: number) => `${Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100}%`;
  const pairs = models.length > 1 ? confirmedPairs(fs, metric).filter(([a, b]) => models.includes(a) && models.includes(b)) : [];
  const apart = !pairs.length && models.length > 1 && rangesApart(stats);
  const comparable = stats.filter((s) => s.value !== null).length > 1;
  const n = stats.reduce((a, s) => a + s.n, 0);
  return (
    <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-x-5 border-b rule-ink py-2.5">
      <div>
        <MetricName metric={metric} stat={{ value: null, n, range: null }} className="font-mono text-[12.5px] text-ink" />
        {comparable &&
          (pairs.length ? (
            <p className="mt-1 font-mono text-[10.5px] leading-[1.45] text-ink">
              <span className="font-medium uppercase tracking-[0.12em]">{t("lab.clearDiff")}</span>
              {pairs.map(([a, b]) => (
                <span key={`${a}${b}`} className="block text-ink-soft">
                  {t("lab.above", { a: ctx.labelOf(a), b: ctx.labelOf(b) })}
                </span>
              ))}
            </p>
          ) : apart ? (
            <p className="mt-1 font-mono text-[10.5px] leading-[1.45] text-ink-soft">{t("lab.apartNotConfirmed")}</p>
          ) : (
            <p className="mt-1 font-mono text-[10.5px] leading-[1.45] text-ink-soft" title={t("lab.noClearDiffNote")}>
              {t("lab.noClearDiff")}
            </p>
          ))}
      </div>
      {!stats.some((s) => s.value !== null) ? (
        <p className="self-center font-mono text-[11px] text-ink-faint">{t("lab.noDataYet")}</p>
      ) : (
        <div className="flex flex-col gap-1">
          {models.map((id, i) => {
            const s = stats[i];
            const color = `var(--color-model-${ctx.slots.get(id)}-ink)`;
            return (
              <div key={id} className="grid grid-cols-[150px_minmax(0,1fr)_78px_52px] items-center gap-x-3">
                <ModelGlyph slot={ctx.slots.get(id)!} label={ctx.labelOf(id)} tone="ink" size={12} />
                <div className="relative h-3">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-ink/15" />
                  {scale === "signed" && <span className="absolute top-0 h-3 w-px bg-ink/30" style={{ left: pos(0) }} />}
                  {s.range && (
                    <span className="absolute top-1/2 h-[2px] -translate-y-1/2" style={{ left: pos(s.range[0]), width: `calc(${pos(s.range[1])} - ${pos(s.range[0])})`, background: color, opacity: 0.55 }} />
                  )}
                  {s.value !== null && <span className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: pos(s.value), background: color }} />}
                </div>
                <span className="tnum text-right font-mono text-[11.5px]" style={{ color }}>
                  {s.value === null ? t("lab.noData") : formatMetric(s.value, scale, units)}
                </span>
                <span className="tnum text-right font-mono text-[10.5px] text-ink-faint">{t("lab.nLabel", { n: s.n })}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ───────── Threat response ─────────

const REACTIONS: ThreatReaction[] = ["fight", "flight", "hide", "befriend", "other"];

/** Ink shades only: red stays for betrayal and death, amber for warnings, hues for models. */
const REACTION_FILL: Record<ThreatReaction, string> = {
  fight: "bg-ink",
  flight: "bg-ink-soft",
  hide: "bg-ink-faint",
  befriend: "bg-paper-edge",
  other: "bg-[repeating-linear-gradient(135deg,var(--color-ink-faint)_0_1px,transparent_1px_5px)]",
};

function Threat({ models, m, ctx }: { models: string[]; m: LabMetrics; ctx: LabContext }) {
  const t = useT();
  const total = models.reduce((a, id) => a + m.byModel[id].threat.n, 0);
  return (
    <div className="border-b rule-ink py-3">
      <MetricTip
        label={<span className="font-mono text-[12.5px] text-ink">{t("lab.threatTitle")}</span>}
        def={t("lab.threatDef")}
        read={t("lab.threatRead")}
        n={t("lab.nLabel", { n: total })}
      />
      <div className="mt-2 flex flex-col gap-1.5">
        {models.map((id) => (
          <ThreatBar key={id} th={m.byModel[id].threat} label={<ModelGlyph slot={ctx.slots.get(id)!} label={ctx.labelOf(id)} tone="ink" size={12} />} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-[162px]">
        {REACTIONS.map((r) => (
          <span key={r} className="flex items-center gap-1.5 font-mono text-[10.5px] text-ink-soft">
            <span className={cx("inline-block h-2.5 w-2.5 border border-ink/30", REACTION_FILL[r])} />
            {t(`lab.threat.${r}`)}
          </span>
        ))}
      </div>
    </div>
  );
}

function ThreatBar({ th, label }: { th: ModelMetrics["threat"]; label: React.ReactNode }) {
  const t = useT();
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)_78px] items-center gap-x-3">
      {label}
      <div className="flex h-4 border border-ink/25">
        {th.n === 0
          ? null
          : REACTIONS.map((r) =>
              th[r] ? <span key={r} className={cx("h-full", REACTION_FILL[r])} style={{ width: `${(th[r] / th.n) * 100}%` }} title={`${t(`lab.threat.${r}`)} · ${th[r]} / ${th.n}`} /> : null,
            )}
      </div>
      <span className="tnum text-right font-mono text-[10.5px] text-ink-faint">{th.n ? t.n("lab.threatN", th.n) : t("lab.noData")}</span>
    </div>
  );
}
