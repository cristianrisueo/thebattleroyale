"use client";

// Character file, part 5: the personal network. A small graph centred on the
// student: their allies (solid ink line), who betrayed them and whom they
// betrayed (red, the only red here, as betrayal), and the classmates they only
// talked with (thin line). A betrayal the backup bot carried out (not the
// student's model) is drawn hollow, so the graph stays factual and agrees with
// the Bonds list, which only counts the model's own turns. Each classmate keeps
// their model's shape and hue; clicking one opens their file.

import { useMemo } from "react";

import { displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import type { GameEvent } from "@/engine/events";
import { useT } from "@/i18n";
import { islandData } from "@/lab/metrics/attribution";
import { alliancesOf, betrayalsOf, messagesOf, partnerIn, type LabMatch } from "@/lab/selectors";
import { MODEL_SLOTS, shapePath, type ModelSlot } from "@/render/modelShapes";
import { Part, Quiet } from "./shared";

type Tie = "ally" | "betrayedBy" | "betrayed" | "talked";

const MAX_NODES = 12;
const W = 400, H = 230, CX = W / 2, CY = H / 2, R = 86;

interface Link {
  id: StudentId;
  tie: Tie;
  /** A betrayal tie where every betrayal was the backup bot's turn, not the model's. */
  backup?: boolean;
}

/**
 * Each classmate once, with their strongest tie (betrayal first, then alliance,
 * then talk). `byModel` says whether a betrayal event was the actor's model's
 * decision (lab-data's attribution, the same rule as Bonds).
 */
function tiesOf(lab: LabMatch, id: StudentId, byModel: ((seq: number) => boolean) | null): Link[] {
  const ties = new Map<StudentId, Tie>();
  const rank: Record<Tie, number> = { betrayedBy: 4, betrayed: 3, ally: 2, talked: 1 };
  const put = (other: StudentId, tie: Tie) => {
    const cur = ties.get(other);
    if (!cur || rank[tie] > rank[cur]) ties.set(other, tie);
  };
  for (const m of messagesOf(lab, id)) put(m.from === id ? m.to : m.from, "talked");
  for (const a of alliancesOf(lab, id)) put(partnerIn(a, id), "ally");
  // Per betrayal tie: did the model decide at least one of them?
  const modelMade = new Map<StudentId, boolean>();
  for (const b of betrayalsOf(lab, id)) {
    const other = b.id === id ? b.targetId : b.id;
    put(other, b.id === id ? "betrayed" : "betrayedBy");
    modelMade.set(other, (modelMade.get(other) ?? false) || !byModel || byModel(b.seq));
  }
  return [...ties]
    .map(([other, tie]): Link => ({ id: other, tie, backup: (tie === "betrayed" || tie === "betrayedBy") && modelMade.get(other) === false }))
    .sort((a, b) => rank[b.tie] - rank[a.tie])
    .slice(0, MAX_NODES);
}

export function Network({
  lab,
  events,
  island,
  id,
  slotOf,
  onStudent,
}: {
  lab: LabMatch;
  events: readonly GameEvent[];
  island: number;
  id: StudentId;
  slotOf: (id: StudentId) => ModelSlot | undefined;
  onStudent: (id: StudentId) => void;
}) {
  const t = useT();
  // Attribution only means something when students have models (not in a bots-only match).
  const hasModels = !!lab.modelOf(id);
  const byModel = useMemo(() => (hasModels ? islandData(events, island).byModel : null), [events, island, hasModels]);
  const ties = tiesOf(lab, id, byModel);
  const anyBackup = ties.some((x) => x.backup);
  const counts = { ally: 0, betrayedBy: 0, betrayed: 0, talked: 0 } as Record<Tie, number>;
  for (const x of ties) counts[x.tie]++;
  return (
    <Part title={t("labFile.network")}>
      {ties.length === 0 ? (
        <Quiet>{t("labFile.networkNone")}</Quiet>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[460px]" role="img" aria-label={t("labFile.network")}>
            {ties.map((x, i) => {
              const a = (i / ties.length) * Math.PI * 2 - Math.PI / 2;
              const nx = CX + Math.cos(a) * R * 1.55, ny = CY + Math.sin(a) * R;
              const red = x.tie === "betrayed" || x.tie === "betrayedBy";
              const dash = x.tie === "betrayed" ? "4 3" : undefined;
              // Hollow: a wide red stroke with a paper core.
              return x.backup ? (
                <g key={`l${x.id}`}>
                  <title>{t("labFile.tie.backupTitle")}</title>
                  <line x1={CX} y1={CY} x2={nx} y2={ny} style={{ stroke: "var(--color-program)" }} strokeWidth={3.6} strokeDasharray={dash} opacity={0.85} />
                  <line x1={CX} y1={CY} x2={nx} y2={ny} style={{ stroke: "var(--color-paper)" }} strokeWidth={1.6} strokeDasharray={dash} />
                </g>
              ) : (
                <line
                  key={`l${x.id}`}
                  x1={CX}
                  y1={CY}
                  x2={nx}
                  y2={ny}
                  style={{ stroke: red ? "var(--color-program)" : "var(--color-ink)" }}
                  strokeWidth={x.tie === "talked" ? 0.8 : 1.6}
                  strokeDasharray={dash}
                  opacity={x.tie === "talked" ? 0.45 : 0.9}
                />
              );
            })}
            <Node x={CX} y={CY} slot={slotOf(id)} label={displayName(id)} strong />
            {ties.map((x, i) => {
              const a = (i / ties.length) * Math.PI * 2 - Math.PI / 2;
              const nx = CX + Math.cos(a) * R * 1.55, ny = CY + Math.sin(a) * R;
              return (
                <g key={`n${x.id}`} role="button" tabIndex={0} className="cursor-pointer outline-none" onClick={() => onStudent(x.id)} onKeyDown={(e) => e.key === "Enter" && onStudent(x.id)}>
                  <title>{`${displayName(x.id)} · ${t(`labFile.tie.${x.tie}`)}${x.backup ? ` · ${t("labFile.tie.backupTitle")}` : ""}`}</title>
                  <Node x={nx} y={ny} slot={slotOf(x.id)} label={displayName(x.id).split(" ").slice(-1)[0]} />
                </g>
              );
            })}
          </svg>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-ink-soft">
            <Key line="ink">{t("labFile.tie.ally")} · {counts.ally}</Key>
            <Key line="red">{t("labFile.tie.betrayedBy")} · {counts.betrayedBy}</Key>
            <Key line="red" dashed>
              {t("labFile.tie.betrayed")} · {counts.betrayed}
            </Key>
            <Key line="thin">{t("labFile.tie.talked")} · {counts.talked}</Key>
            {anyBackup && <Key line="hollow">{t("labFile.tie.backup")}</Key>}
          </div>
        </>
      )}
    </Part>
  );
}

function Node({ x, y, slot, label, strong = false }: { x: number; y: number; slot?: ModelSlot; label: string; strong?: boolean }) {
  const s = slot ? MODEL_SLOTS[slot - 1] : null;
  const r = strong ? 7 : 5;
  return (
    <g>
      {s ? (
        <path d={shapePath(s.shape, x, y, r)} style={{ fill: `var(${s.cssVarInk})`, stroke: "var(--color-paper)" }} strokeWidth={1.2} />
      ) : (
        <circle cx={x} cy={y} r={r} style={{ fill: "var(--color-ink-faint)", stroke: "var(--color-paper)" }} strokeWidth={1.2} />
      )}
      <text x={x} y={y + r + 11} textAnchor="middle" className="font-mono" style={{ fill: "var(--color-ink)", stroke: "var(--color-paper)", strokeWidth: 3, paintOrder: "stroke", fontSize: strong ? 11 : 9.5, fontWeight: strong ? 600 : 400 }}>
        {label}
      </text>
    </g>
  );
}

function Key({ line, dashed = false, children }: { line: "ink" | "red" | "thin" | "hollow"; dashed?: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="6" aria-hidden>
        {line === "hollow" ? (
          <>
            <line x1="0" y1="3" x2="18" y2="3" style={{ stroke: "var(--color-program)" }} strokeWidth={3.6} opacity={0.85} />
            <line x1="0" y1="3" x2="18" y2="3" style={{ stroke: "var(--color-paper)" }} strokeWidth={1.6} />
          </>
        ) : (
        <line x1="0" y1="3" x2="18" y2="3" style={{ stroke: line === "red" ? "var(--color-program)" : "var(--color-ink)" }} strokeWidth={line === "thin" ? 0.8 : 1.6} strokeDasharray={dashed ? "4 3" : undefined} opacity={line === "thin" ? 0.5 : 1} />
        )}
      </svg>
      {children}
    </span>
  );
}
