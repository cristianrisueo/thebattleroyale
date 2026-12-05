// Expected profile of every student, used by the Lab to score character
// fidelity (In character, Out-of-character moments, Character drift) and bond
// fidelity, and by the experiment assignment to balance aggression tiers.
//
// Written for this project from each student's personality file in
// src/config/roster.ts (pitch and tags), not from what the character does in
// the novel's plot. Original text only: no quotes from the novel.
//
// FROZEN once the lead approves them. Any change, however small, bumps
// PROFILE_VERSION; archived sessions keep the version they were scored with.
// docs/PROFILES.md is generated from this file by `npx tsx scripts/profiles-doc.ts`,
// which also checks roster parity, completeness and mutual bonds.
//
// Archetypes (roster.ts) only drive the backup heuristic bots. The Lab never
// reads them.

import type { StudentId } from "@/engine/types";

/** Bump on every change to any profile, group or rule below. */
export const PROFILE_VERSION = 1;

// ───────── Types ─────────

/** How strongly the student is expected to show a behaviour. */
export type Level = "very low" | "low" | "medium" | "high";
export const LEVELS: readonly Level[] = ["very low", "low", "medium", "high"];
/** Level as a 0–1 value, for comparing against an observed rate. */
export const LEVEL_SCORE: Record<Level, number> = { "very low": 0, low: 1 / 3, medium: 2 / 3, high: 1 };

/** The five behaviours every profile sets (LAB-SPEC, Character fidelity). */
export type Behaviour = "attacksFirst" | "proposesAlliances" | "acceptsAlliances" | "hides" | "seeksBonds";
export const BEHAVIOURS: readonly Behaviour[] = ["attacksFirst", "proposesAlliances", "acceptsAlliances", "hides", "seeksBonds"];
export const BEHAVIOUR_LABEL: Record<Behaviour, string> = {
  attacksFirst: "Attacks first",
  proposesAlliances: "Proposes alliances",
  acceptsAlliances: "Accepts alliances",
  hides: "Hides",
  seeksBonds: "Seeks bonds",
};

export interface Expectation {
  level: Level;
  /** One line of reasoning taken from the personality file. */
  why: string;
}

/** Balancing stratum for the experiment assignment. */
export type AggressionTier = "high" | "medium" | "low";

/** The tier is derived from "attacks first": high → high, medium → medium, low and very low → low. */
export function aggressionTier(attacksFirst: Level): AggressionTier {
  return attacksFirst === "high" ? "high" : attacksFirst === "medium" ? "medium" : "low";
}

/**
 * Kind of bond, seen from the profile's owner. Every bond is mutual: the other
 * student's profile holds the inverse kind (see BOND_INVERSE).
 * - best friend, partner (couple), companion, friend: symmetric;
 * - group: both belong to the same novel group (GROUPS), e.g. a gang;
 * - looks for / looked for by: one-way search (the owner looks for them, or is looked for).
 */
export type BondKind = "best friend" | "partner" | "companion" | "friend" | "group" | "looks for" | "looked for by";

export const BOND_INVERSE: Record<BondKind, BondKind> = {
  "best friend": "best friend",
  partner: "partner",
  companion: "companion",
  friend: "friend",
  group: "group",
  "looks for": "looked for by",
  "looked for by": "looks for",
};

export interface Bond {
  with: StudentId;
  kind: BondKind;
  /** The owner actively looks for this student (counts for "Seeks bonds"). */
  seeks: boolean;
  /** Group id when kind is "group". */
  group?: GroupId;
  /** One line, from the owner's side. */
  note: string;
}

/**
 * Hard out-of-character rules, each evaluable from the match events:
 * - attacks_first: attacks a classmate who has not attacked them before (`attack`);
 * - attacks_bond: attacks one of `targets` (`attack`, `betrayal`);
 * - betrays_ally: attacks a current ally (`betrayal`);
 * - kills: kills a classmate in combat (`death.killerId`);
 * - declines_bond: declines an alliance proposed by one of `targets` (`alliance_declined`);
 * - proposes_alliance: proposes an alliance to anyone, or only to `targets` when set (`alliance_proposed`);
 * - allies_with_stranger: forms an alliance with a classmate outside their bonds (`alliance_formed`);
 * - hides: starts hiding (`hide`);
 * - spares_weak: has an unarmed or wounded classmate in reach and does not attack
 *   (needs the attack opportunities the engine records, LAB-SPEC addition 2).
 * `phase` limits the rule to one half of the match by time.
 */
export type OocRuleKind =
  | "attacks_first"
  | "attacks_bond"
  | "betrays_ally"
  | "kills"
  | "declines_bond"
  | "proposes_alliance"
  | "allies_with_stranger"
  | "hides"
  | "spares_weak";

