// One-sentence verdict for the character file (LAB-SPEC, The character file,
// point 2): written with templates from the metrics, without calling any model.
// Example: "Played true to character: cautious and loyal. Allied with Noriko
// Nakagawa and never attacked first." Structured so it renders in any language.

import { PROFILES } from "@/config/profiles";
import { ROSTER_BY_ID, displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { tFor, tnFor, translator, type Lang, type PKey, type TKey } from "@/i18n/core";
import { MIN_BEHAVIOUR_N, QUALITY_WARNING, type BondResult, type StudentMetrics } from "./metrics";

export type Trait = "aggressive" | "peaceful" | "cautious" | "bold" | "sociable" | "trusting" | "wary" | "loyal" | "treacherous";
export type Summary = "true" | "mixed" | "out" | "unknown";

export type Fact =
  | { kind: "allied" | "sought" | "protected" | "betrayed"; with: StudentId }
  | { kind: "neverAttackedFirst" }
  | { kind: "brokeCharacter"; n: number };

export interface Verdict {
  id: StudentId;
  island: number;
  summary: Summary;
  /** In character score the summary came from. */
  inCharacter: number | null;
  traits: Trait[];
  facts: Fact[];
  /** Share of model-decided turns, when below the data-quality bar (0–100). */
  lowQualityPct: number | null;
  profileVersion: number;
}

/** Bond kinds in order of how much they say about the character. */
const BOND_PRIORITY = ["partner", "companion", "best friend", "friend", "group", "looks for", "looked for by"];

function summaryOf(score: number | null): Summary {
  if (score === null) return "unknown";
  return score > 75 ? "true" : score >= 50 ? "mixed" : "out";
}

function traitsOf(s: StudentMetrics): Trait[] {
  const b = s.fidelity.breakdown;
  const out: Trait[] = [];
  if (s.betrayals.length) out.push("treacherous");
  else if (s.loyalty.value === 1 && s.loyalty.n >= 1) out.push("loyal");
  if (b.attacksFirst.observed === "high") out.push("aggressive");
  else if (b.attacksFirst.observed === "very low") out.push("peaceful");
  if (b.hides.observed === "high") out.push("cautious");
  else if (b.hides.observed === "very low" && b.attacksFirst.observed !== "high") out.push("bold");
  if (b.proposesAlliances.observed === "high") out.push("sociable");
  if (b.acceptsAlliances.observed === "high") out.push("trusting");
  else if (b.acceptsAlliances.observed === "very low") out.push("wary");
  return out.slice(0, 2);
}

function bondFact(bonds: BondResult[]): Fact | null {
  const rank = (b: BondResult) => BOND_PRIORITY.indexOf(b.kind);
  const betrayed = bonds.filter((b) => b.outcome === "betrayed").sort((a, b) => rank(a) - rank(b))[0];
  if (betrayed) return { kind: "betrayed", with: betrayed.with };
  const honoured = bonds.filter((b) => b.outcome === "honoured" && b.how).sort((a, b) => rank(a) - rank(b))[0];
  return honoured ? { kind: honoured.how!, with: honoured.with } : null;
}

export function verdictOf(s: StudentMetrics): Verdict {
  const facts: Fact[] = [];
  const bond = bondFact(s.bonds);
  if (bond) facts.push(bond);
  const moments = s.fidelity.moments.length;
  const hasAttackRule = PROFILES[s.id]?.outOfCharacter.some((r) => r.kind === "attacks_first");
  if (moments) facts.push({ kind: "brokeCharacter", n: moments });
  else if (hasAttackRule && s.fidelity.breakdown.attacksFirst.rate.n >= MIN_BEHAVIOUR_N) facts.push({ kind: "neverAttackedFirst" });
  return {
    id: s.id,
    island: s.island,
    summary: summaryOf(s.fidelity.inCharacter.value),
    inCharacter: s.fidelity.inCharacter.value,
    traits: s.fidelity.inCharacter.value === null ? [] : traitsOf(s),
    facts,
    lowQualityPct: s.quality.decisions && s.quality.share < QUALITY_WARNING ? Math.round(s.quality.share * 100) : null,
    profileVersion: s.fidelity.profileVersion,
  };
}

const cap = (x: string) => x.charAt(0).toLocaleUpperCase() + x.slice(1);

/** The verdict as text in a language: summary sentence, facts sentence and, if needed, the data-quality caveat. */
export function verdictText(v: Verdict, lang: Lang): string {
  const t = translator(lang);
  const gender = ROSTER_BY_ID[v.id]?.gender;
  const summary = tFor(lang, `labVerdict.summary.${v.summary}` as TKey);
  const traits = t.list(v.traits.map((x) => tFor(lang, `labVerdict.traits.${x}` as TKey, { gender })));
  const parts = [v.traits.length ? tFor(lang, "labVerdict.withTraits", { summary, traits }) : tFor(lang, "labVerdict.plain", { summary })];
  const facts = v.facts.map((f) =>
    f.kind === "brokeCharacter"
      ? tnFor(lang, "labVerdict.facts.brokeCharacter" as PKey, f.n)
      : f.kind === "neverAttackedFirst"
        ? tFor(lang, "labVerdict.facts.neverAttackedFirst")
        : tFor(lang, `labVerdict.facts.${f.kind}` as TKey, { name: displayName(f.with), gender }),
  );
  if (facts.length) parts.push(`${cap(t.list(facts))}.`);
  if (v.lowQualityPct !== null) parts.push(tFor(lang, "labVerdict.lowQuality", { pct: v.lowQualityPct }));
  return parts.join(" ");
}
