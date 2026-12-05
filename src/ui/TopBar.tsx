"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { GAME, formatClock } from "@/config/game";
import { useT } from "@/i18n";
import { MODEL_BY_ID } from "@/config/models";
import type { Effort } from "@/engine/types";
import type { HudView } from "@/store/view";
import { Kanji, cx } from "./primitives";
import { LangSwitch } from "./LangSwitch";
import { SoundControls } from "./SoundControls";

export function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  const t = useT();
  return (
    <div className="flex items-baseline gap-3 whitespace-nowrap">
      <span className={cx("font-display font-semibold uppercase leading-none tracking-[0.06em] text-chalk", size === "lg" ? "text-4xl" : "text-[20px]")}>
        {t("common.brand")}
      </span>
      <Kanji className={cx("leading-none text-program", size === "lg" ? "text-base" : "text-[12px]")}>バトル・ロワイアル</Kanji>
    </div>
  );
}

/** One odometer wheel: the digit rolls down when it changes. */
function Wheel({ d, tone }: { d: string; tone: string }) {
  return (
    <span className="relative inline-flex h-[34px] w-[19px] justify-center overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={d}
          initial={{ y: "-100%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "100%", opacity: 0 }}
          transition={{ duration: 0.32, ease: [0.25, 1, 0.5, 1] }}
          className={cx("tnum font-display text-[34px] font-semibold leading-none", tone)}
        >
          {d}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Remaining counter: odometer digits; red underline at 10 or fewer, red numeral at 3 or fewer. */
function Remaining({ remaining, total }: { remaining: number; total: number }) {
  const t = useT();
  const prev = useRef(remaining);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (remaining < prev.current) setFlash((f) => f + 1);
    prev.current = remaining;
  }, [remaining]);
  const digits = String(remaining).padStart(2, "0").split("");
  const tone = remaining <= 3 ? "text-program" : "text-chalk";
  return (
    <div className="flex items-baseline gap-2" aria-label={t("topbar.remainingAria", { n: remaining, total })}>
      <span className="relative inline-flex">
        {digits.map((d, i) => (
          <Wheel key={i} d={d} tone={cx(tone, i === 0 && remaining < 10 && "opacity-30")} />
        ))}
        <motion.span
          key={`f${flash}`}
          initial={{ opacity: flash ? 0.9 : 0 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
          className="pointer-events-none absolute inset-0 bg-program mix-blend-screen"
        />
        {remaining <= 10 && <span className="absolute -bottom-1 left-0 right-0 h-[2px] bg-program" />}
      </span>
      <span className="tnum font-display text-[20px] font-medium leading-none text-chalk-mute">/ {total}</span>
      <span className="ml-1 font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-chalk-dim">{t("topbar.remaining")}</span>
    </div>
  );
}

/** Sun by day, moon by night: the world clock at a glance (also spelled out next to it). */
function SkyGlyph({ dayFrac }: { dayFrac: number }) {
  const t = useT();
  const h = dayFrac * 24;
  const day = h >= 6 && h < 19;
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className={day ? "text-chalk-dim" : "text-chalk-mute"} aria-label={day ? t("time.dayNight.day") : t("time.dayNight.night")}>
      {day ? (
        <g fill="none" stroke="currentColor" strokeWidth="1.2">
          <circle cx="7" cy="7" r="2.6" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <path key={i} d={`M${7 + Math.cos(a) * 4.4} ${7 + Math.sin(a) * 4.4}L${7 + Math.cos(a) * 6.2} ${7 + Math.sin(a) * 6.2}`} />;
          })}
        </g>
      ) : (
        <path d="M9.6 1.8A5.4 5.4 0 1 0 12.2 9.8 4.4 4.4 0 0 1 9.6 1.8Z" fill="currentColor" />
      )}
    </svg>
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
  const t = useT();
  const left = hud.totalMs - hud.matchMs;
  const urgent = left <= GAME.FINAL_MINUTE_MS && hud.phase !== "ended";
  const spec = model ? MODEL_BY_ID[model] : null;
  return (
    <header className="panel relative z-30 flex h-16 shrink-0 items-center gap-4 whitespace-nowrap border-b border-chalk/10 px-6 [&>*]:shrink-0">
      <Wordmark />
      <Divider />
      <Remaining remaining={hud.remaining} total={hud.total} />
      <Divider />
      <div className="flex items-center gap-3">
        <span className={cx("tnum font-mono text-[22px] font-medium leading-none", urgent ? "clock-urgent text-program" : "text-chalk")}>{formatClock(left)}</span>
        <span className="flex items-center gap-1.5">
          <SkyGlyph dayFrac={hud.dayFrac} />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t.worldClock(hud.worldClock)}</span>
        </span>
      </div>
      {hud.school && hud.phase !== "ended" && (
        <>
          <Divider />
          <div className="flex items-center gap-2" title={t("topbar.schoolHint")}>
            <span className="h-2 w-2 border border-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t("topbar.school")}</span>
            <span className="tnum font-mono text-[13px] font-medium text-amber">
              {hud.school.sector} · {formatClock(hud.school.inMs)}
            </span>
          </div>
        </>
      )}
      {hud.nextZone && hud.phase !== "ended" && (
        <>
          <Divider />
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 border border-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t("topbar.nextZone")}</span>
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
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t("topbar.departing")}</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-chalk">
              {t.classLabel(hud.departing)} {departingName}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="ml-auto flex items-center gap-3 !shrink">
        {hud.spendCapReached && (
          <Badge tone="red" sub={t("topbar.heuristicInControl")}>
            {t("topbar.spendCapReached")}
          </Badge>
        )}
        {hud.degraded && (
          <Badge tone="amber" sub={t("topbar.heuristicCovering")}>
            {hud.degraded === "rate_limit" ? t("topbar.rateLimited") : t("topbar.networkTrouble")}
          </Badge>
        )}
        {aiEnabled && spec ? (
          <>
            <span className="inline-flex h-6 items-center gap-1.5 border border-chalk/20 px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-chalk-dim">
              <span className="text-chalk">{spec.badge}</span>
              <span className="text-chalk-mute">·</span>
              <span>{effort ? t(`effort.${effort}`) : null}</span>
            </span>
            <span className="flex items-baseline gap-1" title={t("topbar.costHint")}>
              <span className="tnum font-mono text-[13px] font-medium text-chalk">${hud.costUsd.toFixed(hud.costUsd < 1 ? 3 : 2)}</span>
              <span className="tnum font-mono text-[10px] text-chalk-mute">/ ${spendCap.toFixed(2)}</span>
            </span>
          </>
        ) : (
          <span className="inline-flex h-6 items-center border border-chalk/20 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-dim">
            {t("topbar.heuristicBots")}
          </span>
        )}
        <Divider />
        <SoundControls />
        <LangSwitch />
      </div>
      {/* Match progress */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-chalk/5">
        <div className={cx("h-full", urgent ? "bg-program" : "bg-chalk/35")} style={{ width: `${Math.min(100, (hud.matchMs / hud.totalMs) * 100)}%` }} />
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
      {sub && <span className="font-mono text-[10px] lowercase tracking-[0.06em] opacity-80">{sub}</span>}
    </motion.span>
  );
}
