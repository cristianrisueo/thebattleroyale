"use client";

// The game screen: pre-game (class photo wall + authorization form), opening
// memo, in-game layout (top bar · island left · lab right), end screen.

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatClock } from "@/config/game";
import { EFFORTS, MODELS } from "@/config/models";
import { ROSTER, classLabel, displayName } from "@/config/roster";
import { WEAPONS } from "@/config/weapons";
import { randomSeed } from "@/engine/rng";
import type { Effort, NamesMode, StudentId } from "@/engine/types";
import { IslandView, type PickLabel } from "@/render/IslandView";
import type { IslandScene } from "@/render/scene";
import { runtime, startMatch, useGame } from "@/store/game";
import type { MatchSettings } from "@/store/view";
import { ConfigPanel, type KeyStatus } from "@/ui/ConfigPanel";
import { EndScreen } from "@/ui/EndScreen";
import { PABanner, Toasts } from "@/ui/Feed";
import { IdCard } from "@/ui/IdCard";
import { LabPlaceholder } from "@/ui/LabPlaceholder";
import { OpeningSequence } from "@/ui/Opening";
import { StudentCard } from "@/ui/StudentCard";
import { TopBar } from "@/ui/TopBar";
import { DevConsole } from "./DevConsole";

const PA_VISIBLE_MS = 9000;

export default function Game() {
  const phase = useGame((s) => s.phase);
  const settings = useGame((s) => s.settings);

  // Shots/dev hook: fast-forward and select from Playwright or the console.
  useEffect(() => {
    const w = window as unknown as { __br?: unknown };
    w.__br = {
      seek: (ms: number) => runtime.runner?.seek(ms),
      selectFirstAlive: () => {
        const r = runtime.runner;
        const s = r?.match.students.find((x) => x.alive && x.departed && x.decisions > 0);
        if (s) useGame.setState({ selectedId: s.id });
      },
      runner: () => runtime.runner,
    };
  }, []);

  return (
    <main className="relative h-full w-full overflow-hidden bg-room-900">
      {phase === "pregame" && <PreGame />}
      {phase !== "pregame" && settings && <InGame />}
      <AnimatePresence>
        {phase === "opening" && settings && (
          <OpeningSequence
            key="opening"
            mode={settings.namesMode}
            onDone={() => {
              useGame.setState({ phase: "playing" });
              runtime.runner?.start();
            }}
          />
        )}
      </AnimatePresence>
    </main>
  );
}

// ───────── Pre-game ─────────

