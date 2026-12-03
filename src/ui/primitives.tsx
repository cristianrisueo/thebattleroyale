"use client";

// Program-file primitives: stamps, tags, rarity marks, the dossier photo.

import { motion } from "motion/react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Gender } from "@/engine/types";
import { WEAPONS, type WeaponId } from "@/config/weapons";
import { avatarUri, type AvatarStyle } from "./avatar";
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
  return <span className={cx("font-mono text-[10px] font-medium uppercase tracking-[0.18em]", color, className)}>{children}</span>;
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
        "inline-flex h-[18px] items-center whitespace-nowrap border px-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em]",
        tone === "ink" ? "border-ink/30 text-ink-soft" : "border-chalk/20 text-chalk-dim",
      )}
    >
      {children}
    </span>
  );
}

/** Stamped class mark + tick marks for weapon rarity. Never loot colors. */
export function ClassMark({ weaponId, tone = "ink" }: { weaponId: WeaponId; tone?: "ink" | "chalk" }) {
  const w = WEAPONS[weaponId];
  const ink = tone === "ink";
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cx(
          "inline-flex h-[18px] items-center border px-1.5 font-display text-[10px] font-semibold tracking-[0.16em]",
          ink ? "border-ink text-ink" : "border-chalk/60 text-chalk",
          w.mark === "CLASS A" && (ink ? "bg-ink text-paper" : "bg-chalk text-room-900"),
        )}
      >
        {w.mark}
      </span>
      <span className="inline-flex items-end gap-[3px]" aria-label={`${w.ticks} of 5`}>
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
  const w = WEAPONS[weaponId];
  return (
    <div className="flex items-center gap-3">
      <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center border", tone === "ink" ? "border-ink/25 text-ink" : "border-chalk/20 text-chalk")}>
        <WeaponIcon icon={w.icon} size={26} />
      </span>
      <div className="min-w-0">
        <div className={cx("truncate font-display text-[15px] font-medium uppercase leading-tight tracking-wide", tone === "ink" ? "text-ink" : "text-chalk")}>{w.name}</div>
        {!compact && (
          <div className="mt-1">
            <ClassMark weaponId={weaponId} tone={tone} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Dossier ID photo: duotone portrait on a mottled backdrop, grain, thin frame,
 * student number on the frame, slight per-card rotation.
 */
export function DossierPhoto({
  seed,
  gender,
  label,
  width = 96,
  rotate = 0,
  deceased = false,
  style,
  clip = false,
  className,
}: {
  seed: string;
  gender: Gender;
  label?: string;
  width?: number;
  rotate?: number;
  deceased?: boolean;
  style?: AvatarStyle;
  clip?: boolean;
  className?: string;
}) {
  const height = Math.round(width * 1.25);
  return (
    <div className={cx("relative shrink-0", className)} style={{ width, transform: `rotate(${rotate}deg)` }}>
      <div className="relative bg-[#f4f0e6] p-[3px] pb-[14px] shadow-[0_1px_0_rgba(0,0,0,0.25),0_6px_14px_-8px_rgba(0,0,0,0.6)]">
        <div
          className="relative overflow-hidden"
          style={{
            height,
            background: "radial-gradient(90% 70% at 50% 35%, #b9b3a3 0%, #8f897a 70%, #7a7466 100%)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={avatarUri(seed, gender, style)}
            alt=""
            draggable={false}
            className="absolute mx-auto h-[138%] w-auto max-w-none select-none"
            style={{
              left: "50%",
              top: "-4%",
              transform: "translateX(-50%)",
              filter: deceased
                ? "grayscale(1) contrast(0.85) brightness(1.05) opacity(0.75)"
                : "grayscale(1) sepia(0.28) contrast(1.12) brightness(0.98)",
            }}
          />
          <div className="grain-overlay" />
          <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_18px_rgba(30,25,15,0.35)]" />
        </div>
        {label && (
          <div className="absolute inset-x-0 bottom-[2px] text-center font-mono text-[8.5px] font-medium tracking-[0.18em] text-ink-soft">{label}</div>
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

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost-chalk" | "primary-chalk"; size?: "md" | "lg" };

export function Button({ variant = "primary", size = "md", className, children, ...rest }: BtnProps) {
  const base =
    "group relative inline-flex select-none items-center justify-center gap-2 font-display font-semibold uppercase transition-[background,color,border-color,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed";
  const sizes = { md: "h-10 px-4 text-[13px] tracking-[0.16em]", lg: "h-12 px-6 text-[15px] tracking-[0.2em]" }[size];
  const variants = {
    primary: "bg-ink text-paper hover:bg-program disabled:bg-ink/25 disabled:text-paper/70",
    secondary: "border border-ink/70 text-ink hover:bg-ink hover:text-paper disabled:opacity-40",
    "primary-chalk": "bg-chalk text-room-900 hover:bg-program hover:text-paper disabled:opacity-40",
    "ghost-chalk": "border border-chalk/30 text-chalk hover:border-chalk hover:bg-chalk/5 disabled:opacity-40",
  }[variant];
  return (
    <button className={cx(base, sizes, variants, className)} {...rest}>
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
