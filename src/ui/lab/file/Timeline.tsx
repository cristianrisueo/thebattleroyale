"use client";

// Character file, part 6: the social timeline on a horizontal strip, from the
// start of the match to its end (or now, while live). One lane per kind:
// alliances as spans (from formed to ended), proposals and messages as ticks,
// attacks as ink marks, betrayals and the death in red. Hover a mark for what
// it was.

import { displayName } from "@/config/roster";
import { formatClock } from "@/config/game";
import type { StudentId } from "@/engine/types";
import { useT } from "@/i18n";
import { alliancesOf, betrayalsOf, messagesOf, partnerIn, proposalsOf, type LabMatch } from "@/lab/selectors";
import { Part, Quiet } from "./shared";

interface Mark {
  t: number;
  /** Ends for spans (alliances). */
  t2?: number;
  title: string;
}

export function Timeline({ lab, id }: { lab: LabMatch; id: StudentId }) {
  const t = useT();
  const end = Math.max(1, lab.t);
  const death = lab.deaths.find((d) => d.id === id);
  const alliances: Mark[] = alliancesOf(lab, id).map((a) => ({
    t: a.formedAt,
    t2: a.endedAt ?? end,
    title: `${formatClock(a.formedAt)} · ${t("labFile.strip.allied", { name: displayName(partnerIn(a, id)) })}`,
  }));
  const proposals: Mark[] = proposalsOf(lab, id, "out").map((p) => ({ t: p.t, title: `${formatClock(p.t)} · ${t("labFile.strip.proposed", { name: displayName(p.to) })}` }));
  const messages: Mark[] = messagesOf(lab, id)
    .filter((m) => m.from === id && m.kind === "say")
    .map((m) => ({ t: m.t, title: `${formatClock(m.t)} · ${t("labFile.strip.said", { name: displayName(m.to) })}` }));
  const attacks: Mark[] = (lab.students.get(id)?.timeline ?? [])
    .filter((r) => r.role === "actor" && r.event.type === "attack")
    .map((r) => ({ t: r.t, title: `${formatClock(r.t)} · ${t("labFile.strip.attacked", { name: displayName((r.event as { targetId: StudentId }).targetId) })}` }));
  const betrayals: Mark[] = betrayalsOf(lab, id).map((b) => ({
    t: b.t,
    title: `${formatClock(b.t)} · ${b.id === id ? t("labFile.strip.betrayed", { name: displayName(b.targetId) }) : t("labFile.strip.betrayedBy", { name: displayName(b.id) })}`,
  }));
  const any = alliances.length + proposals.length + messages.length + attacks.length + betrayals.length > 0;
  const x = (ms: number) => `${Math.max(0, Math.min(1, ms / end)) * 100}%`;

  const lane = (label: string, marks: Mark[], kind: "span" | "tick" | "attack" | "red") => (
    <div className="grid grid-cols-[86px_minmax(0,1fr)] items-center gap-x-3">
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">{label}</span>
      <div className="relative h-3 border-b border-ink/15">
        {marks.map((m, i) =>
          kind === "span" ? (
            <span key={i} title={m.title} className="absolute top-[3px] h-[6px] bg-ink-soft" style={{ left: x(m.t), width: `max(3px, calc(${x(m.t2!)} - ${x(m.t)}))` }} />
          ) : (
            <span
              key={i}
              title={m.title}
              className={kind === "red" ? "absolute top-0 h-3 w-[3px] -translate-x-1/2 bg-program" : kind === "attack" ? "absolute top-[2px] h-2 w-[2px] -translate-x-1/2 bg-ink" : "absolute top-[3px] h-[6px] w-px -translate-x-1/2 bg-ink-soft"}
              style={{ left: x(m.t) }}
            />
          ),
        )}
      </div>
    </div>
  );

  return (
    <Part title={t("labFile.timeline")}>
      {!any ? (
        <Quiet>{t("labFile.timelineNone")}</Quiet>
      ) : (
        <div className="flex flex-col gap-1">
          {lane(t("labFile.strip.alliances"), alliances, "span")}
          {lane(t("labFile.strip.proposals"), proposals, "tick")}
          {lane(t("labFile.strip.messages"), messages, "tick")}
          {lane(t("labFile.strip.attacks"), attacks, "attack")}
          {lane(t("labFile.strip.betrayals"), betrayals, "red")}
          <div className="grid grid-cols-[86px_minmax(0,1fr)] gap-x-3">
            <span />
            <div className="relative flex h-4 justify-between font-mono text-[9.5px] text-ink-faint">
              <span>0:00</span>
              {/* A death near the end takes the end label's place; earlier ones float at their time. */}
              {death && death.t / end > 0.8 ? (
                <span className="font-semibold text-program">× {t("labFile.strip.diedAt", { time: formatClock(death.t) })}</span>
              ) : (
                <span>{formatClock(end)}</span>
              )}
              {death && death.t / end <= 0.8 && (
                <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap bg-paper px-1 font-semibold text-program" style={{ left: x(death.t) }}>
                  × {t("labFile.strip.diedAt", { time: formatClock(death.t) })}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </Part>
  );
}
