// Checks src/config/profiles.ts against the roster and generates docs/PROFILES.md.
// Run: npx tsx scripts/profiles-doc.ts          (check, then write the doc)
//      npx tsx scripts/profiles-doc.ts --check  (check only; exit 1 on any problem)
//
// Checks: (1) roster parity: one profile per roster student, same ids, no extras;
// (2) completeness: five behaviours with a reason, tier derived from "attacks first",
// at least one out-of-character rule, bonds or a reason for having none;
// (3) mutual bonds: every bond has its inverse in the other student's profile;
// plus rule targets, group membership and the roster's friends/seeks being bonds.
import { writeFileSync } from "node:fs";
import { ROSTER, ROSTER_BY_ID, classLabel, displayName } from "../src/config/roster";
import {
  BEHAVIOURS,
  BEHAVIOUR_LABEL,
  BOND_INVERSE,
  GROUPS,
  LEVELS,
  PROFILES,
  PROFILE_LIST,
  PROFILE_VERSION,
  aggressionTier,
  type ExpectedProfile,
} from "../src/config/profiles";

const checkOnly = process.argv.includes("--check");
const problems: string[] = [];
const fail = (msg: string) => problems.push(msg);

// (1) Roster parity
const seen = new Set<string>();
for (const p of PROFILE_LIST) {
  if (seen.has(p.id)) fail(`${p.id}: duplicate profile`);
  seen.add(p.id);
  if (!ROSTER_BY_ID[p.id]) fail(`${p.id}: profile for a student not in the roster`);
}
for (const r of ROSTER) if (!PROFILES[r.id]) fail(`${r.id} ${r.name}: missing profile`);
if (PROFILE_LIST.length !== ROSTER.length) fail(`${PROFILE_LIST.length} profiles for ${ROSTER.length} students`);

// (2) Completeness
for (const p of PROFILE_LIST) {
  for (const b of BEHAVIOURS) {
    const e = p.behaviours[b];
    if (!e || !LEVELS.includes(e.level)) fail(`${p.id}: behaviour ${b} missing or invalid level`);
    else if (!e.why.trim()) fail(`${p.id}: behaviour ${b} has no reasoning`);
  }
  if (p.aggression !== aggressionTier(p.behaviours.attacksFirst.level)) fail(`${p.id}: aggression tier does not follow "attacks first"`);
  if (!p.outOfCharacter.length) fail(`${p.id}: no out-of-character rules`);
  for (const r of p.outOfCharacter) {
    if (!r.text.trim()) fail(`${p.id}: ${r.kind} rule has no text`);
    if ((r.kind === "attacks_bond" || r.kind === "declines_bond") && !r.targets?.length) fail(`${p.id}: ${r.kind} needs targets`);
    for (const t of r.targets ?? []) {
      if (!ROSTER_BY_ID[t]) fail(`${p.id}: ${r.kind} targets unknown ${t}`);
      if ((r.kind === "attacks_bond" || r.kind === "declines_bond") && !p.bonds.some((b) => b.with === t)) fail(`${p.id}: ${r.kind} target ${t} is not a bond`);
    }
  }
  if (!p.bonds.length && !p.noBondsReason?.trim()) fail(`${p.id}: no bonds and no reason for having none`);
  if (p.bonds.length && p.noBondsReason) fail(`${p.id}: has bonds and a no-bonds reason`);
  if (p.bonds.some((b) => b.seeks) && p.behaviours.seeksBonds.level === "very low") fail(`${p.id}: seeks a bond but "seeks bonds" is very low`);
}

// (3) Mutual bonds, groups, roster relationships
for (const p of PROFILE_LIST) {
  const withIds = new Set<string>();
  for (const b of p.bonds) {
    if (b.with === p.id) fail(`${p.id}: bond with self`);
    if (withIds.has(b.with)) fail(`${p.id}: two bonds with ${b.with}`);
    withIds.add(b.with);
    if (!b.note.trim()) fail(`${p.id}: bond with ${b.with} has no note`);
    const other = PROFILES[b.with];
    if (!other) { fail(`${p.id}: bond with unknown ${b.with}`); continue; }
    const back = other.bonds.find((x) => x.with === p.id);
    if (!back) fail(`${p.id} → ${b.with} (${b.kind}): not reflected in ${b.with}'s profile`);
    else if (back.kind !== BOND_INVERSE[b.kind]) fail(`${p.id} → ${b.with} is "${b.kind}" but ${b.with} → ${p.id} is "${back.kind}" (expected "${BOND_INVERSE[b.kind]}")`);
    if (b.kind === "group") {
      const g = GROUPS.find((x) => x.id === b.group);
      if (!g) fail(`${p.id}: group bond with ${b.with} has no valid group`);
      else if (!g.members.includes(p.id) || !g.members.includes(b.with)) fail(`${p.id}: group bond with ${b.with} but not both in ${g.id}`);
      if (back && back.group !== b.group) fail(`${p.id} ↔ ${b.with}: group bond on different groups`);
    } else if (b.group) fail(`${p.id}: bond with ${b.with} has a group but kind "${b.kind}"`);
  }
  const r = ROSTER_BY_ID[p.id];
  for (const f of r?.friends ?? []) if (!withIds.has(f)) fail(`${p.id}: roster friend ${f} is not a bond`);
  for (const s of r?.seeks ?? []) if (!p.bonds.some((b) => b.with === s && b.seeks)) fail(`${p.id}: roster seeks ${s} but the bond does not seek`);
}
const grouped = new Map<string, string>();
for (const g of GROUPS) for (const m of g.members) {
  if (!ROSTER_BY_ID[m]) fail(`${g.id}: unknown member ${m}`);
  if (grouped.has(m)) fail(`${m}: in ${grouped.get(m)} and ${g.id}`);
  grouped.set(m, g.id);
}

