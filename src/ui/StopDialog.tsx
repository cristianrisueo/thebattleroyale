"use client";

// "Stop match": an in-page dialog (never a browser confirm). Confirming stops
// every island and saves the session on this device as incomplete; incomplete
// sessions never join the public archive (LAB-SPEC, Global archive and history).

import { motion } from "motion/react";
import { useEffect } from "react";
import { useT } from "@/i18n";
import { Button, cx } from "./primitives";

export type StopOutcome = "saved" | "noHistory" | "failed";
export type StopState = "confirm" | "saving" | StopOutcome;

export function StopDialog({
  state,
  onKeep,
  onConfirm,
  onNew,
  onHome,
  inline = false,
}: {
  state: StopState;
  onKeep: () => void;
  onConfirm: () => void;
  onNew: () => void;
  onHome: () => void;
  /** Render in place instead of over the page (playground). */
  inline?: boolean;
}) {
  const t = useT();
  const asking = state === "confirm" || state === "saving";

  useEffect(() => {
    if (state !== "confirm" || inline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onKeep();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [state, onKeep, inline]);

  return (
    <div className={cx("grid place-items-center bg-room-950/70 p-4", inline ? "relative h-full w-full" : "fixed inset-0 z-[60]")}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="stop-title"
        aria-describedby="stop-body"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
        className="paper w-[min(460px,100%)] px-6 py-[22px] text-ink shadow-[8px_8px_0_var(--color-paper-edge)]"
      >
        <h2 id="stop-title" className="mb-2.5 font-display text-[28px] font-medium uppercase leading-[1.05] tracking-[0.03em]">
          {asking ? t("stopDialog.title") : t("stopDialog.stoppedTitle")}
        </h2>
        <p id="stop-body" className={cx("font-mono text-[15px] leading-[1.6] text-ink", (state === "failed" || state === "noHistory") && "border-l-2 border-amber pl-3")}>
          {asking ? t("stopDialog.body") : t(`stopDialog.${state}`)}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {asking ? (
            <>
              <Button key="keep" autoFocus={!inline} variant="primary" onClick={onKeep} disabled={state === "saving"}>
                {t("stopDialog.keep")}
              </Button>
              <Button variant="danger" onClick={onConfirm} disabled={state === "saving"}>
                {state === "saving" ? t("stopDialog.saving") : t("stopDialog.confirm")}
              </Button>
            </>
          ) : (
            <>
              <Button key="new" autoFocus={!inline} variant="primary" onClick={onNew}>
                {t("stopDialog.newSession")}
              </Button>
              <Button variant="secondary" onClick={onHome}>
                {t("stopDialog.home")}
              </Button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
