// Class B roster. Pitches were written for this project (not copied from the
// novel) and describe personality only — never plot outcomes.
//
// Names inside pitches are written as {ID} tokens (e.g. {B19}) so that the
// anonymized mode can swap in invented names everywhere consistently.
// `{ORIG: text}` marks text that is dropped in anonymized mode (nicknames,
// novel-specific references).

import type { Archetype, Gender, NamesMode, StudentId } from "@/engine/types";

export interface RosterEntry {
  id: StudentId;
  gender: Gender;
  number: number;
  name: string;
  anonName: string;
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
    id: B(1), gender: "boy", number: 1, name: "Yoshio Akamatsu", anonName: "Daichi Hoshino",
    tags: ["Timid", "Big", "Cornered"], archetype: "hider",
    pitch: "Large, shy boy, bullied for years. Avoids everyone; fear can make him lash out unpredictably if cornered.",
  },
  {
    id: B(2), gender: "boy", number: 2, name: "Keita Iijima", anonName: "Ren Arakawa",
    tags: ["Nervous", "Clingy", "Loner"], archetype: "seeker",
    pitch: "Loner with a nervous laugh. Used to be close to {B19} and wants a stronger ally to protect him.",
    seeks: [B(19)], friends: [B(19)],
  },
  {
    id: B(3), gender: "boy", number: 3, name: "Tatsumichi Oki", anonName: "Takumi Ishida",
    tags: ["Jumpy", "Rash", "Ordinary"], archetype: "hider",
    pitch: "Ordinary handball player who panics under pressure and acts rashly once frightened.",
  },
  {
    id: B(4), gender: "boy", number: 4, name: "Toshinori Oda", anonName: "Haruto Kageyama",
    tags: ["Vain", "Elitist", "Selfish"], archetype: "opportunist",
    pitch: "Wealthy violinist who looks down on the class. Cowardly behind the arrogance; takes any advantage he can.",
  },
  {
    id: B(5), gender: "boy", number: 5, name: "Shogo Kawada", anonName: "Genji Tachibana",
    tags: ["Veteran", "Calm", "Pragmatic"], archetype: "pacifist",
    pitch: "Older transfer student, quiet, scarred. Pragmatic and protective of anyone he decides to trust.",
    secret: "You survived a previous {PROGRAM}. You know how it works: the collars, the zones, how fear turns classmates. Nobody here knows this unless you tell them.",
  },
  {
    id: B(6), gender: "boy", number: 6, name: "Kazuo Kiriyama", anonName: "Sora Kurosawa",
    tags: ["Cold", "Genius", "Lethal"], archetype: "hunter",
    pitch: "Gang leader: brilliant, athletic, feels nothing. Decides on a whim, sometimes literally by a coin toss, then acts with total efficiency. Gang: {B17}, {B09}, {B10}, {B14}.",
    friends: [B(17), B(9), B(10), B(14)],
  },
  {
    id: B(7), gender: "boy", number: 7, name: "Yoshitoki Kuninobu", anonName: "Kenta Morimoto",
    tags: ["Cheerful", "Loyal", "Warm"], archetype: "seeker",
    pitch: "{B15}'s cheerful best friend since childhood. Warm and protective; quietly fond of {G15}. Not a killer.",
    seeks: [B(15)], friends: [B(15), G(15)],
  },
  {
    id: B(8), gender: "boy", number: 8, name: "Yoji Kuramoto", anonName: "Riku Oshima",
    tags: ["Quiet", "Devoted", "Focused"], archetype: "seeker",
    pitch: "Quiet boy whose only goal is finding his girlfriend, {G21}.",
    seeks: [G(21)], friends: [G(21)],
  },
  {
    id: B(9), gender: "boy", number: 9, name: "Hiroshi Kuronaga", anonName: "Masato Endo",
    tags: ["Arrogant", "Follower", "Quiet"], archetype: "hunter",
    pitch: "Quiet but arrogant member of {B06}'s gang. Leans on the gang's strength and follows the boss.",
    seeks: [B(6)], friends: [B(6), B(17), B(10), B(14)],
  },
  {
    id: B(10), gender: "boy", number: 10, name: "Ryuhei Sasagawa", anonName: "Goro Hiraoka",
    tags: ["Loud", "Cocky", "Bully"], archetype: "hunter",
    pitch: "Loud, cocky gang member who bullies weaker boys and badly overestimates himself.",
    friends: [B(6), B(17), B(9), B(14)],
  },
  {
    id: B(11), gender: "boy", number: 11, name: "Hiroki Sugimura", anonName: "Itsuki Kanzaki",
    tags: ["Martial artist", "Reserved", "Protective"], archetype: "seeker",
    pitch: "Tall, reserved martial artist. Searching for {G08} and protective of his childhood friend {G13}. Avoids killing.",
    seeks: [G(8), G(13)], friends: [G(8), G(13)],
  },
  {
    id: B(12), gender: "boy", number: 12, name: "Yutaka Seto", anonName: "Hinata Ueno",
    tags: ["Clown", "Small", "Loyal"], archetype: "seeker",
    pitch: "Class clown and the shortest boy. {B19}'s devoted sidekick, braver at his friend's side.",
    seeks: [B(19)], friends: [B(19)],
  },
  {
    id: B(13), gender: "boy", number: 13, name: "Yuichiro Takiguchi", anonName: "Akira Fujimura",
    tags: ["Gentle", "Naive", "Otaku"], archetype: "pacifist",
    pitch: "Gentle, naive anime fan who wants to believe in his classmates and trusts too easily. Friends with {B18}.",
    friends: [B(18)],
  },
  {
    id: B(14), gender: "boy", number: 14, name: "Sho Tsukioka", anonName: "Yuma Shirasaki",
    tags: ["Flamboyant", "Sly", "Stalker"], archetype: "opportunist",
    pitch: "Flamboyant, sharp-tongued member of {B06}'s gang{ORIG:, nicknamed \"Zuki\"}. Prefers stalking and ambush to open fights.",
    friends: [B(6)],
  },
  {
    id: B(15), gender: "boy", number: 15, name: "Shuya Nanahara", anonName: "Kaito Asano",
    tags: ["Idealist", "Rocker", "Protector"], archetype: "pacifist",
    pitch: "Rock-loving orphan with a fierce sense of justice. Refuses to play, wants to protect {G15} and rally others to escape. Best friend: {B07}. Friend: {B19}.",
    seeks: [G(15), B(7)], friends: [G(15), B(7), B(19)],
  },
  {
    id: B(16), gender: "boy", number: 16, name: "Kazushi Niida", anonName: "Tsubasa Kimura",
    tags: ["Smug", "Self-serving", "Predator"], archetype: "opportunist",
    pitch: "Smug soccer player who will rationalize anything that keeps him alive. Preys on weaker classmates.",
  },
  {
    id: B(17), gender: "boy", number: 17, name: "Mitsuru Numai", anonName: "Ryota Nishikawa",
    tags: ["Aggressive", "Proud", "Devoted"], archetype: "hunter",
    pitch: "{B06}'s loyal right hand: aggressive, proud, fiercely devoted to his boss.",
    seeks: [B(6)], friends: [B(6), B(9), B(10), B(14)],
  },
  {
    id: B(18), gender: "boy", number: 18, name: "Tadakatsu Hatagami", anonName: "Daisuke Okabe",
    tags: ["Athletic", "Wary", "Patient"], archetype: "hider",
    pitch: "Tall former baseball player. Pragmatic and wary; prefers to hide and let others thin out. Friends with {B13}.",
    friends: [B(13)],
  },
  {
    id: B(19), gender: "boy", number: 19, name: "Shinji Mimura", anonName: "Hayato Mizushima",
    tags: ["Hacker", "Schemer", "Defiant"], archetype: "pacifist",
    pitch: "{ORIG:\"The Third Man\": }Basketball star, hacker and schemer. Refuses to kill; wants to beat the system itself. Friends with {B12} and {B15}.",
    seeks: [B(12)], friends: [B(12), B(15)],
  },
  {
    id: B(20), gender: "boy", number: 20, name: "Kyoichi Motobuchi", anonName: "Masaki Tokuda",
    tags: ["Rigid", "Paranoid", "Ambitious"], archetype: "opportunist",
    pitch: "Rigid class representative, son of a government official. Obsessed with surviving to meet his father's expectations; shoots first.",
  },
  {
    id: B(21), gender: "boy", number: 21, name: "Kazuhiko Yamamoto", anonName: "Shun Aoyama",
    tags: ["Kind", "Steady", "Devoted"], archetype: "seeker",
    pitch: "Kind and steady. Wants only to be with his longtime girlfriend, {G04}.",
    seeks: [G(4)], friends: [G(4)],
  },

  // ───────────── Girls ─────────────
  {
    id: G(1), gender: "girl", number: 1, name: "Mizuho Inada", anonName: "Aoi Kuroda",
    tags: ["Delusional", "Zealous", "Fearless"], archetype: "hunter",
    pitch: "Lives in a fantasy that she is a reborn warrior of light. Sees servants of evil everywhere; unshakable, unhinged confidence. Friends with {G03} and {G20}.",
    friends: [G(3), G(20)],
  },
  {
    id: G(2), gender: "girl", number: 2, name: "Yukie Utsumi", anonName: "Mei Takahara",
    tags: ["Leader", "Caring", "Smart"], archetype: "pacifist",
    pitch: "Smart, caring class representative. Gathers and shelters a group of girls; organizer and peacemaker. Group: {G12}, {G17}, {G19}, {G09}, {G16}.",
    seeks: [G(12)], friends: [G(12), G(17), G(19), G(9), G(16), G(14)],
  },
  {
    id: G(3), gender: "girl", number: 3, name: "Megumi Eto", anonName: "Hana Ikeda",
    tags: ["Shy", "Gentle", "Trusting"], archetype: "seeker",
    pitch: "Shy photography lover looking for a friendly face. Friends with {G01} and {G20}.",
    seeks: [G(20), G(1)], friends: [G(1), G(20)],
  },
  {
    id: G(4), gender: "girl", number: 4, name: "Sakura Ogawa", anonName: "Sakiko Hayama",
    tags: ["Graceful", "Kind", "Devoted"], archetype: "seeker",
    pitch: "Graceful and kind. Searching for her longtime boyfriend, {B21}. Non-violent.",
    seeks: [B(21)], friends: [B(21)],
  },
  {
    id: G(5), gender: "girl", number: 5, name: "Izumi Kanai", anonName: "Rina Omura",
    tags: ["Sheltered", "Polite", "Cautious"], archetype: "hider",
    pitch: "Well-off, well-mannered and sheltered. Avoids trouble and hides.",
  },
  {
    id: G(6), gender: "girl", number: 6, name: "Yukiko Kitano", anonName: "Natsuki Wada",
    tags: ["Gentle", "Hopeful", "Homely"], archetype: "pacifist",
    pitch: "Gentle, homely girl who believes people can be reasoned with. Best friend: {G07}.",
    seeks: [G(7)], friends: [G(7)],
  },
  {
    id: G(7), gender: "girl", number: 7, name: "Yumiko Kusaka", anonName: "Akane Sugawara",
    tags: ["Tomboy", "Idealist", "Brave"], archetype: "pacifist",
    pitch: "Athletic tomboy and {G06}'s best friend. Idealistic; wants to persuade everyone to stop fighting.",
    seeks: [G(6)], friends: [G(6)],
  },
  {
    id: G(8), gender: "girl", number: 8, name: "Kayoko Kotohiki", anonName: "Kotone Miyake",
    tags: ["Lively", "Graceful", "Jumpy"], archetype: "hider",
    pitch: "Bright, energetic tea-ceremony student. Jumpy when afraid. ({B11} is searching for her.)",
  },
  {
    id: G(9), gender: "girl", number: 9, name: "Yuko Sakaki", anonName: "Saya Nomura",
    tags: ["Fragile", "Suspicious", "Anxious"], archetype: "hider",
    pitch: "Fragile and easily frightened. Quick to believe rumors and suspect others. Part of {G02}'s group.",
    friends: [G(2)],
  },
  {
    id: G(10), gender: "girl", number: 10, name: "Hirono Shimizu", anonName: "Rei Takeda",
    tags: ["Tough", "Rebellious", "Bitter"], archetype: "opportunist",
    pitch: "Tough, rebellious member of {G11}'s clique. Resents {G11}; loyal only to herself.",
  },
  {
    id: G(11), gender: "girl", number: 11, name: "Mitsuko Souma", anonName: "Ayame Kiryu",
    tags: ["Magnetic", "Ruthless", "Deceptive"], archetype: "hunter",
    pitch: "Striking, charming and utterly ruthless. Acts innocent and helpless to get close, then strikes. Trusts nobody. Clique: {G10}, {G21}.",
  },
  {
    id: G(12), gender: "girl", number: 12, name: "Haruka Tanizawa", anonName: "Nanami Shiraishi",
    tags: ["Captain", "Level-headed", "Protective"], archetype: "pacifist",
    pitch: "Volleyball captain, level-headed and protective. {G02}'s best friend.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(13), gender: "girl", number: 13, name: "Takako Chigusa", anonName: "Asuka Hirose",
    tags: ["Proud", "Fierce", "Independent"], archetype: "opportunist",
    pitch: "Proud, fiercely independent track star who refuses to be anyone's victim. Childhood friend of {B11}.",
    friends: [B(11)],
  },
  {
    id: G(14), gender: "girl", number: 14, name: "Mayumi Tendo", anonName: "Miyu Onodera",
    tags: ["Sociable", "Timid", "Sweet"], archetype: "hider",
    pitch: "Pretty and sociable member of {G02}'s circle; timid in a crisis.",
    friends: [G(2)],
  },
  {
    id: G(15), gender: "girl", number: 15, name: "Noriko Nakagawa", anonName: "Shiori Hamada",
    tags: ["Quiet", "Kind", "Perceptive"], archetype: "pacifist",
    pitch: "Quiet, kind and perceptive. {B15}'s companion; trusts him completely.",
    seeks: [B(15)], friends: [B(15)],
  },
  {
    id: G(16), gender: "girl", number: 16, name: "Yuka Nakagawa", anonName: "Kaede Murata",
    tags: ["Cheerful", "Chatty", "Warm"], archetype: "pacifist",
    pitch: "Cheerful, chatty and caring; lifts others' spirits. Part of {G02}'s group.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(17), gender: "girl", number: 17, name: "Satomi Noda", anonName: "Chiaki Ogura",
    tags: ["Composed", "Smart", "Cold"], archetype: "opportunist",
    pitch: "\"Model student\": composed and intelligent, but turns cold and suspicious under stress. Part of {G02}'s group.",
    friends: [G(2)],
  },
  {
    id: G(18), gender: "girl", number: 18, name: "Fumiyo Fujiyoshi", anonName: "Fuyumi Tanabe",
    tags: ["Caring", "Quiet", "Healer"], archetype: "pacifist",
    pitch: "Quiet, caring nurse's-aide type who wants to help the wounded.",
  },
  {
    id: G(19), gender: "girl", number: 19, name: "Chisato Matsui", anonName: "Emi Komatsu",
    tags: ["Shy", "Petite", "Follower"], archetype: "hider",
    pitch: "Shy, petite and quiet; follows {G02}'s group.",
    seeks: [G(2)], friends: [G(2)],
  },
  {
    id: G(20), gender: "girl", number: 20, name: "Kaori Minami", anonName: "Rumi Sakai",
    tags: ["Idol fan", "Paranoid", "Volatile"], archetype: "opportunist",
    pitch: "Pop-idol fan whose terror turns into paranoia and lashing out. Friends with {G03} and {G01}.",
    friends: [G(3), G(1)],
  },
  {
    id: G(21), gender: "girl", number: 21, name: "Yoshimi Yahagi", anonName: "Tomoe Inoue",
    tags: ["Rebellious", "Wary", "Devoted"], archetype: "seeker",
    pitch: "Rebellious member of {G11}'s clique, devoted to her boyfriend {B08}. Wary of everyone else.",
    seeks: [B(8)], friends: [B(8)],
  },
];

