/*
 * Frame profiler (perf pass). Opens the live game (no AI) in Chromium with the GPU,
 * seeks to a busy moment, and records for 6 s:
 *   - a Chrome trace: main-thread task time by event (script, GC, style, paint,
 *     composite) and GPU-process task time, plus long frames;
 *   - a JS sampling profile: self time by function.
 * Ablations switch layers off one at a time to attribute frame cost.
 *
 *   npx tsx scripts/profile.ts [1440x900] [t=330] [ablation,...]
 *   ablations: base, nopost, nopanel, photo, res1 (canvas at 1x), noaa
 */
import { chromium, type CDPSession, type Page } from "playwright";

type BR = { seek: (ms: number) => void; runner: () => { scene: { resetFrameStats: () => void; frameStats: () => { avg: number; low1: number; frames: number }; cpuStats: () => { mean: number; max: number } } } };
type TraceEvent = { name: string; ph: string; dur?: number; pid: number; tid: number; ts: number; args?: { name?: string } };

const vp = process.argv[2] ?? "1440x900";
const at = Number((process.argv[3] ?? "t=330").split("=")[1]) * 1000;
const ablations = (process.argv[4] ?? "base").split(",");
const dpr = Number(process.env.DPR ?? 2);

async function trace(cdp: CDPSession, ms: number): Promise<TraceEvent[]> {
  const events: TraceEvent[] = [];
  const raw = cdp as unknown as { on: (ev: string, f: (e: { value: TraceEvent[] }) => void) => void; once: (ev: string, f: () => void) => void };
  raw.on("Tracing.dataCollected", (e) => events.push(...e.value));
  await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline.frame,v8,gpu,viz,cc", transferMode: "ReportEvents" } as never);
  await new Promise((r) => setTimeout(r, ms));
  const done = new Promise<void>((r) => raw.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.end");
  await done;
  return events;
}

async function profile(cdp: CDPSession, ms: number) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  await new Promise((r) => setTimeout(r, ms));
  const { profile } = (await cdp.send("Profiler.stop")) as unknown as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples: number[]; timeDeltas: number[] } };
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  profile.samples.forEach((id, i) => {
    const n = byId.get(id)!;
    const f = n.callFrame;
    const key = `${f.functionName || "(anon)"} ${f.url.split("/").pop()?.split("?")[0] ?? ""}:${f.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self.entries()].sort((a, b) => b[1] - a[1]);
}

function summarize(events: TraceEvent[], ms: number) {
  const threads = new Map<string, string>();
  for (const e of events) if (e.ph === "M" && e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args?.name ?? "");
  const procs = new Map<number, string>();
  for (const e of events) if (e.ph === "M" && e.name === "process_name") procs.set(e.pid, e.args?.name ?? "");
  const perThread = new Map<string, Map<string, number>>();
  for (const e of events) {
    if (e.ph !== "X" || !e.dur) continue;
    const th = `${procs.get(e.pid) ?? e.pid}/${threads.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
    if (!/CrRendererMain|CrGpuMain|VizCompositor|Compositor$/.test(th)) continue;
    const m = perThread.get(th) ?? new Map();
    m.set(e.name, (m.get(e.name) ?? 0) + e.dur / 1000);
    perThread.set(th, m);
  }
  const out: string[] = [];
  for (const [th, m] of perThread) {
    const busy = m.get("RunTask") ?? m.get("ThreadControllerImpl::RunTask") ?? 0;
    const top = [...m.entries()].filter(([n]) => !/RunTask|ThreadController|ProcessTask/.test(n)).sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOPN ?? 9));
    out.push(`  ${th}: busy ${((busy / ms) * 100).toFixed(0)}% (${(busy / (ms / 16.67)).toFixed(1)} ms/frame)`);
    for (const [n, v] of top) out.push(`      ${n.padEnd(38)} ${(v / (ms / 16.67)).toFixed(2)} ms/frame`);
  }
  const gc = events.filter((e) => e.ph === "X" && /GC|Scavenge|MarkCompact|MinorGC|MajorGC/.test(e.name) && procs.get(e.pid)?.includes("Renderer"));
  const gcTop = gc.filter((e) => /^(MinorGC|MajorGC|V8\.GC_SCAVENGER|V8\.GC_MARK_COMPACTOR)$/.test(e.name));
  out.push(`  GC events: ${gcTop.length}, worst ${(Math.max(0, ...gcTop.map((e) => e.dur ?? 0)) / 1000).toFixed(1)} ms, total ${(gcTop.reduce((a, e) => a + (e.dur ?? 0), 0) / 1000).toFixed(0)} ms`);
  return out.join("\n");
}

