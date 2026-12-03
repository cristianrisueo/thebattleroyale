// Mock data for /playground. Deterministic.

import { GAME } from "@/config/game";
import { ROSTER, resolveText } from "@/config/roster";
import { ISSUABLE, type WeaponId } from "@/config/weapons";
import { LAND_SECTORS, walkablePointIn } from "@/engine/map";
import type { AnnouncementView, HudView, MatchStats, StudentView, ToastView, ZoneView } from "@/store/view";

function rnd(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mockStudents(): StudentView[] {
  const r = rnd(7);
  const dead = new Set(["B10", "G20", "B03", "G09", "B17", "G05", "B01", "B04", "G14", "B16", "G03", "B13", "G18", "B07", "G16"]);
  return ROSTER.map((e, i) => {
    const sec = LAND_SECTORS[Math.floor(r() * LAND_SECTORS.length)];
    const p = walkablePointIn(sec.name, sec.cx + (r() - 0.5) * 60, sec.cy + (r() - 0.5) * 60) ?? { x: sec.cx, y: sec.cy };
    const weaponId: WeaponId = ISSUABLE[(i * 7 + 3) % ISSUABLE.length];
    const isDead = dead.has(e.id);
    const name = e.name;
    return {
      id: e.id,
      number: e.number,
      gender: e.gender,
      name,
      tags: e.tags,
      pitch: resolveText(e.pitch),
      archetype: e.archetype,
      // G11 took B10's Uzi (dossier weapon history and the LOOTED note).
      weaponId: e.id === "G11" ? "uzi" : weaponId,
      issuedWeaponId: e.id === "G11" ? "sickle" : weaponId,
      loots: e.id === "G11" ? [{ weaponId: "uzi", droppedId: "sickle", fromId: "B10" }] : [],
      lootedBy: e.id === "B10" ? [{ id: "G11", weaponId: "uzi" }] : [],
      hp: isDead ? 0 : Math.round(30 + r() * 70),
      kills: e.id === "B06" ? 5 : e.id === "G11" ? 4 : e.id === "B20" ? 2 : r() > 0.8 ? 1 : 0,
      allies: e.id === "B15" ? ["G15", "B05"] : e.id === "G15" ? ["B15", "B05"] : e.id === "B05" ? ["B15", "G15"] : [],
      alive: !isDead,
      departed: true,
      cause: isDead ? (i % 4 === 0 ? "zone" : "combat") : undefined,
      killedBy: isDead && i % 4 !== 0 ? (i % 2 ? "B06" : "G11") : undefined,
      killedWith: isDead && i % 4 !== 0 ? (i % 2 ? "uzi" : "sickle") : undefined,
      deathSector: isDead ? sec.name : undefined,
      deathMs: isDead ? 60_000 + i * 4000 : undefined,
      sector: sec.name,
      x: p.x,
      y: p.y,
      collar: e.id === "G02" ? "beeping" : isDead ? "detonated" : "armed",
      hiding: e.archetype === "hider",
      intent: { x: p.x + 80, y: p.y - 40, label: "move_to" },
      lastSaid: e.id === "B15" ? { to: "G15", text: "Stay behind me. We get to the hills, then we think.", atMs: 182_000 } : undefined,
      thought: { text: "The village has walls. If I keep low I can see who comes up the road before they see me.", atMs: 190_000, source: "llm" },
      decisions: Math.floor(r() * 30),
      pending: false,
    } satisfies StudentView;
  });
}

export const mockZones: ZoneView[] = [
  { sector: "C3", state: "active", activatesAtMs: 80_000 },
  { sector: "H7", state: "active", activatesAtMs: 80_000 },
  { sector: "E5", state: "active", activatesAtMs: 40_000 },
  { sector: "F4", state: "announced", activatesAtMs: 200_000 },
  { sector: "C6", state: "announced", activatesAtMs: 200_000 },
];

export const mockHud: HudView = {
  matchMs: 191_000,
  totalMs: GAME.MATCH_MS,
  remaining: 27,
  total: 42,
  worldClock: "DAY 2 · 18:30",
  dayFrac: 0.77,
  nextZone: { sector: "F4", inMs: 12_000 },
  school: null,
  departing: null,
  costUsd: 0.0421,
  spendCapReached: false,
  degraded: null,
  phase: "play",
};

export const mockToasts: ToastView[] = [
  { id: 1, kind: "combat", title: "BOY No.12 YUTAKA SETO — ELIMINATED", detail: "GIRL No.11 MITSUKO SOUMA · SICKLE", atMs: 180_000 },
  { id: 2, kind: "zone", title: "COLLAR DETONATED — FORBIDDEN ZONE D4", detail: "GIRL No.5 IZUMI KANAI", atMs: 182_000 },
  { id: 3, kind: "collar", title: "ALL COLLARS DETONATED", detail: "THE PROGRAM HAS NO SURVIVOR", atMs: GAME.MATCH_MS },
];

export const mockAnnouncement: AnnouncementView = {
  id: 3,
  atMs: 180_000,
  speaker: "INSTRUCTOR SAKAMOCHI",
  text: "Good evening, Class B! Since my last announcement: Ryuhei Sasagawa, Kaori Minami and Tatsumichi Oki. Sector F4 and sector C6 become forbidden at 3:20. Keep up the good work, everyone!",
  source: "template",
};

export const mockStats: MatchStats = {
  durationMs: 774_000,
  decisions: 1284,
  byOutcome: { ok: 1201, fallback_timeout: 41, fallback_refusal: 3, fallback_invalid: 12, fallback_error: 0, heuristic: 27, zone_override: 6 },
  refusals: 3,
  tokens: { input: 1_031_400, output: 402_800, cacheRead: 3_402_000, cacheWrite: 5_400 },
  costUsd: 0.412,
  estimate: { low: 0.28, high: 0.61 },
  scheduler: { concurrency: 11, concurrencyMin: 6, concurrencyMax: 12, queueTimeouts: 9 },
  overrides: 6,
};
