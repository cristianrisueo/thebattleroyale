/*
 * Class wall coverage check (BRLAB-26). The roster wall behind the landing,
 * the paper, the archive and the pre-game form must cover the whole viewport
 * with full rows only, at any size.
 *
 *   npx tsx scripts/wall-check.ts [--base http://localhost:3100]
 *
 * For every viewport and page it measures the wall grid ([data-class-wall])
 * from the DOM and asserts:
 *   - the first row starts at the grid's top padding;
 *   - every row is full (card count is a multiple of the column count);
 *   - the lowest card's bottom reaches the viewport height.
 * Prints PASS / FAIL / SKIP per case (SKIP when the page answers 404) and saves
 * a screenshot per case under shots/wall/ (gitignored). Exits 1 on any FAIL.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const arg = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const BASE = arg("--base", "http://localhost:3100").replace(/\/+$/, "");
const VIEWPORTS: [number, number][] = [
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1300],
  [3440, 1440],
  [390, 844],
];
const PAGES: [string, string][] = [
  ["landing", "/"],
  ["paper", "/paper"],
  ["archive", "/archive"],
  ["setup", "/?play"],
];
const DIR = "shots/wall";

type Measure = { found: boolean; cols: number; rows: number; count: number; full: boolean; firstTop: number; padTop: number; bottom: number };

async function main() {
  mkdirSync(DIR, { recursive: true });
  const browser = await chromium.launch();
  let failed = 0;
  for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    // tsx compiles with keepNames, which wraps the evaluated function's inner
    // helpers in __name(); define it in the page so page.evaluate runs as is.
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    const page = await ctx.newPage();
    for (const [name, path] of PAGES) {
      const vp = `${w}x${h}`;
      const tag = `${vp.padEnd(10)} ${name.padEnd(8)}`;
      const res = await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" }).catch(() => null);
      if (!res) {
        console.log(`FAIL ${tag} no response`);
        failed++;
        continue;
      }
      if (res.status() === 404) {
        console.log(`SKIP ${tag} 404`);
        continue;
      }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      const m: Measure = await page.evaluate(() => {
        const grid = document.querySelector<HTMLElement>("[data-class-wall]");
        const none = { found: false, cols: 0, rows: 0, count: 0, full: false, firstTop: 0, padTop: 0, bottom: 0 };
        if (!grid) return none;
        const cards = Array.from(grid.children) as HTMLElement[];
        if (!cards.length) return { ...none, found: true };
        // Layout boxes (offset*), so the cards' small rotations don't count.
        const gridTop = grid.getBoundingClientRect().top;
        const rel = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          const cx = r.top + r.height / 2;
          return { top: cx - el.offsetHeight / 2 - gridTop, bottom: cx + el.offsetHeight / 2 };
        };
        const tops = new Map<number, number>();
        let bottom = 0;
        for (const c of cards) {
          const p = rel(c);
          const key = Math.round(p.top);
          const row = [...tops.keys()].find((k) => Math.abs(k - key) <= 2) ?? key;
          tops.set(row, (tops.get(row) ?? 0) + 1);
          bottom = Math.max(bottom, p.bottom);
        }
        const rowsSorted = [...tops.entries()].sort((a, b) => a[0] - b[0]);
        const cols = rowsSorted[0][1];
        return {
          found: true,
          cols,
          rows: rowsSorted.length,
          count: cards.length,
          full: cards.length % cols === 0 && rowsSorted.every(([, n]) => n === cols),
          firstTop: rowsSorted[0][0],
          padTop: parseFloat(getComputedStyle(grid).paddingTop) || 0,
          bottom: Math.round(bottom),
        };
      });
      await page.screenshot({ path: `${DIR}/${vp}-${name}.png` });
      const problems: string[] = [];
      if (!m.found) problems.push("no [data-class-wall]");
      else {
        if (Math.abs(m.firstTop - m.padTop) > 1) problems.push(`first row at ${m.firstTop}, padding ${m.padTop}`);
        if (!m.full) problems.push("partial row");
        if (m.bottom < h) problems.push(`bottom ${m.bottom} < ${h}`);
      }
      const ok = problems.length === 0;
      if (!ok) failed++;
      console.log(
        `${ok ? "PASS" : "FAIL"} ${tag} cols=${m.cols} rows=${m.rows} count=${m.count} bottom=${m.bottom}${ok ? "" : `  (${problems.join("; ")})`}`,
      );
    }
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? `${failed} case(s) failed` : "all cases passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
