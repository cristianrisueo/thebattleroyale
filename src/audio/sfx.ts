// One-shot sound effects, all synthesized. Each function schedules its nodes at
// `at` (default: now) and lets them stop themselves; nothing is kept alive.
// Combat sounds are heard from far away: low-passed, with a long reverb, panned
// by the attacker's x on the island.

import { Mixer, mtof, rngFrom, saturationCurve } from "./core";

export interface SfxOpts {
  at?: number;
  /** −1 (west) … 1 (east). */
  pan?: number;
  /** 0 near … 1 far: more low-pass, more reverb, quieter. */
  dist?: number;
  /** Gain multiplier. */
  vol?: number;
}

let seq = 0;
const OFFS = rngFrom("sfx:offsets");
const jitter = () => rngFrom(`sfx:${++seq}`);

/** Output chain for a one-shot: dry → pan → sfx bus, plus a send to a reverb. */
function chain(m: Mixer, o: SfxOpts, verb: "room" | "hall" = "hall", verbAmt = 0.35) {
  const at = o.at ?? m.now();
  const dist = o.dist ?? 0.5;
  const tone = m.filter("lowpass", 9000 - dist * 7200, 0.5);
  const out = m.gain((o.vol ?? 1) * (1 - dist * 0.55));
  const pan = m.panner((o.pan ?? 0) * 0.8);
  tone.connect(out).connect(pan).connect(m.bus.sfx);
  const send = m.gain(verbAmt * (0.6 + dist * 0.8));
  pan.connect(send).connect(verb === "hall" ? m.bus.hall : m.bus.verb);
  return { at, input: tone, dist };
}

function noiseBurst(m: Mixer, into: AudioNode, at: number, o: { type: BiquadFilterType; f: number; q?: number; peak: number; a: number; rel: number; buf?: AudioBuffer; sweepTo?: number }) {
  const src = m.noiseSource(o.buf ?? m.white, true);
  const f = m.filter(o.type, o.f, o.q ?? 0.8);
  const g = m.gain(0);
  src.connect(f).connect(g).connect(into);
  m.env(g.gain, at, o.peak, o.a, 0, o.rel);
  if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, at + o.a + o.rel);
  src.start(at, OFFS() * 2);
  src.stop(at + o.a + o.rel + 0.05);
}

function thump(m: Mixer, into: AudioNode, at: number, f0: number, f1: number, peak: number, dur: number, type: OscillatorType = "sine") {
  const o = m.osc(type, f0);
  const g = m.gain(0);
  o.connect(g).connect(into);
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  m.env(g.gain, at, peak, 0.004, 0, dur);
  o.start(at);
  o.stop(at + dur + 0.05);
}

// ───────── Weapons ─────────

function shot(m: Mixer, o: SfxOpts, size: number) {
  if (!m.voice(1.2)) return;
  const c = chain(m, o, "hall", 0.55);
  noiseBurst(m, c.input, c.at, { type: "lowpass", f: 2400 * size, peak: 0.6 * size, a: 0.001, rel: 0.09 + 0.12 * size, buf: m.white });
  noiseBurst(m, c.input, c.at + 0.004, { type: "bandpass", f: 900, q: 0.9, peak: 0.35, a: 0.002, rel: 0.25 * size, buf: m.pink });
  thump(m, c.input, c.at, 150 * size, 48, 0.55 * size, 0.18 + 0.1 * size);
}

export function pistol(m: Mixer, o: SfxOpts = {}) {
  shot(m, o, 1);
}

export function smgBurst(m: Mixer, o: SfxOpts = {}) {
  const at = o.at ?? m.now();
  const r = jitter();
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) shot(m, { ...o, at: at + i * (0.068 + r() * 0.012), vol: (o.vol ?? 1) * (0.62 + r() * 0.2) }, 0.75);
}

export function shotgun(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(1.6)) return;
  const c = chain(m, o, "hall", 0.7);
  noiseBurst(m, c.input, c.at, { type: "lowpass", f: 1500, peak: 0.85, a: 0.002, rel: 0.38, buf: m.pink });
  thump(m, c.input, c.at, 110, 34, 0.8, 0.42);
  noiseBurst(m, c.input, c.at + 0.02, { type: "bandpass", f: 420, q: 0.7, peak: 0.4, a: 0.01, rel: 0.6, buf: m.brown });
}

