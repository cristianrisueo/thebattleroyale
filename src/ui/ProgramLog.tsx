"use client";

// The Program Log: a live chronicle of the match on the right-hand paper
// sheet. Newest first, grouped by in-world hour, filterable. Every name opens
// that student's dossier; every sector code flashes the sector on the map.
// Movement and decisions are deliberately absent (they live in the dossier).

import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { glue } from "./glue";
import { audio, fx } from "@/audio/engine";
import { formatClock, worldClock } from "@/config/game";
import { getT, useT, type Translator } from "@/i18n";
import { LOG_FILTERS, matchesFilter, type LogEntry, type LogFilter, type MatchLog } from "@/store/log";
import { paText } from "@/store/view";
import { Kanji, Label, cx } from "./primitives";
import { Segs, type SegHandlers } from "./Segs";

function hourLabel(t: number, tr: Translator): string {
  const w = worldClock(t);
  return tr("time.dayAt", { day: w.day, time: `${String(w.hour).padStart(2, "0")}:00` });
}

function inWorld(t: number): string {
  return worldClock(t).label.split(" · ")[1];
}

function Marker({ kind }: { kind: LogEntry["kind"] }) {
  switch (kind) {
    case "death":
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="mt-[3px] text-program" aria-hidden>
          <path d="M1.5 1.5 L8.5 8.5 M8.5 1.5 L1.5 8.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case "zone_announced":
      return <span className="mt-[3px] block h-[9px] w-[9px] border-[1.5px] border-amber" aria-hidden />;
    case "loot":
      return <span className="ml-[1px] mt-[3px] block h-[7px] w-[7px] rotate-45 border-[1.5px] border-ink" aria-hidden />;
    case "zone_active":
      return <span className="mt-[3px] block h-[9px] w-[9px] bg-ink" aria-hidden />;
    case "alliance_formed":
      return <span className="mt-[1px] block font-mono text-[11px] font-semibold leading-none text-ink">+</span>;
    case "betrayal":
      return <span className="mt-[1px] block font-mono text-[11px] font-semibold leading-none text-program">×</span>;
    case "alliance_declined":
      return <span className="mt-[1px] block font-mono text-[11px] leading-none text-ink-faint">–</span>;
    case "say":
    case "proposal":
      return <span className="mt-[1px] block font-mono text-[11px] leading-none text-ink-faint">“</span>;
    default:
      return <span className="mt-[5px] block h-[3px] w-[3px] bg-ink-faint" aria-hidden />;
  }
}

function departSegs(ids: string[]): LogEntry["segs"] {
  const t = getT();
  const n = ids.length;
  if (n === 1) return [t("log.departOne"), { id: ids[0] }];
  const head = n === 42 ? t("log.departAll") : t("log.departMany", { n });
  return [head, { id: ids[0] }, n > 2 ? " … " : t("log.and"), { id: ids[n - 1] }];
}

