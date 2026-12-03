// All tuning constants in one place. Units: meters, seconds (ms where named).
// Tuned with scripts/balance.ts (see docs/RETRO.md).

export const GAME = {
  /** World is GRID×GRID sectors of SECTOR meters. */
  GRID: 10,
  SECTOR: 100,
  get WORLD() {
    return this.GRID * this.SECTOR;
  },

  MATCH_MS: 7 * 60_000,
  TICK_MS: 50, // fixed timestep (20 Hz)

  // Departure
  DEPARTURE_INTERVAL_MS: 750,
  SCHOOL_FORBID_AFTER_LAST_MS: 12_000,

  // Zone cycle
  ZONE_CYCLE_MS: 60_000,
  ZONE_WARNING_MS: 20_000,
  FIRST_CYCLE_AT_MS: 60_000,
  STALEMATE_MS: 30_000,
  ENDGAME_AT_MS: 4.5 * 60_000,
  /** Sectors forbidden per regular cycle, by cycle index (1-based). */
  ZONES_PER_CYCLE: [0, 3, 4, 6, 8, 10, 12, 14] as number[],
  /** Land sectors left safe at the very end. */
  FINAL_SAFE_SECTORS: 1,
  /** Endgame: activations every ENDGAME_STEP_MS from ENDGAME_AT_MS; fraction of safe sectors kept at each step. */
  ENDGAME_STEP_MS: 30_000,
  ENDGAME_KEEP: [0.5, 0.42, 0.34] as number[],
  /** Sectors added by the stalemate rule. */
  STALEMATE_SECTORS: 2,
  /** Time a collar beeps inside a forbidden zone before it detonates. */
  ZONE_GRACE_MS: 10_000,
  /** Students start leaving the school this long after the match clock starts. */
  DEPARTURE_START_MS: 600,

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
  HEARTBEAT_MS: 10_000,
  MIN_DECISION_GAP_MS: 3_000,
  THOUGHT_MAX: 140,
  MESSAGE_MAX: 160,
  MEMORY_SIZE: 5,

  // In-world clock: the novel's ~3 days compressed into the 7 minutes.
  WORLD_START_HOUR: 18, // DAY 1 · 18:00
  WORLD_HOURS: 54,
} as const;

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
