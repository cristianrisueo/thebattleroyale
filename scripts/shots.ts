/*
 * Visual QA loop. Opens /playground and the live game (Watch without AI) at
 * 1440×900 and 1920×1080 and saves PNGs to shots/ (gitignored).
 *
 *   npx tsx scripts/shots.ts [--base http://localhost:3100] [--only playground|game] [--sections a,b]
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const BASE = arg("--base", "http://localhost:3100");
const ONLY = arg("--only", "all");
const SECTIONS = arg("--sections", "");
const VIEWPORTS = arg("--vp", "1440x900,1920x1080")
  .split(",")
  .map((v) => v.split("x").map(Number) as [number, number]);

async function settle(page: Page, ms = 600) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

async function playground(page: Page, dir: string) {
  await page.goto(`${BASE}/playground`, { waitUntil: "networkidle" });
  await settle(page, 2500);
  const ids = SECTIONS ? SECTIONS.split(",") : await page.$$eval("section[id]", (els) => els.map((e) => e.id));
  for (const id of ids) {
    const el = await page.$(`section#${id}`);
    if (!el) continue;
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(id === "island" ? 2500 : 900);
    await el.screenshot({ path: `${dir}/pg-${id}.png` });
    console.log(`  ${dir}/pg-${id}.png`);
  }
}

async function game(page: Page, dir: string) {
  await page.goto(`${BASE}/?shots=1`, { waitUntil: "networkidle" });
  await settle(page, 1500);
  await page.screenshot({ path: `${dir}/game-0-pregame.png` });
  console.log(`  ${dir}/game-0-pregame.png`);
  const watch = page.getByRole("button", { name: /watch without ai/i });
  if (!(await watch.count())) return;
  await watch.click();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${dir}/game-1-opening.png` });
  await page.keyboard.press("Escape");
  // The game exposes a dev hook to fast-forward in shots mode.
  const moments: [string, number][] = [
    ["departure", 9_000],
    ["early", 75_000],
    ["mid", 190_000],
    ["late", 330_000],
    ["end", 430_000],
  ];
  for (const [name, ms] of moments) {
    await page.evaluate((t) => (window as unknown as { __br?: { seek: (ms: number) => void } }).__br?.seek(t), ms);
    await page.waitForTimeout(name === "end" ? 6000 : 1600);
    if (name === "mid") {
      await page.evaluate(() => (window as unknown as { __br?: { selectFirstAlive: () => void } }).__br?.selectFirstAlive());
      await page.waitForTimeout(900);
    }
    await page.screenshot({ path: `${dir}/game-${name}.png` });
    console.log(`  ${dir}/game-${name}.png`);
  }
}

async function main() {
  const browser = await chromium.launch();
  for (const [w, h] of VIEWPORTS) {
    const dir = `shots/${w}x${h}`;
    mkdirSync(dir, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("  [pageerror]", e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log("  [console]", m.text().slice(0, 200));
    });
    if (ONLY === "all" || ONLY === "playground") await playground(page, dir);
    if (ONLY === "all" || ONLY === "game") await game(page, dir);
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
