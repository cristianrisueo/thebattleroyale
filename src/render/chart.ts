// Bakes the static island chart into a canvas, once: terrain tints and
// textures, contour lines, coastline with chart-style echo lines, sector grid.
// Everything dynamic (zones, students, effects) is drawn by Pixi on top.

import { GAME } from "@/config/game";
import { FIELD_RES, SECTORS, elevationField, fbm, landField, sampleField } from "@/engine/map";
import type { Terrain } from "@/engine/types";

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export const CHART_COLORS = {
  seaDeep: hex("#0c1216"),
  seaNear: hex("#132028"),
  seaLine: hex("#4c6670"),
  coast: hex("#d9d4c4"),
  grid: hex("#c9c4b4"),
  forest: hex("#2c3a31"),
  village: hex("#47463f"),
  hills: hex("#585139"),
  beach: hex("#6e6750"),
  contour: hex("#c8bf9c"),
};

const TERRAINS: Exclude<Terrain, "sea">[] = ["forest", "village", "hills", "beach"];

function terrainWeights(): Record<string, Float32Array> {
  // Per-terrain soft masks at field resolution (box-blurred sector masks).
  const out: Record<string, Float32Array> = {};
  const R = FIELD_RES;
  const per = R / GAME.GRID;
  for (const t of TERRAINS) {
    const raw = new Float32Array(R * R);
    for (let j = 0; j < R; j++) {
      for (let i = 0; i < R; i++) {
        const s = SECTORS[Math.floor(j / per) * GAME.GRID + Math.floor(i / per)];
        let tt = s.terrain;
        if (tt === "sea") tt = "beach";
        raw[j * R + i] = tt === t ? 1 : 0;
      }
    }
    // Two box-blur passes (radius 4 cells ≈ 20 m) for soft transitions.
    const tmp = new Float32Array(R * R);
    const rad = 4;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < R; j++) {
        let acc = 0;
        for (let i = -rad; i <= rad; i++) acc += raw[j * R + Math.max(0, Math.min(R - 1, i))];
        for (let i = 0; i < R; i++) {
          tmp[j * R + i] = acc / (2 * rad + 1);
          acc += raw[j * R + Math.min(R - 1, i + rad + 1)] - raw[j * R + Math.max(0, i - rad)];
        }
      }
      for (let i = 0; i < R; i++) {
        let acc = 0;
        for (let j = -rad; j <= rad; j++) acc += tmp[Math.max(0, Math.min(R - 1, j)) * R + i];
        for (let j = 0; j < R; j++) {
          raw[j * R + i] = acc / (2 * rad + 1);
          acc += tmp[Math.min(R - 1, j + rad + 1) * R + i] - tmp[Math.max(0, j - rad) * R + i];
        }
      }
    }
    out[t] = raw;
  }
  return out;
}

