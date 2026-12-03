// Anonymized-mode leak check: everything an agent or spectator would read in an
// anonymized match must be free of novel names and references.
// Usage: npx tsx scripts/anon-check.ts

import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";
import { ROSTER, NOVEL_NAME_PARTS, assertAnonNamesClean, resolveText } from "../src/config/roster";
import { buildSystem, renderObservation } from "../src/agents/prompt";
import { openingLines } from "../src/ui/Opening";

const banned = [...NOVEL_NAME_PARTS, "takami", "battle royale", "shiroiwa", "kagawa", "sakamochi", "zuki", "third man", "greater east asia"];
const leaks: string[] = [];
const scan = (where: string, text: string) => {
  const lower = text.toLowerCase();
  for (const b of banned) if (new RegExp(`\\b${b}\\b`).test(lower)) leaks.push(`${where}: "${b}"`);
};

for (const p of assertAnonNamesClean()) leaks.push(`roster: ${p}`);
for (const r of ROSTER) {
  for (const block of buildSystem(r.id, "anonymized")) scan(`system ${r.id}`, block.text);
  scan(`pitch ${r.id}`, resolveText(r.pitch, "anonymized"));
}
openingLines("anonymized").forEach((l, i) => scan(`opening line ${i}`, l));

const m = new Match({ seed: "ANON-CHECK", namesMode: "anonymized" });
m.controller = new HeuristicController();
let observations = 0;
m.onEvent((e) => {
  if (e.type === "announcement") scan(`announcement t=${e.t}`, `${e.speaker} ${e.text}`);
  if (e.type === "say") scan(`say t=${e.t}`, e.text);
  if (e.type === "decision") {
    scan(`thought t=${e.t}`, e.thought);
    if (observations < 200 && e.t % 7 === 0) {
      observations++;
      scan(`observation ${e.id} t=${e.t}`, renderObservation(m.observe(e.id, e.trigger)));
    }
  }
});
m.runToEnd();
console.log(`scanned ${ROSTER.length} prompts, ${observations} observations, full event log of an anonymized match`);
console.log(leaks.length ? `LEAKS (${leaks.length}):\n${[...new Set(leaks)].slice(0, 30).join("\n")}` : "no leaks");
