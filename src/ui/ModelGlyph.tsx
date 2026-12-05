"use client";

import { MODEL_SLOTS, shapePath, type ModelSlot } from "@/render/modelShapes";
import { useT } from "@/i18n";
import { cx } from "./primitives";

/**
 * A model's glyph: its slot's shape filled with its slot's hue, optionally
 * followed by the model's name in the same hue. Light hue on dark surfaces
 * (tone "chalk"), deep hue on paper (tone "ink").
 */
export function ModelGlyph({
  slot,
  label,
  tone = "chalk",
  size = 14,
  className,
}: {
  slot: ModelSlot;
  /** Model name shown next to the glyph (proper noun, never translated). */
  label?: string;
  tone?: "chalk" | "ink";
  size?: number;
  className?: string;
}) {
  const t = useT();
  const s = MODEL_SLOTS[slot - 1];
  const color = `var(${tone === "ink" ? s.cssVarInk : s.cssVar})`;
  const shapeName = t(`models.shapes.${s.shape}`);
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <svg width={size} height={size} viewBox="0 0 14 14" role={label ? undefined : "img"} aria-hidden={label ? true : undefined} aria-label={label ? undefined : `${t("models.slot", { n: slot })} · ${shapeName}`}>
        <path d={shapePath(s.shape, 7, 7, 4.6)} style={{ fill: color }} />
      </svg>
      {label && (
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em]" style={{ color }}>
          {label}
        </span>
      )}
    </span>
  );
}
