// Map palette and motion tokens for the canvas renderer (Pixi + the baked
// chart). Mirrors the CSS tokens in src/app/globals.css (@theme); the two
// must stay in sync. See docs/DESIGN.md §"Two materials".
//
// PRINT: the matte chart. Graded by time of day, never glows.
// SIGNAL: luminous telemetry drawn over it. Never graded.
// Red means death or active danger only; amber means warnings only.

export const HEX = {
  bgRoom: "#0B0D0E",
  bgPanel: "#111416",
  paper: "#E9E4D8",
  ink: "#16150F",
  red: "#C1272D",
  redDim: "#6B2A2A",
  amber: "#D9A441",
  signal: "#F2EEE3",
  signalHot: "#FFF4E0",
  seaDeep: "#0A1216",
  seaMid: "#0E191E",
  seaShallow: "#13222A",
  seaLine: "#6F8A8F",
  landBase: "#5A5644",
  landForest: "#3E4838",
  landHill: "#69634F",
  landVillage: "#55524A",
  landSand: "#756C56",
  landContour: "#2B281F",
  landBuilding: "#23221E",
  // Model encoding (lab): one hue per model slot, light for dark surfaces and the map,
  // deep ("Ink") for paper. Shapes live in modelShapes.ts.
  model1: "#5DCAA5",
  model1Ink: "#0F6E56",
  model2: "#AFA9EC",
  model2Ink: "#534AB7",
  model3: "#85B7EB",
  model3Ink: "#185FA5",
  model4: "#E59BD4",
  model4Ink: "#8A3A7E",
  model5: "#CFCAB9",
  model5Ink: "#5F5E5A",
} as const;

export type Token = keyof typeof HEX;
export const C = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [k, parseInt(v.slice(1), 16)])) as Record<Token, number>;
export const RGB = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [k, [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)]])) as Record<Token, [number, number, number]>;

/** Motion: durations (ms) and easings shared by the map and the DOM. */
export const DUR = { micro: 120, fast: 200, base: 320, slow: 600, beat: 1200 } as const;
export const EASE = {
  out: (t: number) => 1 - Math.pow(1 - t, 4), // ease-out-quart
  inOut: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
  stamp: (t: number) => {
    const c1 = 1.56, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
} as const;

/**
 * Map layers, bottom to top (L0–L15). PRINT layers are graded; SIGNAL layers are not.
 *  L0 sea · L1 land · L2 terrain detail · L3 contours/paths · L4 landmarks · L5 grid
 *  L6 zones (print hatch) · L7 zone fog · L8 memory (X marks, weapon diamonds)
 *  L9 relationships · L10 trails · L11 selection field (vision, intent)
 *  L12 students · L13 combat fx · L14 labels · L15 post (scanlines, grain, vignette)
 */
export const LAYER = { sea: 0, land: 1, detail: 2, contours: 3, landmarks: 4, grid: 5, zones: 6, fog: 7, memory: 8, relations: 9, trails: 10, field: 11, students: 12, combat: 13, labels: 14, post: 15 } as const;

/** WCAG relative luminance contrast ratio between two hex colors. */
export function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
