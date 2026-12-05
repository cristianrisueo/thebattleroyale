"use client";

// Program-file primitives: stamps, tags, rarity marks, the dossier photo.

import { motion } from "motion/react";
import { Glue } from "./glue";
import { audio, fx } from "@/audio/engine";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { WEAPONS, type WeaponId } from "@/config/weapons";
import { useT } from "@/i18n";
import { WeaponIcon } from "./icons";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Small uppercase mono label. */
export function Label({ children, className, tone = "ink" }: { children: ReactNode; className?: string; tone?: "ink" | "chalk" | "faint" | "red" | "amber" }) {
  const color = {
    ink: "text-ink-soft",
    chalk: "text-chalk-dim",
    faint: "text-chalk-mute",
    red: "text-program",
    amber: "text-amber",
  }[tone];
  return (
    <span className={cx("font-mono text-[10px] font-medium uppercase tracking-[0.18em]", color, className)}>
      <Glue>{children}</Glue>
    </span>
  );
}

/**
 * Red ink stamp. Double rule border, condensed type, slight rotation and ink
 * unevenness. `animate` thumps it in with an overshoot.
 */
export function Stamp({
  children,
  sub,
  rotate = -6,
  size = "md",
  tone = "red",
  animate = false,
  className,
  delay = 0,
}: {
  children: ReactNode;
  sub?: ReactNode;
  rotate?: number;
  size?: "sm" | "md" | "lg" | "xl";
  tone?: "red" | "ink" | "amber" | "chalk";
  animate?: boolean;
  className?: string;
  delay?: number;
}) {
  const sizes = {
    sm: "text-[11px] px-1.5 py-0.5 tracking-[0.14em]",
    md: "text-base px-2.5 py-1 tracking-[0.12em]",
    lg: "text-3xl px-4 py-1.5 tracking-[0.1em]",
    xl: "text-6xl px-6 py-2 tracking-[0.08em]",
  }[size];
  const color = {
    red: "text-program border-program",
    ink: "text-ink border-ink",
    amber: "text-amber border-amber",
    chalk: "text-chalk border-chalk",
  }[tone];
  const content = (
    <span
      className={cx(
        "relative inline-flex flex-col items-center border-[2.5px] font-display font-bold uppercase leading-none",
        sizes,
        color,
        className,
      )}
      style={{
        outline: "1px solid currentColor",
        outlineOffset: size === "sm" ? 1 : 2,
        mixBlendMode: tone === "chalk" ? "normal" : "multiply",
        maskImage:
          "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='80'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='2' seed='3'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 2.15'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        maskSize: "160px 80px",
      }}
    >
      <span>{children}</span>
      {sub && <span className="mt-0.5 font-mono text-[0.38em] font-medium tracking-[0.2em]">{sub}</span>}
    </span>
  );
  if (!animate) return <span style={{ display: "inline-block", transform: `rotate(${rotate}deg)` }}>{content}</span>;
  return (
    <motion.span
      style={{ display: "inline-block" }}
      initial={{ opacity: 0, scale: 1.9, rotate: rotate - 4 }}
      animate={{ opacity: 1, scale: 1, rotate }}
      transition={{ duration: 0.28, delay, ease: [0.34, 1.56, 0.64, 1] }}
      onAnimationStart={() => setTimeout(() => audio.play(fx.stampThump), (delay + 0.2) * 1000)}
    >
      {content}
    </motion.span>
  );
}

/** Trait tag: typed label in a thin box. */
export function TraitTag({ children, tone = "ink" }: { children: ReactNode; tone?: "ink" | "chalk" }) {
  return (
    <span
      className={cx(
        "inline-flex h-[18px] items-center whitespace-nowrap border px-1.5 font-mono text-[10px] uppercase tracking-[0.12em]",
        tone === "ink" ? "border-ink/30 text-ink-soft" : "border-chalk/20 text-chalk-dim",
      )}
    >
      {children}
    </span>
  );
}

/** Stamped class mark + tick marks for weapon rarity. Never loot colors. */
export function ClassMark({ weaponId, tone = "ink" }: { weaponId: WeaponId; tone?: "ink" | "chalk" }) {
  const t = useT();
  const w = WEAPONS[weaponId];
  const ink = tone === "ink";
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cx(
          "inline-flex h-[18px] items-center border px-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.16em]",
          ink ? "border-ink text-ink" : "border-chalk/60 text-chalk",
          w.mark === "CLASS A" && (ink ? "bg-ink text-paper" : "bg-chalk text-room-900"),
        )}
      >
        {t.mark(w.mark)}
      </span>
      <span className="inline-flex items-end gap-[3px]" aria-label={t("weaponMarks.ticks", { n: w.ticks })}>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={cx("w-[3px]", i <= w.ticks ? (ink ? "bg-ink" : "bg-chalk") : ink ? "bg-ink/15" : "bg-chalk/15")}
            style={{ height: 6 + i * 2 }}
          />
        ))}
      </span>
    </span>
  );
}

