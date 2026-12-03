"use client";

// Store-bound right panel: Program Log, or the selected student's live dossier.

import { useCallback, useMemo } from "react";
import { displayName } from "@/config/roster";
import { runtime, useGame } from "@/store/game";
import { Dossier } from "@/ui/Dossier";
import { ProgramLog } from "@/ui/ProgramLog";
import { RightSheet } from "@/ui/RightSheet";
import type { SegHandlers } from "@/ui/Segs";

export function selectStudent(id: string | null) {
  useGame.setState(id ? { selectedId: id, reviewing: useGame.getState().phase === "ended" ? true : useGame.getState().reviewing } : { selectedId: null });
}

export function RightPanel() {
  const settings = useGame((s) => s.settings)!;
  const students = useGame((s) => s.students);
  const selectedId = useGame((s) => s.selectedId);
  const hud = useGame((s) => s.hud);
  const zones = useGame((s) => s.zones);
  const phase = useGame((s) => s.phase);
  const version = useGame((s) => s.logVersion);
  const runner = runtime.runner;

  const nameOf = useCallback((id: string) => displayName(id, settings.namesMode), [settings.namesMode]);
  const h = useMemo<SegHandlers>(
    () => ({
      nameOf,
      onSelect: (id) => selectStudent(id),
      onSector: (sector) => runtime.runner?.highlightSector(sector),
    }),
    [nameOf],
  );
  const selected = useMemo(() => students.find((s) => s.id === selectedId) ?? null, [students, selectedId]);
  if (!runner) return null;
  const log = runner.log;
  const ai = settings.aiEnabled && settings.model && settings.effort ? { model: settings.model, effort: settings.effort } : null;
  const fileNo = selected ? `${selected.gender === "boy" ? "B" : "G"}-${String(selected.number).padStart(2, "0")}` : "";

  return (
    <RightSheet
      fileLabel={selected ? `Doc 1997-B / student file ${fileNo}` : `Doc 1997-B / ${settings.namesMode === "anonymized" ? "exercise" : "program"} log`}
      dossierKey={selected?.id ?? null}
      log={
        <ProgramLog
          key={runner.id}
          log={log}
          version={version}
          remaining={hud?.remaining ?? 42}
          total={hud?.total ?? 42}
          activeZones={zones.filter((z) => z.state === "active").length}
          worldClockLabel={hud?.worldClock ?? "DAY 1 · 18:00"}
          namesMode={settings.namesMode}
          ended={phase === "ended"}
          h={h}
        />
      }
      dossier={
        selected ? (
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