function PreGame() {
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [remember, setRemember] = useState(false);
  const [model, setModel] = useState(MODELS[1]?.id ?? MODELS[0].id);
  const [effort, setEffort] = useState<Effort>("low");
  const [namesMode, setNamesMode] = useState<NamesMode>("original");
  const [seed, setSeed] = useState("KAGAWA-1997");
  const [spendCap, setSpendCap] = useState("1.00");
  const keyStatus: KeyStatus = "empty";

  useEffect(() => {
    setSeed(randomSeed());
  }, []);

  const settingsFor = (aiEnabled: boolean): MatchSettings => ({
    seed: seed.trim() || randomSeed(),
    namesMode,
    aiEnabled,
    model: aiEnabled ? model : null,
    effort: aiEnabled ? effort : null,
    spendCapUsd: Number(spendCap) || 1,
    estimate: null,
  });

  return (
    <div className="absolute inset-0">
      {/* Class photo wall */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3 p-6 opacity-[0.38] blur-[1.2px] saturate-50">
          {ROSTER.map((r, i) => (
            <IdCard key={r.id} index={i} s={{ id: r.id, name: displayName(r.id, namesMode), gender: r.gender, tags: r.tags, avatarSeed: displayName(r.id, namesMode), number: r.number, alive: true }} />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_70%_at_50%_50%,rgba(8,9,10,0.55)_0%,rgba(8,9,10,0.92)_100%)]" />
      </div>
      <div className="relative flex h-full items-center justify-center overflow-y-auto py-8">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}>
          <ConfigPanel
            apiKey={apiKey}
            onApiKey={setApiKey}
            showKey={showKey}
            onToggleShow={() => setShowKey((v) => !v)}
            remember={remember}
            onRemember={setRemember}
            keyStatus={keyStatus}
            models={MODELS.map((m) => ({ id: m.id, label: m.label }))}
            modelsLive={false}
            model={model}
            onModel={setModel}
            efforts={EFFORTS}
            effort={effort}
            onEffort={setEffort}
            namesMode={namesMode}
            onNamesMode={setNamesMode}
            seed={seed}
            onSeed={setSeed}
            onShuffle={() => setSeed(randomSeed())}
            estimate={null}
            spendCap={spendCap}
            onSpendCap={setSpendCap}
            onBegin={() => startMatch(settingsFor(true))}
            onWatch={() => startMatch(settingsFor(false))}
          />
        </motion.div>
      </div>
    </div>
  );
}

// ───────── In-game ─────────

function InGame() {
  const settings = useGame((s) => s.settings)!;
  const hud = useGame((s) => s.hud);
  const students = useGame((s) => s.students);
  const toasts = useGame((s) => s.toasts);
  const announcement = useGame((s) => s.announcement);
  const selectedId = useGame((s) => s.selectedId);
  const phase = useGame((s) => s.phase);
  const winnerId = useGame((s) => s.winnerId);
  const stats = useGame((s) => s.stats);
  const devOpen = useGame((s) => s.devOpen);

  const nameOf = useCallback((id: string) => displayName(id, settings.namesMode), [settings.namesMode]);
  const selected = useMemo(() => students.find((s) => s.id === selectedId) ?? null, [students, selectedId]);

  // PA banner shows for a while, then folds away.
  const [paVisible, setPaVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!announcement) return;
    setPaVisible(announcement.id);
    const t = setTimeout(() => setPaVisible((v) => (v === announcement.id ? null : v)), PA_VISIBLE_MS);
    return () => clearTimeout(t);
  }, [announcement]);

  // Keyboard: Esc closes the card, backtick opens the dev console.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") useGame.setState({ selectedId: null });
      if (e.key === "`") useGame.setState((s) => ({ devOpen: !s.devOpen }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const getState = useCallback(() => runtime.runner?.sceneState(useGame.getState().selectedId) ?? null, []);
  const onScene = useCallback((scene: IslandScene | null) => {
    if (runtime.runner) runtime.runner.scene = scene;
  }, []);
  const labelFor = useCallback(
    (p: { kind: "student" | "death"; id: string }): PickLabel | null => {
      const s = runtime.runner?.match.byId.get(p.id);
      if (!s) return null;
      if (p.kind === "death" || !s.alive) {
        const cause = s.cause === "combat" && s.killedBy ? `killed by ${nameOf(s.killedBy)} · ${formatClock(s.deathMs ?? 0)}` : s.cause === "zone" ? `collar · forbidden zone · ${formatClock(s.deathMs ?? 0)}` : `collar · ${formatClock(s.deathMs ?? 0)}`;
        return { title: `${classLabel(s.id)} ${nameOf(s.id)}`, sub: cause, tone: "red" };
      }
      return { title: `${classLabel(s.id)} ${nameOf(s.id)}`, sub: `${WEAPONS[s.weapon].name} · ${s.intent.label}`, tone: "chalk" };
    },
    [nameOf],
  );

  const winner = winnerId ? students.find((s) => s.id === winnerId) ?? null : null;
  const departingName = hud?.departing ? nameOf(hud.departing) : undefined;

  return (
    <div className="flex h-full flex-col">
      {hud && <TopBar hud={hud} model={settings.model} effort={settings.effort} aiEnabled={settings.aiEnabled} spendCap={settings.spendCapUsd} departingName={departingName} />}
      <div className="grid min-h-0 flex-1 grid-cols-2">
        {/* Island */}
        <section className="relative min-h-0 border-r border-chalk/10 bg-room-950" onClick={() => useGame.setState({ selectedId: null })}>
          <IslandView
            getState={getState}
            onScene={onScene}
            labelFor={labelFor}
            onPick={(p) => useGame.setState({ selectedId: p ? (p.id as StudentId) : null })}
            margin={18}
          />
          {/* Overlays */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center gap-2">
            <PABanner a={paVisible !== null && announcement?.id === paVisible ? announcement : null} closing={phase === "ended"} />
            <div className="w-full px-4 pt-1">
              <Toasts toasts={toasts} />
            </div>
          </div>
          {hud?.phase === "departure" && <DepartureHint />}
        </section>
        {/* Lab */}
        <section className="relative min-h-0">
          <LabPlaceholder />
          {/* The open file docks over the lab half so the island stays unobstructed. */}
          <AnimatePresence>
            {selected && (
              <div className="absolute left-6 top-5 z-30" key="card">
                <StudentCard s={selected} nameOf={nameOf} model={settings.aiEnabled ? settings.model : null} onClose={() => useGame.setState({ selectedId: null })} />
              </div>
            )}
          </AnimatePresence>
        </section>
      </div>

      <AnimatePresence>
        {phase === "ended" && stats && (
          <EndScreen
            key="end"
            winner={winner}
            students={students}
            stats={stats}
            settings={settings}
            nameOf={nameOf}
            onRerun={() => startMatch({ ...settings, estimate: settings.estimate })}
            onNew={() => {
              runtime.runner?.stop();
              runtime.runner = null;
              useGame.setState({ phase: "pregame", settings: null, hud: null, students: [], zones: [], stats: null, winnerId: null });
            }}
          />
        )}
      </AnimatePresence>
      {devOpen && <DevConsole />}
    </div>
  );
}

function DepartureHint() {
  return (
    <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2">
      <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-chalk-mute">Students leave the school one by one · click a dot to open a file</span>
    </div>
  );
}
