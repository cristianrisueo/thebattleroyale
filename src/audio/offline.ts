// A scripted 60 s "match arc" through every music state with ambience and a
// sprinkle of every SFX, rendered offline for measurement (peak, RMS, DC,
// runaway feedback in the tail) or played live in /playground.

import { Ambience } from "./ambience";
import { Mixer } from "./core";
import { landingMotif } from "./motif";
import { Score, type MusicState } from "./score";
import * as fx from "./sfx";

export interface ArcCue {
  t: number;
  label: string;
  run: (m: Mixer, score: Score, amb: Ambience) => void;
}

const state = (s: MusicState, intensity: number): ArcCue["run"] => (_m, score) => {
  score.intensity = intensity;
  score.setState(s);
};

function pa(m: Mixer, amb: Ambience, text: number) {
  const t0 = m.now();
  const typing = text * 0.022;
  m.glide(m.bus.musicDuck.gain, 0.32, t0, 0.12);
  m.glide(m.bus.ambDuck.gain, 0.45, t0, 0.12);
  amb.paLive(true, t0);
  fx.paStatic(m, { at: t0, dur: 1.1 });
  fx.paChime(m, { at: t0 + 0.12, vol: 0.9 });
  for (let i = 0; i < text; i += 2) fx.typeTick(m, { at: t0 + i * 0.022, vol: 0.75 });
  fx.paStatic(m, { at: t0 + typing + 0.4, dur: 0.6, vol: 0.7 });
  fx.paChime(m, { at: t0 + typing + 0.7, reverse: true, vol: 0.75 });
  const end = t0 + typing + 4.6;
  m.bus.musicDuck.gain.setTargetAtTime(1, end, 0.8);
  m.bus.ambDuck.gain.setTargetAtTime(1, end, 0.8);
  amb.paLive(false, end);
}

/** The arc. `ending` chooses the last state. Times in seconds. */
export function arcCues(ending: "winner" | "none" = "winner"): ArcCue[] {
  return [
    { t: 0, label: "opening motif · departure", run: (m, s) => (fx.openingMotif(m), state("departure", 0)(m, s, null as never)) },
    { t: 1, label: "dusk", run: (_m, _s, a) => (a.dayFrac = 0.74) },
    { t: 8, label: "early", run: state("early", 0.1) },
    { t: 10, label: "pistol (west)", run: (m) => fx.pistol(m, { pan: -0.7, dist: 0.6 }) },
    { t: 12.5, label: "PA announcement", run: (m, _s, a) => pa(m, a, 160) },
    { t: 19, label: "mid", run: state("mid", 0.35) },
    { t: 20, label: "zone alert", run: (m) => fx.zoneAlert(m) },
    { t: 20.5, label: "shepard on", run: (_m, s) => (s.shepard = 0.4) },
    { t: 22, label: "SMG burst (east)", run: (m) => fx.smgBurst(m, { pan: 0.6, dist: 0.55 }) },
    { t: 23, label: "melee", run: (m) => (fx.meleeSwish(m, { pan: -0.2, dist: 0.4 }), fx.meleeImpact(m, { pan: -0.2, dist: 0.4, at: m.now() + 0.12 })) },
    { t: 24, label: "death sting", run: (m) => fx.deathSting(m, { pan: -0.2 }) },
    { t: 25, label: "shepard rising", run: (_m, s) => (s.shepard = 1) },
    { t: 28, label: "zone active · collar detonation", run: (m, s) => (fx.zoneActivate(m), fx.collarDetonation(m, { pan: 0.3, at: m.now() + 0.4 }), (s.shepard = 0)) },
    { t: 30, label: "night", run: (_m, _s, a) => (a.dayFrac = 0.95) },
    { t: 31, label: "late", run: state("late", 0.75) },
    { t: 32, label: "crossbow", run: (m) => fx.crossbow(m, { pan: 0.2, dist: 0.5 }) },
    { t: 33, label: "shotgun", run: (m) => fx.shotgun(m, { pan: -0.4, dist: 0.5 }) },
    { t: 34, label: "thrown", run: (m) => fx.thrownWhoosh(m, { pan: 0.5, dist: 0.45 }) },
    { t: 36, label: "betrayal", run: (m) => fx.betrayalSting(m) },
    { t: 38, label: "collar beeps", run: (m) => [0, 0.64, 1.28, 1.92].forEach((d) => fx.collarBeep(m, { at: m.now() + d })) },
    { t: 41, label: "final minute (ticking)", run: (m, s) => ((s.secondsLeft = 20), state("final", 0.95)(m, s, null as never)) },
    { t: 44, label: "simultaneous deaths", run: (m) => (fx.collarDetonation(m, { pan: -0.5 }), fx.collarDetonation(m, { pan: 0.4, at: m.now() + 0.08 }), fx.deathSting(m)) },
    { t: 47, label: "last ten seconds", run: (_m, s) => (s.secondsLeft = 8) },
    { t: 50, label: ending === "winner" ? "winner" : "no survivors", run: state(ending, 1) },
    { t: 51, label: "UI: paper · stamp · click", run: (m) => (fx.paperSlide(m), fx.stampThump(m, { at: m.now() + 0.5 }), fx.uiClick(m, { at: m.now() + 0.9 })) },
  ];
}

