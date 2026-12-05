"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { GAME, formatClock } from "@/config/game";
import { useT } from "@/i18n";
import { audio, fx } from "@/audio/engine";
import type { HudView } from "@/store/view";
import { Kanji, cx } from "./primitives";
import { LangSwitch } from "./LangSwitch";
import { SoundControls } from "./SoundControls";

export function Wordmark({ size = "md", kanji = true, className }: { size?: "md" | "lg"; kanji?: boolean | "wide"; className?: string }) {
  const t = useT();
  return (
    <div className={cx("flex items-baseline gap-3 whitespace-nowrap", className)}>
      <span className={cx("font-display font-semibold uppercase leading-none tracking-[0.06em] text-chalk", size === "lg" ? "text-4xl" : "text-[20px]")}>
        {t("common.brand")}
      </span>
      {kanji && <Kanji className={cx("leading-none text-program", size === "lg" ? "text-base" : "text-[12px]", kanji === "wide" && "hidden min-[1800px]:inline")}>バトル・ロワイアル</Kanji>}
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

/** The island selector of a two-island session (src/store/session.ts). */
export interface TopBarIslands {
  view: 1 | 2 | "both";
  /** Per island: survivors and the deaths missed while it was off view. */
  items: { island: 1 | 2; alive: number; unseenDeaths: number }[];
  onView: (view: 1 | 2 | "both") => void;
}

export type ScreenMode = "game" | "lab";

export function TopBar({
  hud,
  aiEnabled,
  departingName,
  islands,
  mode = "game",
  onMode,
  onStop,
  stopped = false,
}: {
  hud: HudView;
  aiEnabled: boolean;
  departingName?: string;
  /** Two-island sessions only. */
  islands?: TopBarIslands | null;
  /** GAME / LAB switch. Without `onMode`, LAB shows as not yet available. */
  mode?: ScreenMode;
  onMode?: (mode: ScreenMode) => void;
  /** Opens the Stop match dialog. */
  onStop?: () => void;
  /** The session was stopped: the clock freezes and Stop match is spent. */
  stopped?: boolean;
}) {
  const t = useT();
  const left = hud.totalMs - hud.matchMs;
  const live = hud.phase !== "ended" && !stopped;
  const urgent = left <= GAME.FINAL_MINUTE_MS && live;
  const both = islands?.view === "both";
  return (
    // Two islands below 1800 px wide: two rows, as in the prototype (the match
    // readouts and the selectors above; cost, sound, language and Stop below).
    // Decided by the session, not by the content, so the bar never jumps mid-match.
    <header
      className={cx(
        "panel relative z-30 flex shrink-0 items-center gap-x-4 whitespace-nowrap border-b border-chalk/10 px-4 [&>*]:shrink-0",
        islands ? "flex-wrap gap-y-1.5 py-2.5 min-[1800px]:h-16 min-[1800px]:flex-nowrap min-[1800px]:py-0" : "h-16 flex-nowrap",
      )}
    >
      {/* The kanji gives way below 1800 px: the lab's controls need the room. */}
      <Wordmark kanji="wide" />
      {both && islands ? (
        <RemainingBoth a={islands.items[0]?.alive ?? 0} b={islands.items[1]?.alive ?? 0} />
      ) : (
        <Remaining remaining={hud.remaining} total={hud.total} />
      )}
      <div className="flex items-center gap-3">
        <span className={cx("tnum font-mono text-[22px] font-medium leading-none", urgent ? "clock-urgent text-program" : "text-chalk")}>{formatClock(left)}</span>
        <span className="flex items-center gap-1.5">
          <SkyGlyph dayFrac={hud.dayFrac} />
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t.worldClock(hud.worldClock)}</span>
        </span>
      </div>
      {hud.school && live && (
        <>
          <div className="flex items-center gap-2" title={t("topbar.schoolHint")}>
            <span className="h-2 w-2 border border-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t("topbar.school")}</span>
            <span className="tnum font-mono text-[13px] font-medium text-amber">
              {hud.school.sector} · {formatClock(hud.school.inMs)}
            </span>
          </div>
        </>
      )}
      {hud.nextZone && live && (
        <>
          <div className="flex items-center gap-2" title={t("topbar.nextZone")}>
            <span className="h-2 w-2 border border-amber" />
            {/* Next to the school countdown (departure) the label gives way below 1800 px. */}
            <span className={cx("font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute", hud.school && "hidden min-[1800px]:inline")}>{t("topbar.nextZone")}</span>
            <span className="tnum font-mono text-[13px] font-medium text-amber">
              {hud.nextZone.sector} · {formatClock(hud.nextZone.inMs)}
            </span>
          </div>
        </>
      )}
      <AnimatePresence>
        {/* The departure ticker needs the width of a large screen; the map shows each exit anyway. */}
        {hud.departing && departingName && !islands && (
          <motion.div
            key={hud.departing}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="hidden min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap !shrink min-[1800px]:flex"
          >
            <span className="h-1.5 w-1.5 bg-chalk blink-amber" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t("topbar.departing")}</span>
            <span className="min-w-0 truncate font-mono text-[11px] uppercase tracking-[0.1em] text-chalk">
              {t.classLabel(hud.departing)} {departingName}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="ml-auto flex items-center gap-2.5">
        {islands && <IslandSelector islands={islands} />}
        <Seg label={t("topbar.view")}>
          <SegButton on={mode === "game"} onClick={() => onMode?.("game")}>
            {t("topbar.game")}
          </SegButton>
          <SegButton on={mode === "lab"} onClick={onMode ? () => onMode("lab") : undefined} title={onMode ? undefined : t("topbar.labSoon")}>
            {t("topbar.lab")}
          </SegButton>
        </Seg>
      </div>
      {islands && <div aria-hidden className="basis-full min-[1800px]:hidden" />}
      <div className={cx("flex items-center gap-2.5", islands && "ml-auto min-[1800px]:ml-0")}>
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
        {aiEnabled ? (
          <span className="flex items-baseline gap-1.5" title={t("topbar.costHint")}>
            <span className="tnum font-mono text-[14px] font-medium text-chalk">${hud.costUsd.toFixed(hud.costUsd < 1 ? 3 : 2)}</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-mute">{t("topbar.spent")}</span>
          </span>
        ) : (
          <span className="inline-flex h-6 items-center border border-chalk/20 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-dim">
            {t("topbar.heuristicBots")}
          </span>
        )}
        <SoundControls compact />
        <LangSwitch size="md" />
        {onStop && (
          <button
            type="button"
            onClick={onStop}
            disabled={!live}
            className="inline-flex h-9 items-center border border-program px-3 font-display text-[12px] font-semibold uppercase tracking-[0.14em] text-program transition-colors hover:bg-program hover:text-paper disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-program"
          >
            {t("topbar.stop")}
          </button>
        )}
      </div>
      {/* Match progress */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-chalk/5">
        <div className={cx("h-full", urgent ? "bg-program" : "bg-chalk/35")} style={{ width: `${Math.min(100, (hud.matchMs / hud.totalMs) * 100)}%` }} />
      </div>
    </header>
  );
}

/** Both islands: the survivors of each, side by side. */
function RemainingBoth({ a, b }: { a: number; b: number }) {
  const t = useT();
  return (
    <div className="flex items-baseline gap-2" aria-label={t("topbar.remainingBoth", { a, b })}>
      <span className={cx("tnum font-display text-[30px] font-semibold leading-none", a <= 3 ? "text-program" : "text-chalk")}>{String(a).padStart(2, "0")}</span>
      <span className="font-display text-[20px] leading-none text-chalk-mute">·</span>
      <span className={cx("tnum font-display text-[30px] font-semibold leading-none", b <= 3 ? "text-program" : "text-chalk")}>{String(b).padStart(2, "0")}</span>
      <span className="ml-1 font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-chalk-dim">{t("topbar.remaining")}</span>
    </div>
  );
}

/** "Island 1 | Island 2 | Both", with the deaths you are missing on the island off view. */
export function IslandSelector({ islands }: { islands: TopBarIslands }) {
  const t = useT();
  return (
    <Seg label={t("topbar.islandSelect")}>
      {islands.items.map((it) => {
        const on = islands.view === it.island;
        const missed = !on && islands.view !== "both" ? it.unseenDeaths : 0;
        const name = t("topbar.island", { n: it.island });
        const full = missed ? `${name} · ${t.n("topbar.missing", missed)}` : name;
        return (
          <SegButton key={it.island} on={on} onClick={() => islands.onView(it.island)} title={full} ariaLabel={full}>
            {name}
            {missed > 0 && (
              <span aria-hidden className="tnum ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-program px-1 text-[11px] leading-none tracking-normal text-paper">
                {missed}
              </span>
            )}
          </SegButton>
        );
      })}
      <SegButton on={islands.view === "both"} onClick={() => islands.onView("both")}>
        {t("topbar.both")}
      </SegButton>
    </Seg>
  );
}

/** Segmented control on the dark deck (island selector, GAME / LAB). */
export function Seg({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="inline-flex border border-chalk/25">
      {children}
    </div>
  );
}

export function SegButton({ on, onClick, title, ariaLabel, children }: { on: boolean; onClick?: () => void; title?: string; ariaLabel?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={ariaLabel}
      title={title}
      disabled={!onClick}
      onClick={() => {
        if (on || !onClick) return;
        audio.play(fx.uiClick);
        onClick();
      }}
      className={cx(
        "inline-flex h-9 items-center justify-center px-3 font-mono text-[12px] font-medium uppercase tracking-[0.1em] transition-colors",
        on ? "bg-chalk text-room-900" : onClick ? "text-chalk-dim hover:text-chalk" : "cursor-not-allowed text-chalk-mute/60",
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone, sub }: { children: React.ReactNode; tone: "red" | "amber"; sub?: string }) {
  return (
    <motion.span
      initial={{ opacity: 0, scale: 1.3 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: [0.34, 1.56, 0.64, 1] }}
      title={sub}
      className={cx(
        "inline-flex h-6 items-center gap-2 whitespace-nowrap border px-2",
        tone === "red" ? "border-program text-program" : "border-amber text-amber",
      )}
    >
      <span className="font-display text-[11px] font-semibold uppercase tracking-[0.14em]">{children}</span>
      {sub && <span className="hidden font-mono text-[10px] lowercase tracking-[0.06em] opacity-80 min-[1800px]:inline">{sub}</span>}
    </motion.span>
  );
}
