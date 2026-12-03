// Procedural manga-ink ID portraits. Black ink and paper only: shading is
// screentone (dot patterns) and hatching, lines are tapered brush strokes.
// Layer order: backdrop → back hair → neck → outfit → ears → face → face
// tone (cheek shade, hair cast shadow) → brows, eyes, nose, mouth → contour →
// glasses → front hair → extras on top.
//
// Coordinates: a 400×500 frame (4:5, the dossier photo ratio), head centred,
// eye line at y≈228, chin at y≈336, shoulders leaving the frame at the bottom.

import type { Extra, PortraitSpec } from "@/config/portrait";
import { add, brush, lerp, lerpP, poly, rng, sample, smooth, type P } from "./geom";

export const INK = "#14120e";
export const PAPER = "#f3efe4";
const W = 400;
const H = 500;

interface Geo {
  cx: number;
  fw: number; // half face width at the cheekbones
  jw: number; // half width at the jaw corner
  cw: number; // half width of the chin
  chinY: number;
  cheekY: number;
  jawY: number;
  eyeY: number;
  eyeGap: number;
  browY: number;
  noseY: number;
  mouthY: number;
  nw: number; // half neck width
  girl: boolean;
  adult: boolean;
}

const FACES: Record<PortraitSpec["face"], { fw: number; jw: number; cw: number; chin: number; jawY: number }> = {
  oval: { fw: 73, jw: 56, cw: 19, chin: 332, jawY: 302 },
  long: { fw: 70, jw: 53, cw: 18, chin: 340, jawY: 306 },
  square: { fw: 76, jw: 64, cw: 27, chin: 332, jawY: 304 },
  round: { fw: 78, jw: 62, cw: 30, chin: 328, jawY: 298 },
  sharp: { fw: 72, jw: 50, cw: 13, chin: 336, jawY: 302 },
  heart: { fw: 75, jw: 49, cw: 14, chin: 330, jawY: 300 },
  big: { fw: 85, jw: 72, cw: 36, chin: 344, jawY: 306 },
  adult: { fw: 79, jw: 66, cw: 27, chin: 350, jawY: 312 },
};

function geometry(s: PortraitSpec, girl: boolean): Geo {
  const f = FACES[s.face];
  const k = (s.width ?? 1) * (girl ? 0.955 : 1);
  const adult = s.face === "adult";
  return {
    cx: 200,
    fw: f.fw * k,
    jw: f.jw * k * (girl ? 0.95 : 1),
    cw: f.cw * k,
    chinY: f.chin - (girl ? 5 : 0),
    cheekY: 262,
    jawY: f.jawY - (girl ? 4 : 0),
    eyeY: adult ? 230 : 228,
    eyeGap: (girl ? 37 : 38) * (s.width ?? 1),
    browY: (adult ? 200 : 202) + (s.browY ?? 0),
    noseY: adult ? 277 : girl ? 270 : 272,
    mouthY: adult ? 308 : girl ? 297 : 300,
    nw: adult ? 38 : s.face === "big" ? 40 : girl ? 26 : 31,
    girl,
    adult,
  };
}

// ───────── Fills and defs ─────────

const T = (n: 10 | 20 | 30 | 45 | 60 | 75) => `url(#t${n})`;

function defs(): string {
  const dot = (id: string, cell: number, r: number) =>
    `<pattern id="${id}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="${cell / 2}" cy="${cell / 2}" r="${r}" fill="${INK}"/></pattern>`;
  return `<defs>
${dot("t75", 2.9, 1.18)}${dot("t10", 4.2, 0.62)}${dot("t20", 4.2, 0.92)}${dot("t30", 4.2, 1.18)}${dot("t45", 4.2, 1.5)}${dot("t60", 4.2, 1.8)}
<pattern id="hatch" width="4.4" height="4.4" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><line x1="0" y1="0" x2="0" y2="4.4" stroke="${INK}" stroke-width="0.9"/></pattern>
<pattern id="hatch2" width="4.4" height="4.4" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><line x1="0" y1="0" x2="0" y2="4.4" stroke="${INK}" stroke-width="0.8"/></pattern>
<linearGradient id="bgfade" x1="1" y1="0" x2="0.2" y2="0.85"><stop offset="0" stop-color="#fff"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="bgmask"><rect width="${W}" height="${H}" fill="url(#bgfade)"/></mask>
</defs>`;
}

const fill = (d: string, f: string, extra = "") => `<path d="${d}" fill="${f}"${extra}/>`;
const ink = (d: string, extra = "") => fill(d, INK, extra);
const paper = (d: string, extra = "") => fill(d, PAPER, extra);
const stroke = (d: string, w: number, color = INK, extra = "") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

/** Slice of a sampled curve between fractions t0..t1 (for partial strokes). */
function part(pts: P[], t0: number, t1: number): P[] {
  const s = sample(pts, 8);
  const a = Math.floor(t0 * (s.length - 1));
  const b = Math.ceil(t1 * (s.length - 1));
  const out = s.slice(a, b + 1);
  // thin it out so brush() re-smooths cleanly
  return out.filter((_, i) => i % 3 === 0 || i === out.length - 1);
}

const offset = (pts: P[], d: P): P[] => pts.map((p) => add(p, d));

// ───────── Face ─────────

function faceOutline(g: Geo): P[] {
  const { cx, fw, jw, cw, chinY, cheekY, jawY } = g;
  const L: P[] = [
    [cx - fw, 168],
    [cx - fw - 1, 222],
    [cx - fw * 0.965, cheekY],
    [cx - jw, jawY],
    [cx - cw - 4, chinY - 7],
    [cx, chinY],
  ];
  const R = L.slice(0, -1).reverse().map((p) => [2 * cx - p[0], p[1]] as P);
  return [...L, ...R, [cx + fw * 0.72, 118], [cx, 104], [cx - fw * 0.72, 118]];
}

function ears(g: Geo): string {
  let out = "";
  for (const side of [-1, 1]) {
    const x = g.cx + side * (g.fw - 1);
    const pts: P[] = [
      [x, 210],
      [x + side * 9, 204],
      [x + side * 14, 222],
      [x + side * 11, 246],
      [x + side * 2, 262],
    ];
    out += paper(smooth([...pts, [x - side * 4, 236]], true));
    out += ink(brush(pts, side > 0 ? 3 : 2.4, { start: 0.15, end: 0.3 }));
    out += ink(brush([[x + side * 6, 216], [x + side * 9, 228], [x + side * 5, 242]], 1.6, { start: 0.3, end: 0.4 }));
  }
  return out;
}

function neck(g: Geo): string {
  const { cx, nw, chinY } = g;
  const L: P[] = [[cx - nw, 300], [cx - nw - 1, 340], [cx - nw - 4, 392]];
  const R: P[] = L.map(([x, y]) => [2 * cx - x, y]);
  let out = paper(poly([...L, [cx - nw - 4, 410], [cx + nw + 4, 410], ...R.slice().reverse()]));
  // shadow under the jaw, hard-edged like a cel
  out += fill(
    poly([[cx - nw - 1, chinY - 34], [cx + nw + 2, chinY - 34], [cx + nw + 2, chinY + 36], ...sample([[cx + nw + 2, chinY + 34], [cx + 8, chinY + 20], [cx - 12, chinY + 10], [cx - nw - 1, chinY + 1]], 6)]),
    INK,
  );
  const nid = `nk${++clipSeq}`;
  out += `<clipPath id="${nid}"><path d="${poly([[cx - nw - 1, chinY + 4], [cx - 12, chinY + 12], [cx + 8, chinY + 22], [cx + nw + 2, chinY + 36], [cx + nw + 2, chinY + 48], [cx - nw - 1, chinY + 18]])}"/></clipPath><rect clip-path="url(#${nid})" x="${cx - nw - 4}" y="${chinY}" width="${nw * 2 + 8}" height="50" fill="url(#hatch)"/>`;
  out += fill(poly([[cx + nw - 7, chinY + 12], [cx + nw + 2, chinY + 10], [cx + nw + 4, 392], [cx + nw - 4, 392]]), T(30));
  out += ink(brush(L, 2.2, { start: 0.2, end: 0.1 }));
  out += ink(brush(R, 3, { start: 0.2, end: 0.1 }));
  return out;
}

// ───────── Features ─────────

