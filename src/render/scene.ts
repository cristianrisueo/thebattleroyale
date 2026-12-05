// The island scene (PixiJS v8). Imperative and framework-free: the React host
// feeds it a SceneState every frame and forwards effect calls.
//
// Two materials (docs/DESIGN.md):
//  PRINT  — the baked chart, zone hatching and fog, landmark labels. Graded by
//           the time of day; never glows.
//  SIGNAL — students, selection, combat, relationships, memory marks. Luminous,
//           never graded, constant screen size under zoom (sizes divide by z).
// Red = death or active danger only. Amber = warnings only.

import { Application, Container, Graphics, Sprite, Text, Texture, TilingSprite } from "pixi.js";
import { GAME, formatClock, parseSector } from "@/config/game";
import { SCHOOL, playableSectors, terrainAt, sectorAt } from "@/engine/map";
import { bakeOffThread, type BakedChart } from "./bakeClient";
import { landmarks } from "./landmarks";
import { MODEL_SLOTS, shapePoints, type ModelSlot } from "./modelShapes";
import { C, EASE } from "./palette";

export interface SceneStudent {
  id: string;
  x: number;
  y: number;
  alive: boolean;
  departed: boolean;
  beeping: boolean;
  hiding: boolean;
  /** 0..100; below 50 the mark shows a red (wounded) core. */
  hp?: number;
  /** Short label for endgame micro-labels, e.g. "B06". */
  tag?: string;
  /** Model slot (lab matches): the mark takes the model's shape and hue (src/render/modelShapes.ts). */
  slot?: ModelSlot;
}

export interface SceneZone {
  sector: string;
  state: "announced" | "active";
  activatesAtMs?: number;
}

export interface SceneDeath {
  id: string;
  x: number;
  y: number;
  cause?: "combat" | "zone" | "collar";
  atMs?: number;
  /** Weapon still lying on the body (unclaimed). */
  weapon?: string | null;
}

export interface SceneState {
  students: SceneStudent[];
  zones: SceneZone[];
  alliances: [string, string][];
  /** Pending alliance proposals [from, to]. */
  proposals?: [string, string][];
  deaths: SceneDeath[];
  dayFrac: number;
  matchMs?: number;
  selectedId: string | null;
  hoverId: string | null;
  intent: { x: number; y: number; attack?: boolean } | null;
  visionRadius: number;
}

export type Fx = (
  | { kind: "tracer"; x1: number; y1: number; x2: number; y2: number; t: number; life: number; style?: "pistol" | "smg" | "shotgun"; hit?: boolean; seed?: number }
  | { kind: "bolt"; x1: number; y1: number; x2: number; y2: number; t: number; life: number; hit?: boolean }
  | { kind: "thrown"; x1: number; y1: number; x2: number; y2: number; t: number; life: number }
  | { kind: "melee"; x: number; y: number; t: number; life: number; ax?: number; ay?: number }
  | { kind: "noise"; x: number; y: number; t: number; life: number }
  | { kind: "sparks"; x: number; y: number; t: number; life: number; seed?: number }
  | { kind: "pulse"; id: string; t: number; life: number }
  | { kind: "sectorFlash"; sector: string; t: number; life: number }
  | { kind: "activate"; sector: string; t: number; life: number }
  | { kind: "highlight"; sector: string; t: number; life: number }
  | { kind: "snap"; a: string; b: string; t: number; life: number }
  | { kind: "declined"; a: string; b: string; t: number; life: number }
  | { kind: "speech"; id: string; t: number; life: number }
  | { kind: "deathFlash"; x: number; y: number; t: number; life: number; big?: boolean; collar?: boolean }
  | { kind: "depart"; t: number; life: number }
  | { kind: "pickup"; x: number; y: number; t: number; life: number }
) & { pinned?: boolean };

// ───────── Day/night grade (PRINT only) ─────────
const ID = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const NIGHT = [0.7, 0.04, 0, 0, 0, 0.02, 0.76, 0.02, 0, 0.004, 0, 0.04, 0.86, 0, 0.012, 0, 0, 0, 1, 0];
const DUSK = [1.04, 0, 0, 0, 0.012, 0, 0.9, 0, 0, 0, 0, 0, 0.78, 0, 0, 0, 0, 0, 1, 0];
const DAWN = [0.93, 0, 0, 0, 0.01, 0, 0.93, 0, 0, 0.005, 0, 0, 0.98, 0, 0.012, 0, 0, 0, 1, 0];
const lerpM = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Grading keyframes: night, dawn, day, dusk. */
export function gradeFor(dayFrac: number): number[] {
  const h = dayFrac * 24;
  const keys: [number, number[]][] = [[0, NIGHT], [4.5, NIGHT], [6, DAWN], [8, ID], [16.5, ID], [18.5, DUSK], [20.2, NIGHT], [24, NIGHT]];
  for (let i = 0; i < keys.length - 1; i++) {
    const [h0, m0] = keys[i], [h1, m1] = keys[i + 1];
    if (h >= h0 && h <= h1) return lerpM(m0, m1, (h - h0) / (h1 - h0 || 1));
  }
  return ID;
}
export function timeOfDayLabel(dayFrac: number): "night" | "dawn" | "day" | "dusk" {
  const h = dayFrac * 24;
  if (h < 5.5 || h >= 20) return "night";
  if (h < 8) return "dawn";
  if (h < 17.5) return "day";
  return "dusk";
}
/** 0 by day … 1 at night: signal glow is 40% stronger at night. */
function nightness(dayFrac: number) {
  const h = dayFrac * 24;
  if (h >= 20.2 || h < 4.5) return 1;
  if (h >= 18.5) return (h - 18.5) / 1.7;
  if (h < 6) return 1 - (h - 4.5) / 1.5;
  return 0;
}

function fogTexture(size = 256): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  let a = 7;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size);
    const v = 0.5 + 0.2 * Math.sin((x / size) * Math.PI * 6 + Math.sin((y / size) * Math.PI * 4) * 1.4) + 0.15 * Math.sin((y / size) * Math.PI * 8 + Math.cos((x / size) * Math.PI * 2) * 2) + (r() - 0.5) * 0.3;
    img.data[i * 4] = 16;
    img.data[i * 4 + 1] = 18;
    img.data[i * 4 + 2] = 20;
    img.data[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return Texture.from(c);
}

function dashed(g: Graphics, x0: number, y0: number, x1: number, y1: number, dash: number, gap: number, offset = 0) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 0.01) return;
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  for (let d = -(offset % (dash + gap)); d < len; d += dash + gap) {
    const a = Math.max(0, d), b = Math.min(len, d + dash);
    if (b > a) g.moveTo(x0 + ux * a, y0 + uy * a).lineTo(x0 + ux * b, y0 + uy * b);
  }
}

/**
 * Diagonal hatch clipped to a square. dir "fwd" draws "/" lines, "back" draws "\\" lines.
 * `from`/`to` (0..1) limit the sweep across the square (activation wipe).
 */
function hatch(g: Graphics, x: number, y: number, S: number, step: number, dir: "fwd" | "back", offset = 0, from = 0, to = 1) {
  const span = 2 * S;
  for (let t = ((offset % step) + step) % step; t <= span; t += step) {
    if (t < from * span || t > to * span) continue;
    let x0: number, y0: number, x1: number, y1: number;
    if (dir === "fwd") {
      // x' + y' = c, c from (x + y) to (x + y + 2S)
      const c = x + y + t;
      x0 = Math.max(x, c - (y + S));
      x1 = Math.min(x + S, c - y);
      y0 = c - x0;
      y1 = c - x1;
    } else {
      // x' - y' = c, c from (x - y - S) to (x - y + S)
      const c = x - y - S + t;
      x0 = Math.max(x, c + y);
      x1 = Math.min(x + S, c + y + S);
      y0 = x0 - c;
      y1 = x1 - c;
    }
    if (x1 - x0 > 0.01) g.moveTo(x0, y0).lineTo(x1, y1);
  }
}

