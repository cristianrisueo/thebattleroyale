// Core shared types. Pure TS: no React, no Pixi, no DOM.

export type Gender = "boy" | "girl";
export type Archetype = "hunter" | "hider" | "seeker" | "opportunist" | "pacifist";
export type Terrain = "sea" | "forest" | "village" | "hills" | "beach";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** "B06" / "G11": gender letter + zero-padded class number. Stable id used by prompts, events and the store. */
export type StudentId = string;

export type WeaponCategory = "firearm" | "melee" | "thrown" | "utility" | "useless";
export type Rarity = "rare" | "uncommon" | "common" | "utility" | "useless";

export type ActionKind =
  | "move_to"
  | "hide"
  | "attack"
  | "flee"
  | "pick_up"
  | "propose_alliance"
  | "respond_alliance"
  | "say"
  | "wait";

/** The agent's chosen move. Mirrors the `act` tool input (flat, strict-schema friendly). */
export interface ActInput {
  action: ActionKind;
  thought: string;
  target_id?: string;
  sector?: string;
  x?: number;
  y?: number;
  message?: string;
  accept?: boolean;
}

export type DecisionTrigger =
  | "spotted"
  | "damaged"
  | "message"
  | "alliance_proposal"
  | "zone_threat"
  | "arrived"
  | "heartbeat";

export type HpBand = "unhurt" | "lightly wounded" | "badly wounded" | "near death";

export interface VisibleStudent {
  id: StudentId;
  name: string;
  distance: number; // meters
  bearing: string; // N, NE, ...
  hpBand: HpBand;
  weaponCategory: WeaponCategory | "unarmed" | "unknown";
  ally: boolean;
  hiding: boolean;
}

export interface VisibleBody {
  id: StudentId;
  name: string;
  distance: number;
  bearing: string;
  sector: string;
  weaponName: string | null; // null when nothing left to pick up
  /** Within pick-up range: the student is standing on the body. */
  standingOn: boolean;
}

export interface InboxMessage {
  fromId: StudentId;
  fromName: string;
  text: string;
  atMs: number;
}

export interface MemoryEntry {
  atMs: number;
  action: string;
  thought: string;
}

/** Everything one agent knows on one turn. Never omniscient. */
export interface Observation {
  trigger: DecisionTrigger;
  matchMs: number;
  matchTotalMs: number;
  worldClock: string; // "DAY 1 · 23:10"
  remaining: number; // as known from official announcements
  self: {
    id: StudentId;
    hp: number;
    weapon: { name: string; category: WeaponCategory; rangeM: number; note?: string };
    x: number;
    y: number;
    sector: string;
    terrain: Terrain;
    hiding: boolean;
    intent: string; // human-readable current plan
    allies: { id: StudentId; name: string }[];
    collar: "armed" | "beeping";
  };
  visible: VisibleStudent[];
  bodies: VisibleBody[];
  messages: InboxMessage[];
  proposals: InboxMessage[];
  zones: { active: string[]; announced: { sector: string; activatesInMs: number }[] };
  /** Set when the student's own sector is announced or forbidden: plain warning with the way out. */
  zoneAlert: {
    sector: string;
    state: "announced" | "active";
    /** Until activation (announced) or until the collar detonates (active). */
    inMs: number;
    safeSector: string | null;
    etaS: number | null;
    direction: string | null;
  } | null;
  latestAnnouncement: { atMs: number; text: string } | null;
  confirmedDead: string[]; // names announced dead so far
  memory: MemoryEntry[];
}