export function crossbow(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.8)) return;
  const c = chain(m, o, "room", 0.3);
  // string twang
  const s = m.osc("triangle", 210);
  const g = m.gain(0);
  s.connect(g).connect(c.input);
  s.frequency.setValueAtTime(240, c.at);
  s.frequency.exponentialRampToValueAtTime(120, c.at + 0.16);
  m.env(g.gain, c.at, 0.32, 0.002, 0, 0.2);
  s.start(c.at);
  s.stop(c.at + 0.3);
  // the bolt leaving
  noiseBurst(m, c.input, c.at + 0.01, { type: "bandpass", f: 2600, q: 2, peak: 0.25, a: 0.02, rel: 0.22, sweepTo: 900 });
}

export function meleeSwish(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.5)) return;
  const c = chain(m, o, "room", 0.25);
  noiseBurst(m, c.input, c.at, { type: "bandpass", f: 700, q: 3, peak: 0.32, a: 0.07, rel: 0.12, sweepTo: 3400 });
}

export function meleeImpact(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.5)) return;
  const c = chain(m, o, "room", 0.3);
  thump(m, c.input, c.at, 110, 55, 0.55, 0.16);
  noiseBurst(m, c.input, c.at, { type: "lowpass", f: 1800, peak: 0.35, a: 0.001, rel: 0.07, buf: m.pink });
}

export function thrownWhoosh(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.6)) return;
  const c = chain(m, o, "room", 0.25);
  noiseBurst(m, c.input, c.at, { type: "bandpass", f: 3200, q: 4, peak: 0.28, a: 0.05, rel: 0.32, sweepTo: 600 });
}

// ───────── Death, collar, zones ─────────

/** A short, cold sting: a dark piano cluster and a glassy minor second above. */
export function deathSting(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(3, 2)) return;
  const at = o.at ?? m.now();
  const out = m.gain(o.vol ?? 1);
  const pan = m.panner((o.pan ?? 0) * 0.4);
  out.connect(pan).connect(m.bus.sfx);
  const send = m.gain(0.6);
  pan.connect(send).connect(m.bus.hall);
  for (const [n, v] of [[38, 0.22], [39, 0.16], [45, 0.12]] as const) pianoNote(m, out, at, mtof(n), v, 2.6);
  for (const f of [1244.5, 1318.5]) {
    const s = m.osc("sine", f);
    const g = m.gain(0);
    s.connect(g).connect(out);
    m.env(g.gain, at + 0.03, 0.045, 0.12, 0.2, 2.2);
    s.start(at);
    s.stop(at + 2.7);
  }
}

/** Collar detonation: a muffled thud, then a thin metallic ring. */
export function collarDetonation(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(2.2, 2)) return;
  const c = chain(m, { ...o, dist: Math.min(0.7, o.dist ?? 0.4) }, "hall", 0.5);
  thump(m, c.input, c.at, 72, 28, 0.9, 0.55);
  noiseBurst(m, c.input, c.at, { type: "lowpass", f: 340, peak: 0.7, a: 0.003, rel: 0.45, buf: m.brown });
  for (const [f, v] of [[2140, 0.05], [3380, 0.035], [5270, 0.02]] as const) {
    const s = m.osc("sine", f);
    const g = m.gain(0);
    s.connect(g).connect(c.input);
    m.env(g.gain, c.at + 0.04, v, 0.01, 0, 1.6);
    s.start(c.at);
    s.stop(c.at + 1.8);
  }
}

/** The armed-collar beep (selected student only). */
export function collarBeep(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.15)) return;
  const at = o.at ?? m.now();
  const s = m.osc("square", 2240);
  const f = m.filter("bandpass", 2240, 6);
  const g = m.gain(0);
  const pan = m.panner(o.pan ?? 0);
  s.connect(f).connect(g).connect(pan).connect(m.bus.sfx);
  m.env(g.gain, at, 0.09 * (o.vol ?? 1), 0.003, 0.06, 0.02);
  s.start(at);
  s.stop(at + 0.1);
}

/** Forbidden zone announced: a soft two-tone warning, falling. */
export function zoneAlert(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(1.6, 2)) return;
  const at = o.at ?? m.now();
  const out = m.gain(o.vol ?? 1);
  out.connect(m.bus.sfx);
  const send = m.gain(0.3);
  out.connect(send).connect(m.bus.verb);
  [[880, 0], [659.3, 0.32]].forEach(([f, d]) => {
    const s = m.osc("sine", f);
    const t = m.osc("sine", f * 2.01);
    const g = m.gain(0), g2 = m.gain(0.18);
    s.connect(g);
    t.connect(g2).connect(g);
    g.connect(out);
    m.env(g.gain, at + d, 0.14, 0.01, 0.06, 0.7);
    s.start(at + d);
    t.start(at + d);
    s.stop(at + d + 0.9);
    t.stop(at + d + 0.9);
  });
}

