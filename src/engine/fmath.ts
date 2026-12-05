// Cross-runtime exact transcendental functions (BRLAB-13).
//
// `Math.sin`, `Math.cos`, `Math.atan2` and `Math.exp` are implementation-defined:
// Node 24 (V8 13.6) and Chromium 159 return different last bits for the same
// input, so the same seed played out differently in Node (determinism harness,
// prerender) and in the browser. These are straight ports of fdlibm 5.3
// (netlib.org/fdlibm: k_sin.c, k_cos.c, e_rem_pio2.c, s_sin.c, s_cos.c,
// s_atan.c, e_atan2.c, e_exp.c), the library V8's own `base/ieee754` was adapted
// from. JS arithmetic is IEEE double with no fused operations, so these return
// the same bits in every engine. `Math.hypot` and `Math.sqrt` are not needed
// here: sqrt is correctly rounded by the spec, and hypot is checked equal by
// scripts/runtime-diff.ts.
//
// Engine code must use these instead of the Math functions of the same name.

const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
// Index of the high word (little-endian on every platform we run on; checked once).
const HI = (() => {
  F64[0] = 1;
  return U32[1] === 0x3ff00000 ? 1 : 0;
})();
const LO = 1 - HI;

function hiWord(x: number): number {
  F64[0] = x;
  return U32[HI] | 0;
}
function loWord(x: number): number {
  F64[0] = x;
  return U32[LO] >>> 0;
}
function words(hi: number, lo: number): number {
  U32[HI] = hi >>> 0;
  U32[LO] = lo >>> 0;
  return F64[0];
}
function withHi(x: number, hi: number): number {
  F64[0] = x;
  U32[HI] = hi >>> 0;
  return F64[0];
}

// ───────── sin / cos kernels (k_sin.c, k_cos.c) ─────────

const S1 = words(0xbfc55555, 0x55555549);
const S2 = words(0x3f811111, 0x1110f8a6);
const S3 = words(0xbf2a01a0, 0x19c161d5);
const S4 = words(0x3ec71de3, 0x57b1fe7d);
const S5 = words(0xbe5ae5e6, 0x8a2b9ceb);
const S6 = words(0x3de5d93a, 0x5acfd57c);

function kernelSin(x: number, y: number, iy: number): number {
  const ix = hiWord(x) & 0x7fffffff;
  if (ix < 0x3e400000 && (x | 0) === 0) return x; // |x| < 2**-27
  const z = x * x;
  const v = z * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  if (iy === 0) return x + v * (S1 + z * r);
  return x - ((z * (0.5 * y - v * r) - y) - v * S1);
}

const C1 = words(0x3fa55555, 0x5555554c);
const C2 = words(0xbf56c16c, 0x16c15177);
const C3 = words(0x3efa01a0, 0x19cb1590);
const C4 = words(0xbe927e4f, 0x809c52ad);
const C5 = words(0x3e21ee9e, 0xbdb4b1c4);
const C6 = words(0xbda8fae9, 0xbe8838d4);

function kernelCos(x: number, y: number): number {
  const ix = hiWord(x) & 0x7fffffff;
  if (ix < 0x3e400000 && (x | 0) === 0) return 1; // |x| < 2**-27
  const z = x * x;
  const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  if (ix < 0x3fd33333) return 1 - (0.5 * z - (z * r - x * y)); // |x| < 0.3
  const qx = ix > 0x3fe90000 ? 0.28125 : words(ix - 0x00200000, 0); // x/4
  const hz = 0.5 * z - qx;
  const a = 1 - qx;
  return a - (hz - (z * r - x * y));
}

// ───────── argument reduction (e_rem_pio2.c, medium arguments) ─────────

