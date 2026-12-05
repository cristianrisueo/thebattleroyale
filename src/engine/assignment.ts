// Experiment assignment (LAB-SPEC, Experiment rules): which model plays each
// student. The class is split among 1–4 models as evenly as possible
// (21/21, 14/14/14, 11/11/10/10), balancing by priority:
//   1) aggression tier from each student's expected profile (src/config/profiles.ts),
//   2) the rarity of the weapon issued at the school,
//   3) the novel's groups, spread across the models.
// Archetypes (roster.ts) play no part here: they only drive the backup bots.
//
// Deterministic from the seed through its own Rng stream ("assign:<seed>"), so
// it never shifts the engine's weapons, departures or combat rolls. The split
// depends only on the seed and the number of models: slot i of the wheel goes
// to models[i].
//
// Island 2 (two islands in parallel) rotates the wheel: every student moves to
// the next model, so nobody repeats a model and each model's tier and rarity
// counts are those of the slot it inherits. Slot sizes alternate (10/11/10/11),
// so with 4 models every model gets 21 students across both islands.

import { WEAPONS, type WeaponId } from "@/config/weapons";
import { GROUPS, PROFILES, PROFILE_VERSION, type AggressionTier } from "@/config/profiles";
import { Rng } from "./rng";
import type { Rarity, StudentId } from "./types";

export const MAX_MODELS = 4;
export const TIERS: readonly AggressionTier[] = ["high", "medium", "low"];
export const RARITIES: readonly Rarity[] = ["rare", "uncommon", "common", "utility", "useless"];

/** The balancing criteria, in priority order, as recorded on match_start. */
export const STRATIFICATION_CRITERIA = ["aggression_tier", "weapon_rarity", "novel_groups"] as const;
export type StratificationCriterion = (typeof STRATIFICATION_CRITERIA)[number];

export interface Stratification {
  criteria: StratificationCriterion[];
  /** 1 = the balanced assignment; 2 = rotated one step along the wheel. */
  island: 1 | 2;
  /** Students per model, in `models` order, on this island. */
  sizes: number[];
}

export interface Assignment {
  /** The match's models in wheel order (island 2 moves each student to the next one). */
  models: string[];
  /** Model of each student. */
  byStudent: Record<StudentId, string>;
  profileVersion: number;
  stratification: Stratification;
}

/** Sizes per wheel slot, as even as possible; the larger slots alternate with the smaller ones. */
export function slotSizes(n: number, k: number): number[] {
  const base = Math.floor(n / k), extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (Math.floor(((i + 1) * extra) / k) > Math.floor((i * extra) / k) ? 1 : 0));
}

/** Unique catalog-agnostic model list, capped at MAX_MODELS. Order is kept. */
export function normalizeModels(models: readonly string[]): string[] {
  return [...new Set(models.filter(Boolean))].slice(0, MAX_MODELS);
}

interface Strata {
  tier: AggressionTier;
  rarity: Rarity;
  group: number; // index in GROUPS, or -1
}

function strataOf(id: StudentId, weapon: WeaponId): Strata {
  const tier = PROFILES[id]?.aggression ?? "low";
  return { tier, rarity: WEAPONS[weapon].rarity, group: GROUPS.findIndex((g) => g.members.includes(id)) };
}

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

/** Lexicographic penalty: tier spread, then rarity spread, then group concentration. */
function penalty(slots: number[], strata: Strata[], k: number): number {
  const tier = TIERS.map(() => new Array<number>(k).fill(0));
  const rar = RARITIES.map(() => new Array<number>(k).fill(0));
  const grp = GROUPS.map(() => new Array<number>(k).fill(0));
  for (let i = 0; i < slots.length; i++) {
    const s = strata[i], j = slots[i];
    tier[TIERS.indexOf(s.tier)][j]++;
    rar[RARITIES.indexOf(s.rarity)][j]++;
    if (s.group >= 0) grp[s.group][j]++;
  }
  let p = 0;
  for (const t of tier) p += spread(t) * 1_000_000;
  for (const r of rar) p += spread(r) * 1_000;
  // Sum of squares is smallest when each group is split as evenly as possible.
  for (const g of grp) for (const c of g) p += c * c;
  return p;
}

/** Tier and rarity counts per slot (or per model, after mapping). */
export function balanceCounts(byStudent: Record<StudentId, string>, models: readonly string[], weapons: Record<StudentId, WeaponId>) {
  const tiers: Record<string, Record<AggressionTier, number>> = {};
  const rarities: Record<string, Record<Rarity, number>> = {};
  const groups: Record<string, Record<string, number>> = {};
  for (const m of models) {
    tiers[m] = { high: 0, medium: 0, low: 0 };
    rarities[m] = { rare: 0, uncommon: 0, common: 0, utility: 0, useless: 0 };
    groups[m] = Object.fromEntries(GROUPS.map((g) => [g.id, 0]));
  }
  for (const [id, m] of Object.entries(byStudent)) {
    const s = strataOf(id, weapons[id]);
    tiers[m][s.tier]++;
    rarities[m][s.rarity]++;
    if (s.group >= 0) groups[m][GROUPS[s.group].id]++;
  }
  return { tiers, rarities, groups };
}

