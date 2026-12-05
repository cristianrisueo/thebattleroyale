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
  /** Means only: standard error and degrees of freedom, to widen the range for multiple comparisons. */
  se?: number;
  df?: number;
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
  const se = sd / Math.sqrt(n);
  const half = tQuantile(n - 1) * se;
  return { value: round(m), n, range: [round(clamp(m - half, lo, hi)), round(clamp(m + half, lo, hi))], se, df: n - 1 };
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

/** Standard normal quantile (Acklam's rational approximation, |error| < 1.2e-9). */
export function normInv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Two-sided Student t quantile at level alpha (Cornish–Fisher expansion of the normal one; fine for df ≥ 5). */
export function tInv(df: number, alpha: number): number {
  const z = normInv(1 - alpha / 2);
  if (!Number.isFinite(df) || df > 1e6) return z;
  const z3 = z ** 3, z5 = z ** 5, z7 = z ** 7;
  return z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3);
}

/**
 * A mean's range at level alpha instead of 0.05 (wider for a smaller alpha), unclamped.
 * Used only for the overlap test of findings, never displayed. Null for stats without a standard error.
 */
export function rangeAt(s: Stat, alpha: number): [number, number] | null {
  if (s.value === null || s.se === undefined || s.df === undefined) return null;
  const half = tInv(s.df, alpha) * s.se;
  return [s.value - half, s.value + half];
}

/** A Wilson range for k / n at level alpha. */
export function wilsonAt(k: number, n: number, alpha: number): [number, number] | null {
  if (n <= 0) return null;
  const z = normInv(1 - alpha / 2), p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [clamp(mid - half, 0, 1), clamp(mid + half, 0, 1)];
}

/** Whether two stats are clearly different: both have data and ranges, and the ranges do not overlap. */
export function clearlyDifferent(a: Stat, b: Stat): boolean {
  if (a.value === null || b.value === null || !a.range || !b.range) return false;
  return a.range[1] < b.range[0] || b.range[1] < a.range[0];
}
