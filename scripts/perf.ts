/*
 * Frame-rate probe (§16). Opens the live game (no AI) in Chromium with the GPU,
 * seeks to mid-match and endgame, and reports average fps and 1% low over 10 s
 * windows from the scene's own frame timer, plus the scene's CPU cost per frame.
 *
 * Mode `two` starts a 4-model bot session instead (two islands in parallel, one
 * Web Worker per battle, BRLAB-7) and probes the island on view while the other
 * runs; it also reports main-thread long tasks and where each island runs.
 *
 *   npx tsx scripts/perf.ts [1440x900,1920x1080] [photo|nopost|nopanel|two]
 *   DPR=1 npx tsx scripts/perf.ts 1920x1080
 */
import { GAME } from "../src/config/game";
import { MODELS } from "../src/config/models";
import { chromium } from "playwright";

type Scene = { resetFrameStats: () => void; frameStats: () => { avg: number; low1: number; frames: number }; cpuStats: () => { mean: number; max: number } };
type BR = { seek: (ms: number) => void; runner: () => { scene: Scene } };
type SessionModule = {
  startSession: (s: unknown) => unknown;
  useSession: { getState: () => { session: { islands: { island: number; mode: string; ended: boolean; alive: number; unseenDeaths: number }[] } | null } };
};
type W = { __br: BR; __brSession: () => Promise<SessionModule>; __longTasks?: number[] };

(async () => {
  const b = await chromium.launch({ channel: process.env.CHANNEL ?? "chromium", args: ["--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
  const dpr = Number(process.env.DPR ?? 2);
  const mode = process.argv[3];
  const two = mode === "two";
  for (const vp of (process.argv[2] ?? "1440x900,1920x1080").split(",")) {
    const [w, h] = vp.split("x").map(Number);
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage();
    p.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
    // "/" is the landing page since BRLAB-8; the game is at "/?play".
    await p.goto(`${process.env.BASE ?? "http://localhost:3100"}/?play&shots=1`, { waitUntil: "networkidle" });
    await p.waitForTimeout(1000);
    // Main-thread long tasks (> 50 ms), reported per window in both modes.
    await p.evaluate(() => {
      const win = window as unknown as W;
      win.__longTasks = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => win.__longTasks!.push(e.duration))).observe({ type: "longtask", buffered: false });
    });
    if (two) {
      const models = MODELS.slice(0, 4).map((m) => m.id);
      await p.evaluate(async (ms) => {
        const win = window as unknown as W;
        const mod = await win.__brSession();
        mod.startSession({ seed: "PERF-TWO", aiEnabled: false, model: null, effort: null, models: ms, spendCapUsd: 0, estimate: null });
      }, models);
    } else {
      await p.getByRole("button", { name: /watch without ai/i }).click();
    }
    await p.waitForTimeout(1500);
    await p.keyboard.press("Escape");
    if (mode === "photo") await p.keyboard.press("h");
    if (mode === "nopost") await p.addStyleTag({ content: ".map-grain,.map-band,.map-scanlines,.map-vignette{display:none!important}" });
    if (mode === "nopanel") await p.addStyleTag({ content: "section.panel{display:none!important}" });
    for (const ms of [120_000, Math.round(GAME.MATCH_MS * 0.4), Math.round(GAME.MATCH_MS * 0.7)]) {
      await p.evaluate((t) => (window as unknown as W).__br.seek(t), ms);
      await p.waitForTimeout(2000);
      await p.evaluate(() => {
        const win = window as unknown as W;
        win.__br.runner().scene.resetFrameStats();
        if (win.__longTasks) win.__longTasks.length = 0;
      });
      await p.waitForTimeout(10_500);
      const st = await p.evaluate(() => (window as unknown as W).__br.runner().scene.frameStats());
      const cpu = await p.evaluate(() => (window as unknown as W).__br.runner().scene.cpuStats());
      const lt = await p.evaluate(() => (window as unknown as W).__longTasks ?? []);
      let extra = `  long tasks ${lt.length} (max ${lt.length ? Math.max(...lt).toFixed(0) : 0} ms)`;
      if (two) {
        const islands = await p.evaluate(async () => (await (window as unknown as W).__brSession()).useSession.getState().session?.islands ?? []);
        extra += `  ${islands.map((i) => `island ${i.island} ${i.mode} ${i.ended ? "ended" : `${i.alive} alive`}`).join(" · ")}`;
      }
      console.log(`${vp}@${dpr}x${two ? " two" : ""} t=${ms / 1000}s  avg ${st.avg.toFixed(1)} fps  1% low ${st.low1.toFixed(1)}  scene cpu ${cpu.mean.toFixed(2)} ms (max ${cpu.max.toFixed(1)})${extra}`);
    }
    await p.close();
  }
  await b.close();
})();
