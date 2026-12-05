"use client";

// The public archive (/archive, LAB-SPEC "Global archive and history",
// prototype #archive): every finished session from everyone who plays, open
// to anyone, with or without a key. Archive stats, a filter by model, the
// latest sessions with their models and main finding (each one replays in the
// game, read only), and "All matches": per-model totals and "A versus B".
// Sessions the server could not replay are self-reported: their models are
// labelled "as stated by the uploader" and they never count in All matches
// (the aggregates only read replay-verified sessions). Background: the class
// wall, as on the landing page.

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchArchiveAggregates, fetchArchiveList, type ArchiveAggregates, type ArchiveList, type ArchiveListItem } from "@/archive/api";
import { formatClock } from "@/config/game";
import { ENGINE_VERSION } from "@/engine/version";
import { useLang, useT } from "@/i18n";
import { findingText } from "@/lab/findings";
import { assignModelSlots, type ModelSlot } from "@/render/modelShapes";
import { modelLabel } from "../lab/LabPanel";
import { ClassWall } from "../landing/ClassWall";
import { ButtonLink } from "../landing/ButtonLink";
import { PLAY_HREF } from "../landing/Landing";
import { LangSwitch } from "../LangSwitch";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";
import { Wordmark } from "../TopBar";
import { AllMatches } from "./AllMatches";
import { replayHref } from "./replay";

const PAGE = 20;

export type Load<T> = { state: "loading" } | { state: "error" } | { state: "ok"; data: T };

/** Playground: fixed responses instead of the API (the model filter still works on them). */
export interface ArchivePageDemo {
  list: Load<ArchiveList>;
  agg: Load<ArchiveAggregates>;
}

