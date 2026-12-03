// Renders every student's manga-ink ID photo (and the instructor's) to static
// SVG files in public/portraits/. Deterministic: the same specs always produce
// the same files. Runs before every build (npm "prebuild"); the output is
// committed so the dev server needs no extra step.
// Usage: npx tsx scripts/gen-portraits.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PORTRAITS, ROSTER } from "../src/config/roster";
import { INSTRUCTOR_PORTRAIT } from "../src/config/portrait";
import { renderPortrait } from "../src/portrait/render";

const out = resolve("public/portraits");
mkdirSync(out, { recursive: true });
let bytes = 0;
for (const r of ROSTER) {
  const svg = renderPortrait(PORTRAITS[r.id], { girl: r.gender === "girl", seed: r.id });
  writeFileSync(`${out}/${r.id}.svg`, svg);
  bytes += svg.length;
}
const inst = renderPortrait(INSTRUCTOR_PORTRAIT, { girl: false, seed: "SAKAMOCHI" });
writeFileSync(`${out}/instructor.svg`, inst);
bytes += inst.length;
console.log(`portraits: ${ROSTER.length + 1} files, ${(bytes / 1024).toFixed(0)} KiB → public/portraits/`);
