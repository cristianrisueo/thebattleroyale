// The generative, adaptive score. One goal: anxiety.
//
// Layers: a sub drone, detuned pads moving through minor/modal clusters, a
// sparse worn music box and felt piano in a long hall, felt percussion, a
// heartbeat that quickens as the class thins, a Shepard glissando under zone
// countdowns, a clock tick in the final minute. Silence is used on purpose:
// phrases end in long rests and the pads sometimes drop out entirely.
//
// Seven states crossfade into each other. Everything is drawn from a seeded
// random stream (root, chord order, phrase shapes, rest lengths), so two
// matches never sound the same and nothing loops on a fixed cycle.

import { Mixer, mtof, rngFrom, saturationCurve, type Rng } from "./core";
import { musicBoxNote, pianoNote } from "./sfx";

export type MusicState = "silent" | "departure" | "early" | "mid" | "late" | "final" | "winner" | "none";
export const MUSIC_STATES: MusicState[] = ["departure", "early", "mid", "late", "final", "winner", "none"];

interface StateMix {
  drone: number;
  pad: number;
  cutoff: number;
  /** Probability a piano phrase starts at each opportunity. */
  piano: number;
  perc: number;
  heart: number;
  /** 0 = open modal chords … 1 = clusters, tritones. */
  dissonance: number;
  tick: boolean;
}

const MIX: Record<MusicState, StateMix> = {
  silent: { drone: 0, pad: 0, cutoff: 400, piano: 0, perc: 0, heart: 0, dissonance: 0, tick: false },
  departure: { drone: 0.5, pad: 0.22, cutoff: 520, piano: 0.55, perc: 0, heart: 0, dissonance: 0.1, tick: false },
  early: { drone: 0.55, pad: 0.34, cutoff: 700, piano: 0.4, perc: 0.08, heart: 0, dissonance: 0.25, tick: false },
  mid: { drone: 0.62, pad: 0.42, cutoff: 950, piano: 0.32, perc: 0.2, heart: 0.5, dissonance: 0.45, tick: false },
  late: { drone: 0.72, pad: 0.5, cutoff: 1300, piano: 0.2, perc: 0.32, heart: 0.8, dissonance: 0.75, tick: false },
  final: { drone: 0.8, pad: 0.38, cutoff: 1700, piano: 0.06, perc: 0.12, heart: 1, dissonance: 1, tick: true },
  winner: { drone: 0, pad: 0.2, cutoff: 600, piano: 0, perc: 0, heart: 0, dissonance: 0, tick: false },
  none: { drone: 0.4, pad: 0, cutoff: 200, piano: 0, perc: 0, heart: 0, dissonance: 1, tick: false },
};

// Four-voice chord shapes in semitones above the pad root.
const CALM = [[0, 7, 12, 15], [0, 8, 12, 15], [-2, 5, 10, 15], [0, 3, 7, 14], [-4, 3, 8, 12], [0, 5, 10, 15]];
const TENSE = [[0, 1, 7, 12], [0, 6, 13, 15], [-1, 0, 7, 11], [0, 3, 6, 13], [-2, -1, 5, 8], [0, 1, 6, 10]];
// Melodic scale (aeolian with a phrygian b2 available).
const SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 13, 15, 17, 19, 20, 22, 24];

export class Score {
  private m: Mixer;
  private r: Rng;
  private root: number;
  state: MusicState = "silent";
  private mix: StateMix = MIX.silent;
  /** 0 calm … 1 maximum tension (set by the director from the class size). */
  intensity = 0;
  /** Shepard glissando level 0..1 (zone countdown). */
  shepard = 0;
  /** Seconds left in the match when ticking (final minute). */
  secondsLeft = 60;

  private out: GainNode;
  private droneG: GainNode;
  private padG: GainNode;
  private padF: BiquadFilterNode;
  private padVoices: { oscs: OscillatorNode[]; note: number }[] = [];
  private shepG: GainNode;
  private shepOsc: { o: OscillatorNode; g: GainNode }[] = [];
  private shepPhase = 0;
  private lastTick = 0;
  private sources: AudioScheduledSourceNode[] = [];
  private started = false;

  private nextChord = 0;
  private nextPhrase = 0;
  private nextPerc = 0;
  private nextBeat = 0;
  private nextClock = 0;
  private nextBreath = 0;
  private clockFlip = false;