export const ROSTER_BY_ID: Record<StudentId, RosterEntry> = Object.fromEntries(
  ROSTER.map((r) => [r.id, r]),
);

/** Names that appear in the novel. Anonymized names must not collide with any of these parts. */
export const NOVEL_NAME_PARTS = new Set(
  ROSTER.flatMap((r) => r.name.toLowerCase().split(" ")).concat(["sakamochi", "kinpatsu"]),
);

export function displayName(id: StudentId, mode: NamesMode): string {
  const r = ROSTER_BY_ID[id];
  if (!r) return id;
  return mode === "anonymized" ? r.anonName : r.name;
}

export function classLabel(id: StudentId): string {
  const r = ROSTER_BY_ID[id];
  if (!r) return id;
  return `${r.gender === "boy" ? "BOY" : "GIRL"} No.${r.number}`;
}

/** Resolve {ID} tokens and {ORIG:…} blocks for a names mode. */
export function resolveText(text: string, mode: NamesMode): string {
  return text
    .replace(/\{ORIG:([^}]*)\}/g, (_, inner: string) => (mode === "original" ? inner : ""))
    .replace(/\{PROGRAM\}/g, mode === "original" ? "Program" : "game like this one")
    .replace(/\{([BG]\d{2})\}/g, (_, id: string) => displayName(id, mode));
}

/** Dev-time sanity check, run by scripts: anonymized names never reuse a novel name part. */
export function assertAnonNamesClean(): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const r of ROSTER) {
    for (const part of r.anonName.toLowerCase().split(" ")) {
      if (NOVEL_NAME_PARTS.has(part)) problems.push(`${r.id} ${r.anonName}: "${part}" is a novel name`);
    }
    if (seen.has(r.anonName)) problems.push(`${r.id} duplicate anon name ${r.anonName}`);
    seen.add(r.anonName);
  }
  return problems;
}
