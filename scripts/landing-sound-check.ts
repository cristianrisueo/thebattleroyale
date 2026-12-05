// Landing sound check: the speaker in the landing top bar and the one-shot
// motif on the first gesture. Wraps AudioContext in the page to count contexts,
// oscillators (the motif) and buffer sources (the island ambience), then checks:
//   - no console errors;
//   - no AudioContext before the first gesture (mouse movement and scroll do not count);
//   - first click elsewhere: one context, the motif plays, no ambience, the pending pulse stops;
//   - at most once per page load (a second click adds nothing);
//   - keyboard: Tab does not count (a keyboard user can reach the speaker first), a letter key does;
//   - muted before: silence, no context at all;
//   - a speaker click as first gesture: mutes, plays nothing, creates no context;
//   - BEGIN THE PROGRAM opens the start form; WATCH (?shots) still starts a match with ambience;
//   - the top bar neither wraps nor overlaps at the six viewports of scripts/wall-check.ts.
// Usage: npx tsx scripts/landing-sound-check.ts [--base https://thebattleroyale.net]
import { chromium, type Browser, type Page } from "playwright";

const base = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "http://localhost:3100";
const VIEWPORTS: [number, number][] = [
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1300],
  [3440, 1440],
  [390, 844],
];

type Snd = { ctx: number; osc: number; src: number; state: string };
const errors: string[] = [];
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const INSTRUMENT = () => {
  const w = window as unknown as { __snd: { ctx: number; osc: number; src: number; last: AudioContext | null }; AudioContext: typeof AudioContext };
  w.__snd = { ctx: 0, osc: 0, src: 0, last: null };
  const Orig = w.AudioContext;
  w.AudioContext = class extends Orig {
    constructor(o?: AudioContextOptions) {
      super(o);
      w.__snd.ctx++;
      w.__snd.last = this;
    }
    createOscillator() {
      w.__snd.osc++;
      return super.createOscillator();
    }
    createBufferSource() {
      w.__snd.src++;
      return super.createBufferSource();
    }
  };
};

async function open(b: Browser, path: string, opts: { muted?: boolean; vp?: [number, number] } = {}): Promise<Page> {
  const [width, height] = opts.vp ?? [1440, 900];
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(INSTRUMENT);
  if (opts.muted) await ctx.addInitScript(() => localStorage.setItem("br.sound", JSON.stringify({ enabled: false, volume: 0.6 })));
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && errors.push(`${path}: ${m.text().slice(0, 200)}`));
  p.on("pageerror", (e) => errors.push(`${path}: ${e.message.slice(0, 200)}`));
  await p.goto(base + path, { waitUntil: "networkidle" });
  await p.waitForTimeout(600);
  return p;
}

const snd = (p: Page) =>
  p.evaluate((): Snd => {
    const s = (window as unknown as { __snd: { ctx: number; osc: number; src: number; last: AudioContext | null } }).__snd;
    return { ctx: s.ctx, osc: s.osc, src: s.src, state: s.last?.state ?? "none" };
  });
const speaker = (p: Page) => p.locator("main header [data-sound-controls] button");
const pending = (p: Page) => p.locator("main header [data-sound-controls] svg.sound-pending").count();
const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem("br.sound") ?? "null") as { enabled: boolean } | null);

