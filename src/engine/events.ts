// The event stream. Every state change the spectator can see is an event, so
// the same log can drive replays, the future Lab view and stats.
// Documented in docs/EVENTS.md — keep the two in sync.

import type { WeaponId } from "@/config/weapons";
import type { ActionKind, DecisionTrigger, NamesMode, StudentId } from "./types";

export type DecisionOutcome = "ok" | "heuristic" | "fallback_timeout" | "fallback_refusal" | "fallback_invalid" | "fallback_error";
export type DeathCause = "combat" | "zone" | "collar";
export type ZoneReason = "cycle" | "school" | "stalemate" | "endgame";

interface Base {
  /** Match time in ms. */
  t: number;
  /** Monotonic sequence number within the match. */
  seq: number;
}

export type GameEventBody =
  | { type: "match_start"; seed: string; namesMode: NamesMode; aiEnabled: boolean; model: string | null; effort: string | null; weapons: Record<StudentId, WeaponId>; departureOrder: StudentId[] }
  | { type: "depart"; id: StudentId; weapon: WeaponId }
  | {
      type: "decision";
      id: StudentId;
      trigger: DecisionTrigger;
      action: ActionKind;
      thought: string;
      targetId?: StudentId;
      sector?: string;
      message?: string;
      accept?: boolean;
      outcome: DecisionOutcome;
      source: "llm" | "heuristic";
      latencyMs?: number;
      usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
      costUsd?: number;
      detail?: string;
    }
  | { type: "refusal"; id: StudentId; model: string; detail?: string }
  | { type: "spotted"; id: StudentId; targetId: StudentId; distance: number }
  | { type: "attack"; id: StudentId; targetId: StudentId; weapon: WeaponId; hit: boolean; damage: number; distance: number; targetHp: number }
  | { type: "stun"; id: StudentId; targetId: StudentId; seconds: number }
  | { type: "death"; id: StudentId; cause: DeathCause; killerId?: StudentId; weapon?: WeaponId; sector: string; x: number; y: number }
  | { type: "say"; id: StudentId; targetId: StudentId; text: string }
  | { type: "alliance_proposed"; id: StudentId; targetId: StudentId }
  | { type: "alliance_formed"; id: StudentId; targetId: StudentId }
  | { type: "alliance_declined"; id: StudentId; targetId: StudentId }
  | { type: "betrayal"; id: StudentId; targetId: StudentId }
  | { type: "pickup"; id: StudentId; weapon: WeaponId; dropped: WeaponId; fromId: StudentId }
  | { type: "hide"; id: StudentId; hiding: boolean }
  | { type: "zone_announced"; sectors: string[]; activatesAt: number; reason: ZoneReason }
  | { type: "zone_active"; sectors: string[] }
  | { type: "collar"; id: StudentId; state: "beeping" | "armed"; sector: string }
  | { type: "announcement"; text: string; speaker: string; source: "llm" | "template"; dead: StudentId[]; sectors: string[] }
  | { type: "match_end"; winnerId: StudentId | null; reason: "winner" | "collars" | "all_dead"; durationMs: number };

export type GameEvent = Base & GameEventBody;
export type EventType = GameEvent["type"];
