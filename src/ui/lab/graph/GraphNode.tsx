"use client";

// One student in a social graph (the character file's personal network and the
// Relationships tab): their model's shape and hue, a paper outline, and a name
// with a paper halo so edges never cross it. Students without a model (bots)
// are a plain faint circle.

import { MODEL_SLOTS, shapePath, type ModelSlot } from "@/render/modelShapes";

export function GraphNode({
  x,
  y,
  slot,
  label,
  r = 5,
  strong = false,
  dead = false,
  labelDx = 0,
  labelDy,
  anchor = "middle",
}: {
  x: number;
  y: number;
  slot?: ModelSlot;
  label: string;
  r?: number;
  strong?: boolean;
  /** Dead at this point of the match: faded, with a cross after the name. */
  dead?: boolean;
  labelDx?: number;
  /** Label offset below the node (default: under it). */
  labelDy?: number;
  anchor?: "start" | "middle" | "end";
}) {
  const s = slot ? MODEL_SLOTS[slot - 1] : null;
  return (
    <g opacity={dead ? 0.42 : 1}>
      {s ? (
        <path d={shapePath(s.shape, x, y, r)} style={{ fill: `var(${s.cssVarInk})`, stroke: "var(--color-paper)" }} strokeWidth={1.2} />
      ) : (
        <circle cx={x} cy={y} r={r} style={{ fill: "var(--color-ink-faint)", stroke: "var(--color-paper)" }} strokeWidth={1.2} />
      )}
      <text
        x={x + labelDx}
        y={y + (labelDy ?? r + 11)}
        textAnchor={anchor}
        className="font-mono"
        style={{ fill: "var(--color-ink)", stroke: "var(--color-paper)", strokeWidth: 3, paintOrder: "stroke", fontSize: strong ? 11 : 9.5, fontWeight: strong ? 600 : 400 }}
      >
        {label}
        {dead ? " ×" : ""}
      </text>
    </g>
  );
}

/** A student's short name in a graph: the given name (unique in the class; family names are not). */
export const shortName = (full: string) => full.split(" ")[0];

/** Draws a line hollow: a red casing with a paper core (a betrayal the backup bot carried out). */
export function HollowLine({ x1, y1, x2, y2, dash, width = 1.6 }: { x1: number; y1: number; x2: number; y2: number; dash?: string; width?: number }) {
  return (
    <>
      <line x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: "var(--color-program)" }} strokeWidth={width + 2} strokeDasharray={dash} opacity={0.85} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: "var(--color-paper)" }} strokeWidth={width} strokeDasharray={dash} />
    </>
  );
}
