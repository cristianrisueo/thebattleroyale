// The live audio engine: one AudioContext for the page, created on the first
// BEGIN / WATCH click, or on the landing's first gesture for its motif
// (browsers only allow audio after a gesture). Owns the
// mixer, the ambience and the score, the user's sound settings (localStorage),
// ducking for the PA, and fading on tab visibility changes.

import { Ambience } from "./ambience";
import { Mixer } from "./core";
import { Score, type MusicState } from "./score";
import * as fx from "./sfx";

export interface SoundSettings {
  enabled: boolean;
  /** 0..1 */
  volume: number;
}

const KEY = "br.sound";
const DEFAULTS: SoundSettings = { enabled: true, volume: 0.6 };

function load(): SoundSettings {
  if (typeof localStorage === "undefined") return DEFAULTS;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (v && typeof v.enabled === "boolean" && typeof v.volume === "number") return { enabled: v.enabled, volume: Math.max(0, Math.min(1, v.volume)) };
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

/** Perceptual volume curve. */
const curve = (v: number) => v * v;

class AudioEngine {
  ctx: AudioContext | null = null;
  mixer: Mixer | null = null;
  score: Score | null = null;
  amb: Ambience | null = null;
  private settings: SoundSettings = DEFAULTS;
  private loaded = false;
  private listeners = new Set<() => void>();
  timer: ReturnType<typeof setInterval> | null = null;
  private hiddenAt = 0;
  private duckUntil = 0;
  private seed = "";

  // ───────── settings (UI) ─────────

  get(): SoundSettings {
    if (!this.loaded && typeof window !== "undefined") {
      this.settings = load();
      this.loaded = true;
    }
    return this.settings;
  }
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  set(patch: Partial<SoundSettings>) {
    this.settings = { ...this.get(), ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      /* private mode */
    }
    this.applyVolume(0.15);
    for (const l of this.listeners) l();
  }

  private applyVolume(tau: number) {
    if (!this.mixer || !this.ctx) return;
    const s = this.get();
    const target = s.enabled && !document.hidden ? curve(s.volume) * 1.25 : 0.0001;
    this.mixer.glide(this.mixer.bus.master.gain, target, this.ctx.currentTime, tau);
  }

  // ───────── lifecycle ─────────

  /**
   * Create/resume the context. Must be called from a user gesture (BEGIN / WATCH, the speaker toggle).
   * `ambience: false` (the landing motif) leaves the island ambience off; a later plain unlock starts it.
   */
  unlock({ ambience = true }: { ambience?: boolean } = {}) {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor({ latencyHint: "playback" });
      this.mixer = new Mixer(this.ctx);
      this.mixer.bus.master.gain.value = 0.0001;
      document.addEventListener("visibilitychange", this.onVisibility);
      this.timer = setInterval(() => this.tick(), 100);
    }
    if (ambience && !this.amb && this.mixer) {
      this.amb = new Ambience(this.mixer);
      this.amb.start(this.ctx.currentTime + 0.05, 4);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    this.applyVolume(this.amb ? 0.6 : 0.05);
  }

  /** Resolves true once the context runs (after unlock), false if it does not within `ms`. */
  async whenRunning(ms = 2000): Promise<boolean> {
    const c = this.ctx;
    if (!c) return false;
    if (c.state !== "running") {
      try {
        await Promise.race([c.resume(), new Promise((r) => setTimeout(r, ms))]);
      } catch {
        /* not allowed yet */
      }
    }
    return c.state === "running";
  }

  get ready() {
    return !!this.mixer && this.ctx?.state === "running";
  }

  private onVisibility = () => {
    if (!this.ctx || !this.mixer) return;
    if (document.hidden) {
      this.hiddenAt = performance.now();
      this.applyVolume(0.25);
      const at = this.hiddenAt;
      setTimeout(() => {
        if (document.hidden && this.hiddenAt === at) void this.ctx?.suspend();
      }, 900);
    } else {
      void this.ctx.resume().then(() => this.applyVolume(0.8));
    }
  };

  private tick() {
    if (!this.ctx || !this.mixer || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    this.amb?.tick(now);
    this.score?.tick(now);
    if (this.duckUntil && now > this.duckUntil) {
      this.duckUntil = 0;
      this.duck(false);
    }
  }

  // ───────── match ─────────

  /** A new match: a fresh score seeded by the match seed (the old one fades out). */
  newMatch(seed: string) {
    if (!this.mixer || !this.ctx) return;
    if (seed === this.seed && this.score) return;
    this.seed = seed;
    const now = this.ctx.currentTime;
    if (this.score) {
      const old = this.score;
      old.setState("silent", now);
      setTimeout(() => old.stop(), 6000);
    }
    this.score = new Score(this.mixer, seed);
    this.score.start(now + 0.05);
  }

  music(state: MusicState) {
    this.score?.setState(state);
  }

  /** Duck music and ambience while the PA speaks; `seconds` = auto-release time. */
  duck(on: boolean, seconds = 0) {
    if (!this.mixer || !this.ctx) return;
    const m = this.mixer, now = this.ctx.currentTime;
    m.glide(m.bus.musicDuck.gain, on ? 0.32 : 1, now, on ? 0.12 : 0.8);
    m.glide(m.bus.ambDuck.gain, on ? 0.45 : 1, now, on ? 0.12 : 0.8);
    this.amb?.paLive(on, now);
    if (on && seconds) this.duckUntil = now + seconds;
  }

  /** Play a one-shot if the engine is running. */
  play<O extends fx.SfxOpts>(fn: (m: Mixer, o?: O) => void, o?: O) {
    if (!this.mixer || !this.get().enabled || this.ctx?.state !== "running") return;
    fn(this.mixer, o);
  }
}

export const audio = new AudioEngine();
export { fx };
