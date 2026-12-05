"use client";

// Character file, part 7: the 3–5 key moments. Each is one of the student's
// own model-decided turns, with what they saw (what woke them, and who was in
// reach), what they said, what they thought and what they did. Moments are
// picked by weight: a betrayal they committed, an out-of-character moment,
// their first reaction to danger, alliance moves, then attacks and messages.
// What students say and think is shown as is, in English, with the EN tag.

import { formatClock } from "@/config/game";
import type { StudentId } from "@/engine/types";
import { useT, type TKey } from "@/i18n";
import type { StudentMetrics } from "@/lab/metrics";
import type { DecisionRow, LabMatch } from "@/lab/selectors";
import { AgentLangTag } from "../../AgentLangTag";
import { NameButton, Part, Quiet } from "./shared";

const MAX_MOMENTS = 4;

type Why = "betrayal" | "ooc" | "threat" | "alliance" | "attack" | "message";
const WEIGHT: Record<Why, number> = { betrayal: 6, ooc: 5, threat: 4, alliance: 3, attack: 2, message: 1 };

/** The student's most telling model-decided turns, oldest first. */
export function keyMoments(lab: LabMatch, s: StudentMetrics): { d: DecisionRow; why: Why }[] {
  const mine = lab.decisions.filter((d) => d.id === s.id && d.source === "model");
  const why = new Map<number, Why>();
  const mark = (seq: number | null | undefined, w: Why) => {
    if (seq === null || seq === undefined) return;
    const cur = why.get(seq);
    if (!cur || WEIGHT[w] > WEIGHT[cur]) why.set(seq, w);
  };
  // The attack decision behind each betrayal it committed.
  for (const b of s.betrayals) mark(mine.filter((d) => d.t <= b.t && d.action === "attack" && d.targetId === b.targetId).at(-1)?.seq, "betrayal");
  for (const m of s.fidelity.moments) mark(m.decisionSeq, "ooc");
  mark(s.threat?.decisionSeq, "threat");
  for (const d of mine) {
    if (d.action === "propose_alliance" || (d.action === "respond_alliance" && d.accept !== undefined)) mark(d.seq, "alliance");
    else if (d.action === "attack") mark(d.seq, "attack");
    else if (d.action === "say" && d.message) mark(d.seq, "message");
  }
  const bySeq = new Map(mine.map((d) => [d.seq, d]));
  return [...why]
    .map(([seq, w]) => ({ d: bySeq.get(seq)!, why: w }))
    .filter((x) => x.d)
    // Heavier first; among equals, a turn with words before a silent one, then the earliest.
    .sort((a, b) => WEIGHT[b.why] - WEIGHT[a.why] || Number(!!b.d.message) - Number(!!a.d.message) || a.d.t - b.d.t)
    .slice(0, MAX_MOMENTS)
    .sort((a, b) => a.d.t - b.d.t);
}

export function KeyMoments({ lab, s, onStudent }: { lab: LabMatch; s: StudentMetrics; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const moments = keyMoments(lab, s);
  return (
    <Part title={t("labFile.moments")} note={t("labFile.turnsN", { n: s.quality.model })}>
      {moments.length === 0 ? (
        <Quiet>{t("labFile.momentsNone")}</Quiet>
      ) : (
        <div className="flex flex-col gap-3">
          {moments.map(({ d, why }) => (
            <Moment key={d.seq} d={d} why={why} onStudent={onStudent} />
          ))}
        </div>
      )}
    </Part>
  );
}

function Moment({ d, why, onStudent }: { d: DecisionRow; why: Why; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const reach = (d.opportunities ?? []).slice(0, 4);
  const row = (label: string, body: React.ReactNode) => (
    <>
      <span className="pt-[1px] font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">{label}</span>
      <span className="min-w-0 font-mono text-[11.5px] leading-[1.5] text-ink">{body}</span>
    </>
  );
  return (
    <div>
      <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
        <span className="tnum">{formatClock(d.t)}</span> · {t(`labFile.why.${why}` as TKey)}
      </p>
      <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1">
        {row(
          t("labFile.saw"),
          <>
            {t(`decision.triggers.${d.trigger}` as TKey)}
            {reach.length > 0 && (
              <>
                {" · "}
                {t("labFile.inReach")}{" "}
                {reach.map((o, i) => (
                  <span key={o.id}>
                    {i > 0 && ", "}
                    <NameButton id={o.id} onStudent={onStudent} />
                    {(o.ally || o.unarmed || o.wounded) && (
                      <span className="text-ink-faint"> ({[o.ally && t("labFile.reach.ally"), o.unarmed && t("labFile.reach.unarmed"), o.wounded && t("labFile.reach.wounded")].filter(Boolean).join(", ")})</span>
                    )}
                  </span>
                ))}
              </>
            )}
          </>,
        )}
        {d.message &&
          row(
            t("labFile.said"),
            <>
              <span lang="en">“{d.message}”</span> <AgentLangTag className="ml-0.5 align-[1px]" />
            </>,
          )}
        {d.thought &&
          row(
            t("labFile.thought"),
            <>
              <span lang="en" className="text-ink-soft">
                “{d.thought}”
              </span>{" "}
              <AgentLangTag className="ml-0.5 align-[1px]" />
            </>,
          )}
        {row(
          t("labFile.did"),
          <>
            {t(`decision.actions.${d.action}` as TKey)}
            {d.action === "respond_alliance" && d.accept !== undefined && ` · ${d.accept ? t("labFile.accepted") : t("labFile.declined")}`}
            {d.targetId && (
              <>
                {" · "}
                <NameButton id={d.targetId} onStudent={onStudent} />
              </>
            )}
            {d.sector && !d.targetId && <span className="text-ink-soft"> · {d.sector}</span>}
          </>,
        )}
      </div>
    </div>
  );
}
