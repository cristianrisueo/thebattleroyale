"use client";

// Overview tab: "What happened socially?" (LAB-SPEC, Lab screens). Up to five
// findings as sentences, each opening the moments that support it; each
// model's social fingerprint as paired bars; and the two small matrices, who
// allies with whom and who betrays whom. Findings come from src/lab/findings
// (minimum sample, clear difference, Holm-adjusted); with none, the tab says so.

import { Fragment, useMemo, useState } from "react";
import { displayName } from "@/config/roster";
import { formatClock } from "@/config/game";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { useLang, useT, type TKey } from "@/i18n";
import { findingText, findingsOf, type Evidence, type Finding } from "@/lab/findings";
import type { LabMetrics } from "@/lab/metrics";
import { ModelGlyph } from "../ModelGlyph";
import { Label, cx } from "../primitives";
import type { LabContext } from "./LabPanel";
import { perModelText } from "./LabPanel";
import { FINGERPRINT, METRIC_SCALE, MetricName, MetricTip, fixedBounds, formatMetric } from "./MetricTip";

/** Moments listed under a finding before "and N more". */
const EVIDENCE_SHOWN = 6;

export function Overview({ m, ctx }: { m: LabMetrics; ctx: LabContext }) {
  const t = useT();
  const fs = useMemo(() => findingsOf(m), [m]);
  const present = useMemo(() => new Set(Object.keys(m.byModel)), [m]);
  return (
    <div className="flex flex-col">
      <section aria-label={t("lab.tabs.overview.name")} className="flex flex-col gap-2 pt-1">
        {fs.none ? (
          <p className="border-l-[3px] border-ink-faint py-1 pl-3 font-mono text-[13px] text-ink-soft">{t("labFindings.none")}</p>
        ) : (
          fs.findings.map((f, i) => <FindingRow key={`${f.key}:${f.group ?? f.models?.join("|")}:${i}`} f={f} ctx={ctx} />)
        )}
      </section>

      <Fingerprint m={m} ctx={ctx} />

      <div className="mt-6 grid grid-cols-2 gap-8">
        <Matrix title={t("lab.matrixAllies")} def={t("lab.matrixAlliesDef")} read={t("lab.matrixAlliesRead")} data={m.alliances} present={present} ctx={ctx} tone="ink" />
        <Matrix title={t("lab.matrixBetrays")} def={t("lab.matrixBetraysDef")} read={t("lab.matrixBetraysRead")} data={m.betrayals} present={present} ctx={ctx} tone="red" align="right" />
      </div>

      <p className="mt-4 font-mono text-[11px] text-ink-faint">{t("lab.sampleNote", { n: perModelText(m, t) })}</p>
    </div>
  );
}

// ───────── Findings and their evidence ─────────

function FindingRow({ f, ctx }: { f: Finding; ctx: LabContext }) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [open, setOpen] = useState(false);
  return (
    <div className="border-l-[3px] border-ink py-1 pl-3">
      <p className="font-mono text-[13px] leading-[1.55] text-ink">
        {findingText(f, lang)}{" "}
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="font-mono text-[11.5px] text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink">
          {open ? t("lab.hideEvidence") : t("lab.evidence")}
        </button>
      </p>
      {open && <EvidenceList evidence={f.evidence} ctx={ctx} />}
    </div>
  );
}

const eventAt = (events: readonly GameEvent[] | undefined, seq: number): GameEvent | undefined => {
  if (!events) return undefined;
  const e = events[seq];
  return e && e.seq === seq ? e : events.find((x) => x.seq === seq);
};

const MOMENT_KINDS = new Set(["betrayal", "attack", "say", "alliance_proposed", "alliance_formed", "alliance_declined", "decision"]);

function EvidenceList({ evidence, ctx }: { evidence: Evidence[]; ctx: LabContext }) {
  const t = useT();
  if (!evidence.length) return <p className="mt-1.5 font-mono text-[11.5px] text-ink-faint">{t("lab.evidenceNone")}</p>;
  const shown = evidence.slice(0, EVIDENCE_SHOWN);
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5">
      {shown.map((ev) => {
        const e = eventAt(ctx.events[ev.island - 1], ev.seq);
        const id = (e && "id" in e ? (e.id as StudentId) : undefined) ?? ev.id;
        const target = e && "targetId" in e ? (e.targetId as StudentId) : undefined;
        const kind = e && MOMENT_KINDS.has(e.type) ? e.type : "other";
        return (
          <li key={`${ev.island}:${ev.seq}`} className="flex gap-2 font-mono text-[11.5px] leading-[1.5] text-ink-soft">
            <span className="tnum w-[42px] shrink-0 text-ink-faint">{e ? formatClock(e.t) : "—"}</span>
            {ctx.islands > 1 && <span className="shrink-0 text-ink-faint">{t("lab.scope.island", { n: ev.island })}</span>}
            <span>
              <MomentText kind={kind} id={id} target={target} onStudent={ctx.onStudent} />
            </span>
          </li>
        );
      })}
      {evidence.length > shown.length && <li className="pl-[50px] font-mono text-[11px] text-ink-faint">{t.n("lab.evidenceMore", evidence.length - shown.length)}</li>}
    </ul>
  );
}

