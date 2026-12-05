"use client";

// The game screen: pre-game (the start form over the darkened class), opening
// memo, in-game layout (top bar · island left · lab right), end screen.

import { AnimatePresence, MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { attachDirector } from "@/audio/director";
import { audio } from "@/audio/engine";
import { formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import { displayName } from "@/config/roster";
import { useLang, useT } from "@/i18n";
import type { ProviderKeys } from "@/agents/keys";
import type { StudentId } from "@/engine/types";
import { buildSession } from "@/archive/format";
import { historyAvailable, saveSession } from "@/archive/local";
import { installArchiveUploader, useArchiveUpload, type ArchiveUploadState } from "@/archive/upload";
import { findingText, findingsOf } from "@/lab/findings";
import { IslandView, type LegendModel, type PickLabel } from "@/render/IslandView";
import { assignModelSlots, type ModelSlot } from "@/render/modelShapes";
import type { IslandScene, SceneState } from "@/render/scene";
import { matchModels, runtime, studentViewsOf, useGame } from "@/store/game";
import { currentSession, liveSessionInput, startSession, useSession, type Session } from "@/store/session";
import { useUi } from "@/store/ui";
import type { MatchSettings } from "@/store/view";
import { SessionEnd, type ArchiveLine, type EndIsland } from "@/ui/EndScreen";
import { loadArchiveSource, loadDeviceSource, parseReplayParam, useReplay } from "@/ui/archive/replay";
import { ReplayGate } from "@/ui/archive/ReplayGate";
import { closeReplay, replayBackHref, runReplay } from "@/ui/archive/replayRun";
import { PABanner, Toasts } from "@/ui/Feed";
import { LoadingScreen, OpeningSequence, openingSessionOf } from "@/ui/Opening";
import { SetupScreen } from "@/ui/setup/SetupScreen";
import { BothView, type BothSelection } from "@/ui/BothView";
import { StopDialog, type StopOutcome, type StopState } from "@/ui/StopDialog";
import { TopBar, type ScreenMode, type TopBarIslands } from "@/ui/TopBar";
import { DevConsole } from "./DevConsole";
import { RightPanel, selectStudent, useLiveLab } from "./RightPanel";

const PA_VISIBLE_MS = 9000;

export default function Game() {
  const t = useT();
  const phase = useGame((s) => s.phase);
  const settings = useGame((s) => s.settings);
  const router = useRouter();
  // "/?play&replay=local:<id>" or "archive:<id>": replay an archived session, read only.
  const replayParam = useSearchParams().get("replay");
  const replayReq = useMemo(() => parseReplayParam(replayParam), [replayParam]);

  // Sound: observe the game for the life of the page.
  useEffect(() => attachDirector(), []);

  // Archive: save finished sessions on this device and upload them (src/archive/upload.ts; never a replay).
  useEffect(() => installArchiveUploader(), []);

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
      // A two-island session played by bots (3 or 4 model ids, no keys): the Both view and the end screen without spending.
      botSession: (models: string[], seed = "SHOTS-S") => begin({ seed, aiEnabled: false, model: null, effort: null, models, spendCapUsd: 0, estimate: null }),
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <main className="relative h-full w-full overflow-hidden bg-room-900">
      {phase === "pregame" && replayReq && (
        <ReplayGate
          key={replayParam}
          load={() => (replayReq.origin === "device" ? loadDeviceSource(replayReq.id) : loadArchiveSource(replayReq.id))}
          onStart={(source) => runReplay(source)}
          onBack={() => router.push(replayReq.origin === "archive" ? "/archive" : "/?play")}
          backLabel={replayReq.origin === "archive" ? t("replay.backArchive") : t("replay.newSession")}
        />
      )}
      {phase === "pregame" && !replayReq && (
        <SetupScreen
          onBegin={(s, keys) => {
            audio.unlock();
            begin(s, keys);
          }}
        />
      )}
      {phase !== "pregame" && settings && <InGame />}
      <AnimatePresence>
        {phase === "opening" && settings && (
          <OpeningSequence
            key="opening"
            session={openingSessionOf(matchModels(settings))}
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
 * islands in parallel with 3 or 4. AI sessions get the player's keys (one per
 * provider), in memory only.
 */
function begin(settings: MatchSettings, keys?: ProviderKeys) {
  startSession(settings, { keys: settings.aiEnabled ? keys : undefined });
}

/** Leave the match for the start form (or the landing page): stop every island and reset the store. */
function leaveMatch() {
  useReplay.setState({ source: null });
  runtime.runner?.stop();
  currentSession()?.stop();
  runtime.runner = null;
  useGame.setState({ phase: "pregame", settings: null, hud: null, students: [], zones: [], stats: null, winnerId: null, reviewing: false, selectedId: null });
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

/** Each island's outcome for the end screen: its survivor and the model that played them. */
function endIslands(): EndIsland[] {
  const s = currentSession();
  const matches = s ? ([1, 2] as const).map((n) => [n, s.runner(n).match] as const) : runtime.runner ? ([[1, runtime.runner.match]] as const) : [];
  return matches.map(([island, m]) => {
    const id = m.winnerId;
    return { island, winner: id ? (studentViewsOf(m).find((x) => x.id === id) ?? null) : null, model: id ? m.modelOf(id) : null };
  });
}

/** Turns decided across the session (every island), and its cost. */
function sessionTotals(fallbackCost: number): { decisions: number; costUsd: number } {
  const s = currentSession();
  const logs = s ? ([1, 2] as const).map((n) => s.source(n).events) : runtime.runner ? [runtime.runner.match.events] : [];
  const decisions = logs.reduce((a, ev) => a + ev.reduce((k, e) => k + (e.type === "decision" ? 1 : 0), 0), 0);
  return { decisions, costUsd: s ? s.totalCost() : fallbackCost };
}

const ARCHIVE_LINE: Record<ArchiveUploadState["status"], ArchiveLine> = { idle: "uploading", uploading: "uploading", added: "added", retry: "retry", rejected: "rejected", skipped: "bots" };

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

  // The end screen: what the session left (both islands), its social finding and the archive outcome.
  const lang = useLang((s) => s.lang);
  const upload = useArchiveUpload();
  const [stopSnap, setStopSnap] = useState<{ durationMs: number; decisions: number; costUsd: number } | null>(null);
  const endOpen = phase === "ended" && !reviewing && (!!stats || stop === "saved");
  const endLab = useLiveLab(endOpen && !!stats && settings.aiEnabled);
  const endData = useMemo(() => {
    if (!endOpen || !stats) return null;
    const m = endLab.metrics;
    const f = m ? findingsOf(m).findings[0] : undefined;
    return {
      islands: endIslands(),
      ...sessionTotals(stats.costUsd),
      qualityPct: m && m.quality.decisions > 0 ? m.quality.share * 100 : null,
      finding: f ? findingText(f, lang) : null,
    };
  }, [endOpen, stats, endLab.metrics, lang]);
  const endModels = useMemo(() => [...slots].sort((a, b) => a[1] - b[1]).map(([id]) => id), [slots]);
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
  // A replay opens on the lab (the full record).
  const replay = useReplay((s) => s.source);
  useEffect(() => setMode(useReplay.getState().source ? "lab" : "game"), [settings]);
  const lab = mode === "lab";

  const photo = useUi((s) => s.photoMode);
  const bootSkipped = useUi((s) => s.bootSkipped);
  const ended = phase === "ended";

  // The PA band and the toasts of the primary island (the store follows it): over its map, in one island or in Both.
  const feed = (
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
  );

  return (
    <div className="flex h-full flex-col">
      {hud && (!photo || both) && (
        <TopBar hud={hud} aiEnabled={settings.aiEnabled} departingName={departingName} islands={islands} mode={mode} onMode={setMode} onStop={replay ? undefined : () => setStop("confirm")} stopped={stopped} />
      )}
      {both ? (
        <div className="min-h-0 flex-1">
          <BothView
            islands={([1, 2] as const).map((island) => ({ island, alive: aliveOn(island), legendModels, ...bothIslands[island] }))}
            selection={bothSelection}
            onPick={(id) => selectStudent(id)}
            onOpen={(island) => currentSession()?.setView(island)}
            onClear={() => selectStudent(null)}
            overlay={(island) => (island === session?.primary ? feed : null)}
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
            // LAB keeps the map live but quiet: no PA band or toast slips over a third-width chart (prototype #lab).
            overlay={lab ? null : feed}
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
        {endOpen && (stopSnap || endData) && (
          <SessionEnd
            key="end"
            stopped={stop === "saved"}
            islands={endData?.islands ?? []}
            models={settings.aiEnabled ? endModels : []}
            durationMs={stop === "saved" && stopSnap ? stopSnap.durationMs : (stats?.durationMs ?? 0)}
            decisions={stop === "saved" && stopSnap ? stopSnap.decisions : (endData?.decisions ?? 0)}
            qualityPct={endData?.qualityPct ?? null}
            costUsd={stop === "saved" && stopSnap ? stopSnap.costUsd : (endData?.costUsd ?? 0)}
            estimate={settings.estimate ?? stats?.estimate ?? null}
            finding={endData?.finding ?? null}
            archive={stop === "saved" ? "stopped" : replay ? "replay" : !settings.aiEnabled ? "bots" : ARCHIVE_LINE[upload.status]}
            onOpenLab={() => {
              setMode("lab");
              useGame.setState({ reviewing: true });
            }}
            onNew={
              replay
                ? () => {
                    const back = replayBackHref(replay);
                    closeReplay();
                    router.push(back);
                  }
                : () => {
                    setStop(null);
                    leaveMatch();
                  }
            }
            onSelect={(id) => useGame.setState({ reviewing: true, selectedId: id })}
            onReview={() => useGame.setState({ reviewing: true })}
          />
        )}
      </AnimatePresence>
      {devOpen && <DevConsole />}
      {stop && stop !== "saved" && (
        <StopDialog
          state={stop}
          onKeep={() => setStop(null)}
          onConfirm={async () => {
            setStopSnap({ durationMs: hud?.matchMs ?? 0, ...sessionTotals(useGame.getState().stats?.costUsd ?? 0) });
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
