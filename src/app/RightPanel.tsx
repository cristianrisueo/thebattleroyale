"use client";

// Store-bound right panel: the Program Log (GAME) or the lab panel (LAB). A
// selected student opens their live dossier over the log in GAME, and their
// character file over the lab tabs in LAB.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import { uiSound } from "@/audio/director";
import { displayName } from "@/config/roster";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { useT } from "@/i18n";
import { computeLabMetrics } from "@/lab/metrics";
import { LabMatch } from "@/lab/selectors";
import { runtime, useGame } from "@/store/game";
import { currentSession, useSession } from "@/store/session";
import { useReplay } from "@/ui/archive/replay";
import { ReplayBanner } from "@/ui/archive/ReplayBanner";
import { closeReplay, replayBackHref, runReplay } from "@/ui/archive/replayRun";
import { Dossier } from "@/ui/Dossier";
import { AskBar } from "@/ui/lab/AskBar";
import { LabPanel, type IslandFilter, type LabData, type LabTab } from "@/ui/lab/LabPanel";
import { ProgramLog } from "@/ui/ProgramLog";
import { RightSheet } from "@/ui/RightSheet";
import type { SegHandlers } from "@/ui/Segs";

export type RightMode = "game" | "lab";

export function selectStudent(id: string | null) {
  if (id && id !== useGame.getState().selectedId) uiSound.paper();
  useGame.setState(id ? { selectedId: id, reviewing: useGame.getState().phase === "ended" ? true : useGame.getState().reviewing } : { selectedId: null });
}

/** The lab's tab and island filter, kept across GAME / LAB switches and file openings. */
const useLabView = create<{ tab: LabTab; island: IslandFilter }>(() => ({ tab: "overview", island: "all" }));

/**
 * Metrics are a full pass over every island's log (about 0.1 s for a finished
 * two-island session), so while the match runs they are recomputed at most this
 * often, and only when new events arrived; at the end, at once.
 */
const RECOMPUTE_MS = 2000;

/** Every island's event log: both islands of a session, or the single battle. */
function liveIslands(): (readonly GameEvent[])[] | null {
  const s = currentSession();
  if (s) return ([1, 2] as const).map((n) => s.source(n).events);
  const r = runtime.runner;
  return r ? [r.match.events] : null;
}

const NO_DATA: LabData = { metrics: null, events: [], labs: [], ai: false, ended: false };

/** The lab data of the live session, recomputed (throttled) while the panel is open. */
export function useLiveLab(active: boolean): LabData {
  const settings = useGame((s) => s.settings);
  const phase = useGame((s) => s.phase);
  const sessionEnded = useSession((s) => s.session?.ended ?? null);
  const ended = sessionEnded ?? phase === "ended";
  const ai = !!settings?.aiEnabled;
  const [data, setData] = useState<LabData>(NO_DATA);

  useEffect(() => {
    if (!active || !settings) return;
    let seen = -1;
    // One LabMatch per island for the character file, fed incrementally (only new events each pass).
    const labs: LabMatch[] = [];
    const run = () => {
      const islands = liveIslands();
      if (!islands) return;
      const count = islands.reduce((a, e) => a + e.length, 0);
      if (count === seen) return;
      seen = count;
      islands.forEach((ev, i) => {
        const lab = (labs[i] ??= new LabMatch(`lab-ui:island-${i + 1}`));
        for (let k = lab.events; k < ev.length; k++) lab.ingest(ev[k]);
      });
      setData({ metrics: computeLabMetrics({ islands: islands.map((events) => ({ events })) }), events: islands, labs: [...labs], ai, ended });
    };
    run();
    if (ended) return;
    const id = setInterval(run, RECOMPUTE_MS);
    return () => clearInterval(id);
  }, [active, settings, ai, ended]);

  return active ? data : NO_DATA;
}

export function RightPanel({ mode = "game" }: { mode?: RightMode }) {
  const t = useT();
  const settings = useGame((s) => s.settings)!;
  const students = useGame((s) => s.students);
  const selectedId = useGame((s) => s.selectedId);
  const hud = useGame((s) => s.hud);
  const zones = useGame((s) => s.zones);
  const phase = useGame((s) => s.phase);
  const version = useGame((s) => s.logVersion);
  const sessionView = useSession((s) => (s.session ? s.session.primary : null));
  const runner = runtime.runner;
  const lab = mode === "lab";
  const labData = useLiveLab(lab);
  const labTab = useLabView((s) => s.tab);
  const labIsland = useLabView((s) => s.island);
  const replay = useReplay((s) => s.source);
  const router = useRouter();

  // A new match starts on the Overview, both islands.
  useEffect(() => useLabView.setState({ tab: "overview", island: "all" }), [settings]);

  const nameOf = useCallback((id: string) => displayName(id), []);
  const h = useMemo<SegHandlers>(
    () => ({
      nameOf,
      onSelect: (id) => selectStudent(id),
      onSector: (sector) => runtime.runner?.highlightSector(sector),
    }),
    [nameOf],
  );
  const onStudent = useCallback((id: StudentId) => selectStudent(id), []);
  const selected = useMemo(() => students.find((s) => s.id === selectedId) ?? null, [students, selectedId]);
  if (!runner) return null;
  const log = runner.log;
  const ai = settings.aiEnabled && settings.model && settings.effort ? { model: settings.model, effort: settings.effort } : null;
  const fileNo = selected ? `${selected.gender === "boy" ? "B" : "G"}-${String(selected.number).padStart(2, "0")}` : "";
  const fileLabel = selected
    ? t("sheet.studentFile", { no: fileNo })
    : lab
      ? t("sheet.labFile")
      : t("sheet.logFile");

  return (
    <RightSheet
      fileLabel={fileLabel}
      banner={
        replay ? (
          <ReplayBanner
            source={replay}
            onRestart={() => runReplay(replay, true)}
            onBack={() => {
              const href = replayBackHref(replay);
              closeReplay();
              router.push(href);
            }}
          />
        ) : null
      }
      dossierKey={lab ? null : (selected?.id ?? null)}
      log={
        <ProgramLog
          key={runner.id}
          log={log}
          version={version}
          remaining={hud?.remaining ?? 42}
          total={hud?.total ?? 42}
          activeZones={zones.filter((z) => z.state === "active").length}
          worldClockLabel={hud?.worldClock ?? "DAY 1 · 18:00"}
          ended={phase === "ended"}
          h={h}
          island={sessionView ?? undefined}
        />
      }
      lab={
        lab ? (
          <LabPanel
            data={labData}
            onStudent={onStudent}
            tab={labTab}
            onTab={(tab) => useLabView.setState({ tab })}
            island={labIsland}
            onIsland={(island) => useLabView.setState({ island })}
            fileId={(selectedId as StudentId | null) ?? null}
            onCloseFile={() => selectStudent(null)}
            footer={
              // Ask the lab (BRLAB-19): knows the tab, the open file and the island filter; evidence opens files and tabs.
              <AskBar
                data={labData}
                tab={labTab}
                studentId={(selectedId as StudentId | null) ?? null}
                island={labIsland}
                onStudent={onStudent}
                onTab={(tab) => {
                  selectStudent(null);
                  useLabView.setState({ tab });
                }}
              />
            }
          />
        ) : null
      }
      dossier={
        selected && !lab ? (
          <Dossier
            s={selected}
            activity={log.activity.get(selected.id) ?? []}
            ai={ai}
            aiStats={ai ? log.ai.get(selected.id) ?? null : null}
            h={h}
            onClose={() => selectStudent(null)}
          />
        ) : null
      }
    />
  );
}
