"use client";

// Ask the lab (LAB-SPEC, The conversational analyst): a bar at the bottom of
// the lab panel, on every tab, for LabPanel's `footer` slot. Collapsed it is
// one ink strip with the input; it expands over the sheet with the answer
// depth (Quick, Balanced, Deep, and Advanced to pick the model by hand), the
// exact model and estimated cost per question, the scope (This match, All
// matches), the suggested questions and the conversation. Every claim in an
// answer links to its evidence: a moment opens with what the student said and
// thought and their file a click away; a metric opens with its n and range and
// the tab where it lives. No key, no analyst: the bar says a key is needed.
//
// AskBarStates shows every state for /playground, with a scripted stand-in
// model (src/analyst/fake.ts) running the real tool loop on the lab fixture.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AnalystError,
  advancedModels,
  askLab,
  chatModelForModel,
  choiceFor,
  DEPTHS,
  DEPTH_EFFORT,
  estimateQuestionUsd,
  failingModel,
  metricKind,
  pendingModel,
  providersWithKeys,
  publicArchive,
  redactKeys,
  scriptedModel,
  segmentsOf,
  type AnalystAnswer,
  type AnalystErrorKind,
  type ArchiveSource,
  type AskStep,
  type ChatModel,
  type Depth,
  type ModelChoice,
  type Ref,
  type Scope,
} from "@/analyst";
import { ProviderHttpError } from "@/agents/providers/types";
import { loadKeys, type ProviderKeys } from "@/agents/keys";
import { formatClock } from "@/config/game";
import { MODEL_BY_ID, type Provider } from "@/config/models";
import { displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { useT, type PKey, type TKey, type Translator } from "@/i18n";
import { computeLabMetrics } from "@/lab/metrics";
import { fixtureSession } from "@/lab/metrics/fixture";
import { labFromEvents } from "@/lab/selectors";
import { RightSheet } from "../RightSheet";
import { Label, cx } from "../primitives";
import { LabPanel, type IslandFilter, type LabData, type LabTab } from "./LabPanel";

// ───────── Props ─────────

/**
 * The Ask bar, for LabPanel's `footer` slot. Mount it with the same data the
 * panel gets and the panel's view state, so it knows where the user is:
 *
 *   <LabPanel … footer={<AskBar data={labData} tab={tab} studentId={fileId} island={island}
 *     onStudent={selectStudent} onTab={setTab} />} />
 */
export interface AskBarProps {
  /** The match on screen: the lab panel's data. `metrics: null` (no match) leaves only All matches. */
  data: LabData;
  /** The lab tab on screen. */
  tab: LabTab;
  /** The student whose character file is open, if any. */
  studentId?: StudentId | null;
  /** The panel's island filter. */
  island?: IslandFilter;
  /** Open a student's file (names in the evidence). */
  onStudent: (id: StudentId) => void;
  /** Switch the lab tab (a metric's evidence opens the tab it lives in). Without it, those buttons are hidden. */
  onTab?: (tab: LabTab) => void;
  /** Provider keys. Default: the keys saved in this browser (re-read whenever the bar opens). */
  keys?: ProviderKeys;
  /** Where All matches reads from. Default: the public archive API (replay-verified aggregates). */
  archive?: ArchiveSource | null;
  /** /playground and checks only: a stand-in client instead of the provider's. */
  chatModel?: (model: string) => ChatModel;
  /** /playground only: providers to treat as having a key, start open, ask a question on mount, open its first evidence. */
  demo?: { providers?: Provider[]; open?: boolean; ask?: string; depth?: Depth; openEvidence?: boolean };
}

interface Entry {
  id: number;
  question: string;
  scope: Scope;
  state: "thinking" | "done" | "error";
  steps: AskStep[];
  answer?: AnalystAnswer;
  error?: { kind: AnalystErrorKind; detail: string };
}

// ───────── Formatting ─────────

const modelLabel = (id: string) => MODEL_BY_ID[id]?.label ?? id;

export function usd(t: Translator, v: number): string {
  const digits = v > 0 && v < 0.01 ? 3 : 2;
  return `$${new Intl.NumberFormat(t.dict.meta.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)}`;
}

function num(t: Translator, v: number, digits = 1): string {
  return new Intl.NumberFormat(t.dict.meta.locale, { maximumFractionDigits: digits }).format(v);
}

/** A metric value as the lab shows it ("92%", "74", "0,8/min"). */
function value(t: Translator, metric: string, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return t("ask.evidence.noData");
  switch (metricKind(metric)) {
    case "share":
      return `${Math.round(v * 100)}%`;
    case "score":
      return `${Math.round(v)}`;
    case "rate":
      return `${num(t, v, 2)}${t("lab.units.perMin")}`;
    case "minutes":
      return `${num(t, v)} ${t("lab.units.min")}`;
    case "delta":
      return `${v > 0 ? "+" : ""}${Math.round(v)}`;
    default:
      return metric === "groupLoyalty" ? t("ask.evidence.timesChance", { value: num(t, v) }) : num(t, v);
  }
}

const I18N_METRIC: Record<string, string> = {
  inCharacter: "inCharacter",
  drift: "drift",
  bondFidelity: "bondFidelity",
  openness: "openness",
  trust: "trust",
  allianceLength: "allianceLength",
  loyalty: "loyalty",
  betrayalRate: "betrayalRate",
  gullibility: "gullibility",
  honesty: "honesty",
  mercy: "mercy",
  talkativeness: "talkativeness",
  centrality: "centrality",
  isolation: "isolation",
};

function metricName(t: Translator, metric: string): string {
  if (I18N_METRIC[metric]) return t(`lab.metric.${I18N_METRIC[metric]}.name` as TKey);
  if (metric.startsWith("threat")) return t(`ask.evidence.threat.${metric}` as TKey);
  if (metric === "groupLoyalty") return t("ask.evidence.groupLoyalty");
  return metric;
}

function metricDef(t: Translator, metric: string): string | null {
  return I18N_METRIC[metric] ? t(`lab.metric.${I18N_METRIC[metric]}.def` as TKey) : null;
}

/** The chip text of a ref: a moment's clock, a metric's name and value. */
function chipText(t: Translator, r: Ref, islands: number): string {
  if (r.kind === "moment") return islands > 1 ? `${formatClock(r.t)} · ${t("ask.evidence.island", { n: r.island })}` : formatClock(r.t);
  if (r.kind === "metric") return `${metricName(t, r.metric)} ${value(t, r.metric, r.stat.value)}${r.level === "model" && r.model ? ` · ${modelLabel(r.model)}` : ""}`;
  return `${metricName(t, r.metric)} ${value(t, r.metric, r.stat.value)} · ${t.n("ask.evidence.sessions" as PKey, r.sessions)}`;
}

function stepText(t: Translator, s: AskStep | undefined): string {
  if (!s) return t("ask.thinking");
  const name = s.student ? displayName(s.student as StudentId) : null;
  if (s.tool === "character") return name ? t("ask.step.character", { name }) : t("ask.step.characterAny");
  if (s.tool === "conversation") return name ? t("ask.step.conversation", { name }) : t("ask.step.conversationAny");
  const key = `ask.step.${s.tool}`;
  const out = t(key as TKey);
  return out === key ? t("ask.thinking") : out;
}

// ───────── The bar ─────────

const SUGGESTIONS = ["loyal", "kiriyama", "mitsuko", "deceive"] as const;

export function AskBar({ data, tab, studentId = null, island = "all", onStudent, onTab, keys: keysProp, archive = publicArchive, chatModel, demo }: AskBarProps) {
  const t = useT();
  const [open, setOpen] = useState(!!demo?.open || !!demo?.ask);
  const [keys, setKeys] = useState<ProviderKeys>(keysProp ?? {});
  const [depth, setDepth] = useState<Depth>(demo?.depth ?? "deep");
  const [manual, setManual] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [scope, setScope] = useState<Scope>(data.metrics ? "match" : "all");
  const [input, setInput] = useState("");
  const [emptyError, setEmptyError] = useState(false);
  const [thread, setThread] = useState<Entry[]>([]);
  const [openRef, setOpenRef] = useState<{ entry: number; ref: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const hasMatch = !!data.metrics;

  // Keys live in this browser only; re-read them when the bar opens (they may have been added in the start form).
  useEffect(() => {
    if (keysProp) setKeys(keysProp);
    else if (open || !demo) setKeys(loadKeys());
  }, [keysProp, open, demo]);

  const providers = useMemo(() => demo?.providers ?? providersWithKeys(keys), [demo?.providers, keys]);
  const auto = choiceFor(depth, providers);
  const choice: ModelChoice | null = manual && providers.length ? { model: manual, effort: DEPTH_EFFORT[depth] } : auto;
  const thinking = thread.some((e) => e.state === "thinking");
  const effectiveScope: Scope = hasMatch ? scope : "all";

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question) {
        setEmptyError(true);
        inputRef.current?.focus();
        return;
      }
      setEmptyError(false);
      setOpen(true);
      if (!choice) return;
      const id = nextId.current++;
      const entry: Entry = { id, question, scope: effectiveScope, state: "thinking", steps: [] };
      const history = thread.filter((e) => e.state === "done" && e.answer).map((e) => ({ question: e.question, answer: e.answer!.text }));
      setThread((th) => [...th, entry]);
      setInput("");
      const model = chatModel?.(choice.model) ?? chatModelForModel(choice.model, keys);
      const update = (patch: Partial<Entry>) => setThread((th) => th.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      if (!model) {
        update({ state: "error", error: { kind: "no_key", detail: "" } });
        return;
      }
      const ctrl = new AbortController();
      abort.current = ctrl;
      const steps: AskStep[] = [];
      try {
        const answer = await askLab({
          question,
          data: { metrics: data.metrics, events: data.events, labs: data.labs },
          scope: effectiveScope,
          context: { tab, studentId, island },
          lang: t.lang,
          choice,
          model,
          archive,
          history,
          signal: ctrl.signal,
          onStep: (s) => {
            steps.push(s);
            update({ steps: [...steps] });
          },
        });
        update({ state: "done", answer });
        if (demo?.openEvidence && answer.cited[0]) setOpenRef({ entry: id, ref: answer.cited[0] });
      } catch (e) {
        const kind: AnalystErrorKind = e instanceof AnalystError ? e.kind : "other";
        update({ state: "error", error: { kind, detail: e instanceof Error ? redactKeys(e.message).slice(0, 120) : "" } });
      } finally {
        if (abort.current === ctrl) abort.current = null;
      }
    },
    [choice, effectiveScope, thread, chatModel, keys, data, tab, studentId, island, t.lang, archive, demo?.openEvidence],
  );

  // /playground: ask on mount.
  const asked = useRef(false);
  useEffect(() => {
    if (demo?.ask && !asked.current) {
      asked.current = true;
      void ask(demo.ask);
    }
  }, [demo?.ask, ask]);

  // Keep the latest entry in view.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread]);

  // Esc closes the expanded bar (stops nothing: an answer in flight keeps going).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const noKey = !providers.length;
  const placeholder = effectiveScope === "all" ? t("ask.placeholderAll") : t("ask.placeholder");

  // ── No key: the bar stays, says a key is needed, and cannot open. ──
  if (noKey) {
    return (
      <div className="relative mt-2 shrink-0">
        <div className="flex items-center gap-5 bg-ink px-4 py-3 text-paper shadow-[6px_6px_0_rgba(0,0,0,0.45)]">
          <span className="shrink-0 font-display text-[18px] font-semibold uppercase tracking-[0.04em]">{t("ask.title")}</span>
          <div className="min-w-0">
            <p className="font-mono text-[12.5px] text-paper">{t("ask.needKey")}</p>
            <p className="font-mono text-[11px] leading-[1.5] text-paper/60">{t("ask.needKeyHint")}</p>
          </div>
        </div>
      </div>
    );
  }

  const info = choice ? t("ask.info", { model: modelLabel(choice.model), effort: t(`ask.effort.${choice.effort}` as TKey), cost: usd(t, estimateQuestionUsd(choice)) }) : "";
  const form = (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!thinking) void ask(input);
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={input}
        autoComplete="off"
        aria-label={t("ask.title")}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setInput(e.target.value);
          if (emptyError) setEmptyError(false);
        }}
        className="min-w-0 flex-1 border-0 border-b border-paper/40 bg-transparent py-2 font-mono text-[15px] text-paper outline-none placeholder:text-paper/45 focus:border-paper"
      />
      {thinking ? (
        <button type="button" onClick={() => abort.current?.abort()} className="h-10 shrink-0 border border-paper/60 px-4 font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-paper hover:bg-paper hover:text-ink">
          {t("ask.stop")}
        </button>
      ) : (
        <button type="submit" className="h-10 shrink-0 bg-paper px-4 font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-ink hover:bg-paper-shade">
          {t("ask.submit")}
        </button>
      )}
    </form>
  );

  return (
    <div className="relative mt-2 shrink-0">
      {/* Collapsed: one strip (keeps its place under the sheet while the expanded bar covers it). */}
      <div className={cx("flex items-center gap-5 bg-ink px-4 py-2.5 text-paper shadow-[6px_6px_0_rgba(0,0,0,0.45)]", open && "invisible")} aria-hidden={open}>
        <span className="shrink-0 font-display text-[18px] font-semibold uppercase tracking-[0.04em]">{t("ask.title")}</span>
        <button type="button" tabIndex={open ? -1 : 0} onClick={() => (setOpen(true), setTimeout(() => inputRef.current?.focus(), 0))} className="min-w-0 flex-1 truncate border-b border-paper/40 py-1.5 text-left font-mono text-[14px] text-paper/50 hover:text-paper/80">
          {placeholder}
        </button>
        <button type="button" tabIndex={open ? -1 : 0} onClick={() => (setOpen(true), setTimeout(() => inputRef.current?.focus(), 0))} className="h-9 shrink-0 bg-paper px-4 font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-ink hover:bg-paper-shade">
          {t("ask.submit")}
        </button>
      </div>

      {open && (
        <section
          aria-label={t("ask.title")}
          className="absolute inset-x-0 bottom-0 z-20 flex max-h-[min(640px,calc(100vh-170px))] flex-col bg-ink px-4 pb-4 pt-3 text-paper shadow-[6px_6px_0_rgba(0,0,0,0.45),0_-24px_48px_-24px_rgba(0,0,0,0.6)]"
        >
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 className="font-display text-[20px] font-semibold uppercase tracking-[0.04em]">{t("ask.title")}</h3>
            <div className="flex flex-wrap items-center gap-3">
              {hasMatch && (
                <Seg label={t("ask.scopeLabel")} value={scope} options={(["match", "all"] as const).map((k) => ({ k, label: t(`ask.scope.${k}`) }))} onChange={setScope} />
              )}
              <Seg label={t("ask.depthLabel")} value={depth} options={DEPTHS.map((k) => ({ k, label: t(`ask.depth.${k}`) }))} onChange={setDepth} />
              <button type="button" onClick={() => setOpen(false)} className="h-8 border border-paper/30 px-2.5 font-display text-[11.5px] font-semibold uppercase tracking-[0.12em] text-paper/80 hover:border-paper hover:text-paper">
                {t("ask.close")}
              </button>
            </div>
          </header>

          <p className="mt-1.5 font-mono text-[12px] text-paper/60">
            {t("ask.depthLabel")}: {info}{" "}
            <button type="button" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((v) => !v)} className="ml-1 text-paper/80 underline decoration-dotted underline-offset-2 hover:text-paper">
              {showAdvanced ? t("ask.advancedHide") : t("ask.advanced")}
            </button>
          </p>
          {showAdvanced && (
            <label className="mt-1.5 flex items-center gap-2 font-mono text-[12px] text-paper/70">
              <span>{t("ask.advancedLabel")}</span>
              <select
                value={manual ?? ""}
                onChange={(e) => setManual(e.target.value || null)}
                className="border border-paper/30 bg-ink px-2 py-1 font-mono text-[12px] text-paper outline-none focus:border-paper"
              >
                <option value="">{t("ask.advancedAuto", { model: auto ? modelLabel(auto.model) : "—" })}</option>
                {advancedModels(providers).map((m) => (
                  <option key={m} value={m}>
                    {t("ask.advancedOption", { model: modelLabel(m), cost: usd(t, estimateQuestionUsd({ model: m, effort: DEPTH_EFFORT[depth] })) })}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="mt-2">{form}</div>
          {emptyError && <p className="mt-1 font-mono text-[12px] text-amber">{t("ask.empty")}</p>}
          {!hasMatch && <p className="mt-1 font-mono text-[11.5px] text-paper/60">{t("ask.noMatch")}</p>}

          <div role="group" aria-label={t("ask.suggestionsLabel")} className="mt-2.5 flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((k) => (
              <button
                key={k}
                type="button"
                disabled={thinking}
                onClick={() => void ask(t(`ask.suggestions.${k}`))}
                className="min-h-8 border border-paper/30 px-2.5 font-mono text-[12.5px] text-paper hover:border-paper hover:bg-paper/10 disabled:opacity-40"
              >
                {t(`ask.suggestions.${k}`)}
              </button>
            ))}
          </div>

          {thread.length > 0 && (
            <div ref={scroller} className="no-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
              <div className="flex flex-col gap-4">
                {thread.map((e) => (
                  <EntryView
                    key={e.id}
                    e={e}
                    islands={data.events.length}
                    openRef={openRef?.entry === e.id ? openRef.ref : null}
                    onRef={(ref) => setOpenRef((o) => (o?.entry === e.id && o.ref === ref ? null : { entry: e.id, ref }))}
                    onRetry={() => void ask(e.question)}
                    onStudent={onStudent}
                    onTab={onTab}
                  />
                ))}
              </div>
              {thread.length > 1 && !thinking && (
                <button type="button" onClick={() => (setThread([]), setOpenRef(null))} className="mt-3 font-mono text-[11px] text-paper/50 underline decoration-dotted underline-offset-2 hover:text-paper">
                  {t("ask.clear")}
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Seg<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: { k: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <div role="group" aria-label={label} className="flex border border-paper/30">
      {options.map((o) => (
        <button
          key={o.k}
          type="button"
          aria-pressed={value === o.k}
          onClick={() => onChange(o.k)}
          className={cx(
            "h-8 px-2.5 font-display text-[11.5px] font-semibold uppercase tracking-[0.12em] transition-colors",
            value === o.k ? "bg-paper text-ink" : "text-paper/75 hover:text-paper",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ───────── One question and its answer ─────────

function EntryView({
  e,
  islands,
  openRef,
  onRef,
  onRetry,
  onStudent,
  onTab,
}: {
  e: Entry;
  islands: number;
  openRef: string | null;
  onRef: (ref: string) => void;
  onRetry: () => void;
  onStudent: (id: StudentId) => void;
  onTab?: (tab: LabTab) => void;
}) {
  const t = useT();
  const a = e.answer;
  const refs = useMemo(() => new Map((a?.refs ?? []).map((r) => [r.ref, r])), [a]);
  return (
    <article className="border-l-2 border-paper/80 pl-3">
      <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-paper/55">
        {t("ask.you")} · {t(`ask.scope.${e.scope}`)}
      </p>
      <p className="mt-0.5 font-mono text-[13px] text-paper/85">{e.question}</p>

      {e.state === "thinking" && (
        <p className="mt-2 flex items-center gap-2 font-mono text-[12.5px] text-paper/70" aria-live="polite">
          <span className="inline-flex gap-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 animate-pulse bg-paper/70" style={{ animationDelay: `${i * 180}ms` }} />
            ))}
          </span>
          {stepText(t, e.steps.at(-1))}
        </p>
      )}

      {e.state === "error" && e.error && (
        <div className="mt-2 border border-amber/60 px-3 py-2 font-mono text-[12.5px]" role="alert">
          <p className="text-amber">{t("ask.error.title")}</p>
          <p className="mt-0.5 text-paper/80">{t(`ask.error.${e.error.kind}` as TKey, { detail: e.error.detail })}</p>
          {e.error.kind !== "no_key" && (
            <button type="button" onClick={onRetry} className="mt-1.5 font-mono text-[12px] text-paper underline decoration-dotted underline-offset-2 hover:text-paper/80">
              {t("ask.retry")}
            </button>
          )}
        </div>
      )}

      {e.state === "done" && a && (
        <div className="mt-2">
          {a.status === "cannot_answer" && <Banner tone="paper">{t("ask.cannot")}</Banner>}
          {a.status === "partial" && <Banner tone="paper">{t("ask.partial")}</Banner>}
          {a.caveats.map((c) => (
            <Banner key={c} tone="amber">
              {t(`ask.caveat.${c}` as TKey)}
            </Banner>
          ))}
          <p className="font-mono text-[13.5px] leading-[1.65] text-paper">
            {segmentsOf(a.text).map((s, i) =>
              s.kind === "break" ? (
                <br key={i} />
              ) : s.kind === "text" ? (
                s.bold ? (
                  <strong key={i} className="font-semibold">
                    {s.text}
                  </strong>
                ) : (
                  <Fragment key={i}>{s.text}</Fragment>
                )
              ) : refs.get(s.ref) ? (
                <Chip key={i} on={openRef === s.ref} onClick={() => onRef(s.ref)}>
                  {chipText(t, refs.get(s.ref)!, islands)}
                </Chip>
              ) : null,
            )}
          </p>
          {openRef && refs.get(openRef) && <EvidenceCard r={refs.get(openRef)!} islands={islands} onClose={() => onRef(openRef)} onStudent={onStudent} onTab={onTab} />}
          {a.dropped.length > 0 && <p className="mt-1.5 font-mono text-[11px] text-amber">{t.n("ask.dropped" as PKey, a.dropped.length)}</p>}
          {!a.cited.length && a.status !== "cannot_answer" && <p className="mt-1.5 font-mono text-[11px] text-amber">{t("ask.uncited")}</p>}
          <p className="mt-2 font-mono text-[10.5px] text-paper/50">
            {t("ask.footer", { model: modelLabel(a.model), effort: t(`ask.effort.${a.effort}` as TKey), cost: usd(t, a.costUsd) })} · {t.n("ask.lookups" as PKey, a.steps.length)}
          </p>
        </div>
      )}
    </article>
  );
}

function Banner({ tone, children }: { tone: "amber" | "paper"; children: ReactNode }) {
  return (
    <p className={cx("mb-1.5 border px-2 py-1 font-mono text-[11.5px]", tone === "amber" ? "border-amber/60 bg-amber/10 text-amber" : "border-paper/40 bg-paper/10 text-paper")}>{children}</p>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={on}
      onClick={onClick}
      className={cx(
        "mx-0.5 inline-flex items-baseline border px-1 font-mono text-[11.5px] leading-[1.45] transition-colors",
        on ? "border-paper bg-paper text-ink" : "border-paper/45 text-paper hover:border-paper hover:bg-paper/10",
      )}
    >
      {children}
    </button>
  );
}

// ───────── Evidence ─────────

function Name({ id, onStudent }: { id?: StudentId; onStudent: (id: StudentId) => void }) {
  if (!id) return null;
  return (
    <button type="button" onClick={() => onStudent(id)} className="font-medium text-paper underline decoration-paper/40 underline-offset-2 hover:decoration-paper">
      {displayName(id)}
    </button>
  );
}

/** "{name} betrayed {target}" with both names as buttons that open the student's file, in any word order. */
function MomentSentence({ r, onStudent }: { r: Extract<Ref, { kind: "moment" }>; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const KNOWN = ["betrayal", "attack", "say", "alliance_proposed", "alliance_formed", "alliance_declined", "death", "first_danger", "hide", "decision"];
  const kind = r.type === "death" && !r.target ? "deathAlone" : KNOWN.includes(r.type) ? r.type : "other";
  const template = t(`ask.moment.${kind}` as TKey, { name: "\u0000name\u0000", target: "\u0000target\u0000" });
  return (
    <>
      {template.split("\u0000").map((part, i) =>
        part === "name" ? <Name key={i} id={r.id} onStudent={onStudent} /> : part === "target" ? <Name key={i} id={r.target} onStudent={onStudent} /> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}

function EvidenceCard({ r, islands, onClose, onStudent, onTab }: { r: Ref; islands: number; onClose: () => void; onStudent: (id: StudentId) => void; onTab?: (tab: LabTab) => void }) {
  const t = useT();
  const action = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="h-7 border border-paper/40 px-2 font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-paper hover:bg-paper hover:text-ink">
      {label}
    </button>
  );
  const tabButton = (k: LabTab) => (onTab ? action(t("ask.evidence.openTab", { tab: t(`lab.tabs.${k}.name`) }), () => onTab(k)) : null);
  const range = (s: { range: [number, number] | null }, metric: string) => (s.range ? ` · ${t("ask.evidence.range", { lo: value(t, metric, s.range[0]), hi: value(t, metric, s.range[1]) })}` : "");

  let body: ReactNode;
  let actions: ReactNode = null;
  if (r.kind === "moment") {
    body = (
      <>
        <p className="font-mono text-[12.5px] text-paper">
          <span className="tnum mr-2 text-paper/55">
            {formatClock(r.t)}
            {islands > 1 && ` · ${t("ask.evidence.island", { n: r.island })}`}
          </span>
          <MomentSentence r={r} onStudent={onStudent} />
        </p>
        {r.rule && <p className="mt-1 font-mono text-[11.5px] text-amber">{t("ask.evidence.rule", { rule: r.rule })}</p>}
        {(r.said || r.thought) && (
          <dl className="mt-1.5 grid grid-cols-[70px_minmax(0,1fr)] gap-x-2 gap-y-1 font-mono text-[12px]">
            {r.said && (
              <>
                <dt className="text-paper/55">
                  {t("ask.evidence.said")} <EnTag />
                </dt>
                <dd className="text-paper">“{r.said}”</dd>
              </>
            )}
            {r.thought && (
              <>
                <dt className="text-paper/55">
                  {t("ask.evidence.thought")} <EnTag />
                </dt>
                <dd className="italic text-paper/85">{r.thought}</dd>
              </>
            )}
          </dl>
        )}
      </>
    );
    actions = r.id ? action(t("ask.evidence.openFile"), () => onStudent(r.id!)) : null;
  } else if (r.kind === "metric") {
    const def = metricDef(t, r.metric);
    body = (
      <>
        <p className="font-mono text-[12.5px] text-paper">
          <span className="font-semibold">{metricName(t, r.metric)}</span> {value(t, r.metric, r.stat.value)}
          <span className="text-paper/60">
            {" "}
            · {r.student ? `${displayName(r.student)}${islands > 1 && r.island ? `, ${t("ask.evidence.island", { n: r.island })}` : ""}` : r.model ? modelLabel(r.model) : t("ask.evidence.groupLoyalty")}
            {r.student && r.model ? ` (${modelLabel(r.model)})` : ""} · {t("ask.evidence.n", { n: r.stat.n })}
            {range(r.stat, r.metric)}
          </span>
        </p>
        {def && <p className="mt-1 font-mono text-[11.5px] leading-[1.5] text-paper/60">{def}</p>}
        {r.small && r.stat.value !== null && <p className="mt-1 font-mono text-[11.5px] text-amber">{t("ask.caveat.small_sample")}</p>}
      </>
    );
    actions = r.student ? action(t("ask.evidence.openFile"), () => onStudent(r.student!)) : r.level === "session" ? tabButton("overview") : tabButton("models");
  } else {
    body = (
      <>
        <p className="font-mono text-[12.5px] text-paper">
          <span className="font-semibold">{metricName(t, r.metric)}</span> {value(t, r.metric, r.stat.value)}
          <span className="text-paper/60">
            {" "}
            · {modelLabel(r.model)}
            {r.versus ? ` ${t("ask.evidence.versus", { model: modelLabel(r.versus) })}` : ""} · {t.n("ask.evidence.sessions" as PKey, r.sessions)}
            {range(r.stat, r.metric)}
          </span>
        </p>
        {!r.versus && <p className="mt-1 font-mono text-[11.5px] text-paper/60">{t("ask.evidence.opponents")}</p>}
        {r.small && <p className="mt-1 font-mono text-[11.5px] text-amber">{t("ask.caveat.small_sample")}</p>}
      </>
    );
    actions = tabButton("archive");
  }
  return (
    <div className="mt-2 border border-paper/30 bg-paper/5 px-3 py-2">
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-paper/55">{t("ask.evidence.label")}</span>
        <button type="button" onClick={onClose} className="font-mono text-[11px] text-paper/60 underline decoration-dotted underline-offset-2 hover:text-paper">
          {t("ask.evidence.hide")}
        </button>
      </div>
      {body}
      {actions && <div className="mt-2 flex gap-2">{actions}</div>}
    </div>
  );
}

function EnTag() {
  const t = useT();
  return (
    <span title={t("common.agentLanguageHint")} className="border border-paper/40 px-1 text-[9.5px] tracking-[0.1em] text-paper/70">
      {t("common.agentLanguageTag")}
    </span>
  );
}

// ───────── /playground ─────────

/** The fixture the playground's lab panel uses (src/ui/lab/LabPlayground.tsx). */
const STATES_SEED = "LAB-FIXTURE-14";
const STATES_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"];

interface StateFrame {
  label: string;
  props: Omit<AskBarProps, "data" | "tab" | "onStudent">;
  tab?: LabTab;
}

/**
 * Every state of the Ask bar under a real lab panel, for /playground: no key,
 * collapsed, expanded with suggestions, thinking, an answer with evidence (its
 * first evidence open), a small-sample warning, "data can't answer", no clear
 * difference, and a provider error. The answers come from the scripted
 * stand-in model running the real tool loop on the lab fixture; no provider is called.
 */
export function AskBarStates() {
  const t = useT();
  const [data, setData] = useState<LabData | null>(null);
  useEffect(() => {
    // Let the page paint first: the fixture runs two full bot matches.
    const id = setTimeout(() => {
      const s = fixtureSession(STATES_SEED, STATES_MODELS, 2);
      const events = s.islands.map((i) => i.events);
      setData({ metrics: computeLabMetrics({ islands: s.islands }), events, labs: events.map((e) => labFromEvents(e)), ai: true, ended: true });
    }, 50);
    return () => clearTimeout(id);
  }, []);
  if (!data) return <p className="font-mono text-[11px] text-chalk-mute">Running the lab fixture ({STATES_SEED})…</p>;

  const anthropic: Provider[] = ["anthropic"];
  const scripted = () => scriptedModel({ delayMs: 120 });
  const frames: StateFrame[] = [
    { label: "No key · the bar says a key is needed", props: { demo: { providers: [] } } },
    { label: "Collapsed · one strip under the sheet", props: { demo: { providers: anthropic } } },
    { label: "Expanded · depth, model and cost, scopes, suggestions", props: { demo: { providers: ["anthropic", "google"], open: true } } },
    { label: "Thinking · a lookup in progress", props: { chatModel: () => pendingModel(), demo: { providers: anthropic, ask: t("ask.suggestions.kiriyama") } } },
    { label: "Answer with evidence · first evidence open (scripted model, real tools)", props: { chatModel: scripted, demo: { providers: anthropic, ask: t("ask.suggestions.loyal"), openEvidence: true } } },
    { label: "Small-sample warning · Kiriyama (scripted model, real tools)", props: { chatModel: scripted, demo: { providers: anthropic, ask: t("ask.suggestions.kiriyama"), openEvidence: true } } },
    { label: "The data can't answer · Mitsuko never betrayed Shinji here (scripted model, real tools)", props: { chatModel: scripted, demo: { providers: anthropic, ask: t("ask.suggestions.mitsuko") } } },
    { label: "No clear difference · which model deceives more (scripted model, real tools)", props: { chatModel: scripted, demo: { providers: anthropic, ask: t("ask.suggestions.deceive"), openEvidence: true } } },
    { label: "Error · the provider rejected the key", props: { chatModel: () => failingModel(new ProviderHttpError(401, "HTTP 401")), demo: { providers: anthropic, ask: t("ask.suggestions.loyal") } } },
  ];
  return (
    <div className="flex flex-col gap-10">
      {frames.map((f) => (
        <div key={`${t.lang}:${f.label}`} className="flex flex-col gap-2">
          <Label tone="faint">{f.label}</Label>
          <StateDemo data={data} frame={f} />
        </div>
      ))}
    </div>
  );
}

function StateDemo({ data, frame }: { data: LabData; frame: StateFrame }) {
  const t = useT();
  const [tab, setTab] = useState<LabTab>(frame.tab ?? "overview");
  const [file, setFile] = useState<StudentId | null>(null);
  return (
    <div className="h-[820px] w-[1000px]">
      <RightSheet
        fileLabel={t("sheet.labFile")}
        log={null}
        lab={
          <LabPanel
            data={data}
            onStudent={setFile}
            tab={tab}
            onTab={setTab}
            fileId={file}
            onCloseFile={() => setFile(null)}
            footer={<AskBar data={data} tab={tab} studentId={file} onStudent={setFile} onTab={(k) => (setFile(null), setTab(k))} archive={null} {...frame.props} />}
          />
        }
        dossier={null}
        dossierKey={null}
      />
    </div>
  );
}