/** Coalesced deaths: one line, expandable to the clickable list of names. */
function GroupDeath({ e, h, fresh }: { e: LogEntry; h: SegHandlers; fresh: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ids = e.ids ?? [];
  return (
    <div className={cx("font-mono text-[11.5px] leading-[1.45] text-ink", fresh && "type-in")}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-left hover:underline" title={open ? t("log.hideNames") : t("log.showNames")}>
        <span aria-hidden className="mr-1 inline-block w-2 text-ink-faint">{open ? "−" : "+"}</span>
      </button>
      <Segs segs={e.segs} h={h} />
      {open && (
        <div className="mt-0.5 pl-3 text-[11px] text-ink-soft">
          <Segs segs={ids.flatMap((id, i) => (i ? [", ", { id }] : [{ id }]))} h={h} />
        </div>
      )}
    </div>
  );
}

const Row = memo(function Row({ e, h, fresh }: { e: LogEntry; rev: number; h: SegHandlers; fresh: boolean }) {
  const t = useT();
  const times = (
    <>
      <span className="tnum pt-px font-mono text-[10px] text-ink-faint">{formatClock(e.t)}</span>
      <span className="tnum pt-px font-mono text-[10px] text-ink-faint">{inWorld(e.t)}</span>
    </>
  );

  if (e.kind === "announcement") {
    return (
      <div className={cx("my-1.5 border border-ink/35 bg-ink/[0.035] px-3 py-2", fresh && "log-in")}>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-amber-deep">{t("pa.label")}</span>
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink-soft">{e.speaker === "Instructor Sakamochi" ? t("pa.instructor") : e.speaker}</span>
            <Kanji className="text-[10px] text-ink-faint">校内放送</Kanji>
          </span>
          <span className="tnum font-mono text-[10px] text-ink-faint">
            {formatClock(e.t)} · {inWorld(e.t)}
          </span>
        </div>
        <p className={cx("mt-1 font-mono text-[11.5px] leading-[1.5] text-ink", fresh && "type-in")}>{glue(e.pa ? paText(t, { id: 0, atMs: e.t, speaker: e.speaker ?? "", text: e.text ?? "", source: e.source ?? "template", ...e.pa }) : (e.text ?? ""))}</p>
      </div>
    );
  }

  if (e.kind === "start" || e.kind === "end") {
    return (
      <div className={cx("grid grid-cols-[34px_38px_14px_minmax(0,1fr)] items-start gap-x-2 border-y rule-ink py-2", fresh && "log-in")}>
        {times}
        <span />
        <span className={cx("font-display text-[13px] font-semibold uppercase leading-snug tracking-[0.08em] text-ink", fresh && "type-in")}>
          <Segs segs={e.segs} h={h} />
        </span>
      </div>
    );
  }

  const quoted = e.kind === "say" || e.kind === "proposal";
  const tone =
    e.kind === "betrayal" ? "text-program" : e.kind === "zone_announced" ? "text-amber-deep" : e.kind === "alliance_declined" || e.kind === "depart" ? "text-ink-faint" : quoted ? "text-ink-soft" : "text-ink";
  const rule = e.kind === "death" || e.kind === "betrayal" ? "border-l-2 border-program pl-2 -ml-[10px]" : "";

  return (
    <div className={cx("grid grid-cols-[34px_38px_14px_minmax(0,1fr)] items-start gap-x-2 py-[3px]", fresh && "log-in")}>
      {times}
      <Marker kind={e.kind} />
      <div className={cx("min-w-0", rule)}>
        {e.kind === "death" && (e.ids?.length ?? 0) > 1 ? (
          <GroupDeath e={e} h={h} fresh={fresh} />
        ) : (
        <div className={cx("font-mono text-[11.5px] leading-[1.45]", tone, quoted && "truncate", fresh && "type-in")} title={quoted ? e.quote : undefined}>
          <Segs segs={e.kind === "depart" ? departSegs(e.ids ?? []) : e.segs} h={h} />
          {quoted && e.quote && <span className="text-ink"> “{e.quote}”</span>}
        </div>
        )}
      </div>
    </div>
  );
});

export function ProgramLog({
  log,
  version,
  remaining,
  total,
  activeZones,
  worldClockLabel,
  ended = false,
  h,
  initialFilter = "all",
  animateNew = true,
  island,
}: {
  log: MatchLog;
  version: number;
  remaining: number;
  total: number;
  activeZones: number;
  worldClockLabel: string;
  ended?: boolean;
  h: SegHandlers;
  initialFilter?: LogFilter;
  animateNew?: boolean;
  /** Two-island sessions: the title names the island ("Program Log · Island 2"). */
  island?: 1 | 2;
}) {
  const [filter, setFilter] = useState<LogFilter>(initialFilter);
  const listRef = useRef<HTMLDivElement>(null);
  const atTop = useRef(true);
  const seenKey = useRef(log.lastKey);
  // Entries above this key arrived after mount and get the slide/type-in animation.
  const [baseline] = useState(() => (animateNew ? log.lastKey : Infinity));
  const [unseen, setUnseen] = useState(0);
  const t = useT();
  const title = island ? `${t("log.title")} · ${t("topbar.island", { n: island })}` : t("log.title");

  const shown = useMemo(() => {
    const out: LogEntry[] = [];
    for (let i = log.entries.length - 1; i >= 0; i--) if (matchesFilter(log.entries[i], filter)) out.push(log.entries[i]);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, version, filter]);

  const counts = useMemo(() => {
    const c: Record<LogFilter, number> = { all: 0, deaths: 0, alliances: 0, zones: 0, announcements: 0, messages: 0 };
    for (const e of log.entries) for (const f of LOG_FILTERS) if (matchesFilter(e, f.id)) c[f.id]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, version]);

  // Keep the reader's place: new entries are prepended, so when scrolled down
  // we shift by the added height instead of jumping; at the top we stay at 0.
  const prevHeight = useRef(0);
  // Read before React commits the new rows (a layout effect would see the new height).
  // eslint-disable-next-line react-hooks/refs
  if (listRef.current) prevHeight.current = listRef.current.scrollHeight;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (atTop.current) {
      el.scrollTop = 0;
      seenKey.current = log.lastKey;
      setUnseen(0);
    } else {
      el.scrollTop += el.scrollHeight - prevHeight.current;
      let n = 0;
      for (const e of shown) {
        if (e.key <= seenKey.current) break;
        n++;
      }
      setUnseen(n);
    }
  }, [shown, log]);

  const onFilter = (f: LogFilter) => {
    audio.play(fx.uiClick);
    setFilter(f);
    atTop.current = true;
  };

  // Rows with in-world hour headers.
  const rows: React.ReactNode[] = [];
  let lastHour = "";
  for (const e of shown) {
    const hl = hourLabel(e.t, t);
    if (hl !== lastHour) {
      lastHour = hl;
      rows.push(
        <div key={`h${e.key}`} className="mb-1 mt-3 flex items-center gap-3 first:mt-0">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-ink-soft">{hl}</span>
          <span className="h-px flex-1 bg-ink/15" />
        </div>,
      );
    }
    rows.push(<Row key={e.key} e={e} rev={e.rev} h={h} fresh={e.key > baseline} />);
  }

  return (
    <article className="paper relative flex h-full w-full flex-col overflow-hidden px-7 pb-4 pt-6 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">
      <header className="border-b-2 border-ink pb-3">
        <div className="flex items-start justify-between gap-6">
          <div>
            <Label>{t("log.fileNo", { title })}</Label>
            <h2 className="mt-1.5 font-display text-[30px] font-semibold uppercase leading-[0.95] tracking-[0.02em] text-ink">{title}</h2>
          </div>
          <div className="text-right">
            <Label>{t("log.inWorldTime")}</Label>
            <div className="tnum mt-1.5 font-display text-[20px] font-medium uppercase leading-none tracking-[0.04em] text-ink">{t.worldClock(worldClockLabel)}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-x-4">
          <Stat label={t("log.remaining")} value={<>{remaining}<span className="text-[12px] text-ink-faint"> / {total}</span></>} />
          <Stat label={t("log.deaths")} value={log.deaths} red={log.deaths > 0} />
          <Stat label={t("log.alliances")} value={<>{log.alliancesFormed}<span className="text-[11px] text-ink-faint"> {t("log.formed")} · </span><span className={log.alliancesBroken ? "text-program" : undefined}>{log.alliancesBroken}</span><span className="text-[11px] text-ink-faint"> {t("log.broken")}</span></>} />
          <Stat label={t("log.forbiddenZones")} value={<>{activeZones}<span className="text-[11px] text-ink-faint"> {t("log.active")}</span></>} />
        </div>
      </header>

      <div className="flex flex-wrap gap-1 border-b rule-ink py-2.5">
        {LOG_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onFilter(f.id)}
            className={cx(
              "inline-flex h-[22px] items-center gap-1 border px-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors",
              filter === f.id ? "border-ink bg-ink text-paper" : "border-ink/45 text-ink-soft hover:border-ink hover:text-ink",
            )}
            style={{ outline: filter === f.id ? "1px solid var(--color-ink)" : undefined, outlineOffset: 1 }}
            aria-pressed={filter === f.id}
          >
            {t(`log.filters.${f.id}`)}
            <span className={cx("tnum font-mono text-[10px] font-normal tracking-normal", filter === f.id ? "text-paper/70" : "text-ink-faint")}>{counts[f.id]}</span>
          </button>
        ))}
      </div>

      <div className="relative min-h-0 flex-1">
        {unseen > 0 && (
          <button
            type="button"
            onClick={() => listRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
            className="absolute left-1/2 top-2 z-10 h-6 -translate-x-1/2 bg-ink px-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-paper shadow-[0_6px_14px_-6px_rgba(0,0,0,0.5)] hover:bg-program"
          >
            {t.n("log.newEntries", unseen)}
          </button>
        )}
        <div
          ref={listRef}
          className="no-scrollbar h-full overflow-y-auto overscroll-contain pb-2 pl-[10px] pt-3 [overflow-anchor:none]"
          onScroll={(ev) => {
            const top = ev.currentTarget.scrollTop < 6;
            atTop.current = top;
            if (top && unseen) {
              seenKey.current = log.lastKey;
              setUnseen(0);
            }
          }}
        >
          {rows.length ? rows : <p className="py-6 font-mono text-[11.5px] text-ink-faint">{t("log.empty")}</p>}
        </div>
      </div>

      <footer className="flex items-center justify-between border-t rule-ink pt-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-faint">
          {ended ? t("log.recordClosed") : t("log.recording")} · {t.n("log.entries", counts.all)}
        </span>
        {ended ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">{t("log.fullRecord")}</span>
        ) : (
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-program blink-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-program">{t("log.rec")}</span>
          </span>
        )}
      </footer>
    </article>
  );
}

function Stat({ label, value, red }: { label: string; value: React.ReactNode; red?: boolean }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className={cx("tnum mt-1 font-display text-[22px] font-medium leading-none", red ? "text-program" : "text-ink")}>{value}</div>
    </div>
  );
}
