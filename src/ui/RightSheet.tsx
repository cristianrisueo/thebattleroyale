"use client";

// Right half of the in-game screen: the control-room panel holding one paper
// sheet. The Program Log stays mounted underneath (keeps its scroll and
// filter); in LAB mode the lab panel lies on top of it, on a wider sheet. A
// selected student's file swaps in over either like a file being pulled: the
// old sheet slides out, the new one drops in, and closing it returns to the
// tab you were on.

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { useT } from "@/i18n";
import { Label, cx } from "./primitives";

const EASE = [0.25, 1, 0.5, 1] as const;
const OUT = { x: -70, y: 8, rotate: -2.5, opacity: 0 };

export function RightSheet({
  log,
  lab = null,
  dossier,
  dossierKey,
  fileLabel,
  banner = null,
}: {
  log: ReactNode;
  /** The lab panel (LAB mode): shown over the log, which stays mounted. */
  lab?: ReactNode | null;
  dossier: ReactNode | null;
  dossierKey: string | null;
  fileLabel: string;
  /** A strip between the header and the sheet (the replay banner). */
  banner?: ReactNode | null;
}) {
  const t = useT();
  const open = dossier !== null;
  const width = lab ? "w-[min(1080px,97%)]" : "w-[min(760px,96%)]";
  return (
    <section className="panel scanlines relative flex h-full flex-col overflow-hidden px-8 pb-5 pt-5">
      <div className="flex items-center justify-between">
        <Label tone="faint">{t("sheet.terminal")}</Label>
        <Label tone="faint">{fileLabel}</Label>
      </div>
      {banner && <div className="mt-3">{banner}</div>}
      <div className="relative mt-3 min-h-0 flex-1">
        <div className="absolute inset-0 flex justify-center">
          {/* offset sheets underneath: a stack of files, not a single card */}
          <div className={cx("paper pointer-events-none absolute top-4 h-[calc(100%-16px)] translate-x-[10px] rotate-[1.6deg] opacity-35", width)} />
          <div className={cx("paper pointer-events-none absolute top-2 h-[calc(100%-8px)] -translate-x-[6px] -rotate-[0.8deg] opacity-55", width)} />
          <div className={cx("relative h-full", width)}>
            <motion.div
              className="absolute inset-0"
              initial={false}
              animate={open ? { ...OUT, transitionEnd: { visibility: "hidden" } } : { x: 0, y: 0, rotate: 0, opacity: 1, visibility: "visible" }}
              transition={{ duration: open ? 0.22 : 0.3, ease: EASE, delay: open ? 0 : 0.08 }}
              aria-hidden={open}
            >
              <div className={cx("absolute inset-0", !!lab && "invisible")} aria-hidden={lab ? true : undefined}>
                {log}
              </div>
              {lab && <div className="absolute inset-0">{lab}</div>}
            </motion.div>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  key={dossierKey}
                  className="absolute inset-0"
                  initial={{ y: -40, rotate: 1.2, opacity: 0 }}
                  animate={{ y: 0, rotate: 0, opacity: 1, transition: { duration: 0.3, ease: EASE, delay: 0.06 } }}
                  exit={{ ...OUT, transition: { duration: 0.22, ease: EASE } }}
                >
                  {dossier}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
