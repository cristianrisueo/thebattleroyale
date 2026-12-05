// Model encoding shared by the map, the lab tabs and the character file: each
// model in a match gets a slot, and each slot one shape and one hue (tokens
// --color-model-N / --color-model-N-ink, mirrored in palette.ts). Slots follow
// the catalog order of the match's models, so a model keeps its glyph for the
// whole session. Pure geometry: no Pixi, no DOM.

import { MODELS } from "@/config/models";
import type { Token } from "./palette";

export type ModelShape = "circle" | "diamond" | "triangle" | "square" | "hexagon";
export type ModelSlot = 1 | 2 | 3 | 4 | 5;

export interface SlotStyle {
  slot: ModelSlot;
  shape: ModelShape;
  /** CSS custom property for dark surfaces and the map. */
  cssVar: string;
  /** CSS custom property for paper. */
  cssVarInk: string;
  /** palette.ts token (canvas). */
  token: Token;
  tokenInk: Token;
}

export const MODEL_SLOTS: readonly SlotStyle[] = ([1, 2, 3, 4, 5] as const).map((slot) => ({
  slot,
  shape: (["circle", "diamond", "triangle", "square", "hexagon"] as const)[slot - 1],
  cssVar: `--color-model-${slot}`,
  cssVarInk: `--color-model-${slot}-ink`,
  token: `model${slot}` as Token,
  tokenInk: `model${slot}Ink` as Token,
}));

/** Slots for a match's models (1 to 4, a 5th for an extra), in catalog order. Unknown ids go last. */
export function assignModelSlots(modelIds: readonly string[]): Map<string, ModelSlot> {
  const rank = (id: string) => {
    const i = MODELS.findIndex((m) => m.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const unique = [...new Set(modelIds)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return new Map(unique.slice(0, MODEL_SLOTS.length).map((id, i) => [id, (i + 1) as ModelSlot]));
}

/**
 * Polygon points of a shape centred on (0, 0) with nominal radius r, or null
 * for the circle. Sized so all five read as the same visual weight.
 */
export function shapePoints(shape: ModelShape, r: number): [number, number][] | null {
  switch (shape) {
    case "circle":
      return null;
    case "diamond":
      return [[0, -r * 1.3], [r * 1.3, 0], [0, r * 1.3], [-r * 1.3, 0]];
    case "triangle":
      return [[0, -r * 1.25], [r * 1.2, r * 0.95], [-r * 1.2, r * 0.95]];
    case "square": {
      const s = r * 0.92;
      return [[-s, -s], [s, -s], [s, s], [-s, s]];
    }
    case "hexagon":
      return [[-r, 0], [-r / 2, -r * 0.9], [r / 2, -r * 0.9], [r, 0], [r / 2, r * 0.9], [-r / 2, r * 0.9]];
  }
}

/** SVG path data for a shape centred on (cx, cy); circles become two arcs. */
export function shapePath(shape: ModelShape, cx: number, cy: number, r: number): string {
  const pts = shapePoints(shape, r);
  if (!pts) return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${+(cx + x).toFixed(2)} ${+(cy + y).toFixed(2)}`).join("") + "Z";
}