export function ArchivePage({ demo, className }: { demo?: ArchivePageDemo; className?: string }) {
  const t = useT();
  const [model, setModel] = useState<string | null>(null);
  const [older, setOlder] = useState(false);
  const [agg, setAgg] = useState<Load<ArchiveAggregates>>(demo?.agg ?? { state: "loading" });
  const [fetched, setList] = useState<Load<ArchiveList>>(demo?.list ?? { state: "loading" });
  const [more, setMore] = useState(false);
  const newest = useRef<string | null>(demo?.list.state === "ok" ? (demo.list.data.items[0]?.createdAt ?? null) : null);
  const list: Load<ArchiveList> =
    demo && fetched.state === "ok" && model ? { state: "ok", data: { ...fetched.data, items: fetched.data.items.filter((i) => i.models.includes(model)) } } : fetched;

  useEffect(() => {
    if (demo) return;
    let live = true;
    fetchArchiveAggregates()
      .then((data) => live && setAgg({ state: "ok", data }))
      .catch(() => live && setAgg({ state: "error" }));
    return () => {
      live = false;
    };
  }, [demo]);

  useEffect(() => {
    if (demo) return;
    let live = true;
    setList({ state: "loading" });
    fetchArchiveList({ model: model ?? undefined, all: older, limit: PAGE })
      .then((data) => {
        if (!live) return;
        if (!model && data.items[0]) newest.current ??= data.items[0].createdAt;
        setList({ state: "ok", data });
      })
      .catch(() => live && setList({ state: "error" }));
    return () => {
      live = false;
    };
  }, [model, older, demo]);

  const loadMore = async () => {
    if (demo || list.state !== "ok" || !list.data.next) return;
    setMore(true);
    try {
      const page = await fetchArchiveList({ model: model ?? undefined, all: older, limit: PAGE, before: list.data.next });
      setList({ state: "ok", data: { items: [...list.data.items, ...page.items], next: page.next } });
    } catch {
      /* keep what is shown; the button stays to try again */
    } finally {
      setMore(false);
    }
  };

  // One shape and hue per model across the page: every model the archive has seen.
  const seen = useMemo(() => {
    const ids = new Set<string>(agg.state === "ok" ? agg.data.models.map((m) => m.model) : []);
    if (list.state === "ok") for (const i of list.data.items) for (const m of i.models) ids.add(m);
    return [...ids].sort();
  }, [agg, list]);
  const slots = useMemo(() => assignModelSlots(seen), [seen]);

  return (
    <main className={cx("relative h-full w-full overflow-hidden bg-room-900", className)}>
      <ClassWall className="absolute inset-0" />
      <div className="relative h-full overflow-y-auto">
        <header className="flex items-center justify-between gap-3 px-[max(16px,4vw)] py-4">
          <Wordmark />
          <span className="flex items-center gap-2">
            <LangSwitch size="md" />
            <ButtonLink href="/" variant="ghost-chalk" size="sm">
              {t("archive.back")}
            </ButtonLink>
          </span>
        </header>

        <div className="mx-auto max-w-[1080px] px-6 pb-16 pt-6">
          <h1 className="font-display text-[clamp(40px,5.4vw,64px)] font-semibold uppercase leading-[1] tracking-[0.01em] text-chalk">{t("archive.title")}</h1>
          <p className="mt-3 max-w-[560px] font-mono text-[16px] leading-[1.55] text-chalk">{t("archive.lead")}</p>

          <Stats agg={agg} newest={newest.current} />

          <div className="mt-8 grid grid-cols-[minmax(0,1fr)_420px] items-start gap-6">
            <section>
              {seen.length > 0 && (
                <>
                  <Label tone="chalk">{t("archive.filter")}</Label>
                  <div role="group" aria-label={t("archive.filter")} className="mt-2 flex flex-wrap gap-1.5">
                    {seen.map((id) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={model === id}
                        onClick={() => setModel((m) => (m === id ? null : id))}
                        className={cx("h-8 border px-2.5 transition-colors", model === id ? "border-chalk bg-chalk/10" : "border-chalk/25 hover:border-chalk/60")}
                      >
                        <ModelGlyph slot={slots.get(id)!} label={modelLabel(id)} size={11} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="mt-5 flex items-baseline justify-between gap-4">
                <Label tone="chalk">{t("archive.latest")}</Label>
                <label className="flex items-center gap-2 font-mono text-[11px] text-chalk-dim">
                  <input type="checkbox" checked={older} onChange={(e) => setOlder(e.target.checked)} className="accent-[var(--color-chalk)]" />
                  {t("archive.showOlder")}
                </label>
              </div>
              <SessionList list={list} slots={slots} filtered={!!model} />
              {list.state === "ok" && list.data.next && (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={more}
                  className="mt-3 h-9 border border-chalk/30 px-4 font-display text-[12px] font-semibold uppercase tracking-[0.14em] text-chalk hover:border-chalk hover:bg-chalk/5 disabled:opacity-50"
                >
                  {more ? t("archive.loading") : t("archive.more")}
                </button>
              )}
            </section>

            <aside className="border border-chalk/15 bg-room-950/80 px-5 py-4">
              {agg.state === "loading" && <p className="font-mono text-[12px] text-chalk-mute">{t("archive.loading")}</p>}
              {agg.state === "error" && <p className="font-mono text-[12px] text-amber">{t("archive.unreachable")}</p>}
              {agg.state === "ok" && <AllMatches agg={agg.data} slots={slots} tone="chalk" />}
              {/* Without a key everything here is open; asking the analyst is not (the Ask bar comes with BRLAB-19). */}
              <p className="mt-5 font-mono text-[11.5px] text-chalk-dim">{t("archive.needKey")}</p>
              <ButtonLink href={PLAY_HREF} variant="primary-chalk" size="md" className="mt-2 w-full">
                {t("landing.begin")}
              </ButtonLink>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}

function Stats({ agg, newest }: { agg: Load<ArchiveAggregates>; newest: string | null }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const num = new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-US");
  const ok = agg.state === "ok" ? agg.data : null;
  const cells: [string, string][] = [
    [t("archive.statSessions"), ok ? num.format(ok.sessions) : "—"],
    [t("archive.statStudents"), ok ? num.format(ok.models.reduce((a, m) => a + m.students, 0)) : "—"],
    [t("archive.statModels"), ok ? num.format(ok.models.length) : "—"],
    [t("archive.statLast"), newest ? ago(newest, lang) : "—"],
  ];
  return (
    <div className="mt-8 grid grid-cols-4 gap-6">
      {cells.map(([k, v]) => (
        <div key={k} className="border-t border-chalk/20 pt-3">
          <Label tone="chalk">{k}</Label>
          <p className="tnum mt-1.5 font-display text-[36px] font-semibold uppercase leading-none text-chalk">{v}</p>
        </div>
      ))}
    </div>
  );
}

/** "4 min ago", in the interface language. */
function ago(iso: string, lang: string): string {
  // Never in the future (a clock ahead of ours reads as "now").
  const s = Math.min(0, Math.round((Date.parse(iso) - Date.now()) / 1000));
  const rtf = new Intl.RelativeTimeFormat(lang === "es" ? "es" : "en", { numeric: "auto" });
  const a = Math.abs(s);
  if (a < 60) return rtf.format(s, "second");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

function SessionList({ list, slots, filtered }: { list: Load<ArchiveList>; slots: Map<string, ModelSlot>; filtered: boolean }) {
  const t = useT();
  if (list.state === "loading") return <p className="mt-3 font-mono text-[12px] text-chalk-mute">{t("archive.loading")}</p>;
  if (list.state === "error") return <p className="mt-3 font-mono text-[12px] text-amber">{t("archive.unreachable")}</p>;
  if (!list.data.items.length) return <p className="mt-3 font-mono text-[12px] text-chalk-dim">{filtered ? t("archive.noneModel") : t("archive.none")}</p>;
  return (
    <ol className="mt-2 flex flex-col gap-2">
      {list.data.items.map((i) => (
        <SessionCard key={i.id} i={i} slots={slots} />
      ))}
    </ol>
  );
}

function SessionCard({ i, slots }: { i: ArchiveListItem; slots: Map<string, ModelSlot> }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const date = useMemo(() => new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { dateStyle: "medium", timeStyle: "short" }), [lang]);
  const older = i.engineVersion !== null && i.engineVersion !== ENGINE_VERSION;
  return (
    <li className="grid grid-cols-[150px_minmax(0,1fr)_auto] items-center gap-x-4 border border-chalk/15 bg-room-950/70 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate font-display text-[19px] font-semibold uppercase leading-tight tracking-[0.02em] text-chalk">{i.seed}</p>
        <p className="tnum font-mono text-[10.5px] uppercase tracking-[0.1em] text-chalk-mute">{date.format(new Date(i.createdAt))}</p>
      </div>
      <div className="min-w-0 font-mono">
        <p className="text-[13px] leading-[1.45] text-chalk">{i.mainFinding ? findingText(i.mainFinding, lang) : <span className="text-chalk-dim">{t("archive.noFinding")}</span>}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-chalk-dim">
          {i.models.map((id) => (
            <ModelGlyph key={id} slot={slots.get(id)!} label={modelLabel(id)} size={10} />
          ))}
          <span className="uppercase tracking-[0.1em]">· {t.n("replay.islands", i.islandCount)}</span>
          {i.durationsMs.length > 0 && <span className="tnum">· {i.durationsMs.map((d) => formatClock(d)).join(" / ")}</span>}
        </p>
        {(!i.replayVerified || older) && (
          <p className="mt-1 flex flex-wrap gap-1.5 text-[9.5px] uppercase tracking-[0.12em] text-chalk-mute">
            {!i.replayVerified && <span className="border border-chalk/25 px-1">{t("archive.stated")}</span>}
            {older && <span className="border border-amber/60 px-1 text-amber">{t("archive.olderEngine")}</span>}
          </p>
        )}
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="tnum font-mono text-[13px] text-chalk-dim">{i.costUsd === null ? "—" : `$${i.costUsd.toFixed(2)}`}</span>
        <ButtonLink href={replayHref("archive", i.id)} variant="ghost-chalk" size="sm">
          {t("archive.replay")}
        </ButtonLink>
      </div>
    </li>
  );
}