/** Zone activation: a low, closing brass-like swell. */
export function zoneActivate(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(1.8, 2)) return;
  const at = o.at ?? m.now();
  const f = m.filter("lowpass", 180, 4);
  const g = m.gain(0);
  f.connect(g).connect(m.bus.sfx);
  const send = m.gain(0.35);
  g.connect(send).connect(m.bus.hall);
  for (const [n, d] of [[38, -7], [38, 7], [45, 0]] as const) {
    const s = m.osc("sawtooth", mtof(n), d);
    s.connect(f);
    s.start(at);
    s.stop(at + 1.7);
  }
  f.frequency.setValueAtTime(180, at);
  f.frequency.exponentialRampToValueAtTime(1100, at + 0.45);
  f.frequency.exponentialRampToValueAtTime(140, at + 1.5);
  m.env(g.gain, at, 0.16 * (o.vol ?? 1), 0.25, 0.25, 1);
  thump(m, g, at, 60, 40, 0.5, 0.9);
}

/** Betrayal: a tritone stab out of a reversed swell. */
export function betrayalSting(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(2.5, 2)) return;
  const at = o.at ?? m.now();
  const out = m.gain(o.vol ?? 1);
  out.connect(m.bus.sfx);
  const send = m.gain(0.5);
  out.connect(send).connect(m.bus.hall);
  const sw = m.noiseSource(m.pink);
  const bp = m.filter("bandpass", 600, 1.4);
  const sg = m.gain(0);
  sw.connect(bp).connect(sg).connect(out);
  sg.gain.setValueAtTime(0.0001, at);
  sg.gain.exponentialRampToValueAtTime(0.25, at + 0.55);
  sg.gain.linearRampToValueAtTime(0, at + 0.58);
  bp.frequency.setValueAtTime(300, at);
  bp.frequency.exponentialRampToValueAtTime(2400, at + 0.55);
  sw.start(at);
  sw.stop(at + 0.6);
  for (const [n, v] of [[40, 0.2], [46, 0.18], [52, 0.1]] as const) pianoNote(m, out, at + 0.56, mtof(n), v, 2);
}

// ───────── PA ─────────

/**
 * The school chime: the public-domain Westminster quarters (1793), as heard
 * from a worn bell through a classroom loudspeaker. `reverse` plays the
 * answering phrase used after an announcement.
 */
export function paChime(m: Mixer, o: SfxOpts & { reverse?: boolean } = {}) {
  const at = o.at ?? m.now();
  const notes = o.reverse ? [67, 74, 76, 72] : [76, 72, 74, 67]; // E C D G / G D E C
  const lo = m.filter("highpass", 260, 0.7);
  const hi = m.filter("lowpass", 3600, 0.9);
  const sat = m.ctx.createWaveShaper();
  sat.curve = saturationCurve(1.8);
  const out = m.gain(0.55 * (o.vol ?? 1));
  lo.connect(hi).connect(sat).connect(out).connect(m.bus.pa);
  const send = m.gain(0.45);
  out.connect(send).connect(m.bus.verb);
  const r = rngFrom(`chime:${o.reverse ? 1 : 0}`);
  notes.forEach((n, i) => bell(m, lo, at + i * 0.72, mtof(n), 0.16, r));
}

function bell(m: Mixer, into: AudioNode, at: number, f: number, v: number, r: () => number) {
  // hum, prime, tierce (minor third), quint, nominal + two upper partials; slightly out of true (worn)
  const partials: [number, number, number][] = [
    [0.5, 0.5, 3.2], [1, 1, 2.4], [1.19, 0.45, 1.8], [1.5, 0.3, 1.4], [2.0, 0.42, 1.2], [2.74, 0.18, 0.7], [3.03, 0.12, 0.5],
  ];
  for (const [k, a, d] of partials) {
    const s = m.osc("sine", f * k * (1 + (r() - 0.5) * 0.004));
    const g = m.gain(0);
    s.connect(g).connect(into);
    m.env(g.gain, at, v * a, 0.004, 0, d);
    s.start(at);
    s.stop(at + d + 0.1);
  }
}

