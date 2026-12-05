"use client";

// Characters tab: "Who stayed true to themselves?" (LAB-SPEC, Lab screens).
// The 42 students in a sortable list: portrait, model, In character, Bond
// fidelity and status, filtered by model and by alive or dead. With both
// islands in scope, each row shows the student's two versions side by side and
// the change between them. A click opens the character file. In character is
// only shown from two measured behaviours, with its n (model-decided turns).

import { useMemo, useState, type ReactNode } from "react";
import { ROSTER } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { useT } from "@/i18n";
import type { LabMetrics, StudentMetrics } from "@/lab/metrics";
import { ModelGlyph } from "../ModelGlyph";
import { DossierPhoto, cx } from "../primitives";
import type { IslandFilter, LabContext } from "./LabPanel";
import { MetricTip, useMetricText } from "./MetricTip";
import { statusOf, type StudentStatus } from "./file/shared";

/** Below this many model-decided turns a score is drawn faint and sorts after the rest. */
export const FEW_TURNS = 20;

type SortKey = "number" | "inCharacter" | "bondFidelity" | "change";
type StatusFilter = "all" | "alive" | "dead";

interface Version {
  island: number;
  s: StudentMetrics;
  status: StudentStatus;
}

interface Row {
  id: StudentId;
  versions: Version[];
}

const ic = (v?: Version) => v?.s.fidelity.inCharacter.value ?? null;
const bf = (v?: Version) => v?.s.bondFidelity.value ?? null;
const changeOf = (r: Row) => (r.versions.length === 2 && ic(r.versions[0]) !== null && ic(r.versions[1]) !== null ? ic(r.versions[1])! - ic(r.versions[0])! : null);

