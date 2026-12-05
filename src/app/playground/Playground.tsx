"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ROSTER, displayName } from "@/config/roster";
import { MODELS } from "@/config/models";
import { WEAPONS, type WeaponId } from "@/config/weapons";
import { SECTOR_BY_NAME } from "@/engine/map";
import { IslandView, Legend } from "@/render/IslandView";
import type { IslandScene, SceneState } from "@/render/scene";
import { gradeFor, timeOfDayLabel } from "@/render/scene";
import { useEffect } from "react";
import { EndScreen, SessionEnd } from "@/ui/EndScreen";
import { PABanner, Toasts } from "@/ui/Feed";
import { IdCard } from "@/ui/IdCard";
import { ALL_WEAPON_ICONS, WeaponIcon } from "@/ui/icons";
import { mockAnnouncement, mockHud, mockStats, mockStudents, mockToasts, mockZones } from "@/ui/mock";
import { LoadingScreen, OpeningSequence } from "@/ui/Opening";
import { ClassMark, DossierPhoto, Label, Stamp, WeaponLine } from "@/ui/primitives";
import { GAME, worldClock } from "@/config/game";
import { HeuristicController } from "@/engine/heuristics";
import { Match } from "@/engine/match";
import { studentViewsOf } from "@/store/game";
import { logFromEvents, type LogFilter, type StudentAIStats } from "@/store/log";
import type { StudentView } from "@/store/view";
import { Dossier } from "@/ui/Dossier";
import { MapBeats } from "./MapBeats";
import { SoundSection } from "./SoundSection";
import { ProgramLog } from "@/ui/ProgramLog";
import type { GameEvent } from "@/engine/events";
import { RightSheet } from "@/ui/RightSheet";
import type { SegHandlers } from "@/ui/Segs";
import { TopBar } from "@/ui/TopBar";
import { BothView } from "@/ui/BothView";
import { StopDialog } from "@/ui/StopDialog";
import { SetupScreen } from "@/ui/setup/SetupScreen";
import { LabPlayground } from "@/ui/lab/LabPlayground";
import { SETUP_STATES } from "./setup/fixtures";
import { useT } from "@/i18n";
import { assignModelSlots, MODEL_SLOTS } from "@/render/modelShapes";
import { AgentLangTag } from "@/ui/AgentLangTag";
import { LangSwitch } from "@/ui/LangSwitch";
import { ModelGlyph } from "@/ui/ModelGlyph";
import { Landing } from "@/ui/landing/Landing";
import { DilemmaFigure, PaperResults } from "@/ui/landing/Paper";

// ───────── Real bot matches for the Program Log and dossier states ─────────

const SIM_SEED = "LIGHTHOUSE-1463";

function simulate(ms: number, coalesced = false) {
  const m = new Match({ seed: SIM_SEED });
  m.controller = new HeuristicController();
  while (!m.ended && m.t < ms) m.advance(GAME.TICK_MS, 1);
  const events = [...m.events];
  if (coalesced) {
    // A mass collar detonation in one sector (as when a whole group is caught): one expandable entry.
    const seq = events.length;
    m.students.filter((x) => x.alive).slice(0, 9).forEach((x, i) => events.push({ type: "death", t: m.t + i * 40, seq: seq + i, id: x.id, cause: "zone", sector: "E5", x: x.x, y: x.y } as GameEvent));
  }
  return { m, log: logFromEvents(events), students: studentViewsOf(m) };
}

/**
 * The bot-match demos run their simulation in the browser only: the
 * prerendered HTML and the client disagreed on the match state (React #418),
 * so the server renders a placeholder and the client fills it after hydration.
 */
const noop = () => () => {};
function ClientOnly({ children, h = 780 }: { children: ReactNode; h?: number }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? <>{children}</> : <div style={{ height: h }} className="w-[600px] border border-dashed border-chalk/10" />;
}

const pgHandlers = (): SegHandlers => ({ nameOf: (id) => displayName(id), onSelect: () => {}, onSector: () => {} });

function LogFrame({ at, filter = "all", label, coalesced = false, island }: { at: number; filter?: LogFilter; label: string; coalesced?: boolean; island?: 1 | 2 }) {
  const sim = useMemo(() => simulate(at, coalesced), [at, coalesced]);
  const { m, log } = sim;
  return (
    <div className="flex flex-col gap-2">
      <Label tone="faint">{label}</Label>
      <div className="h-[780px] w-[600px]">
        <ProgramLog
          log={log}
          version={log.version}
          remaining={m.aliveCount()}
          total={42}
          activeZones={[...m.zones.values()].filter((z) => z.state === "active").length}
          worldClockLabel={worldClock(m.t).label}
          ended={m.ended}
          h={pgHandlers()}
          initialFilter={filter}
          animateNew={false}
          island={island}
        />
      </div>
    </div>
  );
}

const MOCK_AI_STATS: StudentAIStats = { decisions: 41, llmDecisions: 40, fallbacks: 1, latencyMs: 41 * 2300, latencyN: 41, tokens: { input: 32_800, output: 13_900, cacheRead: 110_700, cacheWrite: 0 }, costUsd: 0.0119 };