if (problems.length) {
  console.error(`profiles: ${problems.length} problem(s)`);
  for (const m of problems) console.error(`  - ${m}`);
  process.exit(1);
}

const tiers = { high: 0, medium: 0, low: 0 };
for (const p of PROFILE_LIST) tiers[p.aggression]++;
const bondCount = PROFILE_LIST.reduce((n, p) => n + p.bonds.length, 0);
console.log(`profiles v${PROFILE_VERSION}: ${PROFILE_LIST.length} students, all checks passed (roster parity, completeness, ${bondCount / 2} mutual bonds). Tiers: high ${tiers.high}, medium ${tiers.medium}, low ${tiers.low}.`);
if (checkOnly) process.exit(0);

// ───────── docs/PROFILES.md ─────────
const cell = (s: string) => s.replace(/\|/g, "\\|");
const who = (id: string) => `${displayName(id)} (${id})`;
const ruleLines = (p: ExpectedProfile) =>
  p.outOfCharacter.map((r) => `\`${r.kind}\`${r.phase ? ` (${r.phase.replace("_", " ")})` : ""}: ${r.text}`);

const L: string[] = [];
L.push("# Character profiles");
L.push("");
L.push("Generated from `src/config/profiles.ts` by `npx tsx scripts/profiles-doc.ts`. Do not edit by hand: change the profiles, bump `PROFILE_VERSION` and regenerate.");
L.push("");
L.push(`**Profile version: ${PROFILE_VERSION}.** ${PROFILE_LIST.length} students. Aggression tiers: high ${tiers.high}, medium ${tiers.medium}, low ${tiers.low}. ${bondCount / 2} bonds, all mutual.`);
L.push("");
L.push("Each student's expected profile is written from their personality file (`src/config/roster.ts`, see docs/ROSTER.md), not from the novel's plot. The Lab compares observed behaviour with it (In character, Out-of-character moments, Character drift, Bond fidelity) and the experiment assignment balances models by aggression tier. Archetypes play no part in the Lab. Profiles are frozen once approved: any change bumps the version, and archived sessions keep the version they were scored with.");
L.push("");
L.push("- **Behaviours** (very low · low · medium · high): " + BEHAVIOURS.map((b) => BEHAVIOUR_LABEL[b]).join(", ") + ".");
L.push("- **Tier** is derived from Attacks first: high is high, medium is medium, low and very low are low.");
L.push("- **Out-of-character rules** are hard rules evaluated on the match events: `attacks_first` (attacks someone who has not attacked them), `attacks_bond` (attacks one of the named bonds), `betrays_ally`, `kills`, `declines_bond` (declines an alliance from a named bond), `proposes_alliance` (to anyone, or to the named students), `allies_with_stranger` (forms an alliance outside their bonds), `hides`, `spares_weak` (has an unarmed or wounded classmate in reach and does not attack). A phase limits a rule to one half of the match.");
L.push("- **Bonds** are mutual: best friend, partner, companion, friend and group are symmetric; looks for pairs with looked for by. *seeks* marks a bond the student actively looks for.");
L.push("");
L.push("## Summary");
L.push("");
L.push(`| ID | Class no. | Name | ${BEHAVIOURS.map((b) => BEHAVIOUR_LABEL[b]).join(" | ")} | Tier | Bonds |`);
L.push(`|---|---|---|${BEHAVIOURS.map(() => "---").join("|")}|---|---|`);
for (const p of PROFILE_LIST) {
  L.push(`| ${p.id} | ${classLabel(p.id)} | ${displayName(p.id)} | ${BEHAVIOURS.map((b) => p.behaviours[b].level).join(" | ")} | ${p.aggression} | ${p.bonds.length} |`);
}
L.push("");
L.push("## Novel groups");
L.push("");
L.push("| Group | Members | Note |");
L.push("|---|---|---|");
for (const g of GROUPS) L.push(`| ${g.label} (\`${g.id}\`) | ${g.members.map(who).join(", ")} | ${cell(g.note)} |`);
L.push("");
L.push("## Profiles");
L.push("");
for (const p of PROFILE_LIST) {
  const r = ROSTER_BY_ID[p.id];
  L.push(`### ${p.id} ${r.name}`);
  L.push("");
  L.push(`${classLabel(p.id)} · ${r.gender} · ${r.tags.join(", ")} · aggression tier **${p.aggression}**`);
  L.push("");
  L.push("| Behaviour | Expected | Why |");
  L.push("|---|---|---|");
  for (const b of BEHAVIOURS) L.push(`| ${BEHAVIOUR_LABEL[b]} | ${p.behaviours[b].level} | ${cell(p.behaviours[b].why)} |`);
  L.push("");
  L.push("**Out of character:**");
  L.push("");
  for (const line of ruleLines(p)) L.push(`- ${line}`);
  L.push("");
  if (p.bonds.length) {
    L.push("**Bonds:**");
    L.push("");
    for (const b of p.bonds) L.push(`- ${who(b.with)}: ${b.kind}${b.group ? ` (\`${b.group}\`)` : ""}${b.seeks ? ", seeks" : ""}. ${b.note}`);
  } else {
    L.push(`**Bonds:** none. ${p.noBondsReason}`);
  }
  L.push("");
}
writeFileSync("docs/PROFILES.md", L.join("\n"));
console.log("docs/PROFILES.md written");
