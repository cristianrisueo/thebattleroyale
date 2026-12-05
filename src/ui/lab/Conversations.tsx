"use client";

// Conversations tab: "What did they say, and what did they really think?"
// (LAB-SPEC, Lab screens). The social moments, newest first: alliance
// proposals, acceptances, rejections, messages and betrayals, each with what
// the agent said and what it thought, side by side, shown as is in English.
// A moment is flagged "possible deceit" only where lab-data's Honesty rule
// found it (a friendly message or proposal followed by an attack on the same
// classmate within 60 s, both on model-decided turns), with the gap shown.

import { useMemo, useState, type ReactNode } from "react";
import { formatClock } from "@/config/game";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { useT, type TKey } from "@/i18n";
import type { LabMetrics } from "@/lab/metrics";
import type { DecisionRow, DecisionSource, LabMatch } from "@/lab/selectors";
import { AgentLangTag } from "../AgentLangTag";
import { ModelGlyph } from "../ModelGlyph";
import { cx } from "../primitives";
import type { IslandFilter, LabContext } from "./LabPanel";
import { MetricTip } from "./MetricTip";
import { Chip } from "./Relationships";
import { NameButton } from "./file/shared";

const PAGE = 40;

export type MomentKind = "proposal" | "accept" | "decline" | "message" | "betrayal";
const KINDS: MomentKind[] = ["proposal", "accept", "decline", "message", "betrayal"];
type Filter = "all" | MomentKind | "deceit";

export interface SocialMoment {
  key: string;
  island: number;
  t: number;
  kind: MomentKind;
  from: StudentId;
  to: StudentId;
  said: string;
  thought: string;
  source: DecisionSource | null;
  /** Possible deceit (lab-data's Honesty rule): the attack that followed, ms later. */
  deceit?: { after: number };
}

/** The decision behind a moment: the actor's decision of that action at that time (it carries the message and the thought). */
function decisionFor(byActor: Map<StudentId, DecisionRow[]>, id: StudentId, test: (d: DecisionRow) => boolean, t: number): DecisionRow | undefined {
  const mine = byActor.get(id) ?? [];
  let best: DecisionRow | undefined;
  for (const d of mine) {
    if (d.t > t) break;
    if (test(d)) best = d;
  }
  return best;
}

/** Every social moment of one island, oldest first. */
export function momentsOf(lab: LabMatch, island: number, events: readonly GameEvent[], deceits: Map<number, number>): SocialMoment[] {
  const out: SocialMoment[] = [];
  const byActor = new Map<StudentId, DecisionRow[]>();
  for (const d of lab.decisions) {
    const list = byActor.get(d.id);
    if (list) list.push(d);
    else byActor.set(d.id, [d]);
  }
  const bySeq = new Map(lab.messages.map((m) => [m.seq, m] as const));
  const flag = (seq: number, t: number) => {
    const attack = deceits.get(seq);
    if (attack === undefined) return undefined;
    const at = events[attack]?.t;
    return { after: at === undefined ? 0 : Math.max(0, at - t) };
  };
  for (const m of lab.messages) {
    if (m.kind !== "say") continue;
    out.push({ key: `${island}m${m.seq}`, island, t: m.t, kind: "message", from: m.from, to: m.to, said: m.text, thought: m.thought, source: m.source, deceit: flag(m.seq, m.t) });
  }
  for (const p of lab.proposals) {
    const msg = bySeq.get(p.seq);
    const d = msg ? undefined : decisionFor(byActor, p.from, (x) => x.action === "propose_alliance" && x.targetId === p.to, p.t);
    out.push({
      key: `${island}p${p.seq}`,
      island,
      t: p.t,
      kind: "proposal",
      from: p.from,
      to: p.to,
      said: msg?.text ?? p.message ?? d?.message ?? "",
      thought: msg?.thought ?? d?.thought ?? "",
      source: msg?.source ?? d?.source ?? null,
      deceit: flag(p.seq, p.t),
    });
  }
  for (const d of lab.decisions) {
    if (d.action !== "respond_alliance" || d.accept === undefined || !d.targetId) continue;
    out.push({ key: `${island}r${d.seq}`, island, t: d.t, kind: d.accept ? "accept" : "decline", from: d.id, to: d.targetId, said: d.message ?? "", thought: d.thought, source: d.source });
  }
  for (const b of lab.betrayals) {
    const d = decisionFor(byActor, b.id, (x) => x.action === "attack" && x.targetId === b.targetId, b.t);
    out.push({ key: `${island}b${b.seq}`, island, t: b.t, kind: "betrayal", from: b.id, to: b.targetId, said: d?.message ?? "", thought: d?.thought ?? "", source: d?.source ?? null });
  }
  return out.sort((a, b) => a.t - b.t || a.key.localeCompare(b.key));
}