interface EyeConf { w: number; h: number; peak: number; tilt: number; lower: number; iris: number; crease: boolean }
const EYES: Record<PortraitSpec["eyes"], EyeConf> = {
  almond: { w: 40, h: 16, peak: 0.45, tilt: 1, lower: 0.35, iris: 0.8, crease: true },
  narrow: { w: 41, h: 10.5, peak: 0.55, tilt: 2.5, lower: 0.28, iris: 1.1, crease: false },
  round: { w: 38, h: 19, peak: 0.5, tilt: 0, lower: 0.55, iris: 0.7, crease: true },
  droopy: { w: 40, h: 16, peak: 0.38, tilt: -3.5, lower: 0.4, iris: 0.8, crease: true },
  sharp: { w: 42, h: 13.5, peak: 0.62, tilt: 5, lower: 0.3, iris: 0.92, crease: false },
  heavy: { w: 40, h: 13, peak: 0.5, tilt: 0.5, lower: 0.36, iris: 1.0, crease: true },
  wide: { w: 39, h: 20, peak: 0.5, tilt: 1, lower: 0.62, iris: 0.5, crease: true },
  crescent: { w: 34, h: 9, peak: 0.5, tilt: 0, lower: 0, iris: 0, crease: false },
};

let clipSeq = 0;

function eye(side: -1 | 1, g: Geo, s: PortraitSpec): string {
  const c = EYES[s.eyes];
  const size = (s.eyeSize ?? 1) * (g.girl ? 1.04 : 1);
  const w = c.w * size;
  const h = c.h * size * (g.girl ? 1.08 : 1);
  const tilt = c.tilt + (s.eyeTilt ?? 0);
  const ex = g.cx + side * g.eyeGap;
  const ey = g.eyeY;
  const inner: P = [ex - side * w * 0.5, ey + 1.5];
  const outer: P = [ex + side * w * 0.5, ey - tilt];
  const at = (t: number, lift: number): P => {
    const p = lerpP(inner, outer, t);
    return [p[0], p[1] - lift];
  };
  const lidW = (g.girl ? 6 : 5.4) * (s.eyes === "heavy" ? 1.15 : 1);

  if (s.eyes === "crescent") {
    const arc: P[] = [at(0, 0), at(0.25, h * 0.75), at(0.5, h), at(0.75, h * 0.75), at(1, -1)];
    let out = ink(brush(arc, 4.2, { start: 0.25, end: 0.25 }));
    out += ink(brush([add(outer, [side * 3, 3]), add(outer, [side * 9, 6])], 1.4, { start: 0.2, end: 0.6 }));
    out += ink(brush([add(outer, [side * 3, 8]), add(outer, [side * 8, 13])], 1.2, { start: 0.2, end: 0.6 }));
    out += ink(brush([at(0.2, -7), at(0.5, -9), at(0.85, -6)], 1.1, { start: 0.4, end: 0.4 }));
    return out;
  }

  const upper: P[] = [inner, at(c.peak * 0.55, h * 0.72), at(c.peak, h), at((1 + c.peak) / 2, h * 0.86), outer];
  const lower: P[] = [inner, at(0.35, -h * c.lower), at(0.72, -h * c.lower * 0.92), outer];
  const white = smooth([...sample(upper, 6), ...sample(lower.slice().reverse(), 6).slice(1)], true);
  const id = `e${++clipSeq}`;
  const look = s.look ?? 0;
  const r = Math.min(h * c.iris, w * 0.34);
  const ix = ex + look * w * 0.14 + side * (s.eyes === "wide" ? 0 : -0.5);
  const iy = ey - h * 0.18;
  const shine = s.shine ?? 1;

  let iris = "";
  if (s.lightIris) {
    iris += `<circle cx="${ix}" cy="${iy}" r="${r}" fill="${T(45)}"/>`;
    iris += `<circle cx="${ix}" cy="${iy}" r="${r - 0.8}" fill="none" stroke="${INK}" stroke-width="1.8"/>`;
    iris += `<circle cx="${ix}" cy="${iy}" r="${r * 0.46}" fill="${INK}"/>`;
  } else {
    // dark iris: ink ring, a toned lower half catching light, ink pupil
    iris += `<circle cx="${ix}" cy="${iy}" r="${r}" fill="${INK}"/>`;
    iris += `<ellipse cx="${ix}" cy="${iy + r * 0.22}" rx="${r * 0.7}" ry="${r * 0.6}" fill="${T(60)}"/>`;
    iris += `<circle cx="${ix}" cy="${iy}" r="${r * 0.4}" fill="${INK}"/>`;
  }
  if (shine > 0) {
    const hx = ix - side * 0 - r * 0.34;
    iris += `<ellipse cx="${hx}" cy="${iy - r * 0.36}" rx="${r * 0.34 * shine + 0.6}" ry="${r * 0.4 * shine + 0.6}" fill="${PAPER}"/>`;
    if (shine > 0.4) iris += `<circle cx="${ix + r * 0.4}" cy="${iy + r * 0.36}" r="${r * 0.13 * shine + 0.3}" fill="${PAPER}"/>`;
  } else {
    iris += `<circle cx="${ix - r * 0.3}" cy="${iy - r * 0.34}" r="0.9" fill="${PAPER}"/>`;
  }

  let out = `<clipPath id="${id}"><path d="${white}"/></clipPath>`;
  out += paper(white);
  out += `<g clip-path="url(#${id})">${iris}<path d="${smooth(offset(upper, [0, h * 0.42]).concat(upper.slice().reverse()), true)}" fill="${T(30)}"/></g>`;
  // upper lid: heavy, tapered at the inner corner, with a lash flick
  out += ink(brush(upper, lidW, { start: 0.32, end: 0.1, min: 0.25 }));
  out += ink(brush([outer, add(outer, [side * 4.5, 1.2]), add(outer, [side * 8, 4.5])], lidW * 0.62, { start: 0, end: 0.85 }));
  if (g.girl) {
    out += ink(brush([at(0.86, h * 0.8), add(at(0.92, h * 0.8), [side * 3, -4])], 1.6, { start: 0.1, end: 0.8 }));
    out += ink(brush([at(0.95, h * 0.45), add(at(1, h * 0.5), [side * 5, -3])], 1.5, { start: 0.1, end: 0.8 }));
  }
  if (s.eyes === "heavy" || s.eyes === "narrow") out += ink(brush(offset(part(upper, 0.15, 0.95), [0, 1.6]), 1.6, { start: 0.4, end: 0.4 }));
  out += ink(brush(part(lower, 0.38, 0.97), 1.5, { start: 0.45, end: 0.25 }));
  if (c.crease) out += ink(brush(offset(part(upper, 0.3, 0.86), [side * 0.5, -(h * 0.42 + 3.2)]), 1.15, { start: 0.45, end: 0.45 }));
  return out;
}

function brows(g: Geo, s: PortraitSpec): string {
  const B = {
    straight: { inner: 0, mid: 2, outer: 1, w: 4.4 },
    arched: { inner: 2, mid: 7, outer: 2, w: 3.8 },
    angry: { inner: 6.5, mid: 1, outer: -3.5, w: 4.6 },
    worried: { inner: -5, mid: 2, outer: 4.5, w: 3.4 },
    soft: { inner: 1, mid: 4, outer: 3.5, w: 3 },
    flat: { inner: 0.5, mid: 1, outer: 0.5, w: 5.6 },
  }[s.brows];
  const wgt = (s.browWeight ?? 1) * (g.girl ? 0.72 : 1);
  let out = "";
  for (const side of [-1, 1] as const) {
    const y = g.browY;
    const pts: P[] = [
      [g.cx + side * 14, y + B.inner],
      [g.cx + side * 34, y - B.mid],
      [g.cx + side * 58 * (s.width ?? 1), y + B.outer],
    ];
    out += ink(brush(pts, B.w * wgt * (side > 0 ? 1.06 : 1), { start: 0.12, end: 0.6, min: 0.12 }));
  }
  return out;
}

function nose(g: Geo, s: PortraitSpec): string {
  const { cx, noseY: y, eyeY } = g;
  // side shadow down the bridge and under the tip, in tone: the nose is built from shade
  let out = fill(smooth([[cx + 5, eyeY + 12], [cx + 9, y - 16], [cx + 11, y - 2], [cx + 4, y + 2], [cx + 6, y - 14]], true), T(20));
  out += fill(smooth([[cx - 4, y + 5], [cx + 10, y + 2], [cx + 7, y + 10], [cx - 1, y + 9]], true), T(45));
  switch (s.nose) {
    case "small":
      out += ink(brush([[cx + 7, y - 13], [cx + 8, y - 4], [cx + 3.5, y + 0.5]], 2.2, { start: 0.55, end: 0.3 }));
      break;
    case "straight":
      out += ink(brush([[cx + 8, eyeY + 14], [cx + 8.5, y - 18]], 1.1, { start: 0.5, end: 0.5 }));
      out += ink(brush([[cx + 8.5, y - 12], [cx + 9, y - 3], [cx + 4, y + 1]], 2.3, { start: 0.5, end: 0.3 }));
      break;
    case "hook":
      out += ink(brush([[cx + 7, eyeY + 12], [cx + 10, y - 12], [cx + 10, y - 2], [cx + 3, y + 2]], 2.2, { start: 0.55, end: 0.25 }));
      break;
    case "long":
      out += ink(brush([[cx + 9, eyeY + 4], [cx + 10, y - 12], [cx + 11, y], [cx + 6, y + 3]], 2, { start: 0.5, end: 0.3 }));
      out += ink(brush([[cx - 13, y + 1], [cx - 10, y + 6], [cx - 5, y + 6]], 1.7, { start: 0.3, end: 0.4 }));
      break;
    case "button":
      out += ink(brush([[cx + 2, y - 2], [cx + 6, y + 1]], 1.8, { start: 0.4, end: 0.4 }));
      break;
  }
  out += ink(brush([[cx - 7, y + 4], [cx - 2, y + 6]], 2, { start: 0.3, end: 0.5 }));
  out += ink(brush([[cx + 3, y + 6], [cx + 8, y + 3.5]], 2, { start: 0.5, end: 0.3 }));
  return out;
}

