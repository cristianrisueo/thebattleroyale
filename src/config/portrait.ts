// Portrait art direction: the part choices and parameters every student's
// manga-ink ID photo is drawn from (see src/portrait/). Explicit per student in
// roster.ts, never random; the only seeded thing is the small jitter of hair
// locks, so two students with the same style still differ.

export type FaceShape = "oval" | "long" | "square" | "round" | "sharp" | "heart" | "big" | "adult";
export type EyeShape = "almond" | "narrow" | "round" | "droopy" | "sharp" | "heavy" | "wide" | "crescent";
export type BrowShape = "straight" | "arched" | "angry" | "worried" | "soft" | "flat";
export type NoseShape = "small" | "straight" | "button" | "hook" | "long";
export type MouthShape = "neutral" | "tight" | "smile" | "smirk" | "frown" | "open" | "small" | "grin";
export type HairStyle =
  // boys
  | "crop"
  | "spiky"
  | "slick"
  | "part"
  | "messy"
  | "bowl"
  | "buzz"
  | "regent"
  | "medium"
  | "shaggy"
  // girls
  | "long"
  | "hime"
  | "bob"
  | "short"
  | "ponytail"
  | "braids"
  | "wavy"
  | "low-tails"
  // adult
  | "adult-part";
export type HairTone = "black" | "dark" | "brown" | "light";
export type Extra =
  | "glasses"
  | "glasses-round"
  | "scar"
  | "bandage"
  | "stubble"
  | "earring"
  | "hairclip"
  | "freckles"
  | "tired"
  | "sweat"
  | "mole";
export type Outfit = "gakuran" | "gakuran-open" | "sailor" | "sailor-loose" | "suit";

export interface PortraitSpec {
  face: FaceShape;
  /** Face width multiplier, ~0.94–1.06. */
  width?: number;
  eyes: EyeShape;
  /** Eye size multiplier, ~0.9–1.1. */
  eyeSize?: number;
  /** Outer-corner tilt in px (+ up, − down). */
  eyeTilt?: number;
  /** Highlight strength 0–1 (0 = flat, dead eyes). */
  shine?: number;
  /** Gaze: −1 left … 1 right. */
  look?: number;
  /** Light iris (toned) instead of solid ink. */
  lightIris?: boolean;
  brows: BrowShape;
  /** Brow vertical offset in px (− raises). */
  browY?: number;
  /** Brow weight multiplier. */
  browWeight?: number;
  nose: NoseShape;
  mouth: MouthShape;
  hair: HairStyle;
  hairTone?: HairTone;
  /** Part / sweep: −1 left … 1 right. */
  part?: number;
  /** Fringe length 0 (short) … 1 (over the brows). */
  fringe?: number;
  /** Extra hair volume, px. */
  volume?: number;
  outfit: Outfit;
  extras?: Extra[];
  /** Head tilt in degrees. */
  tilt?: number;
}

/** Instructor Sakamochi (PA banner): an adult in a cheap suit with a bureaucratic grin. Original design. */
export const INSTRUCTOR_PORTRAIT: PortraitSpec = {
  face: "adult",
  eyes: "crescent",
  brows: "arched",
  browY: -4,
  nose: "long",
  mouth: "grin",
  hair: "adult-part",
  outfit: "suit",
  extras: ["tired"],
};
