// Renders the /og route to public/og.png (1200×630). Run with the dev server up.
// Usage: npx tsx scripts/og.ts [--base http://localhost:3100]
import { chromium } from "playwright";

const base = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "http://localhost:3100";

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
  await page.goto(`${base}/og`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => (window as unknown as { __ogReady?: boolean }).__ogReady === true, null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  await page.screenshot({ path: "public/og.png", clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  console.log("public/og.png");
})();