/** "{name} betrayed {target}" with both names as buttons that open the student's file. */
function MomentText({ kind, id, target, onStudent }: { kind: string; id?: StudentId; target?: StudentId; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const name = (sid?: StudentId) =>
    sid ? (
      <button type="button" onClick={() => onStudent(sid)} className="font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink">
        {displayName(sid)}
      </button>
    ) : null;
  // Split the sentence on its placeholders so the names can be buttons, in any language's word order.
  const template = t(`lab.moment.${kind}` as TKey, { name: "\u0000name\u0000", target: "\u0000target\u0000" });
  return (
    <>
      {template.split("\u0000").map((part, i) =>
        part === "name" ? <Fragment key={i}>{name(id)}</Fragment> : part === "target" ? <Fragment key={i}>{name(target)}</Fragment> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}

// ───────── Social fingerprint ─────────

function Fingerprint({ m, ctx }: { m: LabMetrics; ctx: LabContext }) {
  const t = useT();
  const units = { perMin: t("lab.units.perMin"), min: t("lab.units.min") };
  const models = ctx.models.filter((id) => m.byModel[id]);
  return (
    <section className="mt-6">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Label>{t("lab.fingerprint")}</Label>
        {models.map((id) => (
          <ModelGlyph key={id} slot={ctx.slots.get(id)!} label={ctx.labelOf(id)} tone="ink" size={12} />
        ))}
      </div>
      <p className="mb-1 font-mono text-[11px] text-ink-faint">{t("lab.fingerprintNote")}</p>
      {FINGERPRINT.map((key) => {
        const scale = METRIC_SCALE[key];
        const stats = models.map((id) => m.byModel[id][key]);
        const fixed = fixedBounds(scale);
        const max = fixed ? fixed[1] : Math.max(1e-9, ...stats.map((s) => s.range?.[1] ?? s.value ?? 0));
        const n = stats.reduce((a, s) => a + s.n, 0);
        return (
          <div key={key} className="grid grid-cols-[150px_minmax(0,1fr)_auto] items-center gap-x-4 border-b rule-ink py-2.5">
            <MetricName metric={key} stat={{ value: null, n, range: null }} className="font-mono text-[12.5px] text-ink" />
            <div className="flex flex-col gap-[3px]">
              {models.map((id, i) => {
                const v = stats[i].value;
                const w = v === null ? 0 : Math.max(0, Math.min(1, v / max));
                return <span key={id} className="block h-[5px]" style={{ width: `${w * 100}%`, background: `var(--color-model-${ctx.slots.get(id)}-ink)` }} />;
              })}
            </div>
            <div className="flex gap-3">
              {models.map((id, i) => (
                <span key={id} className="tnum min-w-[34px] text-right font-mono text-[11.5px]" style={{ color: `var(--color-model-${ctx.slots.get(id)}-ink)` }}>
                  {formatMetric(stats[i].value, scale, units).replace(/%$/, "")}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ───────── Matrices ─────────

function Matrix({
  title,
  def,
  read,
  data,
  present,
  ctx,
  tone,
  align = "left",
}: {
  title: string;
  def: string;
  read: string;
  data: Record<string, Record<string, number>>;
  /** Models with students in the scope. */
  present: Set<string>;
  ctx: LabContext;
  tone: "ink" | "red";
  align?: "left" | "right";
}) {
  const models = ctx.models.filter((id) => present.has(id));
  const max = Math.max(0, ...models.flatMap((a) => models.map((b) => data[a]?.[b] ?? 0)));
  const total = models.reduce((s, a) => s + models.reduce((x, b) => x + (data[a]?.[b] ?? 0), 0), 0);
  const t = useT();
  return (
    <section>
      <MetricTip
        align={align}
        label={<span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink-soft">{title}</span>}
        def={def}
        read={read}
        n={t("lab.nLabel", { n: total })}
      />
      <div className="mt-3 grid gap-[3px]" style={{ gridTemplateColumns: `22px repeat(${models.length}, minmax(0, 1fr))` }}>
        <span />
        {models.map((id) => (
          <span key={id} className="flex justify-center pb-1" title={ctx.labelOf(id)}>
            <ModelGlyph slot={ctx.slots.get(id)!} tone="ink" size={12} />
          </span>
        ))}
        {models.map((row) => (
          <Fragment key={row}>
            <span className="flex items-center" title={ctx.labelOf(row)}>
              <ModelGlyph slot={ctx.slots.get(row)!} tone="ink" size={12} />
            </span>
            {models.map((col) => {
              const v = data[row]?.[col] ?? 0;
              const a = max ? v / max : 0;
              const color = tone === "red" ? "var(--color-program)" : "var(--color-ink)";
              return (
                <span
                  key={col}
                  title={`${ctx.labelOf(row)} · ${ctx.labelOf(col)}: ${v}`}
                  className={cx("tnum flex h-8 items-center justify-center font-mono text-[12px]", v && a > 0.55 ? "text-paper" : tone === "red" && v ? "text-program-deep" : "text-ink")}
                  style={{ background: v ? `color-mix(in srgb, ${color} ${Math.round(12 + a * 70)}%, transparent)` : "color-mix(in srgb, var(--color-ink) 6%, transparent)" }}
                >
                  {v}
                </span>
              );
            })}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
