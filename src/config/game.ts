// All tuning constants in one place. Units: meters, seconds (ms where named).
// Tuned with scripts/balance.ts (see docs/RETRO.md).

export const GAME = {
  /** World is GRID×GRID sectors of SECTOR meters. */
  GRID: 10,
  SECTOR: 100,
  get WORLD() {
    return this.GRID * this.SECTOR;
  },

  /** One source of truth for time: every time-based value below and in the UI derives from it. */
  MATCH_MS: 15 * 60_000,
  TICK_MS: 50, // fixed timestep (20 Hz)

  // Departure: scripted (no LLM call gates leaving the school)
  DEPARTURE_START_MS: 600,
  DEPARTURE_INTERVAL_MS: 2_000,
  /** The school activates this long after the last student leaves (announced from the first departure). */
  SCHOOL_FORBID_AFTER_LAST_MS: 60_000,

  // Forbidden zones
  /** Target cadence between announcements (the backward scheduler may tighten it to fit the final stretch). */
  ZONE_CYCLE_MS: 45_000,
  /** Floor for the cadence when the scheduler has to catch up. */
  ZONE_CYCLE_MIN_MS: 35_000,
  /** First regular announcement. */
  FIRST_CYCLE_AT_MS: 30_000,
  /** Announcement → activation. Never below ZONE_WARNING_MIN_MS. */
  ZONE_WARNING_MS: 75_000,
  ZONE_WARNING_MIN_MS: 60_000,
  /** At most this many sectors per announcement, with no exceptions. */
  ZONE_MAX_PER_ANNOUNCE: 3,
  /** The last batch activates this long before the hard end. */
  FINAL_LEAD_MS: 45_000,
  /** Land sectors left safe at the very end. */
  FINAL_SAFE_SECTORS: 2,
  /** No deaths for this long brings the next announcement forward. */
  STALEMATE_MS: 45_000,
  /** Reachability: every student in a candidate sector must reach safe land within warning ÷ margin. */
  REACH_MARGIN: 1.5,
  /** Zone override: remaining time below margin × time-to-safety and the plan keeps you inside. */
  OVERRIDE_MARGIN: 1.3,
  /** "Normal speed" for reachability and the safety net: open ground at the slowest land terrain. */
  get SAFE_SPEED() {
    return this.SPEED * 0.8;
  },
  /** Time a collar beeps inside a forbidden zone before it detonates. */
  ZONE_GRACE_MS: 10_000,
  /** The red final minute (top bar, music). */
  FINAL_MINUTE_MS: 60_000,

  /** Students in Class B. */
  CLASS_SIZE: 42,
  /** Derived: when the last student leaves, and when the school activates. */
  get LAST_DEPARTURE_MS() {
    return this.DEPARTURE_START_MS + (this.CLASS_SIZE - 1) * this.DEPARTURE_INTERVAL_MS;
  },
  get SCHOOL_ACTIVATES_MS() {
    return this.LAST_DEPARTURE_MS + this.SCHOOL_FORBID_AFTER_LAST_MS;
  },
  /** Derived: the last regular announcement (its batch activates FINAL_LEAD_MS before the end). */
  get LAST_ANNOUNCE_MS() {
    return this.MATCH_MS - this.FINAL_LEAD_MS - this.ZONE_WARNING_MS;
  },

  /** Phases as fractions of the match, for the bots and the music. */
  PHASE: { mid: 0.35, endgame: 0.64, late: 0.79, desperate: 0.86, patienceSeeker: 0.886, patiencePacifist: 0.914 },

  // Movement & senses
  SPEED: 15, // m/s on open ground
  TERRAIN_SPEED: { beach: 1.0, village: 0.95, hills: 0.8, forest: 0.85, sea: 0 } as Record<string, number>,
  HIDING_SPEED: 0.0,
  VISION: 85,
  TERRAIN_VISION: { beach: 1.15, village: 0.85, hills: 1.45, forest: 0.6, sea: 1 } as Record<string, number>,
  /** Multiplier applied to an observer's chance to notice a hiding student. */
  HIDDEN_VISIBILITY: 0.45,
  TALK_RANGE: 45,
  PICKUP_RANGE: 6,

  // Combat
  HP: 100,
  COVER: { beach: 0, village: 0.18, hills: 0.05, forest: 0.12, sea: 0 } as Record<string, number>,
  HIDING_COVER_BONUS: 0.15,
  /** Combat skill by archetype (multiplies hit chance). Hunters are practiced; pacifists hesitate. */
  SKILL: { hunter: 1.2, opportunist: 1.05, seeker: 1, hider: 0.95, pacifist: 0.85 } as Record<string, number>,

  // Agents
  HEARTBEAT_MS: 15_000,
  MIN_DECISION_GAP_MS: 3_000,
  THOUGHT_MAX: 140,
  MESSAGE_MAX: 160,
  MEMORY_SIZE: 5,

  // In-world clock: the novel's ~3 days compressed into the match.
  WORLD_START_HOUR: 18, // DAY 1 · 18:00
  WORLD_HOURS: 54,
} as const;

/** Match time at a fraction of the match (GAME.PHASE). */
export const phaseAt = (frac: number) => frac * GAME.MATCH_MS;

export function worldClock(matchMs: number): { day: number; hour: number; minute: number; label: string; dayFrac: number } {
  const totalHours = GAME.WORLD_START_HOUR + (Math.min(matchMs, GAME.MATCH_MS) / GAME.MATCH_MS) * GAME.WORLD_HOURS;
  const day = Math.floor(totalHours / 24) + 1;
  const hFloat = totalHours % 24;
  const hour = Math.floor(hFloat);
  const minute = Math.floor((hFloat - hour) * 60 / 10) * 10;
  const label = `DAY ${day} · ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { day, hour, minute, label, dayFrac: hFloat / 24 };
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const COLS = "ABCDEFGHIJ";

export function sectorName(col: number, row: number): string {
  return `${COLS[col]}${row + 1}`;
}

export function parseSector(s: string): { col: number; row: number } | null {
  const m = /^([A-Ja-j])(10|[1-9])$/.exec(s.trim());
  if (!m) return null;
  return { col: COLS.indexOf(m[1].toUpperCase()), row: Number(m[2]) - 1 };
}