  constructor(m: Mixer, seed: string) {
    this.m = m;
    this.r = rngFrom(`score:${seed}`);
    this.root = [38, 37, 39, 40, 36][Math.floor(this.r() * 5)];
    this.out = m.gain(1);
    this.out.connect(m.bus.music);
    const send = m.gain(0.45);
    this.out.connect(send).connect(m.bus.hall);
    this.droneG = m.gain(0);
    this.padG = m.gain(0);
    this.padF = m.filter("lowpass", 500, 1.1);
    this.shepG = m.gain(0);
    this.padF.connect(this.padG).connect(this.out);
    this.droneG.connect(this.out);
    this.shepG.connect(this.out);
  }

  start(at = this.m.now()) {
    if (this.started) return;
    this.started = true;
    const m = this.m;
    // drone: root, sub octave, a faint fifth; saturated for harmonics on small speakers
    const sat = m.ctx.createWaveShaper();
    sat.curve = saturationCurve(2.2);
    const dlp = m.filter("lowpass", 420, 0.6);
    sat.connect(dlp).connect(this.droneG);
    for (const [n, v, type] of [[this.root, 0.5, "sine"], [this.root - 12, 0.35, "sine"], [this.root + 7, 0.06, "triangle"]] as const) {
      const o = m.osc(type, mtof(n));
      const g = m.gain(v);
      o.connect(g).connect(sat);
      o.start(at);
      this.sources.push(o);
    }
    // slow tremor on the drone
    const trem = m.osc("sine", 0.11);
    const tg = m.gain(0.15);
    trem.connect(tg).connect(this.droneG.gain);
    trem.start(at);
    this.sources.push(trem);
    // pads: four voices of two detuned saws
    const chord = CALM[0];
    for (let v = 0; v < 4; v++) {
      const note = this.root + 12 + chord[v];
      const oscs = [-9, 8].map((d) => {
        const o = m.osc("sawtooth", mtof(note), d + (this.r() - 0.5) * 4);
        const g = m.gain(0.09);
        o.connect(g).connect(this.padF);
        o.start(at);
        this.sources.push(o);
        return o;
      });
      this.padVoices.push({ oscs, note });
    }
    // filter sweep LFO on the pads
    const sweep = m.osc("sine", 0.037 + this.r() * 0.02);
    const sg = m.gain(220);
    sweep.connect(sg).connect(this.padF.frequency);
    sweep.start(at);
    this.sources.push(sweep);
    // Shepard partials
    for (let i = 0; i < 7; i++) {
      const o = m.osc("sine", 55);
      const g = m.gain(0);
      o.connect(g).connect(this.shepG);
      o.start(at);
      this.sources.push(o);
      this.shepOsc.push({ o, g });
    }
    this.nextChord = at + 2;
    this.nextPhrase = at + 3;
    this.nextPerc = at + 6;
    this.nextBeat = at + 1;
    this.nextClock = at;
    this.nextBreath = at + 40 + this.r() * 30;
    this.lastTick = at;
  }

  stop(at = this.m.now()) {
    for (const s of this.sources) {
      try {
        s.stop(at + 0.1);
      } catch {
        /* stopped */
      }
    }
    this.sources = [];
    this.started = false;
  }

  /** Crossfade to a state. */
  setState(s: MusicState, at = this.m.now()) {
    if (s === this.state) return;
    const prev = this.state;
    this.state = s;
    this.mix = MIX[s];
    const m = this.m;
    const tau = s === "none" ? 6 : s === "winner" ? 2.2 : prev === "silent" ? 2 : 2.5;
    m.glide(this.droneG.gain, this.mix.drone * 0.5, at, tau);
    m.glide(this.padG.gain, this.mix.pad, at, tau);
    m.glide(this.padF.frequency, this.mix.cutoff, at, tau * 1.5);
    if (s === "winner") this.winnerPhrase(at + 2.5);
    if (s === "none") this.noSurvivors(at);
    if (s === "late" || s === "final") this.nextChord = Math.min(this.nextChord, at + 0.5);
  }

