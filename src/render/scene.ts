// The island scene (PixiJS v8). Imperative and framework-free: the React
// wrapper feeds it a SceneState every frame and forwards effect calls.

import { Application, ColorMatrixFilter, Container, Graphics, Sprite, Texture, TilingSprite } from "pixi.js";
import { GlowFilter } from "pixi-filters";
import { GAME, parseSector } from "@/config/game";
import { SCHOOL, playableSectors } from "@/engine/map";
import { bakeChart } from "./chart";

export interface SceneStudent {
  id: string;
  x: number;
  y: number;
  alive: boolean;
  departed: boolean;
  beeping: boolean;
  hiding: boolean;
}

export interface SceneZone {
  sector: string;
  state: "announced" | "active";
}

export interface SceneDeath {
  id: string;
  x: number;
  y: number;
}

export interface SceneState {
  students: SceneStudent[];
  zones: SceneZone[];
  alliances: [string, string][];
  deaths: SceneDeath[];
  dayFrac: number;
  selectedId: string | null;
  hoverId: string | null;
  intent: { x: number; y: number } | null;
  visionRadius: number;
}

const COLOR = {
  dot: 0xf2eee3,
  dotDim: 0xb9b5aa,
  red: 0xc1272d,
  amber: 0xd9a441,
  chalk: 0xe6e2d6,
  ink: 0x0b0d0e,
  zoneShade: 0x07090a,
  alliance: 0xe6e2d6,
};

export type Fx = (
  | { kind: "tracer"; x1: number; y1: number; x2: number; y2: number; t: number; life: number }
  | { kind: "melee"; x: number; y: number; t: number; life: number }
  | { kind: "pulse"; id: string; t: number; life: number }
  | { kind: "sectorFlash"; sector: string; t: number; life: number }
  | { kind: "highlight"; sector: string; t: number; life: number }
  | { kind: "snap"; a: string; b: string; t: number; life: number }
  | { kind: "speech"; id: string; t: number; life: number }
  | { kind: "deathFlash"; x: number; y: number; t: number; life: number }
) & { pinned?: boolean };

// Day/night grading matrices (subtle). 4x5 row-major.
const ID = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const NIGHT = [0.66, 0, 0, 0, 0, 0, 0.72, 0, 0, 0, 0, 0, 0.84, 0, 0.01, 0, 0, 0, 1, 0];
const DUSK = [1.02, 0, 0, 0, 0.01, 0, 0.93, 0, 0, 0, 0, 0, 0.84, 0, 0, 0, 0, 0, 1, 0];
const DAWN = [0.95, 0, 0, 0, 0.01, 0, 0.93, 0, 0, 0, 0, 0, 0.95, 0, 0.01, 0, 0, 0, 1, 0];

function lerpM(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => v + (b[i] - v) * t);
}

