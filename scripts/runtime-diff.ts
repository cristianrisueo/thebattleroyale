/*
 * Cross-runtime check (BRLAB-13). Runs the same bot match in Node and in
 * browsers (Playwright: Chromium, Firefox, WebKit; the engine bundled with
 * esbuild) and reports the first event that differs, if any. Replay and the
 * determinism harness (Node) rely on every runtime playing a seed identically.
 *
 *   npx tsx scripts/runtime-diff.ts [--seeds DET-1,DET-2] [--n 0] [--browsers chromium,firefox,webkit]
 */
import { build } from "esbuild";
import { chromium, firefox, webkit } from "playwright";
import { Match } from "../src/engine/match";
import { HeuristicController } from "../src/engine/heuristics";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const N = Number(arg("--n", "0"));
const BROWSERS = arg("--browsers", "chromium").split(",").filter(Boolean) as (
  "chromium" | "firefox" | "webkit"
)[];
const SEEDS = [
  ...arg("--seeds", "DET-1,DET-2").split(",").filter(Boolean),
  ...Array.from({ length: N }, (_, i) => `RT-${i}`),
];

const ENTRY = `
import { Match } from "./src/engine/match";
import { HeuristicController } from "./src/engine/heuristics";
(globalThis as any).__run = (seed: string) => {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  m.runToEnd();
  return JSON.stringify(m.events);
};
`;

function runNode(seed: string): string {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  m.runToEnd();
  return JSON.stringify(m.events);
}

(async () => {
  const out = await build({
    stdin: { contents: ENTRY, loader: "ts", resolveDir: process.cwd() },
    bundle: true,
    format: "iife",
    target: "es2022",
    tsconfig: "tsconfig.json",
    write: false,
    logLevel: "warning",
  });
  const code = out.outputFiles[0].text;
  const nodeLogs = new Map(
    SEEDS.map((seed) => [
      seed,
      JSON.parse(runNode(seed)) as Record<string, unknown>[],
    ]),
  );
  let diffs = 0;
  for (const name of BROWSERS) {
    const b = await { chromium, firefox, webkit }[name].launch();
    const p = await b.newPage();
    await p.addScriptTag({ content: code });
    console.log(`# ${name} ${b.version()}`);
    for (const seed of SEEDS) {
      const node = nodeLogs.get(seed)!;
      const chrome = JSON.parse(
        await p.evaluate(
          (s) =>
            (globalThis as unknown as { __run: (s: string) => string }).__run(
              s,
            ),
          seed,
        ),
      ) as Record<string, unknown>[];
      const n = Math.min(node.length, chrome.length);
      let i = 0;
      while (i < n && JSON.stringify(node[i]) === JSON.stringify(chrome[i]))
        i++;
      if (i === n && node.length === chrome.length) {
        console.log(`${seed}: identical (${node.length} events)`);
        continue;
      }
      diffs++;
      console.log(
        `${seed}: first difference at event ${i} of ${node.length} (node) / ${chrome.length} (${name})`,
      );
      if (i > 0)
        console.log(`  previous: ${JSON.stringify(node[i - 1]).slice(0, 400)}`);
      console.log(`  node:     ${JSON.stringify(node[i]).slice(0, 600)}`);
      console.log(`  ${name}: ${JSON.stringify(chrome[i]).slice(0, 600)}`);
    }
    await b.close();
  }
  console.log(
    diffs
      ? `\n${diffs} seed runs differ`
      : `\nall ${SEEDS.length} seeds identical across Node and ${BROWSERS.join(", ")}`,
  );
  process.exit(diffs ? 1 : 0);
})();