const INVPIO2 = words(0x3fe45f30, 0x6dc9c883);
const PIO2_1 = words(0x3ff921fb, 0x54400000);
const PIO2_1T = words(0x3dd0b461, 0x1a626331);
const PIO2_2 = words(0x3dd0b461, 0x1a600000);
const PIO2_2T = words(0x3ba3198a, 0x2e037073);
const PIO2_3 = words(0x3ba3198a, 0x2e000000);
const PIO2_3T = words(0x397b839a, 0x252049c1);
const NPIO2_HW = [
  0x3ff921fb, 0x400921fb, 0x4012d97c, 0x401921fb, 0x401f6a7a, 0x4022d97c, 0x4025fdbb, 0x402921fb, 0x402c463a, 0x402f6a7a, 0x4031475c, 0x4032d97c, 0x40346b9c, 0x4035fdbb, 0x40378fdb, 0x403921fb,
  0x403ab41b, 0x403c463a, 0x403dd85a, 0x403f6a7a, 0x40407e4c, 0x4041475c, 0x4042106c, 0x4042d97c, 0x4043a28c, 0x40446b9c, 0x404534ac, 0x4045fdbb, 0x4046c6cb, 0x40478fdb, 0x404858eb, 0x404921fb,
];

/** x = n·π/2 + (y0 + y1); returns n, with y0, y1 in REM. Only |x| ≤ 2^19·π/2 (larger: null). */
const REM = [0, 0];
function remPio2(x: number): number | null {
  const hx = hiWord(x);
  const ix = hx & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    REM[0] = x;
    REM[1] = 0;
    return 0;
  }
  if (ix < 0x4002d97c) {
    // |x| < 3π/4: n = ±1
    if (hx > 0) {
      let z = x - PIO2_1;
      if (ix !== 0x3ff921fb) {
        REM[0] = z - PIO2_1T;
        REM[1] = z - REM[0] - PIO2_1T;
      } else {
        z -= PIO2_2;
        REM[0] = z - PIO2_2T;
        REM[1] = z - REM[0] - PIO2_2T;
      }
      return 1;
    }
    let z = x + PIO2_1;
    if (ix !== 0x3ff921fb) {
      REM[0] = z + PIO2_1T;
      REM[1] = z - REM[0] + PIO2_1T;
    } else {
      z += PIO2_2;
      REM[0] = z + PIO2_2T;
      REM[1] = z - REM[0] + PIO2_2T;
    }
    return -1;
  }
  if (ix > 0x413921fb) return null; // never in the game (angles stay within a few π)
  let t = Math.abs(x);
  const n = (t * INVPIO2 + 0.5) | 0;
  const fn = n;
  let r = t - fn * PIO2_1;
  let w = fn * PIO2_1T;
  if (n < 32 && ix !== NPIO2_HW[n - 1]) {
    REM[0] = r - w;
  } else {
    const j = ix >> 20;
    REM[0] = r - w;
    let i = j - ((hiWord(REM[0]) >> 20) & 0x7ff);
    if (i > 16) {
      // 2nd iteration, good to 118 bits
      t = r;
      w = fn * PIO2_2;
      r = t - w;
      w = fn * PIO2_2T - (t - r - w);
      REM[0] = r - w;
      i = j - ((hiWord(REM[0]) >> 20) & 0x7ff);
      if (i > 49) {
        // 3rd iteration, 151 bits
        t = r;
        w = fn * PIO2_3;
        r = t - w;
        w = fn * PIO2_3T - (t - r - w);
        REM[0] = r - w;
      }
    }
  }
  REM[1] = r - REM[0] - w;
  if (hx < 0) {
    REM[0] = -REM[0];
    REM[1] = -REM[1];
    return -n;
  }
  return n;
}

export function sin(x: number): number {
  const ix = hiWord(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) return kernelSin(x, 0, 0);
  if (ix >= 0x7ff00000) return NaN;
  const n = remPio2(x);
  if (n === null) return Math.sin(x);
  switch (n & 3) {
    case 0:
      return kernelSin(REM[0], REM[1], 1);
    case 1:
      return kernelCos(REM[0], REM[1]);
    case 2:
      return -kernelSin(REM[0], REM[1], 1);
    default:
      return -kernelCos(REM[0], REM[1]);
  }
}