export function WeaponLine({ weaponId, tone = "ink", compact = false }: { weaponId: WeaponId; tone?: "ink" | "chalk"; compact?: boolean }) {
  const t = useT();
  const w = WEAPONS[weaponId];
  return (
    <div className="flex items-center gap-3">
      <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center border", tone === "ink" ? "border-ink/25 text-ink" : "border-chalk/20 text-chalk")}>
        <WeaponIcon icon={w.icon} size={26} />
      </span>
      <div className="min-w-0">
        <div className={cx("truncate font-display text-[15px] font-medium uppercase leading-tight tracking-wide", tone === "ink" ? "text-ink" : "text-chalk")}>{t.weapon(weaponId)}</div>
        {!compact && (
          <div className="mt-1">
            <ClassMark weaponId={weaponId} tone={tone} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Static manga-ink portrait for a student id (or "instructor"), generated by scripts/gen-portraits.ts. */
export const portraitSrc = (id: string) => `/portraits/${id}.svg`;

/**
 * Dossier ID photo: the student's ink portrait on its paper mount, grain, thin
 * frame, file number on the frame, slight per-card rotation. Deceased: the
 * print fades and desaturates and a red X is drawn across it (the DECEASED
 * stamp is placed by the caller, where the layout has room for it).
 */
export function DossierPhoto({
  id,
  label,
  width = 96,
  rotate = 0,
  deceased = false,
  clip = false,
  className,
}: {
  id: string;
  label?: string;
  width?: number;
  rotate?: number;
  deceased?: boolean;
  clip?: boolean;
  className?: string;
}) {
  const height = Math.round(width * 1.25);
  const pad = width >= 48 ? 3 : 2;
  return (
    <div className={cx("relative shrink-0", className)} style={{ width, transform: rotate ? `rotate(${rotate}deg)` : undefined }}>
      <div
        className="relative bg-paper shadow-[0_1px_0_rgba(0,0,0,0.25),0_6px_14px_-8px_rgba(0,0,0,0.6)]"
        style={{ padding: pad, paddingBottom: label ? 14 : pad }}
      >
        <div className="relative overflow-hidden bg-paper" style={{ height }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={portraitSrc(id)}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full select-none"
            style={{
              filter: deceased ? "grayscale(1) contrast(0.7) brightness(1.08)" : "sepia(0.12) contrast(1.04)",
              opacity: deceased ? 0.72 : 1,
            }}
          />
          <div className="grain-overlay" />
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_14px_rgba(30,25,15,0.28)]" />
          {deceased && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 125" preserveAspectRatio="none" aria-hidden>
              <path d="M12 16 L88 110 M88 16 L12 110" className="stroke-program" strokeWidth={width >= 64 ? 3 : 5} strokeLinecap="round" fill="none" opacity="0.85" />
            </svg>
          )}
        </div>
        {label && (
          <div className="absolute inset-x-0 bottom-[2px] text-center font-mono text-[10px] font-medium tracking-[0.18em] text-ink-soft">{label}</div>
        )}
      </div>
      {clip && <PaperClip />}
    </div>
  );
}

function PaperClip() {
  return (
    <svg className="absolute -top-3 right-3" width="14" height="34" viewBox="0 0 14 34" fill="none" aria-hidden>
      <path
        d="M4 10V5.5a3 3 0 016 0V25a5 5 0 01-10 0V9"
        stroke="#9a978c"
        strokeWidth="1.6"
        transform="translate(2 2)"
      />
      <path d="M4 10V5.5a3 3 0 016 0V25a5 5 0 01-10 0V9" stroke="#e8e5dc" strokeWidth="0.6" transform="translate(2.4 1.6)" opacity="0.7" />
    </svg>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost-chalk" | "primary-chalk" | "danger"; size?: "sm" | "md" | "lg" };

/** Classes of a Button, for elements that must look like one (links that navigate). */
export function buttonClass(variant: NonNullable<BtnProps["variant"]> = "primary", size: NonNullable<BtnProps["size"]> = "md"): string {
  const base =
    "group relative inline-flex select-none items-center justify-center gap-2 font-display font-semibold uppercase transition-[background,color,border-color,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed";
  const sizes = { sm: "h-9 px-3 text-[12px] tracking-[0.14em]", md: "h-10 px-4 text-[13px] tracking-[0.16em]", lg: "h-12 px-6 text-[15px] tracking-[0.2em]" }[size];
  const variants = {
    primary: "bg-ink text-paper hover:bg-program disabled:bg-ink/25 disabled:text-paper/70",
    secondary: "border border-ink/70 text-ink hover:bg-ink hover:text-paper disabled:opacity-40",
    "primary-chalk": "bg-chalk text-room-900 hover:bg-program hover:text-paper disabled:opacity-40",
    "ghost-chalk": "border border-chalk/30 text-chalk hover:border-chalk hover:bg-chalk/5 disabled:opacity-40",
    // Ends something (Stop match): red outline, on paper or on the dark deck.
    danger: "border border-program text-program hover:bg-program hover:text-paper disabled:opacity-40",
  }[variant];
  return cx(base, sizes, variants);
}

export function Button({ variant = "primary", size = "md", className, children, ...rest }: BtnProps) {
  return (
    <button className={cx(buttonClass(variant, size), className)} {...rest}>
      {children}
    </button>
  );
}

/** HP bar: segmented, ink on paper. */
export function HpBar({ hp, tone = "ink" }: { hp: number; tone?: "ink" | "chalk" }) {
  const segs = 20;
  const filled = Math.ceil((Math.max(0, hp) / 100) * segs);
  const low = hp <= 30;
  return (
    <div className="flex items-center gap-[2px]">
      {Array.from({ length: segs }, (_, i) => (
        <span
          key={i}
          className={cx(
            "h-2 flex-1",
            i < filled ? (low ? "bg-program" : tone === "ink" ? "bg-ink" : "bg-chalk") : tone === "ink" ? "bg-ink/12" : "bg-chalk/12",
          )}
        />
      ))}
    </div>
  );
}

/** Japanese accent text, set correctly in Noto Serif JP. */
export function Kanji({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span lang="ja" className={cx("font-jp", className)}>
      {children}
    </span>
  );
}
