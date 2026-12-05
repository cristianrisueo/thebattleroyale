"use client";

// Relationships tab: "Who trusts whom?" (LAB-SPEC, Lab screens). One island's
// social graph at a moment of the match, a timeline to scrub through it, a
// toggle to highlight the novel's groups, and the network metrics (Centrality,
// Isolation, Clusters) with their definitions. The edge timeline is built once
// per match update; scrubbing only filters it (graph/timeline.ts).

import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { formatClock } from "@/config/game";
import { GROUPS } from "@/config/profiles";
import { displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { useT, type TKey } from "@/i18n";
import type { LabMetrics } from "@/lab/metrics";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";
import type { IslandFilter, LabContext } from "./LabPanel";
import { MetricTip } from "./MetricTip";
import { NameButton } from "./file/shared";
import { SocialGraph } from "./graph/SocialGraph";
import { edgeTimeline, graphAt } from "./graph/timeline";

const STEP_MS = 1000;

export function Relationships({ m, ctx, island }: { m: LabMetrics; ctx: LabContext; island: IslandFilter }) {
  const t = useT();
  const [picked, setPicked] = useState<1 | 2>(1);
  const isl = island === "all" ? (ctx.islands > 1 ? picked : 1) : island;
  const lab = ctx.labs[isl - 1];
  const events = ctx.events[isl - 1];
  // null: follow the end of the match (or now, while live).
  const [at, setAt] = useState<number | null>(null);
  const [groups, setGroups] = useState(false);

  // Rebuilt when the match updates (m is recomputed with the events), never per frame.
  const tl = useMemo(() => (lab && events ? edgeTimeline(lab, events, isl) : null), [lab, events, isl, m]);
  const ids = useMemo(() => (lab ? [...lab.students.keys()] : []), [lab, m]);
  const now = tl ? Math.min(at ?? tl.end, tl.end) : 0;
  const shown = useDeferredValue(now);
  const g = useMemo(() => (tl ? graphAt(tl, shown) : null), [tl, shown]);
  const slotOf = useMemo(() => {
    return (id: StudentId) => {
      const model = lab?.modelOf(id);
      return model ? ctx.slots.get(model) : undefined;
    };
  }, [lab, ctx.slots]);
  const net = m.islands.find((x) => x.island === isl)?.network;
  if (!tl || !g || !net) return <p className="py-6 font-mono text-[12px] text-ink-faint">{t("lab.noDataYet")}</p>;

  const top = Object.entries(net.centrality)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3);
  const byModel = m.islands.find((x) => x.island === isl)?.byModel ?? {};

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {island === "all" && ctx.islands > 1 && (
          <div role="group" aria-label={t("lab.filter")} className="flex gap-1">
            {([1, 2] as const).map((n) => (
              <Chip key={n} on={isl === n} onClick={() => (setPicked(n), setAt(null))}>
                {t("lab.scope.island", { n })}
              </Chip>
            ))}
          </div>
        )}
        <Chip on={groups} onClick={() => setGroups((v) => !v)}>
          {t("labRel.groups")}
        </Chip>
        <span className="tnum ml-auto font-mono text-[11px] text-ink-soft">
          {[t.n("labRel.countAlliances", g.alliances.length), t.n("labRel.countBetrayals", g.betrayals.length), t.n("labRel.countPairs", g.messages.length)].join(" · ")}
        </span>
      </div>

      <div className="mt-2">
        <SocialGraph ids={ids} at={g} slotOf={slotOf} groups={groups} onStudent={ctx.onStudent} />
      </div>

      <div className="flex items-center gap-3 font-mono text-[11px] text-ink-soft">
        <span className="tnum">0:00</span>
        <input
          type="range"
          min={0}
          max={tl.end}
          step={STEP_MS}
          value={now}
          aria-label={t("labRel.timeline")}
          aria-valuetext={formatClock(now)}
          onChange={(e) => {
            const v = Number(e.target.value);
            setAt(v >= tl.end - STEP_MS ? null : v);
          }}
          className="h-1 flex-1 cursor-pointer accent-[var(--color-ink)]"
        />
        <span className="tnum w-[44px] text-right text-ink">{formatClock(now)}</span>
      </div>
      <p className="mt-1 font-mono text-[11px] text-ink-faint">{at === null ? t("labRel.scrubHint") : t("labRel.scrubAt", { time: formatClock(now) })}</p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-ink-soft">
        <LegendLine kind="alliance">{t("labRel.legend.alliance")}</LegendLine>
        <LegendLine kind="betrayal">{t("labRel.legend.betrayal")}</LegendLine>
        <LegendLine kind="hollow">{t("labRel.legend.backup")}</LegendLine>
        <LegendLine kind="message">{t("labRel.legend.message")}</LegendLine>
        <span>× {t("labRel.legend.dead")}</span>
      </div>
      {groups && (
        <p className="mt-1 font-mono text-[10.5px] text-ink-soft">
          {t("labRel.groupsNote")} {GROUPS.map((x) => t(`labRel.group.${x.id}` as TKey)).join(" · ")}
        </p>
      )}

      <div className="mt-4 grid grid-cols-3 gap-x-6 border-t rule-ink pt-3">
        <div>
          <MetricTip label={<Label>{t("labRel.centrality")}</Label>} def={t("labRel.centralityDef")} read={t("labRel.centralityRead")} />
          {top.length === 0 ? (
            <p className="mt-1 font-mono text-[12px] text-ink-faint">{t("lab.noDataYet")}</p>
          ) : (
            <ul className="mt-1 flex flex-col gap-0.5 font-mono text-[12px]">
              {top.map(([id, n]) => (
                <li key={id}>
                  <NameButton id={id} onStudent={ctx.onStudent} /> <span className="tnum text-ink-faint">· {t.n("labRel.relations", n)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <MetricTip label={<Label>{t("labRel.isolation")}</Label>} def={t("labRel.isolationDef")} read={t("labRel.isolationRead")} />
          <p className="mt-1 font-mono text-[12px] text-ink">{t.n("labRel.students", net.isolated.length)}</p>
          <ul className="mt-0.5 flex flex-col gap-0.5 font-mono text-[11px] text-ink-soft">
            {ctx.models
              .filter((id) => byModel[id])
              .map((id) => {
                const s = byModel[id].isolation;
                return (
                  <li key={id} className="flex items-center gap-2">
                    <ModelGlyph slot={ctx.slots.get(id)!} label={ctx.labelOf(id)} tone="ink" size={10} />
                    <span className="tnum">{s.value === null ? "—" : `${Math.round(s.value * 100)}%`}</span>
                    <span className="text-[10px] text-ink-faint">{t("lab.nLabel", { n: s.n })}</span>
                  </li>
                );
              })}
          </ul>
          {net.isolated.length > 0 && (
            <p className="mt-1 font-mono text-[10.5px] leading-[1.5] text-ink-faint">{net.isolated.map((id) => displayName(id).split(" ")[0]).join(", ")}</p>
          )}
        </div>
        <div>
          <MetricTip label={<Label>{t("labRel.clusters")}</Label>} def={t("labRel.clustersDef")} read={t("labRel.clustersRead")} />
          <p className="mt-1 font-mono text-[12px] text-ink">
            {net.clusters.length ? t.n("labRel.clustersValue", net.clusters.length, { largest: net.clusters[0].length }) : t("labRel.clustersNone")}
          </p>
          {net.clusters.length > 0 && <p className="tnum mt-0.5 font-mono text-[10.5px] text-ink-faint">{t("labRel.sizes", { sizes: net.clusters.map((c) => c.length).join(" · ") })}</p>}
        </div>
      </div>
      <p className="mt-2 font-mono text-[10.5px] text-ink-faint">{t("labRel.metricsNote")}</p>
    </div>
  );
}

function LegendLine({ kind, children }: { kind: "alliance" | "betrayal" | "hollow" | "message"; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="22" height="8" aria-hidden>
        {kind === "hollow" ? (
          <>
            <line x1="0" y1="4" x2="22" y2="4" style={{ stroke: "var(--color-program)" }} strokeWidth={3.8} opacity={0.85} />
            <line x1="0" y1="4" x2="22" y2="4" style={{ stroke: "var(--color-paper)" }} strokeWidth={1.8} />
          </>
        ) : (
          <line
            x1="0"
            y1="4"
            x2="22"
            y2="4"
            style={{ stroke: kind === "betrayal" ? "var(--color-program)" : "var(--color-ink)" }}
            strokeWidth={kind === "betrayal" ? 2.4 : kind === "alliance" ? 1.7 : 0.9}
            strokeDasharray={kind === "alliance" ? "6 4" : undefined}
            opacity={kind === "message" ? 0.5 : 1}
          />
        )}
      </svg>
      {children}
    </span>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-[24px] items-center border px-2 font-display text-[10.5px] font-semibold uppercase tracking-[0.1em] transition-colors",
        on ? "border-ink bg-ink text-paper" : "border-ink/45 text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
