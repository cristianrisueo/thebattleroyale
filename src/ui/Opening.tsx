"use client";

import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useState } from "react";
import { useT, type TKey } from "@/i18n";
import { MODEL_BY_ID } from "@/config/models";
import { assignModelSlots } from "@/render/modelShapes";
import { ModelGlyph } from "./ModelGlyph";
import { Button, Kanji, Label, Stamp, cx } from "./primitives";
import { useTypewriter } from "./useTypewriter";

/** Only details from the novel we are certain of. No island name, no Program number. */
export const OPENING_LINES: TKey[] = ["opening.line1", "opening.line2", "opening.line3"];

function Line({ text, onDone, big }: { text: string; onDone: () => void; big?: boolean }) {
  const shown = useTypewriter(text, 24);
  useEffect(() => {
    if (shown.length === text.length) {
      const t = setTimeout(onDone, 420);
      return () => clearTimeout(t);
    }
  }, [shown, text, onDone]);
  return (
    <p className={big ? "font-display text-[44px] font-semibold uppercase tracking-[0.06em] text-chalk" : "font-mono text-[15px] uppercase tracking-[0.12em] text-chalk"}>
      {shown}
      {shown.length < text.length && <span className="ml-1 inline-block h-4 w-2 translate-y-[2px] bg-chalk" />}
    </p>
  );
}

/** What the memo announces about the session (src/store/session.ts: two islands from three models on). */
export interface OpeningSession {
  islands: 1 | 2;
  /** Catalog model ids, in the match's order. */
  models: string[];
}

/** The memo's session from the match models: `openingSessionOf(matchModels(settings))`. */
export function openingSessionOf(models: string[]): OpeningSession | undefined {
  return models.length ? { islands: models.length >= 3 ? 2 : 1, models } : undefined;
}

/**
 * ~8 s typewritten memo, then a stamp thumps in. Click or Esc skips. With a
 * session it announces the students, islands and models, then the models'
 * marks, and one survivor (per island).
 */
export function OpeningSequence({ onDone, frozenStep, session }: { onDone: (skipped: boolean) => void; frozenStep?: number; session?: OpeningSession }) {
  const t = useT();
  const lines = session
    ? [
        t("opening.line1"),
        t("opening.line2"),
        t("opening.sessionLine", { islands: t.n("opening.islands", session.islands), models: t.n("opening.models", session.models.length) }),
        session.islands === 2 ? t("opening.survivorPerIsland") : t("opening.survivor"),
      ]
    : OPENING_LINES.map((k) => t(k));
  const slots = session ? assignModelSlots(session.models) : null;
  const [step, setStep] = useState(frozenStep ?? 0);
  const done = step >= lines.length;

  useEffect(() => {
    if (frozenStep !== undefined) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") onDone(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone, frozenStep]);

  useEffect(() => {
    if (!done || frozenStep !== undefined) return;
    const t = setTimeout(() => onDone(false), 1500);
    return () => clearTimeout(t);
  }, [done, onDone, frozenStep]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      onClick={frozenStep === undefined ? () => onDone(true) : undefined}
      className="scanlines absolute inset-0 z-50 flex cursor-pointer items-center justify-center bg-room-950"
    >
      <div className="w-[min(920px,86vw)]">
        <div className="mb-8 flex items-center justify-between border-b border-chalk/15 pb-3">
          <Label tone="faint">{t("opening.memo")}</Label>
          <Kanji className="text-[13px] text-program">プログラム</Kanji>
        </div>
        <div className="flex min-h-[200px] flex-col gap-5">
          {lines.slice(0, Math.min(step + 1, lines.length)).map((l, i) => (
            <Fragment key={i}>
              {i < step ? (
                <p className={i === lines.length - 1 ? "font-display text-[44px] font-semibold uppercase tracking-[0.06em] text-chalk" : "font-mono text-[15px] uppercase tracking-[0.12em] text-chalk-dim"}>{l}</p>
              ) : (
                <Line text={l} big={i === lines.length - 1} onDone={() => setStep((s) => (frozenStep !== undefined ? s : s + 1))} />
              )}
              {/* The session's models, under the line that counts them. */}
              {session && slots && i === 2 && step > 2 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="-mt-1 flex flex-wrap gap-x-5 gap-y-2">
                  {session.models.map((id) => (
                    <ModelGlyph key={id} slot={slots.get(id) ?? 5} label={MODEL_BY_ID[id]?.label ?? id} size={16} />
                  ))}
                </motion.div>
              )}
            </Fragment>
          ))}
        </div>
        <div className={cx("mt-8 flex h-24 items-center", session ? "justify-start pl-2" : "justify-end")}>
          <AnimatePresence>
            {done && (
              <Stamp animate size={session ? "lg" : "xl"} rotate={session ? -5 : -7} sub={<Kanji>開始</Kanji>} className="!mix-blend-normal">
                {session ? t("opening.inProgress") : t("opening.commenced")}
              </Stamp>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-6 flex items-center gap-5">
          <Button
            variant="ghost-chalk"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              if (frozenStep === undefined) onDone(true);
            }}
          >
            {t("opening.skipButton")}
          </Button>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">{t("opening.skip")}</p>
        </div>
      </div>
    </motion.div>
  );
}

export function LoadingScreen({ progress = 0.5, label }: { progress?: number; label?: string }) {
  const t = useT();
  const segs = 28;
  return (
    <div className="scanlines absolute inset-0 z-50 flex items-center justify-center bg-room-900">
      <div className="flex w-[360px] flex-col items-center gap-5">
        <div className="flex items-baseline gap-3">
          <span className="font-display text-[22px] font-semibold uppercase tracking-[0.06em] text-chalk">{t("common.brand")}</span>
          <Kanji className="text-[12px] text-program">バトル・ロワイアル</Kanji>
        </div>
        <div className="flex w-full gap-[3px]">
          {Array.from({ length: segs }, (_, i) => (
            <span key={i} className={i / segs < progress ? "h-1.5 flex-1 bg-chalk" : "h-1.5 flex-1 bg-chalk/10"} />
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-chalk-dim">{label ?? t("loading.retrieving")}</span>
      </div>
    </div>
  );
}
