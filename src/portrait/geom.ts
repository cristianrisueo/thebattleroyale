// Geometry for the ink portraits: smooth curves and tapered brush strokes.
// A brush stroke is a filled outline whose width swells and tapers along a
// centerline, which is what makes the lines read as inked rather than drawn
// with a uniform pen.

export type P = [number, number];

const f = (n: number) => (Math.round(n * 10) / 10).toString();
export const pt = (p: P) => `${f(p[0])} ${f(p[1])}`;

/** Deterministic PRNG (mulberry32) from a string. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpP = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
export const mirror = (p: P, cx: number): P => [2 * cx - p[0], p[1]];

/** Catmull-Rom sampling through the points. A negative perSeg means "one
 *  sample per |perSeg| px of chord", clamped to 2–12 per segment. */
export function sample(pts: P[], perSeg = 10, closed = false): P[] {
  if (pts.length < 2) return pts.slice();
  const out: P[] = [];
  const n = pts.length;
  const get = (i: number): P => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const k = perSeg > 0 ? perSeg : Math.max(2, Math.min(12, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / -perSeg)));
    for (let s = 0; s < k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/** Smooth path through points (Catmull-Rom converted to cubic Béziers). */
export function smooth(pts: P[], closed = false): string {
  const n = pts.length;
  if (n < 2) return "";
  const get = (i: number): P => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${pt(pts[0])}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return closed ? d + "Z" : d;
}

export function poly(pts: P[], closed = true): string {
  // implicit lineto after the first point
  return `M${pts.map(pt).join(" ")}${closed ? "Z" : ""}`;
}

export interface BrushOpts {
  /** Fraction of the length over which the stroke swells in (0 = blunt start). */
  start?: number;
  /** Fraction of the length over which it tapers out (0 = blunt end). */
  end?: number;
  /** Minimum width as a fraction of the full width. */
  min?: number;
  /** Optional per-t width multiplier. */
  shape?: (t: number) => number;
}

/** A filled, tapered ink stroke along a smooth centerline. */
export function brush(pts: P[], width: number, o: BrushOpts = {}): string {
  const s = sample(pts, -4);
  const start = o.start ?? 0.25;
  const end = o.end ?? 0.35;
  const min = o.min ?? 0.06;
  const L: number[] = [0];
  for (let i = 1; i < s.length; i++) L.push(L[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
  const total = L[L.length - 1] || 1;
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i < s.length; i++) {
    const t = L[i] / total;
    let k = 1;
    if (start > 0 && t < start) k = Math.sin(((t / start) * Math.PI) / 2);
    if (end > 0 && t > 1 - end) k = Math.min(k, Math.sin((((1 - t) / end) * Math.PI) / 2));
    k = Math.max(min, k) * (o.shape ? o.shape(t) : 1);
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const w = (width * k) / 2;
    left.push([s[i][0] + nx * w, s[i][1] + ny * w]);
    right.push([s[i][0] - nx * w, s[i][1] - ny * w]);
  }
  return `M${left.map(pt).join(" ")} ${right.reverse().map(pt).join(" ")}Z`;
}

/** Point on a quadratic Bézier. */
export function quad(a: P, c: P, b: P, t: number): P {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}