(async () => {
  const b = await chromium.launch();

  // 1. Sound on, first gesture elsewhere.
  {
    const p = await open(b, "/");
    check("speaker in the top bar, labelled", (await speaker(p).getAttribute("aria-label"))?.length! > 0);
    check("pending pulse before the first gesture", (await pending(p)) === 1);
    await p.mouse.move(200, 300);
    await p.mouse.move(900, 500, { steps: 8 });
    await p.mouse.wheel(0, 400);
    await p.waitForTimeout(400);
    let s = await snd(p);
    check("no AudioContext before a gesture (after mouse moves and scroll)", s.ctx === 0, JSON.stringify(s));
    await p.locator("main h1").click();
    await p.waitForTimeout(1500);
    s = await snd(p);
    check("first click: one context, running", s.ctx === 1 && s.state === "running", JSON.stringify(s));
    check("first click: the motif plays (oscillators), no ambience (no buffer sources)", s.osc > 0 && s.src === 0, JSON.stringify(s));
    check("pending pulse gone after the gesture", (await pending(p)) === 0);
    const before = s.osc;
    await p.locator("main h1").click();
    await p.keyboard.press("k");
    await p.waitForTimeout(1200);
    s = await snd(p);
    check("plays at most once per page load", s.osc === before && s.ctx === 1, JSON.stringify(s));
    await p.context().close();
  }

  // 2. Keyboard.
  {
    const p = await open(b, "/");
    await p.keyboard.press("Tab");
    await p.keyboard.press("Shift+Tab");
    await p.waitForTimeout(300);
    let s = await snd(p);
    check("Tab and Shift do not count as the first gesture", s.ctx === 0, JSON.stringify(s));
    await p.keyboard.press("k");
    await p.waitForTimeout(1500);
    s = await snd(p);
    check("a letter key counts: motif plays", s.ctx === 1 && s.osc > 0, JSON.stringify(s));
    await p.context().close();
  }

  // 3. Muted before.
  {
    const p = await open(b, "/", { muted: true });
    check("muted before: speaker shows muted, no pulse", (await speaker(p).getAttribute("aria-pressed")) === "false" && (await pending(p)) === 0);
    await p.locator("main h1").click();
    await p.waitForTimeout(1500);
    const s = await snd(p);
    check("muted before: silence, no AudioContext", s.ctx === 0 && s.osc === 0, JSON.stringify(s));
    await p.context().close();
  }

  // 4. Speaker click as the first gesture.
  {
    const p = await open(b, "/");
    await speaker(p).click();
    await p.waitForTimeout(1200);
    let s = await snd(p);
    const st = await saved(p);
    check("speaker first: muted and saved", st?.enabled === false && (await speaker(p).getAttribute("aria-pressed")) === "false", JSON.stringify(st));
    check("speaker first: no sound, no AudioContext", s.ctx === 0 && s.osc === 0, JSON.stringify(s));
    await p.locator("main h1").click();
    await p.waitForTimeout(800);
    s = await snd(p);
    check("speaker first: later clicks play nothing (once per load)", s.ctx === 0, JSON.stringify(s));
    await p.context().close();
  }

  // 5. BEGIN and WATCH.
  {
    const p = await open(b, "/");
    await p.getByRole("link", { name: /begin the program/i }).click();
    await p.waitForURL(/\?play/);
    await p.locator("form").first().waitFor({ timeout: 15_000 });
    check("BEGIN THE PROGRAM opens the start form", /\?play/.test(p.url()));
    await p.context().close();
    const q = await open(b, "/?shots");
    await q.getByRole("button", { name: /watch without ai/i }).click();
    await q.locator("canvas").first().waitFor({ timeout: 30_000 });
    await q.waitForTimeout(2500);
    const s = await snd(q);
    check("WATCH starts a match with ambience as before", s.ctx === 1 && s.src > 0, JSON.stringify(s));
    await q.context().close();
  }

  // 6. Top bar layout at the six wall-check viewports.
  for (const vp of VIEWPORTS) {
    const p = await open(b, "/", { vp });
    const r = await p.evaluate(() => {
      const h = document.querySelector("main header")!;
      const [left, right] = [h.firstElementChild!, h.lastElementChild!].map((e) => e.getBoundingClientRect());
      const items = [...h.querySelectorAll("button, a, [role=radio], [role=tab]")].map((e) => e.getBoundingClientRect()).filter((x) => x.width > 0);
      // No named helpers in here: tsx would wrap them in __name, which the page does not have.
      const rightMid = right.top + right.height / 2;
      return {
        overlap: left.right > right.left + 0.5,
        inside: right.right <= innerWidth + 0.5 && left.left >= -0.5,
        oneRow: Math.abs(left.top + left.height / 2 - rightMid) < 8 && items.every((x) => Math.abs(x.top + x.height / 2 - rightMid) < 8),
        height: Math.round(h.getBoundingClientRect().height),
        gap: Math.round(right.left - left.right),
      };
    });
    check(`top bar ${vp[0]}x${vp[1]}: one row, no overlap, inside the viewport`, !r.overlap && r.inside && r.oneRow, JSON.stringify(r));
    await p.context().close();
  }

  check("no console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await b.close();
  console.log(failures ? `${failures} FAILED` : "ALL PASS");
  process.exit(failures ? 1 : 0);
})();
