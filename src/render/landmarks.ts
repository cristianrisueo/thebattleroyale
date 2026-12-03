// Named places on the chart. Derived once from the fixed island (src/engine/map.ts),
// so they are stable across seeds. Purely cosmetic: the simulation knows nothing
// about them except the school.

import { GAME } from "@/config/game";
import { SCHOOL, SECTOR_BY_NAME, isWalkable, sampleField, elevationField, FIELD_RES } from "@/engine/map";

export type LandmarkKind = "school" | "lighthouse" | "clinic" | "summit" | "harbor";

export interface Landmark {
  kind: LandmarkKind;
  label: string;
  x: number;
  y: number;
  /** Label offset in px at scale 1 (screen space). */
  lx?: number;
  ly?: number;
}

/** Walkable point nearest to (x,y) searching outward. */
function nearestLand(x: number, y: number, maxR = 120): { x: number; y: number } {
  if (isWalkable(x, y)) return { x, y };
  for (let r = 4; r <= maxR; r += 4) {
    for (let a = 0; a < 24; a++) {
      const px = x + Math.cos((a / 24) * Math.PI * 2) * r, py = y + Math.sin((a / 24) * Math.PI * 2) * r;
      if (isWalkable(px, py)) return { x: px, y: py };
    }
  }
  return { x, y };
}

/** The coast point farthest out along a direction from a sector center (lighthouse sits on the tip). */
function coastTip(sector: string, dx: number, dy: number): { x: number; y: number } {
  const s = SECTOR_BY_NAME[sector];
  let best = { x: s.cx, y: s.cy };
  for (let t = 0; t < 140; t += 2) {
    const x = s.cx + dx * t, y = s.cy + dy * t;
    if (isWalkable(x, y)) best = { x, y };
  }
  return { x: best.x - dx * 6, y: best.y - dy * 6 };
}

/** Highest elevation in a box of sectors. */
function summit(sectors: string[]): { x: number; y: number; e: number } {
  const elev = elevationField();
  let best = { x: 0, y: 0, e: -1 };
  for (const n of sectors) {
    const s = SECTOR_BY_NAME[n];
    for (let a = 0; a < 20; a++)
      for (let b = 0; b < 20; b++) {
        const x = s.col * GAME.SECTOR + 2.5 + a * 5, y = s.row * GAME.SECTOR + 2.5 + b * 5;
        const e = sampleField(elev, x, y);
        if (e > best.e) best = { x, y, e };
      }
  }
  return best;
}

let cache: Landmark[] | null = null;

export function landmarks(): Landmark[] {
  if (cache) return cache;
  void FIELD_RES;
  const north = summit(["F3", "G3", "H3", "G2", "G4"]);
  const south = summit(["B6", "C6", "C7", "D8"]);
  const light = coastTip("G1", 0.35, -1);
  const clinic = nearestLand(SECTOR_BY_NAME.G7.cx + 8, SECTOR_BY_NAME.G7.cy - 6);
  const harbor = (() => {
    // the bay at G9: the walkable point closest to the bay's center, on its north shore
    const s = SECTOR_BY_NAME.G9;
    return nearestLand(s.cx, s.cy - 30, 80);
  })();
  cache = [
    { kind: "school", label: "SCHOOL", x: SCHOOL.x, y: SCHOOL.y - 10, ly: 16 },
    { kind: "lighthouse", label: "LIGHTHOUSE", x: light.x, y: light.y, ly: -14 },
    { kind: "clinic", label: "CLINIC", x: clinic.x, y: clinic.y, ly: 14 },
    { kind: "summit", label: `NORTH HILL ${Math.round(80 + north.e * 260)}`, x: north.x, y: north.y, ly: -13 },
    { kind: "summit", label: `SOUTH HILL ${Math.round(80 + south.e * 260)}`, x: south.x, y: south.y, ly: -13 },
    { kind: "harbor", label: "HARBOR", x: harbor.x, y: harbor.y, ly: 15 },
  ];
  return cache;
}