function mouth(g: Geo, s: PortraitSpec): string {
  const { cx, mouthY: y } = g;
  const hw = g.girl ? 13 : 15;
  let out = "";
  const lip = () => ink(brush([[cx - 6, y + 10], [cx, y + 11], [cx + 6, y + 10]], 1.4, { start: 0.4, end: 0.4 }));
  switch (s.mouth) {
    case "neutral":
      out += ink(brush([[cx - hw, y], [cx - 4, y + 1.2], [cx + 4, y + 1.2], [cx + hw, y - 0.5]], 2.6, { start: 0.35, end: 0.35 }));
      out += lip();
      break;
    case "tight":
      out += ink(brush([[cx - hw + 3, y + 0.5], [cx, y + 1], [cx + hw - 3, y]], 3.2, { start: 0.25, end: 0.25 }));
      out += ink(brush([[cx - 5, y + 9], [cx + 5, y + 9]], 1.2, { start: 0.4, end: 0.4 }));
      break;
    case "small":
      out += ink(brush([[cx - 8, y], [cx, y + 1], [cx + 8, y]], 2.4, { start: 0.35, end: 0.35 }));
      out += ink(brush([[cx - 4, y + 8], [cx + 4, y + 8]], 1.2, { start: 0.4, end: 0.4 }));
      break;
    case "smile":
      out += ink(brush([[cx - hw - 1, y - 3.5], [cx - 6, y + 1.5], [cx + 6, y + 1.5], [cx + hw + 1, y - 3.5]], 2.6, { start: 0.3, end: 0.3 }));
      out += ink(brush([[cx - 5, y + 10], [cx + 5, y + 10]], 1.3, { start: 0.4, end: 0.4 }));
      break;
    case "smirk":
      out += ink(brush([[cx - hw + 2, y + 1], [cx, y + 1.5], [cx + hw - 2, y - 2], [cx + hw + 3, y - 5]], 2.6, { start: 0.35, end: 0.25 }));
      out += ink(brush([[cx + hw + 3, y - 7], [cx + hw + 5, y - 2]], 1.2, { start: 0.3, end: 0.3 }));
      out += lip();
      break;
    case "frown":
      out += ink(brush([[cx - hw, y + 3], [cx - 5, y - 0.5], [cx + 5, y - 0.5], [cx + hw, y + 3.5]], 2.6, { start: 0.3, end: 0.3 }));
      out += lip();
      break;
    case "open": {
      const d = smooth([[cx - 9, y], [cx, y - 1.5], [cx + 9, y], [cx + 5, y + 7], [cx - 5, y + 7]], true);
      out += fill(d, T(60));
      out += ink(brush([[cx - 11, y + 0.5], [cx, y - 1.5], [cx + 11, y + 0.5]], 2.4, { start: 0.3, end: 0.3 }));
      out += ink(brush([[cx - 5, y + 8], [cx + 5, y + 8]], 1.5, { start: 0.3, end: 0.3 }));
      break;
    }
    case "grin": {
      const top: P[] = [[cx - 27, y - 6], [cx - 13, y + 0.5], [cx, y + 1.5], [cx + 13, y + 0.5], [cx + 27, y - 6]];
      const bot: P[] = [[cx + 23, y - 3], [cx + 10, y + 10], [cx, y + 12], [cx - 10, y + 10], [cx - 23, y - 3]];
      const teeth = smooth([...top.slice(1, 4), ...bot.slice(1, 4)], true);
      out += fill(smooth([...top, ...bot], true), INK);
      out += paper(teeth);
      for (const dx of [-12, -5, 2, 9]) out += stroke(`M${cx + dx} ${y + 1}L${cx + dx + 0.5} ${y + 6.5}`, 1.1);
      out += stroke(`M${cx - 14} ${y + 6.5}Q${cx} ${y + 8.5} ${cx + 14} ${y + 6.5}`, 1);
      out += ink(brush(top, 3, { start: 0.15, end: 0.15 }));
      out += ink(brush([[cx - 30, y - 9], [cx - 27, y - 5], [cx - 25, y - 1]], 1.6, { start: 0.3, end: 0.5 }));
      out += ink(brush([[cx + 30, y - 9], [cx + 27, y - 5], [cx + 25, y - 1]], 1.6, { start: 0.3, end: 0.5 }));
      out += ink(brush([[cx - 8, y + 18], [cx, y + 19], [cx + 8, y + 18]], 1.4, { start: 0.4, end: 0.4 }));
      break;
    }
  }
  return out;
}

function contour(g: Geo): string {
  const o = faceOutline(g);
  const L: P[] = [[g.cx - g.fw - 0.5, 196], o[2], o[3], o[4], [g.cx + 2, g.chinY]];
  const R: P[] = L.map(([x, y]) => [2 * g.cx - x, y]);
  return ink(brush(L, 3, { start: 0.25, end: 0.2 })) + ink(brush(R, 4.4, { start: 0.25, end: 0.2 }));
}

function faceTone(g: Geo, hairShadow: string): string {
  const { cx, fw, jw, cw, chinY, jawY } = g;
  const id = `fc${++clipSeq}`;
  let out = `<clipPath id="${id}"><path d="${smooth(faceOutline(g), true)}"/></clipPath><g clip-path="url(#${id})">`;
  out += fill(
    smooth([[cx + fw * 0.6, 160], [cx + fw * 0.74, 228], [cx + fw * 0.66, 272], [cx + jw * 0.72, jawY + 2], [cx + cw + 3, chinY - 3], [cx + fw + 30, chinY + 10], [cx + fw + 30, 150]], true),
    T(20),
  );
  out += `<g transform="translate(3 11)" fill="${T(30)}">${hairShadow}</g>`;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const p = lerpP([cx + fw * 0.93, 246], [cx + jw * 0.9, jawY + 8], t);
    out += ink(brush([[p[0] - 9, p[1] + 7], [p[0] + 4, p[1] - 4]], 1.05, { start: 0.4, end: 0.3 }));
  }
  out += `</g>`;
  out += ink(brush([[cx + fw * 0.66, g.eyeY + 24], [cx + fw * 0.74, g.eyeY + 36]], 1.3, { start: 0.4, end: 0.5 }));
  return out;
}

// ───────── Hair ─────────

interface Lock { pts: P[]; w: number; end: number; start?: number; clump?: boolean }
interface CapGeo { rx: number; top: number; hairline: number; sideY: number }
interface HairParts { geo?: CapGeo; cap: string | null; locks: Lock[]; back: string | null; backLocks: Lock[]; ring: boolean; capLines: P[][]; buzz?: boolean; extra: string }

let lastCap: CapGeo | undefined;
function capPath(g: Geo, rx: number, top: number, hairline: number, sideY: number, peak = 0, lift = 0): string {
  const { cx, fw } = g;
  lastCap = { rx, top: top - lift, hairline, sideY };
  const L: P[] = [
    [cx - rx + 5, sideY],
    [cx - rx, 168],
    [cx - rx * 0.88, 122 - lift * 0.3],
    [cx - rx * 0.55, top + 14 - lift * 0.6],
  ];
  const R = L.slice().reverse().map(([x, y]) => [2 * cx - x, y] as P);
  const pts = sample([...L, [cx, top - lift], ...R, [cx + fw - 3, hairline + 20], [cx + fw * 0.5, hairline + 3], [cx, hairline + peak], [cx - fw * 0.5, hairline + 3], [cx - fw + 3, hairline + 20]], 8, true);
  // break the dome: low, irregular undulation along the outer silhouette
  const r = rng(`cap:${rx.toFixed(1)}:${top}`);
  let phase = r() * 6;
  const out = pts.map(([x, y], i): P => {
    if (y > hairline + 4 || (Math.abs(x - cx) < fw - 2 && y > hairline - 30)) return [x, y];
    phase += 0.5 + r() * 0.5;
    const k = Math.sin(phase) * 1.6 + Math.sin(phase * 2.7 + i) * 0.9;
    const dx = x - cx, dy = y - 178;
    const l = Math.hypot(dx, dy) || 1;
    return [x + (dx / l) * k, y + (dy / l) * k];
  });
  return poly(out);
}

