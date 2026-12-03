// Bundles the chart-bake Web Worker (src/render/bake.worker.ts) into
// public/workers/bake.js. Runs before `next dev` and `next build` (predev /
// prebuild). Turbopack copies `new URL("./x.ts", import.meta.url)` as a raw
// asset instead of bundling it, so the worker gets its own esbuild bundle.
import { build } from "esbuild";

await build({
  entryPoints: ["src/render/bake.worker.ts"],
  outfile: "public/workers/bake.js",
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  tsconfig: "tsconfig.json",
  logLevel: "warning",
});
