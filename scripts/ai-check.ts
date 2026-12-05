// M4 verification: one short real AI match in the local dev browser.
// The key is read from BR_SPIKE_KEY and typed into the (masked) Anthropic key
// field of the start form (BRLAB-10); it is never printed, logged or written
// anywhere. The lab has no spending cap, so the run is bounded by --seconds and
// ends by leaving the page (no further calls).
// Usage: npx tsx scripts/ai-check.ts [--seconds 75] [--model claude-haiku-5-5]

import { chromium } from "playwright";
import { MODELS } from "../src/config/models";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const SECONDS = Number(arg("seconds", "75"));
const MODEL = arg("model", "claude-haiku-5-5");
const BASE = arg("base", "http://localhost:3100");

async function main() {
  const key = process.env.BR_SPIKE_KEY;
  if (!key) throw new Error("BR_SPIKE_KEY not set");
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
  await page.goto(`${BASE}/?play`, { waitUntil: "networkidle" }); // "/" is the landing page since BRLAB-8
  const label = MODELS.find((m) => m.id === MODEL)?.label;
  if (!label) throw new Error(`unknown model ${MODEL}`);
  await page.getByLabel("Anthropic API key").fill(key);
  await page.getByRole("button", { name: /^verify$/i }).first().click();
  await page.waitForFunction(() => /Verified|denied|rejected/i.test(document.body.innerText), null, { timeout: 20_000 });
  if (!(await page.evaluate(() => document.body.innerText.includes("Verified")))) throw new Error("key not verified");
  // Untick the defaults, then tick only MODEL.
  for (const box of await page.getByRole("checkbox", { checked: true }).all()) {
    if (!(await box.evaluate((el) => !!el.closest("label")?.textContent?.match(/remember/i)))) await box.uncheck();
  }
  await page.getByRole("checkbox", { name: new RegExp(`^${label.replace(/\./g, "\\.")}\\b`) }).check();
  const est = await page.evaluate(() => (document.body.innerText.match(/\$[\d.]+\s*[–-]\s*\$[\d.]+/) ?? [""])[0]);
  console.log(`estimate shown: ${est.replace(/\s+/g, " ")}`);
  await page.getByRole("button", { name: /begin the program/i }).click();
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  const t0 = Date.now();
  while (Date.now() - t0 < SECONDS * 1000) {
    await page.waitForTimeout(15_000);
    const s = await page.evaluate(() => {
      const r = (window as unknown as { __br: { runner: () => { stats: { costUsd: number; decisions: number; byOutcome: Record<string, number> }; match: { t: number } } } }).__br.runner();
      return { t: Math.round(r.match.t / 1000), cost: r.stats.costUsd, decisions: r.stats.decisions, byOutcome: r.stats.byOutcome };
    });
    console.log(`t=${s.t}s cost=$${s.cost.toFixed(4)} decisions=${s.decisions} ${JSON.stringify(s.byOutcome)}`);
  }
  await page.evaluate(() => (window as unknown as { __br: { selectFirstAlive: () => void } }).__br.selectFirstAlive());
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "shots/ai-check.png" });
  const sample = await page.evaluate(() => {
    const r = (window as unknown as { __br: { runner: () => { match: { events: { type: string; source?: string; outcome?: string; id?: string; action?: string; thought?: string; detail?: string; text?: string; latencyMs?: number }[] }; stats: unknown } } }).__br.runner();
    const ev = r.match.events;
    const llm = ev.filter((e) => e.type === "decision" && e.source === "llm");
    const lat = llm.map((e) => e.latencyMs ?? 0).sort((a, b) => a - b);
    return {
      stats: r.stats,
      medianLatencyMs: lat[Math.floor(lat.length / 2)] ?? null,
      thoughts: llm.slice(-8).map((e) => `${e.id} ${e.action}: ${e.thought}`),
      fallbacks: ev.filter((e) => e.type === "decision" && e.outcome !== "ok" && e.outcome !== "heuristic").slice(-5).map((e) => `${e.outcome} ${e.detail ?? ""}`),
      refusals: ev.filter((e) => e.type === "refusal").length,
      banner: document.body.innerText.match(/PA[\s\S]{0,40}\n([^\n]{20,300})/)?.[1] ?? null,
    };
  });
  console.log(JSON.stringify(sample, null, 2));
  // Leave the page: stop the match so no further calls are made.
  await page.goto("about:blank");
  await browser.close();
}

main().catch((e) => {
  console.error("ai-check failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
