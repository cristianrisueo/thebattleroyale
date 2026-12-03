"use client";

// Right half of the in-game screen: the control-room panel holding one paper
// sheet. The Program Log stays mounted underneath (keeps its scroll and
// filter); a selected student's dossier swaps in on top like a file being
// pulled: the old sheet slides out, the new one drops in.

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { Label } from "./primitives";

const EASE = [0.25, 1, 0.5, 1] as const;
const OUT = { x: -70, y: 8, rotate: -2.5, opacity: 0 };

export function RightSheet({ log, dossier, dossierKey, fileLabel }: { log: ReactNode; dossier: ReactNode | null; dossierKey: string | null; fileLabel: string }) {
  const open = dossier !== null;
  return (
    <section className="panel scanlines relative flex h-full flex-col overflow-hidden px-8 pb-5 pt-5">
      <div className="flex items-center justify-between">
        <Label tone="faint">Observation terminal · 02</Label>
        <Label tone="faint">{fileLabel}</Label>
      </div>
      <div className="relative mt-3 min-h-0 flex-1">
        <div className="absolute inset-0 flex justify-center">
          {/* back sheet for depth */}
          <div className="paper pointer-events-none absolute top-3 h-[calc(100%-12px)] w-[min(620px,96%)] rotate-[1.4deg] opacity-60" />
          <div className="relative h-full w-[min(620px,96%)]">
            <motion.div
              className="absolute inset-0"
              initial={false}
              animate={open ? { ...OUT, transitionEnd: { visibility: "hidden" } } : { x: 0, y: 0, rotate: 0, opacity: 1, visibility: "visible" }}
              transition={{ duration: open ? 0.22 : 0.3, ease: EASE, delay: open ? 0 : 0.08 }}
              aria-hidden={open}
            >
              {log}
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