function fringe(g: Geo, r: () => number, o: { n: number; tip: [number, number]; sweep: number; spread?: number; width: number; jit?: number; blunt?: boolean; edge?: number; hairline: number; curl?: number }): Lock[] {
  const out: Lock[] = [];
  for (let i = 0; i < o.n; i++) {
    const u = -1 + (2 * (i + 0.5)) / o.n + (r() - 0.5) * 0.12;
    const root: P = [g.cx + u * g.fw * 0.95, o.hairline - 28 - (1 - u * u) * 14];
    let ty = lerp(o.tip[0], o.tip[1], r()) - (o.edge ?? 0) * u * u;
    if (o.blunt) ty = o.tip[0] + (r() - 0.5) * 2 - (o.edge ?? 0) * u * u;
    const tx = root[0] + o.sweep * 20 + u * (o.spread ?? 6) + (r() - 0.5) * (o.jit ?? 8);
    const mid: P = [lerp(root[0], tx, 0.5) + o.sweep * 7 + (o.curl ?? 0) * (r() - 0.3) * 8, lerp(root[1], ty, 0.55)];
    const wv = o.blunt ? 1 : 0.72 + r() * 0.6;
    const pts: P[] = [root, mid, [tx, ty]];
    if (!o.blunt && r() > 0.4) pts.push([tx + o.sweep * 5 + (r() - 0.5) * 7, ty + 3 + r() * 3]);
    out.push({ pts, w: o.width * wv * (1 - 0.2 * Math.abs(u)), end: o.blunt ? 0.05 : 0.72, start: 0 });
    // a thin stray strand between some locks
    if (!o.blunt && r() > 0.55) {
      const sx = tx + (r() - 0.5) * 16;
      out.push({ pts: [[root[0] + 6, root[1] + 4], [lerp(root[0], sx, 0.5) + o.sweep * 9, lerp(root[1], ty, 0.5)], [sx, ty + 4 + r() * 8]], w: 5 + r() * 4, end: 0.9, start: 0 });
    }
  }
  return out;
}

function sides(g: Geo, r: () => number, o: { len: number; w: number; inward?: number; n?: number; out?: number; hairline: number; blunt?: boolean; curlIn?: number }): Lock[] {
  const out: Lock[] = [];
  const n = (o.n ?? 1) + (o.blunt ? 0 : 1);
  for (const side of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const off = k * 8;
      const len = o.blunt ? o.len : o.len - (n - 1 - k) * (10 + r() * 12) + (r() - 0.5) * 8;
      const root: P = [g.cx + side * (g.fw - 16 + off), o.hairline - 14];
      const tip: P = [g.cx + side * (g.fw + 3 - (o.inward ?? 0) + off * 0.5 + (o.out ?? 0)), len];
      const mid: P = [g.cx + side * (g.fw + 8 + off * 0.7 + (o.out ?? 0) * 0.6), lerp(root[1], tip[1], 0.48)];
      const pts: P[] = [root, mid, tip];
      if (o.curlIn) pts.push([tip[0] - side * o.curlIn, tip[1] + 6]);
      else if (!o.blunt && r() > 0.35) pts.push([tip[0] + side * (r() - 0.35) * 10, tip[1] + 5]);
      out.push({ pts, w: (o.w - k * 3) * (o.blunt ? 1 : 0.8 + r() * 0.4), end: o.blunt ? 0.05 : 0.62, start: 0 });
    }
  }
  return out;
}

/** Clumps around the top of the head: bases inside the cap, tips just past
 *  the silhouette, bent along the hair flow, so the outline breaks into locks. */
function crown(g: Geo, rx: number, top: number, n: number, len: number, r: () => number, flow = 0): Lock[] {
  const out: Lock[] = [];
  const cy = 178, ry = cy - top;
  for (let i = 0; i < n; i++) {
    if (r() < 0.45) continue;
    const a = Math.PI * (1.16 + (0.68 * (i + r())) / n);
    const ca = Math.cos(a), sa = Math.sin(a);
    const base: P = [g.cx + ca * rx * 0.8, cy + sa * ry * 0.8];
    const l = len * (0.35 + r() * 0.9) * (0.35 + 0.65 * Math.abs(sa) ** 2);
    const tip: P = [g.cx + ca * (rx + l), cy + sa * (ry + l)];
    // tangent (clockwise), bent toward the flow direction and away from the parting
    const tg: P = [-sa, ca];
    const dir = flow !== 0 ? flow : ca < 0 ? -1 : 1;
    const bend = (6 + r() * 10) * dir;
    const mid: P = [lerp(base[0], tip[0], 0.6) + tg[0] * bend, lerp(base[1], tip[1], 0.6) + tg[1] * bend];
    const end: P = [tip[0] + tg[0] * bend * 1.2, tip[1] + tg[1] * bend * 1.2];
    out.push({ pts: [base, mid, end], w: 8 + l * 0.55 + r() * 8, end: 0.85, start: 0, clump: true });
  }
  return out;
}

function backMass(g: Geo, rx: number, len: number, flare: number, r: () => number, wave = 0, topY = 84): string {
  const { cx } = g;
  const sideL = sample([[cx - rx + 4, 150], [cx - rx - 8 - flare * 0.35, 250 + wave * 6], [cx - rx - 12 - flare * 0.8 + wave * 4, (250 + len) / 2], [cx - rx - 12 - flare, len - 30]], 6);
  const tips: P[] = [];
  const x0 = cx - rx - 12 - flare, x1 = cx + rx + 12 + flare;
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    tips.push([x, len - (i % 2 ? 22 : 0) + (r() - 0.5) * 10 - (Math.abs(i - n / 2) < 2 ? 12 : 0)]);
  }
  const sideR = sideL.slice().reverse().map(([x, y]) => [2 * cx - x, y] as P);
  const topArc = sample([[cx + rx - 4, 150], [cx + rx * 0.7, topY + 22], [cx, topY + 4], [cx - rx * 0.7, topY + 22]], 6);
  return poly([...sideL, ...tips, ...sideR, ...topArc]);
}

function braid(g: Geo, side: -1 | 1): string {
  const pts: P[] = [[g.cx + side * (g.fw - 2), 250], [g.cx + side * (g.fw + 14), 330], [g.cx + side * (g.fw + 24), 440]];
  const s = sample(pts, 4);
  let out = "";
  for (let i = 0; i < s.length - 1; i += 1) {
    const a = s[i], b = s[i + 1];
    const k = i % 2 ? 1 : -1;
    const m: P = [(a[0] + b[0]) / 2 + k * 7, (a[1] + b[1]) / 2];
    out += ink(brush([a, m, b], 15, { start: 0.25, end: 0.25 }));
    out += paper(brush([lerpP(a, m, 0.3), lerpP(m, b, 0.4)], 2, { start: 0.3, end: 0.4 }));
  }
  const end = s[s.length - 1];
  out += paper(`M${end[0] - 7} ${end[1] - 2}h14v6h-14z`, ` stroke="${INK}" stroke-width="1.6"`);
  out += ink(brush([[end[0], end[1] + 4], [end[0] + side * 3, end[1] + 20]], 12, { start: 0.1, end: 0.8 }));
  return out;
}

