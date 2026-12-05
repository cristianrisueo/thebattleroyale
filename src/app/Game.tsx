"use client";

// The game screen: pre-game (class photo wall + authorization form), opening
// memo, in-game layout (top bar · island left · lab right), end screen.

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { attachDirector } from "@/audio/director";
import { audio } from "@/audio/engine";
import { formatClock } from "@/config/game";
import { EFFORTS, MODEL_BY_ID, MODELS } from "@/config/models";
import { ROSTER, displayName } from "@/config/roster";
import { getT, useT } from "@/i18n";
import { randomSeed } from "@/engine/rng";
import { estimateMatch } from "@/agents/cost";
import { loadKey, saveKey, verifyKey } from "@/agents/keys";
import type { Effort, StudentId } from "@/engine/types";
import { buildSession } from "@/archive/format";
import { historyAvailable, saveSession } from "@/archive/local";
import { IslandView, type LegendModel, type PickLabel } from "@/render/IslandView";
import { assignModelSlots, type ModelSlot } from "@/render/modelShapes";
import type { IslandScene, SceneState } from "@/render/scene";
import { matchModels, runtime, useGame } from "@/store/game";
import { currentSession, liveSessionInput, startSession, useSession, type Session } from "@/store/session";
import { useUi } from "@/store/ui";
import type { MatchSettings } from "@/store/view";
import { ConfigPanel, type KeyStatus } from "@/ui/ConfigPanel";
import { EndScreen } from "@/ui/EndScreen";
import { PABanner, Toasts } from "@/ui/Feed";
import { IdCard } from "@/ui/IdCard";
import { LangSwitch } from "@/ui/LangSwitch";
import { LoadingScreen, OpeningSequence } from "@/ui/Opening";
import { BothView, type BothSelection } from "@/ui/BothView";
import { StopDialog, type StopOutcome, type StopState } from "@/ui/StopDialog";
import { TopBar, type ScreenMode, type TopBarIslands } from "@/ui/TopBar";
import { DevConsole } from "./DevConsole";
import { RightPanel, selectStudent } from "./RightPanel";

const PA_VISIBLE_MS = 9000;

export default function Game() {
  const phase = useGame((s) => s.phase);
  const settings = useGame((s) => s.settings);

  // Sound: observe the game for the life of the page.
  useEffect(() => attachDirector(), []);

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
    <MotionConfig reducedMotion="user">
    <main className="relative h-full w-full overflow-hidden bg-room-900">
      {phase === "pregame" && <PreGame />}
      {phase !== "pregame" && settings && <InGame />}
      <AnimatePresence>
        {phase === "opening" && settings && (
          <OpeningSequence
            key="opening"
            onDone={(skipped) => {
              useUi.setState({ bootSkipped: skipped });
              useGame.setState({ phase: "playing" });
              runtime.runner?.start();
            }}
          />
        )}
      </AnimatePresence>
    </main>
    </MotionConfig>
  );
}

// ───────── Match start ─────────

/**
 * Start a session (src/store/session.ts): a single battle with 0–2 models, two
 * islands in parallel with 3 or 4. AI sessions get the player's key, in memory only.
 */
function begin(settings: MatchSettings, apiKey?: string) {
  startSession(settings, { apiKey: settings.aiEnabled ? apiKey : undefined });
  sessionKey.current = settings.aiEnabled && apiKey ? apiKey : "";
}

/** The key of the current AI match, kept in memory for RERUN SAME SEED. */
const sessionKey: { current: string } = { current: "" };

function rerun(settings: MatchSettings) {
  if (settings.aiEnabled && sessionKey.current) begin(settings, sessionKey.current);
  else begin({ ...settings, aiEnabled: false, model: null, effort: null });
}

/** Leave the match for the start form (or the landing page): stop every island and reset the store. */
function leaveMatch() {
  runtime.runner?.stop();
  currentSession()?.stop();
  runtime.runner = null;
  useGame.setState({ phase: "pregame", settings: null, hud: null, students: [], zones: [], stats: null, winnerId: null, reviewing: false, selectedId: null });
}

// ───────── Pre-game ─────────