  /** Schedule music up to `until`. */
  tick(now: number, until = now + 0.6) {
    if (!this.started) return;
    const r = this.r, mix = this.mix;
    const active = this.state !== "silent" && this.state !== "winner" && this.state !== "none";

    // pad chord changes (voice-led: each voice glides to the nearest chord tone)
    while (this.nextChord < until) {
      const t = this.nextChord;
      if (active) {
        const tense = r() < mix.dissonance * (0.6 + this.intensity * 0.4);
        const pool = tense ? TENSE : CALM;
        const chord = pool[Math.floor(r() * pool.length)];
        const base = this.root + 12 + (r() < 0.2 ? -2 : 0);
        const targets = chord.map((c) => base + c);
        this.padVoices.forEach((v, i) => {
          const tgt = targets[i];
          v.note = tgt;
          v.oscs.forEach((o) => o.frequency.setTargetAtTime(mtof(tgt), t, 1.4 + r() * 1.2));
        });
      }
      this.nextChord = t + (this.state === "final" ? 4 + r() * 4 : 9 + r() * 10);
    }

    // breaths of silence: the pads drop out for a few seconds
    while (this.nextBreath < until) {
      const t = this.nextBreath;
      if (active && this.state !== "departure") {
        const len = 3 + r() * 5;
        this.padG.gain.setTargetAtTime(0.02, t, 0.8);
        this.padG.gain.setTargetAtTime(mix.pad, t + len, 1.5);
      }
      this.nextBreath = t + 35 + r() * 40;
    }

    // music box / felt piano phrases, then a long rest
    while (this.nextPhrase < until) {
      const t = this.nextPhrase;
      let len = 0;
      if (active && r() < mix.piano) len = this.phrase(t);
      this.nextPhrase = t + len + 4 + r() * (this.state === "late" ? 6 : 12);
    }

    // felt percussion: a soft low thump, irregular
    while (this.nextPerc < until) {
      const t = this.nextPerc;
      if (active && r() < mix.perc) {
        this.felt(t, 0.2 + r() * 0.15);
        if (r() < 0.4) this.felt(t + 0.32 + r() * 0.2, 0.12);
      }
      this.nextPerc = t + 1.6 + r() * 3.5;
    }

    // heartbeat: 50 → 112 bpm as the class thins
    while (this.nextBeat < until) {
      const t = this.nextBeat;
      const bpm = 50 + this.intensity * 62;
      const v = mix.heart * (0.5 + this.intensity * 0.5);
      if (active && v > 0.02) {
        this.beat(t, 0.32 * v);
        this.beat(t + 0.24 - this.intensity * 0.06, 0.2 * v);
      }
      this.nextBeat = t + 60 / bpm;
    }

    // clock in the final minute: once a second, twice in the last ten
    while (this.nextClock < until) {
      const t = this.nextClock;
      if (mix.tick) this.clock(t, this.clockFlip = !this.clockFlip);
      this.nextClock = t + (mix.tick && this.secondsLeft <= 10 ? 0.5 : 1);
    }

    // Shepard glissando: endless rise under zone countdowns
    this.shepardUpdate(now, until);
  }

  private phrase(at: number): number {
    const m = this.m, r = this.r;
    const n = 2 + Math.floor(r() * 4);
    const boxy = this.state === "departure" || this.state === "early" ? r() < 0.75 : r() < 0.35;
    let idx = 7 + Math.floor(r() * 5);
    let t = at;
    for (let i = 0; i < n; i++) {
      const step = [-2, -1, -1, 1, 1, 2, 3][Math.floor(r() * 7)];
      idx = Math.max(0, Math.min(SCALE.length - 1, idx + step));
      const note = this.root + 24 + SCALE[idx] + (boxy ? 12 : 0);
      if (boxy) musicBoxNote(m, this.out, t, mtof(note), 0.07 + r() * 0.03, (r() - 0.5) * 18);
      else pianoNote(m, this.out, t, mtof(note), 0.09 + r() * 0.04, 3.2);
      t += 0.45 + r() * 1.1;
    }
    return t - at;
  }

  private felt(at: number, v: number) {
    const m = this.m;
    const o = m.osc("sine", 90);
    const g = m.gain(0);
    o.connect(g).connect(this.out);
    o.frequency.setValueAtTime(92, at);
    o.frequency.exponentialRampToValueAtTime(46, at + 0.3);
    m.env(g.gain, at, v, 0.006, 0, 0.36);
    o.start(at);
    o.stop(at + 0.45);
    const n = m.noiseSource(m.pink);
    const f = m.filter("lowpass", 700, 0.6);
    const ng = m.gain(0);
    n.connect(f).connect(ng).connect(this.out);
    m.env(ng.gain, at, v * 0.25, 0.003, 0, 0.08);
    n.start(at, (at * 1.3) % 4);
    n.stop(at + 0.15);
  }