export function Characters({ m, ctx, island }: { m: LabMetrics; ctx: LabContext; island: IslandFilter }) {
  const t = useT();
  const text = useMetricText();
  const both = ctx.islands > 1 && island === "all";
  const [model, setModel] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: both ? "change" : "inCharacter", desc: true });

  const rows = useMemo<Row[]>(() => {
    const byId = new Map<StudentId, Version[]>();
    for (const s of m.students) {
      const v = { island: s.island, s, status: statusOf(ctx.labs[s.island - 1], s.id) };
      byId.set(s.id, [...(byId.get(s.id) ?? []), v].sort((a, b) => a.island - b.island));
    }
    return ROSTER.filter((r) => byId.has(r.id)).map((r) => ({ id: r.id, versions: byId.get(r.id)! }));
  }, [m, ctx.labs]);

  const shown = useMemo(() => {
    const keep = rows.filter(
      (r) =>
        (!model || r.versions.some((v) => v.s.model === model)) &&
        (status === "all" || r.versions.some((v) => v.status.alive === (status === "alive"))),
    );
    const val = (r: Row): number | null => {
      switch (sort.key) {
        case "number":
          return ROSTER.findIndex((x) => x.id === r.id);
        case "inCharacter":
          return mean(r.versions.map(ic));
        case "bondFidelity":
          return mean(r.versions.map(bf));
        case "change":
          return changeOf(r) === null ? null : Math.abs(changeOf(r)!);
      }
    };
    // Rows without a value sort last in either direction; scores on few turns sort after well-measured ones.
    const few = (r: Row) => sort.key !== "number" && r.versions.every((v) => v.s.fidelity.inCharacter.n < FEW_TURNS);
    return keep.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
      if (few(a) !== few(b)) return few(a) ? 1 : -1;
      return sort.desc ? y - x : x - y;
    });
  }, [rows, model, status, sort]);

  const head = (key: SortKey, label: ReactNode, align: "left" | "right" = "left") => (
    <button
      type="button"
      onClick={() => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "number" }))}
      aria-pressed={sort.key === key}
      className={cx("justify-self-start font-mono text-[10px] font-medium uppercase tracking-[0.16em] hover:text-ink", sort.key === key ? "text-ink" : "text-ink-faint", align === "right" && "text-right")}
    >
      {label}
      {sort.key === key && <span aria-hidden> {sort.desc ? "▾" : "▴"}</span>}
    </button>
  );
  const icText = text("inCharacter"), bfText = text("bondFidelity");
  const cols = both ? "grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_64px]" : "grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_92px_92px_minmax(0,1fr)]";

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label={t("labChars.filterModel")} className="flex flex-wrap gap-1">
          <Chip on={!model} onClick={() => setModel(null)}>
            {t("labChars.all")}
          </Chip>
          {ctx.models.map((id) => (
            <Chip key={id} on={model === id} onClick={() => setModel(model === id ? null : id)}>
              <ModelGlyph slot={ctx.slots.get(id)!} label={ctx.labelOf(id)} tone={model === id ? "chalk" : "ink"} size={10} />
            </Chip>
          ))}
        </div>
        <div role="group" aria-label={t("labChars.filterStatus")} className="flex gap-1">
          {(["all", "alive", "dead"] as const).map((k) => (
            <Chip key={k} on={status === k} onClick={() => setStatus(k)}>
              {t(`labChars.status.${k}`)}
            </Chip>
          ))}
        </div>
      </div>
      <p className="mt-2 font-mono text-[11px] text-ink-faint">{both ? t("labChars.noteBoth") : t("labChars.note")}</p>

      <div className={cx("mt-3 grid items-end gap-x-4 border-b-2 border-ink pb-1.5", cols)}>
        {head("number", t("labChars.student"))}
        {both ? (
          <>
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-faint">{t("lab.scope.island", { n: 1 })}</span>
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-faint">{t("lab.scope.island", { n: 2 })}</span>
            <span className="text-right">
              <MetricTip align="right" label={head("change", t("labChars.change"), "right")} def={t("labChars.changeDef")} read={t("labChars.changeRead")} />
            </span>
          </>
        ) : (
          <>
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-faint">{t("labChars.model")}</span>
            <MetricTip label={head("inCharacter", icText.name)} def={icText.def} read={icText.read} />
            <MetricTip label={head("bondFidelity", bfText.name)} def={bfText.def} read={bfText.read} />
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-faint">{t("labChars.statusCol")}</span>
          </>
        )}
      </div>
      {both && (
        <div className="flex justify-end gap-3 pt-1">
          <span className="font-mono text-[10px] text-ink-faint">{t("labChars.cellLegend")}</span>
          <span className="flex gap-1">
            {head("inCharacter", icText.name)}
            <span className="text-ink-faint">·</span>
            {head("bondFidelity", bfText.name)}
          </span>
        </div>
      )}

      {shown.length === 0 && <p className="py-6 font-mono text-[12px] text-ink-faint">{t("labChars.none")}</p>}
      {shown.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => ctx.onStudent(r.id)}
          className={cx("grid items-center gap-x-4 border-b rule-ink py-1.5 text-left hover:bg-ink/[0.04]", cols)}
        >
          <span className="flex min-w-0 items-center gap-3">
            <DossierPhoto id={r.id} width={30} deceased={r.versions.every((v) => !v.status.alive)} />
            <span className="min-w-0">
              <span className="block truncate font-mono text-[12.5px] font-medium text-ink">{nameOf(r.id)}</span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">{t.classLabel(r.id)}</span>
            </span>
          </span>
          {both ? (
            <>
              {[0, 1].map((k) => (
                <VersionCell key={k} v={r.versions[k]} ctx={ctx} />
              ))}
              <ChangeText r={r} />
            </>
          ) : (
            <>
              {r.versions[0].s.model ? (
                <ModelGlyph slot={ctx.slots.get(r.versions[0].s.model)!} label={ctx.labelOf(r.versions[0].s.model)} tone="ink" size={11} />
              ) : (
                <span className="font-mono text-[11px] text-ink-faint">{t("labChars.bot")}</span>
              )}
              <Score v={r.versions[0]} />
              <span className="tnum font-mono text-[12px] text-ink">
                {bf(r.versions[0]) === null ? "—" : `${Math.round(bf(r.versions[0])! * 100)}%`}
                {r.versions[0].s.bondFidelity.n > 0 && <span className="ml-1.5 text-[10px] text-ink-faint">{t("lab.nLabel", { n: r.versions[0].s.bondFidelity.n })}</span>}
              </span>
              <StatusText id={r.id} st={r.versions[0].status} />
            </>
          )}
        </button>
      ))}
    </div>
  );
}