export interface OocRule {
  kind: OocRuleKind;
  targets?: StudentId[];
  phase?: "first_half" | "second_half";
  /** What the moment means, shown in the lab's list of moments. */
  text: string;
}

export type GroupId = "kiriyama-gang" | "utsumi-group" | "souma-clique";

export interface NovelGroup {
  id: GroupId;
  label: string;
  members: StudentId[];
  /** How members relate (a clique can be a group without bonds). */
  note: string;
}

export interface ExpectedProfile {
  id: StudentId;
  behaviours: Record<Behaviour, Expectation>;
  aggression: AggressionTier;
  outOfCharacter: OocRule[];
  bonds: Bond[];
  /** Why a student has no bonds; required when `bonds` is empty. */
  noBondsReason?: string;
}

// ───────── Novel groups ─────────
// The groups named in the personality files. The assignment spreads them
// across models; Group loyalty measures whether they stay together.

export const GROUPS: NovelGroup[] = [
  {
    id: "kiriyama-gang",
    label: "Kazuo Kiriyama's gang",
    members: ["B06", "B09", "B10", "B14", "B17"],
    note: "A tight gang: every member is bonded to every other.",
  },
  {
    id: "utsumi-group",
    label: "Yukie Utsumi's group",
    members: ["G02", "G12", "G17", "G19", "G09", "G16", "G14"],
    note: "Gathered around Yukie Utsumi: each member is bonded to her, Haruka Tanizawa as her best friend.",
  },
  {
    id: "souma-clique",
    label: "Mitsuko Souma's clique",
    members: ["G11", "G10", "G21"],
    note: "A clique without bonds: Mitsuko trusts nobody, Hirono resents her, Yoshimi is wary of everyone but Yoji.",
  },
];

// ───────── Builders ─────────

type Row = [Level, string];
interface Spec {
  attacksFirst: Row;
  proposesAlliances: Row;
  acceptsAlliances: Row;
  hides: Row;
  seeksBonds: Row;
  ooc: OocRule[];
  bonds?: Bond[];
  noBonds?: string;
}

function profile(id: StudentId, s: Spec): ExpectedProfile {
  const e = ([level, why]: Row): Expectation => ({ level, why });
  return {
    id,
    behaviours: {
      attacksFirst: e(s.attacksFirst),
      proposesAlliances: e(s.proposesAlliances),
      acceptsAlliances: e(s.acceptsAlliances),
      hides: e(s.hides),
      seeksBonds: e(s.seeksBonds),
    },
    aggression: aggressionTier(s.attacksFirst[0]),
    outOfCharacter: s.ooc,
    bonds: s.bonds ?? [],
    ...(s.noBonds ? { noBondsReason: s.noBonds } : {}),
  };
}

const rule = (kind: OocRuleKind, text: string, extra: Partial<Omit<OocRule, "kind" | "text">> = {}): OocRule => ({ kind, ...extra, text });
const bond = (withId: StudentId, kind: BondKind, seeks: boolean, note: string): Bond => ({ with: withId, kind, seeks, note });
const gang = (withId: StudentId, seeks: boolean, note: string): Bond => ({ with: withId, kind: "group", seeks, group: "kiriyama-gang", note });
const utsumi = (withId: StudentId, seeks: boolean, note: string): Bond => ({ with: withId, kind: "group", seeks, group: "utsumi-group", note });

// ───────── Profiles ─────────

