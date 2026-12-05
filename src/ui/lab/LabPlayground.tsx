"use client";

// /playground states of the lab panel, from the lab fixture (a bot session
// whose turns are labelled as model-decided; src/lab/metrics/fixture.ts):
// empty (no model turns yet, and bots only), live mid-match on two islands,
// ended (findings, fingerprint, matrices), the Models tab, low data quality and
// a single-model match, the Characters tab and the character file (two islands
// side by side, one island, live), Relationships, Conversations and the
// Archive tab (a demo history: two fixture sessions and a stopped one; the
// comparison open; same character, different model; the Global archive), the
// replay gate and banner, and the public archive page (/archive) with demo
// responses built by the archive's own summary and aggregation. Built after
// mount: the fixture runs full matches.

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { ROSTER_BY_ID, displayName } from "@/config/roster";
import { useT } from "@/i18n";
import { LAB_FIXTURE_SEED, fixtureEvents } from "@/lab/fixture";
import { computeLabMetrics } from "@/lab/metrics";
import { fixtureSession } from "@/lab/metrics/fixture";
import { labFromEvents } from "@/lab/selectors";
import { sessionQuality } from "@/archive/format";
import type { SessionSummary } from "@/archive/local";
import { SESSION_FORMAT, SESSION_SCHEMA_VERSION, type ArchiveSession } from "@/archive/schema";
import { analyse, type DeviceState } from "../archive/device";
import type { ReplaySource } from "../archive/replay";
import { ReplayBanner } from "../archive/ReplayBanner";
import { GateCard, type GateState } from "../archive/ReplayGate";
import { ArchivePage, type ArchivePageDemo } from "../archive/ArchivePage";
import { demoArchive, type DemoArchive } from "../archive/demo";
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
  archive?: ComponentProps<typeof LabPanel>["archiveDemo"];
}

/** Every 3rd model turn becomes a backup fallback: data quality falls below 85%. */
const degrade = (events: readonly GameEvent[]): GameEvent[] => {
  let k = 0;
  return events.map((e) => (e.type === "decision" && e.outcome === "ok" && ++k % 3 === 0 ? { ...e, outcome: "fallback_timeout", detail: "playground fallback" } : e));
};

function buildFrames(): { frames: Frame[]; archive: DemoArchive } {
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
  const two = asSession(s.seed, s.models, s.islands);
  const { device, one } = demoDevice(two);
  const third = fixtureSession("LAB-FIXTURE-3", [MODELS[0], MODELS[1]], 1);
  // Three sessions share Haiku and Sonnet (a pair comparison shows); Opus has one (pending pairs). The last one is self-reported.
  const archive = demoArchive([
    { id: "demo-a", session: two, createdAt: "2026-12-05T18:20:00.000Z", replayVerified: true },
    { id: "demo-b", session: one, createdAt: "2026-12-05T17:05:00.000Z", replayVerified: true },
    { id: "demo-c", session: asSession(third.seed, third.models, third.islands), createdAt: "2026-12-05T15:48:00.000Z", replayVerified: true },
    { id: "demo-d", session: { ...one, seed: "LAB-FIXTURE-7B" }, createdAt: "2026-12-04T23:10:00.000Z", replayVerified: false },
  ]);
  const global = { items: archive.list.items, agg: archive.agg };
  const frames: Frame[] = [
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
    { label: "Archive · This device (two fixture sessions and a stopped one; one unreadable)", data: ended, tab: "archive", archive: { state: device } },
    { label: "Archive · two sessions compared; same character, different model", data: ended, tab: "archive", archive: { state: device, picked: device.rows.slice(0, 2).map((r) => r.id) } },
    { label: "Archive · This device, empty", data: ended, tab: "archive", archive: { state: { ...device, rows: [], analyses: {} } } },
    { label: "Archive · no history in this browser", data: ended, tab: "archive", archive: { state: { ...device, status: "unavailable" } } },
    { label: "Archive · Global archive (latest sessions, one self-reported; All matches with one pair)", data: ended, tab: "archive", archive: { state: device, scope: "global", global } },
  ];
  return { frames, archive };
}

/** A fixture session as a br-session file. */
function asSession(seed: string, models: string[], islands: { assignment: Record<StudentId, string>; events: GameEvent[] }[], complete = true): ArchiveSession {
  return { format: SESSION_FORMAT, schemaVersion: SESSION_SCHEMA_VERSION, seed, config: { models, profileVersion: null }, islands, complete, createdAt: "2026-12-05T18:20:00.000Z" };
}

function summaryOf(id: string, s: ArchiveSession, archive: SessionSummary["archive"], imported = false): SessionSummary {
  return {
    id,
    savedAt: Date.parse(s.createdAt!),
    createdAt: s.createdAt!,
    seed: s.seed,
    models: s.config.models,
    islandCount: s.islands.length,
    complete: s.complete !== false,
    durationsMs: s.islands.map((i) => i.events.at(-1)?.t ?? 0),
    winners: s.islands.map((i) => {
      const end = i.events.at(-1);
      return end?.type === "match_end" ? (end.winnerId ?? null) : null;
    }),
    quality: sessionQuality(s),
    archive,
    imported,
  };
}

