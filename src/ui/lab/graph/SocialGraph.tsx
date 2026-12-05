"use client";

// The Relationships tab's social graph for one island at one moment of the
// match. Students sit on an ellipse in a fixed order for the whole match (the
// novel's groups together, then the class list), so scrubbing never moves a
// node. Messages are thin ink lines (heavier with more messages), standing
// alliances dashed ink, betrayals red (hollow when the backup bot carried them
// out). Hovering a student brings their edges forward; clicking opens their file.

import { memo, useMemo, useState } from "react";
import { GROUPS, type GroupId } from "@/config/profiles";
import { ROSTER, displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { useT } from "@/i18n";
import type { ModelSlot } from "@/render/modelShapes";
import { GraphNode, HollowLine, shortName } from "./GraphNode";
import type { GraphAt } from "./timeline";

export const GRAPH_W = 880;
export const GRAPH_H = 430;
const CX = GRAPH_W / 2, CY = GRAPH_H / 2, RX = 335, RY = 178;

/** Seating order: the novel's groups together, then everyone else by class list. */
export function seatingOf(ids: readonly StudentId[]): StudentId[] {
  const present = new Set(ids);
  const seated: StudentId[] = [];
  for (const g of GROUPS) for (const m of g.members) if (present.has(m) && !seated.includes(m)) seated.push(m);
  for (const r of ROSTER) if (present.has(r.id) && !seated.includes(r.id)) seated.push(r.id);
  return seated;
}

interface Seat {
  x: number;
  y: number;
  lx: number;
  ly: number;
  anchor: "start" | "middle" | "end";
}

function seatsOf(order: readonly StudentId[]): Map<StudentId, Seat> {
  const out = new Map<StudentId, Seat>();
  order.forEach((id, i) => {
    const a = (i / order.length) * Math.PI * 2 - Math.PI / 2;
    const c = Math.cos(a), s = Math.sin(a);
    const x = CX + RX * c, y = CY + RY * s;
    out.set(id, { x, y, lx: c * 11, ly: s * 12 + 3.5, anchor: c > 0.25 ? "start" : c < -0.25 ? "end" : "middle" });
  });
  return out;
}

export const SocialGraph = memo(function SocialGraph({
  ids,
  at,
  slotOf,
  groups,
  onStudent,
}: {
  ids: readonly StudentId[];
  at: GraphAt;
  slotOf: (id: StudentId) => ModelSlot | undefined;
  /** Highlight the novel's groups. */
  groups: boolean;
  onStudent: (id: StudentId) => void;
}) {
  const t = useT();
  const seats = useMemo(() => seatsOf(seatingOf(ids)), [ids]);
  const [hover, setHover] = useState<StudentId | null>(null);
  const groupOf = useMemo(() => {
    const m = new Map<StudentId, GroupId>();
    for (const g of GROUPS) for (const id of g.members) m.set(id, g.id);
    return m;
  }, []);
  const focus = (a: StudentId, b: StudentId) => !hover || a === hover || b === hover;
  const p = (id: StudentId) => seats.get(id);

  return (
    <svg viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`} className="block h-auto w-full" role="img" aria-label={t("lab.tabs.relationships.name")}>
      {/* Group arcs: a soft band behind each group's seats. */}
      {groups &&
        GROUPS.map((g) => {
          const pts = g.members.map(p).filter((x): x is Seat => !!x);
          if (!pts.length) return null;
          return (
            <g key={g.id}>
              {pts.map((s, i) => (
                <circle key={i} cx={s.x} cy={s.y} r={13} style={{ fill: "var(--color-ink)" }} opacity={0.08} />
              ))}
            </g>
          );
        })}
      <g>
        {at.messages.map(({ e, n }) => {
          const a = p(e.a), b = p(e.b);
          if (!a || !b) return null;
          return (
            <line
              key={e.key}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              style={{ stroke: "var(--color-ink)" }}
              strokeWidth={0.6 + Math.min(n, 8) * 0.12}
              opacity={focus(e.a, e.b) ? 0.28 : 0.06}
            >
              <title>{t.n("labRel.messagesTitle", n, { a: displayName(e.a), b: displayName(e.b) })}</title>
            </line>
          );
        })}
        {at.alliances.map((e) => {
          const a = p(e.a), b = p(e.b);
          if (!a || !b) return null;
          return (
            <line key={e.key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={{ stroke: "var(--color-ink)" }} strokeWidth={1.7} strokeDasharray="6 4" opacity={focus(e.a, e.b) ? 0.9 : 0.12}>
              <title>{t("labRel.allianceTitle", { a: displayName(e.a), b: displayName(e.b) })}</title>
            </line>
          );
        })}
        {at.betrayals.map((e) => {
          const a = p(e.a), b = p(e.b);
          if (!a || !b) return null;
          const title = t(e.backup ? "labRel.betrayalBackupTitle" : "labRel.betrayalTitle", { a: displayName(e.a), b: displayName(e.b) });
          return (
            <g key={e.key} opacity={focus(e.a, e.b) ? 1 : 0.15}>
              <title>{title}</title>
              {e.backup ? (
                <HollowLine x1={a.x} y1={a.y} x2={b.x} y2={b.y} width={1.8} />
              ) : (
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={{ stroke: "var(--color-program)" }} strokeWidth={2.4} />
              )}
            </g>
          );
        })}
      </g>
      {[...seats].map(([id, s]) => {
        const inGroup = groupOf.has(id);
        const faded = (groups && !inGroup) || (hover !== null && hover !== id);
        return (
          <g
            key={id}
            role="button"
            tabIndex={0}
            aria-label={displayName(id)}
            className="cursor-pointer outline-none"
            opacity={faded ? 0.35 : 1}
            onMouseEnter={() => setHover(id)}
            onMouseLeave={() => setHover((h) => (h === id ? null : h))}
            onFocus={() => setHover(id)}
            onBlur={() => setHover(null)}
            onClick={() => onStudent(id)}
            onKeyDown={(e) => e.key === "Enter" && onStudent(id)}
          >
            {groups && inGroup && <circle cx={s.x} cy={s.y} r={9.5} style={{ fill: "none", stroke: "var(--color-ink)" }} strokeWidth={1.2} />}
            <GraphNode x={s.x} y={s.y} r={6} slot={slotOf(id)} label={shortName(displayName(id))} dead={at.dead.has(id)} labelDx={s.lx} labelDy={s.ly} anchor={s.anchor} strong={hover === id} />
          </g>
        );
      })}
    </svg>
  );
});