export interface AudioReport {
  seconds: number;
  sampleRate: number;
  peakDb: number;
  rmsDb: number;
  maxShortRmsDb: number;
  dcOffset: [number, number];
  nans: number;
  tailRmsDb: number;
  tailDecays: boolean;
}

const db = (v: number) => (v <= 0 ? -Infinity : 20 * Math.log10(v));

/** Render the arc offline and measure it. Browser only (OfflineAudioContext). */
export async function renderArc(seconds = 60, ending: "winner" | "none" = "winner", sampleRate = 44100): Promise<{ report: AudioReport; buffer: AudioBuffer }> {
  const tail = 6;
  const total = seconds + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);
  const m = new Mixer(ctx);
  m.virtualNow = 0;
  m.bus.master.gain.value = 0.6 * 0.6 * 1.25; // the default volume (0.6, squared curve)
  const amb = new Ambience(m, "offline");
  const score = new Score(m, "OFFLINE-ARC");
  amb.start(0, 3);
  score.start(0);
  const cues = arcCues(ending);
  let ci = 0;
  for (let t = 0; t < seconds; t += 0.1) {
    m.virtualNow = t;
    m.releaseUntil(t);
    while (ci < cues.length && cues[ci].t <= t + 1e-6) cues[ci++].run(m, score, amb);
    score.tick(t, t + 0.6);
    amb.tick(t, t + 0.6);
  }
  // stop every source; anything still sounding in the tail would be feedback
  m.virtualNow = seconds;
  score.stop(seconds);
  amb.stop(seconds);
  const buffer = await ctx.startRendering();
  const sr = buffer.sampleRate;
  const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
  const end = Math.floor(seconds * sr);
  let peak = 0, sum = 0, nans = 0, dcL = 0, dcR = 0, maxShort = 0;
  const win = Math.floor(0.4 * sr);
  let wsum = 0;
  for (let i = 0; i < end; i++) {
    const a = L[i], b = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      nans++;
      continue;
    }
    peak = Math.max(peak, Math.abs(a), Math.abs(b));
    const e = (a * a + b * b) / 2;
    sum += e;
    wsum += e;
    dcL += a;
    dcR += b;
    if (i % win === win - 1) {
      maxShort = Math.max(maxShort, Math.sqrt(wsum / win));
      wsum = 0;
    }
  }
  let tsum = 0;
  const tailStart = Math.floor((seconds + tail - 1) * sr);
  for (let i = tailStart; i < L.length; i++) tsum += (L[i] * L[i] + R[i] * R[i]) / 2;
  const tailRms = Math.sqrt(tsum / Math.max(1, L.length - tailStart));
  const report: AudioReport = {
    seconds,
    sampleRate: sr,
    peakDb: db(peak),
    rmsDb: db(Math.sqrt(sum / end)),
    maxShortRmsDb: db(maxShort),
    dcOffset: [dcL / end, dcR / end],
    nans,
    tailRmsDb: db(tailRms),
    tailDecays: tailRms < 0.001,
  };
  return { report, buffer };
}

export interface MotifReport {
  peakDb: number;
  /** RMS over the audible part. */
  rmsDb: number;
  /** Seconds from the start until the last sample above −60 dBFS. */
  audibleSeconds: number;
  dcOffset: [number, number];
  nans: number;
  tailDecays: boolean;
}

/** Render the landing motif alone at the default volume and measure it. Browser only. */
export async function renderLandingMotif(sampleRate = 44100): Promise<{ report: MotifReport; buffer: AudioBuffer }> {
  const total = 6;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);
  const m = new Mixer(ctx);
  m.virtualNow = 0;
  m.bus.master.gain.value = 0.6 * 0.6 * 1.25; // the default volume (0.6, squared curve), as in renderArc
  landingMotif(m, { at: 0 });
  const buffer = await ctx.startRendering();
  const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
  let peak = 0, nans = 0, dcL = 0, dcR = 0, last = 0;
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      nans++;
      continue;
    }
    const x = Math.max(Math.abs(a), Math.abs(b));
    peak = Math.max(peak, x);
    if (x > 0.001) last = i;
    dcL += a;
    dcR += b;
  }
  let sum = 0;
  for (let i = 0; i <= last; i++) sum += (L[i] * L[i] + R[i] * R[i]) / 2;
  let tsum = 0;
  const tailStart = Math.floor((total - 1) * buffer.sampleRate);
  for (let i = tailStart; i < L.length; i++) tsum += (L[i] * L[i] + R[i] * R[i]) / 2;
  const report: MotifReport = {
    peakDb: db(peak),
    rmsDb: db(Math.sqrt(sum / Math.max(1, last + 1))),
    audibleSeconds: last / buffer.sampleRate,
    dcOffset: [dcL / L.length, dcR / L.length],
    nans,
    tailDecays: Math.sqrt(tsum / Math.max(1, L.length - tailStart)) < 0.001,
  };
  return { report, buffer };
}

/** 16-bit PCM WAV bytes for listening to an offline render. */
export function toWav(buf: AudioBuffer): Uint8Array {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  out.setUint32(4, 36 + n * ch * 2, true);
  w(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, sr, true);
  out.setUint32(28, sr * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  w(36, "data");
  out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  return new Uint8Array(out.buffer);
}
