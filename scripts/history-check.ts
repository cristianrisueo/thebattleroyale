// Local history and session file check (BRLAB-9).
//   Node: fixture sessions (1 island, 2 islands, stopped) go through export and
//   import; the lab data (labFromEvents) must be identical before and after.
//   Browser: the same round trip through the IndexedDB history (save, load,
//   export, delete, import, upload state, whole-history export), in headless
//   Chromium against a tiny local server. No dev server needed.
//
//   npx tsx scripts/history-check.ts            # needs `npx playwright install chromium` once
//   npx tsx scripts/history-check.ts --node     # Node part only

import { createServer } from "node:http";
import { join } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { exportJson, importJson } from "../src/archive/format";
import { validateSession } from "../src/archive/schema";
import { fixtureSessions, labDump } from "./history-check-shared";

let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
};

function nodePart() {
  const { one, two, stopped } = fixtureSessions();
  for (const [label, s] of [["1 island", one], ["2 islands", two], ["stopped", stopped]] as const) {
    const before = labDump(s);
    const res = importJson(exportJson(s));
    check(`export then import gives identical lab data (${label})`, res.errors.length === 0 && res.sessions.length === 1 && labDump(res.sessions[0]) === before, res.errors[0] ?? `${Math.round(exportJson(s).length / 1024)} KB`);
    check(`events, assignment and quality survive (${label})`, JSON.stringify(res.sessions[0]?.islands) === JSON.stringify(s.islands) && JSON.stringify(res.sessions[0]?.quality) === JSON.stringify(s.quality));
  }
  const many = importJson(exportJson([one, stopped]));
  check("a file with several sessions imports each one", many.sessions.length === 2 && many.errors.length === 0);
  check("the archive accepts the complete session", validateSession(one).ok);
  const r = validateSession(stopped);
  check("the archive rejects the stopped session", !r.ok, r.ok ? "" : r.errors[0]);
  check("local import accepts the stopped session", validateSession(stopped, { allowIncomplete: true }).ok);
  check("data quality counts every decision", one.quality!.total.decisions === one.islands[0].events.filter((e) => e.type === "decision").length && one.quality!.total.decisions > 0, `${one.quality!.total.decisions} decisions, model share ${one.quality!.total.modelShare}`);
  const models = Object.values(two.quality!.models).reduce((n, c) => n + c.decisions, 0);
  check("per-model quality adds up to the total (2 islands)", models === two.quality!.total.decisions);
}

async function browserPart() {
  const bundle = await build({
    entryPoints: [join(process.cwd(), "scripts", "history-check-page.ts")],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
    logLevel: "silent",
  });
  const js = bundle.outputFiles[0].text;
  const server = createServer((req, res) => {
    if (req.url === "/check.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end(js);
    res.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><script src="/check.js"></script>');
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/`);
    const results = await page.evaluate(() => (window as unknown as { __historyCheck: Promise<{ label: string; ok: boolean; detail?: string }[]> }).__historyCheck);
    for (const r of results) check(`[browser] ${r.label}`, r.ok, r.detail);
    if (errors.length) check("[browser] no page errors", false, errors[0]);
  } finally {
    await browser.close();
    server.close();
  }
}

(async () => {
  nodePart();
  if (!process.argv.includes("--node")) await browserPart();
  console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
  process.exit(failed ? 1 : 0);
})();