/** Matrix for a time of day (0..1, 0 = midnight). */
export function gradeFor(dayFrac: number): number[] {
  const h = dayFrac * 24;
  // keyframes: 0 night, 5 night, 6.5 dawn, 8.5 day, 17 day, 19 dusk, 20.5 night, 24 night
  const keys: [number, number[]][] = [
    [0, NIGHT], [5, NIGHT], [6.5, DAWN], [8.5, ID], [17, ID], [19, DUSK], [20.5, NIGHT], [24, NIGHT],
  ];
  for (let i = 0; i < keys.length - 1; i++) {
    const [h0, m0] = keys[i];
    const [h1, m1] = keys[i + 1];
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

function noiseTexture(size = 256): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size);
    // tileable soft noise from a few sines + random grain
    const v =
      0.5 +
      0.18 * Math.sin((x / size) * Math.PI * 6 + Math.sin((y / size) * Math.PI * 4) * 1.4) +
      0.14 * Math.sin((y / size) * Math.PI * 8 + Math.cos((x / size) * Math.PI * 2) * 2) +
      (Math.random() - 0.5) * 0.35;
    const a = Math.max(0, Math.min(1, v));
    img.data[i * 4] = 18;
    img.data[i * 4 + 1] = 20;
    img.data[i * 4 + 2] = 22;
    img.data[i * 4 + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  return Texture.from(c);
}

export class IslandScene {
  app: Application;
  size = 0;
  k = 1; // px per meter
  private terrain = new Container();
  private chart: Sprite | null = null;
  private zonesG = new Graphics();
  private announcedG = new Graphics();
  private fogMask = new Graphics();
  private fog: TilingSprite | null = null;
  private flashG = new Graphics();
  private schoolG = new Graphics();
  private linesG = new Graphics();
  private intentG = new Graphics();
  private deathsG = new Graphics();
  private dotsG = new Graphics();
  private selectedG = new Graphics();
  private fxG = new Graphics();
  private grade = new ColorMatrixFilter();
  private glow: GlowFilter;
  private fx: Fx[] = [];
  private state: SceneState | null = null;
  private zoneKey = "";
  private deathKey = "";
  private time = 0;
  private studentPos = new Map<string, { x: number; y: number }>();
  private destroyed = false;

  private constructor(app: Application) {
    this.app = app;
    this.glow = new GlowFilter({ distance: 10, outerStrength: 2.2, innerStrength: 0, color: COLOR.chalk, quality: 0.3 });
  }

  static async create(host: HTMLElement, size: number): Promise<IslandScene> {
    const app = new Application();
    await app.init({
      width: size,
      height: size,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      preference: "webgl",
    });
    host.appendChild(app.canvas);
    const scene = new IslandScene(app);
    scene.build(size);
    return scene;
  }

  private build(size: number) {
    const stage = this.app.stage;
    this.terrain.filters = [this.grade];
    stage.addChild(this.terrain);
    this.selectedG.filters = [this.glow];
    stage.addChild(this.flashG, this.schoolG, this.linesG, this.intentG, this.deathsG, this.dotsG, this.selectedG, this.fxG);
    this.layout(size);
    this.app.ticker.add((t) => this.frame(t.deltaMS));
  }

  /** (Re)bake the chart for a new pixel size. */
  layout(size: number) {
    this.size = size;
    this.k = size / GAME.WORLD;
    this.app.renderer.resize(size, size);
    const res = Math.min(2, window.devicePixelRatio || 1);
    const bakeSize = Math.min(2048, Math.round(size * res));
    const tex = Texture.from(bakeChart({ size: bakeSize }));
    if (this.chart) {
      this.terrain.removeChild(this.chart);
      this.chart.destroy({ texture: true });
    }
    this.chart = new Sprite(tex);
    this.chart.width = size;
    this.chart.height = size;
    this.terrain.addChildAt(this.chart, 0);

    if (!this.fog) {
      this.fog = new TilingSprite({ texture: noiseTexture(), width: size, height: size });
      this.fog.alpha = 0.75;
      this.fog.mask = this.fogMask;
      this.terrain.addChild(this.zonesG, this.fog, this.fogMask, this.announcedG);
    } else {
      this.fog.width = size;
      this.fog.height = size;
    }
    this.zoneKey = "";
    this.deathKey = "";
    this.drawSchool();
  }

  private drawSchool() {
    const g = this.schoolG;
    g.clear();
    const x = SCHOOL.x * this.k, y = (SCHOOL.y - 10) * this.k;
    const s = 7;
    g.rect(x - s, y - s, s * 2, s * 2).fill({ color: COLOR.ink, alpha: 0.85 }).stroke({ width: 1.2, color: COLOR.chalk, alpha: 0.9 });
    g.moveTo(x - s + 3, y + s - 3).lineTo(x - s + 3, y - s + 3).lineTo(x + s - 3, y - s + 3).stroke({ width: 1, color: COLOR.chalk, alpha: 0.9 });
    g.rect(x - 1.5, y - 1.5, 3, 3).fill({ color: COLOR.chalk });
  }

  setState(s: SceneState) {
    this.state = s;
    for (const st of s.students) this.studentPos.set(st.id, { x: st.x, y: st.y });
  }

  // ───────── Effects API ─────────
  tracer(from: { x: number; y: number }, to: { x: number; y: number }) {
    this.fx.push({ kind: "tracer", x1: from.x, y1: from.y, x2: to.x, y2: to.y, t: 0, life: 120 });
  }
  melee(x: number, y: number) {
    this.fx.push({ kind: "melee", x, y, t: 0, life: 300 });
  }
  hitPulse(id: string) {
    this.fx.push({ kind: "pulse", id, t: 0, life: 380 });
  }
  sectorFlash(sector: string) {
    this.fx.push({ kind: "sectorFlash", sector, t: 0, life: 600 });
  }
  /** Chalk outline on a sector for ~1 s (clicked sector codes in the log). */
  highlightSector(sector: string) {
    this.fx = this.fx.filter((f) => !(f.kind === "highlight" && f.sector === sector));
    this.fx.push({ kind: "highlight", sector, t: 0, life: 1100 });
  }
  deathFlash(x: number, y: number) {
    this.fx.push({ kind: "deathFlash", x, y, t: 0, life: 300 });
  }
  betrayal(a: string, b: string) {
    this.fx.push({ kind: "snap", a, b, t: 0, life: 600 });
  }
  speech(id: string) {
    this.fx = this.fx.filter((f) => !(f.kind === "speech" && f.id === id));
    this.fx.push({ kind: "speech", id, t: 0, life: 2000 });
  }

  /** Adds an effect; pinned effects stay frozen at their current progress (playground). */
  addFx(fx: Fx) {
    this.fx.push(fx);
  }

  clearFx() {
    this.fx = [];
  }

  /** World meters → nearest student / death mark within radius (px). */
  pick(px: number, py: number, radiusPx = 9): { kind: "student" | "death"; id: string } | null {
    if (!this.state) return null;
    const wx = px / this.k, wy = py / this.k;
    const r = radiusPx / this.k;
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

  // ───────── Frame ─────────
  private frame(dtMs: number) {
    if (this.destroyed || !this.state) return;
    this.time += dtMs;
    const s = this.state;
    const k = this.k;
    const S = GAME.SECTOR * k;

    this.grade.matrix = gradeFor(s.dayFrac) as unknown as ColorMatrixFilter["matrix"];

    // Zones (redraw only on change; announced pulse via alpha).
    const zk = s.zones.map((z) => z.sector + z.state).join(",");
    if (zk !== this.zoneKey) {
      this.zoneKey = zk;
      this.zonesG.clear();
      this.fogMask.clear();
      this.announcedG.clear();
      const activeSet = new Set(s.zones.filter((z) => z.state === "active").map((z) => z.sector));
      const land = new Set(playableSectors().map((p) => p.name));
      const COLS = "ABCDEFGHIJ";
      const nameAt = (c: number, r: number) => (c < 0 || r < 0 || c >= GAME.GRID || r >= GAME.GRID ? null : `${COLS[c]}${r + 1}`);
      for (const z of s.zones) {
        const p = parseSector(z.sector);
        if (!p) continue;
        const x = p.col * S, y = p.row * S;
        if (z.state === "active") {
          this.zonesG.rect(x, y, S, S).fill({ color: COLOR.zoneShade, alpha: 0.5 });
          this.fogMask.rect(x, y, S, S).fill({ color: 0xffffff });
          // Red rule only where forbidden ground meets open land: the outline of the
          // shrinking safe area, not a grid of boxes.
          const edges: [number, number, number, number, number, number][] = [
            [p.col, p.row - 1, x, y, x + S, y],
            [p.col, p.row + 1, x, y + S, x + S, y + S],
            [p.col - 1, p.row, x, y, x, y + S],
            [p.col + 1, p.row, x + S, y, x + S, y + S],
          ];
          // Pixi v8 keeps the last shape as the active path: start a fresh one,
          // and stroke only if an edge was added (else the cell rect is re-stroked).
          this.zonesG.beginPath();
          let edgeCount = 0;
          for (const [c, r, x0, y0, x1, y1] of edges) {
            const n = nameAt(c, r);
            if (n && land.has(n) && !activeSet.has(n)) {
              this.zonesG.moveTo(x0, y0).lineTo(x1, y1);
              edgeCount++;
            }
          }
          if (edgeCount) this.zonesG.stroke({ width: 1.5, color: COLOR.red, alpha: 0.9 });
          this.zonesG.beginPath();
          // diagonal hatching for a printed "restricted" look
          for (let d = -S; d < S; d += 6) {
            const x0 = Math.max(x, x + d), y0 = Math.max(y, y - d);
            const x1 = Math.min(x + S, x + d + S), y1 = Math.min(y + S, y + S - d);
            if (x1 > x0 && y1 > y0) this.zonesG.moveTo(x0, y0).lineTo(x1, y1);
          }
          this.zonesG.stroke({ width: 0.8, color: COLOR.red, alpha: 0.26 });
        } else {
          this.announcedG.rect(x + 1, y + 1, S - 2, S - 2).fill({ color: COLOR.amber, alpha: 0.07 }).stroke({ width: 1.5, color: COLOR.amber, alpha: 0.95 });
          // corner ticks
          const c = 7;
          for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + S, y, -1, 1], [x, y + S, 1, -1], [x + S, y + S, -1, -1]] as const) {
            this.announcedG.moveTo(cx + dx * 3, cy + dy * (3 + c)).lineTo(cx + dx * 3, cy + dy * 3).lineTo(cx + dx * (3 + c), cy + dy * 3);
          }
          this.announcedG.stroke({ width: 2, color: COLOR.amber, alpha: 1 });
        }
      }
    }
    // Pulse, but never fade out: a coming zone must stay readable at any instant.
    this.announcedG.alpha = 0.82 + 0.18 * Math.sin(this.time / 380);
    if (this.fog) {
      this.fog.tilePosition.x = this.time * 0.006;
      this.fog.tilePosition.y = this.time * 0.003;
    }

    // Death marks (persistent): redraw on change.
    const dk = s.deaths.map((d) => d.id).join(",") + "|" + (s.hoverId ?? "");
    if (dk !== this.deathKey) {
      this.deathKey = dk;
      const g = this.deathsG;
      g.clear();
      for (const d of s.deaths) {
        const x = d.x * k, y = d.y * k;
        const r = d.id === s.hoverId || d.id === s.selectedId ? 5 : 3.6;
        g.moveTo(x - r, y - r).lineTo(x + r, y + r).moveTo(x + r, y - r).lineTo(x - r, y + r);
      }
      g.stroke({ width: 1.7, color: COLOR.red, alpha: 0.95 });
    }

    // Alliance lines.
    const pos = new Map(s.students.map((st) => [st.id, st]));
    const lg = this.linesG;
    lg.clear();
    for (const [a, b] of s.alliances) {
      const A = pos.get(a), B = pos.get(b);
      if (!A || !B || !A.alive || !B.alive || !A.departed || !B.departed) continue;
      lg.moveTo(A.x * k, A.y * k).lineTo(B.x * k, B.y * k);
    }
    lg.stroke({ width: 1, color: COLOR.alliance, alpha: 0.42 });

    // Selected: vision circle + dashed intent line.
    const ig = this.intentG;
    ig.clear();
    const sel = s.selectedId ? pos.get(s.selectedId) : undefined;
    if (sel && sel.alive && sel.departed) {
      const x = sel.x * k, y = sel.y * k;
      ig.circle(x, y, s.visionRadius * k).fill({ color: COLOR.chalk, alpha: 0.045 }).stroke({ width: 1, color: COLOR.chalk, alpha: 0.28 });
      if (s.intent) {
        const tx = s.intent.x * k, ty = s.intent.y * k;
        const len = Math.hypot(tx - x, ty - y);
        const dash = 5, gap = 4;
        const off = (this.time / 40) % (dash + gap);
        for (let d = -off; d < len; d += dash + gap) {
          const d0 = Math.max(0, d), d1 = Math.min(len, d + dash);
          if (d1 <= d0) continue;
          ig.moveTo(x + ((tx - x) * d0) / len, y + ((ty - y) * d0) / len).lineTo(x + ((tx - x) * d1) / len, y + ((ty - y) * d1) / len);
        }
        ig.stroke({ width: 1.2, color: COLOR.chalk, alpha: 0.75 });
        ig.circle(tx, ty, 3).stroke({ width: 1.2, color: COLOR.chalk, alpha: 0.75 });
      }
    }

    // Dots.
    const dg = this.dotsG;
    dg.clear();
    const blinkOn = Math.floor(this.time / 260) % 2 === 0;
    for (const st of s.students) {
      if (!st.alive || !st.departed) continue;
      const x = st.x * k, y = st.y * k;
      const color = st.beeping && blinkOn ? COLOR.amber : st.hiding ? COLOR.dotDim : COLOR.dot;
      const r = st.id === s.hoverId ? 4.4 : 3.6;
      dg.circle(x, y, r + 1.2).fill({ color: COLOR.ink, alpha: 0.55 });
      dg.circle(x, y, r).fill({ color });
      if (st.hiding) dg.circle(x, y, r + 2.6).stroke({ width: 0.8, color: COLOR.dotDim, alpha: 0.6 });
    }

    // Selected ring with glow.
    const sg = this.selectedG;
    sg.clear();
    if (sel && sel.alive && sel.departed) {
      const x = sel.x * k, y = sel.y * k;
      sg.circle(x, y, 8).stroke({ width: 1.5, color: COLOR.chalk, alpha: 1 });
      sg.circle(x, y, 3.8).fill({ color: COLOR.dot });
    }

    // Effects.
    const fg = this.fxG;
    fg.clear();
    this.flashG.clear();
    for (const f of this.fx) if (!f.pinned) f.t += dtMs;
    this.fx = this.fx.filter((f) => f.pinned || f.t < f.life);
    for (const f of this.fx) {
      const p = f.t / f.life;
      switch (f.kind) {
        case "tracer": {
          const ax = f.x1 * k, ay = f.y1 * k, bx = f.x2 * k, by = f.y2 * k;
          const head = Math.min(1, p * 1.6);
          const tail = Math.max(0, p * 1.6 - 0.6);
          fg.moveTo(ax + (bx - ax) * tail, ay + (by - ay) * tail)
            .lineTo(ax + (bx - ax) * head, ay + (by - ay) * head)
            .stroke({ width: 1.6, color: 0xfff4d6, alpha: 1 - p * 0.5 });
          break;
        }
        case "melee": {
          const x = f.x * k, y = f.y * k;
          const r = 3 + p * 9;
          fg.circle(x, y, r).fill({ color: 0xfff4d6, alpha: (1 - p) * 0.55 });
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + 0.6;
            fg.moveTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6).lineTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3);
          }
          fg.stroke({ width: 1.3, color: 0xfff4d6, alpha: 1 - p });
          break;
        }
        case "pulse": {
          const q = this.studentPos.get(f.id);
          if (!q) break;
          fg.circle(q.x * k, q.y * k, 4 + p * 12).stroke({ width: 1.6, color: COLOR.red, alpha: 1 - p });
          break;
        }
        case "deathFlash": {
          fg.circle(f.x * k, f.y * k, 4 + p * 18).fill({ color: COLOR.red, alpha: (1 - p) * 0.5 });
          break;
        }
        case "sectorFlash": {
          const z = parseSector(f.sector);
          if (!z) break;
          this.flashG.rect(z.col * S, z.row * S, S, S).fill({ color: COLOR.red, alpha: (1 - p) * 0.45 });
          break;
        }
        case "highlight": {
          const z = parseSector(f.sector);
          if (!z) break;
          const a = p < 0.15 ? p / 0.15 : 1 - Math.max(0, (p - 0.6) / 0.4);
          fg.rect(z.col * S, z.row * S, S, S).fill({ color: COLOR.chalk, alpha: 0.1 * a });
          fg.rect(z.col * S + 1, z.row * S + 1, S - 2, S - 2).stroke({ width: 2, color: COLOR.chalk, alpha: 0.95 * a });
          break;
        }
        case "snap": {
          const A = this.studentPos.get(f.a), B = this.studentPos.get(f.b);
          if (!A || !B) break;
          const ax = A.x * k, ay = A.y * k, bx = B.x * k, by = B.y * k;
          const mx = (ax + bx) / 2, my = (ay + by) / 2;
          const sep = p * 10;
          const nx = -(by - ay), ny = bx - ax;
          const nl = Math.hypot(nx, ny) || 1;
          const ox = (nx / nl) * sep * 0.5, oy = (ny / nl) * sep * 0.5;
          const alpha = 1 - p;
          const g1 = 0.5 - p * 0.15;
          fg.moveTo(ax, ay).lineTo(ax + (mx - ax) * (g1 * 2) + ox, ay + (my - ay) * (g1 * 2) + oy);
          fg.moveTo(bx, by).lineTo(bx + (mx - bx) * (g1 * 2) - ox, by + (my - by) * (g1 * 2) - oy);
          fg.stroke({ width: 1.8, color: COLOR.red, alpha });
          break;
        }
        case "speech": {
          const q = this.studentPos.get(f.id);
          if (!q) break;
          const pop = Math.min(1, f.t / 140);
          const fade = f.t > f.life - 300 ? (f.life - f.t) / 300 : 1;
          const scale = 0.6 + 0.4 * pop + (pop < 1 ? 0 : 0);
          const x = q.x * k, y = q.y * k - 12;
          const w = 11 * scale, h = 8 * scale;
          fg.rect(x - w / 2, y - h, w, h).fill({ color: COLOR.chalk, alpha: 0.95 * fade });
          fg.moveTo(x - 2 * scale, y).lineTo(x - 4 * scale, y + 3.5 * scale).lineTo(x + 1.5 * scale, y).fill({ color: COLOR.chalk, alpha: 0.95 * fade });
          for (let i = -1; i <= 1; i++) fg.circle(x + i * 2.6 * scale, y - h / 2, 0.9 * scale).fill({ color: COLOR.ink, alpha: fade });
          break;
        }
      }
    }
  }

  destroy() {
    this.destroyed = true;
    this.app.destroy(true, { children: true, texture: true });
  }
}
