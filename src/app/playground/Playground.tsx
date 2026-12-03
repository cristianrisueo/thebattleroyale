"use client";

import { useMemo, useRef, useState } from "react";
import { ROSTER, displayName } from "@/config/roster";
import { MODELS } from "@/config/models";
import { WEAPONS, type WeaponId } from "@/config/weapons";
import { SECTOR_BY_NAME } from "@/engine/map";
import type { Effort, NamesMode } from "@/engine/types";
import { IslandView } from "@/render/IslandView";
import type { IslandScene, SceneState } from "@/render/scene";
import { gradeFor, timeOfDayLabel } from "@/render/scene";
import type { AvatarStyle } from "@/ui/avatar";
import { createAvatar } from "@dicebear/core";
import { notionists } from "@dicebear/collection";
import { useEffect } from "react";
import { ConfigPanel, type KeyStatus } from "@/ui/ConfigPanel";
import { EndScreen } from "@/ui/EndScreen";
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
import { ProgramLog } from "@/ui/ProgramLog";
import { RightSheet } from "@/ui/RightSheet";
import type { SegHandlers } from "@/ui/Segs";
import { TopBar } from "@/ui/TopBar";

// ───────── Real bot matches for the Program Log and dossier states ─────────

const SIM_SEED = "LIGHTHOUSE-1463";

function simulate(ms: number, mode: NamesMode = "original") {
  const m = new Match({ seed: SIM_SEED, namesMode: mode });
  m.controller = new HeuristicController();
  while (!m.ended && m.t < ms) m.advance(GAME.TICK_MS, 1);
  return { m, log: logFromEvents(m.events, mode), students: studentViewsOf(m, mode) };
}

const pgHandlers = (mode: NamesMode = "original"): SegHandlers => ({ nameOf: (id) => displayName(id, mode), onSelect: () => {}, onSector: () => {} });