export function cos(x: number): number {
  const ix = hiWord(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) return kernelCos(x, 0);
  if (ix >= 0x7ff00000) return NaN;
  const n = remPio2(x);
  if (n === null) return Math.cos(x);
  switch (n & 3) {
    case 0:
      return kernelCos(REM[0], REM[1]);
    case 1:
      return -kernelSin(REM[0], REM[1], 1);
    case 2:
      return -kernelCos(REM[0], REM[1]);
    default:
      return kernelSin(REM[0], REM[1], 1);
  }
}

// ───────── atan / atan2 (s_atan.c, e_atan2.c) ─────────

const ATANHI = [words(0x3fddac67, 0x0561bb4f), words(0x3fe921fb, 0x54442d18), words(0x3fef730b, 0xd281f69b), words(0x3ff921fb, 0x54442d18)];
const ATANLO = [words(0x3c7a2b7f, 0x222f65e2), words(0x3c81a626, 0x33145c07), words(0x3c700788, 0x7af0cbbd), words(0x3c91a626, 0x33145c07)];
const AT = [
  words(0x3fd55555, 0x5555550d),
  words(0xbfc99999, 0x9998ebc4),
  words(0x3fc24924, 0x920083ff),
  words(0xbfbc71c6, 0xfe231671),
  words(0x3fb745cd, 0xc54c206e),
  words(0xbfb3b0f2, 0xaf749a6d),
  words(0x3fb10d66, 0xa0d03d51),
  words(0xbfadde2d, 0x52defd9a),
  words(0x3fa97b4b, 0x24760deb),
  words(0xbfa2b444, 0x2c6a6c2f),
  words(0x3f90ad3a, 0xe322da11),
];

export function atan(x: number): number {
  const hx = hiWord(x);
  const ix = hx & 0x7fffffff;
  let id: number;
  if (ix >= 0x44100000) {
    // |x| ≥ 2^66
    if (ix > 0x7ff00000 || (ix === 0x7ff00000 && loWord(x) !== 0)) return NaN;
    return hx > 0 ? ATANHI[3] + ATANLO[3] : -ATANHI[3] - ATANLO[3];
  }
  if (ix < 0x3fdc0000) {
    // |x| < 0.4375
    if (ix < 0x3e200000) return x; // |x| < 2^-29
    id = -1;
  } else {
    x = Math.abs(x);
    if (ix < 0x3ff30000) {
      if (ix < 0x3fe60000) {
        id = 0;
        x = (2 * x - 1) / (2 + x);
      } else {
        id = 1;
        x = (x - 1) / (x + 1);
      }
    } else if (ix < 0x40038000) {
      id = 2;
      x = (x - 1.5) / (1 + 1.5 * x);
    } else {
      id = 3;
      x = -1 / x;
    }
  }
  const z = x * x;
  const w = z * z;
  const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
  const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) return x - x * (s1 + s2);
  const r = ATANHI[id] - (x * (s1 + s2) - ATANLO[id] - x);
  return hx < 0 ? -r : r;
}

const TINY = 1.0e-300;
const PI_O_4 = words(0x3fe921fb, 0x54442d18);
const PI_O_2 = words(0x3ff921fb, 0x54442d18);
const PI = words(0x400921fb, 0x54442d18);
const PI_LO = words(0x3ca1a626, 0x33145c07);

export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  const hx = hiWord(x);
  const ix = hx & 0x7fffffff;
  const lx = loWord(x);
  const hy = hiWord(y);
  const iy = hy & 0x7fffffff;
  const ly = loWord(y);
  if (((hx - 0x3ff00000) | lx) === 0) return atan(y); // x = 1.0
  let m = ((hy >> 31) & 1) | ((hx >> 30) & 2); // 2·sign(x) + sign(y)
  if ((iy | ly) === 0) {
    // y = 0
    if (m <= 1) return y;
    return m === 2 ? PI + TINY : -PI - TINY;
  }
  if ((ix | lx) === 0) return hy < 0 ? -PI_O_2 - TINY : PI_O_2 + TINY; // x = 0
  if (ix === 0x7ff00000) {
    // x = ±Infinity
    if (iy === 0x7ff00000) return [PI_O_4 + TINY, -PI_O_4 - TINY, 3 * PI_O_4 + TINY, -3 * PI_O_4 - TINY][m];
    return [0, -0, PI + TINY, -PI - TINY][m];
  }
  if (iy === 0x7ff00000) return hy < 0 ? -PI_O_2 - TINY : PI_O_2 + TINY; // y = ±Infinity
  const k = (iy - ix) >> 20;
  let z: number;
  if (k > 60) {
    // |y/x| > 2^60
    z = PI_O_2 + 0.5 * PI_LO;
    m &= 1;
  } else if (hx < 0 && k < -60) z = 0; // |y|/x < -2^60
  else z = atan(Math.abs(y / x));
  switch (m) {
    case 0:
      return z;
    case 1:
      return -z;
    case 2:
      return PI - (z - PI_LO);
    default:
      return z - PI_LO - PI;
  }
}

