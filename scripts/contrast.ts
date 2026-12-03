// Contrast check (polish §1): the signal mark, with its ink keyline, must reach
// ≥ 4.5:1 against every land fill (and the sea). The keyline is what the mark
// actually touches, so we check signal↔keyline and keyline↔fill separation too.
// Usage: npx tsx scripts/contrast.ts
import { HEX, contrast } from "../src/render/palette";

const fills = ["landBase", "landForest", "landHill", "landVillage", "landSand", "landBuilding", "seaDeep", "seaMid", "seaShallow"] as const;
let ok = true;
console.log("signal mark (#F2EEE3) with ink keyline (#16150F)");
console.log(`  signal ↔ keyline ${contrast(HEX.signal, HEX.ink).toFixed(2)}:1`);
for (const f of fills) {
  const direct = contrast(HEX.signal, HEX[f]);
  const key = contrast(HEX.ink, HEX[f]);
  // With the keyline the signal only ever touches ink; the keyline itself must
  // separate from the fill as a non-text UI edge (≥ 3:1) where direct contrast is short.
  const viaKey = contrast(HEX.signal, HEX.ink) >= 4.5 && key >= 3;
  const pass = direct >= 4.5 || viaKey;
  ok &&= pass;
  console.log(`  ${f.padEnd(13)} ${HEX[f]}  signal ${direct.toFixed(2)}:1  keyline ${key.toFixed(2)}:1  ${pass ? (direct >= 4.5 ? "PASS" : "PASS (via keyline)") : "FAIL"}   amber ${contrast(HEX.amber, HEX[f]).toFixed(2)}:1`);
}
process.exit(ok ? 0 : 1);
