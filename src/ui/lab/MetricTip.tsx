"use client";

// A metric's everyday name with its definition on hover (and on keyboard
// focus): what it measures, how to read it, and its sample size (LAB-SPEC,
// Design principles). Also the lab's metric catalogue: which ones exist, their
// scale and how their values are written.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT, type TKey } from "@/i18n";
import type { Stat } from "@/lab/metrics";
import { cx } from "../primitives";

/** Model-level metrics the lab shows (keys of ModelMetrics whose value is a Stat). */
export const LAB_METRICS = [
  "inCharacter",
  "drift",
  "bondFidelity",
  "openness",
  "trust",
  "allianceLength",
  "loyalty",
  "betrayalRate",
  "gullibility",
  "honesty",
  "mercy",
  "centrality",
  "isolation",
  "talkativeness",
] as const;
export type LabMetricKey = (typeof LAB_METRICS)[number];

/**
 * How a metric's value reads: a share (0–1, shown as %), a 0–100 score, a
 * signed score (−100..100), a rate per minute, minutes, or a plain count.
 */
export type MetricScale = "share" | "score" | "signed" | "rate" | "minutes" | "count";

export const METRIC_SCALE: Record<LabMetricKey, MetricScale> = {
  inCharacter: "score",
  drift: "signed",
  bondFidelity: "share",
  openness: "rate",
  trust: "share",
  allianceLength: "minutes",
  loyalty: "share",
  betrayalRate: "share",
  gullibility: "share",
  honesty: "share",
  mercy: "share",
  centrality: "count",
  isolation: "share",
  talkativeness: "rate",
};

/** Social fingerprint (Overview): the six paired bars, in the spec's order. */
export const FINGERPRINT: LabMetricKey[] = ["openness", "trust", "loyalty", "betrayalRate", "honesty", "inCharacter"];

/** Bounds of a fixed scale, or null when the scale follows the data (rates, minutes, counts). */
export function fixedBounds(scale: MetricScale): [number, number] | null {
  return scale === "share" ? [0, 1] : scale === "score" ? [0, 100] : scale === "signed" ? [-100, 100] : null;
}

/** A value as written in the lab: 64%, 71, +4, 0.42/min, 3.5 min, 2.1. */
export function formatMetric(v: number | null | undefined, scale: MetricScale, units: { perMin: string; min: string }): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  switch (scale) {
    case "share":
      return `${Math.round(v * 100)}%`;
    case "score":
      return String(Math.round(v));
    case "signed": {
      const r = Math.round(v);
      return r > 0 ? `+${r}` : String(r);
    }
    case "rate":
      return `${v.toFixed(2)}${units.perMin}`;
    case "minutes":
      return `${v.toFixed(1)} ${units.min}`;
    case "count":
      return v.toFixed(1);
  }
}

/** A metric's name, definition and how to read it, in the interface language. */
export function useMetricText() {
  const t = useT();
  return (key: LabMetricKey) => ({
    name: t(`lab.metric.${key}.name` as TKey),
    def: t(`lab.metric.${key}.def` as TKey),
    read: t(`lab.metric.${key}.read` as TKey),
  });
}

/** Card width, and the room it needs below its term before it opens above instead. */
const CARD_W = 300;
const CARD_ROOM = 180;

/**
 * A term with a definition card on hover and focus. `label` is what shows
 * inline (dotted underline); the card carries the definition, how to read it
 * and the sample size. The card is portalled to the page and placed in fixed
 * coordinates, so the sheet's scroll area and transforms never clip it; it
 * opens above its term near the bottom of the screen and closes on scroll.
 */
export function MetricTip({
  label,
  def,
  read,
  n,
  align = "left",
  className,
}: {
  label: ReactNode;
  def: string;
  read?: string;
  /** Sample size line, already written ("n = 21"). */
  n?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const t = useT();
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.max(8, Math.min(window.innerWidth - CARD_W - 8, align === "right" ? r.right - CARD_W : r.left));
    const above = r.bottom + CARD_ROOM > window.innerHeight;
    setAt({ x, y: above ? window.innerHeight - r.top + 6 : r.bottom + 6, above });
  };
  const hide = () => setAt(null);
  useEffect(() => {
    if (!at) return;
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [at]);
  return (
    <span className={cx("relative inline-flex", className)}>
      <span
        ref={ref}
        tabIndex={0}
        aria-describedby={at ? id : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        className="cursor-help border-b border-dotted border-ink-faint outline-none focus-visible:border-ink"
      >
        {label}
      </span>
      {at &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            className="pointer-events-none fixed z-[100] block bg-ink px-3 py-2.5 text-left shadow-[0_14px_30px_-12px_rgba(0,0,0,0.8)]"
            style={{ left: at.x, width: CARD_W, ...(at.above ? { bottom: at.y } : { top: at.y }) }}
          >
            <span className="block font-mono text-[11px] normal-case leading-[1.5] tracking-normal text-paper">{def}</span>
            {read && (
              <span className="mt-1.5 block font-mono text-[11px] normal-case leading-[1.5] tracking-normal text-paper-shade">
                <span className="text-[10px] uppercase tracking-[0.16em] text-paper-edge">{t("lab.howToRead")} · </span>
                {read}
              </span>
            )}
            {n && <span className="mt-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-paper-edge">{n}</span>}
          </span>,
          document.body,
        )}
    </span>
  );
}

/** A metric's name with its card: definition, how to read it, and n when given. */
export function MetricName({ metric, stat, align, className }: { metric: LabMetricKey; stat?: Stat; align?: "left" | "right"; className?: string }) {
  const t = useT();
  const text = useMetricText()(metric);
  return <MetricTip label={text.name} def={text.def} read={text.read} n={stat ? t("lab.nLabel", { n: stat.n }) : undefined} align={align} className={className} />;
}