/** Loudspeaker static and room echo around the announcement (duration seconds). */
export function paStatic(m: Mixer, o: SfxOpts & { dur?: number } = {}) {
  const at = o.at ?? m.now();
  const dur = o.dur ?? 1.2;
  const src = m.noiseSource(m.white);
  const bp = m.filter("bandpass", 2400, 0.8);
  const g = m.gain(0);
  src.connect(bp).connect(g).connect(m.bus.pa);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.05 * (o.vol ?? 1), at + 0.04);
  g.gain.setValueAtTime(0.05 * (o.vol ?? 1), at + 0.18);
  g.gain.exponentialRampToValueAtTime(0.012, at + 0.5);
  g.gain.setValueAtTime(0.012, at + Math.max(0.5, dur - 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.start(at, OFFS() * 3);
  src.stop(at + dur + 0.05);
  // crackle pops
  const r = jitter();
  for (let i = 0; i < 6; i++) {
    const t = at + r() * Math.min(0.6, dur);
    noiseBurst(m, m.bus.pa, t, { type: "highpass", f: 1800, peak: 0.08 + r() * 0.06, a: 0.0005, rel: 0.012 });
  }
}

/** One typewriter tick for the PA text. */
export function typeTick(m: Mixer, o: SfxOpts = {}) {
  const at = o.at ?? m.now();
  const r = jitter();
  noiseBurst(m, m.bus.pa, at, { type: "bandpass", f: 2600 + r() * 1400, q: 3, peak: 0.07 * (o.vol ?? 1), a: 0.0005, rel: 0.018 });
  thump(m, m.bus.pa, at, 520 + r() * 120, 300, 0.035, 0.03, "triangle");
}

// ───────── UI ─────────

export function paperSlide(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.4)) return;
  const at = o.at ?? m.now();
  noiseBurst(m, m.bus.sfx, at, { type: "bandpass", f: 1800, q: 0.6, peak: 0.12 * (o.vol ?? 1), a: 0.08, rel: 0.2, buf: m.pink, sweepTo: 3800 });
}

export function stampThump(m: Mixer, o: SfxOpts = {}) {
  if (!m.voice(0.3)) return;
  const at = o.at ?? m.now();
  thump(m, m.bus.sfx, at, 140, 60, 0.4 * (o.vol ?? 1), 0.12);
  noiseBurst(m, m.bus.sfx, at, { type: "lowpass", f: 1400, peak: 0.16 * (o.vol ?? 1), a: 0.001, rel: 0.05, buf: m.pink });
}

export function uiClick(m: Mixer, o: SfxOpts = {}) {
  const at = o.at ?? m.now();
  noiseBurst(m, m.bus.sfx, at, { type: "highpass", f: 3800, peak: 0.08 * (o.vol ?? 1), a: 0.0005, rel: 0.01 });
}

// ───────── Motifs ─────────

/** A music-box note: sine body, slightly inharmonic tine, fast decay. Detuned a little (worn comb). */
export function musicBoxNote(m: Mixer, into: AudioNode, at: number, f: number, v: number, detuneCents = 0) {
  const parts: [number, number, number][] = [[1, 1, 1.8], [2.0, 0.28, 0.9], [3.02, 0.1, 0.5], [5.4, 0.06, 0.12]];
  for (const [k, a, d] of parts) {
    const s = m.osc("sine", f * k, detuneCents);
    const g = m.gain(0);
    s.connect(g).connect(into);
    m.env(g.gain, at, v * a, 0.002, 0, d);
    s.start(at);
    s.stop(at + d + 0.05);
  }
}

/** A soft, felt-hammer piano note. */
export function pianoNote(m: Mixer, into: AudioNode, at: number, f: number, v: number, dur = 2.5) {
  const lp = m.filter("lowpass", Math.min(5000, f * 6), 0.4);
  lp.connect(into);
  for (const [k, a, dt] of [[1, 1, -3], [1, 0.8, 4], [2, 0.3, 0], [3, 0.1, 2]] as const) {
    const s = m.osc(k === 1 ? "triangle" : "sine", f * k, dt);
    const g = m.gain(0);
    s.connect(g).connect(lp);
    m.env(g.gain, at, v * a * 0.6, 0.006, 0, dur / k);
    s.start(at);
    s.stop(at + dur / k + 0.1);
  }
}

/** Opening motif: five music-box notes rising in a minor mode, left unresolved. */
export function openingMotif(m: Mixer, o: SfxOpts = {}) {
  const at = o.at ?? m.now();
  const out = m.gain(o.vol ?? 1);
  out.connect(m.bus.music);
  const send = m.gain(0.7);
  out.connect(send).connect(m.bus.hall);
  [[74, 0], [77, 0.9], [76, 1.8], [81, 2.7], [80, 4.4]].forEach(([n, d], i) => musicBoxNote(m, out, at + d, mtof(n), 0.12, i === 4 ? -14 : (i % 2) * 6));
}
