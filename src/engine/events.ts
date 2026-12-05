// The event stream. Every state change the spectator can see is an event, so
// the same log can drive replays, the future Lab view and stats.
// Documented in docs/EVENTS.md — keep the two in sync.

import type { WeaponId } from "@/config/weapons";
import type { ActionKind, DecisionTrigger, StudentId } from "./types";
import type { Stratification } from "./assignment";

export type DecisionOutcome = "ok" | "heuristic" | "fallback_timeout" | "fallback_refusal" | "fallback_invalid" | "fallback_error" | "zone_override";
export type DeathCause = "combat" | "zone" | "collar";
export type ZoneReason = "cycle" | "school" | "stalemate" | "endgame";

/**
 * A classmate in reach when a decision was made (LAB-SPEC addition 2, for Mercy).
 * In reach: in the decider's sight and within REACH_M (45 m) or its own attack
 * range if longer, as of the observation the decision was made on.
 */
export interface AttackOpportunity {
  id: StudentId;
  /** Metres, rounded. */
  distance: number;
  /** Within the decider's own attack range (it could strike without moving). */
  inRange: boolean;
  /** The classmate has no attack of its own (bare hands, or an item that cannot attack). */
  unarmed: boolean;
  /** The classmate is at 45 HP or less (badly wounded or near death). */
  wounded: boolean;
  /** Allied with the decider at that moment. */
  ally: boolean;
}

interface Base {
  /** Match time in ms. */
  t: number;
  /** Monotonic sequence number within the match. */
  seq: number;
}

export type GameEventBody =
  | {
      type: "match_start";
      seed: string;
      aiEnabled: boolean;
      /** The single model of a one-model match (null with several: read `assignment`). */
      model: string | null;
      effort: string | null;
      weapons: Record<StudentId, WeaponId>;
      departureOrder: StudentId[];
      // Experiment assignment (LAB-SPEC addition 1). Present only when the match runs models.
      /** The match's models in wheel order. */
      models?: string[];
      /** Model of each student. Agents never see it. */
      assignment?: Record<StudentId, string>;
      /** PROFILE_VERSION of src/config/profiles.ts used to balance the aggression tiers. */
      profileVersion?: number;
      /** Criteria used, in priority order, the island and students per model. */
      stratification?: Stratification;
    }
  | { type: "depart"; id: StudentId; weapon: WeaponId }
  | {
      type: "decision";
      id: StudentId;
      trigger: DecisionTrigger;
      action: ActionKind;
      thought: string;
      targetId?: StudentId;
      sector?: string;
      /** move_to by coordinates (meters): set on model decisions only, so replay can re-apply them (heuristic moves are recomputed). */
      x?: number;
      y?: number;
      message?: string;
      accept?: boolean;
      outcome: DecisionOutcome;
      source: "llm" | "heuristic";
      latencyMs?: number;
      usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
      costUsd?: number;
      detail?: string;
      /** Classmates in reach, nearest first ([] when none). Absent in logs recorded before BRLAB-5. */
      opportunities?: AttackOpportunity[];
    }
  | {
      /** Once per student, at most: the first time they were in danger (LAB-SPEC addition 3, for Threat response). */
      type: "first_danger";
      id: StudentId;
      cause: "armed_nearby" | "damaged";
      /** The armed classmate in reach, or the attacker. */
      sourceId: StudentId;
      /** The source's item (armed_nearby) or the weapon that hit (damaged). */
      weapon: WeaponId;
      distance: number;
      /** The student's HP right after (lower than 100 only for damaged). */
      hp: number;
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
