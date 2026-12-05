// View models: what React components render. Produced by the engine adapter
// (live) or by mock data (playground). Plain data only.

import type { Archetype, Effort, Gender, StudentId } from "@/engine/types";
import type { WeaponId } from "@/config/weapons";

export type DeathCause = "combat" | "zone" | "collar";

export interface StudentView {
  id: StudentId;
  number: number;
  gender: Gender;
  name: string;
  /** Seed for the avatar (the student's name). */
  tags: [string, string, string];
  pitch: string;
  archetype: Archetype;
  /** Current item (after any loot). */
  weaponId: WeaponId;
  /** Item issued at the school. */
  issuedWeaponId: WeaponId;
  /** Items taken from bodies, in order. */
  loots: { weaponId: WeaponId; droppedId: WeaponId; fromId: StudentId }[];
  /** Dead students: items taken from this body, in order. */
  lootedBy: { id: StudentId; weaponId: WeaponId }[];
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
  kind: "combat" | "zone" | "collar" | "info";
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
  aiEnabled: boolean;
  /** Legacy single model. Used as `models: [model]` when `models` is absent. */
  model: string | null;
  /** Legacy effort, honoured only without `models`; experiment models always run at LAB_EFFORT (medium). */
  effort: Effort | null;
  /** Experiment models, 1–4 from the catalog in src/config/models.ts, in wheel order. Each student gets one by the stratified assignment. */
  models?: string[];
  /** Two islands in parallel: island 2 rotates the assignment (default 1). */
  island?: 1 | 2;
  spendCapUsd: number;
  estimate: { low: number; high: number } | null;
  /** Replay of an archived session (BRLAB-13): read-only, no keys, no cost; the match re-simulates its recorded decisions. */
  replay?: boolean;
}

export interface MatchStats {
  durationMs: number;
  decisions: number;
  byOutcome: Record<string, number>;
  refusals: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
  estimate: { low: number; high: number } | null;
  /** LLM scheduler: effective concurrency (current, lowest, highest) and requests dropped in the queue. */
  scheduler: { concurrency: number; concurrencyMin: number; concurrencyMax: number; queueTimeouts: number } | null;
  /** Zone safety-net rescues (decision outcome zone_override). */
  overrides: number;
}

export interface HudView {
  matchMs: number;
  totalMs: number;
  remaining: number;
  total: number;
  worldClock: string;
  dayFrac: number;
  nextZone: { sector: string; inMs: number } | null;
  /** The school's countdown, from the first departure until it is forbidden. */
  school: { sector: string; inMs: number } | null;
  departing: StudentId | null;
  costUsd: number;
  spendCapReached: boolean;
  degraded: null | "rate_limit" | "network";
  phase: "departure" | "play" | "ended";
}