function hairParts(g: Geo, s: PortraitSpec, r: () => number): HairParts {
  const vol = s.volume ?? 0;
  const p = s.part ?? 0;
  const fr = s.fringe ?? 0.5;
  const rxBase = g.fw + 11;
  let hairline = 150;
  const res: HairParts = { cap: null, locks: [], back: null, backLocks: [], ring: true, capLines: [], extra: "" };
  const rx = (v: number) => rxBase + v * 0.45;
  const top = (v: number) => 92 - v * 0.8;
  const tipLen = (a: number, b: number) => [a + fr * 22, b + fr * 26] as [number, number];

  switch (s.hair) {
    case "crop": {
      // short all over: forehead and ears show, bristly outline
      const v = 2 + vol;
      hairline = 136;
      res.cap = capPath(g, rx(v) - 3, top(v) + 4, hairline, 204);
      res.locks = [
        ...crown(g, rx(v) - 3, top(v) + 4, 16, 9, r, p * 0.5),
        ...fringe(g, r, { n: 11, tip: [140 + fr * 18, 150 + fr * 22], sweep: p * 0.4, width: 20, jit: 5, spread: 4, hairline }),
        ...sides(g, r, { len: 204, w: 14, hairline: 140 }),
      ];
      break;
    }
    case "spiky": {
      const v = 14 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 218);
      res.locks = [
        ...crown(g, rx(v), top(v), 14, 30, r),
        ...fringe(g, r, { n: 7, tip: tipLen(164, 190), sweep: p * 0.6, width: 32, jit: 18, spread: 14, hairline }),
        ...sides(g, r, { len: 230, w: 22, hairline, out: 4 }),
      ];
      break;
    }
    case "slick": {
      const v = 8 + vol;
      hairline = 138;
      res.cap = capPath(g, rx(v), top(v), hairline, 212, 7);
      res.locks = [
        { pts: [[g.cx + 6 + p * 10, 128], [g.cx + 14 + p * 14, 150], [g.cx + 8 + p * 20, 182]], w: 7, end: 0.8, start: 0 },
        { pts: [[g.cx + 16 + p * 10, 130], [g.cx + 26 + p * 14, 152], [g.cx + 22 + p * 22, 172]], w: 5, end: 0.8, start: 0 },
        ...sides(g, r, { len: 208, w: 16, hairline: 150 }),
      ];
      for (let i = -4; i <= 4; i++) {
        const x = g.cx + i * 15;
        res.capLines.push([[x, hairline + 6 - Math.abs(i) * 1.5], [x + i * 2, 112], [x + i * 6, top(v) + 12]]);
      }
      break;
    }
    case "part": {
      // side part: the hair falls from the parting across the forehead to the
      // far side; the forehead on the parting side stays open
      const v = 8 + vol;
      hairline = 134;
      res.cap = capPath(g, rx(v), top(v), hairline, 218, -6);
      const sweep = p >= 0 ? 1 : -1;
      const px = g.cx - sweep * (18 + Math.abs(p) * 20);
      for (let k = 0; k < 6; k++) {
        const root: P = [px + sweep * k * 6, 112 + k * 3];
        const tip: P = [g.cx + sweep * (6 + k * 15 + r() * 6), 150 + fr * 26 + k * 7 + r() * 6];
        const mid: P = [lerp(root[0], tip[0], 0.45) - sweep * 4, lerp(root[1], tip[1], 0.35) + 6];
        res.locks.push({ pts: [root, mid, tip, [tip[0] + sweep * 6, tip[1] + 5]], w: 34 - k * 2.5, end: 0.7, start: 0 });
      }
      res.locks.push(...sides(g, r, { len: 226, w: 18, hairline: 146 }));
      res.capLines.push([[px - sweep * 2, 130], [px - sweep * 4, 112], [px, top(v) + 18]]);
      break;
    }
    case "messy": {
      const v = 12 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 226);
      res.locks = [
        ...crown(g, rx(v), top(v), 11, 14, r),
        ...fringe(g, r, { n: 9, tip: tipLen(172, 200), sweep: p * 0.7, width: 32, jit: 22, spread: 10, hairline, curl: 1 }),
        ...sides(g, r, { len: 246, w: 24, hairline, n: 2 }),
      ];
      break;
    }
    case "bowl": {
      const v = 12 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 238);
      res.locks = [
        ...fringe(g, r, { n: 12, tip: tipLen(186, 190), sweep: p * 0.2, width: 30, jit: 3, hairline, blunt: true, edge: -4 }),
        ...sides(g, r, { len: 252, w: 30, hairline, blunt: true, inward: 4 }),
      ];
      break;
    }
    case "buzz": {
      const v = 2 + vol;
      res.cap = capPath(g, rx(v) - 9, top(v) + 10, 140, 204);
      res.buzz = true;
      res.ring = false;
      break;
    }
    case "regent": {
      const v = 6 + vol;
      hairline = 144;
      res.cap = capPath(g, rx(v), top(v), hairline, 212, 0, 26);
      res.locks = [
        { pts: [[g.cx - 50, hairline + 4], [g.cx - 40, 96], [g.cx + 6, 54], [g.cx + 40, 62]], w: 30, end: 0.7, start: 0 },
        { pts: [[g.cx - 10, hairline + 2], [g.cx + 6, 92], [g.cx + 46, 66], [g.cx + 70, 82]], w: 26, end: 0.7, start: 0 },
        { pts: [[g.cx + 30, hairline + 2], [g.cx + 48, 104], [g.cx + 80, 96]], w: 20, end: 0.7, start: 0 },
        { pts: [[g.cx + 8 + p * 8, 132], [g.cx + 16, 156], [g.cx + 10, 186]], w: 6, end: 0.85, start: 0 },
        ...sides(g, r, { len: 212, w: 16, hairline: 150 }),
      ];
      for (let i = -3; i <= 3; i++) res.capLines.push([[g.cx + i * 16, hairline], [g.cx + i * 16 + 10, 104], [g.cx + i * 12 + 34, 70]]);
      break;
    }
    case "medium": {
      // longer all round: covers the ears, heavy fringe to the eyes
      const v = 14 + vol;
      res.cap = capPath(g, rx(v) + 3, top(v), hairline, 244);
      res.locks = [
        ...fringe(g, r, { n: 8, tip: tipLen(186, 208), sweep: p * 0.8, width: 36, jit: 12, spread: 8, hairline }),
        ...sides(g, r, { len: 270, w: 26, hairline, n: 2, out: 4 }),
      ];
      res.back = null;
      break;
    }
    case "shaggy": {
      const v = 14 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 232);
      res.locks = [
        ...crown(g, rx(v), top(v), 13, 18, r),
        ...fringe(g, r, { n: 9, tip: tipLen(176, 210), sweep: p * 0.6, width: 30, jit: 26, spread: 12, hairline, curl: 1.4 }),
        ...sides(g, r, { len: 254, w: 24, hairline, n: 2, out: 3 }),
      ];
      res.back = backMass(g, rx(v), 272, 4, r, 0, top(v) + 4);
      break;
    }
    case "long": {
      const v = 8 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 230);
      res.locks = [
        ...fringe(g, r, { n: 9, tip: tipLen(184, 198), sweep: p * 0.5, width: 30, jit: 8, hairline }),
        ...sides(g, r, { len: 318, w: 26, hairline, n: 2, inward: 2 }),
        ...[-1, 1].map((side) => ({ pts: [[g.cx + side * (g.fw - 4), 180], [g.cx + side * (g.fw + 14), 300], [g.cx + side * (g.fw + 26), 380], [g.cx + side * (g.fw + 30), 418]] as P[], w: 22, end: 0.7, start: 0 })),
      ];
      res.back = backMass(g, rx(v), 474, 26, r, 0, top(v) + 4);
      break;
    }
    case "hime": {
      const v = 8 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 236);
      res.locks = [
        ...fringe(g, r, { n: 13, tip: tipLen(186, 188), sweep: 0, width: 26, hairline, blunt: true }),
        ...sides(g, r, { len: 292, w: 30, hairline, blunt: true, inward: 3 }),
      ];
      res.back = backMass(g, rx(v), 476, 18, r, 0, top(v) + 4);
      break;
    }
    case "bob": {
      const v = 12 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 250);
      res.locks = [
        ...fringe(g, r, { n: 11, tip: tipLen(184, 194), sweep: p * 0.4, width: 30, jit: 4, hairline }),
        ...sides(g, r, { len: 322, w: 28, hairline, n: 2, curlIn: 12, out: 4 }),
      ];
      {
        const R = rx(v), t = top(v) + 4, cx = g.cx;
        res.back = smooth([[cx - R + 4, 150], [cx - R - 12, 230], [cx - R - 12, 300], [cx - R + 6, 334], [cx - 30, 346], [cx + 30, 346], [cx + R - 6, 334], [cx + R + 12, 300], [cx + R + 12, 230], [cx + R - 4, 150], [cx + R * 0.7, t + 22], [cx, t + 2], [cx - R * 0.7, t + 22]], true);
      }
      break;
    }
    case "short": {
      const v = 10 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 226);
      res.locks = [
        ...fringe(g, r, { n: 8, tip: tipLen(168, 196), sweep: p * 0.9, width: 32, jit: 14, spread: 8, hairline }),
        ...sides(g, r, { len: 256, w: 24, hairline }),
      ];
      res.back = backMass(g, rx(v), 268, 4, r, 0, top(v) + 4);
      break;
    }
    case "ponytail": {
      const v = 10 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 226);
      res.locks = [
        ...fringe(g, r, { n: 9, tip: tipLen(178, 196), sweep: p * 0.6, width: 30, jit: 8, hairline }),
        ...sides(g, r, { len: 272, w: 13, hairline }),
      ];
      const side = p >= 0 ? 1 : -1;
      res.backLocks.push({ pts: [[g.cx + side * 34, 96], [g.cx + side * (rx(v) + 12), 150], [g.cx + side * (rx(v) + 20), 240], [g.cx + side * (rx(v) + 10), 330]], w: 38, end: 0.8, start: 0.1 });
      break;
    }
    case "braids": {
      const v = 8 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 234);
      res.locks = [
        ...fringe(g, r, { n: 10, tip: tipLen(182, 194), sweep: p * 0.4, width: 28, jit: 5, hairline }),
        ...sides(g, r, { len: 262, w: 22, hairline }),
      ];
      res.back = backMass(g, rx(v), 280, 6, r, 0, top(v) + 4);
      res.extra = braid(g, -1) + braid(g, 1);
      break;
    }
    case "wavy": {
      const v = 14 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 234);
      res.locks = [
        ...fringe(g, r, { n: 8, tip: tipLen(186, 204), sweep: p * 0.9, width: 34, jit: 10, spread: 8, hairline, curl: 1.6 }),
        ...[-1, 1].flatMap((side) => [
          { pts: [[g.cx + side * (g.fw - 8), 160], [g.cx + side * (g.fw + 12), 236], [g.cx + side * (g.fw + 2), 296], [g.cx + side * (g.fw + 22), 360], [g.cx + side * (g.fw + 14), 414]] as P[], w: 24, end: 0.7, start: 0 },
          { pts: [[g.cx + side * (g.fw + 4), 170], [g.cx + side * (g.fw + 28), 256], [g.cx + side * (g.fw + 20), 322], [g.cx + side * (g.fw + 40), 384]] as P[], w: 20, end: 0.75, start: 0 },
        ]),
      ];
      res.back = backMass(g, rx(v), 470, 36, r, 1, top(v) + 4);
      break;
    }
    case "low-tails": {
      const v = 8 + vol;
      res.cap = capPath(g, rx(v), top(v), hairline, 236);
      res.locks = [
        ...fringe(g, r, { n: 9, tip: tipLen(182, 198), sweep: p * 0.5, width: 30, jit: 8, hairline }),
        ...sides(g, r, { len: 266, w: 20, hairline }),
        ...[-1, 1].map((side) => ({ pts: [[g.cx + side * (g.fw + 6), 266], [g.cx + side * (g.fw + 26), 320], [g.cx + side * (g.fw + 30), 380], [g.cx + side * (g.fw + 22), 446]] as P[], w: 40, end: 0.55, start: 0.2 })),
      ];
      res.back = backMass(g, rx(v), 292, 8, r, 0, top(v) + 4);
      for (const side of [-1, 1]) res.extra += paper(`M${g.cx + side * (g.fw + 8) - 9} 264h18v8h-18z`, ` stroke="${INK}" stroke-width="1.6" transform="rotate(${side * 12} ${g.cx + side * (g.fw + 8)} 268)"`);
      break;
    }
    case "adult-part": {
      const v = 4 + vol;
      hairline = 144;
      res.cap = capPath(g, rx(v), top(v) + 4, hairline, 214, -4);
      res.locks = [
        { pts: [[g.cx - 50, 130], [g.cx - 4, 110], [g.cx + 50, 118], [g.cx + 78, 150]], w: 30, end: 0.6, start: 0 },
        ...sides(g, r, { len: 214, w: 16, hairline: 152 }),
      ];
      for (let i = 0; i < 6; i++) res.capLines.push([[g.cx - 40 + i * 4, 140 - i * 6], [g.cx + i * 10, 112 - i * 4], [g.cx + 50 + i * 6, 120 - i * 3]]);
      res.capLines.push([[g.cx - 30, hairline + 2], [g.cx - 34, 118], [g.cx - 30, 92]]);
      break;
    }
  }
  res.geo = lastCap;
  return res;
}