/** Partition students into k wheel slots (slot index per student, same order as `ids`). */
function partition(seed: string, ids: readonly StudentId[], weapons: Record<StudentId, WeaponId>, k: number): number[] {
  const n = ids.length;
  if (k <= 1) return new Array<number>(n).fill(0);
  const strata = ids.map((id) => strataOf(id, weapons[id]));
  const sizes = slotSizes(n, k);
  const rng = new Rng(`assign:${seed}:${k}`);
  let best: number[] | null = null;
  let bestP = Infinity;

  for (let attempt = 0; attempt < 24; attempt++) {
    // Greedy pass: students ordered by tier then rarity (random within a stratum).
    const order = rng.shuffle(ids.map((_, i) => i));
    order.sort((a, b) => TIERS.indexOf(strata[a].tier) - TIERS.indexOf(strata[b].tier) || RARITIES.indexOf(strata[a].rarity) - RARITIES.indexOf(strata[b].rarity));
    const slots = new Array<number>(n).fill(-1);
    const fill = new Array<number>(k).fill(0);
    const tierC = TIERS.map(() => new Array<number>(k).fill(0));
    const rarC = RARITIES.map(() => new Array<number>(k).fill(0));
    const grpC = GROUPS.map(() => new Array<number>(k).fill(0));
    for (const i of order) {
      const s = strata[i];
      const ti = TIERS.indexOf(s.tier), ri = RARITIES.indexOf(s.rarity);
      const start = rng.int(k);
      let pick = -1;
      let key: number[] = [];
      for (let o = 0; o < k; o++) {
        const j = (start + o) % k;
        if (fill[j] >= sizes[j]) continue;
        const kj = [tierC[ti][j], rarC[ri][j], s.group >= 0 ? grpC[s.group][j] : 0, fill[j] / sizes[j]];
        if (pick < 0 || lexLess(kj, key)) {
          pick = j;
          key = kj;
        }
      }
      slots[i] = pick;
      fill[pick]++;
      tierC[ti][pick]++;
      rarC[ri][pick]++;
      if (s.group >= 0) grpC[s.group][pick]++;
    }

    // Repair: swap pairs across slots while the penalty drops (sizes never change).
    let p = penalty(slots, strata, k);
    for (let improved = true; improved; ) {
      improved = false;
      for (let a = 0; a < n; a++) {
        for (let b = a + 1; b < n; b++) {
          if (slots[a] === slots[b]) continue;
          [slots[a], slots[b]] = [slots[b], slots[a]];
          const q = penalty(slots, strata, k);
          if (q < p) {
            p = q;
            improved = true;
          } else [slots[a], slots[b]] = [slots[b], slots[a]];
        }
      }
    }
    if (p < bestP) {
      bestP = p;
      best = slots.slice();
    }
    if (balanced(best!, strata, k)) break;
  }
  return best!;
}

function lexLess(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** Tier and rarity counts per slot differ by at most one. */
function balanced(slots: number[], strata: Strata[], k: number): boolean {
  const tier = TIERS.map(() => new Array<number>(k).fill(0));
  const rar = RARITIES.map(() => new Array<number>(k).fill(0));
  slots.forEach((j, i) => {
    tier[TIERS.indexOf(strata[i].tier)][j]++;
    rar[RARITIES.indexOf(strata[i].rarity)][j]++;
  });
  return tier.every((t) => spread(t) <= 1) && rar.every((r) => spread(r) <= 1);
}

/** Move every student `steps` models along the wheel. */
export function rotateAssignment(byStudent: Record<StudentId, string>, models: readonly string[], steps = 1): Record<StudentId, string> {
  const k = models.length;
  const out: Record<StudentId, string> = {};
  for (const [id, m] of Object.entries(byStudent)) {
    const i = models.indexOf(m);
    out[id] = i < 0 ? m : models[(((i + steps) % k) + k) % k];
  }
  return out;
}

/**
 * The experiment assignment for one island. `ids` is the class in roster order,
 * `weapons` the weapons issued at the school (they set the rarity stratum).
 */
export function assignModels(opts: { seed: string; models: readonly string[]; ids: readonly StudentId[]; weapons: Record<StudentId, WeaponId>; island?: 1 | 2 }): Assignment {
  const models = normalizeModels(opts.models);
  if (!models.length) throw new Error("assignModels needs at least one model");
  const island = opts.island ?? 1;
  const k = models.length;
  const slots = partition(opts.seed, opts.ids, opts.weapons, k);
  const base: Record<StudentId, string> = {};
  opts.ids.forEach((id, i) => (base[id] = models[slots[i]]));
  const byStudent = island === 2 && k > 1 ? rotateAssignment(base, models, 1) : base;
  const sizes = models.map((m) => Object.values(byStudent).filter((x) => x === m).length);
  return {
    models,
    byStudent,
    profileVersion: PROFILE_VERSION,
    stratification: { criteria: [...STRATIFICATION_CRITERIA], island, sizes },
  };
}
