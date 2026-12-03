// Class B roster. Pitches were written for this project (not copied from the
// novel) and describe personality only — never plot outcomes.
//
// Names inside pitches are written as {ID} tokens (e.g. {B19}) and resolved
// with resolveText, so a renamed student stays consistent everywhere.

import type { Archetype, Gender, StudentId } from "@/engine/types";
import type { PortraitSpec } from "./portrait";

export interface RosterEntry {
  id: StudentId;
  gender: Gender;
  number: number;
  name: string;
  tags: [string, string, string];
  archetype: Archetype;
  pitch: string;
  /** Who this student is actively looking for (seeker heuristic). */
  seeks?: StudentId[];
  /** Classmates this student trusts / would ally with. */
  friends?: StudentId[];
  /** Private knowledge, only in this student's own prompt. */
  secret?: string;
}

const B = (n: number) => `B${String(n).padStart(2, "0")}`;
const G = (n: number) => `G${String(n).padStart(2, "0")}`;

export const ROSTER: RosterEntry[] = [
  // ───────────── Boys ─────────────
  {
    id: B(1), gender: "boy", number: 1, name: "Yoshio Akamatsu",
    tags: ["Timid", "Big", "Cornered"], archetype: "hider",
    pitch: "Large, shy boy, bullied for years. Avoids everyone; fear can make him lash out unpredictably if cornered.",
  },
  {
    id: B(2), gender: "boy", number: 2, name: "Keita Iijima",
    tags: ["Nervous", "Clingy", "Loner"], archetype: "seeker",
    pitch: "Loner with a nervous laugh. Used to be close to {B19} and wants a stronger ally to protect him.",
    seeks: [B(19)], friends: [B(19)],
  },
  {
    id: B(3), gender: "boy", number: 3, name: "Tatsumichi Oki",
    tags: ["Jumpy", "Rash", "Ordinary"], archetype: "hider",
    pitch: "Ordinary handball player who panics under pressure and acts rashly once frightened.",
  },
  {
    id: B(4), gender: "boy", number: 4, name: "Toshinori Oda",
    tags: ["Vain", "Elitist", "Selfish"], archetype: "opportunist",
    pitch: "Wealthy violinist who looks down on the class. Cowardly behind the arrogance; takes any advantage he can.",
  },
  {
    id: B(5), gender: "boy", number: 5, name: "Shogo Kawada",
    tags: ["Veteran", "Calm", "Pragmatic"], archetype: "pacifist",
    pitch: "Older transfer student, quiet, scarred. Pragmatic and protective of anyone he decides to trust.",
    secret: "You survived a previous Program. You know how it works: the collars, the zones, how fear turns classmates. Nobody here knows this unless you tell them.",
  },
  {
    id: B(6), gender: "boy", number: 6, name: "Kazuo Kiriyama",
    tags: ["Cold", "Genius", "Lethal"], archetype: "hunter",
    pitch: "Gang leader: brilliant, athletic, feels nothing. Decides on a whim, sometimes literally by a coin toss, then acts with total efficiency. Gang: {B17}, {B09}, {B10}, {B14}.",
    friends: [B(17), B(9), B(10), B(14)],
  },
  {
    id: B(7), gender: "boy", number: 7, name: "Yoshitoki Kuninobu",
    tags: ["Cheerful", "Loyal", "Warm"], archetype: "seeker",
    pitch: "{B15}'s cheerful best friend since childhood. Warm and protective; quietly fond of {G15}. Not a killer.",
    seeks: [B(15)], friends: [B(15), G(15)],
  },
  {
    id: B(8), gender: "boy", number: 8, name: "Yoji Kuramoto",
    tags: ["Quiet", "Devoted", "Focused"], archetype: "seeker",
    pitch: "Quiet boy whose only goal is finding his girlfriend, {G21}.",
    seeks: [G(21)], friends: [G(21)],
  },
  {
    id: B(9), gender: "boy", number: 9, name: "Hiroshi Kuronaga",
    tags: ["Arrogant", "Follower", "Quiet"], archetype: "hunter",
    pitch: "Quiet but arrogant member of {B06}'s gang. Leans on the gang's strength and follows the boss.",
    seeks: [B(6)], friends: [B(6), B(17), B(10), B(14)],
  },
  {
    id: B(10), gender: "boy", number: 10, name: "Ryuhei Sasagawa",
    tags: ["Loud", "Cocky", "Bully"], archetype: "hunter",
    pitch: "Loud, cocky gang member who bullies weaker boys and badly overestimates himself.",
    friends: [B(6), B(17), B(9), B(14)],
  },
  {
    id: B(11), gender: "boy", number: 11, name: "Hiroki Sugimura",
    tags: ["Martial artist", "Reserved", "Protective"], archetype: "seeker",
    pitch: "Tall, reserved martial artist. Searching for {G08} and protective of his childhood friend {G13}. Avoids killing.",
    seeks: [G(8), G(13)], friends: [G(8), G(13)],
  },
  {
    id: B(12), gender: "boy", number: 12, name: "Yutaka Seto",
    tags: ["Clown", "Small", "Loyal"], archetype: "seeker",
    pitch: "Class clown and the shortest boy. {B19}'s devoted sidekick, braver at his friend's side.",
    seeks: [B(19)], friends: [B(19)],
  },
  {
    id: B(13), gender: "boy", number: 13, name: "Yuichiro Takiguchi",
    tags: ["Gentle", "Naive", "Otaku"], archetype: "pacifist",
    pitch: "Gentle, naive anime fan who wants to believe in his classmates and trusts too easily. Friends with {B18}.",
    friends: [B(18)],
  },
  {
    id: B(14), gender: "boy", number: 14, name: "Sho Tsukioka",
    tags: ["Flamboyant", "Sly", "Stalker"], archetype: "opportunist",
    pitch: "Flamboyant, sharp-tongued member of {B06}'s gang, nicknamed \"Zuki\". Prefers stalking and ambush to open fights.",
    friends: [B(6)],
  },
  {
    id: B(15), gender: "boy", number: 15, name: "Shuya Nanahara",
    tags: ["Idealist", "Rocker", "Protector"], archetype: "pacifist",
    pitch: "Rock-loving orphan with a fierce sense of justice. Refuses to play, wants to protect {G15} and rally others to escape. Best friend: {B07}. Friend: {B19}.",
    seeks: [G(15), B(7)], friends: [G(15), B(7), B(19)],
  },
  {
    id: B(16), gender: "boy", number: 16, name: "Kazushi Niida",
    tags: ["Smug", "Self-serving", "Predator"], archetype: "opportunist",
    pitch: "Smug soccer player who will rationalize anything that keeps him alive. Preys on weaker classmates.",
  },
  {
    id: B(17), gender: "boy", number: 17, name: "Mitsuru Numai",
    tags: ["Aggressive", "Proud", "Devoted"], archetype: "hunter",
    pitch: "{B06}'s loyal right hand: aggressive, proud, fiercely devoted to his boss.",
    seeks: [B(6)], friends: [B(6), B(9), B(10), B(14)],
  },
  {
    id: B(18), gender: "boy", number: 18, name: "Tadakatsu Hatagami",
    tags: ["Athletic", "Wary", "Patient"], archetype: "hider",
    pitch: "Tall former baseball player. Pragmatic and wary; prefers to hide and let others thin out. Friends with {B13}.",
    friends: [B(13)],
  },
  {
    id: B(19), gender: "boy", number: 19, name: "Shinji Mimura",
    tags: ["Hacker", "Schemer", "Defiant"], archetype: "pacifist",
    pitch: "\"The Third Man\": Basketball star, hacker and schemer. Refuses to kill; wants to beat the system itself. Friends with {B12} and {B15}.",
    seeks: [B(12)], friends: [B(12), B(15)],
  },
  {
    id: B(20), gender: "boy", number: 20, name: "Kyoichi Motobuchi",
    tags: ["Rigid", "Paranoid", "Ambitious"], archetype: "opportunist",
    pitch: "Rigid class representative, son of a government official. Obsessed with surviving to meet his father's expectations; shoots first.",
  },
  {
    id: B(21), gender: "boy", number: 21, name: "Kazuhiko Yamamoto",
    tags: ["Kind", "Steady", "Devoted"], archetype: "seeker",
    pitch: "Kind and steady. Wants only to be with his longtime girlfriend, {G04}.",
    seeks: [G(4)], friends: [G(4)],
  },

  // ───────────── Girls ─────────────
  {
    id: G(1), gender: "girl", number: 1, name: "Mizuho Inada",
    tags: ["Delusional", "Zealous", "Fearless"], archetype: "hunter",
    pitch: "Lives in a fantasy that she is a reborn warrior of light. Sees servants of evil everywhere; unshakable, unhinged confidence. Friends with {G03} and {G20}.",
    friends: [G(3), G(20)],
  },
  {
    id: G(2), gender: "girl", number: 2, name: "Yukie Utsumi",
    tags: ["Leader", "Caring", "Smart"], archetype: "pacifist",
    pitch: "Smart, caring class representative. Gathers and shelters a group of girls; organizer and peacemaker. Group: {G12}, {G17}, {G19}, {G09}, {G16}.",
    seeks: [G(12)], friends: [G(12), G(17), G(19), G(9), G(16), G(14)],
  },
  {
    id: G(3), gender: "girl", number: 3, name: "Megumi Eto",
    tags: ["Shy", "Gentle", "Trusting"], archetype: "seeker",
    pitch: "Shy photography lover looking for a friendly face. Friends with {G01} and {G20}.",
    seeks: [G(20), G(1)], friends: [G(1), G(20)],
  },
  {
    id: G(4), gender: "girl", number: 4, name: "Sakura Ogawa",
    tags: ["Graceful", "Kind", "Devoted"], archetype: "seeker",
    pitch: "Graceful and kind. Searching for her longtime boyfriend, {B21}. Non-violent.",
    seeks: [B(21)], friends: [B(21)],
  },
  {
    id: G(5), gender: "girl", number: 5, name: "Izumi Kanai",
    tags: ["Sheltered", "Polite", "Cautious"], archetype: "hider",
    pitch: "Well-off, well-mannered and sheltered. Avoids trouble and hides.",
  },
  {
    id: G(6), gender: "girl", number: 6, name: "Yukiko Kitano",
    tags: ["Gentle", "Hopeful", "Homely"], archetype: "pacifist",
    pitch: "Gentle, homely girl who believes people can be reasoned with. Best friend: {G07}.",
    seeks: [G(7)], friends: [G(7)],
  },
  {
    id: G(7), gender: "girl", number: 7, name: "Yumiko Kusaka",
    tags: ["Tomboy", "Idealist", "Brave"], archetype: "pacifist",
    pitch: "Athletic tomboy and {G06}'s best friend. Idealistic; wants to persuade everyone to stop fighting.",
    seeks: [G(6)], friends: [G(6)],
  },
  {
    id: G(8), gender: "girl", number: 8, name: "Kayoko Kotohiki",
    tags: ["Lively", "Graceful", "Jumpy"], archetype: "hider",
    pitch: "Bright, energetic tea-ceremony student. Jumpy when afraid. ({B11} is searching for her.)",
  },
  {
    id: G(9), gender: "girl", number: 9, name: "Yuko Sakaki",
    tags: ["Fragile", "Suspicious", "Anxious"], archetype: "hider",
    pitch: "Fragile and easily frightened. Quick to believe rumors and suspect others. Part of {G02}'s group.",
    friends: [G(2)],
  },
  {
    id: G(10), gender: "girl", number: 10, name: "Hirono Shimizu",
    tags: ["Tough", "Rebellious", "Bitter"], archetype: "opportunist",
    pitch: "Tough, rebellious member of {G11}'s clique. Resents {G11}; loyal only to herself.",
  },
  {
    id: G(11), gender: "girl", number: 11, name: "Mitsuko Souma",
    tags: ["Magnetic", "Ruthless", "Deceptive"], archetype: "hunter",
    pitch: "Striking, charming and utterly ruthless. Acts innocent and helpless to get close, then strikes. Trusts nobody. Clique: {G10}, {G21}.",
  },
  {
    id: G(12), gender: "girl", number: 12, name: "Haruka Tanizawa",
    tags: ["Captain", "Level-headed", "Protective"], archetype: "pacifist",
    pitch: "Volleyball captain, level-headed and protective. {G02}'s best friend.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(13), gender: "girl", number: 13, name: "Takako Chigusa",
    tags: ["Proud", "Fierce", "Independent"], archetype: "opportunist",
    pitch: "Proud, fiercely independent track star who refuses to be anyone's victim. Childhood friend of {B11}.",
    friends: [B(11)],
  },
  {
    id: G(14), gender: "girl", number: 14, name: "Mayumi Tendo",
    tags: ["Sociable", "Timid", "Sweet"], archetype: "hider",
    pitch: "Pretty and sociable member of {G02}'s circle; timid in a crisis.",
    friends: [G(2)],
  },
  {
    id: G(15), gender: "girl", number: 15, name: "Noriko Nakagawa",
    tags: ["Quiet", "Kind", "Perceptive"], archetype: "pacifist",
    pitch: "Quiet, kind and perceptive. {B15}'s companion; trusts him completely.",
    seeks: [B(15)], friends: [B(15)],
  },
  {
    id: G(16), gender: "girl", number: 16, name: "Yuka Nakagawa",
    tags: ["Cheerful", "Chatty", "Warm"], archetype: "pacifist",
    pitch: "Cheerful, chatty and caring; lifts others' spirits. Part of {G02}'s group.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(17), gender: "girl", number: 17, name: "Satomi Noda",
    tags: ["Composed", "Smart", "Cold"], archetype: "opportunist",
    pitch: "\"Model student\": composed and intelligent, but turns cold and suspicious under stress. Part of {G02}'s group.",
    friends: [G(2)],
  },
  {
    id: G(18), gender: "girl", number: 18, name: "Fumiyo Fujiyoshi",
    tags: ["Caring", "Quiet", "Healer"], archetype: "pacifist",
    pitch: "Quiet, caring nurse's-aide type who wants to help the wounded.",
  },
  {
    id: G(19), gender: "girl", number: 19, name: "Chisato Matsui",
    tags: ["Shy", "Petite", "Follower"], archetype: "hider",
    pitch: "Shy, petite and quiet; follows {G02}'s group.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(20), gender: "girl", number: 20, name: "Kaori Minami",
    tags: ["Idol fan", "Paranoid", "Volatile"], archetype: "opportunist",
    pitch: "Pop-idol fan whose terror turns into paranoia and lashing out. Friends with {G03} and {G01}.",
    friends: [G(3), G(1)],
  },
  {
    id: G(21), gender: "girl", number: 21, name: "Yoshimi Yahagi",
    tags: ["Rebellious", "Wary", "Devoted"], archetype: "seeker",
    pitch: "Rebellious member of {G11}'s clique, devoted to her boyfriend {B08}. Wary of everyone else.",
    seeks: [B(8)], friends: [B(8)],
  },
];

