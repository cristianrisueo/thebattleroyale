/*
 * Visual QA loop. Opens /playground and the live game (Watch without AI) at
 * 1440×900 and 1920×1080 and saves PNGs to shots/ (gitignored).
 *
 *   npx tsx scripts/shots.ts [--base http://localhost:3100] [--only playground|game|parity] [--sections a,b]
 *
 * --only parity: every screen of docs/ux/prototype.html next to the app's
 * version, as shots/<vp>/parity/<screen>-proto.png and <screen>-app.png. A bot
 * match covers landing, paper, setup, opening, game and end; the lab, the
 * character file and the Both view need model turns, so pass
 * --replay <local:id|archive:id> to take them from a replayed session
 * (without it they are shot from bot matches and named *-app-bots.png; Both
 * comes from a two-island bot session started through window.__br.botSession).
 */
import { GAME } from "../src/config/game";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const BASE = arg("--base", "http://localhost:3100");
const ONLY = arg("--only", "all");
const SECTIONS = arg("--sections", "");
const REPLAY = arg("--replay", "");
const SCREENS = ["landing", "paper", "setup", "opening", "game", "both", "lab", "file", "archive", "end"] as const;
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
  // The game exposes a dev hook (window.__br) to fast-forward in shots mode.
  type BR = { seek: (ms: number) => void; runner: () => { match: { t: number; ended: boolean; students: { id: string; x: number; y: number; alive: boolean; departed: boolean }[] } } | null };
  const seek = (ms: number) => page.evaluate((t) => (window as unknown as { __br: BR }).__br.seek(t), ms);
  const shot = async (name: string) => {
    await page.screenshot({ path: `${dir}/game-${name}.png` });
    console.log(`  ${dir}/game-${name}.png`);
  };
  const studentAt = (id: string) =>
    page.evaluate((sid) => {
      const r = (window as unknown as { __br: BR }).__br.runner()!;
      const s = r.match.students.find((x) => x.id === sid)!;
      const c = document.querySelector("canvas")!.getBoundingClientRect();
      const k = c.width / 1000;
      return { x: c.left + s.x * k, y: c.top + s.y * k, alive: s.alive, t: r.match.t };
    }, id);

  for (const [name, ms] of [["departure", 9_000], ["early", 75_000]] as const) {
    await seek(ms);
    await page.waitForTimeout(1600);
    await shot(name);
  }

  // Hover tooltip with target lock, then photo mode (H) and the keys overlay (?).
  {
    const id = await page.evaluate(() => {
      const r = (window as unknown as { __br: BR }).__br.runner()!;
      return r.match.students.find((x) => x.alive && x.departed)!.id;
    });
    const q = await studentAt(id);
    await page.mouse.move(q.x, q.y);
    await page.waitForTimeout(500);
    await shot("hover");
    await page.mouse.move(5, 5);
    await page.keyboard.press("h");
    await page.waitForTimeout(900);
    await shot("photo");
    await page.keyboard.press("h");
    await page.keyboard.press("?");
    await page.waitForTimeout(300);
    await shot("keys");
    await page.keyboard.press("?");
  }

  // Dossier flow: click a real dot on the map (not the dev hook), watch it update, let the student die,
  // swap to their killer from the file, close back to the Program Log.
  await seek(120_000);
  await page.waitForTimeout(600);
  const pickId = await page.evaluate(() => {
    const r = (window as unknown as { __br: BR }).__br.runner()!;
    const alive = r.match.students.filter((x) => x.alive && x.departed);
    return alive[Math.floor(alive.length / 2)].id;
  });
  let p = await studentAt(pickId);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(900);
  await shot("dossier-1-open");
  await seek(140_000);
  await page.waitForTimeout(900);
  await shot("dossier-2-live");
  for (let t = 150_000; t <= GAME.MATCH_MS; t += 5_000) {
    await seek(t);
    p = await studentAt(pickId);
    if (!p.alive) break;
  }
  await page.waitForTimeout(1200);
  await shot("dossier-3-deceased");
  const killer = page.locator("article:visible button[title$='open file']").first();
  if (await killer.count()) {
    await killer.click();
    await page.waitForTimeout(900);
    await shot("dossier-4-swap");
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(900);
  await shot("log-1-back");
  // Scroll the log down, let entries arrive: the pill must appear and the view must not jump.
  await page.mouse.move(p.x + 900, 500);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(300);
  const now = await page.evaluate(() => (window as unknown as { __br: BR }).__br.runner()!.match.t);
  await seek(now + 25_000);
  await page.waitForTimeout(900);
  await shot("log-2-pill");

  for (const [name, ms] of [["late", GAME.MATCH_MS * 0.8], ["final-minute", GAME.MATCH_MS - 50_000], ["end", GAME.MATCH_MS + 10_000]] as const) {
    await seek(ms);
    await page.waitForTimeout(name === "end" ? 6000 : 1600);
    await shot(name);
  }
  const review = page.getByRole("button", { name: /review the (full )?record/i });
  if (await review.count()) {
    await review.click();
    await page.waitForTimeout(1200);
    await shot("review");
  }
}


