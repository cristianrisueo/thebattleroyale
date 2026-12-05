"use client";

// Archive tab: "What patterns repeat across matches?" (LAB-SPEC, Lab screens;
// Global archive and history). Two scopes. This device: the browser's history,
// each session with its seed, models, cost and main finding, a replay, export
// and import as JSON, a comparison of two sessions and "same character,
// different model". Global archive: every player's finished sessions.
// Every number comes from lab-data (src/ui/archive/device.ts runs it once per
// session); this tab only lays them out.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatClock } from "@/config/game";
import { ROSTER, displayName } from "@/config/roster";
import type { SessionSummary } from "@/archive/local";
import type { StudentId } from "@/engine/types";
import { useLang, useT, type TKey } from "@/i18n";
import { findingText } from "@/lab/findings";
import { aggregateArchive } from "@/archive/aggregate";
import { PROFILE_VERSION } from "@/config/profiles";
import { METRICS_VERSION, type Stat, type StudentMetrics } from "@/lab/metrics";
import { AllMatches } from "../archive/AllMatches";
import { verdictOf, verdictText } from "@/lab/verdict";
import { assignModelSlots, type ModelSlot } from "@/render/modelShapes";
import { exportAll, exportOne, importSessions, refreshDevice, useDevice, type Analysis, type DeviceState } from "../archive/device";
import { replayHref } from "../archive/replay";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";
import { modelLabel } from "./LabPanel";
import { METRIC_SCALE, MetricName, formatMetric, type LabMetricKey } from "./MetricTip";
import { ArchiveGlobal, type GlobalDemo } from "./ArchiveGlobal";
import { Chip } from "./Relationships";
import { NameButton, Quiet } from "./file/shared";

type Scope = "device" | "global";

/** The metrics a two-session comparison lines up, per model. */
const COMPARE_METRICS: LabMetricKey[] = ["inCharacter", "betrayalRate", "loyalty", "trust", "honesty", "openness"];

export function Archive({
  onStudent,
  demo,
}: {
  onStudent: (id: StudentId) => void;
  /** Playground: show this history (and this archive) instead of the browser's, and never read IndexedDB or the API. */
  demo?: { state: DeviceState; picked?: string[]; scope?: Scope; global?: GlobalDemo };
}) {
  const t = useT();
  const [scope, setScope] = useState<Scope>(demo?.scope ?? "device");
  return (
    <div className="flex flex-col">
      <div role="group" aria-label={t("labArchive.scope")} className="flex gap-1">
        <Chip on={scope === "device"} onClick={() => setScope("device")}>
          {t("labArchive.device")}
        </Chip>
        <Chip on={scope === "global"} onClick={() => setScope("global")}>
          {t("labArchive.global")}
        </Chip>
      </div>
      {scope === "device" ? <Device onStudent={onStudent} demo={demo} /> : <ArchiveGlobal demo={demo?.global} />}
    </div>
  );
}

// ───────── This device ─────────

