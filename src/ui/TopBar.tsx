"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import { classLabel } from "@/config/roster";
import type { Effort } from "@/engine/types";
import type { HudView } from "@/store/view";
import { Kanji, cx } from "./primitives";

export function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <div className="flex items-baseline gap-3 whitespace-nowrap">
      <span className={cx("font-display font-semibold uppercase leading-none tracking-[0.06em] text-chalk", size === "lg" ? "text-4xl" : "text-[20px]")}>
        The Battle Royale
      </span>
      <Kanji className={cx("leading-none text-program", size === "lg" ? "text-base" : "text-[12px]")}>バトル・ロワイアル</Kanji>
    </div>
  );
}

function Remaining({ remaining, total }: { remaining: number; total: number }) {
  const prev = useRef(remaining);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (remaining < prev.current) setFlash((f) => f + 1);
    prev.current = remaining;
  }, [remaining]);
  return (
    <div className="flex items-baseline gap-2">
      <span className="relative inline-flex h-[34px] w-[48px] justify-end overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={remaining}
            initial={{ y: -26, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 26, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}
            className="tnum font-display text-[34px] font-semibold leading-none text-chalk"
          >
            {remaining}
          </motion.span>
        </AnimatePresence>
        <motion.span
          key={`f${flash}`}
          initial={{ opacity: flash ? 0.9 : 0 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
          className="pointer-events-none absolute inset-0 bg-program mix-blend-screen"
        />
      </span>
      <span className="tnum font-display text-[20px] font-medium leading-none text-chalk-mute">/ {total}</span>
      <span className="ml-1 font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-chalk-dim">Remaining</span>
    </div>
  );
}

function Divider() {
  return <span className="h-8 w-px bg-chalk/10" />;
}

export function TopBar({
  hud,
  model,
  effort,
  aiEnabled,
  spendCap,
  departingName,
}: {
  hud: HudView;
  model: string | null;
  effort: Effort | null;
  aiEnabled: boolean;
  spendCap: number;
  departingName?: string;
}) {
  const left = hud.totalMs - hud.matchMs;
  const urgent = left <= 60_000 && hud.phase !== "ended";
  const spec = model ? MODEL_BY_ID[model] : null;
  return (
    <header className="panel relative z-30 flex h-14 shrink-0 items-center gap-4 whitespace-nowrap border-b border-chalk/10 px-6 [&>*]:shrink-0">
      <Wordmark />
      <Divider />
      <Remaining remaining={hud.remaining} total={hud.total} />
      <Divider />
      <div className="flex items-baseline gap-3">
        <span className={cx("tnum font-mono text-[22px] font-medium leading-none", urgent ? "text-program" : "text-chalk")}>{formatClock(left)}</span>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{hud.worldClock}</span>
      </div>
      {hud.nextZone && (
        <>
          <Divider />
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 border border-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">Next zone</span>
            <span className="tnum font-mono text-[13px] font-medium text-amber">
              {hud.nextZone.sector} · {formatClock(hud.nextZone.inMs)}
            </span>
          </div>
        </>
      )}
      <AnimatePresence>
        {hud.departing && departingName && (
          <motion.div
            key={hud.departing}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="flex items-center gap-2 overflow-hidden whitespace-nowrap"
          >
            <span className="h-1.5 w-1.5 bg-chalk blink-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">Departing</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-chalk">
              {classLabel(hud.departing)} {departingName}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="ml-auto flex items-center gap-3 !shrink">
        {hud.spendCapReached && (
          <Badge tone="red" sub="heuristic in control">
            Spend cap reached
          </Badge>
        )}
        {hud.degraded && (
          <Badge tone="amber" sub="heuristic covering">
            {hud.degraded === "rate_limit" ? "Rate limited" : "Network trouble"}
          </Badge>
        )}
        {aiEnabled && spec ? (
          <>
            <span className="inline-flex h-6 items-center gap-1.5 border border-chalk/20 px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-chalk-dim">
              <span className="text-chalk">{spec.badge}</span>
              <span className="text-chalk-mute">·</span>
              <span>{effort}</span>
            </span>
            <span className="flex items-baseline gap-1" title="Actual cost so far / spend cap">
              <span className="tnum font-mono text-[13px] font-medium text-chalk">${hud.costUsd.toFixed(hud.costUsd < 1 ? 3 : 2)}</span>
              <span className="tnum font-mono text-[10px] text-chalk-mute">/ ${spendCap.toFixed(2)}</span>
            </span>
          </>
        ) : (
          <span className="inline-flex h-6 items-center border border-chalk/20 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-dim">
            Heuristic bots · no AI
          </span>
        )}
      </div>
    </header>
  );
}

export function Badge({ children, tone, sub }: { children: React.ReactNode; tone: "red" | "amber"; sub?: string }) {
  return (
    <motion.span
      initial={{ opacity: 0, scale: 1.3 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: [0.34, 1.56, 0.64, 1] }}
      className={cx(
        "inline-flex h-6 items-center gap-2 whitespace-nowrap border px-2",
        tone === "red" ? "border-program text-program" : "border-amber text-amber",
      )}
    >
      <span className="font-display text-[11px] font-semibold uppercase tracking-[0.14em]">{children}</span>
      {sub && <span className="font-mono text-[9.5px] lowercase tracking-[0.06em] opacity-80">{sub}</span>}
    </motion.span>
  );
}
