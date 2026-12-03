// Deterministic DiceBear portraits, memoized as data URIs. Every avatar gets
// the same dossier treatment in CSS (duotone, grain, frame) — see DossierPhoto.

import { createAvatar, type Style } from "@dicebear/core";
import { lorelei, micah, notionists, openPeeps, personas } from "@dicebear/collection";
import type { Gender } from "@/engine/types";

export type AvatarStyle = "notionists" | "lorelei" | "personas" | "micah" | "open-peeps";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const STYLES: Record<AvatarStyle, Style<any>> = {
  notionists,
  lorelei,
  personas,
  micah,
  "open-peeps": openPeeps,
};

/** The style chosen for the game after comparing candidates in /playground (see docs/DECISIONS.md). */
export const GAME_AVATAR_STYLE: AvatarStyle = "notionists";

/**
 * Hair variants grouped by gender presentation for the chosen style, picked by
 * looking at the hair sheet in /playground. Seeded choice inside each list.
 */
const v = (ns: number[]) => ns.map((n) => `variant${String(n).padStart(2, "0")}`);
const NOTIONISTS_HAIR: Record<Gender, string[]> = {
  boy: v([1, 3, 5, 6, 7, 9, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 27, 30, 31, 33, 34, 35, 38, 44, 49, 52, 53, 54, 55, 56, 60]),
  girl: v([2, 4, 8, 10, 23, 28, 29, 36, 37, 39, 41, 45, 46, 47, 48, 57, 58]),
};
/** Neutral, closed-mouth expressions (dossier photos don't smile much). */
const NOTIONISTS_LIPS = v([1, 2, 3, 4, 5, 6, 12, 13, 14, 16, 17, 18, 19, 20]);

const cache = new Map<string, string>();

export function avatarUri(seed: string, gender: Gender, style: AvatarStyle = GAME_AVATAR_STYLE): string {
  const key = `${style}|${gender}|${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const opts: Record<string, any> = { seed, backgroundColor: ["transparent"] };
  if (style === "notionists") {
    const hair = NOTIONISTS_HAIR[gender];
    if (hair.length) opts.hair = hair;
    opts.lips = NOTIONISTS_LIPS;
    opts.beardProbability = 0;
    opts.gestureProbability = 0;
    opts.bodyIconProbability = 0;
    opts.glassesProbability = 0;
  }
  if (style === "micah") opts.facialHairProbability = 0;
  if (style === "personas") opts.facialHairProbability = 0;
  if (style === "lorelei") opts.beardProbability = 0;
  const uri = createAvatar(STYLES[style], opts).toDataUri();
  cache.set(key, uri);
  return uri;
}