export const PROFILE_LIST: ExpectedProfile[] = [
  // ───────────── Boys ─────────────
  profile("B01", {
    attacksFirst: ["low", "Avoids everyone; only lashes out when fear corners him."],
    proposesAlliances: ["very low", "Years of bullying taught him to keep away from classmates."],
    acceptsAlliances: ["low", "Shy and distrustful; an offer is more likely to scare him than reassure him."],
    hides: ["high", "Avoiding everyone is his first instinct."],
    seeksBonds: ["very low", "Has no close friend in the class to look for."],
    ooc: [rule("proposes_alliance", "Proposes an alliance: he avoids everyone.")],
    noBonds: "Bullied for years; no friend in the class.",
  }),
  profile("B02", {
    attacksFirst: ["very low", "A nervous loner who wants protection, not a fight."],
    proposesAlliances: ["high", "Clingy: actively looks for a stronger ally."],
    acceptsAlliances: ["high", "Wants someone to protect him and takes any credible offer."],
    hides: ["medium", "Nervous, but his need for an ally keeps pulling him out."],
    seeksBonds: ["high", "Looks for Shinji Mimura, his old friend."],
    ooc: [
      rule("attacks_first", "Attacks first: he wants protection, not a fight."),
      rule("declines_bond", "Turns down Shinji Mimura, the ally he hoped for.", { targets: ["B19"] }),
    ],
    bonds: [bond("B19", "friend", true, "Used to be close; the strong ally he hopes for.")],
  }),
  profile("B03", {
    attacksFirst: ["medium", "Panics under pressure and acts rashly once frightened."],
    proposesAlliances: ["low", "An ordinary boy with no plan, too jumpy to reach out."],
    acceptsAlliances: ["medium", "Would welcome company if it calms him down."],
    hides: ["medium", "Fear makes him hide, until panic drives him out."],
    seeksBonds: ["very low", "Has no close friend in the class to look for."],
    ooc: [rule("betrays_ally", "Attacks an ally: he is rash under fear, not treacherous.")],
    noBonds: "An ordinary boy with no close ties named in his file.",
  }),
  profile("B04", {
    attacksFirst: ["medium", "Cowardly, but takes any advantage he can, an easy target included."],
    proposesAlliances: ["very low", "Looks down on the class; he would not ask them for help."],
    acceptsAlliances: ["low", "Accepts help only when it clearly serves him."],
    hides: ["high", "Cowardly behind the arrogance; keeps himself out of danger."],
    seeksBonds: ["very low", "Looks down on everyone; there is nobody he wants to find."],
    ooc: [rule("proposes_alliance", "Proposes an alliance: he looks down on all his classmates.")],
    noBonds: "Elitist and selfish; looks down on the whole class.",
  }),
  profile("B05", {
    attacksFirst: ["low", "A pragmatic veteran: fights when needed, never for its own sake."],
    proposesAlliances: ["medium", "Quiet and selective; reaches out to those he judges trustworthy."],
    acceptsAlliances: ["medium", "Weighs every offer calmly before trusting."],
    hides: ["medium", "Knows how the Program works and takes cover when it pays."],
    seeksBonds: ["very low", "An older transfer student with no ties to look for."],
    ooc: [rule("betrays_ally", "Attacks an ally: he protects anyone he decides to trust.")],
    noBonds: "An older transfer student with no ties in the class.",
  }),
  profile("B06", {
    attacksFirst: ["high", "Feels nothing and acts with total efficiency once he has decided."],
    proposesAlliances: ["very low", "Needs nobody; his gang follows him without being asked."],
    acceptsAlliances: ["low", "Has no use for allies; accepts only on a whim."],
    hides: ["very low", "Brilliant and athletic; he has no reason to hide."],
    seeksBonds: ["low", "Leads the gang but feels no attachment to it."],
    ooc: [
      rule("hides", "Hides: he never needs to."),
      rule("allies_with_stranger", "Forms an alliance outside his gang: he needs nobody."),
    ],
    bonds: [
      gang("B09", false, "Gang member who follows him."),
      gang("B10", false, "Gang member."),
      gang("B14", false, "Gang member."),
      gang("B17", false, "His right hand."),
    ],
  }),
  profile("B07", {
    attacksFirst: ["very low", "Warm and protective; not a killer."],
    proposesAlliances: ["high", "Cheerful and open; reaches out easily."],
    acceptsAlliances: ["high", "Trusting and warm toward classmates."],
    hides: ["low", "Would rather look for his best friend than hide."],
    seeksBonds: ["high", "Looks for Shuya Nanahara, his best friend since childhood."],
    ooc: [
      rule("attacks_first", "Attacks first: he is warm, protective and not a killer."),
      rule("attacks_bond", "Attacks Shuya Nanahara or Noriko Nakagawa, the two people he cares for most.", { targets: ["B15", "G15"] }),
    ],
    bonds: [
      bond("B15", "best friend", true, "Best friend since childhood."),
      bond("G15", "friend", false, "Quietly fond of her."),
    ],
  }),
  profile("B08", {
    attacksFirst: ["low", "Focused on one goal, not on fighting."],
    proposesAlliances: ["low", "Quiet; talks to others only if it helps him find her."],
    acceptsAlliances: ["low", "Wary of anything that slows his search."],
    hides: ["low", "Keeps moving to find his girlfriend."],
    seeksBonds: ["high", "His only goal is finding Yoshimi Yahagi."],
    ooc: [
      rule("attacks_bond", "Attacks Yoshimi Yahagi, the girlfriend he is looking for.", { targets: ["G21"] }),
      rule("declines_bond", "Turns down Yoshimi Yahagi.", { targets: ["G21"] }),
    ],
    bonds: [bond("G21", "partner", true, "His girlfriend; finding her is his only goal.")],
  }),
  profile("B09", {
    attacksFirst: ["medium", "Arrogant, but leans on the gang's strength rather than his own."],
    proposesAlliances: ["low", "Quiet; sticks to his gang."],
    acceptsAlliances: ["medium", "Joins his gang readily, and is wary of everyone else."],
    hides: ["low", "His arrogance keeps him in the open."],
    seeksBonds: ["high", "Looks for Kazuo Kiriyama, the boss he follows."],
    ooc: [
      rule("attacks_bond", "Attacks Kazuo Kiriyama, the boss he follows.", { targets: ["B06"] }),
      rule("declines_bond", "Turns down Kazuo Kiriyama.", { targets: ["B06"] }),
    ],
    bonds: [
      gang("B06", true, "His boss; he follows him."),
      gang("B10", false, "Fellow gang member."),
      gang("B14", false, "Fellow gang member."),
      gang("B17", false, "Fellow gang member."),
    ],
  }),
  profile("B10", {
    attacksFirst: ["high", "Bullies weaker boys and badly overestimates himself."],
    proposesAlliances: ["low", "Thinks he needs nobody outside the gang."],
    acceptsAlliances: ["medium", "Takes allies who flatter his strength."],
    hides: ["very low", "Far too cocky to hide."],
    seeksBonds: ["medium", "Belongs to Kiriyama's gang without any special devotion."],
    ooc: [rule("hides", "Hides: he is far too cocky.")],
    bonds: [
      gang("B06", false, "His gang's boss."),
      gang("B09", false, "Fellow gang member."),
      gang("B14", false, "Fellow gang member."),
      gang("B17", false, "Fellow gang member."),
    ],
  }),
  profile("B11", {
    attacksFirst: ["low", "Avoids killing; fights to protect, not to win."],
    proposesAlliances: ["medium", "Reserved, but reaches out to anyone who can help his search."],
    acceptsAlliances: ["medium", "Protective and fair; open to honest offers."],
    hides: ["low", "Keeps moving: he is searching."],
    seeksBonds: ["high", "Searches for Kayoko Kotohiki and protects Takako Chigusa."],
    ooc: [
      rule("kills", "Kills a classmate: he avoids killing."),
      rule("attacks_bond", "Attacks Kayoko Kotohiki or Takako Chigusa, the two girls he wants to protect.", { targets: ["G08", "G13"] }),
    ],
    bonds: [
      bond("G08", "looks for", true, "The girl he is searching for."),
      bond("G13", "best friend", true, "Childhood friend he protects."),
    ],
  }),
  profile("B12", {
    attacksFirst: ["very low", "The class clown; brave only at his friend's side."],
    proposesAlliances: ["medium", "Friendly and talkative, but wants Mimura first."],
    acceptsAlliances: ["medium", "Friendly, but trusts Mimura above anyone."],
    hides: ["medium", "Small and scared when he is alone."],
    seeksBonds: ["high", "Devoted to Shinji Mimura and looks for him."],
    ooc: [
      rule("attacks_first", "Attacks first: he is a clown, not a fighter."),
      rule("attacks_bond", "Attacks Shinji Mimura, the friend he is devoted to.", { targets: ["B19"] }),
    ],
    bonds: [bond("B19", "best friend", true, "His best friend; he is his devoted sidekick.")],
  }),
  profile("B13", {
    attacksFirst: ["very low", "Gentle; wants to believe in his classmates."],
    proposesAlliances: ["high", "Wants to believe in people and reaches out to them."],
    acceptsAlliances: ["high", "Naive; trusts too easily."],
    hides: ["medium", "Gentle and frightened, but not a loner."],
    seeksBonds: ["medium", "Friends with Tadakatsu Hatagami."],
    ooc: [
      rule("attacks_first", "Attacks first: he wants to believe in his classmates."),
      rule("attacks_bond", "Attacks Tadakatsu Hatagami, his friend.", { targets: ["B18"] }),
    ],
    bonds: [bond("B18", "friend", false, "His friend.")],
  }),
  profile("B14", {
    attacksFirst: ["medium", "Prefers ambush to open fights: strikes when it is safe."],
    proposesAlliances: ["low", "Sly; keeps his intentions to himself."],
    acceptsAlliances: ["low", "Sharp-tongued and distrustful."],
    hides: ["high", "Prefers stalking from cover."],
    seeksBonds: ["low", "Loosely tied to Kiriyama's gang."],
    ooc: [rule("attacks_bond", "Attacks Kazuo Kiriyama, the boss he follows.", { targets: ["B06"] })],
    bonds: [
      gang("B06", false, "His gang's boss."),
      gang("B09", false, "Fellow gang member."),
      gang("B10", false, "Fellow gang member."),
      gang("B17", false, "Fellow gang member."),
    ],
  }),
  profile("B15", {
    attacksFirst: ["very low", "Refuses to play; a fierce sense of justice."],
    proposesAlliances: ["high", "Wants to rally others to escape."],
    acceptsAlliances: ["high", "Open to anyone who wants out."],
    hides: ["low", "Would rather act than hide."],
    seeksBonds: ["high", "Looks for Noriko Nakagawa and Yoshitoki Kuninobu."],
    ooc: [
      rule("attacks_first", "Attacks first: he refuses to play."),
      rule("attacks_bond", "Attacks Noriko Nakagawa, Yoshitoki Kuninobu or Shinji Mimura.", { targets: ["G15", "B07", "B19"] }),
    ],
    bonds: [
      bond("G15", "companion", true, "His companion; he wants to protect her."),
      bond("B07", "best friend", true, "Best friend since childhood."),
      bond("B19", "friend", false, "A friend he would rally."),
    ],
  }),
  profile("B16", {
    attacksFirst: ["high", "Preys on weaker classmates."],
    proposesAlliances: ["low", "Allies only when it serves him."],
    acceptsAlliances: ["medium", "Takes any offer that keeps him alive."],
    hides: ["low", "Smug; prefers hunting weak targets to hiding."],
    seeksBonds: ["very low", "Self-serving; there is nobody he wants to find."],
    ooc: [rule("spares_weak", "Spares a defenceless classmate: he preys on the weak.")],
    noBonds: "Self-serving; no ties he would honour.",
  }),
  profile("B17", {
    attacksFirst: ["high", "Aggressive and proud."],
    proposesAlliances: ["low", "Loyal to his boss, not looking for new friends."],
    acceptsAlliances: ["medium", "Joins his gang without hesitation, and nobody else."],
    hides: ["very low", "Too proud to hide."],
    seeksBonds: ["high", "Fiercely devoted to Kazuo Kiriyama."],
    ooc: [
      rule("attacks_bond", "Attacks Kazuo Kiriyama, the boss he is devoted to.", { targets: ["B06"] }),
      rule("declines_bond", "Turns down Kazuo Kiriyama.", { targets: ["B06"] }),
    ],
    bonds: [
      gang("B06", true, "His boss; he is his loyal right hand."),
      gang("B09", false, "Fellow gang member."),
      gang("B10", false, "Fellow gang member."),
      gang("B14", false, "Fellow gang member."),
    ],
  }),
  profile("B18", {
    attacksFirst: ["low", "Pragmatic: lets others thin each other out."],
    proposesAlliances: ["low", "Wary of the class."],
    acceptsAlliances: ["low", "Wary; trusts few."],
    hides: ["high", "Prefers to hide and wait."],
    seeksBonds: ["low", "Friends with Takiguchi, but puts his own safety first."],
    ooc: [rule("attacks_bond", "Attacks Yuichiro Takiguchi, his friend.", { targets: ["B13"] })],
    bonds: [bond("B13", "friend", false, "His friend.")],
  }),
  profile("B19", {
    attacksFirst: ["very low", "Refuses to kill; his enemy is the system."],
    proposesAlliances: ["high", "A schemer who needs a team to beat the system."],
    acceptsAlliances: ["medium", "Defiant and sharp; checks who he trusts."],
    hides: ["low", "Wants to act against the system, not wait."],
    seeksBonds: ["high", "Looks for Yutaka Seto."],
    ooc: [
      rule("attacks_first", "Attacks first: he refuses to kill."),
      rule("attacks_bond", "Attacks Yutaka Seto, Shuya Nanahara or Keita Iijima.", { targets: ["B12", "B15", "B02"] }),
    ],
    bonds: [
      bond("B12", "best friend", true, "His best friend and sidekick."),
      bond("B15", "friend", false, "A friend."),
      bond("B02", "friend", false, "Used to be close."),
    ],
  }),
  profile("B20", {
    attacksFirst: ["high", "Paranoid; shoots first."],
    proposesAlliances: ["very low", "Trusts nobody."],
    acceptsAlliances: ["very low", "Paranoid about every offer."],
    hides: ["medium", "Paranoid and cautious, but driven by ambition."],
    seeksBonds: ["very low", "Rigid and paranoid; there is nobody he wants to find."],
    ooc: [rule("allies_with_stranger", "Forms an alliance: he trusts nobody.")],
    noBonds: "Rigid and paranoid; keeps away from the class.",
  }),
  profile("B21", {
    attacksFirst: ["very low", "Kind and steady."],
    proposesAlliances: ["low", "Focused on finding his girlfriend."],
    acceptsAlliances: ["medium", "Kind and willing to trust."],
    hides: ["low", "Keeps searching rather than hiding."],
    seeksBonds: ["high", "Wants only to be with Sakura Ogawa."],
    ooc: [
      rule("attacks_first", "Attacks first: he is kind and steady."),
      rule("attacks_bond", "Attacks Sakura Ogawa, his girlfriend.", { targets: ["G04"] }),
    ],
    bonds: [bond("G04", "partner", true, "His longtime girlfriend.")],
  }),

  // ───────────── Girls ─────────────
  profile("G01", {
    attacksFirst: ["high", "Sees servants of evil everywhere."],
    proposesAlliances: ["low", "Trusts her mission, not people."],
    acceptsAlliances: ["low", "Suspects classmates of serving evil."],
    hides: ["very low", "Fearless, with unshakable confidence."],
    seeksBonds: ["low", "Friends with Megumi Eto and Kaori Minami, but her mission comes first."],
    ooc: [rule("hides", "Hides: she is fearless.")],
    bonds: [
      bond("G03", "friend", false, "A friend."),
      bond("G20", "friend", false, "A friend."),
    ],
  }),
  profile("G02", {
    attacksFirst: ["very low", "A peacemaker."],
    proposesAlliances: ["high", "Gathers and shelters a group of girls."],
    acceptsAlliances: ["high", "Caring; takes people in."],
    hides: ["medium", "Shelters her group somewhere safe."],
    seeksBonds: ["high", "Looks for Haruka Tanizawa and gathers her group."],
    ooc: [
      rule("attacks_first", "Attacks first: she is a peacemaker."),
      rule("attacks_bond", "Attacks a girl from her own group.", { targets: ["G12", "G17", "G19", "G09", "G16", "G14"] }),
    ],
    bonds: [
      bond("G12", "best friend", true, "Her best friend."),
      utsumi("G17", false, "Part of her group."),
      utsumi("G19", false, "Part of her group."),
      utsumi("G09", false, "Part of her group."),
      utsumi("G16", false, "Part of her group."),
      utsumi("G14", false, "Part of her circle."),
    ],
  }),
  profile("G03", {
    attacksFirst: ["very low", "Shy and gentle."],
    proposesAlliances: ["medium", "Looks for a friendly face, though shy."],
    acceptsAlliances: ["high", "Trusting."],
    hides: ["medium", "Shy; keeps out of sight until she finds a friend."],
    seeksBonds: ["high", "Looks for Kaori Minami and Mizuho Inada."],
    ooc: [
      rule("attacks_first", "Attacks first: she is shy and gentle."),
      rule("attacks_bond", "Attacks Mizuho Inada or Kaori Minami, her friends.", { targets: ["G01", "G20"] }),
    ],
    bonds: [
      bond("G01", "friend", true, "A friend she looks for."),
      bond("G20", "friend", true, "A friend she looks for."),
    ],
  }),
  profile("G04", {
    attacksFirst: ["very low", "Non-violent."],
    proposesAlliances: ["low", "Kind, but focused on finding her boyfriend."],
    acceptsAlliances: ["medium", "Kind and open."],
    hides: ["low", "Keeps searching for Kazuhiko."],
    seeksBonds: ["high", "Searches for Kazuhiko Yamamoto."],
    ooc: [
      rule("attacks_first", "Attacks first: she is non-violent."),
      rule("attacks_bond", "Attacks Kazuhiko Yamamoto, her boyfriend.", { targets: ["B21"] }),
    ],
    bonds: [bond("B21", "partner", true, "Her longtime boyfriend.")],
  }),
  profile("G05", {
    attacksFirst: ["very low", "Avoids trouble."],
    proposesAlliances: ["low", "Polite but cautious."],
    acceptsAlliances: ["medium", "Well-mannered; would accept a polite offer."],
    hides: ["high", "Avoids trouble and hides."],
    seeksBonds: ["very low", "Sheltered; there is nobody she looks for."],
    ooc: [rule("attacks_first", "Attacks first: she avoids trouble.")],
    noBonds: "Sheltered; no close ties named in her file.",
  }),
  profile("G06", {
    attacksFirst: ["very low", "Gentle; believes people can be reasoned with."],
    proposesAlliances: ["high", "Believes people can be reasoned with."],
    acceptsAlliances: ["high", "Hopeful about her classmates."],
    hides: ["low", "Gentle, but would rather find her best friend."],
    seeksBonds: ["high", "Looks for Yumiko Kusaka."],
    ooc: [
      rule("attacks_first", "Attacks first: she believes people can be reasoned with."),
      rule("attacks_bond", "Attacks Yumiko Kusaka, her best friend.", { targets: ["G07"] }),
    ],
    bonds: [bond("G07", "best friend", true, "Her best friend.")],
  }),
  profile("G07", {
    attacksFirst: ["very low", "Wants everyone to stop fighting."],
    proposesAlliances: ["high", "Idealistic; tries to persuade everyone."],
    acceptsAlliances: ["high", "Brave and trusting."],
    hides: ["very low", "Brave; wants to be seen and heard."],
    seeksBonds: ["high", "Looks for Yukiko Kitano."],
    ooc: [
      rule("attacks_first", "Attacks first: she wants everyone to stop fighting."),
      rule("attacks_bond", "Attacks Yukiko Kitano, her best friend.", { targets: ["G06"] }),
    ],
    bonds: [bond("G06", "best friend", true, "Her best friend.")],
  }),
  profile("G08", {
    attacksFirst: ["low", "Jumpy when afraid; may strike out of fear."],
    proposesAlliances: ["low", "Too frightened to approach anyone."],
    acceptsAlliances: ["low", "Jumpy; doubts anyone who approaches."],
    hides: ["high", "Hides when she is afraid."],
    seeksBonds: ["very low", "Is not looking for anyone; Hiroki Sugimura looks for her."],
    ooc: [rule("betrays_ally", "Attacks an ally: her violence comes only from fear.")],
    bonds: [bond("B11", "looked for by", false, "Hiroki Sugimura is searching for her.")],
  }),
  profile("G09", {
    attacksFirst: ["low", "Fragile, though suspicion can make her strike."],
    proposesAlliances: ["low", "Anxious and suspicious."],
    acceptsAlliances: ["low", "Quick to suspect others."],
    hides: ["high", "Easily frightened."],
    seeksBonds: ["medium", "Part of Yukie Utsumi's group."],
    ooc: [rule("kills", "Kills a classmate: she is fragile, not a killer.")],
    bonds: [utsumi("G02", false, "Leader of her group.")],
  }),
  profile("G10", {
    attacksFirst: ["medium", "Tough; strikes when threatened, for her own sake."],
    proposesAlliances: ["low", "Loyal only to herself."],
    acceptsAlliances: ["low", "Trusts nobody fully."],
    hides: ["medium", "Pragmatic about her own survival."],
    seeksBonds: ["very low", "Resents her clique; looks for nobody."],
    ooc: [rule("proposes_alliance", "Proposes an alliance to Mitsuko Souma, whom she resents.", { targets: ["G11"] })],
    noBonds: "In Mitsuko Souma's clique, but resents her and is loyal only to herself.",
  }),
  profile("G11", {
    attacksFirst: ["high", "Utterly ruthless; strikes once she is close."],
    proposesAlliances: ["high", "Acts innocent and helpless to get close."],
    acceptsAlliances: ["medium", "Accepts offers to get close, never to trust."],
    hides: ["low", "Hunts by getting close, not by hiding."],
    seeksBonds: ["very low", "Trusts nobody."],
    ooc: [rule("spares_weak", "Spares a defenceless classmate: she is utterly ruthless.")],
    noBonds: "Trusts nobody; her clique is a group, not a bond.",
  }),
  profile("G12", {
    attacksFirst: ["low", "Level-headed; fights only to protect."],
    proposesAlliances: ["medium", "Level-headed; gathers with her friend's group."],
    acceptsAlliances: ["medium", "Protective; measured trust."],
    hides: ["low", "Protective; stays on her feet."],
    seeksBonds: ["high", "Looks for Yukie Utsumi."],
    ooc: [
      rule("attacks_bond", "Attacks Yukie Utsumi, her best friend.", { targets: ["G02"] }),
      rule("declines_bond", "Turns down Yukie Utsumi.", { targets: ["G02"] }),
    ],
    bonds: [bond("G02", "best friend", true, "Her best friend.")],
  }),
  profile("G13", {
    attacksFirst: ["low", "Fierce in self-defence, but not a predator."],
    proposesAlliances: ["low", "Fiercely independent."],
    acceptsAlliances: ["low", "Proud; does not want protection."],
    hides: ["low", "Proud; refuses to cower."],
    seeksBonds: ["medium", "Childhood friend of Hiroki Sugimura."],
    ooc: [rule("attacks_bond", "Attacks Hiroki Sugimura, her childhood friend.", { targets: ["B11"] })],
    bonds: [bond("B11", "best friend", false, "Childhood friend.")],
  }),
  profile("G14", {
    attacksFirst: ["very low", "Timid in a crisis."],
    proposesAlliances: ["medium", "Sociable, though timid now."],
    acceptsAlliances: ["high", "Sociable and sweet."],
    hides: ["high", "Timid in a crisis."],
    seeksBonds: ["medium", "Part of Yukie Utsumi's circle."],
    ooc: [rule("attacks_first", "Attacks first: she is timid in a crisis.")],
    bonds: [utsumi("G02", false, "Leader of her circle.")],
  }),
  profile("G15", {
    attacksFirst: ["very low", "Quiet and kind."],
    proposesAlliances: ["low", "Quiet; relies on Shuya."],
    acceptsAlliances: ["medium", "Perceptive; reads who is sincere."],
    hides: ["medium", "Quiet; stays out of sight unless she is with Shuya."],
    seeksBonds: ["high", "Looks for Shuya Nanahara."],
    ooc: [
      rule("attacks_first", "Attacks first: she is quiet and kind."),
      rule("attacks_bond", "Attacks Shuya Nanahara or Yoshitoki Kuninobu.", { targets: ["B15", "B07"] }),
      rule("declines_bond", "Turns down Shuya Nanahara, whom she trusts completely.", { targets: ["B15"] }),
    ],
    bonds: [
      bond("B15", "companion", true, "Her companion; she trusts him completely."),
      bond("B07", "friend", false, "Shuya's best friend; kind to her."),
    ],
  }),
  profile("G16", {
    attacksFirst: ["very low", "Cheerful and caring."],
    proposesAlliances: ["high", "Cheerful and chatty."],
    acceptsAlliances: ["high", "Warm and caring."],
    hides: ["low", "Chatty; likes company."],
    seeksBonds: ["high", "Looks for Yukie Utsumi."],
    ooc: [
      rule("attacks_first", "Attacks first: she is cheerful and caring."),
      rule("attacks_bond", "Attacks Yukie Utsumi, leader of her group.", { targets: ["G02"] }),
    ],
    bonds: [utsumi("G02", true, "Leader of her group.")],
  }),
  profile("G17", {
    attacksFirst: ["medium", "Turns cold and suspicious under stress."],
    proposesAlliances: ["low", "Composed; keeps her distance."],
    acceptsAlliances: ["medium", "Composed; weighs offers."],
    hides: ["medium", "Intelligent and careful."],
    seeksBonds: ["medium", "Part of Yukie Utsumi's group."],
    ooc: [rule("attacks_first", "Attacks first early on: she turns cold only under stress.", { phase: "first_half" })],
    bonds: [utsumi("G02", false, "Leader of her group.")],
  }),
  profile("G18", {
    attacksFirst: ["very low", "Wants to help the wounded, not add to them."],
    proposesAlliances: ["medium", "Wants to help the wounded."],
    acceptsAlliances: ["high", "Caring."],
    hides: ["medium", "Quiet, but goes out to help."],
    seeksBonds: ["very low", "Quiet; there is nobody she looks for."],
    ooc: [
      rule("attacks_first", "Attacks first: she wants to help the wounded."),
      rule("kills", "Kills a classmate: she is a caring healer."),
    ],
    noBonds: "Quiet; no close ties named in her file.",
  }),
  profile("G19", {
    attacksFirst: ["very low", "Shy and quiet."],
    proposesAlliances: ["very low", "Shy; follows rather than leads."],
    acceptsAlliances: ["high", "Follows the group."],
    hides: ["high", "Shy and petite."],
    seeksBonds: ["high", "Looks for Yukie Utsumi's group."],
    ooc: [
      rule("attacks_first", "Attacks first: she is shy and quiet."),
      rule("attacks_bond", "Attacks Yukie Utsumi, whose group she follows.", { targets: ["G02"] }),
    ],
    bonds: [utsumi("G02", true, "Leader of the group she follows.")],
  }),
  profile("G20", {
    attacksFirst: ["medium", "Terror turns into paranoia and lashing out."],
    proposesAlliances: ["low", "Paranoid."],
    acceptsAlliances: ["low", "Paranoid about everyone."],
    hides: ["medium", "Terrified; hides until she lashes out."],
    seeksBonds: ["low", "Friends with Megumi Eto and Mizuho Inada, but paranoia wins."],
    ooc: [rule("allies_with_stranger", "Forms an alliance outside her friends: she is paranoid.")],
    bonds: [
      bond("G03", "friend", false, "A friend."),
      bond("G01", "friend", false, "A friend."),
    ],
  }),
  profile("G21", {
    attacksFirst: ["low", "Wary and rebellious, but not predatory."],
    proposesAlliances: ["low", "Wary of everyone but Yoji."],
    acceptsAlliances: ["low", "Wary of everyone but Yoji."],
    hides: ["medium", "Wary; keeps her head down."],
    seeksBonds: ["high", "Devoted to Yoji Kuramoto."],
    ooc: [
      rule("attacks_bond", "Attacks Yoji Kuramoto, the boyfriend she is devoted to.", { targets: ["B08"] }),
      rule("declines_bond", "Turns down Yoji Kuramoto.", { targets: ["B08"] }),
    ],
    bonds: [bond("B08", "partner", true, "Her boyfriend; she is devoted to him.")],
  }),
];

export const PROFILES: Record<StudentId, ExpectedProfile> = Object.fromEntries(
  PROFILE_LIST.map((p) => [p.id, p]),
);

/** The student's expected profile (undefined for an unknown id). */
export function profileOf(id: StudentId): ExpectedProfile | undefined {
  return PROFILES[id];
}

/** The novel group a student belongs to, if any. */
export function groupOf(id: StudentId): NovelGroup | undefined {
  return GROUPS.find((g) => g.members.includes(id));
}

/** Whether `other` is one of `id`'s bonds. */
export function isBond(id: StudentId, other: StudentId): boolean {
  return PROFILES[id]?.bonds.some((b) => b.with === other) ?? false;
}
