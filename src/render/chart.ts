// The PRINT layer: bakes the static island chart once (and again at higher
// resolution when the camera zooms in). A matte, printed survey chart:
//  sea   depth gradient, bathymetric contours, five waterlines along the coast, foam
//  coast an ink line
//  land  noise-warped terrain blends, hillshade from the NW, contours with index
//        contours and summit spot heights, beach stipple, tree marks, village
//        streets and buildings, footpaths, landmark symbols
//  paper fibre and blotch texture over everything; sector grid with corner crosses
// Nothing here glows; the day/night grade is applied to this layer only.

import { GAME } from "@/config/game";
import { FIELD_RES, elevationField, fbm, isWalkable, landField, sampleField, terrainLookup } from "@/engine/map";
import type { Terrain } from "@/engine/types";
import { landmarks } from "./landmarks";
import { RGB } from "./palette";

type V3 = [number, number, number];
const TERRAINS: Exclude<Terrain, "sea">[] = ["forest", "village", "hills", "beach"];
const FILL: Record<Exclude<Terrain, "sea">, V3> = { forest: RGB.landForest, village: RGB.landVillage, hills: RGB.landHill, beach: RGB.landSand };
const rgba = (c: V3, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function hashPx(x: number, y: number): number {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────── cached fields ─────────

let _weights: Record<string, Float32Array> | null = null;
function terrainWeights(): Record<string, Float32Array> {
  if (_weights) return _weights;
  const out: Record<string, Float32Array> = {};
  const R = FIELD_RES, cell = GAME.WORLD / R;
  const lookup = new Array<string>(R * R);
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) lookup[j * R + i] = terrainLookup((i + 0.5) * cell, (j + 0.5) * cell);
  for (const t of TERRAINS) {
    const raw = new Float32Array(R * R);
    for (let q = 0; q < R * R; q++) raw[q] = lookup[q] === t ? 1 : 0;
    const tmp = new Float32Array(R * R);
    const rad = 3;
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
  _weights = out;
  return out;
}

/** Distance (m) from each sea cell to the nearest land, chamfer transform at field resolution. */
let _seaDist: Float32Array | null = null;
function seaDistance(): Float32Array {
  if (_seaDist) return _seaDist;
  const R = FIELD_RES, cell = GAME.WORLD / R;
  const land = landField();
  const d = new Float32Array(R * R).fill(1e9);
  for (let q = 0; q < R * R; q++) if (land[q] > 0.52) d[q] = 0;
  const a = cell, b = cell * Math.SQRT2;
  for (let j = 0; j < R; j++)
    for (let i = 0; i < R; i++) {
      const q = j * R + i;
      if (i > 0) d[q] = Math.min(d[q], d[q - 1] + a);
      if (j > 0) d[q] = Math.min(d[q], d[q - R] + a);
      if (i > 0 && j > 0) d[q] = Math.min(d[q], d[q - R - 1] + b);
      if (i < R - 1 && j > 0) d[q] = Math.min(d[q], d[q - R + 1] + b);
    }
  for (let j = R - 1; j >= 0; j--)
    for (let i = R - 1; i >= 0; i--) {
      const q = j * R + i;
      if (i < R - 1) d[q] = Math.min(d[q], d[q + 1] + a);
      if (j < R - 1) d[q] = Math.min(d[q], d[q + R] + a);
      if (i < R - 1 && j < R - 1) d[q] = Math.min(d[q], d[q + R + 1] + b);
      if (i > 0 && j < R - 1) d[q] = Math.min(d[q], d[q + R - 1] + b);
    }
  _seaDist = d;
  return d;
}

/** Elevation gradient on the field grid (central differences over 2 cells = 10 m), for a smooth hillshade. */
let _grad: [Float32Array, Float32Array] | null = null;
function elevationGradient(): [Float32Array, Float32Array] {
  if (_grad) return _grad;
  const R = FIELD_RES, e = elevationField();
  const gx = new Float32Array(R * R), gy = new Float32Array(R * R);
  for (let j = 0; j < R; j++)
    for (let i = 0; i < R; i++) {
      const at = (a: number, b: number) => e[Math.max(0, Math.min(R - 1, b)) * R + Math.max(0, Math.min(R - 1, a))];
      gx[j * R + i] = (at(i + 2, j) - at(i - 2, j)) / 4;
      gy[j * R + i] = (at(i, j + 2) - at(i, j - 2)) / 4;
    }
  _grad = [gx, gy];
  return _grad;
}

/** A 2D canvas on the page or in a worker (OffscreenCanvas). */
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
function makeCanvas(size: number): AnyCanvas {
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    return c;
  }
  return new OffscreenCanvas(size, size);
}
const ctx2d = (c: AnyCanvas) => c.getContext("2d") as CanvasRenderingContext2D;

/** Summit height labels: drawn on the page (they need the page font), not in the worker. */
export interface SummitLabel {
  x: number;
  y: number;
  e: number;
}

export interface BakeOptions {
  size: number;
}

export function bakeChart({ size }: BakeOptions): HTMLCanvasElement {
  const it = bakeSteps(size, true);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value.canvas as HTMLCanvasElement;
}

/** Worker entry: the whole bake without text, plus the summit labels to draw on the page. */
export function bakeChartCore(size: number): { canvas: AnyCanvas; labels: SummitLabel[] } {
  const it = bakeSteps(size, false);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/**
 * Bake in time slices so a re-bake never blocks a frame (the zoom re-bake is
 * ~6 M pixels). Resolves with the finished canvas.
 */
export function bakeChartAsync(size: number, budgetMs = 8): { promise: Promise<HTMLCanvasElement>; cancel: () => void } {
  const it = bakeSteps(size, true);
  let cancelled = false;
  const promise = new Promise<HTMLCanvasElement>((resolve) => {
    const step = () => {
      if (cancelled) return;
      const t0 = performance.now();
      let r = it.next();
      while (!r.done && performance.now() - t0 < budgetMs) r = it.next();
      if (r.done) resolve(r.value.canvas as HTMLCanvasElement);
      else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  });
  return { promise, cancel: () => (cancelled = true) };
}

/** The bake as a generator: yields every few rows. */
function* bakeSteps(size: number, withText: boolean): Generator<void, { canvas: AnyCanvas; labels: SummitLabel[] }, void> {
  const canvas = makeCanvas(size);
  const ctx = ctx2d(canvas);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const land = landField();
  const elev = elevationField();
  const weights = terrainWeights();
  const seaD = seaDistance();
  const [GX, GY] = elevationGradient();
  const mPerPx = GAME.WORLD / size;
  const px = size / 1000; // feature scale (1 at 1000 px)

  const L = new Float32Array(size * size);
  const E = new Float32Array(size * size);
  const SD = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const wx = (x + 0.5) * mPerPx, wy = (y + 0.5) * mPerPx;
      const q = y * size + x;
      L[q] = sampleField(land, wx, wy);
      E[q] = sampleField(elev, wx, wy);
      SD[q] = sampleField(seaD, wx, wy);
      if (x === size - 1 && y % 16 === 15) yield;
    }

  const CONTOUR = 0.06; // elevation units per contour (≈ 16 m)
  const sectorPx = size / GAME.GRID;
  const ink = RGB.ink, line = RGB.seaLine, contour = RGB.landContour, paper = RGB.paper;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const q = y * size + x;
      const l = L[q];
      const wx = (x + 0.5) * mPerPx, wy = (y + 0.5) * mPerPx;
      const xr = x < size - 1 ? q + 1 : q - 1;
      const yd = y < size - 1 ? q + size : q - size;
      const gl = Math.hypot(L[xr] - l, L[yd] - l) + 1e-6;
      const coast = (l - 0.52) / gl; // px: + inland, − seaward (accurate near the coast)
      let c: V3;

      if (l < 0.52) {
        // depth: shallow near the coast, deep offshore
        const dm = Math.max(SD[q], -coast * mPerPx);
        const t1 = smooth(0, 70, dm), t2 = smooth(60, 260, dm);
        c = mix(mix(RGB.seaShallow, RGB.seaMid, t1), RGB.seaDeep, t2);
        // bathymetric contours at 50/110/190 m offshore, broken (dashed by noise)
        let bath = 0;
        for (const b of [50, 110, 190]) {
          const dd = Math.abs(dm - b) / mPerPx;
          const brk = fbm(wx * 0.03, wy * 0.03, 2) > 0.42 ? 1 : 0;
          bath = Math.max(bath, (1 - smooth(0.2, 0.9, dd)) * 0.16 * brk);
        }
        // five waterlines hugging the coast (metres offshore), fading outward
        let wl = 0;
        const sp = -coast;
        if (dm < 48) {
          for (const [d, a] of [[5, 0.5], [11, 0.36], [18, 0.26], [27, 0.17], [38, 0.1]] as const) {
            const dd = Math.abs(dm - d) / mPerPx;
            wl = Math.max(wl, a * (1 - smooth(0.3 * Math.max(1, px), 1.1 * Math.max(1, px), dd)));
          }
        }
        c = mix(c, line, bath + wl);
        // foam: a broken light rim right at the shore
        const foam = (1 - smooth(0.5, 2.6 * px, sp)) * smooth(0.35, 0.65, fbm(wx * 0.09, wy * 0.09, 2));
        c = mix(c, paper, foam * 0.32);
      } else {
        const fi = Math.min(FIELD_RES - 1, Math.floor((wx / GAME.WORLD) * FIELD_RES));
        const fj = Math.min(FIELD_RES - 1, Math.floor((wy / GAME.WORLD) * FIELD_RES));
        const f = fj * FIELD_RES + fi;
        // noise-warped blend weights: a second warp at pixel scale breaks the field grid
        const warp = (fbm(wx * 0.05, wy * 0.05, 2) - 0.5) * 0.5;
        let tot = 0;
        c = [0, 0, 0];
        const w: Record<string, number> = {};
        for (const t of TERRAINS) {
          const v = Math.max(0, weights[t][f] + (t === "forest" ? warp : t === "beach" ? -warp : 0));
          w[t] = v;
          if (v <= 0) continue;
          c[0] += FILL[t][0] * v;
          c[1] += FILL[t][1] * v;
          c[2] += FILL[t][2] * v;
          tot += v;
        }
        if (tot > 0) c = [c[0] / tot, c[1] / tot, c[2] / tot];
        else c = [...RGB.landBase];
        c = mix(c, RGB.landBase, 0.12);
        const wb = (w.beach ?? 0) / (tot || 1), wh = (w.hills ?? 0) / (tot || 1);

        // printed-ink unevenness
        const tone = (fbm(wx * 0.011, wy * 0.011, 3) - 0.5) * 14;
        c = [c[0] + tone, c[1] + tone, c[2] + tone * 0.8];

        // hillshade (light from the NW), from the smoothed gradient field
        const ge = sampleField(GX, wx, wy), gn = sampleField(GY, wx, wy);
        const shade = Math.tanh(-(ge + gn) * 55) * (8 + 16 * wh);
        c = [c[0] + shade, c[1] + shade, c[2] + shade * 0.95];

        // beach stipple: darker and lighter grains
        if (wb > 0.25) {
          const h = hashPx(x, y);
          if (h > 0.9) c = mix(c, contour, 0.35 * wb);
          else if (h < 0.05) c = mix(c, paper, 0.18 * wb);
        }

        // contours with an index contour every fifth line
        const e = E[q] / CONTOUR;
        const fr = Math.abs(e - Math.round(e));
        const grad = Math.hypot(E[xr] - E[q], E[yd] - E[q]) / CONTOUR + 1e-6;
        const dpx = fr / grad;
        const index = Math.round(e) % 5 === 0;
        const ca = (1 - smooth(0.2, index ? 1.15 : 0.75, dpx)) * (index ? 0.62 : 0.34) * smooth(0.54, 0.62, l) * (Math.round(e) > 0 ? 1 : 0);
        c = mix(c, contour, ca);

        // coast: an ink line
        const ink1 = 1 - smooth(0.25, 1.15 * Math.max(1, px), Math.abs(coast));
        c = mix(c, ink, ink1 * 0.85);
      }
      if (l < 0.52) {
        const ink1 = 1 - smooth(0.25, 1.15 * Math.max(1, px), Math.abs(coast));
        c = mix(c, ink, ink1 * 0.85);
      }

      // sector grid: hairlines, crosses at intersections
      const gx = x % sectorPx, gy = y % sectorPx;
      const dxg = Math.min(gx, sectorPx - gx), dyg = Math.min(gy, sectorPx - gy);
      const on = Math.min(dxg, dyg);
      let ga = (1 - smooth(0.15, 0.8, on)) * 0.1;
      const cross = 6 * px;
      if ((dxg < 0.8 && dyg < cross) || (dyg < 0.8 && dxg < cross)) ga = Math.max(ga, 0.38);
      c = mix(c, l < 0.52 ? line : paper, ga);

      // paper: fibres and soft blotches (print, not film grain)
      const fib = (hashPx(x * 3 + 1, y * 7 + 3) - 0.5) * 6;
      const blot = (fbm(wx * 0.004 + 9, wy * 0.004 + 2, 3) - 0.5) * 10;
      const o = q * 4;
      data[o] = Math.max(0, Math.min(255, c[0] + fib + blot));
      data[o + 1] = Math.max(0, Math.min(255, c[1] + fib + blot));
      data[o + 2] = Math.max(0, Math.min(255, c[2] + fib * 0.9 + blot * 0.8));
      data[o + 3] = 255;
    }
    if (y % 4 === 3) yield;
  }
  ctx.putImageData(img, 0, 0);

  const s = size / GAME.WORLD; // px per meter
  const R = rng(1997);
  drawPaths(ctx, s, px);
  drawVillages(ctx, s, px, R, weights);
  drawTrees(ctx, s, px, R, weights);
  const labels = drawSummits(ctx, s, px, E, size, withText);
  drawLandmarkSymbols(ctx, s, px);
  return { canvas, labels };
}

