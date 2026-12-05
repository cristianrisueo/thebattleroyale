"use client";

// "All matches" (LAB-SPEC, Global archive and history; Reading the data
// responsibly): what repeats across sessions. Per-model totals, always with
// their n and the "against different opponents" note, and "A versus B" for
// each pair of models that has shared at least three sessions (until then the
// pair says how many it has). Each session is one unit: the dot is the mean of
// the per-session values, the line its simple ~95% range. The numbers come
// from the archive's aggregates (src/archive/aggregate.ts); this only draws
// them, on the dark archive page (chalk) or on the lab's paper (ink).

import { useState } from "react";
import type { AggregateMetric, AggregateStat, ArchiveAggregates } from "@/archive/aggregate";
import { useT } from "@/i18n";
import { clearlyDifferent } from "@/lab/metrics";
import { MODEL_SLOTS, type ModelSlot } from "@/render/modelShapes";
import { METRIC_SCALE, MetricTip, fixedBounds, formatMetric, useMetricText } from "../lab/MetricTip";
import { modelLabel } from "../lab/LabPanel";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";

/** The metrics a reader can switch between, in the spec's order of interest. */
export const ARCHIVE_METRICS: AggregateMetric[] = ["betrayalRate", "inCharacter", "honesty", "loyalty", "trust", "openness", "mercy", "talkativeness"];

type Tone = "chalk" | "ink";