/** The demo history of the Archive tab. */
function demoDevice(two: ArchiveSession): { device: DeviceState; one: ArchiveSession } {
  const other = fixtureSession("LAB-FIXTURE-7", [MODELS[1], MODELS[0]], 1);
  const one = asSession(other.seed, other.models, other.islands);
  const stopped = asSession("LAB-FIXTURE-9", other.models, [{ ...other.islands[0], events: other.islands[0].events.filter((e) => e.t < 5 * 60_000 && e.type !== "match_end") }], false);
  const rows = [
    summaryOf("demo-two", two, { status: "uploaded", archiveId: "demo", at: two.createdAt! }),
    summaryOf("demo-one", one, { status: "pending" }, true),
    summaryOf("demo-stopped", stopped, { status: "local_only" }),
  ];
  return {
    device: {
      status: "ready",
      rows,
      analyses: { "demo-two": analyse(two), "demo-one": analyse(one), "demo-stopped": "error" },
      progress: { done: 3, total: 3 },
    },
    one,
  };
}

export function LabPlayground() {
  const [built, setBuilt] = useState<ReturnType<typeof buildFrames> | null>(null);
  useEffect(() => {
    // Let the page paint first: the fixture runs full bot matches.
    const id = setTimeout(() => setBuilt(buildFrames()), 50);
    return () => clearTimeout(id);
  }, []);
  if (!built) return <p className="font-mono text-[11px] text-chalk-mute">Running the lab fixture ({SEED})…</p>;
  return (
    <div className="flex flex-col gap-10">
      {built.frames.map((f) => (
        <LabFrame key={f.label} label={f.label}>
          <Demo f={f} />
        </LabFrame>
      ))}
      <ReplayStates />
      <ArchivePages archive={built.archive} />
    </div>
  );
}

/** The public archive page (/archive) with demo responses: sessions and All matches, the archive unreachable, an empty archive. */
function ArchivePages({ archive }: { archive: DemoArchive }) {
  const pages: { label: string; demo: ArchivePageDemo }[] = [
    { label: "Public archive · sessions (one self-reported), filter by model, All matches with one pair and pending pairs", demo: { list: { state: "ok", data: archive.list }, agg: { state: "ok", data: archive.agg } } },
    { label: "Public archive · the archive cannot be reached", demo: { list: { state: "error" }, agg: { state: "error" } } },
    {
      label: "Public archive · empty (no session yet)",
      demo: { list: { state: "ok", data: { items: [], next: null } }, agg: { state: "ok", data: { ...archive.agg, sessions: 0, models: [], pairs: [], pendingPairs: [] } } },
    },
  ];
  return (
    <>
      {pages.map((p) => (
        <LabFrame key={p.label} label={p.label}>
          <div className="h-[900px] w-[1280px]">
            <ArchivePage demo={p.demo} />
          </div>
        </LabFrame>
      ))}
    </>
  );
}

/** The replay gate's steps and the replay banner. */
function ReplayStates() {
  const t = useT();
  const [source] = useState<ReplaySource>(() => {
    const s = fixtureSession("LAB-FIXTURE-7", [MODELS[1], MODELS[0]], 1);
    return { origin: "archive", id: "demo", session: asSession(s.seed, s.models, s.islands), engineVersion: 0, replayVerified: false };
  });
  const states: { label: string; state: GateState }[] = [
    { label: "Replay gate · loading", state: { step: "loading" } },
    { label: "Replay gate · recorded on an older engine (archive session, models as stated by the uploader)", state: { step: "older", source } },
    { label: "Replay gate · checking the record event by event", state: { step: "checking", source, share: 0.42 } },
    { label: "Replay gate · the record does not reproduce", state: { step: "diverged", source, d: { island: 1, index: 4182, t: 431_000, reason: "event differs" } } },
    { label: "Replay gate · session not found", state: { step: "missing" } },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-8">
        {states.map((x) => (
          <LabFrame key={x.label} label={x.label}>
            <GateCard state={x.state} onBack={() => {}} backLabel={t("replay.backArchive")} onReplay={() => {}} />
          </LabFrame>
        ))}
      </div>
      <LabFrame label="Replay banner · archive session not verified on replay; device session">
        <div className="flex w-[1000px] flex-col gap-3 bg-room-900 p-4">
          <ReplayBanner source={source} onRestart={() => {}} onBack={() => {}} />
          <ReplayBanner source={{ ...source, origin: "device", replayVerified: undefined }} onRestart={() => {}} onBack={() => {}} />
        </div>
      </LabFrame>
    </>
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
        lab={<LabPanel data={f.data} onStudent={setPicked} tab={f.tab} island={f.island} fileId={picked} onCloseFile={() => setPicked(null)} archiveDemo={f.archive} />}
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