function lockPath(l: Lock): string {
  return brush(l.pts, l.w, { start: l.start ?? 0, end: l.end, min: 0.04 });
}

function renderHair(g: Geo, s: PortraitSpec, h: HairParts, layer: "back" | "front"): string {
  const tone = s.hairTone ?? "black";
  const baseFill = tone === "black" || tone === "dark" ? INK : tone === "brown" ? T(75) : PAPER;
  // Toned and light hair get one silhouette line around the union of all
  // shapes: stroke everything thick, then cover with paper (and tone).
  const union = tone === "light" || tone === "brown";
  const massFill = (paths: string[]) =>
    union
      ? paths.map((d) => stroke(d, 4.4)).join("") + paths.map((d) => paper(d)).join("") + (tone === "brown" ? paths.map((d) => fill(d, T(75))).join("") : "")
      : paths.map((d) => fill(d, baseFill)).join("");
  const strokeAttr = "";
  const shineColor = tone === "light" ? INK : PAPER;
  let out = "";
  if (layer === "back") {
    if (h.back) {
      out += massFill([h.back, ...h.backLocks.map(lockPath)]);
      const rb = rng(`back:${s.hair}`);
      const id = `bk${++clipSeq}`;
      out += `<clipPath id="${id}"><path d="${h.back}"/></clipPath><g clip-path="url(#${id})">`;
      for (let i = 0; i < 18; i++) {
        const side = i % 2 ? 1 : -1;
        const x0 = g.cx + side * (g.fw + 10 + rb() * 34);
        const a = 170 + rb() * 120;
        const len = 40 + rb() * 90;
        out += fill(brush([[x0, a], [x0 + side * (4 + rb() * 6), a + len * 0.5], [x0 + side * (8 + rb() * 8), a + len]], 0.8 + rb() * 1.2, { start: 0.4, end: 0.5 }), tone === "light" ? INK : PAPER, ` opacity="${(0.45 + rb() * 0.4).toFixed(2)}"`);
      }
      out += `</g>`;
    }
    if (!h.back) out += massFill(h.backLocks.map(lockPath));
    return out;
  }
  if (h.cap) {
    if (h.buzz) {
      out += fill(h.cap, T(75));
      // bristle ticks along the outline instead of a hard edge
      const rt = rng(`buzz:${g.fw}`);
      const id = `bz${++clipSeq}`;
      out += `<clipPath id="${id}"><path d="${h.cap}"/></clipPath><g clip-path="url(#${id})">`;
      for (let i = 0; i < 220; i++) {
        const a = Math.PI * (0.9 + rt() * 1.2);
        const rr = 0.86 + rt() * 0.16;
        const x = g.cx + Math.cos(a) * (g.fw + 2) * rr, y = 170 + Math.sin(a) * 78 * rr;
        out += ink(brush([[x, y], [x + Math.cos(a) * 4, y + Math.sin(a) * 4]], 1.1, { start: 0.2, end: 0.6 }));
      }
      out += `</g>`;
      out += massFill(h.locks.map(lockPath));
    } else out += massFill([h.cap, ...h.locks.map(lockPath)]);
  } else out += massFill(h.locks.map(lockPath));
  // strands and gloss: thin strokes that follow the hair flow. On the cap they
  // run from the crown to the hairline and only their middle shows, which
  // builds the glossy band out of strands instead of a stamped ring.
  if (!h.buzz) {
    const r = rng(`shine:${s.hair}:${s.part ?? 0}:${g.fw}`);
    const light = tone === "light";
    const op = (v: number) => (light ? ` opacity="${(v * 0.75).toFixed(2)}"` : v < 1 ? ` opacity="${v}"` : "");
    if (h.cap && h.geo) {
      const { rx, top, hairline, sideY } = h.geo;
      const crownP: P = [g.cx + (s.part ?? 0) * 22, top + 22];
      const id = `cap${++clipSeq}`;
      out += `<clipPath id="${id}"><path d="${h.cap}"/></clipPath><g clip-path="url(#${id})">`;
      const n = 44;
      for (let i = 0; i < n; i++) {
        const u = -1 + (2 * (i % 22)) / 21 + (r() - 0.5) * 0.06;
        const end: P = [g.cx + u * (rx - 4), lerp(hairline + 6, sideY - 6, u * u)];
        const ctrl: P = [g.cx + u * rx * 1.08, lerp(top + 10, 150, 0.5 + 0.5 * u * u)];
        const band = i < 22 ? 0 : 1;
        const a = band === 0 ? 0.26 + r() * 0.12 : 0.04 + r() * 0.1;
        const b = band === 0 ? a + 0.16 + r() * 0.22 : a + 0.08 + r() * 0.1;
        const pts: P[] = [];
        for (let k = 0; k <= 6; k++) {
          const t = lerp(a, b, k / 6);
          const q = (1 - t) * (1 - t);
          pts.push([q * crownP[0] + 2 * (1 - t) * t * ctrl[0] + t * t * end[0], q * crownP[1] + 2 * (1 - t) * t * ctrl[1] + t * t * end[1]]);
        }
        const w = (r() < 0.25 ? 2.6 : 0.8 + r() * 1.1) * (light ? 0.7 : 1);
        out += fill(brush(pts, w, { start: 0.45, end: 0.45 }), shineColor, op(r() < 0.2 ? 0.55 : 0.95));
      }
      for (const line of h.capLines) out += fill(brush(line, 1.4, { start: 0.3, end: 0.5 }), shineColor, op(0.8));
      out += `</g>`;
    }
    for (const l of h.locks) {
      if (l.w < 9 || l.clump) continue;
      out += fill(brush(offset(part(l.pts, 0.1 + r() * 0.08, 0.42 + r() * 0.2), [-l.w * 0.1, 0]), Math.min(2.4, l.w * 0.075) * (light ? 0.6 : 1), { start: 0.4, end: 0.5 }), shineColor, op(0.95));
      if (r() > 0.5) out += fill(brush(offset(part(l.pts, 0.35, 0.75), [l.w * 0.18, 0]), 0.9, { start: 0.4, end: 0.5 }), shineColor, op(0.6));
      if (tone === "brown") {
        out += ink(brush(offset(part(l.pts, 0.2, 0.95), [l.w * 0.3, 0]), 1.2, { start: 0.3, end: 0.5 }));
        out += ink(brush(offset(part(l.pts, 0.05, 0.9), [-l.w * 0.38, 0]), 1.6, { start: 0.2, end: 0.5 }));
      }
    }
  }
  return out;
}