/** White where land, transparent at sea: masks zone fills to the island. */
export function bakeLandMask(size: number): AnyCanvas {
  const c = makeCanvas(size);
  const ctx = ctx2d(c);
  const img = ctx.createImageData(size, size);
  const land = landField();
  const m = GAME.WORLD / size;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = sampleField(land, (x + 0.5) * m, (y + 0.5) * m);
      const a = smooth(0.49, 0.55, l);
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(a * 255);
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ───────── vector details ─────────

function weightAt(w: Float32Array, x: number, y: number) {
  const i = Math.min(FIELD_RES - 1, Math.max(0, Math.floor((x / GAME.WORLD) * FIELD_RES)));
  const j = Math.min(FIELD_RES - 1, Math.max(0, Math.floor((y / GAME.WORLD) * FIELD_RES)));
  return w[j * FIELD_RES + i];
}

function drawTrees(ctx: CanvasRenderingContext2D, s: number, px: number, R: () => number, W: Record<string, Float32Array>) {
  // jittered-grid Poisson approximation, density follows the forest weight
  const step = 7.5; // meters
  const forest = mix(RGB.landForest, RGB.ink, 0.28);
  const shadow = rgba(RGB.ink, 0.38);
  const hi = rgba(RGB.paper, 0.1);
  for (let y = step / 2; y < GAME.WORLD; y += step)
    for (let x = step / 2; x < GAME.WORLD; x += step) {
      const tx = x + (R() - 0.5) * step * 0.9, ty = y + (R() - 0.5) * step * 0.9;
      const w = weightAt(W.forest, tx, ty);
      if (w < 0.35 || R() > w * 1.1 || !isWalkable(tx, ty)) continue;
      const r = (1.5 + R() * 1.3) * Math.max(0.8, px) * (0.75 + w * 0.3);
      const cx = tx * s, cy = ty * s;
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(cx + r * 0.45, cy + r * 0.45, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(forest, 1);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
}

function drawVillages(ctx: CanvasRenderingContext2D, s: number, px: number, R: () => number, W: Record<string, Float32Array>) {
  const centers: [number, number][] = [];
  for (let j = 0; j < GAME.GRID; j++)
    for (let i = 0; i < GAME.GRID; i++) {
      const x = (i + 0.5) * GAME.SECTOR, y = (j + 0.5) * GAME.SECTOR;
      if (weightAt(W.village, x, y) > 0.55 && isWalkable(x, y)) centers.push([x, y]);
    }
  const street = rgba(mix(RGB.landVillage, RGB.paper, 0.32), 0.9);
  for (const [cx, cy] of centers) {
    const ang = (R() - 0.5) * 0.7;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const toW = (u: number, v: number): [number, number] => [cx + u * ca - v * sa, cy + u * sa + v * ca];
    const streets: [number, number, number, number][] = [
      [-46, 0, 46, 0],
      [-10 + R() * 20, -40, -10 + R() * 20, 40],
      [26 + R() * 10, -28, 26 + R() * 10, 30],
      [-38 + R() * 8, -24, -38 + R() * 8, 26],
    ];
    ctx.lineCap = "round";
    ctx.strokeStyle = street;
    ctx.lineWidth = 2.6 * s;
    for (const [u0, v0, u1, v1] of streets) {
      const a = toW(u0, v0), b = toW(u1, v1);
      ctx.beginPath();
      ctx.moveTo(a[0] * s, a[1] * s);
      ctx.lineTo(b[0] * s, b[1] * s);
      ctx.stroke();
    }
    // buildings along the streets
    for (const [u0, v0, u1, v1] of streets) {
      const len = Math.hypot(u1 - u0, v1 - v0);
      const du = (u1 - u0) / len, dv = (v1 - v0) / len;
      for (let t = 4; t < len - 4; t += 6 + R() * 5) {
        for (const side of [-1, 1]) {
          if (R() < 0.25) continue;
          const bw = 4 + R() * 3.5, bd = 3.5 + R() * 3;
          const u = u0 + du * t + -dv * side * (2.6 + bd / 2), v = v0 + dv * t + du * side * (2.6 + bd / 2);
          const [wx, wy] = toW(u, v);
          if (!isWalkable(wx, wy) || weightAt(W.village, wx, wy) < 0.35) continue;
          ctx.save();
          ctx.translate(wx * s, wy * s);
          ctx.rotate(ang + Math.atan2(dv, du));
          ctx.fillStyle = rgba(RGB.landBuilding, 1);
          ctx.fillRect((-bw / 2) * s, (-bd / 2) * s, bw * s, bd * s);
          ctx.fillStyle = rgba(RGB.paper, 0.14);
          ctx.fillRect((-bw / 2) * s, (-bd / 2) * s, bw * s, Math.max(0.6, 0.7 * px));
          ctx.restore();
        }
      }
    }
  }
}

function drawPaths(ctx: CanvasRenderingContext2D, s: number, px: number) {
  const L = landmarks();
  const school = L[0];
  const targets = L.slice(1);
  ctx.save();
  ctx.setLineDash([3.2 * Math.max(1, px), 2.6 * Math.max(1, px)]);
  ctx.strokeStyle = rgba(RGB.ink, 0.5);
  ctx.lineWidth = Math.max(0.8, 0.9 * px);
  for (const t of targets) {
    // a gently bending footpath; midpoints pulled inland if they fall in the sea
    const pts: [number, number][] = [];
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      let x = school.x + (t.x - school.x) * u, y = school.y + (t.y - school.y) * u;
      const bend = Math.sin(u * Math.PI) * 26 * (t.x > school.x ? 1 : -1);
      x += -(t.y - school.y) / 1000 * bend * 10;
      y += (t.x - school.x) / 1000 * bend * 10;
      for (let k = 0; k < 10 && !isWalkable(x, y); k++) {
        x += (school.x - x) * 0.15;
        y += (school.y - y) * 0.15;
      }
      pts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * s, pts[0][1] * s);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0] * s, pts[i][1] * s, mx * s, my * s);
    }
    ctx.lineTo(pts[n][0] * s, pts[n][1] * s);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSummits(ctx: CanvasRenderingContext2D, s: number, px: number, E: Float32Array, size: number, withText: boolean): SummitLabel[] {
  // local maxima of elevation above a threshold, at least 140 m apart
  const step = Math.max(4, Math.round(size / 160));
  const found: [number, number, number][] = [];
  for (let y = step; y < size - step; y += step)
    for (let x = step; x < size - step; x += step) {
      const e = E[y * size + x];
      if (e < 0.5) continue;
      let top = true;
      for (let dy = -6; dy <= 6 && top; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          const yy = y + dy * step, xx = x + dx * step;
          if (yy < 0 || xx < 0 || yy >= size || xx >= size) continue;
          if (E[yy * size + xx] > e) {
            top = false;
            break;
          }
        }
      if (top && !found.some(([fx, fy]) => Math.hypot(fx - x, fy - y) < 140 * s)) found.push([x, y, e]);
    }
  ctx.fillStyle = rgba(RGB.landContour, 0.95);
  for (const [x, y] of found) {
    const r = 3 * Math.max(1, px);
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r * 0.8);
    ctx.lineTo(x - r, y + r * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  const labels = found.map(([x, y, e]) => ({ x, y, e }));
  if (withText) drawSummitLabels(ctx, labels, size);
  return labels;
}

/** Summit heights next to their triangles (needs the page font, so it runs on the page). */
export function drawSummitLabels(ctx: CanvasRenderingContext2D, labels: SummitLabel[], size: number) {
  const px = size / 1000;
  ctx.fillStyle = rgba(RGB.landContour, 0.95);
  ctx.font = `${Math.max(9, Math.round(9 * px))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const { x, y, e } of labels) {
    const r = 3 * Math.max(1, px);
    ctx.fillText(String(Math.round(80 + e * 260)), x + r + 2 * px, y);
  }
}

function drawLandmarkSymbols(ctx: CanvasRenderingContext2D, s: number, px: number) {
  const u = Math.max(1, px);
  const inkS = rgba(RGB.ink, 0.95);
  const paperS = rgba(RGB.paper, 0.9);
  ctx.lineWidth = 1.2 * u;
  for (const l of landmarks()) {
    const x = l.x * s, y = l.y * s;
    ctx.strokeStyle = inkS;
    ctx.fillStyle = inkS;
    switch (l.kind) {
      case "school": {
        // the school block: a dark building with a courtyard and a flag
        const w = 16 * u, h = 11 * u;
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.fillStyle = paperS;
        ctx.fillRect(x - w / 2 + 3 * u, y - h / 2 + 3 * u, w - 6 * u, 2 * u);
        ctx.fillStyle = inkS;
        ctx.fillRect(x + w / 2 - 1 * u, y - h / 2 - 8 * u, 1 * u, 8 * u);
        ctx.fillRect(x + w / 2, y - h / 2 - 8 * u, 4 * u, 2.6 * u);
        break;
      }
      case "lighthouse": {
        ctx.beginPath();
        ctx.arc(x, y, 3.2 * u, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * 5 * u, y + Math.sin(a) * 5 * u);
          ctx.lineTo(x + Math.cos(a) * 8 * u, y + Math.sin(a) * 8 * u);
          ctx.stroke();
        }
        break;
      }
      case "clinic": {
        // a plain plus in a circle (deliberately not the Red Cross emblem)
        ctx.fillStyle = paperS;
        ctx.beginPath();
        ctx.arc(x, y, 6 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 3.4 * u, y);
        ctx.lineTo(x + 3.4 * u, y);
        ctx.moveTo(x, y - 3.4 * u);
        ctx.lineTo(x, y + 3.4 * u);
        ctx.lineWidth = 1.6 * u;
        ctx.stroke();
        ctx.lineWidth = 1.2 * u;
        break;
      }
      case "harbor": {
        // a pier into the bay and two mooring posts
        ctx.lineWidth = 2.4 * u;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 16 * u);
        ctx.moveTo(x - 6 * u, y + 16 * u);
        ctx.lineTo(x + 6 * u, y + 16 * u);
        ctx.stroke();
        ctx.lineWidth = 1.2 * u;
        for (const dx of [-4, 4]) {
          ctx.beginPath();
          ctx.arc(x + dx * u, y + 8 * u, 1.2 * u, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "summit":
        break; // drawn with the spot heights
    }
  }
}
