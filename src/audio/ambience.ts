// Island ambience: wind, surf, cicadas that follow the day/night clock and a
// faint loudspeaker hiss. Continuous beds are noise through moving filters;
// the "events" (gusts, waves, cicada phrases) are scheduled ahead by tick()
// with seeded randomness, so nothing repeats on a fixed cycle.

import { Mixer, rngFrom, type Rng } from "./core";

export class Ambience {
  private m: Mixer;
  private r: Rng;
  private windF!: BiquadFilterNode;
  private windG!: GainNode;
  private windPan!: StereoPannerNode;
  private hissG!: GainNode;
  private nextGust = 0;
  private nextWave: number[] = [0, 0];
  private nextCicada = 0;
  private started = false;
  private sources: AudioScheduledSourceNode[] = [];
  /** 0..1 day fraction (hour / 24). */
  dayFrac = 0.33;
  /** Overall level 0..1 (fades in/out). */
  private out: GainNode;

  constructor(m: Mixer, seed = "island") {
    this.m = m;
    this.r = rngFrom(`amb:${seed}`);
    this.out = m.gain(0);
    this.out.connect(m.bus.amb);
  }

  start(at = this.m.now(), fadeIn = 3) {
    if (this.started) return;
    this.started = true;
    const m = this.m;
    // wind bed: brown noise, moving band-pass, slow pan
    const w = m.noiseSource(m.brown);
    this.windF = m.filter("bandpass", 420, 0.6);
    this.windG = m.gain(0.5);
    this.windPan = m.panner(0);
    w.connect(this.windF).connect(this.windG).connect(this.windPan).connect(this.out);
    w.start(at);
    // low rumble of the sea, constant, very low in the mix
    const sea = m.noiseSource(m.brown);
    const seaF = m.filter("lowpass", 260, 0.5);
    const seaG = m.gain(0.35);
    sea.connect(seaF).connect(seaG).connect(this.out);
    sea.start(at, 2.1);
    // loudspeaker hiss (it never quite goes away on this island)
    const h = m.noiseSource(m.white);
    const hf = m.filter("highpass", 4200, 0.7);
    this.hissG = m.gain(0.012);
    const hp = m.panner(0.25);
    h.connect(hf).connect(this.hissG).connect(hp).connect(this.out);
    h.start(at, 1.3);
    this.sources.push(w, sea, h);
    this.out.gain.setValueAtTime(0.0001, at);
    this.out.gain.exponentialRampToValueAtTime(1, at + fadeIn);
    this.nextGust = this.nextWave[0] = at;
    this.nextWave[1] = at + 3.5;
    this.nextCicada = at + 1;
  }

  /** Fade the whole ambience to a level (0..1). */
  level(v: number, tau = 1.5, at = this.m.now()) {
    this.m.glide(this.out.gain, Math.max(0.0001, v), at, tau);
  }

  /** Louder hiss while the PA is live. */
  paLive(on: boolean, at = this.m.now()) {
    if (this.hissG) this.m.glide(this.hissG.gain, on ? 0.04 : 0.012, at, on ? 0.05 : 0.6);
  }

  stop(at = this.m.now()) {
    for (const s of this.sources) {
      try {
        s.stop(at + 0.1);
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.started = false;
  }

  /** Cicada density for the time of day: dense at dusk, moderate by day, thin at night. */
  cicadaDensity(f = this.dayFrac): number {
    const h = (f % 1) * 24;
    if (h >= 17 && h < 19.5) return 1; // dusk chorus
    if (h >= 19.5 && h < 21) return 1 - (h - 19.5) / 1.5 * 0.8;
    if (h >= 21 || h < 4.5) return 0.12; // night: a few stragglers
    if (h >= 4.5 && h < 6.5) return 0.12 + (h - 4.5) / 2 * 0.5;
    return 0.6; // day
  }

  /** Schedule ambience events up to `until`. Call every ~100 ms live, or in steps offline. */
  tick(now: number, until = now + 0.6) {
    if (!this.started) return;
    const r = this.r;
    // gusts: move the wind filter, level and pan to new random targets
    while (this.nextGust < until) {
      const t = this.nextGust;
      const dur = 2.5 + r() * 5;
      const strong = r() < 0.25;
      this.windF.frequency.setTargetAtTime(280 + r() * (strong ? 900 : 420), t, dur / 3);
      this.windG.gain.setTargetAtTime((strong ? 0.75 : 0.35) + r() * 0.25, t, dur / 3);
      this.windPan.pan.setTargetAtTime((r() - 0.5) * 1.2, t, dur / 2);
      this.nextGust = t + dur;
    }
    // surf: two independent wave voices, panned apart
    for (let v = 0; v < 2; v++) {
      while (this.nextWave[v] < until) {
        const t = this.nextWave[v];
        this.wave(t, (v === 0 ? -0.55 : 0.5) + (r() - 0.5) * 0.3, 0.6 + r() * 0.5);
        this.nextWave[v] = t + 6 + r() * 6;
      }
    }
    // cicadas: phrases from random positions; how often depends on the hour
    const d = this.cicadaDensity();
    while (this.nextCicada < until) {
      const t = this.nextCicada;
      if (r() < 0.35 + d * 0.65) this.cicada(t, (r() - 0.5) * 1.8, 0.3 + d * 0.7, r);
      this.nextCicada = t + (d > 0.8 ? 0.6 + r() * 1.4 : d > 0.4 ? 1.5 + r() * 3 : 5 + r() * 9);
    }
  }

  private wave(at: number, pan: number, size: number) {
    const m = this.m;
    const src = m.noiseSource(m.pink);
    const lp = m.filter("lowpass", 400, 0.5);
    const g = m.gain(0);
    const p = m.panner(pan);
    src.connect(lp).connect(g).connect(p).connect(this.out);
    const rise = 2 + size, crash = 0.5, recede = 3.5 + size * 2;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.32 * size, at + rise);
    g.gain.exponentialRampToValueAtTime(0.5 * size, at + rise + crash);
    g.gain.exponentialRampToValueAtTime(0.0001, at + rise + crash + recede);
    lp.frequency.setValueAtTime(380, at);
    lp.frequency.exponentialRampToValueAtTime(900 + size * 1200, at + rise + crash);
    lp.frequency.exponentialRampToValueAtTime(320, at + rise + crash + recede);
    src.start(at, (at * 1.7) % 5);
    src.stop(at + rise + crash + recede + 0.1);
  }

  private cicada(at: number, pan: number, v: number, r: Rng) {
    const m = this.m;
    const src = m.noiseSource(m.white);
    const bp = m.filter("bandpass", 4300 + r() * 1800, 9);
    const am = m.gain(0);
    // the buzz: fast amplitude modulation (tymbal clicks)
    const lfo = m.osc("square", 38 + r() * 30);
    const lfoG = m.gain(0.5);
    lfo.connect(lfoG).connect(am.gain);
    am.gain.value = 0.5;
    const g = m.gain(0);
    const p = m.panner(pan);
    src.connect(bp).connect(am).connect(g).connect(p).connect(this.out);
    const len = 2.5 + r() * 6;
    const peak = 0.05 * v * (0.6 + r() * 0.6);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + len * 0.35);
    g.gain.setValueAtTime(peak, at + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.start(at, (at * 3.1) % 3);
    lfo.start(at);
    src.stop(at + len + 0.05);
    lfo.stop(at + len + 0.05);
  }
}