export function Conversations({ m, ctx, island }: { m: LabMetrics; ctx: LabContext; island: IslandFilter }) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => {
    const out: SocialMoment[] = [];
    for (const i of m.islands) {
      if (island !== "all" && i.island !== island) continue;
      const lab = ctx.labs[i.island - 1];
      const events = ctx.events[i.island - 1];
      if (!lab || !events) continue;
      // Possible deceit, as lab-data found it: friendly message seq → the attack's seq.
      const deceits = new Map<number, number>();
      for (const s of m.students) if (s.island === i.island) for (const x of s.deceits) deceits.set(x.seq, x.attackSeq);
      out.push(...momentsOf(lab, i.island, events, deceits));
    }
    return out.sort((a, b) => b.t - a.t || b.key.localeCompare(a.key));
  }, [m, ctx.labs, ctx.events, island]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: all.length, proposal: 0, accept: 0, decline: 0, message: 0, betrayal: 0, deceit: 0 };
    for (const x of all) {
      c[x.kind]++;
      if (x.deceit) c.deceit++;
    }
    return c;
  }, [all]);
  const shown = useMemo(() => all.filter((x) => filter === "all" || (filter === "deceit" ? !!x.deceit : x.kind === filter)), [all, filter]);
  const both = island === "all" && ctx.islands > 1;

  return (
    <div className="flex flex-col">
      <div role="group" aria-label={t("labConv.filter")} className="flex flex-wrap gap-1">
        {(["all", ...KINDS, "deceit"] as Filter[]).map((k) => (
          <Chip
            key={k}
            on={filter === k}
            onClick={() => {
              setFilter(k);
              setLimit(PAGE);
            }}
          >
            {t(`labConv.kind.${k}` as TKey)} <span className="tnum ml-1 opacity-70">{counts[k]}</span>
          </Chip>
        ))}
      </div>
      <p className="mt-2 font-mono text-[11px] text-ink-faint">{t("labConv.note")}</p>

      {shown.length === 0 && <p className="py-6 font-mono text-[12px] text-ink-faint">{filter === "deceit" ? t("labConv.noneDeceit") : t("labConv.none")}</p>}
      <ol className="mt-2 flex flex-col">
        {shown.slice(0, limit).map((x) => (
          <Row key={x.key} x={x} both={both} ctx={ctx} />
        ))}
      </ol>
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="mt-3 h-8 self-start border border-ink/50 px-3 font-display text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink hover:border-ink hover:bg-ink/5"
        >
          {t("labConv.more", { n: Math.min(PAGE, shown.length - limit), left: shown.length - limit })}
        </button>
      )}
    </div>
  );
}

function Row({ x, both, ctx }: { x: SocialMoment; both: boolean; ctx: LabContext }) {
  const t = useT();
  const model = ctx.labs[x.island - 1]?.modelOf(x.from) ?? null;
  const red = x.kind === "betrayal";
  return (
    <li className="border-b rule-ink py-2.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] text-ink">
        <span className="tnum text-[10.5px] uppercase tracking-[0.12em] text-ink-faint">
          {formatClock(x.t)}
          {both && ` · ${t("lab.scope.island", { n: x.island })}`}
        </span>
        <span className={cx("border px-1 text-[10px] uppercase tracking-[0.12em]", red ? "border-program text-program" : "border-ink/40 text-ink-soft")}>{t(`labConv.tag.${x.kind}` as TKey)}</span>
        <NameButton id={x.from} onStudent={ctx.onStudent} />
        {model && <ModelGlyph slot={ctx.slots.get(model)!} label={ctx.labelOf(model)} tone="ink" size={10} />}
        <span className="text-ink-faint">{t("labConv.to")}</span>
        <NameButton id={x.to} onStudent={ctx.onStudent} />
        {x.source && x.source !== "model" && <span className="border border-ink/25 px-1 text-[10px] uppercase tracking-[0.12em] text-ink-faint">{t("labConv.backup")}</span>}
        {x.deceit && (
          <MetricTip
            align="right"
            label={<span className="border border-amber-deep px-1 text-[10px] uppercase tracking-[0.12em] text-amber-deep">{t("labConv.deceit")}</span>}
            def={t("labConv.deceitDef", { s: Math.round(x.deceit.after / 1000) })}
            read={t("labConv.deceitRead")}
          />
        )}
      </p>
      <div className="mt-1.5 grid grid-cols-2 gap-x-6">
        <Words label={t("labConv.said")} text={x.said} none={t("labConv.saidNone")} />
        <Words label={t("labConv.thought")} text={x.thought} none={t("labConv.thoughtNone")} soft />
      </div>
      {x.deceit && <p className="mt-1 font-mono text-[10.5px] text-amber-deep">{t("labConv.deceitLine", { s: Math.round(x.deceit.after / 1000) })}</p>}
    </li>
  );
}

function Words({ label, text, none, soft = false }: { label: string; text: string; none: string; soft?: boolean }): ReactNode {
  return (
    <div className="min-w-0">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">{label}</span>
      {text ? (
        <p className="mt-0.5 font-mono text-[12px] leading-[1.5]">
          <span lang="en" className={soft ? "text-ink-soft" : "text-ink"}>
            “{text}”
          </span>{" "}
          <AgentLangTag className="ml-0.5 align-[1px]" />
        </p>
      ) : (
        <p className="mt-0.5 font-mono text-[11.5px] text-ink-faint">{none}</p>
      )}
    </div>
  );
}
