// Determinism gate: the same bot seed must give the same event log.
// Runs each seed twice with the heuristic bots and compares sha256 hashes of
// the full event log. Imports the engine from the target checkout (a teammate's
// worktree), while this script always runs from the lead's checkout.
//
// Usage: npx tsx scripts/harness/checks/determinism.ts [root=cwd] [--seeds DET-1,DET-2]

import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const root = resolve(args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--seeds") ?? process.cwd());
const si = args.indexOf("--seeds");
const seeds = si >= 0 ? args[si + 1].split(",") : ["DET-1", "DET-2"];

(async () => {
  const { Match } = await import(pathToFileURL(`${root}/src/engine/match.ts`).href);
  const { HeuristicController } = await import(pathToFileURL(`${root}/src/engine/heuristics.ts`).href);

  const run = (seed: string) => {
    const m = new Match({ seed });
    m.controller = new HeuristicController();
    m.runToEnd();
    return { n: m.events.length as number, hash: createHash("sha256").update(JSON.stringify(m.events)).digest("hex") };
  };

  let ok = true;
  for (const seed of seeds) {
    const a = run(seed);
    const b = run(seed);
    const same = a.hash === b.hash && a.n === b.n;
    ok &&= same;
    console.log(`${same ? "ok  " : "FAIL"} ${seed}: ${a.n} events ${a.hash.slice(0, 12)} / ${b.n} events ${b.hash.slice(0, 12)}`);
  }
  if (!ok) {
    console.log("Bot matches are not deterministic per seed. All randomness must go through the seeded Rng (no Math.random, Date.now or iteration over unordered state).");
    process.exit(1);
  }

  // Replay guard (BRLAB-13): archived sessions replay exactly only on the engine
  // version that recorded them. If the target's bot logs differ from the lead
  // checkout's (main), the target must also bump ENGINE_VERSION.
  const lead = resolve(new URL("../../..", import.meta.url).pathname);
  if (lead !== root) {
    const version = async (dir: string) => {
      try {
        return (await import(pathToFileURL(`${dir}/src/engine/version.ts`).href)).ENGINE_VERSION as number;
      } catch {
        return undefined;
      }
    };
    const { Match: LeadMatch } = await import(pathToFileURL(`${lead}/src/engine/match.ts`).href);
    const { HeuristicController: LeadBots } = await import(pathToFileURL(`${lead}/src/engine/heuristics.ts`).href);
    const runLead = (seed: string) => {
      const m = new LeadMatch({ seed });
      m.controller = new LeadBots();
      m.runToEnd();
      return createHash("sha256").update(JSON.stringify(m.events)).digest("hex");
    };
    const changed = seeds.filter((seed) => run(seed).hash !== runLead(seed));
    const [vt, vl] = [await version(root), await version(lead)];
    if (changed.length && vt !== undefined && vt === vl) {
      console.log(`FAIL bot logs differ from main on ${changed.join(", ")} but ENGINE_VERSION is still ${vt}. Archived sessions would no longer replay exactly: bump ENGINE_VERSION in src/engine/version.ts (see its rule) and say why in the report.`);
      process.exit(1);
    }
    console.log(changed.length ? `ok   bot logs changed vs main; ENGINE_VERSION ${vl} -> ${vt}` : `ok   bot logs match main (ENGINE_VERSION ${vt})`);
  }
})().catch((e) => {
  console.log(`Determinism check crashed: ${e instanceof Error ? e.message : String(e)}`);
  console.log("If the engine API changed (Match options, controllers), message the lead: scripts/harness/checks/determinism.ts belongs to the lead.");
  process.exit(1);
});
