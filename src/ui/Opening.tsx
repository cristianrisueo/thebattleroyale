"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type { NamesMode } from "@/engine/types";
import { Kanji, Label, Stamp } from "./primitives";
import { useTypewriter } from "./useTypewriter";

/** Only details from the novel we are certain of. No island name, no Program number. */
export function openingLines(mode: NamesMode): string[] {
  if (mode === "anonymized") {
    return ["CLASSIFIED — GOVERNMENT EXERCISE — 1997", "Selected: Class B", "42 students · 1 survivor"];
  }
  return [
    "REPUBLIC OF GREATER EAST ASIA — THE PROGRAM — 1997",
    "Selected: Class B, Shiroiwa Junior High School, Shiroiwa Town, Kagawa Prefecture",
    "42 students · 1 survivor",
  ];
}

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

/** ~8 s typewritten memo, then a stamp thumps in. Click or Esc skips. */
export function OpeningSequence({ mode, onDone, frozenStep }: { mode: NamesMode; onDone: () => void; frozenStep?: number }) {
  const lines = openingLines(mode);
  const [step, setStep] = useState(frozenStep ?? 0);
  const done = step >= lines.length;

  useEffect(() => {
    if (frozenStep !== undefined) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone, frozenStep]);

  useEffect(() => {
    if (!done || frozenStep !== undefined) return;
    const t = setTimeout(onDone, 1500);
    return () => clearTimeout(t);
  }, [done, onDone, frozenStep]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      onClick={frozenStep === undefined ? onDone : undefined}
      className="scanlines absolute inset-0 z-50 flex cursor-pointer items-center justify-center bg-room-950"
    >
      <div className="w-[min(920px,86vw)]">
        <div className="mb-8 flex items-center justify-between border-b border-chalk/15 pb-3">
          <Label tone="faint">Memorandum · eyes only</Label>
          <Kanji className="text-[13px] text-program">{mode === "original" ? "プログラム" : "極秘"}</Kanji>
        </div>
        <div className="flex min-h-[200px] flex-col gap-5">
          {lines.slice(0, Math.min(step + 1, lines.length)).map((l, i) =>
            i < step ? (
              <p key={i} className={i === lines.length - 1 ? "font-display text-[44px] font-semibold uppercase tracking-[0.06em] text-chalk" : "font-mono text-[15px] uppercase tracking-[0.12em] text-chalk-dim"}>
                {l}
              </p>
            ) : (
              <Line key={i} text={l} big={i === lines.length - 1} onDone={() => setStep((s) => (frozenStep !== undefined ? s : s + 1))} />
            ),
          )}
        </div>
        <div className="mt-8 flex h-24 items-center justify-end">
          <AnimatePresence>
            {done && (
              <Stamp animate size="xl" rotate={-7} sub={<Kanji>開始</Kanji>} className="!mix-blend-normal">
                Commenced
              </Stamp>
            )}
          </AnimatePresence>
        </div>
        <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">Click or press Esc to skip</p>
      </div>
    </motion.div>
  );
}

export function LoadingScreen({ progress = 0.5, label = "Retrieving Program file…" }: { progress?: number; label?: string }) {
  const segs = 28;
  return (
    <div className="scanlines absolute inset-0 z-50 flex items-center justify-center bg-room-900">
      <div className="flex w-[360px] flex-col items-center gap-5">
        <div className="flex items-baseline gap-3">
          <span className="font-display text-[22px] font-semibold uppercase tracking-[0.06em] text-chalk">The Battle Royale</span>
          <Kanji className="text-[12px] text-program">バトル・ロワイアル</Kanji>
        </div>
        <div className="flex w-full gap-[3px]">
          {Array.from({ length: segs }, (_, i) => (
            <span key={i} className={i / segs < progress ? "h-1.5 flex-1 bg-chalk" : "h-1.5 flex-1 bg-chalk/10"} />
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-chalk-dim">{label}</span>
      </div>
    </div>
  );
}
