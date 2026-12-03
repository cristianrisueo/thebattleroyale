"use client";

// Playground bench for the map: trigger every combat and death effect, walk
// the alliance lifecycle, activate a zone, ping a departure, replay the boot
// sequence, the final-kill beat and the end-screen record, and drive the
// camera. Everything runs on a live IslandScene with mock students.

import { useMemo, useRef, useState } from "react";
import { IslandView } from "@/render/IslandView";
import type { IslandScene, SceneDeath, SceneState } from "@/render/scene";
import { mockStudents, mockZones } from "@/ui/mock";
import { Label, cx } from "@/ui/primitives";

type Style = "pistol" | "smg" | "shotgun" | "crossbow" | "thrown" | "melee";

function Btn({ children, onClick, tone = "chalk" }: { children: React.ReactNode; onClick: () => void; tone?: "chalk" | "red" | "amber" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "h-7 border px-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] transition-colors hover:text-chalk",
        tone === "red" ? "border-program/50 text-program" : tone === "amber" ? "border-amber/50 text-amber" : "border-chalk/20 text-chalk-dim hover:border-chalk/40",
      )}
    >
      {children}
    </button>
  );
}

export function MapBeats() {
  const base = useMemo(() => mockStudents().map((s) => ({ ...s, alive: true })), []);
  const scene = useRef<IslandScene | null>(null);
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  const st = useRef({
    alliances: [] as [string, string][],
    proposals: [] as [string, string][],
    deaths: [] as SceneDeath[],
    dead: new Set<string>(),
    zones: mockZones.filter((z) => z.state === "active").map((z) => ({ sector: z.sector, state: "active" as "active" | "announced", activatesAtMs: z.activatesAtMs })),
    selectedId: null as string | null,
  });
  const [bootKey, setBootKey] = useState(0);
  const [note, setNote] = useState("");
  const A = "B06", B = "G02", C2 = "B21", D = "G04";

  const getState = (): SceneState => {
    const t = (performance.now() - t0.current) / 1000;
    const s = st.current;
    return {
      students: base.map((x, i) => ({
        id: x.id,
        x: x.x + Math.sin(t * 0.4 + i) * 6,
        y: x.y + Math.cos(t * 0.3 + i * 1.3) * 5,
        alive: !s.dead.has(x.id),
        departed: true,
        beeping: false,
        hiding: x.hiding,
        hp: x.hp,
        tag: x.name.split(" ").pop()!.toUpperCase(),
      })),
      zones: s.zones,
      alliances: s.alliances,
      proposals: s.proposals,
      deaths: s.deaths,
      dayFrac: 0.5,
      matchMs: t * 1000,
      selectedId: s.selectedId,
      hoverId: null,
      intent: null,
      visionRadius: 85,
    };
  };
  const pos = (id: string) => {
    const s = getState().students.find((x) => x.id === id)!;
    return { id, x: s.x, y: s.y };
  };
  const fire = (style: Style, hit: boolean) => {
    scene.current?.attack(pos(A), pos(B), style, hit);
    setNote(`${style} · ${hit ? "hit" : "miss"}`);
  };
  const kill = (id: string, o: { big?: boolean; collar?: boolean } = {}) => {
    const p = pos(id);
    const s = st.current;
    if (s.dead.has(id)) return;
    s.dead.add(id);
    s.deaths = [...s.deaths, { id, x: p.x, y: p.y, cause: o.collar ? "zone" : "combat", atMs: (performance.now() - t0.current), weapon: o.collar ? null : "ppk" }];
    scene.current?.deathFlash(p.x, p.y, o);
  };
  const revive = () => {
    const s = st.current;
    s.dead.clear();
    s.deaths = [];
    s.alliances = [];
    s.proposals = [];
    s.selectedId = null;
    scene.current?.resetBeats();
    scene.current?.resetCamera();
    setNote("reset");
  };

  return (
    <div className="grid grid-cols-[1fr_380px] gap-8">
      <div className="relative h-[680px]">
        <IslandView key={bootKey} getState={getState} margin={4} boot={bootKey > 0} onScene={(sc) => (scene.current = sc)} onPick={(p) => (st.current.selectedId = p?.kind === "student" ? p.id : null)} />
      </div>
      <div className="flex flex-col gap-5">
        <div>
          <Label tone="faint">Combat · {A} → {B}</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["pistol", "smg", "shotgun", "crossbow", "thrown", "melee"] as Style[]).map((s) => (
              <Btn key={s} onClick={() => fire(s, true)}>
                {s}
              </Btn>
            ))}
            <Btn onClick={() => fire("pistol", false)}>pistol miss</Btn>
            <Btn onClick={() => fire("smg", false)}>smg miss</Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Deaths</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn tone="red" onClick={() => kill(base.find((x) => !st.current.dead.has(x.id) && x.id !== A)!.id)}>
              Death
            </Btn>
            <Btn tone="red" onClick={() => kill(base.find((x) => !st.current.dead.has(x.id) && x.id !== A)!.id, { big: true })}>
              Big death (flicker)
            </Btn>
            <Btn tone="red" onClick={() => kill(base.find((x) => !st.current.dead.has(x.id) && x.id !== A)!.id, { collar: true })}>
              Collar detonation
            </Btn>
            <Btn
              tone="red"
              onClick={() => {
                const left = base.filter((x) => !st.current.dead.has(x.id)).slice(0, 12);
                left.forEach((x, i) => {
                  const p = pos(x.id);
                  st.current.dead.add(x.id);
                  st.current.deaths = [...st.current.deaths, { id: x.id, x: p.x, y: p.y, cause: "collar", atMs: performance.now() - t0.current }];
                  scene.current?.deathFlash(p.x, p.y, { collar: true, delay: (i % 12) * 140 });
                });
              }}
            >
              Mass collar sweep
            </Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Alliance lifecycle · {C2} ↔ {D}</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn onClick={() => (st.current.proposals = [[C2, D]])}>1 · propose</Btn>
            <Btn onClick={() => (scene.current?.declined(C2, D), (st.current.proposals = []))}>2a · decline</Btn>
            <Btn onClick={() => ((st.current.proposals = []), (st.current.alliances = [[C2, D], [D, "G11"], [C2, "G11"]]))}>2b · form (3-way MST)</Btn>
            <Btn tone="red" onClick={() => (scene.current?.betrayal(C2, D), (st.current.alliances = []))}>
              3 · betrayal
            </Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Zones · departures</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn
              tone="amber"
              onClick={() => {
                const now = performance.now() - t0.current;
                st.current.zones = [...st.current.zones.filter((z) => z.sector !== "F4"), { sector: "F4", state: "announced", activatesAtMs: now + 8000 }];
                setTimeout(() => {
                  st.current.zones = st.current.zones.map((z) => (z.sector === "F4" ? { ...z, state: "active" } : z));
                  scene.current?.sectorFlash("F4");
                }, 8000);
              }}
            >
              Announce F4 → activates in 8 s
            </Btn>
            <Btn onClick={() => scene.current?.highlightSector("C6")}>Highlight C6 (log click)</Btn>
            <Btn onClick={() => scene.current?.depart()}>Departure ping</Btn>
            <Btn onClick={() => scene.current?.speech(A)}>Talking</Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Beats</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn onClick={() => setBootKey((k) => k + 1)}>Boot sequence (remount)</Btn>
            <Btn
              tone="red"
              onClick={() => {
                // everyone but A dies; the final kill beat then the record
                base.filter((x) => x.id !== A && !st.current.dead.has(x.id)).forEach((x, i) => setTimeout(() => kill(x.id), i * 20));
                setTimeout(() => scene.current?.finale(A, 2400), 900);
              }}
            >
              Final kill
            </Btn>
            <Btn onClick={() => scene.current?.record(true)}>End-screen record</Btn>
            <Btn onClick={revive}>Reset</Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Camera · scroll to zoom, drag to pan</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn onClick={() => scene.current?.zoomAt(340, 340, 2.2)}>Zoom 2.2× (manual, 12 s)</Btn>
            <Btn onClick={() => (st.current.selectedId = A, scene.current?.track(A))}>Track {A} (F)</Btn>
            <Btn onClick={() => scene.current?.resetCamera()}>Reset (0)</Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Adaptive quality · steps down below 50 fps (2 s average), back up after 10 s at 60</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {["Full", "No grain", "Fog ½ res", "Short trails"].map((l, i) => (
              <Btn key={l} onClick={() => (scene.current?.setQuality(i), setNote(`quality ${i} · ${l.toLowerCase()}`))}>
                {i} · {l}
              </Btn>
            ))}
          </div>
          <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-chalk-mute">Photo mode (H), the keys overlay (?) and the FPS meter (P) live in the game view: they hide the panels around the map.</p>
        </div>
        <div className="h-4 font-mono text-[10.5px] uppercase tracking-[0.12em] text-amber">{note}</div>
      </div>
    </div>
  );
}
