// Bundles the Web Workers into public/workers/. Runs before `next dev` and
// `next build` (predev / prebuild). Turbopack copies
// `new URL("./x.ts", import.meta.url)` as a raw asset instead of bundling it,
// so each worker gets its own esbuild bundle:
//   - src/render/bake.worker.ts → public/workers/bake.js (chart bake)
//   - src/engine/worker.ts      → public/workers/match.js (one battle per worker, two islands in parallel, BRLAB-7)
import { existsSync } from "node:fs";
import { build } from "esbuild";

const common = { bundle: true, format: "iife", target: "es2022", minify: true, tsconfig: "tsconfig.json", logLevel: "warning" };

await build({ ...common, entryPoints: ["src/render/bake.worker.ts"], outfile: "public/workers/bake.js" });
// The match worker lands with BRLAB-7; until then the island runs on the main thread.
if (existsSync("src/engine/worker.ts")) {
  await build({ ...common, entryPoints: ["src/engine/worker.ts"], outfile: "public/workers/match.js" });
}