// ───────── hypot (V8's algorithm, src/builtins/math.tq) ─────────

/**
 * √(a² + b²) the way V8 computes `Math.hypot(a, b)`: scale by the larger
 * magnitude, Kahan-sum the squares, then sqrt (correctly rounded everywhere).
 * Other engines use other algorithms, so the engine calls this instead.
 */
export function hypot(a: number, b: number): number {
  const x = Math.abs(a);
  const y = Math.abs(b);
  if (x === Infinity || y === Infinity) return Infinity;
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  const max = x > y ? x : y;
  if (max === 0) return 0;
  let sum = 0;
  let compensation = 0;
  for (const v of [x, y]) {
    const n = v / max;
    const summand = n * n - compensation;
    const preliminary = sum + summand;
    compensation = preliminary - sum - summand;
    sum = preliminary;
  }
  return Math.sqrt(sum) * max;
}

// ───────── exp (e_exp.c) ─────────

const O_THRESHOLD = words(0x40862e42, 0xfefa39ef);
const U_THRESHOLD = words(0xc0874910, 0xd52d3051);
const LN2HI = [words(0x3fe62e42, 0xfee00000), words(0xbfe62e42, 0xfee00000)];
const LN2LO = [words(0x3dea39ef, 0x35793c76), words(0xbdea39ef, 0x35793c76)];
const INVLN2 = words(0x3ff71547, 0x652b82fe);
const P1 = words(0x3fc55555, 0x5555553e);
const P2 = words(0xbf66c16c, 0x16bebd93);
const P3 = words(0x3f11566a, 0xaf25de2c);
const P4 = words(0xbebbbd41, 0xc5d26bf1);
const P5 = words(0x3e663769, 0x72bea4d0);
const TWOM1000 = words(0x01700000, 0);

export function exp(x: number): number {
  let hx = hiWord(x);
  const xsb = (hx >> 31) & 1;
  hx &= 0x7fffffff;
  if (hx >= 0x40862e42) {
    // |x| ≥ 709.78…
    if (hx >= 0x7ff00000) {
      if (((hx & 0xfffff) | loWord(x)) !== 0) return NaN;
      return xsb === 0 ? x : 0;
    }
    if (x > O_THRESHOLD) return Infinity;
    if (x < U_THRESHOLD) return 0;
  }
  let hi = 0;
  let lo = 0;
  let k = 0;
  if (hx > 0x3fd62e42) {
    // |x| > 0.5·ln2
    if (hx < 0x3ff0a2b2) {
      // and |x| < 1.5·ln2. V8 returns E exactly for exp(1) (fdlibm is one ulp off there); so do we.
      if (x === 1) return Math.E;
      hi = x - LN2HI[xsb];
      lo = LN2LO[xsb];
      k = 1 - xsb - xsb;
    } else {
      k = (INVLN2 * x + (xsb ? -0.5 : 0.5)) | 0;
      const t = k;
      hi = x - t * LN2HI[0]; // exact
      lo = t * LN2LO[0];
    }
    x = hi - lo;
  } else if (hx < 0x3e300000) {
    return 1 + x; // |x| < 2^-28
  }
  const t = x * x;
  const c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - (lo - (x * c) / (2 - c) - hi);
  if (k >= -1021) return withHi(y, hiWord(y) + (k << 20));
  return withHi(y, hiWord(y) + ((k + 1000) << 20)) * TWOM1000;
}
