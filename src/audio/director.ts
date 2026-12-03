// Wires the game to the sound: reads the event stream of the live match
// (runtime.runner.match.onEvent) and the useGame store (phase, HUD, PA banner,
// selection) and turns them into music states, one-shots and ducking. Pure
// observer: never writes game state.

import { GAME } from "@/config/game";
import { WEAPONS } from "@/config/weapons";
import { LAND_SECTORS } from "@/engine/map";
import type { GameEvent } from "@/engine/events";
import { runtime, useGame, type GameStore } from "@/store/game";
import { audio, fx } from "./engine";
import type { MusicState } from "./score";

const panX = (x: number) => (x / GAME.WORLD) * 2 - 1;

let attachedRunner = -1;
let offEvents: (() => void) | null = null;
let lastAnn = -1;
let beepTimer: ReturnType<typeof setInterval> | null = null;
const beeping = new Set<string>();
const lastShot = new Map<string, number>();
let lastDeathSting = 0;

function musicFor(s: GameStore): { state: MusicState; intensity: number } {
  const hud = s.hud;
  if (s.phase === "pregame" || !hud) return { state: "silent", intensity: 0 };
  const intensity = Math.max(0, Math.min(1, 1 - (hud.remaining - 1) / Math.max(1, hud.total - 1)));
  if (s.phase === "opening" || hud.phase === "departure") return { state: "departure", intensity };
  if (s.phase === "ended") return { state: s.winnerId ? "winner" : "none", intensity };
  const left = hud.totalMs - hud.matchMs;
  const closed = s.zones.filter((z) => z.state === "active").length / LAND_SECTORS.length;
  if (left <= GAME.FINAL_MINUTE_MS || hud.remaining <= 2) return { state: "final", intensity };
  if (hud.remaining <= 10 || closed >= 0.5) return { state: "late", intensity };
  if (hud.remaining <= 30 || hud.matchMs > hud.totalMs * GAME.PHASE.mid) return { state: "mid", intensity };
  return { state: "early", intensity };
}

function onEvent(e: GameEvent) {
  const m = runtime.runner?.match;
  if (!m) return;
  switch (e.type) {
    case "attack": {
      const a = m.get(e.id);
      const now = performance.now();
      if (now - (lastShot.get(e.id) ?? 0) < 90) return;
      lastShot.set(e.id, now);
      const w = WEAPONS[e.weapon];
      const o = { pan: panX(a.x), dist: 0.55 };
      if (w.icon === "smg") audio.play(fx.smgBurst, o);
      else if (w.icon === "shotgun") audio.play(fx.shotgun, o);
      else if (w.icon === "pistol") audio.play(fx.pistol, o);
      else if (w.icon === "crossbow") audio.play(fx.crossbow, o);
      else if (w.category === "thrown" || w.icon === "boomerang") audio.play(fx.thrownWhoosh, o);
      else {
        audio.play(fx.meleeSwish, { ...o, dist: 0.4 });
        if (e.hit) audio.play(fx.meleeImpact, { ...o, dist: 0.4, at: undefined });
      }
      break;
    }
    case "death": {
      const o = { pan: panX(e.x), dist: 0.5 };
      if (e.cause === "combat") {
        const now = performance.now();
        if (now - lastDeathSting > 1500) {
          lastDeathSting = now;
          audio.play(fx.deathSting, o);
        }
      } else audio.play(fx.collarDetonation, o);
      beeping.delete(e.id);
      break;
    }
    case "zone_announced":
      if (e.reason !== "school") audio.play(fx.zoneAlert);
      break;
    case "zone_active":
      audio.play(fx.zoneActivate);
      break;
    case "betrayal":
      audio.play(fx.betrayalSting);
      break;
    case "collar":
      if (e.state === "beeping") beeping.add(e.id);
      else beeping.delete(e.id);
      syncBeeper();
      break;
    case "match_end":
      beeping.clear();
      syncBeeper();
      break;
  }
}

/** Collar beep: only for the selected student (and never more than two beepers). */
function syncBeeper() {
  const sel = useGame.getState().selectedId;
  const want = sel && beeping.has(sel) ? [sel].slice(0, 2) : [];
  if (want.length && !beepTimer) {
    beepTimer = setInterval(() => {
      const id = useGame.getState().selectedId;
      const st = id ? runtime.runner?.match.byId.get(id) : undefined;
      if (!id || !beeping.has(id) || !st) return syncBeeper();
      audio.play(fx.collarBeep, { pan: panX(st.x) * 0.5 });
    }, 640);
  } else if (!want.length && beepTimer) {
    clearInterval(beepTimer);
    beepTimer = null;
  }
}

/** PA: static and the chime, typewriter ticks while the text types, the answering chime, ducking throughout. */
function announce(text: string) {
  const m = audio.mixer;
  if (!m || !audio.get().enabled) return;
  const t0 = m.now();
  const typing = text.length * 0.022;
  audio.duck(true, typing + 4.6);
  fx.paStatic(m, { at: t0, dur: 1.1 });
  fx.paChime(m, { at: t0 + 0.12, vol: 0.9 });
  for (let i = 0; i < text.length; i += 2) {
    if (text[i] === " ") continue;
    fx.typeTick(m, { at: t0 + i * 0.022, vol: 0.75 });
  }
  fx.paStatic(m, { at: t0 + typing + 0.4, dur: 0.6, vol: 0.7 });
  fx.paChime(m, { at: t0 + typing + 0.7, reverse: true, vol: 0.75 });
}

function onStore(s: GameStore, prev: GameStore) {
  const runner = runtime.runner;
  // (re)attach to the live match's event stream
  if (runner && runner.id !== attachedRunner) {
    offEvents?.();
    attachedRunner = runner.id;
    offEvents = runner.match.onEvent(onEvent);
    beeping.clear();
    lastAnn = -1;
    audio.newMatch(runner.settings.seed);
  }
  if (!runner && attachedRunner !== -1) {
    offEvents?.();
    offEvents = null;
    attachedRunner = -1;
  }
  if (s.phase === "opening" && prev.phase !== "opening") audio.play(fx.openingMotif);
  const { state, intensity } = musicFor(s);
  if (audio.score) {
    audio.score.intensity = intensity;
    const nz = s.hud?.nextZone?.inMs;
    audio.score.shepard = s.phase === "playing" && nz != null && nz < 30_000 ? Math.min(1, (30_000 - nz) / 22_000) : 0;
    if (s.hud) audio.score.secondsLeft = Math.max(0, (s.hud.totalMs - s.hud.matchMs) / 1000);
  }
  audio.music(state);
  if (audio.amb && s.hud) audio.amb.dayFrac = s.hud.dayFrac;
  if (s.announcement && s.announcement.id !== lastAnn) {
    lastAnn = s.announcement.id;
    announce(s.announcement.text);
  }
  if (s.selectedId !== prev.selectedId) syncBeeper();
}

let attached = false;
/** Start observing the game (once per page). */
export function attachDirector(): () => void {
  if (attached) return () => undefined;
  attached = true;
  const off = useGame.subscribe(onStore);
  return () => {
    off();
    attached = false;
  };
}

/** UI one-shots. */
export const uiSound = {
  paper: () => audio.play(fx.paperSlide),
  stamp: () => audio.play(fx.stampThump),
  click: () => audio.play(fx.uiClick),
};