function hairShadowShape(h: HairParts): string {
  let out = "";
  if (h.cap) out += `<path d="${h.cap}"/>`;
  for (const l of h.locks) out += `<path d="${lockPath(l)}"/>`;
  return out;
}

// ───────── Outfits ─────────

function shoulders(g: Geo): P[] {
  const k = g.girl ? 0.9 : g.adult ? 1.06 : 1;
  const { cx, nw } = g;
  return [
    [cx - nw - 6, 376],
    [cx - 72 * k, 398],
    [cx - 140 * k, 418],
    [cx - 186 * k, 446],
    [-12, 476],
  ];
}

function outfit(g: Geo, s: PortraitSpec): string {
  const { cx, nw } = g;
  const L = shoulders(g);
  const R = L.map(([x, y]) => [2 * cx - x, y] as P);
  const body = poly([[-12, H + 10], ...sample(L, 5).reverse(), ...sample(R, 5), [W + 12, H + 10]]);
  let out = "";
  const o = s.outfit;
  if (o === "gakuran" || o === "gakuran-open") {
    out += ink(body);
    // rim light on the lit shoulder, seams
    out += paper(brush([[cx - 80, 401], [cx - 140, 419], [cx - 186, 447]], 2.4, { start: 0.2, end: 0.5 }), ` opacity="0.85"`);
    out += paper(brush([[cx + 96, 406], [cx + 150, 424]], 1.4, { start: 0.3, end: 0.6 }), ` opacity="0.4"`);
    out += paper(brush([[cx - 122, 420], [cx - 126, 460], [cx - 124, H]], 1.1, { start: 0.2, end: 0.2 }), ` opacity="0.28"`);
    out += paper(brush([[cx + 124, 422], [cx + 128, 466], [cx + 126, H]], 1.1, { start: 0.2, end: 0.2 }), ` opacity="0.22"`);
    if (o === "gakuran") {
      // standing collar with the white celluloid strip
      for (const side of [-1, 1]) {
        const top: P[] = [[cx + side * (nw + 9), 352], [cx + side * (nw * 0.75), 368], [cx + side * 5, 384]];
        const bot: P[] = [[cx + side * 5, 410], [cx + side * (nw * 0.85), 400], [cx + side * (nw + 18), 382]];
        out += ink(smooth([...top, ...bot], true));
        out += paper(brush(offset(top, [0, 1.5]), 3.2, { start: 0.1, end: 0.15 }));
        out += paper(brush(bot, 1.1, { start: 0.2, end: 0.2 }), ` opacity="0.55"`);
      }
      out += paper(brush([[cx, 412], [cx, H]], 0.9, { start: 0, end: 0 }), ` opacity="0.3"`);
      for (const y of [438, 490]) {
        out += `<circle cx="${cx}" cy="${y}" r="6.2" fill="${PAPER}"/><circle cx="${cx}" cy="${y}" r="3.6" fill="none" stroke="${INK}" stroke-width="1.1"/><circle cx="${cx - 2}" cy="${y - 2}" r="1.1" fill="${INK}"/>`;
      }
    } else {
      // open collar: the halves splay apart over a white shirt
      out += paper(poly([[cx - nw - 2, 368], [cx, 452], [cx + nw + 2, 368]]));
      out += ink(brush([[cx - nw - 2, 368], [cx - 8, 420], [cx, 452]], 2, { start: 0.1, end: 0.3 }));
      out += ink(brush([[cx + nw + 2, 368], [cx + 8, 420], [cx, 452]], 2.4, { start: 0.1, end: 0.3 }));
      out += fill(poly([[cx + 6, 400], [cx + nw - 2, 372], [cx + nw + 2, 384], [cx + 4, 436]]), T(20));
      for (const side of [-1, 1]) {
        const pts: P[] = [[cx + side * (nw + 4), 356], [cx + side * (nw + 22), 380], [cx + side * (nw + 10), 412], [cx + side * 18, 452]];
        out += ink(smooth([pts[0], pts[1], pts[2], pts[3], [cx + side * (nw - 4), 380]], true));
        out += paper(brush(pts.slice(0, 3), 2.6, { start: 0.1, end: 0.4 }), ` opacity="0.9"`);
      }
    }
    return out;
  }
  if (o === "sailor" || o === "sailor-loose") {
    out += paper(body);
    out += ink(brush([...L.slice().reverse()], 2.4, { start: 0.3, end: 0.05 }));
    out += ink(brush([...R.slice().reverse()], 3, { start: 0.3, end: 0.05 }));
    // folds and shade on the far side
    out += ink(brush([[cx - 112, 460], [cx - 118, H]], 1.2, { start: 0.3, end: 0 }));
    out += ink(brush([[cx + 104, 456], [cx + 110, H]], 1.2, { start: 0.3, end: 0 }));
    const sid = `sh${++clipSeq}`;
    out += `<clipPath id="${sid}"><path d="${body}"/></clipPath><path clip-path="url(#${sid})" d="${poly([[cx + 120, 420], [W + 10, 440], [W + 10, H + 10], [cx + 130, H + 10]])}" fill="url(#hatch)"/>`;
    // sailor collar (deep tone) with two white stripes
    const loose = o === "sailor-loose";
    const vy = loose ? 470 : 458;
    for (const side of [-1, 1]) {
      // front view: the collar comes over the shoulder and falls as a lapel to the V
      const outer: P[] = [[cx + side * (nw + 2), 362], [cx + side * (nw + 50), 380], [cx + side * (nw + 72), 398], [cx + side * (nw + 38), 428], [cx + side * 20, vy + 4]];
      const inner: P[] = [[cx + side * 3, vy - 10], [cx + side * (nw - 4), 384]];
      out += fill(smooth([...outer, ...inner], true), T(75), ` stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"`);
      // two white stripes parallel to the lapel edge
      for (const d of [7, 12]) {
        const stripe: P[] = [[cx + side * (nw + 50 - d * 0.3), 381 + d * 0.7], [cx + side * (nw + 72 - d * 1.1), 398 + d * 0.15], [cx + side * (nw + 38 - d * 0.9), 428 - d * 0.6], [cx + side * (20 + d * 0.15), vy + 4 - d * 1.15]];
        out += paper(brush(stripe, 1.9, { start: 0.08, end: 0.1 }));
      }
    }
    // modest dickey inside the V
    out += paper(poly([[cx - nw + 1, 384], [cx + nw - 1, 384], [cx + 3, vy - 10], [cx - 3, vy - 10]]));
    out += ink(brush([[cx - nw * 0.62, 418], [cx + nw * 0.62, 418]], 1.2, { start: 0.1, end: 0.1 }));
    out += fill(poly([[cx - nw * 0.6, 420], [cx + nw * 0.6, 420], [cx + 3, vy - 10], [cx - 3, vy - 10]]), T(10));
    // scarf knot and tails
    const ky = vy - 4 + (loose ? 6 : 0);
    out += fill(smooth([[cx - 10, ky - 6], [cx + 10, ky - 6], [cx + 8, ky + 8], [cx - 8, ky + 8]], true), INK, ` stroke="${INK}" stroke-width="1.8"`);
    out += fill(brush([[cx - 3, ky + 6], [cx - 12 - (loose ? 6 : 0), ky + 30], [cx - 16 - (loose ? 10 : 0), H + 4]], 18, { start: 0.15, end: 0.04 }), T(30), ` stroke="${INK}" stroke-width="1.8"`);
    out += fill(brush([[cx + 3, ky + 6], [cx + 12, ky + 32], [cx + 15, H + 6]], 18, { start: 0.15, end: 0.04 }), T(30), ` stroke="${INK}" stroke-width="1.8"`);
    return out;
  }
  // suit: grey (toned) jacket, notch lapels, white shirt, striped tie, lapel pin
  out += fill(body, T(30));
  out += ink(brush(L.slice().reverse(), 2.6, { start: 0.3, end: 0.05 }));
  out += ink(brush(R.slice().reverse(), 3.2, { start: 0.3, end: 0.05 }));
  out += paper(poly([[cx - nw - 4, 366], [cx + nw + 4, 366], [cx + 22, H + 10], [cx - 22, H + 10]]));
  for (const side of [-1, 1]) {
    out += paper(poly([[cx + side * (nw + 2), 360], [cx + side * 6, 396], [cx + side * 18, 410], [cx + side * (nw + 10), 376]]), ` stroke="${INK}" stroke-width="2"`);
    const lapel: P[] = [[cx + side * (nw + 6), 372], [cx + side * (nw + 26), 404], [cx + side * (nw + 14), 412], [cx + side * (nw + 30), 426], [cx + side * 24, H + 10], [cx + side * 18, H + 10], [cx + side * (nw - 4), 404]];
    out += fill(poly(lapel), T(45), ` stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"`);
  }
  out += ink(poly([[cx - 9, 392], [cx + 9, 392], [cx + 6, 408], [cx - 6, 408]]));
  out += ink(poly([[cx - 6, 408], [cx + 6, 408], [cx + 13, 470], [cx, H + 10], [cx - 13, 470]]));
  for (const y of [424, 444, 464, 484]) out += paper(brush([[cx - 9, y + 6], [cx + 9, y - 4]], 2, { start: 0, end: 0 }), ` opacity="0.8"`);
  out += `<circle cx="${cx - 66}" cy="432" r="4.5" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/><circle cx="${cx - 66}" cy="432" r="1.6" fill="${INK}"/>`;
  return out;
}