function Device({ onStudent, demo }: { onStudent: (id: StudentId) => void; demo?: { state: DeviceState; picked?: string[] } }) {
  const t = useT();
  const live = useDevice();
  const { status, rows, analyses, progress } = demo?.state ?? live;
  const [picked, setPicked] = useState<string[]>(demo?.picked ?? []);
  const [note, setNote] = useState<{ text: string; warn: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!demo) void refreshDevice();
  }, [demo]);
  const slots = useMemo(() => assignModelSlots([...new Set(rows.flatMap((r) => r.models))]), [rows]);
  // This device's sessions aggregated the archive's way (finished sessions; one unit per session).
  const agg = useMemo(() => {
    const inputs = rows.flatMap((r) => {
      const a = analyses[r.id];
      return r.complete && a && a !== "error" ? [{ metricsVersion: a.metrics.metricsVersion, profileVersion: a.metrics.profileVersion, byModel: a.metrics.byModel }] : [];
    });
    return inputs.length ? aggregateArchive(inputs, METRICS_VERSION, PROFILE_VERSION) : null;
  }, [rows, analyses]);

  if (status === "unavailable") return <Quiet>{t("labArchive.noHistory")}</Quiet>;
  if (status === "idle" || status === "loading") return <Quiet>{t("labArchive.loading")}</Quiet>;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]));
  const onImport = async (files: FileList | null) => {
    if (!files?.length) return;
    const out = await importSessions([...files]);
    const parts = [t.n("labArchive.imported", out.imported.length)];
    if (out.errors.length) parts.push(t.n("labArchive.importErrors", out.errors.length, { first: out.errors[0] }));
    setNote({ text: parts.join(" "), warn: out.errors.length > 0 });
  };
  const pending = progress.total - progress.done;
  const pair = picked.length === 2 ? picked.map((id) => rows.find((r) => r.id === id)).filter((r): r is SessionSummary => !!r) : [];

  return (
    <div className="mt-3 flex flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-mono text-[11.5px] text-ink-soft">
          {t.n("labArchive.count", rows.length)}
          {pending > 0 && <span className="text-ink-faint"> · {t("labArchive.reading", { done: progress.done, total: progress.total })}</span>}
        </p>
        <span className="ml-auto flex gap-1.5">
          <SmallButton onClick={() => void exportAll()} disabled={!rows.length}>
            {t("labArchive.exportAll")}
          </SmallButton>
          <SmallButton onClick={() => file.current?.click()}>{t("labArchive.import")}</SmallButton>
          <input
            ref={file}
            type="file"
            multiple
            accept="application/json,.json"
            className="hidden"
            aria-label={t("labArchive.import")}
            onChange={(e) => {
              const files = e.target.files;
              void onImport(files).then(() => (e.target.value = ""));
            }}
          />
        </span>
      </div>
      {note && <p className={cx("mt-1 font-mono text-[11px]", note.warn ? "text-amber-deep" : "text-ink-soft")}>{note.text}</p>}

      {rows.length === 0 ? (
        <Quiet>{t("labArchive.empty")}</Quiet>
      ) : (
        <>
          <p className="mt-2 font-mono text-[10.5px] text-ink-faint">{t("labArchive.pickHint")}</p>
          <ol className="mt-1 flex flex-col">
            {rows.map((r) => (
              <SessionRow key={r.id} r={r} a={analyses[r.id]} slots={slots} picked={picked.includes(r.id)} onPick={() => toggle(r.id)} />
            ))}
          </ol>
        </>
      )}

      {pair.length === 2 && <Compare a={pair[0]} b={pair[1]} analyses={analyses} slots={slots} onClose={() => setPicked([])} />}

      {agg && agg.sessions > 0 && (
        <section className="mt-6 border-t-2 border-ink pt-3">
          <Label>{t("labArchive.aggTitle")}</Label>
          <p className="mt-1 font-mono text-[11px] text-ink-soft">{t("labArchive.aggLead")}</p>
          <div className="mt-2">
            <AllMatches agg={agg} slots={slots} tone="ink" title={false} />
          </div>
        </section>
      )}

      {rows.length > 0 && (
        <section className="mt-6">
          <Label>{t("labArchive.sameTitle")}</Label>
          <p className="mt-1 font-mono text-[11px] text-ink-soft">{t("labArchive.sameLead")}</p>
          <SameCharacterPicker onStudent={onStudent} demo={demo?.state} />
        </section>
      )}
    </div>
  );
}

function SmallButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-7 border border-ink/50 px-2.5 font-display text-[11px] font-semibold uppercase tracking-[0.08em] text-ink hover:border-ink hover:bg-ink/5 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function useDateFormat() {
  const lang = useLang((x) => x.lang);
  return useMemo(() => new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", { dateStyle: "medium", timeStyle: "short" }), [lang]);
}

export function Models({ models, slots, size = 10 }: { models: readonly string[]; slots: Map<string, ModelSlot>; size?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
      {models.map((id) => (slots.get(id) ? <ModelGlyph key={id} slot={slots.get(id)!} label={modelLabel(id)} tone="ink" size={size} /> : <span key={id}>{modelLabel(id)}</span>))}
    </span>
  );
}

const usd = (v: number) => `$${v.toFixed(2)}`;

function SessionRow({ r, a, slots, picked, onPick }: { r: SessionSummary; a: Analysis | "error" | undefined; slots: Map<string, ModelSlot>; picked: boolean; onPick: () => void }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const date = useDateFormat();
  const when = r.createdAt ? new Date(r.createdAt) : new Date(r.savedAt);
  const analysed = a && a !== "error" ? a : null;
  return (
    <li className={cx("grid grid-cols-[18px_120px_minmax(0,1fr)_auto] items-start gap-x-3 border-b rule-ink py-2", picked && "bg-ink/[0.04]")}>
      <input type="checkbox" checked={picked} onChange={onPick} aria-label={t("labArchive.pick", { seed: r.seed })} className="mt-1 accent-[var(--color-ink)]" />
      <div className="min-w-0">
        <p className="truncate font-display text-[15px] font-semibold uppercase leading-tight tracking-[0.03em] text-ink">{r.seed}</p>
        <p className="tnum font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">{date.format(when)}</p>
      </div>
      <div className="min-w-0 font-mono text-[12px] leading-[1.45]">
        <p className="text-ink">
          {a === "error" ? (
            <span className="text-amber-deep">{t("labArchive.unreadable")}</span>
          ) : analysed ? (
            analysed.mainFinding ? findingText(analysed.mainFinding, lang) : <span className="text-ink-soft">{t("labFindings.none")}</span>
          ) : (
            <span className="text-ink-faint">{t("labArchive.reading1")}</span>
          )}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-soft">
          <Models models={r.models} slots={slots} />
          <span>· {t.n("replay.islands", r.islandCount)}</span>
          {r.complete && r.durationsMs.length > 0 && <span className="tnum">· {r.durationsMs.map((d) => formatClock(d)).join(" / ")}</span>}
          <StatusTag r={r} />
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="tnum font-mono text-[12px] text-ink">{analysed ? usd(analysed.costUsd) : "—"}</span>
        <span className="flex gap-1.5">
          {r.complete && (
            <a
              href={replayHref("device", r.id)}
              target="_blank"
              rel="noopener"
              className="font-mono text-[11px] text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink"
            >
              {t("labArchive.replay")}
            </a>
          )}
          <button type="button" onClick={() => void exportOne(r.id)} className="font-mono text-[11px] text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink">
            {t("labArchive.export")}
          </button>
        </span>
      </div>
    </li>
  );
}

function StatusTag({ r }: { r: SessionSummary }) {
  const t = useT();
  const key: TKey = !r.complete
    ? "labArchive.status.incomplete"
    : r.imported
      ? "labArchive.status.imported"
      : r.archive.status === "uploaded"
        ? "labArchive.status.uploaded"
        : r.archive.status === "pending"
          ? "labArchive.status.pending"
          : "labArchive.status.local";
  return <span className="border border-ink/30 px-1 text-[9.5px] uppercase tracking-[0.12em] text-ink-faint">{t(key)}</span>;
}

// ───────── Compare two sessions ─────────

function Compare({ a, b, analyses, slots, onClose }: { a: SessionSummary; b: SessionSummary; analyses: Record<string, Analysis | "error">; slots: Map<string, ModelSlot>; onClose: () => void }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const units = { perMin: t("lab.units.perMin"), min: t("lab.units.min") };
  const pair = [a, b];
  const an = pair.map((r) => (analyses[r.id] && analyses[r.id] !== "error" ? (analyses[r.id] as Analysis) : null));
  const models = [...new Set(pair.flatMap((r) => r.models))];
  return (
    <section className="mt-5 border-2 border-ink px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <Label>{t("labArchive.compareTitle")}</Label>
        <SmallButton onClick={onClose}>{t("labArchive.compareClose")}</SmallButton>
      </div>
      <div className="mt-2 grid grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-x-4 font-mono text-[11.5px]">
        <span />
        {pair.map((r) => (
          <span key={r.id} className="font-display text-[15px] font-semibold uppercase tracking-[0.03em] text-ink">
            {r.seed}
          </span>
        ))}
        <CompareLine label={t("labArchive.models")}>{pair.map((r) => <Models key={r.id} models={r.models} slots={slots} />)}</CompareLine>
        <CompareLine label={t("labArchive.survivor")}>
          {pair.map((r) => (
            <span key={r.id}>{r.winners.map((w) => (w ? displayName(w) : t("labArchive.noSurvivor"))).join(" / ") || "—"}</span>
          ))}
        </CompareLine>
        <CompareLine label={t("labArchive.duration")}>{pair.map((r) => <span key={r.id} className="tnum">{r.durationsMs.map((d) => formatClock(d)).join(" / ") || "—"}</span>)}</CompareLine>
        <CompareLine label={t("lab.quality")}>{pair.map((r) => <span key={r.id} className="tnum">{Math.round(r.quality.total.modelShare * 100)}%</span>)}</CompareLine>
        <CompareLine label={t("labArchive.cost")}>{an.map((x, k) => <span key={k} className="tnum">{x ? usd(x.costUsd) : "—"}</span>)}</CompareLine>
        <CompareLine label={t("labArchive.finding")}>{an.map((x, k) => <span key={k}>{x ? (x.mainFinding ? findingText(x.mainFinding, lang) : t("labFindings.none")) : "—"}</span>)}</CompareLine>
      </div>
      <div className="mt-3 border-t rule-ink pt-2">
        {COMPARE_METRICS.map((metric) => (
          <div key={metric} className="grid grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)] gap-x-4 border-b border-dotted border-ink/15 py-1 font-mono text-[11.5px]">
            <MetricName metric={metric} className="text-ink" />
            {an.map((x, k) => (
              <span key={k} className="flex flex-wrap gap-x-3 gap-y-0.5">
                {x
                  ? models
                      .filter((id) => x.metrics.byModel[id])
                      .map((id) => {
                        const s = x.metrics.byModel[id][metric] as Stat;
                        return (
                          <span key={id} className="inline-flex items-center gap-1">
                            {slots.get(id) && <ModelGlyph slot={slots.get(id)!} label="" tone="ink" size={9} />}
                            <span className="tnum text-ink">{formatMetric(s.value, METRIC_SCALE[metric], units)}</span>
                            <span className="tnum text-[10px] text-ink-faint">{t("lab.nLabel", { n: s.n })}</span>
                          </span>
                        );
                      })
                  : "—"}
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 font-mono text-[10.5px] text-ink-faint">{t("labArchive.compareNote")}</p>
    </section>
  );
}

function CompareLine({ label, children }: { label: string; children: ReactNode[] }) {
  return (
    <>
      <span className="pt-1 text-[10px] uppercase tracking-[0.12em] text-ink-faint">{label}</span>
      {children.map((c, k) => (
        <span key={k} className="min-w-0 pt-1 text-ink">
          {c}
        </span>
      ))}
    </>
  );
}

// ───────── Same character, different model ─────────

export interface CharacterVersion {
  sessionId: string;
  seed: string;
  createdAt: string | null;
  savedAt: number;
  s: StudentMetrics;
  death: { t: number; killerId: StudentId | null } | null;
}

/** Every version of one student in this device's analysed sessions (model-played only). */
export function useCharacterVersions(id: StudentId | null, demo?: DeviceState): { versions: CharacterVersion[]; ready: boolean } {
  const live = useDevice();
  const { rows, analyses, status } = demo ?? live;
  return useMemo(() => {
    const out: CharacterVersion[] = [];
    if (!id) return { versions: out, ready: status === "ready" };
    for (const r of rows) {
      const a = analyses[r.id];
      if (!a || a === "error") continue;
      for (const s of a.metrics.students) {
        // Only versions a model actually played (some of its own turns), not bot-only ones.
        if (s.id !== id || !s.model || s.quality.model === 0) continue;
        out.push({ sessionId: r.id, seed: r.seed, createdAt: r.createdAt, savedAt: r.savedAt, s, death: a.deaths[s.island - 1]?.get(id) ?? null });
      }
    }
    return { versions: out, ready: status === "ready" };
  }, [id, rows, analyses, status]);
}

function SameCharacterPicker({ onStudent, demo }: { onStudent: (id: StudentId) => void; demo?: DeviceState }) {
  const t = useT();
  const [id, setId] = useState<StudentId>(demo ? (demoStudent(demo) ?? ROSTER[0].id) : ROSTER[0].id);
  return (
    <div className="mt-2">
      <label className="flex items-center gap-2 font-mono text-[11.5px] text-ink-soft">
        {t("labArchive.student")}
        <select value={id} onChange={(e) => setId(e.target.value as StudentId)} className="h-7 border border-ink/50 bg-transparent px-1.5 font-mono text-[12px] text-ink">
          {ROSTER.map((r) => (
            <option key={r.id} value={r.id}>
              {t.classLabel(r.id)} · {displayName(r.id)}
            </option>
          ))}
        </select>
      </label>
      <CharacterVersions id={id} onStudent={onStudent} demo={demo} />
    </div>
  );
}

/** A student's versions across this device's sessions, one row each: model, In character, verdict, outcome. */
export function CharacterVersions({ id, exclude, onStudent, demo }: { id: StudentId; exclude?: { model: string | null }; onStudent: (id: StudentId) => void; demo?: DeviceState }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const { versions, ready } = useCharacterVersions(id, demo);
  useEffect(() => {
    if (!demo && useDevice.getState().status === "idle") void refreshDevice();
  }, [demo]);
  const shown = exclude ? versions.filter((v) => v.s.model !== exclude.model) : versions;
  const slots = useMemo(() => assignModelSlots([...new Set(versions.map((v) => v.s.model!))]), [versions]);
  const models = new Set(shown.map((v) => v.s.model));
  if (!ready) return <Quiet>{t("labArchive.loading")}</Quiet>;
  if (!shown.length) return <Quiet>{t("labArchive.sameNone")}</Quiet>;
  return (
    <>
      <ul className="mt-2 flex flex-col">
        {shown.map((v) => {
          const ic = v.s.fidelity.inCharacter;
          return (
            <li key={`${v.sessionId}:${v.s.island}`} className="grid grid-cols-[130px_44px_minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-dotted border-ink/15 py-1.5 font-mono text-[11.5px]">
              <span className="flex min-w-0 items-center gap-1.5">
                <ModelGlyph slot={slots.get(v.s.model!)!} label={modelLabel(v.s.model!)} tone="ink" size={10} />
              </span>
              <span className="tnum font-display text-[18px] font-semibold leading-none text-ink" title={t("lab.metric.inCharacter.name")}>
                {ic.value === null ? "—" : Math.round(ic.value)}
              </span>
              <span className="min-w-0 text-ink">{verdictText(verdictOf(v.s), lang)}</span>
              <span className="text-right text-[10.5px] text-ink-faint">
                <span className="block font-display text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-soft">{v.seed}</span>
                {v.death ? (
                  <span className="text-program">
                    {v.death.killerId ? (
                      <>
                        {t("labArchive.killedBy", { time: formatClock(v.death.t) })}{" "}
                        <NameButton id={v.death.killerId} onStudent={onStudent} className="text-program decoration-program/40" />
                      </>
                    ) : (
                      t("labArchive.died", { time: formatClock(v.death.t) })
                    )}
                  </span>
                ) : (
                  t("labArchive.survived")
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 font-mono text-[10.5px] text-ink-faint">{models.size < 2 && !exclude ? t("labArchive.sameOneModel") : t("labArchive.sameNote")}</p>
    </>
  );
}

/** Playground: a student with versions by two models in the demo history, to open the picker on. */
function demoStudent(state: DeviceState): StudentId | undefined {
  const by = new Map<StudentId, Set<string>>();
  for (const a of Object.values(state.analyses)) {
    if (a === "error") continue;
    for (const s of a.metrics.students) if (s.model && s.quality.model > 0) (by.get(s.id) ?? by.set(s.id, new Set()).get(s.id)!).add(s.model);
  }
  return [...by].find(([, m]) => m.size > 1)?.[0];
}
