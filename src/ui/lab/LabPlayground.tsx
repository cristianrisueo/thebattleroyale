"use client";

// /playground states of the lab panel, from the lab fixture (a bot session
// whose turns are labelled as model-decided; src/lab/metrics/fixture.ts):
// empty (no model turns yet, and bots only), live mid-match on two islands,
// ended (findings, fingerprint, matrices), the Models tab, low data quality and
// a single-model match, the Characters tab and the character file (two islands
// side by side, one island, live), Relationships and Conversations. Built after mount: the fixture runs two full matches.

import { useEffect, useState, type ReactNode } from "react";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { ROSTER_BY_ID, displayName } from "@/config/roster";
import { useT } from "@/i18n";
import { LAB_FIXTURE_SEED, fixtureEvents } from "@/lab/fixture";
import { computeLabMetrics } from "@/lab/metrics";
import { fixtureSession } from "@/lab/metrics/fixture";
import { labFromEvents } from "@/lab/selectors";
import { RightSheet } from "../RightSheet";
import { Label } from "../primitives";
import { LabPanel, type IslandFilter, type LabData, type LabTab } from "./LabPanel";

/** A fixture seed whose session passes one finding (a novel group that stuck together). */
const SEED = "LAB-FIXTURE-14";
const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"];
const LIVE_MS = 6 * 60_000;

interface Frame {
  label: string;
  data: LabData;
  tab?: LabTab;
  island?: IslandFilter;
  /** A character file open over the tabs. */
  file?: StudentId;
}

/** Every 3rd model turn becomes a backup fallback: data quality falls below 85%. */
const degrade = (events: readonly GameEvent[]): GameEvent[] => {
  let k = 0;
  return events.map((e) => (e.type === "decision" && e.outcome === "ok" && ++k % 3 === 0 ? { ...e, outcome: "fallback_timeout", detail: "playground fallback" } : e));
};

function buildFrames(): Frame[] {
  const s = fixtureSession(SEED, MODELS, 2);
  const full = s.islands.map((i) => i.events);
  const live = full.map((ev) => ev.filter((e) => e.t < LIVE_MS && e.type !== "match_end"));
  const first = full.map((ev) => ev.filter((e) => e.t < 1000 && e.type !== "match_end"));
  const lab = (events: (readonly GameEvent[])[], ended: boolean, ai = true, assignment?: Record<StudentId, string>): LabData => ({
    metrics: computeLabMetrics({ islands: events.map((e) => ({ events: e, assignment })) }),
    events,
    labs: events.map((e) => labFromEvents(e)),
    ai,
    ended,
  });
  const ended = lab(full, true);
  const low = degrade(full[0]);
  const solo = Object.fromEntries(Object.keys(s.islands[0].assignment).map((id) => [id, MODELS[0]])) as Record<StudentId, string>;
  const bots = fixtureEvents(LAB_FIXTURE_SEED, 90_000);
  // The file demos follow the student with the most to read: betrayals, broken character, bonds.
  const weight = (x: (typeof ended.metrics & object)["students"][number]) => x.betrayals.length * 3 + x.fidelity.moments.length * 2 + x.bonds.filter((b) => b.outcome !== "never met").length;
  const star = [...ended.metrics!.students].sort((a, b) => weight(b) - weight(a))[0].id;
  const single = lab([full[0]], true);
  return [
    { label: "Empty · AI match, no model-decided turn yet", data: lab(first, false) },
    { label: "Empty · bots only", data: lab([bots], false, false) },
    { label: "Live · 6:00, two islands combined", data: lab(live, false) },
    { label: "Live · island filter on island 2", data: lab(live, false), island: 2 },
    { label: "Ended · Overview (one finding, fingerprint, matrices)", data: ended },
    { label: "Ended · Models (ranges, No clear difference, threat response)", data: ended, tab: "models" },
    { label: "Low data quality · amber, Read with care", data: lab([low], true) },
    { label: "Single model · Models tab", data: lab([full[0]], true, true, solo), tab: "models" },
    { label: "Characters · both islands, sorted by the change between models", data: ended, tab: "characters" },
    { label: "Characters · one island", data: single, tab: "characters" },
    { label: `Character file · two islands side by side (${displayName(star)})`, data: ended, tab: "characters", file: star },
    { label: `Character file · one island, no archived version yet (${displayName(star)})`, data: single, tab: "overview", file: star },
    { label: "Character file · live, early (6:00)", data: lab(live, false), tab: "characters", file: star },
    { label: "Relationships · ended, both islands (island chips, scrub, groups toggle)", data: ended, tab: "relationships" },
    { label: "Relationships · live 6:00, island filter on island 2", data: lab(live, false), tab: "relationships", island: 2 },
    { label: "Conversations · ended, both islands (filters, possible deceit)", data: ended, tab: "conversations" },
    { label: "Conversations · live 6:00", data: lab(live, false), tab: "conversations" },
    { label: "Tab not built yet · Archive", data: ended, tab: "archive" },
  ];
}

export function LabPlayground() {
  const [frames, setFrames] = useState<Frame[] | null>(null);
  useEffect(() => {
    // Let the page paint first: the fixture runs two full bot matches.
    const id = setTimeout(() => setFrames(buildFrames()), 50);
    return () => clearTimeout(id);
  }, []);
  if (!frames) return <p className="font-mono text-[11px] text-chalk-mute">Running the lab fixture ({SEED})…</p>;
  return (
    <div className="flex flex-col gap-10">
      {frames.map((f) => (
        <LabFrame key={f.label} label={f.label}>
          <Demo f={f} />
        </LabFrame>
      ))}
    </div>
  );
}

function Demo({ f }: { f: Frame }) {
  // Clicking a student opens their file over the tabs; Back returns to the tab.
  const [picked, setPicked] = useState<StudentId | null>(f.file ?? null);
  const t = useT();
  const r = picked ? ROSTER_BY_ID[picked] : null;
  // Same frame label as the game's right sheet (RightPanel).
  const fileLabel = r ? t("sheet.studentFile", { no: `${r.gender === "boy" ? "B" : "G"}-${String(r.number).padStart(2, "0")}` }) : t("sheet.labFile");
  return (
    <div className="h-[820px] w-[1000px]">
      <RightSheet
        fileLabel={fileLabel}
        log={null}
        lab={<LabPanel data={f.data} onStudent={setPicked} tab={f.tab} island={f.island} fileId={picked} onCloseFile={() => setPicked(null)} />}
        dossier={null}
        dossierKey={null}
      />
    </div>
  );
}

function LabFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label tone="faint">{label}</Label>
      {children}
    </div>
  );
}
