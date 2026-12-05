// The island. A fixed, hand-authored 10×10 terrain layout (the same island for
// every seed, so reruns and cross-match comparisons share geography), plus a
// continuous coastline/elevation field derived from it. The field drives both
// walkability and the rendered chart, so what you see is what is walkable.

import type { Terrain } from "./types";
import { GAME, sectorName } from "@/config/game";
import { exp } from "./fmath";

// . sea  F forest  V village  H hills  B beach  S school (village)
const LAYOUT = [
  ".....BB...",
  "...BFFHB..",
  "..BFFHHHB.",
  ".BFVVFHFB.",
  ".BFVSVFF..",
  "BHHFVFFBB.",
  ".BHFFFVFB.",
  "..BHFFFVB.",
  "...BBF.BB.",
  "..........",
];

const CHAR_TERRAIN: Record<string, Terrain> = { ".": "sea", F: "forest", V: "village", H: "hills", B: "beach", S: "village" };

export interface SectorInfo {
  col: number;
  row: number;
  name: string;
  terrain: Terrain;
  land: boolean;
  cx: number;
  cy: number;
}

export const SECTORS: SectorInfo[] = [];
for (let row = 0; row < GAME.GRID; row++) {
  for (let col = 0; col < GAME.GRID; col++) {
    const ch = LAYOUT[row][col];
    const terrain = CHAR_TERRAIN[ch];
    SECTORS.push({
      col,
      row,
      name: sectorName(col, row),
      terrain,
      land: terrain !== "sea",
      cx: (col + 0.5) * GAME.SECTOR,
      cy: (row + 0.5) * GAME.SECTOR,
    });
  }
}

export const SECTOR_BY_NAME: Record<string, SectorInfo> = Object.fromEntries(SECTORS.map((s) => [s.name, s]));
export const LAND_SECTORS = SECTORS.filter((s) => s.land);

const schoolIdx = LAYOUT.findIndex((r) => r.includes("S"));
export const SCHOOL = {
  col: LAYOUT[schoolIdx].indexOf("S"),
  row: schoolIdx,
  get name() {
    return sectorName(this.col, this.row);
  },
  get x() {
    return (this.col + 0.5) * GAME.SECTOR;
  },
  get y() {
    return (this.row + 0.5) * GAME.SECTOR + 10;
  },
};

export function sectorAt(x: number, y: number): SectorInfo {
  const col = Math.max(0, Math.min(GAME.GRID - 1, Math.floor(x / GAME.SECTOR)));
  const row = Math.max(0, Math.min(GAME.GRID - 1, Math.floor(y / GAME.SECTOR)));
  return SECTORS[row * GAME.GRID + col];
}

// ───────── Continuous fields ─────────
// Sampled on a RES×RES grid over the world; bilinear lookups.
export const FIELD_RES = 200; // 5 m cells
const CELL = GAME.WORLD / FIELD_RES;