export function AllMatches({ agg, slots, tone, title = true }: { agg: ArchiveAggregates; slots: Map<string, ModelSlot>; tone: Tone; title?: boolean }) {
  const t = useT();
  const text = useMetricText();
  const [metric, setMetric] = useState<AggregateMetric>("betrayalRate");
  const ink = tone === "ink";
  const faint = ink ? "text-ink-faint" : "text-chalk-mute";
  const soft = ink ? "text-ink-soft" : "text-chalk-dim";
  const totals = [...agg.models].filter((m) => m.sessions > 0).sort((a, b) => (b.metrics[metric].value ?? -Infinity) - (a.metrics[metric].value ?? -Infinity));
  const scaleOf = scaleFor(metric, [...totals.map((m) => m.metrics[metric]), ...agg.pairs.flatMap((p) => [p.metrics[p.a]?.[metric], p.metrics[p.b]?.[metric]].filter((s): s is AggregateStat => !!s))]);
  const name = text(metric);

  return (
    <div className="flex flex-col">
      {title && <h2 className={cx("font-display text-[26px] font-semibold uppercase leading-none tracking-[0.02em]", ink ? "text-ink" : "text-chalk")}>{t("archive.allTitle")}</h2>}
      <p className={cx("mt-1.5 font-mono text-[11px] leading-[1.5]", soft)}>{t.n("archive.allLead", agg.sessions)}</p>

      <div role="group" aria-label={t("archive.metric")} className="mt-3 flex flex-wrap gap-1">
        {ARCHIVE_METRICS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={metric === k}
            onClick={() => setMetric(k)}
            className={cx(
              "h-[24px] border px-2 font-display text-[10.5px] font-semibold uppercase tracking-[0.1em] transition-colors",
              ink
                ? metric === k
                  ? "border-ink bg-ink text-paper"
                  : "border-ink/45 text-ink-soft hover:border-ink hover:text-ink"
                : metric === k
                  ? "border-chalk bg-chalk text-room-900"
                  : "border-chalk/30 text-chalk-dim hover:border-chalk hover:text-chalk",
            )}
          >
            {text(k).name}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <Label tone={ink ? "ink" : "chalk"}>{t("archive.byModel", { metric: name.name })}</Label>
        <MetricTip label={<span className={cx("font-mono text-[10.5px]", faint)}>{t("archive.howToRead")}</span>} def={name.def} read={t("archive.rangeLegend")} align="right" />
      </div>
      {totals.length === 0 ? (
        <p className={cx("mt-2 font-mono text-[11.5px]", faint)}>{t("archive.noTotals")}</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {totals.map((m) => (
            <Whisker key={m.model} model={m.model} slot={slots.get(m.model)} s={m.metrics[metric]} metric={metric} scale={scaleOf} tone={tone} sub={t("archive.totalN", { units: m.metrics[metric].units, sessions: m.sessions, students: m.students })} />
          ))}
        </div>
      )}
      <p className={cx("mt-2 font-mono text-[10.5px] leading-[1.5]", faint)}>{t("archive.differentOpponents")}</p>

      <div className={cx("mt-5 border-t pt-3", ink ? "rule-ink" : "border-chalk/15")}>
        <Label tone={ink ? "ink" : "chalk"}>{t("archive.pairsTitle")}</Label>
        {agg.pairs.length === 0 && <p className={cx("mt-2 font-mono text-[11.5px]", faint)}>{t("archive.noPairs", { min: agg.minPairSessions })}</p>}
        {agg.pairs.map((p) => {
          const sa = p.metrics[p.a]?.[metric], sb = p.metrics[p.b]?.[metric];
          const apart = !!sa && !!sb && clearlyDifferent(sa, sb);
          return (
            <div key={`${p.a}|${p.b}`} className="mt-3">
              <p className={cx("font-mono text-[11.5px]", ink ? "text-ink" : "text-chalk")}>
                {t("archive.versus", { a: modelLabel(p.a), b: modelLabel(p.b) })} <span className={faint}>· {t.n("archive.shared", p.sessions)}</span>
              </p>
              <div className="mt-1 flex flex-col gap-1.5">
                {[p.a, p.b].map((id) => {
                  const s = p.metrics[id]?.[metric];
                  return s ? <Whisker key={id} model={id} slot={slots.get(id)} s={s} metric={metric} scale={scaleOf} tone={tone} sub={t("lab.nLabel", { n: s.n })} compact /> : null;
                })}
              </div>
              <p className={cx("mt-1 font-mono text-[10.5px]", soft)}>{apart ? t("archive.apart") : t("lab.noClearDiff")}</p>
            </div>
          );
        })}
        {agg.pendingPairs.length > 0 && (
          <p className={cx("mt-3 font-mono text-[10.5px] leading-[1.5]", faint)}>
            {t("archive.pending", { min: agg.minPairSessions })}{" "}
            {agg.pendingPairs.map((p) => t("archive.pendingPair", { a: modelLabel(p.a), b: modelLabel(p.b), n: p.sessions })).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}

function scaleFor(metric: AggregateMetric, stats: AggregateStat[]): [number, number] {
  const fixed = fixedBounds(METRIC_SCALE[metric]);
  if (fixed) return fixed;
  return [0, Math.max(1e-9, ...stats.map((s) => s.range?.[1] ?? s.value ?? 0)) * 1.05];
}

function Whisker({ model, slot, s, metric, scale, tone, sub, compact = false }: { model: string; slot: ModelSlot | undefined; s: AggregateStat; metric: AggregateMetric; scale: [number, number]; tone: Tone; sub: string; compact?: boolean }) {
  const t = useT();
  const ink = tone === "ink";
  const units = { perMin: t("lab.units.perMin"), min: t("lab.units.min") };
  const st = slot ? MODEL_SLOTS[slot - 1] : null;
  const color = st ? `var(${ink ? st.cssVarInk : st.cssVar})` : ink ? "var(--color-ink)" : "var(--color-chalk)";
  const [lo, hi] = scale;
  const pos = (v: number) => `${Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100}%`;
  return (
    <div className={cx("grid items-center gap-x-3", compact ? "grid-cols-[160px_minmax(0,1fr)_56px]" : "grid-cols-[170px_minmax(0,1fr)_56px]")}>
      <span className="min-w-0 truncate">{slot ? <ModelGlyph slot={slot} label={modelLabel(model)} tone={tone} size={11} /> : <span className="font-mono text-[11px]">{modelLabel(model)}</span>}</span>
      <div className="relative h-3">
        <span className={cx("absolute inset-x-0 top-1/2 h-px", ink ? "bg-ink/15" : "bg-chalk/15")} />
        {s.range && <span className="absolute top-1/2 h-[2px] -translate-y-1/2" style={{ left: pos(s.range[0]), width: `calc(${pos(s.range[1])} - ${pos(s.range[0])})`, background: color, opacity: 0.6 }} />}
        {s.value !== null && <span className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: pos(s.value), background: color }} />}
      </div>
      <span className="tnum text-right font-mono text-[11.5px]" style={{ color }}>
        {s.value === null ? t("lab.noData") : formatMetric(s.value, METRIC_SCALE[metric], units)}
      </span>
      <span className={cx("col-start-2 col-end-4 -mt-0.5 font-mono text-[10px]", ink ? "text-ink-faint" : "text-chalk-mute")}>{sub}</span>
    </div>
  );
}
