"use client";

// The game screen: pre-game (class photo wall + authorization form), opening
// memo, in-game layout (top bar · island left · lab right), end screen.

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { attachDirector } from "@/audio/director";
import { audio } from "@/audio/engine";
import { formatClock } from "@/config/game";
import { EFFORTS, MODELS } from "@/config/models";
import { ROSTER, displayName } from "@/config/roster";
import { getT, useT } from "@/i18n";
import { randomSeed } from "@/engine/rng";
import { rewriteAnnouncement } from "@/agents/announcer";
import { makeClient } from "@/agents/client";
import { LLMController } from "@/agents/controller";
import { estimateMatch } from "@/agents/cost";
import { loadKey, saveKey, verifyKey } from "@/agents/keys";
import type { Effort, StudentId } from "@/engine/types";
import { IslandView, type PickLabel } from "@/render/IslandView";
import type { IslandScene } from "@/render/scene";
import { runtime, startMatch, useGame } from "@/store/game";
import { useUi } from "@/store/ui";
import type { MatchSettings } from "@/store/view";
import { ConfigPanel, type KeyStatus } from "@/ui/ConfigPanel";
import { EndScreen } from "@/ui/EndScreen";
import { PABanner, Toasts } from "@/ui/Feed";
import { IdCard } from "@/ui/IdCard";
import { LangSwitch } from "@/ui/LangSwitch";
import { LoadingScreen, OpeningSequence } from "@/ui/Opening";
import { TopBar } from "@/ui/TopBar";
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

/** Start an AI match: browser SDK client, LLM controller, fact-checked announcer. */
function beginAI(settings: MatchSettings, apiKey: string) {
  const client = makeClient(apiKey, true);
  const controller = new LLMController({
    client,
    model: settings.model!,
    effort: settings.effort!,
    spendCapUsd: settings.spendCapUsd,
    runner: () => runtime.runner,
  });
  const runner = startMatch(settings, controller);
  runner.onStop = () => controller.stop();
  runner.announcer = async (e) => {
    const m = runner.match;
    const at = /at (\d+:\d{2})/.exec(e.text)?.[1] ?? null;
    const res = await rewriteAnnouncement(client, {
      dead: e.dead,
      sectors: e.sectors,
      atLabel: at,
      remaining: m.aliveCount(),
      final: m.ended,
      winner: m.ended ? m.winnerId : null,
      template: e.text,
    });
    runner.addUsage(res.usage, res.costUsd);
    return res.text;
  };
  sessionKey.current = apiKey;
}

/** The key of the current AI match, kept in memory for RERUN SAME SEED. */
const sessionKey: { current: string } = { current: "" };

function rerun(settings: MatchSettings) {
  if (settings.aiEnabled && sessionKey.current) beginAI(settings, sessionKey.current);
  else startMatch({ ...settings, aiEnabled: false, model: null, effort: null });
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

  const begin = () => {
    audio.unlock();
    const settings = settingsFor(true);
    beginAI(settings, apiKey.trim());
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
            onBegin={begin}
            onWatch={() => {
              audio.unlock();
              startMatch(settingsFor(false));
            }}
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

  const [sceneReady, setSceneReady] = useState(false);
  const getState = useCallback(() => runtime.runner?.sceneState(useGame.getState().selectedId) ?? null, []);
  const onScene = useCallback((scene: IslandScene | null) => {
    if (runtime.runner) runtime.runner.scene = scene;
    setSceneReady(!!scene);
  }, []);
  const labelFor = useCallback(
    (p: { kind: "student" | "death"; id: string }): PickLabel | null => {
      const s = runtime.runner?.match.byId.get(p.id);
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
    else sc?.record(phase === "ended");
  }, [phase, reviewing, sceneReady]);

  const photo = useUi((s) => s.photoMode);
  const bootSkipped = useUi((s) => s.bootSkipped);
  const ended = phase === "ended";

  return (
    <div className="flex h-full flex-col">
      {hud && !photo && <TopBar hud={hud} model={settings.model} effort={settings.effort} aiEnabled={settings.aiEnabled} spendCap={settings.spendCapUsd} departingName={departingName} />}
      <div className={photo ? "grid min-h-0 flex-1 grid-cols-1" : "grid min-h-0 flex-1 grid-cols-2"}>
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
            captionTop={
              <div className="flex w-full items-center justify-between whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">
                <span>{t("game.chartTitle")}</span>
                <span className="tnum">{t("game.chartScale")}</span>
              </div>
            }
            captionBottom={
              <div className="flex w-full items-center justify-between whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">
                <span>{t("game.classified")}</span>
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
        {/* Right half: Program Log, or the selected student's dossier */}
        {!photo && (
          <section className="relative min-h-0">
            <RightPanel />
          </section>
        )}
      </div>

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
            onNew={() => {
              runtime.runner?.stop();
              runtime.runner = null;
              useGame.setState({ phase: "pregame", settings: null, hud: null, students: [], zones: [], stats: null, winnerId: null, reviewing: false });
            }}
          />
        )}
      </AnimatePresence>
      {devOpen && <DevConsole />}
    </div>
  );
}