const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};

export interface Camera {
  z: number;
  /** World px (at z = 1) at the viewport center. */
  cx: number;
  cy: number;
  auto: boolean;
  tracking: boolean;
}

export class IslandScene {
  app: Application;
  size = 0;
  k = 1; // px per meter at z = 1
  // camera
  private world = new Container();
  private cam: Camera = { z: 1, cx: 0, cy: 0, auto: true, tracking: false };
  private camTarget = { z: 1, cx: 0, cy: 0 };
  private manualUntil = 0;
  private trackId: string | null = null;
  onCamera: ((c: Camera) => void) | null = null;
  private camKey = "";
  private bakedRes = 0;
  private rebakeTimer: ReturnType<typeof setTimeout> | null = null;

  // PRINT
  private print = new Container();
  private chart: Sprite | null = null;
  /** The chart's sea, land cut out: drawn over the zone layer so zones stop at the coast (cheaper than a mask). */
  private seaOver: Sprite | null = null;
  private zonePrint = new Container();
  private zonesG = new Graphics();
  private announcedHatch = new Graphics();
  private fogWrap = new Container();
  private fogMask = new Graphics();
  private fog: TilingSprite | null = null;
  private labels: { t: Text; x: number; y: number; ly: number }[] = [];
  private gradeKey = -1;

  // SIGNAL
  private announcedG = new Graphics();
  private memoryG = new Graphics();
  private relG = new Graphics();
  private trailG = new Graphics();
  private fieldG = new Graphics();
  private dotsG = new Graphics();
  private fxG = new Graphics();
  private flashG = new Graphics();
  private chipLayer = new Container();
  private chips = new Map<string, Text>();
  private tagLayer = new Container();
  private tags = new Map<string, Text>();

  private fx: Fx[] = [];
  private state: SceneState | null = null;
  private zoneKey = "";
  private time = 0;
  private fxScale = 1;
  private slowUntil = 0;
  private studentPos = new Map<string, { x: number; y: number }>();
  private trails = new Map<string, { x: number; y: number }[]>();
  private lastTrail = 0;
  private combatUntil = new Map<string, number>();
  private jitterUntil = new Map<string, number>();
  private allianceSeen = new Map<string, number>();
  private weaponSeen = new Map<string, { x: number; y: number }>();
  private lastP1 = -1e9;
  /** Final-kill beat: everyone but the winner fades to 15%, the winner's mark pulses. */
  private winnerId: string | null = null;
  /** End-screen "record": deaths re-light in order, the winner's last 60 s path is drawn. */
  private recordAt: number | null = null;
  /** Last 60 s of positions per student (sampled every 400 ms), for the record path. */
  private history = new Map<string, { x: number; y: number }[]>();
  private destroyed = false;
  reducedMotion = false;
  // frame stats (hidden FPS meter)
  private frameTimes: number[] = [];

  // ── adaptive quality ──
  // 0 full · 1 no film grain · 2 fog cached at half resolution (no drift) · 3 short trails.
  // Steps down when the rolling 2 s average drops below 50 fps, back up after 10 s at 60.
  quality = 0;
  onQuality?: (level: number) => void;
  private qWin: number[] = [];
  private qSum = 0;
  private qLastStep = -1e9;
  private qStableSince = 0;
  private qLastUp = -1e9;
  private qHoldUntil = 0;

  private constructor(app: Application) {
    this.app = app;
  }

  static async create(host: HTMLElement, size: number): Promise<IslandScene> {
    const app = new Application();
    await app.init({
      width: size,
      height: size,
      backgroundAlpha: 0,
      // ?aa=0 and ?res=N are profiling switches (scripts/profile.ts)
      antialias: new URLSearchParams(location.search).get("aa") !== "0",
      // the canvas renders at most 1.5×; the baked chart keeps full density (see bake())
      resolution: Number(new URLSearchParams(location.search).get("res")) || Math.min(1.5, window.devicePixelRatio || 1),
      autoDensity: true,
      preference: "webgl",
      // dual-GPU laptops: ask for the discrete GPU
      powerPreference: "high-performance",
    });
    host.appendChild(app.canvas);
    const scene = new IslandScene(app);
    scene.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    scene.build(size);
    return scene;
  }

  private build(size: number) {
    const stage = this.app.stage;
    stage.addChild(this.world);
    this.world.addChild(this.print);
    this.world.addChild(this.announcedG, this.memoryG, this.relG, this.trailG, this.fieldG, this.dotsG, this.fxG, this.chipLayer, this.tagLayer);
    stage.addChild(this.flashG); // screen-space flashes (big deaths)
    this.layout(size);
    this.app.ticker.add((t) => this.frame(t.deltaMS));
  }

  /** (Re)bake the chart for a new pixel size. */
  layout(size: number) {
    this.size = size;
    this.k = size / GAME.WORLD;
    this.app.renderer.resize(size, size);
    this.cam = { ...this.cam, cx: size / 2, cy: size / 2, z: 1 };
    this.camTarget = { z: 1, cx: size / 2, cy: size / 2 };
    this.bake(1);
    if (!this.fog) {
      this.fog = new TilingSprite({ texture: fogTexture(), width: size, height: size });
      this.fog.alpha = 0.7;
      this.fog.mask = this.fogMask;
      this.fogWrap.addChild(this.fog, this.fogMask);
      this.zonePrint.addChild(this.zonesG, this.announcedHatch, this.fogWrap);
      this.print.addChild(this.zonePrint);
      if (this.seaOver) this.print.addChild(this.seaOver);
      for (const l of landmarks()) {
        const t = new Text({ text: l.label, style: { fontFamily: "IBM Plex Mono, monospace", fontSize: 10, fontWeight: "500", letterSpacing: 1.6, fill: C.paper, stroke: { color: C.ink, width: 3, join: "round" } } });
        t.anchor.set(0.5);
        t.alpha = 0.8;
        t.resolution = 2;
        this.print.addChild(t);
        this.labels.push({ t, x: l.x, y: l.y, ly: l.ly ?? 14 });
      }
    } else {
      this.fog.width = size;
      this.fog.height = size;
    }
    this.zoneKey = "";
  }

  private pendingBake: { cancel: () => void } | null = null;

  private bake(mult: number) {
    const res = Math.min(2, window.devicePixelRatio || 1) * mult;
    const bakeSize = Math.min(mult > 1 ? 3072 : 2048, Math.round(this.size * res));
    if (bakeSize === this.bakedRes && this.chart) return;
    this.bakedRes = bakeSize;
    this.pendingBake?.cancel();
    this.pendingBake = null;
    if (this.chart) {
      this.chart.width = this.size;
      this.chart.height = this.size;
    }
    if (this.seaOver) {
      this.seaOver.width = this.size;
      this.seaOver.height = this.size;
    }
    // every bake runs in slices so the page never freezes; the old chart (or the sea background) stays up meanwhile
    const job = bakeOffThread(bakeSize);
    this.pendingBake = job;
    job.promise.then((c) => {
      if (this.destroyed || this.pendingBake !== job) return;
      this.pendingBake = null;
      this.setChart(c);
    });
  }

  private setChart({ chart: c, sea }: BakedChart) {
    if (this.chart) {
      this.print.removeChild(this.chart);
      this.chart.destroy({ texture: true });
    }
    this.chart = new Sprite(Texture.from(c));
    this.chart.width = this.size;
    this.chart.height = this.size;
    this.print.addChildAt(this.chart, 0);
    // sea-over: the same chart with the land punched out (baked with it)
    const idx = this.seaOver ? this.print.getChildIndex(this.seaOver) : -1;
    if (this.seaOver) {
      this.print.removeChild(this.seaOver);
      this.seaOver.destroy({ texture: true });
    }
    this.seaOver = new Sprite(Texture.from(sea as never));
    this.seaOver.width = this.size;
    this.seaOver.height = this.size;
    if (idx >= 0) this.print.addChildAt(this.seaOver, idx);
    else if (this.zonePrint.parent) this.print.addChildAt(this.seaOver, this.print.getChildIndex(this.zonePrint) + 1);
  }