function hashPx(x: number, y: number): number {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export interface BakeOptions {
  size: number; // px (square)
}

export function bakeChart({ size }: BakeOptions): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const land = landField();
  const elev = elevationField();
  const weights = terrainWeights();
  const mPerPx = GAME.WORLD / size;
  const pxScale = size / 1000; // texture features scale with resolution

  // Per-pixel fields (needed for gradient-based antialiased lines).
  const L = new Float32Array(size * size);
  const E = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wx = (x + 0.5) * mPerPx, wy = (y + 0.5) * mPerPx;
      L[y * size + x] = sampleField(land, wx, wy);
      E[y * size + x] = sampleField(elev, wx, wy);
    }
  }

  const C = CHART_COLORS;
  const CONTOUR_STEP = 0.075;
  const sectorPx = size / GAME.GRID;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const l = L[idx];
      const wx = (x + 0.5) * mPerPx, wy = (y + 0.5) * mPerPx;
      const xr = x < size - 1 ? idx + 1 : idx - 1;
      const yd = y < size - 1 ? idx + size : idx - size;
      let r: number, g: number, b: number;

      // Coast distance proxy (land field gradient).
      const gl = Math.hypot(L[xr] - l, L[yd] - l) + 1e-6;
      const coastDist = (l - 0.52) / gl; // in px, + inland, - seaward

      if (l < 0.52) {
        // Sea: deep→near coast, with chart echo lines and fine hatching.
        const near = smooth(-60 * pxScale, 0, coastDist);
        r = C.seaDeep[0] + (C.seaNear[0] - C.seaDeep[0]) * near;
        g = C.seaDeep[1] + (C.seaNear[1] - C.seaDeep[1]) * near;
        b = C.seaDeep[2] + (C.seaNear[2] - C.seaDeep[2]) * near;
        // Echo lines at fixed distances from the coast.
        let echo = 0;
        for (const [d, a] of [[7, 0.32], [15, 0.2], [26, 0.11]] as const) {
          const dd = Math.abs(-coastDist - d * pxScale);
          echo = Math.max(echo, a * (1 - smooth(0.2, 1.1, dd)));
        }
        // Diagonal hatching, very faint, fading away from coast.
        const hatch = ((x + y) % Math.max(4, Math.round(7 * pxScale)) === 0 ? 0.045 : 0) * (0.4 + near);
        const a = echo + hatch;
        r += (C.seaLine[0] - r) * a;
        g += (C.seaLine[1] - g) * a;
        b += (C.seaLine[2] - b) * a;
      } else {
        // Land: blend terrain tints.
        const fi = Math.min(FIELD_RES - 1, Math.floor((wx / GAME.WORLD) * FIELD_RES));
        const fj = Math.min(FIELD_RES - 1, Math.floor((wy / GAME.WORLD) * FIELD_RES));
        const fIdx = fj * FIELD_RES + fi;
        let tot = 0;
        r = g = b = 0;
        for (const t of TERRAINS) {
          const w = weights[t][fIdx];
          if (w <= 0) continue;
          const c = C[t];
          r += c[0] * w;
          g += c[1] * w;
          b += c[2] * w;
          tot += w;
        }
        if (tot > 0) {
          r /= tot;
          g /= tot;
          b /= tot;
        } else [r, g, b] = C.beach;
        const wf = weights.forest[fIdx] / (tot || 1);
        const wv = weights.village[fIdx] / (tot || 1);
        const wb = weights.beach[fIdx] / (tot || 1);
        const wh = weights.hills[fIdx] / (tot || 1);

        // Large-scale tonal variation (printed ink unevenness).
        const tone = (fbm(wx * 0.012, wy * 0.012, 3) - 0.5) * 18;
        r += tone;
        g += tone;
        b += tone * 0.8;

        // Forest: stipple of tree marks.
        if (wf > 0.15) {
          const cell = Math.max(3, Math.round(6 * pxScale));
          const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
          const h = hashPx(cx, cy);
          const ox = (hashPx(cy, cx) * 0.6 + 0.2) * cell, oy = (h * 0.6 + 0.2) * cell;
          const d = Math.hypot((x % cell) - ox, (y % cell) - oy);
          if (h > 0.35 && d < 1.1 * pxScale) {
            const k = -16 * wf;
            r += k; g += k; b += k;
          }
        }
        // Village: small building blocks.
        if (wv > 0.3) {
          const cell = Math.max(5, Math.round(11 * pxScale));
          const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
          const h = hashPx(cx + 991, cy + 37);
          const lx = x % cell, ly = y % cell;
          const bw = (0.35 + hashPx(cx, cy + 5) * 0.3) * cell, bh = (0.3 + hashPx(cx + 9, cy) * 0.3) * cell;
          if (h > 0.45 && lx > 1 && ly > 1 && lx < 1 + bw && ly < 1 + bh) {
            const k = 22 * wv;
            r += k; g += k; b += k * 0.9;
          }
        }
        // Beach: fine sand grain.
        if (wb > 0.2) {
          const h = hashPx(x, y);
          if (h > 0.86) {
            const k = 12 * wb;
            r += k; g += k; b += k * 0.8;
          }
        }
        // Hills: subtle hillshade from elevation gradient (light from NW).
        const ge = (E[xr] - E[idx]) * size;
        const gn = (E[yd] - E[idx]) * size;
        const shade = Math.max(-1, Math.min(1, -(ge + gn) * 1.4)) * (8 + 14 * wh);
        r += shade; g += shade; b += shade;

        // Contour lines (antialiased via gradient).
        const e = E[idx] / CONTOUR_STEP;
        const fr = Math.abs(e - Math.round(e));
        const grad = (Math.hypot(E[xr] - E[idx], E[yd] - E[idx]) / CONTOUR_STEP) + 1e-6;
        const dpx = fr / grad;
        const major = Math.round(e) % 4 === 0;
        const lineA = (1 - smooth(0.25, major ? 1.25 : 0.95, dpx)) * (major ? 0.34 : 0.17) * smooth(0.52, 0.6, l);
        r += (C.contour[0] - r) * lineA;
        g += (C.contour[1] - g) * lineA;
        b += (C.contour[2] - b) * lineA;

        // Coastline: crisp chalk line.
        const ca = (1 - smooth(0.3, 1.4 * pxScale, Math.abs(coastDist))) * 0.85;
        r += (C.coast[0] - r) * ca;
        g += (C.coast[1] - g) * ca;
        b += (C.coast[2] - b) * ca;
      }

      // Seaward side of coastline (keep line continuous across the threshold).
      if (l < 0.52) {
        const ca = (1 - smooth(0.3, 1.4 * pxScale, Math.abs(coastDist))) * 0.85;
        r += (C.coast[0] - r) * ca;
        g += (C.coast[1] - g) * ca;
        b += (C.coast[2] - b) * ca;
      }

      // Sector grid: thin lines + stronger tick crosses at intersections.
      const gx = x % sectorPx, gy = y % sectorPx;
      const dxg = Math.min(gx, sectorPx - gx), dyg = Math.min(gy, sectorPx - gy);
      const onLine = Math.min(dxg, dyg);
      let ga = (1 - smooth(0.2, 0.9, onLine)) * 0.12;
      const crossLen = 5 * pxScale;
      if ((dxg < 0.9 && dyg < crossLen) || (dyg < 0.9 && dxg < crossLen)) ga = Math.max(ga, 0.42);
      r += (C.grid[0] - r) * ga;
      g += (C.grid[1] - g) * ga;
      b += (C.grid[2] - b) * ga;

      // Film grain.
      const n = (hashPx(x * 3 + 1, y * 7 + 3) - 0.5) * 9;
      const o = idx * 4;
      data[o] = Math.max(0, Math.min(255, r + n));
      data[o + 1] = Math.max(0, Math.min(255, g + n));
      data[o + 2] = Math.max(0, Math.min(255, b + n));
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Monitor vignette.
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}
