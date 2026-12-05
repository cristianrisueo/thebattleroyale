"use client";

import { AnimatePresence, motion } from "motion/react";
import { glue } from "./glue";
import { getT, useT } from "@/i18n";
import { formatClock } from "@/config/game";
import { paText, toastLines, type AnnouncementView, type ToastView } from "@/store/view";
import { DossierPhoto, Kanji, cx } from "./primitives";
import { useTypewriter } from "./useTypewriter";

interface ToastGroup {
  key: number;
  kind: ToastView["kind"];
  title: string;
  detail: string;
  atMs: number;
}

/** Bursts (several deaths or zones within 1.5 s of match time) merge into one slip. */
export function coalesceToasts(toasts: ToastView[]): ToastGroup[] {
  const tr = getT();
  const out: (ToastGroup & { items: ToastView[] })[] = [];
  for (const t of toasts) {
    const last = out[out.length - 1];
    const sameFamily = last && t.kind !== "info" && last.kind !== "info" && (last.kind === "zone") === (t.kind === "zone");
    if (last && sameFamily && t.atMs - last.items[last.items.length - 1].atMs <= 1500) {
      last.items.push(t);
      const n = last.items.length;
      const kinds = new Set(last.items.map((x) => x.kind));
      last.kind = kinds.has("combat") ? "combat" : t.kind;
      last.title = t.kind === "zone" ? tr.n("toast.zoneBurst", n) : kinds.size === 1 && kinds.has("collar") ? tr.n("toast.collarBurst", n) : tr.n("toast.deathBurst", n);
      last.detail = last.items.map((x) => (x.kind === "combat" ? toastLines(tr, x).title.split(" — ")[0] : toastLines(tr, x).detail)).join(" · ");
      last.atMs = t.atMs;
      continue;
    }
    out.push({ key: t.id, kind: t.kind, ...toastLines(tr, t), atMs: t.atMs, items: [t] });
  }
  return out.slice(-3);
}

/** Event slips: 360 px, stacked on the bottom edge of the map, max three. */
export function Toasts({ toasts, align = "center" }: { toasts: ToastView[]; align?: "left" | "right" | "center" }) {
  useT(); // re-render on a language switch (coalesced titles are translated)
  const visible = coalesceToasts(toasts);
  return (
    <div className={cx("pointer-events-none flex w-full flex-col gap-1", align === "left" ? "items-start" : align === "right" ? "items-end" : "items-center")}>
      <AnimatePresence initial={false}>
        {visible.map((t) => (
          <motion.div
            key={t.key}
            layout
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}
            className="relative flex w-[360px] max-w-full items-stretch overflow-hidden bg-room-950/92 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.9)] ring-1 ring-chalk/10"
          >
            <div className={cx("w-1 shrink-0", t.kind === "zone" ? "bg-amber" : t.kind === "info" ? "bg-chalk-dim" : "bg-program")} />
            <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-[5px]">
              <span className={cx("shrink-0 font-mono text-[11px]", t.kind === "zone" ? "text-amber" : t.kind === "info" ? "text-chalk-dim" : "text-program")} aria-hidden>
                {t.kind === "zone" ? "▲" : t.kind === "info" ? "●" : "✕"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[12.5px] font-semibold uppercase leading-tight tracking-[0.08em] text-chalk">{t.title}</div>
                {t.detail && <div className="truncate font-mono text-[10px] uppercase leading-tight tracking-[0.14em] text-chalk-dim">{t.detail}</div>}
              </div>
              {t.kind !== "info" && <span className="tnum shrink-0 font-mono text-[10px] text-chalk-mute">{formatClock(t.atMs)}</span>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** PA announcement: a 96 px band across the map frame, typewriter reveal, brief static flicker. */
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
          className="pointer-events-none relative h-24 w-full overflow-hidden border-y border-amber/40 bg-room-950/95 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.95)]"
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
  const t = useT();
  const body = paText(t, a);
  const text = useTypewriter(body, 22);
  const onAir = text.length < body.length;
  return (
    <div className="flex h-full items-center gap-4 px-5">
      <div className="flex shrink-0 items-center gap-3 border-r border-chalk/10 pr-4">
        <div className={cx("relative", onAir && "pa-flicker")}>
          <DossierPhoto id="instructor" width={52} />
        </div>
        <div className="flex w-[104px] flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <span className={cx("h-[7px] w-[7px] rounded-full", onAir ? "bg-program on-air-dot" : "bg-chalk-mute/40")} aria-hidden />
            <span className={cx("font-mono text-[10px] font-medium uppercase tracking-[0.18em]", onAir ? "text-program" : "text-chalk-mute")}>{onAir ? t("pa.onAir") : closing ? t("pa.final") : t("pa.label")}</span>
            <span className="tnum ml-auto font-mono text-[10px] text-chalk-mute">{formatClock(a.atMs)}</span>
          </div>
          <span className="font-display text-[11px] font-semibold uppercase leading-[1.1] tracking-[0.14em] text-amber">{t("pa.instructor")}</span>
          <Kanji className="text-[10px] text-chalk-mute">校内放送</Kanji>
        </div>
      </div>
      <p className="line-clamp-3 flex-1 font-mono text-[12.5px] leading-[1.55] text-chalk">
        {glue(text)}
        <span className="ml-0.5 inline-block h-3 w-[6px] translate-y-[2px] bg-amber/80 blink-amber" />
      </p>
    </div>
  );
}