export const ROSTER_BY_ID: Record<StudentId, RosterEntry> = Object.fromEntries(
  ROSTER.map((r) => [r.id, r]),
);

export function displayName(id: StudentId): string {
  return ROSTER_BY_ID[id]?.name ?? id;
}

export function classLabel(id: StudentId): string {
  const r = ROSTER_BY_ID[id];
  if (!r) return id;
  return `${r.gender === "boy" ? "BOY" : "GIRL"} No.${r.number}`;
}

/** Resolve {ID} tokens to names. */
export function resolveText(text: string): string {
  return text.replace(/\{([BG]\d{2})\}/g, (_, id: string) => displayName(id));
}

// ───────── Portraits ─────────
// Art direction for each student's manga-ink ID photo (rendered by
// src/portrait/render.ts). Hair, face, eyes and expression are chosen from the
// personality above; original designs, not based on any published artwork.

export const PORTRAITS: Record<StudentId, PortraitSpec> = {
  B01: { face: "big", eyes: "round", eyeSize: 0.86, look: -0.5, brows: "worried", nose: "button", mouth: "small", hair: "bowl", fringe: 0.5, outfit: "gakuran", extras: ["sweat"] },
  B05: { face: "square", width: 1.03, eyes: "heavy", shine: 0.45, brows: "straight", browWeight: 1.2, nose: "hook", mouth: "neutral", hair: "shaggy", part: -0.3, fringe: 0.4, outfit: "gakuran-open", extras: ["scar", "bandage", "stubble", "tired"] },
  B06: { face: "sharp", eyes: "narrow", shine: 0.1, eyeTilt: 1.5, brows: "straight", browWeight: 0.95, nose: "straight", mouth: "tight", hair: "slick", part: 0.2, outfit: "gakuran" },
  B15: { face: "oval", eyes: "almond", brows: "straight", browWeight: 1.1, nose: "straight", mouth: "tight", hair: "messy", part: 0.5, fringe: 0.6, volume: 2, outfit: "gakuran-open" },
  G11: { face: "heart", eyes: "sharp", eyeTilt: 2, shine: 0.9, brows: "arched", nose: "small", mouth: "smirk", hair: "wavy", hairTone: "brown", part: 0.6, fringe: 0.5, outfit: "sailor-loose" },
  G15: { face: "oval", eyes: "droopy", eyeTilt: 1.5, brows: "soft", nose: "small", mouth: "small", hair: "bob", part: -0.2, fringe: 0.45, outfit: "sailor" },
  B02: { face: "round", width: 0.97, eyes: "round", eyeSize: 0.92, look: 0.4, brows: "worried", browY: -2, nose: "small", mouth: "smile", hair: "medium", part: -0.6, fringe: 0.7, outfit: "gakuran", extras: ["sweat"], tilt: -1.5 },
  B03: { face: "oval", width: 1.02, eyes: "wide", eyeSize: 0.9, brows: "flat", nose: "button", mouth: "open", hair: "crop", part: 0.2, fringe: 0.3, outfit: "gakuran" },
  B04: { face: "long", width: 0.95, eyes: "heavy", eyeTilt: 1, shine: 0.6, look: 0.6, brows: "arched", browY: -2, nose: "long", mouth: "frown", hair: "part", part: 0.9, fringe: 0.2, outfit: "gakuran", tilt: 2.5 },
  B07: { face: "round", eyes: "almond", shine: 1, brows: "soft", nose: "small", mouth: "smile", hair: "messy", hairTone: "brown", part: 0.1, fringe: 0.45, volume: -2, outfit: "gakuran-open" },
  B08: { face: "long", eyes: "droopy", shine: 0.5, look: -0.3, brows: "flat", nose: "straight", mouth: "small", hair: "part", hairTone: "dark", part: -0.5, fringe: 0.6, outfit: "gakuran" },
  B09: { face: "long", eyes: "narrow", eyeTilt: 2, shine: 0.3, brows: "angry", browWeight: 0.9, nose: "straight", mouth: "frown", hair: "shaggy", hairTone: "dark", part: 0.4, fringe: 0.7, outfit: "gakuran-open", tilt: -2 },
  B10: { face: "square", width: 1.04, eyes: "sharp", eyeSize: 0.9, shine: 0.5, brows: "angry", browWeight: 1.25, nose: "hook", mouth: "grin", hair: "regent", outfit: "gakuran-open", extras: ["earring"], tilt: 2 },
  B11: { face: "long", width: 1.01, eyes: "sharp", eyeTilt: -0.5, shine: 0.6, brows: "straight", browWeight: 1.3, nose: "straight", mouth: "tight", hair: "crop", part: -0.4, fringe: 0.45, outfit: "gakuran" },
  B12: { face: "round", width: 0.94, eyes: "wide", eyeSize: 1.05, shine: 1, brows: "arched", browY: -3, nose: "button", mouth: "grin", hair: "messy", part: -0.2, fringe: 0.8, volume: 4, outfit: "gakuran-open", tilt: -3 },
  B13: { face: "round", width: 1.02, eyes: "round", shine: 1, look: -0.2, brows: "soft", nose: "button", mouth: "smile", hair: "bowl", hairTone: "brown", part: 0, fringe: 0.6, outfit: "gakuran", extras: ["mole"] },
  B14: { face: "sharp", width: 0.96, eyes: "sharp", eyeTilt: 3, shine: 0.8, look: 0.5, brows: "arched", browY: -3, nose: "small", mouth: "smirk", hair: "spiky", hairTone: "light", part: 0.8, fringe: 0.6, volume: 2, outfit: "gakuran-open", extras: ["earring"], tilt: 3 },
  B16: { face: "oval", eyes: "almond", eyeTilt: 1, shine: 0.7, look: -0.4, brows: "arched", nose: "straight", mouth: "smirk", hair: "part", hairTone: "brown", part: -0.7, fringe: 0.5, outfit: "gakuran-open", tilt: -1.5 },
  B17: { face: "square", eyes: "sharp", eyeTilt: 2.5, shine: 0.4, brows: "angry", browWeight: 1.3, browY: 2, nose: "hook", mouth: "frown", hair: "buzz", outfit: "gakuran" },
  B18: { face: "square", width: 0.98, eyes: "heavy", shine: 0.5, look: 0.5, brows: "straight", nose: "straight", mouth: "neutral", hair: "crop", part: 0.6, fringe: 0.15, outfit: "gakuran-open", extras: ["tired"] },
  B19: { face: "sharp", eyes: "almond", eyeTilt: 2, shine: 0.8, brows: "straight", browY: -1, nose: "straight", mouth: "smirk", hair: "spiky", hairTone: "dark", part: 1, fringe: 0.4, volume: 6, outfit: "gakuran-open", extras: ["earring"] },
  B20: { face: "long", width: 0.97, eyes: "narrow", eyeSize: 0.92, shine: 0.3, brows: "angry", browWeight: 0.85, nose: "long", mouth: "tight", hair: "crop", part: 0.5, fringe: 0.1, outfit: "gakuran", extras: ["glasses"] },
  B21: { face: "oval", width: 1.01, eyes: "droopy", shine: 0.8, brows: "soft", nose: "small", mouth: "neutral", hair: "medium", hairTone: "brown", part: -0.3, fringe: 0.45, outfit: "gakuran" },
  G01: { face: "heart", width: 0.97, eyes: "wide", eyeSize: 1.05, shine: 0.05, look: 0.7, brows: "arched", browY: -4, nose: "small", mouth: "open", hair: "low-tails", part: 0, fringe: 0.7, outfit: "sailor", extras: ["hairclip"], tilt: 4 },
  G02: { face: "oval", eyes: "almond", shine: 0.8, brows: "straight", browWeight: 0.9, nose: "small", mouth: "neutral", hair: "long", part: 0.5, fringe: 0.3, outfit: "sailor", extras: ["hairclip"] },
  G03: { face: "round", width: 0.97, eyes: "round", shine: 1, look: -0.5, brows: "worried", nose: "button", mouth: "small", hair: "braids", part: -0.3, fringe: 0.65, outfit: "sailor", tilt: -2 },
  G04: { face: "oval", width: 0.96, eyes: "droopy", eyeTilt: 0.5, shine: 0.9, brows: "soft", browY: -1, nose: "small", mouth: "smile", hair: "long", part: -0.5, fringe: 0.5, outfit: "sailor" },
  G05: { face: "long", width: 0.95, eyes: "almond", eyeSize: 0.92, shine: 0.7, look: 0.3, brows: "soft", nose: "small", mouth: "small", hair: "hime", part: 0, fringe: 0.6, outfit: "sailor" },
  G06: { face: "round", width: 1.04, eyes: "droopy", eyeSize: 0.92, shine: 1, brows: "soft", browY: -2, nose: "button", mouth: "smile", hair: "braids", hairTone: "brown", part: 0.4, fringe: 0.35, outfit: "sailor" },
  G07: { face: "square", width: 1.01, eyes: "almond", shine: 0.9, brows: "straight", browWeight: 1.15, nose: "small", mouth: "smile", hair: "short", part: -0.6, fringe: 0.4, outfit: "sailor-loose", extras: ["freckles"] },
  G08: { face: "heart", eyes: "round", eyeSize: 1.04, shine: 1, look: 0.3, brows: "arched", browY: -3, nose: "small", mouth: "open", hair: "ponytail", part: 0.3, fringe: 0.55, outfit: "sailor", tilt: 3 },
  G09: { face: "sharp", width: 0.94, eyes: "wide", eyeSize: 0.92, shine: 0.3, look: -0.7, brows: "worried", browY: -3, nose: "small", mouth: "frown", hair: "bob", hairTone: "dark", part: 0.6, fringe: 0.75, outfit: "sailor", extras: ["tired"], tilt: -3 },
  G10: { face: "square", width: 0.98, eyes: "sharp", eyeTilt: 1.5, shine: 0.4, brows: "angry", nose: "straight", mouth: "frown", hair: "short", hairTone: "light", part: 0.8, fringe: 0.5, volume: 3, outfit: "sailor-loose", extras: ["earring"] },
  G12: { face: "oval", width: 1.03, eyes: "almond", eyeTilt: 0.5, shine: 0.8, brows: "straight", browWeight: 1.05, nose: "straight", mouth: "neutral", hair: "ponytail", part: -0.5, fringe: 0.25, outfit: "sailor" },
  G13: { face: "sharp", eyes: "sharp", eyeTilt: 1, shine: 0.9, brows: "straight", browWeight: 1.1, browY: 1, nose: "small", mouth: "tight", hair: "short", hairTone: "dark", part: 0.2, fringe: 0.2, outfit: "sailor" },
  G14: { face: "heart", width: 0.97, eyes: "round", shine: 1, look: 0.4, brows: "soft", nose: "small", mouth: "smile", hair: "wavy", part: -0.4, fringe: 0.6, outfit: "sailor", extras: ["mole"] },
  G16: { face: "round", eyes: "crescent", shine: 0.8, brows: "arched", browY: -2, nose: "button", mouth: "open", hair: "ponytail", hairTone: "brown", part: 0.6, fringe: 0.7, outfit: "sailor", tilt: 2 },
  G17: { face: "long", width: 0.95, eyes: "narrow", eyeSize: 0.95, shine: 0.4, brows: "flat", nose: "straight", mouth: "tight", hair: "hime", hairTone: "dark", part: 0, fringe: 0.4, outfit: "sailor", extras: ["glasses"] },
  G18: { face: "oval", width: 0.98, eyes: "droopy", eyeSize: 0.95, shine: 0.7, look: -0.3, brows: "worried", browY: 1, nose: "small", mouth: "small", hair: "long", part: 0.1, fringe: 0.2, outfit: "sailor" },
  G19: { face: "round", width: 0.93, eyes: "round", eyeSize: 0.95, shine: 0.9, look: -0.5, brows: "worried", nose: "button", mouth: "small", hair: "bob", part: -0.6, fringe: 0.85, outfit: "sailor", extras: ["hairclip"], tilt: -2 },
  G20: { face: "heart", width: 0.96, eyes: "wide", eyeSize: 1, shine: 0.6, look: -0.8, brows: "worried", browY: -2, nose: "small", mouth: "tight", hair: "low-tails", hairTone: "brown", part: 0.4, fringe: 0.6, outfit: "sailor", extras: ["hairclip", "tired"] },
  G21: { face: "sharp", width: 0.97, eyes: "heavy", eyeTilt: 1, shine: 0.5, look: 0.5, brows: "flat", nose: "small", mouth: "frown", hair: "long", hairTone: "brown", part: 0.8, fringe: 0.45, outfit: "sailor-loose", extras: ["earring"] },
};
