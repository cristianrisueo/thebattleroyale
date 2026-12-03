// Audio core: the mixer graph every sound goes through, shared buffers and
// small synthesis helpers. Everything is procedural (no audio files) and works
// on any BaseAudioContext, so the same code runs live and in an
// OfflineAudioContext for measurement (src/audio/offline.ts).
//
//   music ─ duck ─┐
//   ambience ─ duck ┼─ master ─ limiter ─ out ─ destination
//   sfx ──────────┤
//   pa ───────────┘
//   (any) ─ reverb send ─ convolver ─ master

export type Rng = () => number;

/** mulberry32 from a string, same family as the portraits. */
export function rngFrom(seed: string): Rng {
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

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const dbToGain = (db: number) => Math.pow(10, db / 20);

export interface Buses {
  master: GainNode;
  music: GainNode;
  musicDuck: GainNode;
  amb: GainNode;
  ambDuck: GainNode;
  sfx: GainNode;
  pa: GainNode;
  /** Send into the shared room reverb. */
  verb: GainNode;
  /** Long, dark hall for the score and distant shots. */
  hall: GainNode;
  limiter: DynamicsCompressorNode;
  out: GainNode;
}

export class Mixer {
  readonly ctx: BaseAudioContext;
  readonly bus: Buses;
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
  readonly brown: AudioBuffer;
  /** Offline driver sets this; live mode reads the context clock. */
  virtualNow: number | null = null;
  private voices = 0;
  /** Max simultaneous SFX voices; extra one-shots are dropped (low priority first). */
  maxVoices = 18;

  constructor(ctx: BaseAudioContext, dest: AudioNode = ctx.destination) {
    this.ctx = ctx;
    const g = (v = 1) => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    };
    const master = g(0.8);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    const out = g(0.92);
    master.connect(limiter).connect(out).connect(dest);

    const music = g(0.55), musicDuck = g(1);
    const amb = g(0.5), ambDuck = g(1);
    const sfx = g(0.7);
    const pa = g(0.75);
    music.connect(musicDuck).connect(master);
    amb.connect(ambDuck).connect(master);
    sfx.connect(master);
    pa.connect(master);

    const verb = g(1);
    const room = ctx.createConvolver();
    room.buffer = this.impulse(1.6, 2.2, "room");
    const roomOut = g(0.5);
    verb.connect(room).connect(roomOut).connect(master);
    const hall = g(1);
    const hallVerb = ctx.createConvolver();
    hallVerb.buffer = this.impulse(4.2, 3.2, "hall");
    const hallTone = ctx.createBiquadFilter();
    hallTone.type = "lowpass";
    hallTone.frequency.value = 4200;
    const hallOut = g(0.55);
    hall.connect(hallVerb).connect(hallTone).connect(hallOut).connect(master);

    this.bus = { master, music, musicDuck, amb, ambDuck, sfx, pa, verb, hall, limiter, out };
    this.white = this.noise("white", 4);
    this.pink = this.noise("pink", 6);
    this.brown = this.noise("brown", 8);
  }

  now(): number {
    return this.virtualNow ?? this.ctx.currentTime;
  }

  /** Stereo exponential-decay impulse response, darker toward the tail. */
  private impulse(seconds: number, decay: number, seed: string): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const n = Math.floor(seconds * sr);
    const buf = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const r = rngFrom(`${seed}:${c}`);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const k = Math.min(0.85, 0.2 + t * 0.35); // more smoothing later = darker tail
        lp = lp * k + (r() * 2 - 1) * (1 - k);
        const pre = t < 0.012 ? t / 0.012 : 1;
        d[i] = lp * pre * Math.pow(1 - t / seconds, decay) * 2.4;
      }
    }
    return buf;
  }

  private noise(kind: "white" | "pink" | "brown", seconds: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const n = Math.floor(seconds * sr);
    const buf = this.ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const r = rngFrom(`noise:${kind}`);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      if (kind === "white") d[i] = w * 0.5;
      else if (kind === "pink") {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
    }
    // remove DC so looped noise never adds offset
    let mean = 0;
    for (let i = 0; i < n; i++) mean += d[i];
    mean /= n;
    for (let i = 0; i < n; i++) d[i] -= mean;
    return buf;
  }

  // ───────── helpers ─────────

  gain(v = 0): GainNode {
    const n = this.ctx.createGain();
    n.gain.value = v;
    return n;
  }

  filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  panner(pan: number): StereoPannerNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    return p;
  }

  noiseSource(buf: AudioBuffer, loop = true, offset = 0): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = loop;
    if (offset) s.loopStart = 0;
    return s;
  }

  osc(type: OscillatorType, freq: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    return o;
  }

  /** Reserve an SFX voice for `dur` seconds; false when the cap is reached. */
  voice(dur: number, priority = 1): boolean {
    const cap = priority >= 2 ? this.maxVoices + 4 : this.maxVoices;
    if (this.voices >= cap) return false;
    this.voices++;
    const done = () => (this.voices = Math.max(0, this.voices - 1));
    if (this.virtualNow !== null) {
      // offline: release by schedule time, not wall time
      const end = this.now() + dur;
      this.pendingRelease.push({ end, done });
    } else setTimeout(done, dur * 1000 + 30);
    return true;
  }
  private pendingRelease: { end: number; done: () => void }[] = [];
  /** Offline driver: release voices whose time has passed. */
  releaseUntil(t: number) {
    this.pendingRelease = this.pendingRelease.filter((v) => {
      if (v.end <= t) {
        v.done();
        return false;
      }
      return true;
    });
  }

  /** Attack-hold-release envelope on a param (linear in, exponential out). */
  env(p: AudioParam, at: number, peak: number, a: number, hold: number, rel: number, floor = 0.0001) {
    p.cancelScheduledValues(at);
    p.setValueAtTime(floor, at);
    p.linearRampToValueAtTime(peak, at + a);
    if (hold > 0) p.setValueAtTime(peak, at + a + hold);
    p.exponentialRampToValueAtTime(floor, at + a + hold + rel);
  }

  /** Smoothly move a param toward a value (time constant tau seconds). */
  glide(p: AudioParam, v: number, at: number, tau: number) {
    p.cancelScheduledValues(at);
    p.setTargetAtTime(v, at, Math.max(0.001, tau));
  }
}

/** Soft-clip curve for gentle saturation (tape/loudspeaker character). */
export function saturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return c;
}
