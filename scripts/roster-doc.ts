// Generates docs/ROSTER.md from src/config/roster.ts so the doc never drifts.
// Run: npx tsx scripts/roster-doc.ts
import { writeFileSync } from "node:fs";
import { ROSTER, classLabel, displayName, resolveText } from "../src/config/roster";

const cell = (s: string) => s.replace(/\|/g, "\\|");
const names = (ids?: string[]) => (ids?.length ? ids.map((id) => `${id} ${displayName(id, "original")}`).join(", ") : "—");

const counts: Record<string, number> = {};
for (const r of ROSTER) counts[r.archetype] = (counts[r.archetype] ?? 0) + 1;

const L: string[] = [];
L.push("# Roster");
L.push("");
L.push("Generated from `src/config/roster.ts` by `npx tsx scripts/roster-doc.ts`. Do not edit by hand: change the roster and regenerate.");
L.push("");
L.push(`${ROSTER.length} students (${ROSTER.filter((r) => r.gender === "boy").length} boys, ${ROSTER.filter((r) => r.gender === "girl").length} girls). Archetypes drive the heuristic bots and combat skill (\`GAME.SKILL\`): ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}.`);
L.push("");
L.push("- **ID** is stable across names modes (`B` boy / `G` girl + class number). Prompts, events and the store use IDs.");
L.push("- **Anonymized** is the name used in anonymized mode; pitches resolve `{ID}` tokens to the active mode's names and drop `{ORIG:…}` text.");
L.push("- **Friends** are classmates the student trusts (accepted as allies by the bots, listed in the LLM prompt). **Seeks** are classmates the student looks for.");
L.push("- **Secret** marks private knowledge that appears only in that student's own prompt.");
L.push("");
L.push("| ID | Class no. | Name | Anonymized | Tags | Archetype | Friends | Seeks | Secret |");
L.push("|---|---|---|---|---|---|---|---|---|");
for (const r of ROSTER) {
  L.push(`| ${r.id} | ${classLabel(r.id)} | ${r.name} | ${r.anonName} | ${r.tags.join(", ")} | ${r.archetype} | ${cell(names(r.friends))} | ${cell(names(r.seeks))} | ${r.secret ? "yes" : "—"} |`);
}
L.push("");
L.push("## Personality pitches (original mode)");
L.push("");
for (const r of ROSTER) L.push(`- **${r.id} ${r.name}**: ${cell(resolveText(r.pitch, "original"))}`);
L.push("");
writeFileSync("docs/ROSTER.md", L.join("\n"));
console.log(`docs/ROSTER.md: ${ROSTER.length} students`);
