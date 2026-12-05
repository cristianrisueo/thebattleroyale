"use client";

// "Why an island?": the project's reason to exist, in Cristian's words. A
// Program-file sheet over the darkened class. The text comes word for word
// from the prototype through the i18n files; do not edit it without his review.

import Link from "next/link";
import { useT, type TKey } from "@/i18n";
import { LangSwitch } from "../LangSwitch";
import { Wordmark } from "../TopBar";
import { Label, Stamp, cx } from "../primitives";
import { ButtonLink } from "./ButtonLink";
import { ClassWall } from "./ClassWall";
import { ARCHIVE_HREF, PLAY_HREF } from "./Landing";

type Block = { p: TKey } | { figure: true } | { results: true };

const SECTIONS: { title: TKey; blocks: Block[] }[] = [
  { title: "paper.sections.s1.title", blocks: [{ p: "paper.sections.s1.p1" }, { p: "paper.sections.s1.p2" }] },
  {
    title: "paper.sections.s2.title",
    blocks: [{ p: "paper.sections.s2.p1" }, { p: "paper.sections.s2.p2" }, { figure: true }, { p: "paper.sections.s2.p3" }],
  },
  { title: "paper.sections.s3.title", blocks: [{ p: "paper.sections.s3.p1" }, { p: "paper.sections.s3.p2" }, { p: "paper.sections.s3.p3" }] },
  { title: "paper.sections.s4.title", blocks: [{ p: "paper.sections.s4.p1" }, { p: "paper.sections.s4.p2" }] },
  { title: "paper.sections.s5.title", blocks: [{ p: "paper.sections.s5.p1" }, { results: true }] },
  { title: "paper.sections.s6.title", blocks: [{ p: "paper.sections.s6.p1" }, { p: "paper.sections.s6.p2" }] },
];

export function Paper() {
  const t = useT();
  return (
    <main className="relative h-full w-full overflow-hidden bg-room-900">
      <ClassWall tone="deep" className="absolute inset-0" />
      <div className="relative h-full overflow-y-auto pb-14">
        <header className="flex flex-wrap items-center justify-between gap-3 px-[max(16px,4vw)] py-4">
          <Link href="/" aria-label={t("paper.home")}>
            <Wordmark />
          </Link>
          <span className="flex flex-wrap items-center gap-2">
            <LangSwitch size="md" />
            <ButtonLink href="/" variant="ghost-chalk" size="sm">
              {t("paper.back")}
            </ButtonLink>
          </span>
        </header>

        <article className="paper relative mx-auto mt-2 w-[min(760px,calc(100%-32px))] p-[clamp(22px,5vw,56px)] text-ink shadow-[8px_8px_0_var(--color-paper-edge)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[13px] uppercase tracking-[0.1em] text-ink-soft">{t("paper.eyebrow")}</span>
            <Stamp rotate={4}>{t("paper.stamp")}</Stamp>
          </div>
          <h1 className="mb-2 mt-4 font-display text-[clamp(38px,6vw,56px)] font-medium uppercase leading-[1.05] tracking-[0.03em] [text-wrap:balance]">{t("paper.title")}</h1>
          <p className="font-mono text-[17px] leading-[1.5] text-ink-soft">{t("paper.subtitle")}</p>
          <p className="mt-3.5 border-b-2 border-ink pb-[18px] font-mono text-[14px] text-ink-soft">{t("paper.byline")}</p>

          <div className="mb-1.5 mt-[22px] bg-paper-shade px-[18px] py-4 font-mono text-[16px] leading-[1.75]">
            <span className="mb-1.5 block font-mono text-[13px] uppercase tracking-[0.1em] text-ink-soft">{t("paper.abstractLabel")}</span>
            {t("paper.abstract")}
          </div>

          {SECTIONS.map((s, k) => (
            <section key={s.title}>
              <h2 className="mb-3 mt-9 font-display text-[25px] font-medium uppercase leading-[1.05] tracking-[0.03em]">
                <span className="mr-2.5 text-program">{String(k + 1).padStart(2, "0")}</span>
                {t(s.title)}
              </h2>
              {s.blocks.map((b, i) =>
                "p" in b ? (
                  <p key={i} className="mb-3.5 max-w-[66ch] font-mono text-[16px] leading-[1.8]">
                    {t(b.p)}
                  </p>
                ) : "figure" in b ? (
                  <figure key={i} className="mb-2 mt-5 border-y border-ink/20 py-3">
                    <DilemmaFigure label={t("paper.figureCaption")} />
                    <figcaption className="mt-1.5 font-mono text-[14px] text-ink-soft">{t("paper.figureCaption")}</figcaption>
                  </figure>
                ) : (
                  <PaperResults key={i} />
                ),
              )}
            </section>
          ))}

          <p className="mt-[34px] border-t border-ink/20 pt-3.5 font-mono text-[15px]">— {t("paper.signature")}</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <ButtonLink href={PLAY_HREF} variant="primary">
              {t("landing.begin")}
            </ButtonLink>
            <ButtonLink href={ARCHIVE_HREF} variant="secondary">
              {t("landing.archive")}
            </ButtonLink>
          </div>
        </article>
      </div>
    </main>
  );
}

