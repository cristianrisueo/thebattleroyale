// Weapon pool, inspired by the novel's mix of deadly and absurd issued items.
// Units: meters, HP, seconds. Rarity is shown as a stamped class mark plus
// tick marks (never RPG loot colors).

import type { Rarity, WeaponCategory } from "@/engine/types";

export type WeaponId =
  | "uzi" | "ingram" | "shotgun"
  | "revolver" | "ppk" | "cz" | "crossbow"
  | "sickle" | "katana" | "machete" | "hatchet" | "knife" | "icepick" | "throwing_knives" | "stun_gun"
  | "gps" | "vest"
  | "binoculars" | "pot_lid" | "fork" | "boomerang"
  | "fists";

export type WeaponIcon =
  | "smg" | "shotgun" | "pistol" | "crossbow" | "sickle" | "blade" | "hatchet"
  | "knife" | "pick" | "throwing" | "stun" | "gps" | "vest" | "binoculars" | "lid" | "fork" | "boomerang" | "fist";

export interface Weapon {
  id: WeaponId;
  name: string;
  category: WeaponCategory;
  rarity: Rarity;
  mark: "CLASS A" | "CLASS B" | "CLASS C" | "UTILITY" | "NON-LETHAL";
  ticks: 1 | 2 | 3 | 4 | 5;
  icon: WeaponIcon;
  /** Attack reach in meters. 0 = cannot attack with it (falls back to fists). */
  range: number;
  damage: number;
  accuracy: number; // base hit chance 0..1
  cooldown: number; // seconds between attacks
  /** Assignment weight (seeded, weighted by rarity). */
  weight: number;
  note?: string;
  /** Special effects. */
  stunSec?: number;
  visionBonus?: number; // multiplier on vision radius
  trackerRange?: number; // reveals students within this radius beyond vision
  damageTakenMul?: number; // armor (applied to firearm/thrown damage)
  meleeTakenMul?: number; // armor vs melee
}