async function open(b: Awaited<ReturnType<typeof chromium.launch>>, ab: string): Promise<Page> {
  const [w, h] = vp.split("x").map(Number);
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage();
  // count WebGL draw calls and texture uploads per frame
  await p.addInitScript(() => {
    const w = window as unknown as { __gl: { draws: number; uploads: number; bytes: number; tex: number } };
    w.__gl = { draws: 0, uploads: 0, bytes: 0, tex: 0 };
    for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
      const P = C.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
      for (const m of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
        const o = P[m];
        if (o) P[m] = function (this: unknown, ...a: unknown[]) { w.__gl.draws++; return o.apply(this, a); };
      }
      for (const m of ["texImage2D", "texSubImage2D", "bufferData", "bufferSubData"]) {
        const o = P[m];
        if (o) P[m] = function (this: unknown, ...a: unknown[]) {
          w.__gl.uploads++;
          // bufferSubData(target, dstOffset, src, srcOffset, length) / bufferData(target, src, usage, srcOffset, length)
          const i = a.findIndex((x) => x && typeof x === "object" && "byteLength" in (x as object));
          if (i >= 0) {
            const v = a[i] as ArrayBufferView & { BYTES_PER_ELEMENT?: number };
            const len = m.startsWith("buffer") && typeof a[i + (m === "bufferData" ? 3 : 2)] === "number" ? (a[i + (m === "bufferData" ? 3 : 2)] as number) * (v.BYTES_PER_ELEMENT ?? 1) : v.byteLength;
            w.__gl.bytes += len;
          }
          if (m.startsWith("tex")) w.__gl.tex++;
          return o.apply(this, a);
        };
      }
    }
  });
  const q = ab === "res1" ? "&res=1" : ab === "res15" ? "&res=1.5" : ab === "noaa" ? "&aa=0" : ab === "res15noaa" ? "&res=1.5&aa=0" : ab === "ppdefault" ? "&pp=default" : ab === "res15pp" ? "&res=1.5&pp=default" : "";
  await p.goto(`${process.env.BASE ?? "http://localhost:3100"}/?shots=1${q}`, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  await p.getByRole("button", { name: /watch without ai/i }).click();
  await p.waitForTimeout(1500);
  await p.keyboard.press("Escape");
  if (ab === "photo") await p.keyboard.press("h");
  if (ab === "nopost") await p.addStyleTag({ content: ".map-grain,.map-band,.map-scanlines,.map-vignette{display:none!important}" });
  const css: Record<string, string> = {
    noblend: ".scanlines::after{mix-blend-mode:normal!important}",
    nopaper: ".paper{background-image:none!important}",
    noblink: ".blink-amber{animation:none!important}",
  };
  if (css[ab]) await p.addStyleTag({ content: css[ab] });
  if (ab === "nopanel") await p.addStyleTag({ content: "section.panel{display:none!important}" });
  return p;
}

(async () => {
  const b = await chromium.launch({ channel: process.env.CHANNEL ?? "chromium", args: ["--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
  for (const ab of ablations) {
    const p = await open(b, ab);
    const cdp = await p.context().newCDPSession(p);
    // NOREBAKE=1: keep the 1x chart so the zoom re-bake never lands in the window (isolates GPU cost)
    if (process.env.NOREBAKE) await p.evaluate(() => { (window as any).__br.runner().scene.bakedRes = 99999; }); // eslint-disable-line @typescript-eslint/no-explicit-any
    await p.evaluate((t) => (window as unknown as { __br: BR }).__br.seek(t), at);
    await p.waitForTimeout(Number(process.env.WAIT ?? 2500));
    const hide: Record<string, string> = {
      nofog: "s.fog.visible=false",
    empty: "s.app.stage.visible=false",
    onlychart: "for (const c of s.world.children) if (c !== s.print) c.visible=false; for (const c of s.print.children) if (c !== s.chart) c.visible=false; s.flashG.visible=false",
    onlyprint: "for (const c of s.world.children) if (c !== s.print) c.visible=false; s.flashG.visible=false",
    onlydots: "s.print.visible=false; for (const c of s.world.children) if (c !== s.dotsG) c.visible=false",
    stopped: "s.app.ticker.stop()",
      nosea: "s.seaOver.visible=false",
      noprint: "s.print.visible=false",
      nozones: "s.zonePrint.visible=false",
      nosignal: "for (const c of s.world.children) if (c !== s.print) c.visible=false",
      notext: "s.tagLayer.visible=false; s.chipLayer.visible=false; for (const l of s.labels) l.t.visible=false",
    };
    if (hide[ab]) await p.evaluate((code) => { const s = (window as any).__br.runner().scene; new Function("s", code)(s); }, hide[ab]); // eslint-disable-line @typescript-eslint/no-explicit-any
    await p.waitForTimeout(300);
    await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.resetFrameStats());
    await p.evaluate(() => { const g = (window as unknown as { __gl: { draws: number; uploads: number } }).__gl; g.draws = 0; g.uploads = 0; (g as unknown as { bytes: number }).bytes = 0; (g as unknown as { tex: number }).tex = 0; });
    const ev = await trace(cdp, 6000);
    const gl = await p.evaluate(() => (window as unknown as { __gl: { draws: number; uploads: number; bytes: number; tex: number } }).__gl);
    const frames = await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.frameStats().frames);
    const st = await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.frameStats());
    const cpu = await p.evaluate(() => (window as unknown as { __br: BR }).__br.runner().scene.cpuStats());
    console.log(`\n== ${vp}@${dpr}x t=${at / 1000}s [${ab}]  avg ${st.avg.toFixed(1)} fps  1% low ${st.low1.toFixed(1)}  scene cpu ${cpu.mean.toFixed(2)} ms (max ${cpu.max.toFixed(1)})  frames ${frames}  per frame: draws ${(gl.draws / frames).toFixed(1)} uploads ${(gl.uploads / frames).toFixed(1)} (${(gl.bytes / frames / 1024).toFixed(0)} KB, tex ${(gl.tex / frames).toFixed(2)})`);
    console.log(summarize(ev, 6000));
    if (ab === "base" || process.env.JS) {
      const top = await profile(cdp, 5000);
      console.log("  JS self time (ms over 5 s):");
      for (const [k, v] of top.slice(0, 14)) console.log(`      ${v.toFixed(0).padStart(5)}  ${k}`);
    }
    await p.close();
  }
  await b.close();
})();