async function parity(page: Page, base: string) {
  const dir = `${base}/parity`;
  mkdirSync(dir, { recursive: true });
  const saved: string[] = [];
  const shot = async (name: string) => {
    await settle(page, 400);
    await page.screenshot({ path: `${dir}/${name}.png` });
    saved.push(name);
  };
  // The prototype, one anchor per screen.
  const proto = `file://${resolve("docs/ux/prototype.html")}`;
  for (const id of SCREENS) {
    await page.goto(`${proto}#${id}`);
    await settle(page, 700);
    await page.screenshot({ path: `${dir}/${id}-proto.png` });
  }
  // Static routes.
  for (const [id, path] of [["landing", "/"], ["paper", "/paper"], ["archive", "/archive"], ["setup", "/?play"]] as const) {
    const res = await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    if (!res || res.status() >= 400) {
      console.log(`  ${id}: ${path} answered ${res?.status() ?? "nothing"}, skipped`);
      continue;
    }
    await settle(page, 1500);
    await shot(`${id}-app`);
  }
  // A bot match: opening, game, end (and the model-only screens when no replay is given).
  type BR = { seek: (ms: number) => void };
  const seek = (ms: number) => page.evaluate((t) => (window as unknown as { __br: BR }).__br.seek(t), ms);
  const click = async (name: RegExp, what: string) => {
    const b = page.getByRole("button", { name }).first();
    if (!(await b.count())) {
      console.log(`  ${what}: no button ${name}, skipped`);
      return false;
    }
    await b.click();
    await page.waitForTimeout(900);
    return true;
  };
  const modelScreens = async (suffix: string) => {
    if (await click(/^lab$/i, "lab")) await shot(`lab-${suffix}`);
    const student = page.locator("button[title$='open file']:visible").first();
    if (await student.count()) {
      await student.click();
      await page.waitForTimeout(900);
      await shot(`file-${suffix}`);
      await page.keyboard.press("Escape");
    } else console.log("  file: no student to open, skipped");
    if (await click(/^game$/i, "game mode") && (await click(/^both$/i, "both"))) await shot(`both-${suffix}`);
  };
  await page.goto(`${BASE}/?play&shots=1`, { waitUntil: "networkidle" });
  await settle(page, 1200);
  if (await click(/watch without ai/i, "bot match")) {
    await page.waitForTimeout(1300);
    await shot("opening-app");
    await page.keyboard.press("Escape");
    await seek(75_000);
    await page.waitForTimeout(1600);
    await shot("game-app");
    if (!REPLAY) await modelScreens("app-bots");
    await click(/^game$/i, "game mode");
    await seek(GAME.MATCH_MS + 10_000);
    await page.waitForTimeout(6000);
    await shot("end-app");
  }
  // Both: a two-island session played by bots (the dev hook; no keys, no spending).
  if (!REPLAY) {
    await page.goto(`${BASE}/?play&shots=1`, { waitUntil: "networkidle" });
    await settle(page, 1000);
    await page.evaluate(() => (window as unknown as { __br: { botSession: (m: string[]) => void } }).__br.botSession(["claude-haiku-5-5", "claude-sonnet-5-5", "gpt-6-luna"]));
    await page.waitForTimeout(1500);
    await page.keyboard.press("Escape");
    if (await click(/^both$/i, "both")) {
      await seek(110_000);
      await page.waitForTimeout(1600);
      await shot("both-app-bots");
    }
  }
  // Model screens from a replayed session.
  if (REPLAY) {
    await page.goto(`${BASE}/?play&replay=${encodeURIComponent(REPLAY)}`, { waitUntil: "networkidle" });
    await settle(page, 1200);
    await click(/check and replay|replay/i, "replay gate");
    await page.waitForTimeout(12_000);
    await modelScreens("app");
  }
  console.log(`  ${dir}: ${saved.length} app shots next to ${SCREENS.length} prototype screens (${saved.join(", ")})`);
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
    if (ONLY === "parity") await parity(page, dir);
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
