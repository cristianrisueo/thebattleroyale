// View models: what React components render. Produced by the engine adapter
// (live) or by mock data (playground). Plain data only.

import type { Archetype, Effort, Gender, NamesMode, StudentId } from "@/engine/types";
import type { WeaponId } from "@/config/weapons";

export type DeathCause = "combat" | "zone" | "collar";

export interface StudentView {
  id: StudentId;
  number: number;
  gender: Gender;
  name: string;
  /** Seed for the avatar (name in the active names mode). */
  avatarSeed: string;
  tags: [string, string, string];
  pitch: string;
  archetype: Archetype;
  weaponId: WeaponId;
  hp: number;
  kills: number;
  allies: StudentId[];
  alive: boolean;
  departed: boolean;
  cause?: DeathCause;
  killedBy?: StudentId;
  killedWith?: WeaponId;
  deathSector?: string;
  deathMs?: number;
  sector: string;
  x: number;
  y: number;
  collar: "armed" | "beeping" | "detonated";
  hiding: boolean;
  intent?: { x: number; y: number; label: string };
  lastSaid?: { to: StudentId; text: string; atMs: number };
  thought?: { text: string; atMs: number; source: "llm" | "heuristic" };
  decisions: number;
  pending: boolean;
}

export interface ZoneView {
  sector: string;
  state: "announced" | "active";
  activatesAtMs: number;
}

export interface ToastView {
  id: number;
  kind: "combat" | "zone" | "collar";
  title: string;
  detail: string;
  atMs: number;
}

export interface AnnouncementView {
  id: number;
  atMs: number;
  speaker: string;
  text: string;
  source: "llm" | "template";
}

export interface MatchSettings {
  seed: string;
  namesMode: NamesMode;
  aiEnabled: boolean;
  model: string | null;
  effort: Effort | null;
  spendCapUsd: number;
  estimate: { low: number; high: number } | null;
}

export interface MatchStats {
  durationMs: number;
  decisions: number;
  byOutcome: Record<string, number>;
  refusals: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
  estimate: { low: number; high: number } | null;
}

export interface HudView {
  matchMs: number;
  totalMs: number;
  remaining: number;
  total: number;
  worldClock: string;
  dayFrac: number;
  nextZone: { sector: string; inMs: number } | null;
  departing: StudentId | null;
  costUsd: number;
  spendCapReached: boolean;
  degraded: null | "rate_limit" | "network";
  phase: "departure" | "play" | "ended";
}