export const WEAPONS: Record<WeaponId, Weapon> = {
  uzi: { id: "uzi", name: "Uzi submachine gun", category: "firearm", rarity: "rare", mark: "CLASS A", ticks: 5, icon: "smg", range: 55, damage: 16, accuracy: 0.5, cooldown: 0.45, weight: 1 },
  ingram: { id: "ingram", name: "Ingram M10", category: "firearm", rarity: "rare", mark: "CLASS A", ticks: 5, icon: "smg", range: 55, damage: 17, accuracy: 0.48, cooldown: 0.42, weight: 1 },
  shotgun: { id: "shotgun", name: "Sawed-off shotgun", category: "firearm", rarity: "rare", mark: "CLASS A", ticks: 5, icon: "shotgun", range: 26, damage: 58, accuracy: 0.72, cooldown: 1.9, weight: 1 },

  revolver: { id: "revolver", name: "Smith & Wesson revolver", category: "firearm", rarity: "uncommon", mark: "CLASS B", ticks: 4, icon: "pistol", range: 60, damage: 34, accuracy: 0.56, cooldown: 1.4, weight: 2 },
  ppk: { id: "ppk", name: "Walther PPK", category: "firearm", rarity: "uncommon", mark: "CLASS B", ticks: 4, icon: "pistol", range: 55, damage: 28, accuracy: 0.6, cooldown: 1.1, weight: 2 },
  cz: { id: "cz", name: "CZ pistol", category: "firearm", rarity: "uncommon", mark: "CLASS B", ticks: 4, icon: "pistol", range: 55, damage: 30, accuracy: 0.58, cooldown: 1.2, weight: 2 },
  crossbow: { id: "crossbow", name: "Crossbow", category: "firearm", rarity: "uncommon", mark: "CLASS B", ticks: 4, icon: "crossbow", range: 65, damage: 46, accuracy: 0.52, cooldown: 2.6, weight: 2, note: "slow to reload" },

  sickle: { id: "sickle", name: "Sickle", category: "melee", rarity: "common", mark: "CLASS C", ticks: 3, icon: "sickle", range: 3, damage: 30, accuracy: 0.78, cooldown: 1.0, weight: 3 },
  katana: { id: "katana", name: "Katana", category: "melee", rarity: "common", mark: "CLASS C", ticks: 3, icon: "blade", range: 4, damage: 40, accuracy: 0.78, cooldown: 1.2, weight: 3 },
  machete: { id: "machete", name: "Machete", category: "melee", rarity: "common", mark: "CLASS C", ticks: 3, icon: "blade", range: 3.5, damage: 35, accuracy: 0.78, cooldown: 1.1, weight: 3 },
  hatchet: { id: "hatchet", name: "Hatchet", category: "melee", rarity: "common", mark: "CLASS C", ticks: 3, icon: "hatchet", range: 3, damage: 34, accuracy: 0.76, cooldown: 1.2, weight: 3 },
  knife: { id: "knife", name: "Combat knife", category: "melee", rarity: "common", mark: "CLASS C", ticks: 2, icon: "knife", range: 2.5, damage: 27, accuracy: 0.84, cooldown: 0.9, weight: 3 },
  icepick: { id: "icepick", name: "Ice pick", category: "melee", rarity: "common", mark: "CLASS C", ticks: 2, icon: "pick", range: 2, damage: 25, accuracy: 0.84, cooldown: 0.9, weight: 3 },
  throwing_knives: { id: "throwing_knives", name: "Throwing knives", category: "thrown", rarity: "common", mark: "CLASS C", ticks: 2, icon: "throwing", range: 16, damage: 22, accuracy: 0.55, cooldown: 1.3, weight: 3 },
  stun_gun: { id: "stun_gun", name: "Stun gun", category: "melee", rarity: "common", mark: "CLASS C", ticks: 2, icon: "stun", range: 2, damage: 8, accuracy: 0.8, cooldown: 2.0, weight: 3, stunSec: 2.5, note: "stuns for 2.5 s" },

  gps: { id: "gps", name: "GPS tracker", category: "utility", rarity: "utility", mark: "UTILITY", ticks: 2, icon: "gps", range: 0, damage: 0, accuracy: 0, cooldown: 1, weight: 2, trackerRange: 220, note: "shows students within 220 m, even out of sight" },
  vest: { id: "vest", name: "Bulletproof vest", category: "utility", rarity: "utility", mark: "UTILITY", ticks: 2, icon: "vest", range: 0, damage: 0, accuracy: 0, cooldown: 1, weight: 2, damageTakenMul: 0.45, meleeTakenMul: 0.8, note: "halves gunfire damage; cannot attack" },

  binoculars: { id: "binoculars", name: "Binoculars", category: "useless", rarity: "useless", mark: "NON-LETHAL", ticks: 1, icon: "binoculars", range: 0, damage: 0, accuracy: 0, cooldown: 1, weight: 2, visionBonus: 1.6, note: "extended vision only" },
  pot_lid: { id: "pot_lid", name: "Pot lid", category: "useless", rarity: "useless", mark: "NON-LETHAL", ticks: 1, icon: "lid", range: 0, damage: 0, accuracy: 0, cooldown: 1, weight: 2, meleeTakenMul: 0.75, note: "blocks some melee blows" },
  fork: { id: "fork", name: "Fork", category: "useless", rarity: "useless", mark: "NON-LETHAL", ticks: 1, icon: "fork", range: 2, damage: 13, accuracy: 0.78, cooldown: 1.0, weight: 2 },
  boomerang: { id: "boomerang", name: "Boomerang", category: "thrown", rarity: "useless", mark: "NON-LETHAL", ticks: 1, icon: "boomerang", range: 20, damage: 10, accuracy: 0.42, cooldown: 1.6, weight: 2, note: "weak, but it comes back" },

  fists: { id: "fists", name: "Bare hands", category: "melee", rarity: "useless", mark: "NON-LETHAL", ticks: 1, icon: "fist", range: 1.6, damage: 11, accuracy: 0.75, cooldown: 1.0, weight: 0 },
};

export const ISSUABLE: WeaponId[] = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].weight > 0);

/** The attack profile actually used (utility/useless items without an attack fall back to fists). */
export function attackProfile(id: WeaponId): Weapon {
  const w = WEAPONS[id];
  return w.range > 0 && w.damage > 0 ? w : WEAPONS.fists;
}