function LogFrame({ at, filter = "all", mode = "original", label }: { at: number; filter?: LogFilter; mode?: NamesMode; label: string }) {
  const sim = useMemo(() => simulate(at, mode), [at, mode]);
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
          namesMode={mode}
          ended={m.ended}
          h={pgHandlers(mode)}
          initialFilter={filter}
          animateNew={false}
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
            namesMode="original"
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

function ConfigDemo({ initial }: { initial: Partial<{ apiKey: string; keyStatus: KeyStatus; modelsLive: boolean; modelsNote: string | null; spendCap: string; namesMode: NamesMode }> }) {
  const [apiKey, setApiKey] = useState(initial.apiKey ?? "");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [model, setModel] = useState("claude-sonnet-5-5");
  const [effort, setEffort] = useState<Effort>("low");
  const [names, setNames] = useState<NamesMode>(initial.namesMode ?? "original");
  const [seed, setSeed] = useState("KAGAWA-1997");
  const [cap, setCap] = useState(initial.spendCap ?? "1.00");
  const hasKey = apiKey.length > 0;
  return (
    <ConfigPanel
      apiKey={apiKey}
      onApiKey={setApiKey}
      showKey={show}
      onToggleShow={() => setShow((s) => !s)}
      remember={remember}
      onRemember={setRemember}
      keyStatus={initial.keyStatus ?? (hasKey ? "valid" : "empty")}
      models={MODELS.map((m) => ({ id: m.id, label: m.label }))}
      modelsLive={initial.modelsLive ?? hasKey}
      modelsNote={initial.modelsNote ?? null}
      model={model}
      onModel={setModel}
      efforts={["low", "medium", "high", "xhigh", "max"]}
      effort={effort}
      onEffort={setEffort}
      namesMode={names}
      onNamesMode={setNames}
      seed={seed}
      onSeed={setSeed}
      onShuffle={() => setSeed("SEED-" + Math.floor(Math.random() * 1e6))}
      estimate={hasKey ? { low: 0.18, high: 0.46 } : null}
      spendCap={cap}
      onSpendCap={setCap}
      onBegin={() => {}}
      onWatch={() => {}}
    />
  );
}

/** Static island showing every state, with effects pinned mid-animation. */
function StaticIsland({ dayFrac, pinFx = true, height = 640 }: { dayFrac: number; pinFx?: boolean; height?: number }) {
  const students = useMemo(() => mockStudents(), []);
  const state = useMemo<SceneState>(() => {
    const alive = students.filter((s) => s.alive);
    return {
      students: students.map((s) => ({ id: s.id, x: s.x, y: s.y, alive: s.alive, departed: true, beeping: s.collar === "beeping", hiding: s.hiding })),
      zones: mockZones.map((z) => ({ sector: z.sector, state: z.state })),
      alliances: [["B15", "G15"], ["B15", "B05"], ["G15", "B05"]],
      deaths: students.filter((s) => !s.alive).map((s) => ({ id: s.id, x: s.x, y: s.y })),
      dayFrac,
      selectedId: "B15",
      hoverId: null,
      intent: (() => {
        const s = students.find((x) => x.id === "B15")!;
        return { x: s.x + 120, y: s.y - 70 };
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
  const t0 = useRef(performance.now());
  const pos = useRef(students.map((s) => ({ ...s })));
  const getState = (): SceneState => {
    const t = (performance.now() - t0.current) / 1000;
    const ss = pos.current.map((s, i) => ({ id: s.id, x: s.x + Math.sin(t * 0.7 + i) * 12, y: s.y + Math.cos(t * 0.5 + i * 1.3) * 10, alive: s.alive, departed: true, beeping: s.id === "G02", hiding: s.hiding }));
    return {
      students: ss,
      zones: mockZones.map((z) => ({ sector: z.sector, state: z.state })),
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
            if (kind === 0) scene.tracer(a, b);
            if (kind === 1) scene.melee(a.x, a.y);
            if (kind === 2) scene.hitPulse(b.id);
            if (kind === 3) scene.speech(a.id);
            if (kind === 4) scene.betrayal("B15", "G15");
            if (kind === 5) {
              const sec = SECTOR_BY_NAME["E5"];
              scene.sectorFlash(sec.name);
              scene.deathFlash(b.x, b.y);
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
  const anon = useMemo(() => mockStudents("anonymized"), []);
  const nameOf = (id: string) => displayName(id, "original");
  const by = (id: string) => students.find((s) => s.id === id)!;
  const [avatarStyle] = useState<AvatarStyle>("notionists");

  return (
    <div className="min-h-screen bg-room-900">
      <header className="flex items-baseline justify-between px-10 py-8">
        <div>
          <Label tone="faint">Design system</Label>
          <h1 className="mt-1 font-display text-[40px] font-semibold uppercase tracking-[0.04em] text-chalk">Playground</h1>
        </div>
        <span className="font-mono text-[11px] text-chalk-mute">Every component, every state · mock data</span>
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
                <div className="font-mono text-[9px] text-chalk-mute">{c}</div>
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

      <Section id="topbar" title="Top bar" note="AI on · heuristic · departure ticker · spend cap · degraded">
        <div className="flex flex-col gap-4">
          <TopBar hud={mockHud} model="claude-sonnet-5-5" effort="low" aiEnabled spendCap={1} />
          <TopBar hud={{ ...mockHud, matchMs: 4_500, remaining: 42, nextZone: null, departing: "G03", phase: "departure", worldClock: "DAY 1 · 18:10" }} model={null} effort={null} aiEnabled={false} spendCap={1} departingName="Megumi Eto" />
          <TopBar hud={{ ...mockHud, matchMs: 372_000, remaining: 4, costUsd: 1.0012, spendCapReached: true }} model="claude-opus-5-5" effort="high" aiEnabled spendCap={1} />
          <TopBar hud={{ ...mockHud, degraded: "rate_limit" }} model="claude-fable-5-2" effort="medium" aiEnabled spendCap={2} />
        </div>
      </Section>

      <Section id="config" title="Config panel" note="no key · key verified · denied (401) · Models API down · cap below estimate">
        <div className="flex flex-wrap items-start gap-10">
          <ConfigDemo initial={{}} />
          <ConfigDemo initial={{ apiKey: "sk-ant-api03-demo-key" }} />
          <ConfigDemo initial={{ apiKey: "sk-ant-api03-wrong", keyStatus: "denied", modelsLive: false }} />
          <ConfigDemo initial={{ apiKey: "sk-ant-api03-demo-key", modelsNote: "Models API unavailable — showing the built-in list" }} />
          <ConfigDemo initial={{ apiKey: "sk-ant-api03-demo-key", spendCap: "0.25", namesMode: "anonymized" }} />
        </div>
      </Section>

      <Section id="roster" title="Roster" note="42 dossier ID cards — the class photo behind the authorization form">
        <div className="grid grid-cols-[repeat(auto-fill,236px)] gap-3">
          {students.map((s, i) => (
            <IdCard key={s.id} s={{ ...s, alive: true }} index={i} />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,236px)] gap-3">
          {anon.slice(0, 6).map((s, i) => (
            <IdCard key={s.id} s={{ ...s, alive: i !== 2 }} index={i} />
          ))}
        </div>
      </Section>

      <Section id="dossier" title="Student dossier" note="right-hand sheet while a student is selected · alive (heuristic) · beeping collar · deceased · AI mode with stats · live data from a real bot match">
        <DossierStates />
      </Section>

      <Section id="feed" title="Toasts & PA banner" note="combat · zone · collar · typewriter announcement">
        <div className="relative flex flex-col gap-6 bg-[#0c1216] py-6">
          <PABanner a={mockAnnouncement} />
          <Toasts toasts={mockToasts} />
          <PABanner a={{ ...mockAnnouncement, id: 99, speaker: "THE INSTRUCTOR", text: "That's it, everyone! Congratulations to our survivor. The game is over." }} closing />
        </div>
      </Section>

      <Section id="island" title="Island" note="zones (announced · active · death flash), dots, alliance, betrayal snap, tracers, melee, hit pulse, X marks, beeping collar, speech glyph, vision + intent">
        <div className="grid grid-cols-[1fr_1fr] gap-8">
          <StaticIsland dayFrac={0.5} />
          <LiveEffects />
        </div>
        <div className="mt-8 grid grid-cols-4 gap-4">
          {[0.08, 0.28, 0.5, 0.79].map((f) => (
            <div key={f}>
              <Label tone="faint">{timeOfDayLabel(f)} · tint</Label>
              <StaticIsland dayFrac={f} pinFx={false} height={340} />
              <span className="hidden">{gradeFor(f)[0]}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="log" title="Program log" note="right half with no student selected · early match · busy mid-game · filtered views · end of match (real bot match, seed LIGHTHOUSE-1463)">
        <div className="flex flex-wrap items-start gap-8">
          <LogFrame at={50_000} label="Early match · 0:50" />
          <LogFrame at={200_000} label="Busy mid-game · 3:20" />
          <LogFrame at={300_000} filter="deaths" label="Filtered · deaths · 5:00" />
          <LogFrame at={300_000} filter="alliances" label="Filtered · alliances & betrayals · 5:00" />
          <LogFrame at={300_000} filter="messages" label="Filtered · messages · 5:00" />
          <LogFrame at={GAME.MATCH_MS + 1000} label="End of match · full record" />
        </div>
      </Section>

      <Section id="sheet" title="Right panel" note="file swap: click a name in the log to pull that student's dossier; close returns to the log">
        <SheetSwapDemo />
      </Section>

      <Section id="end" title="End screen" note="winner · no survivors">
        <div className="relative h-[860px] overflow-hidden border border-chalk/10">
          <EndScreen winner={by("G11")} students={students} stats={mockStats} settings={{ seed: "KAGAWA-1997", namesMode: "original", aiEnabled: true, model: "claude-sonnet-5-5", effort: "low", spendCapUsd: 1, estimate: { low: 0.28, high: 0.61 } }} nameOf={nameOf} onRerun={() => {}} onNew={() => {}} />
        </div>
        <div className="relative mt-8 h-[860px] overflow-hidden border border-chalk/10">
          <EndScreen
            winner={null}
            students={students.map((s) => (s.alive ? { ...s, alive: false, cause: "collar" as const } : s))}
            stats={{ ...mockStats, costUsd: 0, estimate: null, byOutcome: { heuristic: 1102 }, decisions: 1102, refusals: 0 }}
            settings={{ seed: "SHIROIWA-7", namesMode: "anonymized", aiEnabled: false, model: null, effort: null, spendCapUsd: 1, estimate: null }}
            nameOf={nameOf}
            onRerun={() => {}}
            onNew={() => {}}
          />
        </div>
      </Section>

      <Section id="opening" title="Opening sequence & loading" note="frozen at the stamp · anonymized variant · loading">
        <div className="grid grid-cols-2 gap-6">
          <div className="relative h-[520px] overflow-hidden border border-chalk/10">
            <OpeningSequence mode="original" onDone={() => {}} frozenStep={3} />
          </div>
          <div className="relative h-[520px] overflow-hidden border border-chalk/10">
            <OpeningSequence mode="anonymized" onDone={() => {}} frozenStep={3} />
          </div>
          <div className="relative h-[320px] overflow-hidden border border-chalk/10">
            <LoadingScreen progress={0.62} />
          </div>
        </div>
      </Section>

      <Section id="avatars" title="Avatar candidates" note="DiceBear styles with the dossier treatment">
        <div className="flex flex-col gap-6">
          {(["notionists", "lorelei", "personas", "micah", "open-peeps"] as AvatarStyle[]).map((st) => (
            <div key={st} className="flex items-center gap-4">
              <span className="w-28 font-mono text-[11px] text-chalk-dim">{st}</span>
              {ROSTER.slice(0, 5).concat(ROSTER.slice(21, 26)).map((r, i) => (
                <DossierPhoto key={r.id} seed={r.name} gender={r.gender} width={72} style={st} rotate={((i * 37) % 7) / 10 - 0.3} label={r.id} />
              ))}
            </div>
          ))}
        </div>
        <span className="hidden">{avatarStyle}</span>
      </Section>

      <Section id="hairsheet" title="Notionists hair & lips" note="variant sheet used to pick gendered hair lists and neutral expressions">
        <div className="grid grid-cols-[repeat(16,1fr)] gap-2">
          {Array.from({ length: 63 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`).map((v) => (
            <div key={v} className="bg-[#b9b3a3] p-1 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" className="mx-auto h-16" src={createAvatar(notionists, { seed: "x", hair: [v as never], lips: ["variant01"], beardProbability: 0, glassesProbability: 0, gestureProbability: 0, bodyIconProbability: 0 }).toDataUri()} />
              <div className="font-mono text-[9px] text-ink">{v.replace("variant", "h")}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 grid grid-cols-[repeat(15,1fr)] gap-2">
          {Array.from({ length: 30 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`).map((v) => (
            <div key={v} className="bg-[#b9b3a3] p-1 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" className="mx-auto h-16" src={createAvatar(notionists, { seed: "x", hair: ["variant01"], lips: [v as never], beardProbability: 0, glassesProbability: 0, gestureProbability: 0, bodyIconProbability: 0 }).toDataUri()} />
              <div className="font-mono text-[9px] text-ink">{v.replace("variant", "l")}</div>
            </div>
          ))}
        </div>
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