  setState(s: SceneState) {
    this.state = s;
    for (const st of s.students) this.studentPos.set(st.id, { x: st.x, y: st.y });
  }

  // ───────── Camera ─────────

  get camera(): Camera {
    return { ...this.cam };
  }
  /** Screen px (canvas) → world px at z = 1. */
  toWorldPx(px: number, py: number) {
    const z = this.cam.z;
    return { x: (px - this.size / 2) / z + this.cam.cx, y: (py - this.size / 2) / z + this.cam.cy };
  }
  /** World px at z = 1 → screen px. */
  toScreen(x: number, y: number) {
    const z = this.cam.z;
    return { x: (x - this.cam.cx) * z + this.size / 2, y: (y - this.cam.cy) * z + this.size / 2 };
  }
  /** Manual zoom around a screen point (wheel). Pauses auto framing for 12 s. */
  zoomAt(px: number, py: number, factor: number) {
    const before = this.toWorldPx(px, py);
    const z = Math.max(1, Math.min(4, this.cam.z * factor));
    this.cam.z = z;
    // keep the point under the cursor fixed
    this.cam.cx = before.x - (px - this.size / 2) / z;
    this.cam.cy = before.y - (py - this.size / 2) / z;
    this.clampCam(this.cam);
    this.camTarget = { z: this.cam.z, cx: this.cam.cx, cy: this.cam.cy };
    this.manual();
  }
  /** Manual pan by screen px (drag). */
  panBy(dx: number, dy: number) {
    this.cam.cx -= dx / this.cam.z;
    this.cam.cy -= dy / this.cam.z;
    this.clampCam(this.cam);
    this.camTarget = { z: this.cam.z, cx: this.cam.cx, cy: this.cam.cy };
    this.manual();
  }
  private manual() {
    this.manualUntil = this.time + 12_000;
    this.cam.auto = false;
    this.trackId = null;
    this.cam.tracking = false;
  }
  /** `0`: back to the fitted island and automatic framing. */
  resetCamera() {
    this.manualUntil = 0;
    this.trackId = null;
    this.cam.tracking = false;
    this.cam.auto = true;
    this.camTarget = { z: 1, cx: this.size / 2, cy: this.size / 2 };
  }
  /** `F`: follow a student (null stops). */
  track(id: string | null) {
    this.trackId = id;
    this.cam.tracking = !!id;
    this.manualUntil = id ? Infinity : 0;
    this.cam.auto = !id;
  }
  private clampCam(c: { z: number; cx: number; cy: number }) {
    const half = this.size / 2 / c.z;
    c.cx = Math.max(half, Math.min(this.size - half, c.cx));
    c.cy = Math.max(half, Math.min(this.size - half, c.cy));
  }
  private updateCamera(dt: number) {
    const s = this.state;
    if (!s) return;
    const k = this.k;
    if (this.trackId) {
      const p = this.studentPos.get(this.trackId);
      if (p) this.camTarget = { z: Math.max(2.2, this.camTarget.z), cx: p.x * k, cy: p.y * k };
    } else if (this.time > this.manualUntil) {
      this.cam.auto = true;
      // auto: the whole island, or the endgame cluster when few remain
      // count everyone alive (not just the departed) so the opening departures never trigger the endgame frame
      const total = s.students.filter((x) => x.alive).length;
      const alive = s.students.filter((x) => x.alive && x.departed);
      if (alive.length > 0 && total <= 10) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const a of alive) {
          x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y);
        }
        const pad = 140;
        const span = Math.max(x1 - x0, y1 - y0) + pad * 2;
        const z = Math.max(1, Math.min(2.4, GAME.WORLD / span));
        this.camTarget = { z, cx: ((x0 + x1) / 2) * k, cy: ((y0 + y1) / 2) * k };
      } else this.camTarget = { z: 1, cx: this.size / 2, cy: this.size / 2 };
    }
    this.clampCam(this.camTarget);
    const a = this.reducedMotion ? 1 : 1 - Math.exp(-dt / 420);
    this.cam.z += (this.camTarget.z - this.cam.z) * a;
    this.cam.cx += (this.camTarget.cx - this.cam.cx) * a;
    this.cam.cy += (this.camTarget.cy - this.cam.cy) * a;
    this.clampCam(this.cam);
    const z = this.cam.z;
    this.world.scale.set(z);
    this.world.position.set(this.size / 2 - this.cam.cx * z, this.size / 2 - this.cam.cy * z);
    // sharper chart when zoomed in
    if (z > 1.6 && this.bakedRes < 2500 && !this.rebakeTimer) this.rebakeTimer = setTimeout(() => {
        this.rebakeTimer = null;
        this.bake(2);
      }, 250);
    const key = `${z.toFixed(3)}|${this.cam.cx.toFixed(1)}|${this.cam.cy.toFixed(1)}|${this.cam.auto}|${this.cam.tracking}`;
    if (key !== this.camKey) {
      this.camKey = key;
      this.onCamera?.(this.camera);
    }
  }

  // ───────── Effects API ─────────

  /** Weapon-aware attack effect (pistol/SMG/shotgun tracers, bolt, thrown arc, melee). */
  attack(from: { x: number; y: number; id?: string }, to: { x: number; y: number; id?: string }, style: "pistol" | "smg" | "shotgun" | "crossbow" | "thrown" | "melee", hit: boolean) {
    const seed = Math.random();
    if (from.id) this.combatUntil.set(from.id, this.time + 1500);
    if (to.id) this.combatUntil.set(to.id, this.time + 1500);
    if (style === "melee") {
      this.fx.push({ kind: "melee", x: to.x, y: to.y, ax: from.x, ay: from.y, t: 0, life: 260 });
    } else if (style === "crossbow") {
      this.fx.push({ kind: "bolt", x1: from.x, y1: from.y, x2: to.x, y2: to.y, t: 0, life: 300, hit });
    } else if (style === "thrown") {
      this.fx.push({ kind: "thrown", x1: from.x, y1: from.y, x2: to.x, y2: to.y, t: 0, life: 340 });
    } else {
      // misses overshoot past the target at an angle
      let x2 = to.x, y2 = to.y;
      if (!hit) {
        const a = Math.atan2(to.y - from.y, to.x - from.x) + (seed - 0.5) * 0.3;
        const d = Math.hypot(to.x - from.x, to.y - from.y) + 18;
        x2 = from.x + Math.cos(a) * d;
        y2 = from.y + Math.sin(a) * d;
      }
      this.fx.push({ kind: "tracer", x1: from.x, y1: from.y, x2, y2, t: 0, life: style === "smg" ? 320 : 150, style, hit, seed });
      this.fx.push({ kind: "noise", x: from.x, y: from.y, t: 0, life: 650 });
    }
    if (hit) {
      this.fx.push({ kind: "sparks", x: to.x, y: to.y, t: 0, life: 220, seed });
      if (to.id) {
        this.jitterUntil.set(to.id, this.time + 170);
        this.fx.push({ kind: "pulse", id: to.id, t: 0, life: 380 });
      }
    }
  }
  tracer(from: { x: number; y: number }, to: { x: number; y: number }) {
    this.attack(from, to, "pistol", true);
  }
  melee(x: number, y: number) {
    this.fx.push({ kind: "melee", x, y, t: 0, life: 260 });
  }
  hitPulse(id: string) {
    this.fx.push({ kind: "pulse", id, t: 0, life: 380 });
  }
  sectorFlash(sector: string) {
    this.fx.push({ kind: "activate", sector, t: 0, life: 1100 });
  }
  highlightSector(sector: string) {
    this.fx = this.fx.filter((f) => !(f.kind === "highlight" && f.sector === sector));
    this.fx.push({ kind: "highlight", sector, t: 0, life: 1100 });
  }
  /** Death timeline. `big` deaths (the last few, or a notable kill) flicker the map, at most one every 3 s. */
  deathFlash(x: number, y: number, o: { big?: boolean; collar?: boolean; delay?: number } = {}) {
    let big = !!o.big;
    if (big) {
      if (this.time - this.lastP1 < 3000) big = false;
      else this.lastP1 = this.time;
    }
    this.fx.push({ kind: "deathFlash", x, y, t: -(o.delay ?? 0), life: big ? 900 : 600, big, collar: o.collar });
  }
  betrayal(a: string, b: string) {
    this.fx.push({ kind: "snap", a, b, t: 0, life: 700 });
  }
  declined(a: string, b: string) {
    this.fx.push({ kind: "declined", a, b, t: 0, life: 520 });
  }
  speech(id: string) {
    this.fx = this.fx.filter((f) => !(f.kind === "speech" && f.id === id));
    this.fx.push({ kind: "speech", id, t: 0, life: 2000 });
  }
  depart() {
    this.fx.push({ kind: "depart", t: 0, life: 900 });
  }
  /** Final kill: effects run at 0.3× for a moment and the camera settles on the winner. */
  finale(winnerId: string | null, ms = 2600) {
    if (!this.reducedMotion) {
      // replay the last moment's effects at 0.3×: rewind live effects by 1.2 s of their life
      this.fxScale = 0.3;
      this.slowUntil = this.time + ms;
    }
    this.winnerId = winnerId;
    if (winnerId) {
      this.trackId = winnerId;
      this.camTarget.z = 2.4;
    }
  }
  /** End screen background: re-light deaths chronologically over 3 s; draw the winner's last 60 s. */
  record(on: boolean) {
    this.recordAt = on ? this.time : null;
  }
  /** Clear the final-kill and record states (new match, playground). */
  resetBeats() {
    this.winnerId = null;
    this.recordAt = null;
    this.fxScale = 1;
    this.slowUntil = 0;
  }
  addFx(fx: Fx) {
    this.fx.push(fx);
  }
  clearFx() {
    this.fx = [];
  }

  /** Nearest student / death mark to a canvas point (px). */
  pick(px: number, py: number, radiusPx = 10): { kind: "student" | "death"; id: string } | null {
    if (!this.state) return null;
    const w = this.toWorldPx(px, py);
    const wx = w.x / this.k, wy = w.y / this.k;
    const r = radiusPx / this.k / this.cam.z;
    let best: { kind: "student" | "death"; id: string } | null = null;
    let bestD = r * r;
    for (const s of this.state.students) {
      if (!s.alive || !s.departed) continue;
      const d = (s.x - wx) ** 2 + (s.y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { kind: "student", id: s.id };
      }
    }
    if (best) return best;
    for (const d0 of this.state.deaths) {
      const d = (d0.x - wx) ** 2 + (d0.y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { kind: "death", id: d0.id };
      }
    }
    return best;
  }

  /** Cursor readout: sector · terrain · status at a canvas point. */
  readout(px: number, py: number): { sector: string; terrain: string; status: "open" | "announced" | "forbidden" } | null {
    const w = this.toWorldPx(px, py);
    const x = w.x / this.k, y = w.y / this.k;
    if (x < 0 || y < 0 || x >= GAME.WORLD || y >= GAME.WORLD) return null;
    const sec = sectorAt(x, y).name;
    const z = this.state?.zones.find((q) => q.sector === sec);
    return { sector: sec, terrain: terrainAt(x, y), status: z ? (z.state === "active" ? "forbidden" : "announced") : "open" };
  }

  resetFrameStats() {
    this.frameTimes = [];
  }

  /** Average fps and 1% low over the last ~10 s of frames. */
  frameStats(): { avg: number; low1: number; frames: number } {
    const f = this.frameTimes;
    if (!f.length) return { avg: 0, low1: 0, frames: 0 };
    const avgMs = f.reduce((a, b) => a + b, 0) / f.length;
    const sorted = [...f].sort((a, b) => b - a);
    const worst = sorted.slice(0, Math.max(1, Math.floor(f.length / 100)));
    const lowMs = worst.reduce((a, b) => a + b, 0) / worst.length;
    return { avg: 1000 / avgMs, low1: 1000 / lowMs, frames: f.length };
  }

  // ───────── Frame ─────────

  private frame(dtMs: number) {
    if (this.destroyed || !this.state) return;
    const tp0 = performance.now();
    this.frameBody(dtMs);
    const cost = performance.now() - tp0;
    this.costTimes.push(cost);
    if (this.costTimes.length > 600) this.costTimes.shift();
  }
  private costTimes: number[] = [];
  /** Mean and worst scene CPU time per frame (ms). */
  cpuStats() {
    const c = this.costTimes;
    return { mean: c.reduce((a, b) => a + b, 0) / (c.length || 1), max: Math.max(0, ...c) };
  }

  private adaptQuality(dt: number) {
    if (dt > 250) return; // hidden tab, seek or a one-off hitch: not a trend
    const now = this.time;
    this.qWin.push(dt);
    this.qSum += dt;
    while (this.qSum > 2000 && this.qWin.length > 1) this.qSum -= this.qWin.shift()!;
    if (this.qSum < 1900) return;
    const fps = (1000 * this.qWin.length) / this.qSum;
    if (fps < 50) {
      this.qStableSince = now;
      if (this.quality < 3 && now - this.qLastStep > 2000) {
        // stepping straight back down after a step up: hold this level for a minute
        if (now - this.qLastUp < 15000) this.qHoldUntil = now + 60000;
        this.setQuality(this.quality + 1);
      }
    } else if (fps >= 58) {
      if (this.quality > 0 && now - this.qStableSince > 10000 && now - this.qLastStep > 10000 && now > this.qHoldUntil) {
        this.qLastUp = now;
        this.setQuality(this.quality - 1);
      }
    } else this.qStableSince = now;
  }

  /** Set the quality level (also used by the playground). Never changes the art direction beyond grain, fog resolution and trail length. */
  setQuality(level: number) {
    const q = Math.max(0, Math.min(3, level));
    this.qLastStep = this.time;
    this.qStableSince = this.time;
    this.qWin = [];
    this.qSum = 0;
    if (q === this.quality) return;
    const fogCached = this.quality >= 2;
    this.quality = q;
    if (q >= 2 && !fogCached) this.fogWrap.cacheAsTexture({ resolution: 0.5 * this.app.renderer.resolution, antialias: false });
    if (q < 2 && fogCached) this.fogWrap.cacheAsTexture(false);
    this.onQuality?.(q);
  }

  private frameBody(dtMs: number) {
    if (!this.state) return;
    this.adaptQuality(dtMs);
    this.frameTimes.push(dtMs);
    if (this.frameTimes.length > 600) this.frameTimes.shift();
    this.time += dtMs;
    if (this.slowUntil && this.time > this.slowUntil) {
      this.slowUntil = 0;
      this.fxScale = 1;
    }
    const s = this.state;
    const k = this.k;
    this.updateCamera(dtMs);
    const z = this.cam.z;
    const u = 1 / z; // one screen px in world px
    const S = GAME.SECTOR * k;
    const night = nightness(s.dayFrac);
    const glowA = 0.1 * (1 + 0.4 * night);
    const matchMs = s.matchMs ?? 0;
    // PRINT grade as a group tint (the grade matrices are near-diagonal): no filter pass
    const gk = Math.round(s.dayFrac * 2000);
    if (gk !== this.gradeKey) {
      this.gradeKey = gk;
      const m = gradeFor(s.dayFrac);
      const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
      this.print.tint = (ch(m[0] + m[1] + m[2] * 0.5) << 16) | (ch(m[6] + m[5] * 0.5 + m[7] * 0.5) << 8) | ch(m[12] + m[11] * 0.5 + m[14] * 4);
    }

    // ── zones ──
    const zkBefore = this.zoneKey;
    this.drawZones(s, S, u, matchMs);
    if (this.quality >= 2 && this.zoneKey !== zkBefore) this.fogWrap.updateCacheTexture(); // fog is cached at quality ≥ 2
    if (this.fog && this.quality < 2) {
      this.fog.tilePosition.x = this.time * 0.006;
      this.fog.tilePosition.y = this.time * 0.003;
    }

    // ── landmark labels: fade when a student is near (the signal wins) ──
    for (const l of this.labels) {
      l.t.scale.set(u);
      l.t.position.set(l.x * k, l.y * k + l.ly * u);
      let near = 0;
      for (const st of s.students) if (st.alive && st.departed && Math.hypot(st.x - l.x, st.y - l.y) < 45) near++;
      const target = near ? 0.12 : 0.8;
      l.t.alpha += (target - l.t.alpha) * Math.min(1, dtMs / 250);
    }

    const pos = new Map(s.students.map((st) => [st.id, st]));
    const sel = s.selectedId ? pos.get(s.selectedId) : undefined;
    const selAlive = !!(sel && sel.alive && sel.departed);
    const focus = new Set<string>();
    if (selAlive && sel) {
      focus.add(sel.id);
      for (const [a, b] of s.alliances) {
        if (a === sel.id) focus.add(b);
        if (b === sel.id) focus.add(a);
      }
    }
    const dim = (id: string) => (this.winnerId ? (id === this.winnerId ? 1 : 0.15) : selAlive && !focus.has(id) ? 0.42 : 1);

    // ── trails (sampled every 400 ms, last 14 points) ──
    if (this.time - this.lastTrail > 400) {
      this.lastTrail = this.time;
      for (const st of s.students) {
        if (!st.alive || !st.departed) {
          this.trails.delete(st.id);
          continue;
        }
        const tr = this.trails.get(st.id) ?? [];
        const last = tr[tr.length - 1];
        if (!last || Math.hypot(last.x - st.x, last.y - st.y) > 1.5) tr.push({ x: st.x, y: st.y });
        // reduced motion: trails shorten to ~0.4 s
        while (tr.length > (this.reducedMotion ? 2 : this.quality >= 3 ? 6 : 14)) tr.shift();
        this.trails.set(st.id, tr);
        const h = this.history.get(st.id) ?? [];
        h.push({ x: st.x, y: st.y });
        if (h.length > 150) h.shift();
        this.history.set(st.id, h);
      }
    }
    const tg = this.trailG;
    tg.clear();
    for (const [id, tr] of this.trails) {
      const st = pos.get(id);
      if (!st || tr.length < 2) continue;
      const strong = id === s.selectedId;
      for (let i = 1; i < tr.length; i++) {
        const a = (i / tr.length) * (strong ? 0.5 : 0.18) * dim(id);
        tg.moveTo(tr[i - 1].x * k, tr[i - 1].y * k).lineTo(tr[i].x * k, tr[i].y * k).stroke({ width: (strong ? 1.4 : 1) * u, color: C.signal, alpha: a });
      }
    }

    // ── memory: X marks aging to red.dim, collar variant, overlap offsets, weapon diamonds ──
    this.drawMemory(s, k, u, matchMs);

    // ── relationships ──
    this.drawRelations(s, pos, k, u, dim);

    // ── selection field: vision, intent ──
    const fg0 = this.fieldG;
    fg0.clear();
    if (selAlive && sel) {
      const x = sel.x * k, y = sel.y * k;
      fg0.circle(x, y, s.visionRadius * k).fill({ color: C.signal, alpha: 0.035 });
      // dashed vision ring
      const R = s.visionRadius * k;
      const n = Math.max(24, Math.round((R * z) / 6));
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2 + this.time / 9000, a1 = ((i + 1) / n) * Math.PI * 2 + this.time / 9000;
        fg0.moveTo(x + Math.cos(a0) * R, y + Math.sin(a0) * R).arc(x, y, R, a0, a1);
      }
      fg0.stroke({ width: 1 * u, color: C.signal, alpha: 0.32 });
      if (s.intent) {
        const tx = s.intent.x * k, ty = s.intent.y * k;
        const col = s.intent.attack ? C.red : C.signal;
        dashed(fg0, x, y, tx, ty, 5 * u, 4 * u, (this.time / 40) * u);
        fg0.stroke({ width: 1.3 * u, color: col, alpha: 0.85 });
        if (s.intent.attack) {
          fg0.moveTo(tx - 4 * u, ty).lineTo(tx + 4 * u, ty).moveTo(tx, ty - 4 * u).lineTo(tx, ty + 4 * u).stroke({ width: 1.3 * u, color: col, alpha: 0.9 });
        } else fg0.circle(tx, ty, 3 * u).stroke({ width: 1.2 * u, color: col, alpha: 0.8 });
      }
    }

    // ── students ──
    const dg = this.dotsG;
    dg.clear();
    const blinkOn = Math.floor(this.time / 260) % 2 === 0;
    const breathe = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time / 700);
    const aliveCount = s.students.filter((x) => x.alive).length; // endgame labels: everyone alive, not just the departed
    const usedTags = new Set<string>();
    const labelRects: { x: number; y: number; w: number; h: number }[] = [];
    // marks themselves are obstacles for labels
    for (const st of s.students) if (st.alive && st.departed) labelRects.push({ x: st.x * k - 4 * u, y: st.y * k - 4 * u, w: 8 * u, h: 8 * u });
    for (const st of s.students) {
      if (!st.alive || !st.departed) continue;
      let x = st.x * k, y = st.y * k;
      const jit = this.jitterUntil.get(st.id) ?? 0;
      if (jit > this.time && !this.reducedMotion) {
        x += Math.sin(this.time * 0.9) * 1.6 * u;
        y += Math.cos(this.time * 1.3) * 1.2 * u;
      }
      const a = dim(st.id);
      const hover = st.id === s.hoverId;
      const r = 3 * u; // 6 px mark
      // glow (signal), keyline, core
      dg.circle(x, y, r * 2.4).fill({ color: C.signal, alpha: glowA * a });
      const pts = st.slot ? shapePoints(MODEL_SLOTS[st.slot - 1].shape, r) : null;
      if (pts) {
        // Model mark: the slot's shape in its hue, on an ink keyline (hiding keeps the shape, greyed).
        const hue = st.hiding ? 0xb9b5aa : C[MODEL_SLOTS[st.slot! - 1].token];
        const key = shapePoints(MODEL_SLOTS[st.slot! - 1].shape, r + 1.3 * u)!;
        dg.poly(key.flatMap(([px, py]) => [x + px, y + py])).fill({ color: C.ink, alpha: 0.9 * a });
        dg.poly(pts.flatMap(([px, py]) => [x + px, y + py])).fill({ color: hue, alpha: a });
      } else {
        dg.circle(x, y, r + 1.3 * u).fill({ color: C.ink, alpha: 0.9 * a });
        dg.circle(x, y, r).fill({ color: st.hiding ? 0xb9b5aa : st.slot ? C[MODEL_SLOTS[st.slot - 1].token] : C.signal, alpha: a });
      }
      if ((st.hp ?? 100) < 50) dg.circle(x, y, r * 0.5).fill({ color: C.red, alpha: a });
      if (st.hiding) dg.circle(x, y, r + (3 + breathe * 1.6) * u).stroke({ width: 0.9 * u, color: C.signal, alpha: (0.25 + breathe * 0.3) * a });
      if (st.beeping) dg.circle(x, y, r + 3.4 * u).stroke({ width: 1.4 * u, color: C.amber, alpha: blinkOn ? 1 : 0.35 });
      if ((this.combatUntil.get(st.id) ?? 0) > this.time) dg.circle(x, y, r + 1.6 * u).stroke({ width: 1.2 * u, color: C.red, alpha: 0.9 * a });
      if (hover) dg.circle(x, y, r + 4.5 * u).stroke({ width: 1.2 * u, color: C.signal, alpha: 0.9 });
      // endgame micro-labels
      if (aliveCount <= 10 && st.tag) {
        usedTags.add(st.id);
        let t = this.tags.get(st.id);
        if (!t) {
          t = new Text({ text: st.tag, style: { fontFamily: "IBM Plex Mono, monospace", fontSize: 10, fontWeight: "600", letterSpacing: 1, fill: C.signal, stroke: { color: C.ink, width: 3, join: "round" } } });
          t.resolution = 2;
          t.anchor.set(0, 0.5);
          this.tagLayer.addChild(t);
          this.tags.set(st.id, t);
        }
        // greedy placement: try four corners around the mark, skip if all collide
        const w = (st.tag.length * 6.4 + 2) * u, h = 11 * u;
        let placed: { x: number; y: number } | null = null;
        for (const [ox, oy] of [[7, -13], [7, 2], [-7 - w / u, -13], [-7 - w / u, 2]] as const) {
          const rx = x + ox * u, ry = y + oy * u;
          if (!labelRects.some((r) => rx < r.x + r.w && rx + w > r.x && ry < r.y + r.h && ry + h > r.y)) {
            placed = { x: rx, y: ry };
            break;
          }
        }
        if (placed) {
          labelRects.push({ x: placed.x, y: placed.y, w, h });
          t.anchor.set(0, 0);
          t.visible = true;
          t.scale.set(u);
          t.position.set(placed.x, placed.y);
          t.alpha = a;
        } else {
          t.visible = false;
          usedTags.delete(st.id);
        }
      }
    }
    for (const [id, t] of this.tags) if (!usedTags.has(id)) t.visible = false;

    // final-kill beat: the winner's slow-pulsing ring
    const win = this.winnerId ? pos.get(this.winnerId) : undefined;
    if (win && win.alive) {
      const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time / 520);
      dg.circle(win.x * k, win.y * k, (8 + pulse * 6) * u).stroke({ width: 1.4 * u, color: C.signal, alpha: 0.35 + pulse * 0.5 });
    }
    // the record: the winner's last 60 s as a fine signal line
    if (this.recordAt != null && this.winnerId) {
      const h = this.history.get(this.winnerId) ?? [];
      if (h.length > 1) {
        dg.moveTo(h[0].x * k, h[0].y * k);
        for (let i = 1; i < h.length; i++) dg.lineTo(h[i].x * k, h[i].y * k);
        dg.stroke({ width: 1 * u, color: C.signal, alpha: 0.8 });
      }
    }

    // selected: reticle with rotating ticks
    if (selAlive && sel) {
      const x = sel.x * k, y = sel.y * k;
      const R = 9 * u;
      dg.circle(x, y, R).stroke({ width: 1.3 * u, color: C.signal, alpha: 1 });
      const rot = this.reducedMotion ? 0 : this.time / 1600;
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        dg.moveTo(x + Math.cos(a) * (R + 2.5 * u), y + Math.sin(a) * (R + 2.5 * u)).lineTo(x + Math.cos(a) * (R + 7 * u), y + Math.sin(a) * (R + 7 * u));
      }
      dg.stroke({ width: 1.6 * u, color: C.signal, alpha: 1 });
      dg.circle(x, y, R * 2).fill({ color: C.signal, alpha: glowA * 0.6 });
    }

    // ── effects ──
    this.drawFx(dtMs, k, u, S, pos);
  }

  private drawZones(s: SceneState, S: number, u: number, matchMs: number) {
    const zk = s.zones.map((z) => z.sector + z.state).join(",");
    if (zk !== this.zoneKey) {
      this.zoneKey = zk;
      const g = this.zonesG;
      g.clear();
      this.fogMask.clear();
      const activeSet = new Set(s.zones.filter((z) => z.state === "active").map((z) => z.sector));
      const land = new Set(playableSectors().map((p) => p.name));
      const COLS = "ABCDEFGHIJ";
      const nameAt = (c: number, r: number) => (c < 0 || r < 0 || c >= GAME.GRID || r >= GAME.GRID ? null : `${COLS[c]}${r + 1}`);
      for (const z of s.zones) {
        if (z.state !== "active") continue;
        const p = parseSector(z.sector);
        if (!p) continue;
        const x = p.col * S, y = p.row * S;
        g.rect(x, y, S, S).fill({ color: C.bgRoom, alpha: 0.52 });
        this.fogMask.rect(x, y, S, S).fill({ color: 0xffffff });
        // static red hatch at −45° ("\\")
        g.beginPath();
        hatch(g, x, y, S, 7, "back");
        g.stroke({ width: 1, color: C.red, alpha: 0.38 });
        // the merged region's edge, only where it meets open land
        g.beginPath();
        let edges = 0;
        for (const [c, r, x0, y0, x1, y1] of [
          [p.col, p.row - 1, x, y, x + S, y],
          [p.col, p.row + 1, x, y + S, x + S, y + S],
          [p.col - 1, p.row, x, y, x, y + S],
          [p.col + 1, p.row, x + S, y, x + S, y + S],
        ] as const) {
          const n = nameAt(c, r);
          if (n && land.has(n) && !activeSet.has(n)) {
            g.moveTo(x0, y0).lineTo(x1, y1);
            edges++;
          }
        }
        if (edges) g.stroke({ width: 1.6, color: C.red, alpha: 0.95 });
      }
    }
    // announced: crawling amber hatch (print, masked to land) + signal outline, brackets, chip
    const ah = this.announcedHatch;
    ah.clear();
    const ag = this.announcedG;
    ag.clear();
    const crawl = this.reducedMotion ? 0 : (this.time / 90) % 9;
    const used = new Set<string>();
    for (const z of s.zones) {
      if (z.state !== "announced") continue;
      const p = parseSector(z.sector);
      if (!p) continue;
      const x = p.col * S, y = p.row * S;
      const left = (z.activatesAtMs ?? Infinity) - matchMs;
      const last5 = left <= 5000;
      const flash = last5 && Math.floor(this.time / 250) % 2 === 0;
      ah.rect(x, y, S, S).fill({ color: C.amber, alpha: flash ? 0.16 : 0.05 });
      ah.beginPath();
      hatch(ah, x, y, S, 9, "fwd", crawl);
      ah.stroke({ width: 1, color: C.amber, alpha: 0.4 });
      // dashed outline with an ink underlay (amber alone is short on contrast over land)
      for (const [x0, y0, x1, y1] of [[x, y, x + S, y], [x + S, y, x + S, y + S], [x + S, y + S, x, y + S], [x, y + S, x, y]] as const) dashed(ag, x0, y0, x1, y1, 6 * u, 4 * u, (this.time / 60) * u);
      ag.stroke({ width: 3 * u, color: C.ink, alpha: 0.7 });
      for (const [x0, y0, x1, y1] of [[x, y, x + S, y], [x + S, y, x + S, y + S], [x + S, y + S, x, y + S], [x, y + S, x, y]] as const) dashed(ag, x0, y0, x1, y1, 6 * u, 4 * u, (this.time / 60) * u);
      ag.stroke({ width: 1.4 * u, color: C.amber, alpha: 1 });
      const c = 8 * u, o = 3 * u;
      for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + S, y, -1, 1], [x, y + S, 1, -1], [x + S, y + S, -1, -1]] as const) {
        ag.moveTo(cx + dx * o, cy + dy * (o + c)).lineTo(cx + dx * o, cy + dy * o).lineTo(cx + dx * (o + c), cy + dy * o);
      }
      ag.stroke({ width: 2 * u, color: C.amber, alpha: 1 });
      // countdown chip
      if (Number.isFinite(left)) {
        used.add(z.sector);
        let t = this.chips.get(z.sector);
        if (!t) {
          t = new Text({ text: "", style: { fontFamily: "IBM Plex Mono, monospace", fontSize: 10, fontWeight: "600", letterSpacing: 1, fill: C.amber, stroke: { color: C.ink, width: 4, join: "round" } } });
          t.resolution = 2;
          this.chipLayer.addChild(t);
          this.chips.set(z.sector, t);
        }
        t.text = `${z.sector} ${formatClock(Math.max(0, left))}`;
        t.scale.set(u);
        t.position.set(x + 6 * u, y + 5 * u);
        t.alpha = flash ? 1 : last5 ? 0.55 : 1;
        t.visible = true;
      }
    }
    for (const [sec, t] of this.chips) if (!used.has(sec)) t.visible = false;
  }

  private drawMemory(s: SceneState, k: number, u: number, matchMs: number) {
    const g = this.memoryG;
    g.clear();
    const placed: { x: number; y: number }[] = [];
    const lerpC = (a: number, b: number, t: number) => {
      const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
      return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
    };
    const seenWeapons = new Set<string>();
    // the record: chronological re-light over 3 s (each X flashes red, then settles at 38%)
    const order = this.recordAt != null ? [...s.deaths].sort((a, b) => (a.atMs ?? 0) - (b.atMs ?? 0)).map((d) => d.id) : [];
    const since = this.recordAt != null ? this.time - this.recordAt : 0;
    for (const d of s.deaths) {
      let x = d.x * k, y = d.y * k;
      // overlap: spiral out from marks already placed
      for (let i = 0; i < 6 && placed.some((p) => Math.hypot(p.x - x, p.y - y) < 7 * u); i++) {
        const a = i * 2.4 + hashStr(d.id) * 6;
        x += Math.cos(a) * 6 * u;
        y += Math.sin(a) * 6 * u;
      }
      placed.push({ x, y });
      const age = d.atMs != null ? Math.max(0, Math.min(1, (matchMs - d.atMs) / 60_000)) : 1;
      let col = lerpC(C.red, C.redDim, age);
      let alpha = this.winnerId && this.recordAt == null ? 0.15 : 0.95;
      const big = d.id === s.hoverId || d.id === s.selectedId;
      let r = (big ? 5 : 3.6) * u;
      if (this.recordAt != null) {
        const at = (order.indexOf(d.id) / Math.max(1, order.length)) * 3000;
        const p = (since - at) / 400;
        if (p < 0) alpha = 0;
        else if (p < 1) {
          col = C.red;
          alpha = 1;
          r *= 1 + (1 - p) * 0.8;
        } else {
          col = C.red;
          alpha = 0.38;
        }
      }
      g.moveTo(x - r, y - r).lineTo(x + r, y + r).moveTo(x + r, y - r).lineTo(x - r, y + r).stroke({ width: 1.8 * u, color: col, alpha });
      if (d.cause && d.cause !== "combat") g.circle(x, y, r + 2.2 * u).stroke({ width: 1 * u, color: col, alpha: alpha * 0.9 });
      if (d.weapon && this.recordAt == null) {
        seenWeapons.add(d.id);
        this.weaponSeen.set(d.id, { x: d.x, y: d.y });
        const wx = x + 6 * u, wy = y - 6 * u, q = 2.6 * u;
        g.moveTo(wx, wy - q).lineTo(wx + q, wy).lineTo(wx, wy + q).lineTo(wx - q, wy).closePath().stroke({ width: 1.1 * u, color: C.signal, alpha: 0.75 });
      }
    }
    // a weapon that disappeared was picked up: pop
    if (this.recordAt == null) for (const [id, p] of this.weaponSeen) {
      if (!seenWeapons.has(id)) {
        this.weaponSeen.delete(id);
        this.fx.push({ kind: "pickup", x: p.x, y: p.y, t: 0, life: 300 });
      }
    }
  }

  private drawRelations(s: SceneState, pos: Map<string, SceneStudent>, k: number, u: number, dim: (id: string) => number) {
    const g = this.relG;
    g.clear();
    const live = (id: string) => {
      const p = pos.get(id);
      return p && p.alive && p.departed ? p : null;
    };
    // groups → minimum spanning tree (no full mesh of lines)
    const adj = new Map<string, Set<string>>();
    for (const [a, b] of s.alliances) {
      if (!live(a) || !live(b)) continue;
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a)!.add(b);
      adj.get(b)!.add(a);
    }
    const seen = new Set<string>();
    const edges: [string, string][] = [];
    for (const start of adj.keys()) {
      if (seen.has(start)) continue;
      const comp: string[] = [];
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const n = stack.pop()!;
        comp.push(n);
        for (const m of adj.get(n)!) if (!seen.has(m)) (seen.add(m), stack.push(m));
      }
      // Prim over Euclidean distance inside the component
      const inTree = new Set([comp[0]]);
      while (inTree.size < comp.length) {
        let best: [string, string, number] | null = null;
        for (const a of inTree)
          for (const b of comp) {
            if (inTree.has(b)) continue;
            const A = pos.get(a)!, B = pos.get(b)!;
            const d = Math.hypot(A.x - B.x, A.y - B.y);
            if (!best || d < best[2]) best = [a, b, d];
          }
        if (!best) break;
        inTree.add(best[1]);
        edges.push([best[0], best[1]]);
      }
    }
    for (const [a, b] of edges) {
      const A = pos.get(a)!, B = pos.get(b)!;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!this.allianceSeen.has(key)) this.allianceSeen.set(key, this.time);
      const age = Math.min(1, (this.time - this.allianceSeen.get(key)!) / 500);
      const p = EASE.out(age);
      const len = Math.hypot(A.x - B.x, A.y - B.y);
      const fade = Math.max(0.15, Math.min(1, 1 - (len - 80) / 220));
      const ax = A.x * k, ay = A.y * k;
      const bx = ax + (B.x * k - ax) * p, by = ay + (B.y * k - ay) * p;
      g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 1.1 * u, color: C.signal, alpha: 0.5 * fade * Math.min(dim(a), dim(b)) });
    }
    // pending proposals: dashed, faint
    for (const [a, b] of s.proposals ?? []) {
      const A = live(a), B = live(b);
      if (!A || !B) continue;
      dashed(g, A.x * k, A.y * k, B.x * k, B.y * k, 3 * u, 4 * u);
      g.stroke({ width: 1 * u, color: C.signal, alpha: 0.32 });
    }
  }

  private drawFx(dtMs: number, k: number, u: number, S: number, pos: Map<string, SceneStudent>) {
    const fg = this.fxG;
    fg.clear();
    const flash = this.flashG;
    flash.clear();
    const step = dtMs * this.fxScale;
    for (const f of this.fx) if (!f.pinned) f.t += step;
    this.fx = this.fx.filter((f) => f.pinned || f.t < f.life);
    for (const f of this.fx) {
      if (f.t < 0) continue;
      const p = f.t / f.life;
      switch (f.kind) {
        case "tracer": {
          const ax = f.x1 * k, ay = f.y1 * k, bx = f.x2 * k, by = f.y2 * k;
          const shots = f.style === "smg" ? 4 : f.style === "shotgun" ? 5 : 1;
          for (let i = 0; i < shots; i++) {
            let q = p, sx = bx, sy = by;
            if (f.style === "smg") q = (f.t - i * 60) / 150;
            if (f.style === "shotgun") {
              const a = Math.atan2(by - ay, bx - ax) + (i - 2) * 0.06 + ((f.seed ?? 0.5) - 0.5) * 0.04;
              const d = Math.hypot(bx - ax, by - ay);
              sx = ax + Math.cos(a) * d;
              sy = ay + Math.sin(a) * d;
            }
            if (q < 0 || q > 1) continue;
            const head = Math.min(1, q * 1.7), tail = Math.max(0, q * 1.7 - 0.55);
            fg.moveTo(ax + (sx - ax) * tail, ay + (sy - ay) * tail).lineTo(ax + (sx - ax) * head, ay + (sy - ay) * head).stroke({ width: (f.style === "shotgun" ? 1.1 : 1.5) * u, color: C.signalHot, alpha: 1 - q * 0.6 });
          }
          break;
        }
        case "bolt": {
          const q = EASE.out(Math.min(1, p * 1.2));
          const ax = f.x1 * k, ay = f.y1 * k, bx = f.x2 * k, by = f.y2 * k;
          const hx = ax + (bx - ax) * q, hy = ay + (by - ay) * q;
          const d = Math.hypot(bx - ax, by - ay) || 1;
          fg.moveTo(hx - ((bx - ax) / d) * 7 * u, hy - ((by - ay) / d) * 7 * u).lineTo(hx, hy).stroke({ width: 1.8 * u, color: C.signalHot, alpha: 1 - p * 0.3 });
          break;
        }
        case "thrown": {
          const ax = f.x1 * k, ay = f.y1 * k, bx = f.x2 * k, by = f.y2 * k;
          const d = Math.hypot(bx - ax, by - ay);
          for (let i = 0; i < 5; i++) {
            const q = p - i * 0.06;
            if (q < 0 || q > 1) continue;
            const lift = Math.sin(q * Math.PI) * Math.min(18 * u, d * 0.25);
            fg.circle(ax + (bx - ax) * q, ay + (by - ay) * q - lift, (1.4 - i * 0.2) * u).fill({ color: C.signalHot, alpha: 1 - i * 0.18 });
          }
          break;
        }
        case "melee": {
          const x = f.x * k, y = f.y * k;
          const base = f.ax != null && f.ay != null ? Math.atan2(f.y - f.ay, f.x - f.ax) : 0;
          const R = 7 * u;
          const a0 = base - 0.9 + p * 1.8 - 0.5, a1 = a0 + 0.9;
          fg.moveTo(x + Math.cos(a0) * R, y + Math.sin(a0) * R).arc(x, y, R, a0, a1).stroke({ width: 1.6 * u, color: C.signalHot, alpha: 1 - p });
          break;
        }
        case "noise": {
          fg.circle(f.x * k, f.y * k, (4 + p * 22) * u).stroke({ width: 1 * u, color: C.signal, alpha: (1 - p) * 0.3 });
          break;
        }
        case "sparks": {
          const x = f.x * k, y = f.y * k;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + (f.seed ?? 0) * 6;
            const r0 = (2 + p * 4) * u, r1 = (4 + p * 8) * u;
            fg.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0).lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
          }
          fg.stroke({ width: 1 * u, color: C.signalHot, alpha: 1 - p });
          break;
        }
        case "pulse": {
          const q = this.studentPos.get(f.id);
          if (!q) break;
          fg.circle(q.x * k, q.y * k, (4 + p * 11) * u).stroke({ width: 1.5 * u, color: C.red, alpha: 1 - p });
          break;
        }
        case "deathFlash": {
          const x = f.x * k, y = f.y * k;
          // t0 burst (signal.hot), then a red ring, the X draws in (memory layer keeps it)
          if (p < 0.2) fg.circle(x, y, (3 + p * 30) * u).fill({ color: C.signalHot, alpha: (1 - p / 0.2) * 0.9 });
          fg.circle(x, y, (5 + EASE.out(p) * (f.big ? 34 : 20)) * u).stroke({ width: (f.collar ? 2.2 : 1.5) * u, color: C.red, alpha: 1 - p });
          if (f.collar) fg.circle(x, y, (3 + EASE.out(p) * 12) * u).stroke({ width: 1 * u, color: C.red, alpha: (1 - p) * 0.7 });
          const xd = Math.min(1, Math.max(0, (p - 0.2) / 0.4)) * 4.5 * u;
          if (xd > 0) fg.moveTo(x - xd, y - xd).lineTo(x + xd, y + xd).moveTo(x + xd, y - xd).lineTo(x - xd, y + xd).stroke({ width: 1.8 * u, color: C.red, alpha: 1 });
          if (f.big && !this.reducedMotion && f.t < 180 && Math.floor(f.t / 45) % 2 === 0) flash.rect(0, 0, this.size, this.size).fill({ color: C.red, alpha: 0.12 });
          break;
        }
        case "sectorFlash":
        case "activate": {
          const z = parseSector(f.sector);
          if (!z) break;
          const x = z.col * S, y = z.row * S;
          // activation: a white-hot flash, then the hatch sweeps in, then the red settles
          if (p < 0.18) fg.rect(x, y, S, S).fill({ color: C.signalHot, alpha: (1 - p / 0.18) * 0.5 });
          const sweep = Math.min(1, p / 0.7);
          fg.beginPath();
          hatch(fg, x, y, S, 7, "back", 0, 0, sweep);
          fg.stroke({ width: 1.4 * u, color: C.red, alpha: (1 - p) * 0.8 });
          fg.rect(x, y, S, S).stroke({ width: 2 * u, color: C.red, alpha: 1 - p });
          break;
        }
        case "highlight": {
          const z = parseSector(f.sector);
          if (!z) break;
          const a = p < 0.15 ? p / 0.15 : 1 - Math.max(0, (p - 0.6) / 0.4);
          fg.rect(z.col * S, z.row * S, S, S).fill({ color: C.signal, alpha: 0.08 * a });
          fg.rect(z.col * S + u, z.row * S + u, S - 2 * u, S - 2 * u).stroke({ width: 2 * u, color: C.signal, alpha: 0.95 * a });
          break;
        }
        case "snap":
        case "declined": {
          const A = this.studentPos.get(f.a), B = this.studentPos.get(f.b);
          if (!A || !B) break;
          const ax = A.x * k, ay = A.y * k, bx = B.x * k, by = B.y * k;
          if (f.kind === "declined") {
            if (Math.floor(f.t / 70) % 2 === 0) {
              dashed(fg, ax, ay, bx, by, 3 * u, 3 * u);
              fg.stroke({ width: 1 * u, color: C.red, alpha: 0.7 * (1 - p) });
            }
            break;
          }
          const mx = (ax + bx) / 2, my = (ay + by) / 2;
          const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1;
          const sep = EASE.out(p) * 10 * u;
          const ox = (nx / nl) * sep * 0.5, oy = (ny / nl) * sep * 0.5;
          const g1 = 0.5 - p * 0.18;
          fg.moveTo(ax, ay).lineTo(ax + (mx - ax) * (g1 * 2) + ox, ay + (my - ay) * (g1 * 2) + oy);
          fg.moveTo(bx, by).lineTo(bx + (mx - bx) * (g1 * 2) - ox, by + (my - by) * (g1 * 2) - oy);
          fg.stroke({ width: 1.8 * u, color: C.red, alpha: 1 - p });
          break;
        }
        case "speech": {
          const q = this.studentPos.get(f.id);
          if (!q || !pos.get(f.id)?.alive) break;
          const pop = Math.min(1, f.t / 140);
          const fade = f.t > f.life - 300 ? (f.life - f.t) / 300 : 1;
          const sc = (0.6 + 0.4 * pop) * u;
          const x = q.x * k + 8 * u, y = q.y * k - 9 * u;
          for (let i = 0; i < 3; i++) {
            const on = (Math.floor(f.t / 220) % 3) >= i;
            fg.circle(x + i * 3.4 * sc, y, 1.2 * sc).fill({ color: C.signal, alpha: (on ? 0.95 : 0.35) * fade });
          }
          break;
        }
        case "depart": {
          const x = SCHOOL.x * k, y = (SCHOOL.y - 10) * k;
          fg.circle(x, y, (6 + EASE.out(p) * 26) * u).stroke({ width: 1.2 * u, color: C.signal, alpha: (1 - p) * 0.7 });
          break;
        }
        case "pickup": {
          const x = f.x * k + 6 * u, y = f.y * k - 6 * u, q = (2.6 + p * 6) * u;
          fg.moveTo(x, y - q).lineTo(x + q, y).lineTo(x, y + q).lineTo(x - q, y).closePath().stroke({ width: 1.1 * u, color: C.signal, alpha: 1 - p });
          break;
        }
      }
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.rebakeTimer) clearTimeout(this.rebakeTimer);
    this.pendingBake?.cancel();
    this.app.destroy(true, { children: true, texture: true });
  }
}
