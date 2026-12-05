// Small statistics for the lab: every value carries its sample size and a
// simple range (LAB-SPEC, Reading the data responsibly). Ranges are ~95%:
// Wilson for shares, Student t for means over students and Poisson for rates.
// "No clear difference" when two ranges overlap.

/** A measured value with its sample size and range. `value` is null when n is 0. */
export interface Stat {
  value: number | null;
  /** Sample size: decisions, messages, alliances, students… (see each metric's definition). */
  n: number;
  /** Simple ~95% range [low, high], or null without data. */
  range: [number, number] | null;
}

export const EMPTY: Stat = { value: null, n: 0, range: null };

const Z = 1.96;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;

/** Share k / n with a Wilson range (0–1). */
export function share(k: number, n: number): Stat {
  if (n <= 0) return EMPTY;
  const p = k / n;
  const den = 1 + (Z * Z) / n;
  const mid = (p + (Z * Z) / (2 * n)) / den;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / den;
  return { value: round(p), n, range: [round(clamp(mid - half, 0, 1)), round(clamp(mid + half, 0, 1))] };
}

/** Events per minute: k events over `minutes`, Poisson range. n is the event count. */
export function rate(k: number, minutes: number): Stat {
  if (minutes <= 0) return EMPTY;
  const lo = k === 0 ? 0 : Math.max(0, k - Z * Math.sqrt(k));
  const hi = k + Z * Math.sqrt(Math.max(k, 1));
  return { value: round(k / minutes), n: k, range: [round(lo / minutes), round(hi / minutes)] };
}

/** Two-sided 95% Student t quantile for df degrees of freedom (small samples get wider ranges). */
export function tQuantile(df: number): number {
  const T = [12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.1, 2.09, 2.09, 2.08, 2.07, 2.07, 2.06, 2.06, 2.06, 2.05, 2.05, 2.05, 2.04];
  return df < 1 ? Infinity : df <= T.length ? T[df - 1] : df <= 60 ? 2.0 : Z;
}

/** Mean of per-unit values (students, alliances) with a t range; `lo`/`hi` clamp it to the scale. */
export function mean(values: number[], lo = -Infinity, hi = Infinity): Stat {
  const xs = values.filter((x) => Number.isFinite(x));
  const n = xs.length;
  if (!n) return EMPTY;
  const m = xs.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { value: round(m), n, range: null };
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
  const half = (tQuantile(n - 1) * sd) / Math.sqrt(n);
  return { value: round(m), n, range: [round(clamp(m - half, lo, hi)), round(clamp(m + half, lo, hi))] };
}

/** Median of values with n; range is the interquartile span (a simple spread, for durations). */
export function median(values: number[]): Stat {
  const xs = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = xs.length;
  if (!n) return EMPTY;
  const q = (f: number) => {
    const i = (n - 1) * f;
    const a = Math.floor(i), b = Math.ceil(i);
    return xs[a] + (xs[b] - xs[a]) * (i - a);
  };
  return { value: round(q(0.5)), n, range: n > 1 ? [round(q(0.25)), round(q(0.75))] : null };
}

/** Whether two stats are clearly different: both have data and ranges, and the ranges do not overlap. */
export function clearlyDifferent(a: Stat, b: Stat): boolean {
  if (a.value === null || b.value === null || !a.range || !b.range) return false;
  return a.range[1] < b.range[0] || b.range[1] < a.range[0];
}
