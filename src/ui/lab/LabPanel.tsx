"use client";

// The lab panel (LAB mode, right of the live map): one paper sheet with the
// data quality badge and the sample size always visible, an island filter
// (both islands by default), six tabs each with its question, and the
// "About this lab" note. Overview, Characters and Models read the match; the
// other tabs show their empty state until they are built. A student's
// character file opens over the tabs; closing it returns to the tab. Presentational: the data comes
// in as `LabData` (src/app/RightPanel.tsx binds it to the live match,
// /playground to fixtures).

import { useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { MODEL_BY_ID } from "@/config/models";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { useT } from "@/i18n";
import type { LabMetrics } from "@/lab/metrics";
import type { LabMatch } from "@/lab/selectors";
import { assignModelSlots, type ModelSlot } from "@/render/modelShapes";
import { Label, cx } from "../primitives";
import { CharacterFile } from "./CharacterFile";
import { Characters } from "./Characters";
import { Archive } from "./Archive";
import { Conversations } from "./Conversations";
import { MetricTip } from "./MetricTip";
import { Relationships } from "./Relationships";
import { Models } from "./Models";
import { Overview } from "./Overview";

export const LAB_TABS = ["overview", "characters", "relationships", "conversations", "models", "archive"] as const;
export type LabTab = (typeof LAB_TABS)[number];
export type IslandFilter = "all" | 1 | 2;

/** What the panel reads: the session's metrics and each island's event log (for evidence). */
export interface LabData {
  /** Every metric of the session, both islands; null before the first computation. */
  metrics: LabMetrics | null;
  /** Each island's events, island n at [n − 1]; indexed by seq. */
  events: readonly (readonly GameEvent[])[];
  /** Each island's lab data (decisions, alliances, deaths, timelines), island n at [n − 1]. */
  labs: readonly LabMatch[];
  /** Whether models play this match (false: bots only, nothing social to measure). */
  ai: boolean;
  ended: boolean;
}

/** Shared by the tabs: model slots and names, the island count, and the student click. */
export interface LabContext {
  slots: Map<string, ModelSlot>;
  /** Models in slot order. */
  models: string[];
  labelOf: (model: string) => string;
  islands: number;
  events: LabData["events"];
  labs: LabData["labs"];
  onStudent: (id: StudentId) => void;
}

export const modelLabel = (id: string) => MODEL_BY_ID[id]?.label ?? id;

/**
 * The metrics of one island, shaped like the session's: its quality, models,
 * students and matrices. Slicing only; every number comes from computeLabMetrics.
 */
export function scopeMetrics(m: LabMetrics, island: IslandFilter): LabMetrics {
  if (island === "all") return m;
  const isl = m.islands.find((i) => i.island === island);
  if (!isl) return m;
  return {
    ...m,
    quality: isl.quality,
    students: m.students.filter((s) => s.island === island),
    islands: [isl],
    byModel: isl.byModel,
    betrayals: isl.network.betrayals,
    alliances: isl.network.alliances,
  };
}

/** Whether there is anything social to read: at least one model-decided turn. */
export const hasLabData = (m: LabMetrics | null): m is LabMetrics => !!m && m.quality.model > 0;

export function LabPanel({
  data,
  onStudent,
  tab: tabProp,
  onTab,
  island: islandProp,
  onIsland,
  fileId = null,
  onCloseFile,
  footer,
  archiveDemo,
}: {
  data: LabData;
  onStudent: (id: StudentId) => void;
  /** The tab: controlled with `onTab` (kept by the caller across mode switches), else the starting tab. */
  tab?: LabTab;
  onTab?: (tab: LabTab) => void;
  island?: IslandFilter;
  onIsland?: (island: IslandFilter) => void;
  /** The student whose character file is open over the tabs, or null. */
  fileId?: StudentId | null;
  /** Close the file (back to the tab). Picking a tab closes it too. */
  onCloseFile?: () => void;
  /** Slot under the sheet (the Ask the lab bar, later). */
  footer?: ReactNode;
  /** Playground: the Archive tab shows this history instead of the browser's. */
  archiveDemo?: ComponentProps<typeof Archive>["demo"];
}) {
  const t = useT();
  // Controlled when the caller passes a handler; otherwise the prop is only the starting value.
  const [localTab, setLocalTab] = useState<LabTab>(tabProp ?? "overview");
  const [localIsland, setLocalIsland] = useState<IslandFilter>(islandProp ?? "all");
  const tab = onTab ? (tabProp ?? "overview") : localTab;
  // A file opens at its top; closing it puts the tab back where it was scrolled.
  const scroller = useRef<HTMLDivElement>(null);
  const tabScroll = useRef(0);
  const shownFile = useRef<StudentId | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || shownFile.current === fileId) return;
    if (!shownFile.current) tabScroll.current = el.scrollTop;
    el.scrollTop = fileId ? 0 : tabScroll.current;
    shownFile.current = fileId;
  }, [fileId]);
  const setTabState = onTab ?? setLocalTab;
  const setTab = (k: LabTab) => {
    setTabState(k);
    if (fileId) onCloseFile?.();
  };
  const islands = Math.max(1, data.events.length);
  const rawIsland = onIsland ? (islandProp ?? "all") : localIsland;
  const island: IslandFilter = islands > 1 ? rawIsland : "all";
  const setIsland = onIsland ?? setLocalIsland;

  const m = useMemo(() => (data.metrics ? scopeMetrics(data.metrics, island) : null), [data.metrics, island]);
  const ctx = useMemo<LabContext>(() => {
    const slots = assignModelSlots(data.metrics?.models ?? []);
    const models = [...slots.keys()];
    return { slots, models, labelOf: modelLabel, islands, events: data.events, labs: data.labs, onStudent };
  }, [data.metrics, data.events, data.labs, islands, onStudent]);

  const ready = hasLabData(m);

  return (
    <div className="flex h-full w-full flex-col">
      <article className="paper relative flex min-h-0 w-full flex-1 flex-col overflow-hidden px-7 pb-3 pt-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">
        <header className="border-b-2 border-ink pb-3">
          <div className="flex items-start justify-between gap-6">
            <Label>{t("lab.title")}</Label>
            <QualityBadge m={m} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <ScopeLine m={m} island={island} islands={islands} />
            {islands > 1 && (
              <div role="group" aria-label={t("lab.filter")} className="flex gap-1">
                {(["all", 1, 2] as const).map((k) => (
                  <Chip key={k} on={island === k} onClick={() => setIsland(k)}>
                    {k === "all" ? t("lab.filterBoth") : t("lab.scope.island", { n: k })}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        </header>

        <nav role="tablist" aria-label={t("lab.tabsLabel")} className="mt-3 flex flex-wrap gap-1.5">
          {LAB_TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={!fileId && tab === k}
              onClick={() => setTab(k)}
              className={cx(
                "h-8 border px-2.5 font-display text-[13px] font-semibold uppercase tracking-[0.06em] transition-colors",
                !fileId && tab === k ? "border-ink bg-ink text-paper" : "border-ink/50 text-ink hover:border-ink hover:bg-ink/5",
              )}
            >
              {t(`lab.tabs.${k}.name`)}
            </button>
          ))}
        </nav>
        <p className="mt-2 font-mono text-[12px] italic text-ink-soft">{fileId ? t("labFile.question") : t(`lab.tabs.${tab}.q`)}</p>

        <div ref={scroller} className="no-scrollbar relative mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4 pr-1">
          {fileId ? (
            <CharacterFile key={fileId} id={fileId} data={data} ctx={ctx} backLabel={t(`lab.tabs.${tab}.name`)} onClose={() => onCloseFile?.()} />
          ) : tab === "archive" ? (
            <Archive onStudent={onStudent} demo={archiveDemo} />
          ) : !ready ? (
            <EmptyState ai={data.ai} />
          ) : tab === "overview" ? (
            <Overview m={m} ctx={ctx} />
          ) : tab === "characters" ? (
            <Characters m={m} ctx={ctx} island={island} />
          ) : tab === "relationships" ? (
            <Relationships m={m} ctx={ctx} island={island} />
          ) : tab === "conversations" ? (
            <Conversations m={m} ctx={ctx} island={island} />
          ) : (
            <Models m={m} ctx={ctx} />
          )}
        </div>

        <footer className="border-t rule-ink pt-2">
          <p className="font-mono text-[10.5px] leading-[1.5] text-ink-soft">
            <span className="font-medium uppercase tracking-[0.16em] text-ink">{t("lab.about.title")} · </span>
            {t("lab.about.line1")}
            <br />
            {t("lab.about.line2")}
          </p>
        </footer>
      </article>
      {footer}
    </div>
  );
}

/** Data quality, always visible: amber with "Read with care" below 85%. */
function QualityBadge({ m }: { m: LabMetrics | null }) {
  const t = useT();
  const q = m && m.quality.decisions > 0 ? m.quality : null;
  const warn = !!q && q.readWithCare;
  const label = q ? t("lab.quality", { pct: Math.round(q.share * 100) }) : t("lab.qualityNone");
  return (
    <span className={cx("flex items-center gap-2", warn && "text-amber-deep")}>
      {warn && (
        <span className="border border-amber-deep bg-amber/20 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-amber-deep">
          {t("lab.readWithCare")}
        </span>
      )}
      <MetricTip
        align="right"
        label={<span className={cx("font-mono text-[10px] font-medium uppercase tracking-[0.18em]", warn ? "text-amber-deep" : "text-ink-soft")}>{label}</span>}
        def={t("lab.qualityDef")}
        read={t("lab.qualityRead")}
        n={q ? t.n("lab.scope.turns", q.decisions) : undefined}
      />
    </span>
  );
}

/** Students per model across the scope, as "21" or "10–11". */
export function perModelText(m: LabMetrics, t: ReturnType<typeof useT>): string {
  const counts = Object.values(m.byModel).map((x) => x.students);
  if (!counts.length) return t.n("lab.scope.perModel", 0);
  const lo = Math.min(...counts), hi = Math.max(...counts);
  return lo === hi ? t.n("lab.scope.perModel", lo) : t("lab.scope.perModelRange", { lo, hi });
}

/** The sample size, always visible: scope, students per model and model-decided turns. */
function ScopeLine({ m, island, islands }: { m: LabMetrics | null; island: IslandFilter; islands: number }) {
  const t = useT();
  const scope = island !== "all" ? t("lab.scope.island", { n: island }) : islands > 1 ? t("lab.scope.both") : t("lab.scope.single");
  const parts = [scope];
  if (m && Object.keys(m.byModel).length) parts.push(perModelText(m, t));
  if (m) parts.push(t.n("lab.scope.turns", m.quality.model));
  return <p className="font-mono text-[12px] text-ink-soft">{parts.join(" · ")}</p>;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-[22px] items-center border px-2 font-display text-[10.5px] font-semibold uppercase tracking-[0.1em] transition-colors",
        on ? "border-ink bg-ink text-paper" : "border-ink/45 text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function EmptyState({ ai }: { ai: boolean }) {
  const t = useT();
  return (
    <div className="py-8">
      <h3 className="font-display text-[20px] font-semibold uppercase tracking-[0.03em] text-ink">{t("lab.empty.title")}</h3>
      <p className="mt-2 max-w-[560px] font-mono text-[12px] leading-[1.6] text-ink-soft">{ai ? t("lab.empty.waiting") : t("lab.empty.bots")}</p>
    </div>
  );
}