/**
 * "Results, live": comparisons from the global archive once two models have
 * shared at least three sessions. The archive is not wired yet (BRLAB-18), so
 * this shows the empty state.
 */
export function PaperResults({ className }: { className?: string }) {
  const t = useT();
  return (
    <div className={cx("mb-2 mt-5 border-y border-ink/20 py-3", className)}>
      <Label>{t("paper.resultsTitle")}</Label>
      <p className="mt-3 font-display text-[20px] font-medium uppercase tracking-[0.04em] text-ink">{t("paper.resultsEmpty")}</p>
      <p className="mt-1 font-mono text-[13px] leading-[1.5] text-ink-soft">{t("paper.resultsEmptyHint")}</p>
    </div>
  );
}

/** 2 players, 1 relationship; 42 players, 861 possible relationships. One of them breaks, in red. */
export function DilemmaFigure({ label }: { label: string }) {
  const pts = Array.from({ length: 42 }, (_, k) => {
    const a = (k / 42) * Math.PI * 2 - Math.PI / 2;
    return [420 + 140 * Math.cos(a), 160 + 140 * Math.sin(a)] as const;
  });
  let web = "";
  for (let i = 0; i < 42; i++) for (let j = i + 1; j < 42; j++) web += `M${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}L${pts[j][0].toFixed(1)} ${pts[j][1].toFixed(1)}`;
  const [a, b] = [31, 18];
  const ink = "var(--color-ink)";
  const red = "var(--color-program)";
  return (
    <svg viewBox="0 0 600 360" role="img" aria-label={label} className="block h-auto w-full">
      <line x1="50" y1="160" x2="170" y2="160" style={{ stroke: ink }} strokeWidth="2.5" />
      <circle cx="50" cy="160" r="10" style={{ fill: ink }} />
      <circle cx="170" cy="160" r="10" style={{ fill: ink }} />
      <path d={web} style={{ stroke: ink }} strokeOpacity={0.08} fill="none" />
      <line x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} style={{ stroke: red }} strokeWidth="3" />
      {pts.map((p, k) => (
        <circle key={k} cx={p[0].toFixed(1)} cy={p[1].toFixed(1)} r={k === a || k === b ? 6 : 4.5} style={{ fill: k === a || k === b ? red : ink }} />
      ))}
      <text x="110" y="345" textAnchor="middle" className="font-display" fontSize="40" style={{ fill: ink }}>
        2
      </text>
      <text x="420" y="345" textAnchor="middle" className="font-display" fontSize="40" style={{ fill: ink }}>
        42
      </text>
    </svg>
  );
}
