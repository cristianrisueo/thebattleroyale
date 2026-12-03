"use client";

import { AnimatePresence, motion } from "motion/react";
import { formatClock } from "@/config/game";
import type { AnnouncementView, ToastView } from "@/store/view";
import { Kanji, cx } from "./primitives";
import { useTypewriter } from "./useTypewriter";

/** Death toasts: stacked slips at the top of the map, max three. */
export function Toasts({ toasts }: { toasts: ToastView[] }) {
  const visible = toasts.slice(-3);
  return (
    <div className="pointer-events-none flex w-full flex-col items-center gap-1">
      <AnimatePresence initial={false}>
        {visible.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}
            className="relative flex w-[min(560px,92%)] items-stretch overflow-hidden bg-room-950/92 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.9)] ring-1 ring-chalk/10 backdrop-blur-[2px]"
          >
            <div className={cx("w-1 shrink-0", t.kind === "zone" ? "bg-amber" : "bg-program")} />
            <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-[5px]">
              <motion.span
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.3, delay: 0.05 }}
                className="h-px w-4 origin-left bg-program"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[12.5px] font-semibold uppercase leading-tight tracking-[0.08em] text-chalk">{t.title}</div>
                <div className="truncate font-mono text-[10px] uppercase leading-tight tracking-[0.14em] text-chalk-dim">{t.detail}</div>
              </div>
              <span className="tnum shrink-0 font-mono text-[10px] text-chalk-mute">{formatClock(t.atMs)}</span>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** PA announcement: full-width band, typewriter reveal, brief static flicker. */
export function PABanner({ a, closing = false }: { a: AnnouncementView | null; closing?: boolean }) {
  return (
    <AnimatePresence>
      {a && (
        <motion.div
          key={a.id}
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
          className="pointer-events-none relative w-full overflow-hidden border-y border-amber/40 bg-room-950/95 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.95)]"
        >
          <PAContent a={a} closing={closing} />
          {/* static flicker */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='60'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9 0.05' numOctaves='1'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.5 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
              animation: "static-flicker 0.7s steps(6) 1 both",
              mixBlendMode: "screen",
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function PAContent({ a, closing }: { a: AnnouncementView; closing: boolean }) {
  const text = useTypewriter(a.text, 22);
  return (
    <div className="flex gap-4 px-5 py-3">
      <div className="flex w-[118px] shrink-0 flex-col gap-1 border-r border-chalk/10 pr-4">
        <div className="flex items-center gap-2">
          <Speaker />
          <span className="font-display text-[12px] font-semibold uppercase tracking-[0.2em] text-amber">{closing ? "Final" : "PA"}</span>
          <span className="tnum ml-auto font-mono text-[10px] text-chalk-mute">{formatClock(a.atMs)}</span>
        </div>
        <span className="font-mono text-[9.5px] uppercase leading-tight tracking-[0.14em] text-chalk-dim">{a.speaker}</span>
        <Kanji className="text-[10px] text-chalk-mute">校内放送</Kanji>
      </div>
      <p className="min-h-[38px] flex-1 font-mono text-[12.5px] leading-[1.55] text-chalk">
        {text}
        <span className="ml-0.5 inline-block h-3 w-[6px] translate-y-[2px] bg-amber/80 blink-amber" />
      </p>
    </div>
  );
}

function Speaker() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-amber" aria-hidden>
      <path d="M3 9h4l6-5v16l-6-5H3z" />
      <path d="M16.5 8.5a5 5 0 010 7" />
      <path d="M19 6a8.5 8.5 0 010 12" />
    </svg>
  );
}
