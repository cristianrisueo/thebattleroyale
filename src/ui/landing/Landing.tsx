"use client";

// The front door: what this is in five seconds, the game and the lab side by
// side, three facts, BEGIN THE PROGRAM and the archive, and a discreet link
// to the paper. The size of the lab never shows here (LAB-SPEC, "The landing page").

import Link from "next/link";
import { useT } from "@/i18n";
import { LangSwitch } from "../LangSwitch";
import { Wordmark } from "../TopBar";
import { cx } from "../primitives";
import { ButtonLink } from "./ButtonLink";
import { ClassWall } from "./ClassWall";
import { LandingSound } from "./LandingSound";

import { ARCHIVE_HREF, PAPER_HREF, PLAY_HREF } from "./links";

export { ARCHIVE_HREF, PAPER_HREF, PLAY_HREF };

/** `liveSound`: only the real landing at / listens for the first gesture (the playground copy does not). */
export function Landing({ className, liveSound = false }: { className?: string; liveSound?: boolean }) {
  const t = useT();
  return (
    <main className={cx("relative h-full w-full overflow-hidden bg-room-900", className)}>
      <ClassWall className="absolute inset-0" />
      <div className="no-scrollbar relative h-full overflow-y-auto">
        <header className="flex items-center justify-between gap-3 px-[max(16px,4vw)] py-4">
          {/* Below 560px the kanji gives way so the speaker and the language switch fit on one row. */}
          <Wordmark className="min-w-0 max-[560px]:[&>:last-child]:hidden" />
          <div className="flex shrink-0 items-center gap-2.5">
            <LandingSound live={liveSound} />
            <LangSwitch size="md" />
          </div>
        </header>

        <div className="mx-auto max-w-[860px] px-4 pb-10 pt-[clamp(16px,4vh,56px)] text-center">
          <p className="font-mono text-[13px] uppercase tracking-[0.1em] text-chalk-dim">{t("landing.eyebrow")}</p>
          <h1 className="mt-3.5 mb-4 font-display text-[clamp(36px,6.4vw,68px)] font-medium uppercase leading-[1.05] tracking-[0.01em] text-chalk [text-wrap:balance]">
            {t("landing.headline1")}
            <br />
            {t("landing.headline2")}
          </h1>
          <p className="mx-auto max-w-[580px] font-mono text-[17px] leading-[1.5] text-chalk">
            {t.parts("landing.sub", undefined, { novel: <i key="novel">{t("landing.novel")}</i> })}
          </p>

          <div className="mb-[22px] mt-[34px] grid grid-cols-2 gap-3 text-left">
            <Side kicker={t("landing.gameKicker")} title={t("landing.gameTitle")} body={t("landing.gameBody")} />
            <Side kicker={t("landing.labKicker")} title={t("landing.labTitle")} body={t("landing.labBody")} />
          </div>

          <ul className="mb-7 grid grid-cols-3 gap-3.5 text-left font-mono text-[14px] leading-[1.5] text-chalk/90">
            {(["landing.fact1", "landing.fact2", "landing.fact3"] as const).map((k) => (
              <li key={k}>
                <span className="mr-2 text-program" aria-hidden>
                  ■
                </span>
                {t(k)}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap justify-center gap-2.5">
            <ButtonLink href={PLAY_HREF} variant="primary-chalk">
              {t("landing.begin")}
            </ButtonLink>
            <ButtonLink href={ARCHIVE_HREF} variant="ghost-chalk">
              {t("landing.archive")}
            </ButtonLink>
          </div>
          <p className="mt-3 font-mono text-[13px] text-chalk-mute">{t("landing.archiveNote")}</p>
          <p className="mt-1.5">
            <Link href={PAPER_HREF} className="inline-flex min-h-10 items-center font-mono text-[15px] text-chalk underline underline-offset-4 transition-colors hover:text-paper">
              {t("landing.paperLink")}
            </Link>
          </p>
          <p className="mt-[34px] font-mono text-[13px] text-chalk-mute">{t("landing.thanks")}</p>
        </div>
      </div>
    </main>
  );
}

function Side({ kicker, title, body }: { kicker: string; title: string; body: string }) {
  return (
    <div className="border border-chalk/20 bg-room-900/80 px-5 py-[18px]">
      <p className="font-mono text-[13px] uppercase tracking-[0.1em] text-chalk-mute">{kicker}</p>
      <h3 className="mb-2 mt-1.5 font-display text-[24px] font-medium uppercase leading-[1.05] tracking-[0.03em] text-chalk">{title}</h3>
      <p className="font-mono text-[14px] leading-[1.5] text-chalk/85">{body}</p>
    </div>
  );
}
