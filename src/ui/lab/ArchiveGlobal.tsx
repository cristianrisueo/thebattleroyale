"use client";

// The Archive tab's Global archive scope: the latest sessions from everyone who
// plays (seed, models, main finding, cost; each one replays in a new tab, so
// the match on screen keeps running) and All matches, the archive's
// model-versus-model comparisons, on the lab's paper. The full list and its
// filters live on the public page.

import { useEffect, useMemo, useState } from "react";
import { fetchArchiveAggregates, fetchArchiveList, type ArchiveAggregates, type ArchiveListItem } from "@/archive/api";
import { useLang, useT } from "@/i18n";
import { findingText } from "@/lab/findings";
import { assignModelSlots } from "@/render/modelShapes";
import { AllMatches } from "../archive/AllMatches";
import { replayHref } from "../archive/replay";
import { Label } from "../primitives";
import { Models, useDateFormat } from "./Archive";
import { Quiet } from "./file/shared";

const LATEST = 8;

export interface GlobalDemo {
  items: ArchiveListItem[];
  agg: ArchiveAggregates;
}

export function ArchiveGlobal({ demo }: { demo?: GlobalDemo }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const date = useDateFormat();
  const [items, setItems] = useState<ArchiveListItem[] | null | "error">(demo?.items ?? null);
  const [agg, setAgg] = useState<ArchiveAggregates | null | "error">(demo?.agg ?? null);
  useEffect(() => {
    if (demo) return;
    let live = true;
    fetchArchiveList({ limit: LATEST })
      .then((l) => live && setItems(l.items))
      .catch(() => live && setItems("error"));
    fetchArchiveAggregates()
      .then((a) => live && setAgg(a))
      .catch(() => live && setAgg("error"));
    return () => {
      live = false;
    };
  }, [demo]);
  const slots = useMemo(() => {
    const ids = new Set<string>(agg && agg !== "error" ? agg.models.map((m) => m.model) : []);
    if (items && items !== "error") for (const i of items) for (const m of i.models) ids.add(m);
    return assignModelSlots([...ids].sort());
  }, [items, agg]);

  return (
    <div className="mt-3 flex flex-col">
      {items === null ? (
        <Quiet>{t("archive.loading")}</Quiet>
      ) : items === "error" ? (
        <p className="py-3 font-mono text-[12px] text-amber-deep">{t("archive.unreachable")}</p>
      ) : items.length === 0 ? (
        <Quiet>{t("archive.none")}</Quiet>
      ) : (
        <>
          <Label>{t("archive.latest")}</Label>
          <ol className="mt-1 flex flex-col">
            {items.map((i) => (
              <li key={i.id} className="grid grid-cols-[120px_minmax(0,1fr)_auto] items-start gap-x-3 border-b rule-ink py-2">
                <div className="min-w-0">
                  <p className="truncate font-display text-[15px] font-semibold uppercase leading-tight tracking-[0.03em] text-ink">{i.seed}</p>
                  <p className="tnum font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">{date.format(new Date(i.createdAt))}</p>
                </div>
                <div className="min-w-0 font-mono text-[12px] leading-[1.45]">
                  <p className="text-ink">{i.mainFinding ? findingText(i.mainFinding, lang) : <span className="text-ink-soft">{t("archive.noFinding")}</span>}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-soft">
                    <Models models={i.models} slots={slots} />
                    <span>· {t.n("replay.islands", i.islandCount)}</span>
                    {!i.replayVerified && <span className="border border-ink/30 px-1 text-[9.5px] uppercase tracking-[0.12em] text-ink-faint">{t("archive.stated")}</span>}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="tnum font-mono text-[12px] text-ink">{i.costUsd === null ? "—" : `$${i.costUsd.toFixed(2)}`}</span>
                  <a href={replayHref("archive", i.id)} target="_blank" rel="noopener" className="font-mono text-[11px] text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink">
                    {t("labArchive.replay")}
                  </a>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="mt-3">
        <a href="/archive" target="_blank" rel="noopener" className="font-mono text-[12px] text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink">
          {t("labArchive.openPublic")}
        </a>
      </p>

      <section className="mt-6 border-t-2 border-ink pt-3">
        {agg === null ? <Quiet>{t("archive.loading")}</Quiet> : agg === "error" ? null : <AllMatches agg={agg} slots={slots} tone="ink" />}
      </section>
    </div>
  );
}
