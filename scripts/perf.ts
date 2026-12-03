/*
 * Frame-rate probe (§16). Opens the live game (no AI) in Chromium with the GPU,
 * seeks to mid-match and endgame, and reports average fps and 1% low over 10 s
 * windows from the scene's own frame timer, plus the scene's CPU cost per frame.
 *
 *   npx tsx scripts/perf.ts [1440x900,1920x1080] [photo|nopost|nopanel]
 *   DPR=1 npx tsx scripts/perf.ts 1920x1080
 */
import { GAME } from "../src/config/game";
import { chromium } from "playwright";

type Scene = { resetFrameStats: () => void; frameStats: () => { avg: number; low1: number; frames: number }; cpuStats: () => { mean: number; max: number } };
type BR = { seek: (ms: number) => void; runner: () => { scene: Scene } };

(async () => {
  const b = await chromium.launch({ channel: process.env.CHANNEL ?? "chromium", args: ["--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
  const dpr = Number(process.env.DPR ?? 2);
  for (const vp of (process.argv[2] ?? "1440x900,1920x1080").split(",")) {
    const [w, h] = vp.split("x").map(Number);
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage();
    await p.goto(`${process.env.BASE ?? "http://localhost:3100"}/?shots=1`, { waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    await p.getByRole("button", { name: /watch without ai/i }).click();
    await p.waitForTimeout(1500);
    await p.keyboard.press("Escape");
    const mode = process.argv[3];
    if (mode === "photo") await p.keyboard.press("h");
    if (mode === "nopost") await p.addStyleTag({ content: ".map-grain,.map-band,.map-scanlines,.map-vignette{display:none!important}" });
    if (mode === "nopanel") await p.addStyleTag({ content: "section.panel{display:none!important}" });
    for (const ms of [120_000, Math.round(GAME.MATCH_MS * 0.4), Math.round(GAME.MATCH_MS * 0.7)]) {
      await p.evaluate((t) => (window as unknown as { __br: BR }).__br.seek(t), ms);
      await p.waitForTimeout(2000);
      await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.resetFrameStats());
      await p.waitForTimeout(10_500);
      const st = await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.frameStats());
      const cpu = await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.cpuStats());
      console.log(`${vp}@${dpr}x t=${ms / 1000}s  avg ${st.avg.toFixed(1)} fps  1% low ${st.low1.toFixed(1)}  scene cpu ${cpu.mean.toFixed(2)} ms (max ${cpu.max.toFixed(1)})`);
    }
    await p.close();
  }
  await b.close();
})();