function DossierStates() {
  const mid = useMemo(() => simulate(150_000), []);
  const late = useMemo(() => simulate(330_000), []);
  const pick = (sim: ReturnType<typeof simulate>, f: (s: StudentView) => boolean) => sim.students.filter(f).sort((a, b) => (sim.log.activity.get(b.id)?.length ?? 0) - (sim.log.activity.get(a.id)?.length ?? 0))[0];
  const alive = pick(mid, (s) => s.alive && s.allies.length > 0) ?? pick(mid, (s) => s.alive);
  const dead = pick(late, (s) => !s.alive && s.cause === "combat");
  const beeping: StudentView = { ...pick(mid, (s) => s.alive && s.id !== alive.id), collar: "beeping" };
  const aiOne: StudentView = { ...alive, pending: true, thought: { text: "Two of them by the clinic. If I wait in the trees until the zone moves them, I keep my distance.", atMs: mid.m.t, source: "llm" } };
  const frames: { label: string; s: StudentView; sim: ReturnType<typeof simulate>; ai: boolean }[] = [
    { label: "Alive · heuristic mode", s: alive, sim: mid, ai: false },
    { label: "Beeping collar", s: beeping, sim: mid, ai: false },
    { label: "Deceased", s: dead, sim: late, ai: false },
    { label: "AI mode with stats", s: aiOne, sim: mid, ai: true },
  ];
  // Looting: a student carrying a taken item (weapon history) and a looted body (LOOTED note).
  const looter = pick(late, (s) => s.loots.length > 0);
  const looted = pick(late, (s) => !s.alive && s.lootedBy.length > 0);
  if (looter) frames.push({ label: "Looter · weapon history", s: looter, sim: late, ai: false });
  if (looted) frames.push({ label: "Deceased · looted", s: looted, sim: late, ai: false });
  const h = pgHandlers();
  return (
    <div className="flex flex-wrap items-start gap-8">
      {frames.map((f) => (
        <div key={f.label} className="flex flex-col gap-2">
          <Label tone="faint">{f.label}</Label>
          <div className="h-[780px] w-[600px]">
            <Dossier
              s={f.s}
              activity={f.sim.log.activity.get(f.s.id) ?? []}
              ai={f.ai ? { model: "claude-haiku-5-5", effort: "low" } : null}
              aiStats={f.ai ? MOCK_AI_STATS : null}
              h={h}
              onClose={() => {}}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function SheetSwapDemo() {
  const sim = useMemo(() => simulate(200_000), []);
  const [sel, setSel] = useState<string | null>(null);
  const h: SegHandlers = { ...pgHandlers(), onSelect: (id) => setSel(id) };
  const s = sel ? sim.students.find((x) => x.id === sel) ?? null : null;
  return (
    <div className="h-[844px] w-[720px] border border-chalk/10">
      <RightSheet
        fileLabel={s ? "Doc 1997-B / student file" : "Doc 1997-B / program log"}
        dossierKey={s?.id ?? null}
        log={
          <ProgramLog
            log={sim.log}
            version={sim.log.version}
            remaining={sim.m.aliveCount()}
            total={42}
            activeZones={[...sim.m.zones.values()].filter((z) => z.state === "active").length}
            worldClockLabel={worldClock(sim.m.t).label}
            h={h}
            animateNew={false}
          />
        }
        dossier={s ? <Dossier s={s} activity={sim.log.activity.get(s.id) ?? []} ai={null} aiStats={null} h={h} onClose={() => setSel(null)} /> : null}
      />
    </div>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="border-t border-chalk/10 px-10 py-10">
      <div className="mb-6 flex items-baseline gap-4">
        <h2 className="font-display text-[20px] font-semibold uppercase tracking-[0.12em] text-chalk">{title}</h2>
        {note && <span className="font-mono text-[11px] text-chalk-mute">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** Language switch and the lab's model encoding (one hue and one shape per model). */
function LanguageAndModels() {
  const t = useT();
  // A sample four-model match: slots follow catalog order.
  const sample = MODELS.slice(0, 4).map((m) => m.id);
  const slots = assignModelSlots(sample);
  const labelOf = (id: string) => MODELS.find((m) => m.id === id)?.label ?? id;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-10">
      <div className="flex flex-col gap-5">
        <div>
          <Label tone="faint">{t("playground.langTitle")}</Label>
          <p className="mt-1 max-w-[460px] font-mono text-[11px] leading-[1.5] text-chalk-mute">{t("playground.langNote")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <LangSwitch />
          <LangSwitch size="md" />
          <div className="paper px-4 py-3">
            <LangSwitch tone="ink" />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-chalk/10 pt-3">
          <Label tone="faint">{t("playground.sample")}</Label>
          <div className="font-display text-[20px] font-semibold uppercase tracking-[0.06em] text-chalk">{t("config.begin")}</div>
          <div className="font-mono text-[12px] text-chalk-dim">
            {t.classLabel("B15")} · {t.classLabel("G13")} · {t.weapon("shotgun")} · {t.n("log.entries", 1)} · {t.n("log.entries", 42)}
          </div>
          <div className="font-mono text-[12px] text-chalk-dim">
            {t("common.deceased", { gender: "boy" })} · {t("common.deceased", { gender: "girl" })} · {t.tag("Quiet", "boy")} · {t.tag("Quiet", "girl")}
          </div>
          <div className="font-mono text-[12px] text-chalk-dim">
            {t("paTemplate.sectorsForbidden", { sectors: t.list(["B2", "C3", "D4"]), time: "5:30" })}
          </div>
          <div className="font-mono text-[12px] text-chalk-dim">
            {t
              .parts("logRows.deathKilled", { weapon: t.weapon("sickle").toLowerCase(), gender: "girl" }, { a: "G11", b: "B06", sector: "E5" })
              .map((p, i) => (typeof p === "string" ? <span key={i}>{p}</span> : <span key={i} className="text-chalk underline">{p}</span>))}
          </div>
          <div className="paper flex items-center gap-2 px-3 py-2 font-mono text-[12px] text-ink">
            <Label>{t("dossier.lastSaid")}</Label>
            <AgentLangTag />
            <span>“Stay behind me. We go to the lighthouse together.”</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-5">
        <div>
          <Label tone="faint">{t("playground.glyphsTitle")}</Label>
          <p className="mt-1 max-w-[560px] font-mono text-[11px] leading-[1.5] text-chalk-mute">{t("playground.glyphsNote")}</p>
        </div>
        <div className="grid grid-cols-5 gap-3">
          {MODEL_SLOTS.map((s) => (
            <div key={s.slot} className="flex flex-col items-start gap-2 border border-chalk/10 p-3">
              <ModelGlyph slot={s.slot} size={28} />
              <span className="font-mono text-[10px] text-chalk-dim">
                {t("models.slot", { n: s.slot })} · {t(`models.shapes.${s.shape}`)}
              </span>
              <span className="font-mono text-[10px] text-chalk-mute">{s.cssVar}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2 border border-chalk/10 bg-room-850 p-3">
            <Label tone="faint">{t("playground.onDark")}</Label>
            {sample.map((id) => (
              <ModelGlyph key={id} slot={slots.get(id)!} label={labelOf(id)} />
            ))}
            <ModelGlyph slot={5} label={t("models.slot", { n: 5 })} />
          </div>
          <div className="paper flex flex-col gap-2 p-3">
            <Label>{t("playground.onPaper")}</Label>
            {sample.map((id) => (
              <ModelGlyph key={id} slot={slots.get(id)!} label={labelOf(id)} tone="ink" />
            ))}
            <ModelGlyph slot={5} label={t("models.slot", { n: 5 })} tone="ink" />
          </div>
        </div>
        <div className="flex items-center gap-6">
          <Label tone="faint">{t("playground.signals")}</Label>
          <span className="flex items-center gap-2 font-mono text-[11px] text-chalk-dim">
            <span className="h-3 w-3 bg-program" /> {t("playground.betrayalDeath")}
          </span>
          <span className="flex items-center gap-2 font-mono text-[11px] text-chalk-dim">
            <span className="h-3 w-3 bg-amber" /> {t("playground.warning")}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Every validation state of the start form, each frozen from its own starting state (no storage, no network). */
function SetupStates() {
  const frames = SETUP_STATES;
  return (
    <div className="grid grid-cols-2 gap-6">
      {frames.map((f) => (
        <div key={f.label} className="flex flex-col gap-2">
          <Label tone="faint">{f.label}</Label>
          <div className="relative border border-chalk/10 bg-room-900">
            <SetupScreen initial={f.initial} background={false} onBegin={() => {}} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The island selector, live: switching clears the missed count of the island you open. */
function IslandsTopBar() {
  const [view, setView] = useState<1 | 2 | "both">(1);
  const [missed, setMissed] = useState({ 1: 0, 2: 3 });
  return (
    <TopBar
      hud={{ ...mockHud, remaining: 23, costUsd: 1.84 }}
      aiEnabled
      onStop={() => {}}
      islands={{
        view,
        items: [
          { island: 1, alive: 23, unseenDeaths: missed[1] },
          { island: 2, alive: 20, unseenDeaths: missed[2] },
        ],
        onView: (v) => {
          setView(v);
          setMissed((m) => (v === "both" ? { 1: 0, 2: 0 } : { ...m, [v]: 0 }));
        },
      }}
    />
  );
}

const DEMO_MODELS = MODELS.slice(0, 4).map((m) => m.id);

/** Both islands with mock states: the same class, the model wheel rotated on island 2, a few different deaths. */
function BothDemo() {
  const students = useMemo(() => mockStudents(), []);
  const slots = useMemo(() => assignModelSlots(DEMO_MODELS), []);
  const [sel, setSel] = useState<string | null>("G13");
  const modelOn = (island: 1 | 2, i: number) => DEMO_MODELS[(i + island - 1) % DEMO_MODELS.length];
  const islandState = (island: 1 | 2): SceneState => ({
    students: students.map((s, i) => ({
      id: s.id,
      x: island === 1 ? s.x : s.x + ((i * 37) % 60) - 30,
      y: island === 1 ? s.y : s.y + ((i * 53) % 50) - 25,
      alive: island === 1 ? s.alive : s.alive !== (i % 9 === 0),
      departed: true,
      beeping: s.collar === "beeping",
      hiding: s.hiding,
      hp: s.hp,
      slot: slots.get(modelOn(island, i)),
    })),
    zones: mockZones.map((z) => ({ sector: z.sector, state: z.state, activatesAtMs: z.activatesAtMs })),
    alliances: [],
    deaths: [],
    dayFrac: 0.4,
    selectedId: sel,
    hoverId: null,
    intent: null,
    visionRadius: 0,
  });
  const legend = [...slots].map(([id, slot]) => ({ slot, label: MODELS.find((m) => m.id === id)!.label }));
  const idx = sel ? students.findIndex((s) => s.id === sel) : -1;
  const st = idx >= 0 ? students[idx] : null;
  return (
    <div className="h-[760px] border border-chalk/10">
      <BothView
        islands={([1, 2] as const).map((island) => ({ island, alive: island === 1 ? 27 : 24, legendModels: legend, getState: () => islandState(island) }))}
        selection={
          st
            ? {
                id: st.id,
                name: st.name,
                gender: st.gender,
                islands: ([1, 2] as const).map((island) => {
                  const m = modelOn(island, idx);
                  return { island, slot: slots.get(m) ?? null, model: MODELS.find((x) => x.id === m)!.label, alive: island === 1 ? st.alive : st.alive !== (idx % 9 === 0), kills: island === 1 ? st.kills : 0 };
                }),
              }
            : null
        }
        onPick={setSel}
        onOpen={() => {}}
        onClear={() => setSel(null)}
      />
    </div>
  );
}

/** Static island showing every state, with effects pinned mid-animation. */
function StaticIsland({ dayFrac, pinFx = true, height = 640, chrome = true }: { dayFrac: number; pinFx?: boolean; height?: number; chrome?: boolean }) {
  const students = useMemo(() => mockStudents(), []);
  const state = useMemo<SceneState>(() => {
    const alive = students.filter((s) => s.alive);
    return {
      students: students.map((s) => ({ id: s.id, x: s.x, y: s.y, alive: s.alive, departed: true, beeping: s.collar === "beeping", hiding: s.hiding, hp: s.hp, tag: s.name.split(" ").pop()!.toUpperCase() })),
      zones: mockZones.map((z) => ({ sector: z.sector, state: z.state, activatesAtMs: z.activatesAtMs })),
      alliances: [["B15", "G15"], ["B15", "B05"], ["G15", "B05"]],
      proposals: [["B06", "G02"]],
      // causes, ages (fresh red → aged red.dim) and unclaimed weapons on some bodies
      deaths: students.filter((s) => !s.alive).map((s, i) => ({ id: s.id, x: s.x, y: s.y, cause: s.cause, atMs: 196_000 - i * 40_000, weapon: i % 2 === 0 ? s.weaponId : null })),
      matchMs: 196_000,
      dayFrac,
      selectedId: "B15",
      hoverId: null,
      intent: (() => {
        const s = students.find((x) => x.id === "B15")!;
        return { x: s.x + 120, y: s.y - 70, attack: true };
      })(),
      visionRadius: 85,
    };
    void alive;
  }, [students, dayFrac]);
  const sceneRef = useRef<IslandScene | null>(null);
  return (
    <div style={{ height }} className="relative">
      <IslandView
        getState={() => state}
        margin={4}
        chrome={chrome}
        onScene={(scene) => {
          sceneRef.current = scene;
          if (!scene || !pinFx) return;
          const by = (id: string) => students.find((s) => s.id === id)!;
          const a = by("B06"), b = by("G02"), c = by("G11"), d = by("G12"), e = by("B20");
          scene.addFx({ kind: "tracer", x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 50, life: 120, pinned: true });
          scene.addFx({ kind: "tracer", x1: e.x, y1: e.y, x2: d.x, y2: d.y, t: 70, life: 120, pinned: true });
          scene.addFx({ kind: "melee", x: c.x + 4, y: c.y - 3, t: 90, life: 300, pinned: true });
          scene.addFx({ kind: "pulse", id: "G02", t: 120, life: 380, pinned: true });
          scene.addFx({ kind: "snap", a: "B21", b: "G04", t: 260, life: 600, pinned: true });
          scene.addFx({ kind: "speech", id: "G15", t: 400, life: 2000, pinned: true });
          scene.addFx({ kind: "sectorFlash", sector: "H7", t: 150, life: 600, pinned: true });
        }}
        labelFor={(p) => {
          const s = students.find((x) => x.id === p.id);
          if (!s) return null;
          return p.kind === "death"
            ? { title: s.name, sub: s.cause === "zone" ? `Collar detonated · ${s.deathSector}` : `Killed · ${WEAPONS[s.killedWith ?? "fists"].name}`, tone: "red" }
            : { title: `${s.gender === "boy" ? "Boy" : "Girl"} No.${s.number} ${s.name}`, sub: `${s.sector} · ${WEAPONS[s.weaponId].name}`, tone: "chalk" };
        }}
      />
    </div>
  );
}

/** Live canvas cycling every effect. */
function LiveEffects() {
  const students = useMemo(() => mockStudents(), []);
  const t0 = useRef<number | null>(null);
  const pos = useRef(students.map((s) => ({ ...s })));
  const getState = (): SceneState => {
    t0.current ??= performance.now(); // the clock starts on the first frame, not during render
    const t = (performance.now() - t0.current) / 1000;
    const ss = pos.current.map((s, i) => ({ id: s.id, x: s.x + Math.sin(t * 0.7 + i) * 12, y: s.y + Math.cos(t * 0.5 + i * 1.3) * 10, alive: s.alive, departed: true, beeping: s.id === "G02", hiding: s.hiding, hp: s.hp }));
    return {
      students: ss,
      zones: mockZones.map((z) => ({ sector: z.sector, state: z.state, activatesAtMs: z.state === "announced" ? (Math.floor(t / 20) + 1) * 20_000 : z.activatesAtMs })),
      matchMs: (t * 1000) % 20_000 + Math.floor(t / 20) * 20_000,
      alliances: [["B15", "G15"], ["B15", "B05"]],
      deaths: students.filter((s) => !s.alive).map((s) => ({ id: s.id, x: s.x, y: s.y })),
      dayFrac: (t / 30) % 1,
      selectedId: "B06",
      hoverId: null,
      intent: { x: 600, y: 300 },
      visionRadius: 85,
    };
  };
  return (
    <div className="relative h-[640px]">
      <IslandView
        getState={getState}
        margin={4}
        onScene={(scene) => {
          if (!scene) return;
          let i = 0;
          const alive = students.filter((s) => s.alive);
          const tick = () => {
            if (!scene.app?.renderer) return;
            const a = alive[i % alive.length], b = alive[(i * 7 + 3) % alive.length];
            const kind = i % 6;
            const styles = ["pistol", "smg", "shotgun", "crossbow", "thrown", "melee"] as const;
            if (kind === 0) scene.attack({ ...a, id: a.id }, { ...b, id: b.id }, styles[i % styles.length], i % 3 !== 0);
            if (kind === 1) scene.attack({ ...a, id: a.id }, { ...b, id: b.id }, styles[(i + 3) % styles.length], true);
            if (kind === 2) scene.declined(a.id, b.id);
            if (kind === 3) scene.speech(a.id);
            if (kind === 4) scene.betrayal("B15", "G15");
            if (kind === 5) {
              const sec = SECTOR_BY_NAME["E5"];
              scene.sectorFlash(sec.name);
              scene.deathFlash(b.x, b.y, { big: i % 12 === 5, collar: i % 2 === 0 });
            }
            i++;
            setTimeout(tick, 650);
          };
          setTimeout(tick, 400);
        }}
      />
    </div>
  );
}

export default function Playground() {
  useEffect(() => {
    // The app locks scrolling during matches; the playground scrolls the document.
    document.body.classList.remove("overflow-hidden", "h-full");
    document.documentElement.classList.remove("h-full");
  }, []);
  const students = useMemo(() => mockStudents(), []);
  const nameOf = (id: string) => displayName(id);
  const by = (id: string) => students.find((s) => s.id === id)!;

  return (
    <div className="min-h-screen bg-room-900">
      <header className="flex items-baseline justify-between px-10 py-8">
        <div>
          <Label tone="faint">Design system</Label>
          <h1 className="mt-1 font-display text-[40px] font-semibold uppercase tracking-[0.04em] text-chalk">Playground</h1>
        </div>
        <span className="flex items-center gap-4">
          <span className="font-mono text-[11px] text-chalk-mute">Every component, every state · mock data</span>
          <LangSwitch />
        </span>
      </header>

      <Section id="tokens" title="Tokens" note="Palette roles and type">
        <div className="grid grid-cols-[1fr_1fr] gap-10">
          <div className="grid grid-cols-6 gap-3">
            {[
              ["room-900", "#0b0d0e"], ["room-850", "#101314"], ["room-800", "#151a1b"], ["room-700", "#1e2526"], ["chalk", "#e6e2d6"], ["chalk-mute", "#737268"],
              ["paper", "#e9e4d8"], ["paper-shade", "#dcd5c5"], ["ink", "#16150f"], ["ink-soft", "#4a4637"], ["program", "#c1272d"], ["amber", "#d9a441"],
              ["forest", "#2c3a31"], ["village", "#47463f"], ["hills", "#585139"], ["beach", "#6e6750"], ["sea", "#0c1216"], ["sea-line", "#4c6670"],
            ].map(([n, c]) => (
              <div key={n}>
                <div className="h-12 border border-chalk/10" style={{ background: c }} />
                <div className="mt-1 font-mono text-[10px] text-chalk-dim">{n}</div>
                <div className="font-mono text-[10px] text-chalk-mute">{c}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-3">
            <div className="font-display text-[56px] font-semibold uppercase leading-none tracking-[0.04em] text-chalk">27 / 42 Remaining</div>
            <div className="font-display text-[22px] font-medium uppercase tracking-[0.12em] text-chalk-dim">Oswald — display, numbers, stamps</div>
            <div className="tnum font-mono text-[14px] text-chalk">IBM Plex Mono — data 0123456789 · D4 · 0:12 · $0.042</div>
            <div className="font-jp text-[20px] text-program">バトル・ロワイアル · 極秘 · 生存者 · 開始</div>
            <div className="mt-2 flex flex-wrap items-center gap-6">
              <Stamp>Deceased</Stamp>
              <Stamp tone="amber" rotate={3}>Beeping</Stamp>
              <Stamp size="lg" rotate={-8} sub="生存者">Survivor</Stamp>
              <Stamp size="sm" rotate={4}>Redacted</Stamp>
            </div>
          </div>
        </div>
      </Section>

      <Section id="i18n" title="Language & model encoding" note="EN | ES switch (dark, large, on paper) · translated samples with gender and plural · EN tag on agent words · five model slots: hue and shape on dark and on paper · reserved red and amber">
        <LanguageAndModels />
      </Section>

      <Section id="landing" title="Landing & paper" note="the front door at / (switch, two sides, three facts, BEGIN THE PROGRAM, archive, paper link) · the paper at /paper: dilemma figure and the Results, live empty state (archive not wired yet)">
        <div className="flex flex-col gap-6">
          <div className="h-[860px] overflow-hidden border border-chalk/10">
            <Landing />
          </div>
          <div className="grid grid-cols-2 gap-6">
            <div className="paper p-6 text-ink">
              <DilemmaFigure label="2 vs 42" />
            </div>
            <div className="paper p-6 text-ink">
              <PaperResults />
            </div>
          </div>
        </div>
      </Section>

      <Section id="topbar" title="Top bar" note="AI on (cost spent) · heuristic · departure ticker with the school countdown · school + next zone · degraded · ≤10 left (red underline, moon) · ≤3 left and final minute (red numeral, pulsing clock) · two islands: Island 1 on view with 3 deaths missed on Island 2 · Both (two counts) · stopped (Stop match spent) · GAME / LAB (LAB arrives with the lab panel) · progress line">
        <div className="flex flex-col gap-4">
          <TopBar hud={mockHud} aiEnabled onStop={() => {}} />
          <TopBar hud={{ ...mockHud, matchMs: 4_500, remaining: 42, nextZone: null, school: { sector: "E5", inMs: GAME.SCHOOL_ACTIVATES_MS - 4_500 }, departing: "G03", phase: "departure", worldClock: "DAY 1 · 18:10" }} aiEnabled={false} departingName="Megumi Eto" onStop={() => {}} />
          <TopBar hud={{ ...mockHud, matchMs: 50_000, remaining: 42, nextZone: { sector: "B2", inMs: 55_000 }, school: { sector: "E5", inMs: GAME.SCHOOL_ACTIVATES_MS - 50_000 }, departing: "B14", phase: "departure", worldClock: "DAY 1 · 21:00" }} aiEnabled departingName="Hiroki Sugimura" onStop={() => {}} />
          <TopBar hud={{ ...mockHud, degraded: "rate_limit" }} aiEnabled onStop={() => {}} />
          <TopBar hud={{ ...mockHud, matchMs: GAME.MATCH_MS - 45_000, remaining: 9, dayFrac: 0.1, worldClock: "DAY 3 · 02:24" }} aiEnabled={false} onStop={() => {}} />
          <TopBar hud={{ ...mockHud, matchMs: GAME.MATCH_MS - 25_000, remaining: 2, nextZone: null, dayFrac: 0.3 }} aiEnabled={false} onStop={() => {}} />
          <Label tone="faint">Two islands</Label>
          <IslandsTopBar />
          <TopBar hud={{ ...mockHud, remaining: 21, costUsd: 3.12 }} aiEnabled onStop={() => {}} islands={{ view: "both", items: [{ island: 1, alive: 21, unseenDeaths: 0 }, { island: 2, alive: 19, unseenDeaths: 0 }], onView: () => {} }} />
          <TopBar hud={{ ...mockHud, remaining: 21, costUsd: 3.12 }} aiEnabled onStop={() => {}} stopped islands={{ view: 2, items: [{ island: 1, alive: 18, unseenDeaths: 1 }, { island: 2, alive: 21, unseenDeaths: 0 }], onView: () => {} }} />
        </div>
      </Section>

      <Section id="stop" title="Stop match" note="in-page dialog, never a browser confirm · confirm (Esc keeps watching) · saving · saved as incomplete · no local history · save failed">
        <div className="grid grid-cols-3 gap-4">
          {(["confirm", "saving", "saved", "noHistory", "failed"] as const).map((st) => (
            <div key={st} className="flex flex-col gap-2">
              <Label tone="faint">{st}</Label>
              <div className="h-[300px] border border-chalk/10">
                <StopDialog inline state={st} onKeep={() => {}} onConfirm={() => {}} onNew={() => {}} onHome={() => {}} />
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="both" title="Both islands" note="two live maps side by side, no analysis panel · model marks (shape and hue per model) and the legend's model rows · click a student on either island: highlighted on both, with their model on each · nobody selected: the hint">
        <BothDemo />
      </Section>

      <Section id="roster" title="Roster" note="42 dossier ID cards — the class photo behind the authorization form">
        <div className="grid grid-cols-[repeat(auto-fill,236px)] gap-3">
          {students.map((s, i) => (
            <IdCard key={s.id} s={{ ...s, alive: true }} index={i} />
          ))}
        </div>
      </Section>

      <Section id="dossier" title="Student dossier" note="right-hand sheet while a student is selected · alive (heuristic) · beeping collar · deceased · AI mode with stats · looter with weapon history · looted body · live data from a real bot match">
        <ClientOnly>
          <DossierStates />
        </ClientOnly>
      </Section>

      <Section id="feed" title="Toasts & PA banner" note="combat · zone · collar · coalesced · onboarding · 96 px typewriter announcement">
        <div className="relative flex flex-col gap-6 bg-sea-deep py-6">
          <PABanner a={mockAnnouncement} />
          <Toasts toasts={mockToasts} />
          <Label tone="faint" className="px-4">Coalesced burst · onboarding slip · 360 px, right-aligned (stays clear of the selected student)</Label>
          <div className="px-4">
            <Toasts
              align="right"
              toasts={[
                { id: 901, kind: "collar", title: "9 students — collar detonated in forbidden zone E5", detail: "Yoshitoki Kuninobu · Yukie Utsumi · Kazuo Kiriyama and 6 more", atMs: GAME.MATCH_MS - 120_000 },
                { id: 903, kind: "collar", title: "Collar detonated — time limit", detail: "Boy No.12 Kazuo Kiriyama", atMs: GAME.MATCH_MS },
                { id: 904, kind: "info", title: "Click any student to open their file", detail: "scroll to zoom · ? for keys", atMs: 0 },
              ]}
            />
          </div>
          <PABanner a={{ ...mockAnnouncement, id: 99, text: "That's it, everyone! Congratulations to our survivor. The game is over." }} closing />
        </div>
      </Section>

      <Section id="island" title="Island" note="print chart (sea depth, waterlines, hillshade, trees, villages, contours, landmarks) · zones announced (crawling hatch, brackets, countdown chip) and forbidden · marks: wounded core, hiding ring, beeping, combat rim, reticle · attack intent · MST alliances, pending, declined, betrayal · X marks aging, collar ring, weapon diamonds · pistol/SMG/shotgun/bolt/thrown/melee · big death · scroll to zoom, drag to pan">
        <div className="grid grid-cols-[1fr_1fr] gap-8">
          <StaticIsland dayFrac={0.5} />
          <LiveEffects />
        </div>
        <div className="mt-8 flex items-start gap-8">
          <div>
            <Label tone="faint">Legend · open / collapsed</Label>
            <div className="mt-2 flex items-start gap-4">
              <Legend open />
              <Legend open={false} />
            </div>
          </div>
        </div>
        <div className="mt-8 grid grid-cols-4 gap-4">
          {[0.08, 0.28, 0.5, 0.79].map((f) => (
            <div key={f}>
              <Label tone="faint">{timeOfDayLabel(f)} · tint</Label>
              <StaticIsland dayFrac={f} pinFx={false} height={340} chrome={false} />
              <span className="hidden">{gradeFor(f)[0]}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="beats" title="Map beats" note="trigger every combat and death effect · alliance lifecycle · zone announce → activation · departure ping · boot sequence · final kill · end-screen record · camera modes">
        <MapBeats />
      </Section>

      <Section id="log" title="Program log" note="right half with no student selected · early match · busy mid-game · filtered views · end of match (real bot match, seed LIGHTHOUSE-1463)">
        <div className="flex flex-wrap items-start gap-8">
          <ClientOnly>
            <LogFrame at={50_000} label="Early match · 0:50" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={360_000} label="Busy mid-game · 6:00" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={360_000} island={2} label="Two islands · the title names the island" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={420_000} filter="deaths" coalesced label="Coalesced deaths · 9 collars in E5 within 1 s · click + to list the names" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={540_000} filter="deaths" label="Filtered · deaths · 9:00" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={540_000} filter="alliances" label="Filtered · alliances & betrayals · 9:00" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={540_000} filter="messages" label="Filtered · messages · 9:00" />
          </ClientOnly>
          <ClientOnly>
            <LogFrame at={GAME.MATCH_MS + 1000} label="End of match · full record" />
          </ClientOnly>
        </div>
      </Section>

      <Section id="sheet" title="Right panel" note="file swap: click a name in the log to pull that student's dossier; close returns to the log">
        <ClientOnly h={844}>
          <SheetSwapDemo />
        </ClientOnly>
      </Section>

      <Section id="lab" title="Lab panel" note="LAB mode · empty (no model turns yet, bots only) · live two islands and island filter · ended Overview (finding, evidence, fingerprint, matrices) · Models (ranges, No clear difference, threat response) · low data quality · single model · unbuilt tab · Characters (both islands / one island) · character file (two islands, one island, live)">
        <ClientOnly h={900}>
          <LabPlayground />
        </ClientOnly>
      </Section>

      <Section id="session-end" title="Session end" note="complete, two islands with a finding · one island, no survivor, upload retrying · stopped (saved as incomplete) · bots only">
        <div className="relative h-[860px] overflow-hidden border border-chalk/10">
          <SessionEnd
            stopped={false}
            islands={[
              { island: 1, winner: by("G11"), model: "claude-sonnet-5-5" },
              { island: 2, winner: by("B19"), model: "gpt-6-luna" },
            ]}
            models={["claude-haiku-5-5", "claude-sonnet-5-5", "gpt-6-luna", "grok-4.3"]}
            durationMs={GAME.MATCH_MS}
            decisions={6824}
            qualityPct={96}
            costUsd={4.71}
            estimate={{ low: 3.9, high: 5.2 }}
            finding="Sample finding: on the same island with the same weapons, one model's students betrayed allies more often than another's."
            archive="added"
            onOpenLab={() => {}}
            onNew={() => {}}
          />
        </div>
        <div className="relative mt-8 h-[860px] overflow-hidden border border-chalk/10">
          <SessionEnd stopped={false} islands={[{ island: 1, winner: null, model: null }]} models={["claude-haiku-5-5", "gemini-3.8-flash"]} durationMs={GAME.MATCH_MS} decisions={3410} qualityPct={88} costUsd={0.92} estimate={{ low: 0.7, high: 1.1 }} finding={null} archive="retry" onOpenLab={() => {}} onNew={() => {}} />
        </div>
        <div className="relative mt-8 h-[700px] overflow-hidden border border-chalk/10">
          <SessionEnd stopped islands={[]} models={["claude-haiku-5-5", "claude-sonnet-5-5", "gpt-6-luna"]} durationMs={680_000} decisions={5102} qualityPct={95} costUsd={3.12} estimate={{ low: 3.9, high: 5.2 }} finding={null} archive="stopped" onOpenLab={() => {}} onNew={() => {}} />
        </div>
        <div className="relative mt-8 h-[860px] overflow-hidden border border-chalk/10">
          <SessionEnd stopped={false} islands={[{ island: 1, winner: by("B19"), model: null }]} models={[]} durationMs={GAME.MATCH_MS} decisions={1102} qualityPct={null} costUsd={0} estimate={null} finding={null} archive="bots" onOpenLab={() => {}} onNew={() => {}} onReview={() => {}} />
        </div>
      </Section>

      <Section id="end" title="End screen" note="winner · no survivors">
        <div className="relative h-[860px] overflow-hidden border border-chalk/10">
          <EndScreen winner={by("G11")} students={students} stats={mockStats} settings={{ seed: "KAGAWA-1997", aiEnabled: true, model: "claude-sonnet-5-5", effort: "low", spendCapUsd: 1, estimate: { low: 0.28, high: 0.61 } }} nameOf={nameOf} onRerun={() => {}} onNew={() => {}} />
        </div>
        <div className="relative mt-8 h-[860px] overflow-hidden border border-chalk/10">
          <EndScreen
            winner={null}
            students={students.map((s) => (s.alive ? { ...s, alive: false, cause: "collar" as const } : s))}
            stats={{ ...mockStats, costUsd: 0, estimate: null, byOutcome: { heuristic: 1102 }, decisions: 1102, refusals: 0 }}
            settings={{ seed: "SHIROIWA-7", aiEnabled: false, model: null, effort: null, spendCapUsd: 1, estimate: null }}
            nameOf={nameOf}
            onRerun={() => {}}
            onNew={() => {}}
          />
        </div>
      </Section>

      <Section id="setup" title="Start form" note="keys per provider (empty · checking · verified · rejected · not checked · 'paste a key first') · models with relative cost, locked without a key · two cheap models ticked by default · 1 island · 2 islands about 2× cost · warnings: four models, one key · errors: no model, more than four · estimated cost · archive notice">
        <SetupStates />
      </Section>

      <Section id="opening" title="Opening sequence & loading" note="frozen at the stamp: legacy, one island with two models, two islands with four · loading">
        <div className="grid grid-cols-2 gap-6">
          <div className="relative h-[520px] overflow-hidden border border-chalk/10">
            <OpeningSequence onDone={() => {}} frozenStep={3} />
          </div>
          <div className="relative h-[620px] overflow-hidden border border-chalk/10">
            <OpeningSequence onDone={() => {}} frozenStep={4} session={{ islands: 1, models: ["claude-haiku-5-5", "gpt-6-luna"] }} />
          </div>
          <div className="relative h-[620px] overflow-hidden border border-chalk/10">
            <OpeningSequence onDone={() => {}} frozenStep={4} session={{ islands: 2, models: ["claude-haiku-5-5", "gemini-3.8-flash", "gpt-6-luna", "grok-4.3"] }} />
          </div>
          <div className="relative h-[320px] overflow-hidden border border-chalk/10">
            <LoadingScreen progress={0.62} />
          </div>
        </div>
      </Section>

      <Section id="portraits" title="Portraits" note="manga-ink ID photos · src/portrait · specs in roster.ts PORTRAITS · static SVGs from scripts/gen-portraits.ts">
        <div className="flex flex-wrap items-end gap-6">
          {["B15", "G15", "B06", "G11", "B05", "B01"].map((id, i) => (
            <div key={id} className="flex flex-col items-center gap-2">
              <DossierPhoto id={id} width={168} rotate={[-1.5, 1, -0.8, 1.6, -1.2, 0.6][i]} label={id} />
              <span className="font-mono text-[10px] text-chalk-dim">{nameOf(id)}</span>
            </div>
          ))}
          <div className="flex flex-col items-center gap-2">
            <DossierPhoto id="instructor" width={168} rotate={0.8} label="INSTR." />
            <span className="font-mono text-[10px] text-chalk-dim">Instructor Sakamochi</span>
          </div>
        </div>
        <Label tone="faint" className="mt-8 block">Class B · alive</Label>
        <div className="mt-3 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-3">
          {ROSTER.map((r, i) => (
            <DossierPhoto key={r.id} id={r.id} width={80} rotate={((i * 37) % 7) / 10 - 0.3} label={r.id} />
          ))}
        </div>
        <Label tone="faint" className="mt-8 block">Class B · deceased</Label>
        <div className="mt-3 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-3">
          {ROSTER.map((r, i) => (
            <DossierPhoto key={r.id} id={r.id} width={80} deceased rotate={((i * 37) % 7) / 10 - 0.3} label={r.id} />
          ))}
        </div>
        <Label tone="faint" className="mt-8 block">Every size in use · end screen 210 · dossier 112 · PA banner 64 · roster card 64 · end-screen lists 34 / 30</Label>
        <div className="mt-3 flex items-end gap-5">
          {[210, 112, 64, 34, 30].map((w) => (
            <DossierPhoto key={w} id="G11" width={w} label={w >= 64 ? `${w}px` : undefined} />
          ))}
          {[112, 64, 34, 30].map((w) => (
            <DossierPhoto key={`d${w}`} id="B05" width={w} deceased label={w >= 64 ? `${w}px` : undefined} />
          ))}
        </div>
      </Section>

      <Section id="sound" title="Sound" note="procedural Web Audio · score, ambience, SFX · src/audio">
        <SoundSection />
      </Section>

      <Section id="weapons" title="Weapons" note="line icon family · class marks">
        <div className="grid grid-cols-6 gap-4">
          {ALL_WEAPON_ICONS.map((ic) => (
            <div key={ic} className="flex items-center gap-3 border border-chalk/10 p-3 text-chalk">
              <WeaponIcon icon={ic} size={28} />
              <span className="font-mono text-[10px] text-chalk-mute">{ic}</span>
            </div>
          ))}
        </div>
        <div className="paper mt-6 grid grid-cols-3 gap-5 p-6">
          {(Object.keys(WEAPONS) as WeaponId[]).filter((w) => w !== "fists").map((w) => (
            <WeaponLine key={w} weaponId={w} />
          ))}
        </div>
        <div className="mt-4 flex gap-4">
          <ClassMark weaponId="uzi" tone="chalk" />
          <ClassMark weaponId="ppk" tone="chalk" />
          <ClassMark weaponId="sickle" tone="chalk" />
          <ClassMark weaponId="gps" tone="chalk" />
          <ClassMark weaponId="fork" tone="chalk" />
        </div>
      </Section>
    </div>
  );
}