// Deterministic value noise (fixed seed: the island never changes).
function hash2(ix: number, iy: number): number {
  let h = (ix * 374761393 + iy * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbm(x: number, y: number, oct = 4): number {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise(x * f, y * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return v; // ~0..1
}

function blurMask(pred: (s: SectorInfo) => boolean, sigma: number): Float32Array {
  // Gaussian-blurred sector mask, evaluated at field resolution.
  const out = new Float32Array(FIELD_RES * FIELD_RES);
  const r = Math.ceil((sigma * 3) / GAME.SECTOR) + 1;
  const inv2s2 = 1 / (2 * sigma * sigma);
  // Integrate the gaussian over each sector square analytically via erf separability.
  const erf = (x: number) => {
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * exp(-x * x);
    return x >= 0 ? y : -y;
  };
  const k = 1 / (Math.SQRT2 * sigma);
  void inv2s2;
  for (let j = 0; j < FIELD_RES; j++) {
    for (let i = 0; i < FIELD_RES; i++) {
      const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      const c0 = Math.floor(x / GAME.SECTOR), r0 = Math.floor(y / GAME.SECTOR);
      let v = 0;
      for (let rr = r0 - r; rr <= r0 + r; rr++) {
        for (let cc = c0 - r; cc <= c0 + r; cc++) {
          if (rr < 0 || cc < 0 || rr >= GAME.GRID || cc >= GAME.GRID) continue;
          const s = SECTORS[rr * GAME.GRID + cc];
          if (!pred(s)) continue;
          const x0 = cc * GAME.SECTOR, x1 = x0 + GAME.SECTOR, y0 = rr * GAME.SECTOR, y1 = y0 + GAME.SECTOR;
          const wx = 0.5 * (erf((x1 - x) * k) - erf((x0 - x) * k));
          const wy = 0.5 * (erf((y1 - y) * k) - erf((y0 - y) * k));
          v += wx * wy;
        }
      }
      out[j * FIELD_RES + i] = v;
    }
  }
  return out;
}

let _land: Float32Array | null = null;
let _elev: Float32Array | null = null;

/** Land field: > 0.5 is land. Includes coastline noise. */
export function landField(): Float32Array {
  if (_land) return _land;
  const base = blurMask((s) => s.land, 34);
  for (let j = 0; j < FIELD_RES; j++) {
    for (let i = 0; i < FIELD_RES; i++) {
      const wx = (fbm(i * 0.02 + 31, j * 0.02 + 7, 3) - 0.5) * 18;
      const wy = (fbm(i * 0.02 + 3, j * 0.02 + 41, 3) - 0.5) * 18;
      const n = fbm((i + wx) * 0.04, (j + wy) * 0.04, 5) - 0.5;
      const idx = j * FIELD_RES + i;
      // Keep the world border always sea.
      const edge = Math.min(i, j, FIELD_RES - 1 - i, FIELD_RES - 1 - j) / 10;
      base[idx] = Math.min(base[idx] + n * 0.5, Math.min(1, edge));
    }
  }
  _land = base;
  return base;
}

/** Elevation field in 0..1 (hills high, forest mid, beach low). Used for contour lines. */
export function elevationField(): Float32Array {
  if (_elev) return _elev;
  const hills = blurMask((s) => s.terrain === "hills", 60);
  const forest = blurMask((s) => s.terrain === "forest", 70);
  const land = landField();
  const out = new Float32Array(FIELD_RES * FIELD_RES);
  for (let j = 0; j < FIELD_RES; j++) {
    for (let i = 0; i < FIELD_RES; i++) {
      const idx = j * FIELD_RES + i;
      const n = fbm(i * 0.03 + 17, j * 0.03 + 5, 4);
      const l = Math.max(0, Math.min(1, (land[idx] - 0.5) * 2.2));
      out[idx] = l * (0.18 + hills[idx] * 0.6 + forest[idx] * 0.18 + (n - 0.5) * 0.22);
    }
  }
  _elev = out;
  return out;
}

export function sampleField(f: Float32Array, x: number, y: number): number {
  const fx = Math.max(0, Math.min(FIELD_RES - 1.001, x / CELL - 0.5));
  const fy = Math.max(0, Math.min(FIELD_RES - 1.001, y / CELL - 0.5));
  const i = Math.floor(fx), j = Math.floor(fy);
  const tx = fx - i, ty = fy - j;
  const a = f[j * FIELD_RES + i], b = f[j * FIELD_RES + i + 1];
  const c = f[(j + 1) * FIELD_RES + i], d = f[(j + 1) * FIELD_RES + i + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

export function isWalkable(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > GAME.WORLD || y > GAME.WORLD) return false;
  return sampleField(landField(), x, y) > 0.52;
}

/**
 * Terrain at a point. Terrain patches follow the sector layout but with
 * organic, noise-warped boundaries (the chart uses the same lookup, so what
 * you see is what plays). Sea-coded cells holding walkable land read as beach.
 */
export function terrainLookup(x: number, y: number): Terrain {
  const wx = x + (fbm(x * 0.006 + 11, y * 0.006 + 3, 4) - 0.5) * 150;
  const wy = y + (fbm(x * 0.006 + 5, y * 0.006 + 19, 4) - 0.5) * 150;
  const s = sectorAt(Math.max(0, Math.min(GAME.WORLD - 1, wx)), Math.max(0, Math.min(GAME.WORLD - 1, wy)));
  return s.terrain === "sea" ? "beach" : s.terrain;
}

export function terrainAt(x: number, y: number): Terrain {
  if (!isWalkable(x, y)) return "sea";
  return terrainLookup(x, y);
}

/** Sectors that are at least 30% walkable land (zones can only be placed on these). */
let _playable: SectorInfo[] | null = null;
export function playableSectors(): SectorInfo[] {
  if (_playable) return _playable;
  _playable = SECTORS.filter((s) => {
    let n = 0;
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) if (isWalkable(s.col * GAME.SECTOR + 5 + a * 10, s.row * GAME.SECTOR + 5 + b * 10)) n++;
    return n >= 30;
  });
  return _playable;
}

/** Nearest walkable point to (x,y) inside a given sector (falls back to sector center search). */
export function walkablePointIn(sectorName: string, prefX?: number, prefY?: number): { x: number; y: number } | null {
  const s = SECTOR_BY_NAME[sectorName];
  if (!s) return null;
  const px = prefX ?? s.cx, py = prefY ?? s.cy;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let a = 0; a < 9; a++) {
    for (let b = 0; b < 9; b++) {
      const x = s.col * GAME.SECTOR + 6 + a * 11, y = s.row * GAME.SECTOR + 6 + b * 11;
      if (!isWalkable(x, y)) continue;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}