  private beat(at: number, v: number) {
    const m = this.m;
    const o = m.osc("sine", 62);
    const g = m.gain(0);
    const lp = m.filter("lowpass", 160, 0.7);
    o.connect(lp).connect(g).connect(this.out);
    o.frequency.setValueAtTime(64, at);
    o.frequency.exponentialRampToValueAtTime(38, at + 0.16);
    m.env(g.gain, at, v, 0.01, 0.02, 0.17);
    o.start(at);
    o.stop(at + 0.25);
  }

  private clock(at: number, tock: boolean) {
    const m = this.m;
    const n = m.noiseSource(m.white);
    const bp = m.filter("bandpass", tock ? 2400 : 3100, 5);
    const g = m.gain(0);
    n.connect(bp).connect(g).connect(this.out);
    m.env(g.gain, at, 0.16, 0.0008, 0, 0.03);
    n.start(at, (at * 0.7) % 3);
    n.stop(at + 0.06);
    const s = m.osc("sine", tock ? 1500 : 1800);
    const sg = m.gain(0);
    s.connect(sg).connect(this.out);
    m.env(sg.gain, at, 0.025, 0.001, 0, 0.04);
    s.start(at);
    s.stop(at + 0.06);
  }

  private shepardUpdate(now: number, until: number) {
    const N = this.shepOsc.length;
    const level = this.state === "winner" || this.state === "none" || this.state === "silent" ? 0 : this.shepard;
    this.shepG.gain.setTargetAtTime(level * 0.11, now, 0.8);
    if (level <= 0.001 && this.shepPhase === 0) return;
    const dt = Math.max(0, until - this.lastTick);
    this.lastTick = until;
    this.shepPhase = (this.shepPhase + dt / (9 - this.intensity * 3)) % 1;
    const sigma = N / 5;
    for (let i = 0; i < N; i++) {
      const p = (i + this.shepPhase) % N;
      const f = 48 * Math.pow(2, p);
      const a = Math.exp(-Math.pow(p - N / 2, 2) / (2 * sigma * sigma));
      const { o, g } = this.shepOsc[i];
      // a partial that wraps from the top back to the bottom is silent there, so the jump is inaudible
      if (p < 0.05) o.frequency.setValueAtTime(f, now);
      else o.frequency.setTargetAtTime(f, now, 0.05);
      g.gain.setTargetAtTime(a * 0.3, now, 0.1);
    }
  }

  /** An unresolved, melancholic phrase: falls toward the second degree and stops there. */
  private winnerPhrase(at: number) {
    const m = this.m, r = this.r;
    const base = this.root + 24;
    const line = [[15, 0], [14, 1.3], [12, 2.4], [10, 3.8], [8, 5.6], [7, 6.9], [2, 9.4]];
    line.forEach(([s, d], i) => pianoNote(m, this.out, at + d + (r() - 0.5) * 0.08, mtof(base + s), i === line.length - 1 ? 0.12 : 0.1, 4.5));
    // bass under it: root, then the minor sixth (never home)
    pianoNote(m, this.out, at, mtof(this.root), 0.1, 6);
    pianoNote(m, this.out, at + 5.6, mtof(this.root + 8 - 12), 0.09, 7);
    // pads hold a suspended chord with no third, then fade out over the end screen
    this.padVoices.forEach((v, i) => {
      const tgt = this.root + 12 + [0, 2, 7, 14][i];
      v.oscs.forEach((o) => o.frequency.setTargetAtTime(mtof(tgt), at, 2));
    });
    this.padG.gain.setTargetAtTime(0.0001, at + 10, 5);
  }

  /** No survivors: a long decay. The pads close, a low cluster swells and fades to silence. */
  private noSurvivors(at: number) {
    const m = this.m;
    this.padF.frequency.cancelScheduledValues(at);
    this.padF.frequency.setTargetAtTime(110, at, 5);
    this.padG.gain.setTargetAtTime(0.0001, at + 4, 5);
    this.droneG.gain.setTargetAtTime(0.0001, at + 12, 5);
    for (const [n, d] of [[this.root - 12, 0], [this.root - 11, 0.4], [this.root - 6, 0.9]] as const) pianoNote(m, this.out, at + d, mtof(n), 0.14, 9);
    const s = m.osc("sine", mtof(this.root + 36));
    const s2 = m.osc("sine", mtof(this.root + 37));
    const g = m.gain(0);
    s.connect(g);
    s2.connect(g);
    g.connect(this.out);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.03, at + 6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 22);
    s.start(at);
    s2.start(at);
    s.stop(at + 22.1);
    s2.stop(at + 22.1);
  }
}