// ───────── Extras ─────────

function extras(g: Geo, s: PortraitSpec, list: Extra[], when: "face" | "top"): string {
  const { cx, eyeY } = g;
  let out = "";
  for (const e of list) {
    if (when === "face") {
      if (e === "stubble") {
        const rs = rng("stubble");
        for (let k = 0; k < 260; k++) {
          const x = cx + (rs() - 0.5) * 2 * (g.jw + 4);
          const y = lerp(g.mouthY - 14, g.chinY - 2, Math.sqrt(rs()));
          const ex = Math.abs(x - cx) / (g.jw + 4);
          if (y < g.jawY - 30 + 40 * (1 - ex) * 0 && ex > 0.92) continue;
          if (Math.abs(x - cx) < 18 && Math.abs(y - g.mouthY - 2) < 7) continue;
          if (ex > 1 - (y - (g.jawY - 6)) / 60 && y > g.jawY - 6) continue;
          out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.45 + rs() * 0.45).toFixed(2)}" fill="${INK}" opacity="0.8"/>`;
        }
      }
      if (e === "freckles") {
        const r = rng("freckles");
        for (const side of [-1, 1]) for (let i = 0; i < 6; i++) out += `<circle cx="${cx + side * (24 + r() * 24)}" cy="${eyeY + 22 + r() * 14}" r="${0.9 + r() * 0.5}" fill="${INK}"/>`;
      }
      if (e === "tired") for (const side of [-1, 1]) out += ink(brush([[cx + side * 22, eyeY + 12], [cx + side * 34, eyeY + 15], [cx + side * 46, eyeY + 12]], 1.1, { start: 0.4, end: 0.4 }));
      if (e === "mole") out += `<circle cx="${cx + 40}" cy="${eyeY + 20}" r="1.6" fill="${INK}"/>`;
      if (e === "scar") {
        const a: P = [cx - 58, eyeY + 18], b: P = [cx - 26, eyeY + 52];
        out += ink(brush([a, lerpP(a, b, 0.5), b], 2.2, { start: 0.2, end: 0.2 }));
        for (const t of [0.2, 0.42, 0.64, 0.86]) {
          const p = lerpP(a, b, t);
          out += ink(brush([[p[0] - 4, p[1] + 4], [p[0] + 4, p[1] - 3]], 1.3, { start: 0.3, end: 0.3 }));
        }
      }
      if (e === "glasses" || e === "glasses-round") {
        const round = e === "glasses-round";
        for (const side of [-1, 1]) {
          const ex = cx + side * g.eyeGap;
          const d = round
            ? `M${ex - 21} ${eyeY - 2}a21 19 0 1 0 42 0a21 19 0 1 0 -42 0z`
            : smooth([[ex - 22, eyeY - 13], [ex + 22, eyeY - 14], [ex + 23, eyeY + 9], [ex - 21, eyeY + 11]], true);
          out += fill(d, "none", ` stroke="${INK}" stroke-width="2.4"`);
          out += paper(brush([[ex - 10, eyeY + 6], [ex + 2, eyeY - 10]], 2.4, { start: 0.3, end: 0.3 }), ` opacity="0.85"`);
          out += paper(brush([[ex + 2, eyeY + 7], [ex + 10, eyeY - 4]], 1.4, { start: 0.3, end: 0.3 }), ` opacity="0.85"`);
          out += stroke(`M${ex + side * 22} ${eyeY - 8}L${ex + side * (g.fw - g.eyeGap + 6)} ${eyeY - 10}`, 2.2);
        }
        out += stroke(`M${cx - 12} ${eyeY - 7}Q${cx} ${eyeY - 11} ${cx + 12} ${eyeY - 7}`, 2.2);
      }
    } else {
      if (e === "bandage") {
        const x = cx + 44, y = g.browY - 4;
        out += `<g transform="rotate(-18 ${x} ${y})"><rect x="${x - 20}" y="${y - 6}" width="40" height="12" rx="5" fill="${PAPER}" stroke="${INK}" stroke-width="1.8"/><rect x="${x - 7}" y="${y - 5}" width="14" height="10" fill="${T(20)}" stroke="${INK}" stroke-width="1"/>`;
        for (const dx of [-15, -11, 11, 15]) out += `<circle cx="${x + dx}" cy="${y}" r="0.8" fill="${INK}"/>`;
        out += `</g>`;
      }
      if (e === "earring") out += `<circle cx="${cx + g.fw + 8}" cy="258" r="3" fill="${PAPER}" stroke="${INK}" stroke-width="1.6"/>`;
      if (e === "hairclip") {
        const x = cx - g.fw * 0.55, y = 172;
        out += `<g transform="rotate(-28 ${x} ${y})"><rect x="${x - 15}" y="${y - 3.5}" width="30" height="7" rx="2" fill="${PAPER}" stroke="${INK}" stroke-width="1.6"/><line x1="${x - 10}" y1="${y}" x2="${x + 10}" y2="${y}" stroke="${INK}" stroke-width="0.9"/></g>`;
      }
      if (e === "sweat") out += paper(`M${cx + g.fw - 6} 178q6 10 0 16q-6 -6 0 -16z`, ` stroke="${INK}" stroke-width="1.5"`);
    }
  }
  return out;
}

// ───────── Assembly ─────────

/** Full SVG markup for one portrait. Deterministic for (spec, seed). */
export function renderPortrait(spec: PortraitSpec, opts: { girl: boolean; seed: string }): string {
  clipSeq = 0;
  const g = geometry(spec, opts.girl);
  const r = rng(`hair:${opts.seed}`);
  const hair = hairParts(g, spec, r);
  const list = spec.extras ?? [];
  const tilt = spec.tilt ?? 0;
  const head = (inner: string) => (tilt ? `<g transform="rotate(${tilt} ${g.cx} 330)">${inner}</g>` : inner);

  const backdrop = `<rect width="${W}" height="${H}" fill="${PAPER}"/><rect width="${W}" height="${H}" fill="${T(20)}" mask="url(#bgmask)"/>`;
  const headInner =
    renderHair(g, spec, hair, "back") +
    "\u0000" + // split point: neck and outfit go between back hair and the face
    ears(g) +
    paper(smooth(faceOutline(g), true)) +
    faceTone(g, hairShadowShape(hair)) +
    extras(g, spec, list.filter((e) => e === "stubble" || e === "freckles" || e === "tired" || e === "mole" || e === "scar"), "face") +
    brows(g, spec) +
    eye(-1, g, spec) +
    eye(1, g, spec) +
    nose(g, spec) +
    mouth(g, spec) +
    contour(g) +
    extras(g, spec, list.filter((e) => e === "glasses" || e === "glasses-round"), "face") +
    renderHair(g, spec, hair, "front") +
    hair.extra +
    extras(g, spec, list, "top");
  const [backHair, rest] = headInner.split("\u0000");
  const body = neck(g) + `<g transform="translate(0 ${g.girl ? -8 : -12})">${outfit(g, spec)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${defs()}${backdrop}${head(backHair)}${body}${head(rest)}</svg>`;
}