function PreGame() {
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [remember, setRemember] = useState(false);
  const [model, setModel] = useState("claude-haiku-5-5");
  const [effort, setEffort] = useState<Effort>("low");
  const [seed, setSeed] = useState("KAGAWA-1997");
  const [spendCap, setSpendCap] = useState("1.00");
  const [keyStatus, setKeyStatus] = useState<KeyStatus>("empty");
  const [liveModels, setLiveModels] = useState<string[] | null>(null);
  const [modelsNote, setModelsNote] = useState<string | null>(null);

  // Restore a saved key and pick a fresh seed (client only).
  useEffect(() => {
    const k = loadKey();
    if (k.key) {
      setApiKey(k.key);
      setRemember(k.remember);
    }
    setSeed(randomSeed());
  }, []);

  // Verify the key (debounced) and fetch the live model list.
  useEffect(() => {
    const key = apiKey.trim();
    saveKey(key, remember);
    if (key.length < 20) {
      setKeyStatus("empty");
      setLiveModels(null);
      setModelsNote(null);
      return;
    }
    setKeyStatus("checking");
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await verifyKey(key);
      if (cancelled) return;
      if (r.status === "denied") {
        setKeyStatus("denied");
        setLiveModels(null);
        setModelsNote(null);
      } else if (r.status === "valid") {
        setKeyStatus("valid");
        const ids = MODELS.map((m) => m.id).filter((id) => r.models.includes(id));
        setLiveModels(ids.length ? ids : MODELS.map((m) => m.id));
        setModelsNote(ids.length ? null : getT()("config.modelsFallback"));
      } else {
        setKeyStatus("valid");
        setLiveModels(MODELS.map((m) => m.id));
        setModelsNote(r.note);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [apiKey, remember]);

  useEffect(() => {
    if (liveModels && !liveModels.includes(model)) setModel(liveModels[0]);
  }, [liveModels, model]);

  const modelOptions = (liveModels ?? MODELS.map((m) => m.id)).map((id) => MODELS.find((m) => m.id === id)!).map((m) => ({ id: m.id, label: m.label }));
  const estimate = keyStatus === "valid" ? estimateMatch(model, effort) : null;

  const settingsFor = (aiEnabled: boolean): MatchSettings => ({
    seed: seed.trim() || randomSeed(),
    aiEnabled,
    model: aiEnabled ? model : null,
    effort: aiEnabled ? effort : null,
    spendCapUsd: Math.max(0.05, Number(spendCap) || 1),
    estimate: aiEnabled ? estimate : null,
  });

  const onBegin = () => {
    audio.unlock();
    begin(settingsFor(true), apiKey.trim());
  };

  return (
    <div className="absolute inset-0">
      {/* Class photo wall */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3 p-6 opacity-[0.38] blur-[1.2px] saturate-50">
          {ROSTER.map((r, i) => (
            <IdCard key={r.id} index={i} s={{ id: r.id, name: displayName(r.id), gender: r.gender, tags: r.tags, number: r.number, alive: true }} />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_70%_at_50%_50%,rgba(8,9,10,0.55)_0%,rgba(8,9,10,0.92)_100%)]" />
      </div>
      <div className="absolute right-6 top-5 z-10">
        <LangSwitch size="md" />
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
            models={modelOptions}
            modelsLive={!!liveModels}
            modelsNote={modelsNote}
            model={model}
            onModel={setModel}
            efforts={EFFORTS}
            effort={effort}
            onEffort={setEffort}
            seed={seed}
            onSeed={setSeed}
            onShuffle={() => setSeed(randomSeed())}
            estimate={estimate}
            spendCap={spendCap}
            onSpendCap={setSpendCap}
            onBegin={onBegin}
            onWatch={() => {
              audio.unlock();
              begin(settingsFor(false));
            }}
          />
        </motion.div>
      </div>
    </div>
  );
}

// ───────── In-game ─────────

type Runner = NonNullable<typeof runtime.runner>;
type Slots = Map<string, ModelSlot>;

/** Scene state with each student's model mark (shape and hue of their model's slot). */
function markedState(r: Runner | null | undefined, slots: Slots): SceneState | null {
  if (!r) return null;
  const st = r.sceneState(useGame.getState().selectedId);
  const by = r.match.assignment?.byStudent;
  if (by && slots.size)
    for (const x of st.students) {
      const slot = slots.get(by[x.id] ?? "");
      if (slot) x.slot = slot;
    }
  return st;
}

const legendFor = (slots: Slots): LegendModel[] => [...slots].map(([id, slot]) => ({ slot, label: MODEL_BY_ID[id]?.label ?? id }));

/** Stop match: freeze every island and save the session on this device as incomplete. */
async function stopAndSave(): Promise<StopOutcome> {
  const input = liveSessionInput(false); // before stopping: the session forgets its islands once stopped
  runtime.runner?.stop();
  currentSession()?.stop();
  useGame.setState({ phase: "ended", winnerId: null, stats: null, reviewing: false });
  if (!input) return "failed";
  if (!historyAvailable()) return "noHistory";
  try {
    await saveSession(buildSession(input));
    return "saved";
  } catch {
    return "failed";
  }
}

function InGame() {
  const settings = useGame((s) => s.settings)!;
  const hud = useGame((s) => s.hud);
  const students = useGame((s) => s.students);
  const toasts = useGame((s) => s.toasts);
  const announcement = useGame((s) => s.announcement);
  const phase = useGame((s) => s.phase);
  const winnerId = useGame((s) => s.winnerId);
  const stats = useGame((s) => s.stats);
  const devOpen = useGame((s) => s.devOpen);
  const reviewing = useGame((s) => s.reviewing);

  const t = useT();
  const nameOf = useCallback((id: string) => displayName(id), []);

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
      if (e.key === "Escape") selectStudent(null);
      if (e.key === "`") useGame.setState((s) => ({ devOpen: !s.devOpen }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Model marks: every student's model as a shape and hue, the same on every island.
  const slots = useMemo(() => assignModelSlots(matchModels(settings)), [settings]);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const legendModels = useMemo(() => legendFor(slots), [slots]);

  // A scene belongs to the runner it was attached to; a view that unmounts only detaches its own.
  const [sceneReady, setSceneReady] = useState(false);
  const mainScene = useRef<IslandScene | null>(null);
  const getState = useCallback(() => markedState(runtime.runner, slotsRef.current), []);
  const onScene = useCallback((scene: IslandScene | null) => {
    const r = runtime.runner;
    if (scene) {
      if (r) r.scene = scene;
    } else if (r && r.scene === mainScene.current) r.scene = null;
    mainScene.current = scene;
    setSceneReady(!!scene);
  }, []);
  const labelOn = useCallback(
    (r: Runner | null | undefined, p: { kind: "student" | "death"; id: string }): PickLabel | null => {
      const s = r?.match.byId.get(p.id);
      if (!s) return null;
      if (p.kind === "death" || !s.alive) {
        const time = formatClock(s.deathMs ?? 0);
        const cause =
          s.cause === "combat" && s.killedBy
            ? t("game.killedBy", { name: nameOf(s.killedBy), time, gender: s.gender })
            : s.cause === "zone"
              ? t("game.collarZone", { time })
              : t("game.collarTime", { time });
        return { title: `${t.classLabel(s.id)} ${nameOf(s.id)}`, sub: cause, tone: "red" };
      }
      return { title: `${t.classLabel(s.id)} ${nameOf(s.id)}`, sub: `${t.weapon(s.weapon)} · ${s.intent.label}`, tone: "chalk" };
    },
    [nameOf, t],
  );
  const labelFor = useCallback((p: { kind: "student" | "death"; id: string }) => labelOn(runtime.runner, p), [labelOn]);

  // Two islands: the selector, and Both (one live scene per island).
  const session = useSession((s) => s.session);
  const view = session?.view ?? 1;
  const both = view === "both";
  const bothScenes = useRef<Partial<Record<1 | 2, IslandScene | null>>>({});
  const bothIslands = useMemo(() => {
    const isl = (island: 1 | 2) => ({
      getState: () => markedState(currentSession()?.runner(island), slotsRef.current),
      onScene: (scene: IslandScene | null) => {
        const r = currentSession()?.runner(island);
        if (r) {
          if (scene) r.scene = scene;
          else if (r.scene === bothScenes.current[island]) r.scene = null;
        }
        bothScenes.current[island] = scene;
      },
      labelFor: (p: { kind: "student" | "death"; id: string }) => labelOn(currentSession()?.runner(island), p),
    });
    return { 1: isl(1), 2: isl(2) } as const;
  }, [labelOn]);
  const liveSession: Session | null = session ? currentSession() : null;
  const aliveOn = (island: 1 | 2) => liveSession?.runner(island).match.aliveCount() ?? 0;
  const islands: TopBarIslands | null = session
    ? {
        view,
        items: session.islands.map((i) => ({ island: i.island, alive: aliveOn(i.island), unseenDeaths: i.unseenDeaths })),
        onView: (v) => currentSession()?.setView(v),
      }
    : null;

  // Stop match: an in-page dialog; once confirmed the session is frozen and saved as incomplete.
  const [stop, setStop] = useState<StopState | null>(null);
  const stopped = stop !== null && stop !== "confirm";
  const router = useRouter();

  const winner = winnerId ? students.find((s) => s.id === winnerId) ?? null : null;
  const departingName = hud?.departing ? nameOf(hud.departing) : undefined;

  // Toasts stay clear of the selected student: they take the bottom corner on the far side.
  // With nobody selected, they avoid the survivors' centroid once ten or fewer remain.
  const selX = useGame((s) => {
    const sel = s.selectedId ? s.students.find((x) => x.id === s.selectedId && x.alive) : null;
    if (sel) return sel.x;
    const alive = s.students.filter((x) => x.alive && x.departed);
    if (alive.length === 0 || alive.length > 10) return null;
    return alive.reduce((a, b) => a + b.x, 0) / alive.length;
  });
  const toastAlign: "left" | "right" = selX !== null && selX > 500 ? "left" : "right";

  // One-time onboarding slip (remembered in localStorage).
  const selectedId = useGame((s) => s.selectedId);
  const bothSelection: BothSelection | null =
    both && liveSession && selectedId
      ? {
          id: selectedId,
          name: nameOf(selectedId),
          gender: liveSession.runner(1).match.byId.get(selectedId)?.gender ?? "boy",
          islands: ([1, 2] as const).map((island) => {
            const m = liveSession.runner(island).match;
            const st = m.byId.get(selectedId);
            const model = m.assignment?.byStudent[selectedId] ?? null;
            return { island, slot: (model && slots.get(model)) || null, model: model ? (MODEL_BY_ID[model]?.label ?? model) : null, alive: !!st?.alive, kills: st?.kills ?? 0 };
          }),
        }
      : null;
  const [onboard, setOnboard] = useState(false);
  useEffect(() => {
    if (hud?.phase !== "departure" && hud?.phase !== "play") return;
    if (onboard || localStorage.getItem("br.onboarded")) return;
    setOnboard(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud?.phase]);
  useEffect(() => {
    if (!onboard) return;
    const done = () => {
      localStorage.setItem("br.onboarded", "1");
      setOnboard(false);
    };
    if (selectedId) return done();
    const t = setTimeout(done, 12_000);
    return () => clearTimeout(t);
  }, [onboard, selectedId]);
  const allToasts = onboard ? [...toasts, { id: -1, kind: "info" as const, title: t("toast.onboardTitle"), detail: t("toast.onboardDetail"), atMs: 0 }] : toasts;

  // End screen background: "the record" replays on the map behind the scrim.
  useEffect(() => {
    const sc = runtime.runner?.scene;
    if (phase === "ended" && reviewing) sc?.resetBeats();
    else sc?.record(phase === "ended" && !stopped);
  }, [phase, reviewing, sceneReady, stopped]);

  // GAME / LAB: every match leaves the school in GAME; LAB keeps the map live on the left third.
  const [mode, setMode] = useState<ScreenMode>("game");
  useEffect(() => setMode("game"), [settings]);
  const lab = mode === "lab";

  const photo = useUi((s) => s.photoMode);
  const bootSkipped = useUi((s) => s.bootSkipped);
  const ended = phase === "ended";

  return (
    <div className="flex h-full flex-col">
      {hud && (!photo || both) && (
        <TopBar hud={hud} aiEnabled={settings.aiEnabled} departingName={departingName} islands={islands} mode={mode} onMode={setMode} onStop={() => setStop("confirm")} stopped={stopped} />
      )}
      {both ? (
        <div className="min-h-0 flex-1">
          <BothView
            islands={([1, 2] as const).map((island) => ({ island, alive: aliveOn(island), legendModels, ...bothIslands[island] }))}
            selection={bothSelection}
            onPick={(id) => selectStudent(id)}
            onOpen={(island) => currentSession()?.setView(island)}
            onClear={() => selectStudent(null)}
          />
        </div>
      ) : (
      <div className={photo ? "grid min-h-0 flex-1 grid-cols-1" : lab ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" : "grid min-h-0 flex-1 grid-cols-2"}>
        {/* Island */}
        <section className="relative min-h-0 border-r border-chalk/10 bg-room-950">
          {/* A pick selects a student (dot or death mark); empty map closes the file. */}
          <IslandView
            getState={getState}
            onScene={onScene}
            labelFor={labelFor}
            onPick={(p) => selectStudent(p ? (p.id as StudentId) : null)}
            fit={{ padX: 80, padY: 100 }}
            keys
            boot={phase !== "opening" && !bootSkipped}
            legendModels={legendModels}
            captionTop={
              <div className="flex w-full items-center justify-between gap-4 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">
                <span className="min-w-0 truncate">{t("game.chartTitle")}</span>
                {!lab && <span className="tnum">{t("game.chartScale")}</span>}
              </div>
            }
            captionBottom={
              <div className="flex w-full items-center justify-between gap-4 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">
                <span className="min-w-0 truncate">{t("game.classified")}</span>
                {ended ? (
                  <span className="text-chalk-dim">{t("game.recordingEnded")}</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-chalk-dim">
                    {t("game.live")} <span className="on-air-dot inline-block h-[6px] w-[6px] rounded-full bg-program" aria-hidden /> {t("game.rec")}
                  </span>
                )}
              </div>
            }
            overlay={
              // LAB keeps the map live but quiet: no PA band or toast slips over a third-width chart (prototype #lab).
              lab ? null : (
              <>
                <div className="absolute inset-x-0 top-0 z-20">
                  <PABanner a={paVisible !== null && announcement?.id === paVisible ? announcement : null} closing={ended} />
                </div>
                {!photo && (
                  <div className={toastAlign === "left" ? "absolute bottom-10 left-3 z-20 w-[360px] max-w-[calc(100%-24px)]" : "absolute bottom-10 right-3 z-20 w-[360px] max-w-[calc(100%-24px)]"}>
                    <Toasts toasts={allToasts} align={toastAlign} />
                  </div>
                )}
              </>
              )
            }
          />
          {ended && reviewing && (
            <div className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2">
              <button
                type="button"
                onClick={() => useGame.setState({ reviewing: false, selectedId: null })}
                className="flex h-9 items-center gap-2 bg-chalk px-4 font-display text-[12px] font-semibold uppercase tracking-[0.18em] text-room-900 shadow-[0_10px_24px_-10px_rgba(0,0,0,0.9)] hover:bg-paper"
              >
                {t("game.showResults")}
              </button>
            </div>
          )}
          {photo && (
            <div className="pointer-events-none absolute bottom-3 right-4 font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">{t("game.photoMode")}</div>
          )}
          {!sceneReady && <LoadingScreen label={t("loading.plotting")} progress={0.6} />}
        </section>
        {/* Right: Program Log (GAME) or the lab panel (LAB), with the selected student's file over either */}
        {!photo && (
          <section className="relative min-h-0">
            <RightPanel mode={mode} />
          </section>
        )}
      </div>
      )}

      <AnimatePresence>
        {phase === "ended" && stats && !reviewing && (
          <EndScreen
            key="end"
            winner={winner}
            students={students}
            stats={stats}
            settings={settings}
            nameOf={nameOf}
            onRerun={() => rerun(settings)}
            onSelect={(id) => useGame.setState({ reviewing: true, selectedId: id })}
            onReview={() => useGame.setState({ reviewing: true })}
            onNew={leaveMatch}
          />
        )}
      </AnimatePresence>
      {devOpen && <DevConsole />}
      {stop && (
        <StopDialog
          state={stop}
          onKeep={() => setStop(null)}
          onConfirm={async () => {
            setStop("saving");
            setStop(await stopAndSave());
          }}
          onNew={() => {
            setStop(null);
            leaveMatch();
          }}
          onHome={() => {
            leaveMatch();
            router.push("/");
          }}
        />
      )}
    </div>
  );
}