const nameOf = (id: StudentId) => ROSTER.find((r) => r.id === id)?.name ?? id;

function mean(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

const fmtChange = (d: number | null) => (d === null ? "—" : d > 0 ? `+${Math.round(d)}` : String(Math.round(d)));

/**
 * The change in In character between islands. Solid only when the two 95%
 * ranges do not overlap; otherwise faint, with a hover note: on a handful of
 * turns a large gap can still be noise.
 */
function ChangeText({ r }: { r: Row }) {
  const t = useT();
  const d = changeOf(r);
  const [a, b] = r.versions.map((v) => v.s.fidelity.inCharacter.range);
  const apart = d !== null && !!a && !!b && (a[1] < b[0] || b[1] < a[0]);
  return (
    <span
      title={d === null ? undefined : apart ? t("labChars.changeApart") : t("labChars.changeOverlap")}
      className={cx("tnum text-right font-display text-[16px] font-medium", apart ? "text-ink" : "text-ink-faint")}
    >
      {fmtChange(d)}
    </span>
  );
}

/** In character with its n: "71 · n 34", or "—" below two measured behaviours. */
function Score({ v }: { v: Version }) {
  const t = useT();
  const s = v.s.fidelity.inCharacter;
  return (
    <span
      className={cx("tnum font-mono text-[12px]", s.value !== null && s.n < FEW_TURNS ? "text-ink-faint" : "text-ink")}
      title={s.value === null ? t("labChars.tooFew") : s.n < FEW_TURNS ? t("labChars.fewTurns") : undefined}
    >
      {s.value === null ? "—" : Math.round(s.value)}
      <span className="ml-1.5 text-[10px] text-ink-faint">{t("lab.nLabel", { n: s.n })}</span>
    </span>
  );
}

function StatusText({ id, st, short = false }: { id: StudentId; st: StudentStatus; short?: boolean }) {
  const t = useT();
  return st.alive ? (
    <span className="font-mono text-[11px] text-ink-soft">{t("labChars.status.alive")}</span>
  ) : (
    <span className="truncate font-mono text-[11px] text-program">
      {t("labChars.dead", { gender: ROSTER.find((r) => r.id === id)?.gender })}
      {!short && st.killerId ? ` · ${nameOf(st.killerId)}` : ""}
    </span>
  );
}

function VersionCell({ v, ctx }: { v?: Version; ctx: LabContext }) {
  const t = useT();
  if (!v) return <span className="font-mono text-[11px] text-ink-faint">—</span>;
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {v.s.model ? <ModelGlyph slot={ctx.slots.get(v.s.model)!} label={ctx.labelOf(v.s.model)} tone="ink" size={11} /> : <span />}
      <span className="flex items-baseline gap-2">
        <Score v={v} />
        <span className="tnum font-mono text-[11px] text-ink-soft">
          <span className="text-[10px] text-ink-faint">{t("labChars.bondsShort")} </span>
          {bf(v) === null ? "—" : `${Math.round(bf(v)! * 100)}%`}
        </span>
        <StatusText id={v.s.id} st={v.status} short />
      </span>
    </span>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-[24px] items-center border px-2 font-display text-[10.5px] font-semibold uppercase tracking-[0.1em] transition-colors",
        on ? "border-ink bg-ink text-paper" : "border-ink/45 text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
