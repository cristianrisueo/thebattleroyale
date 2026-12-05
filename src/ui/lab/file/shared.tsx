"use client";

// Small pieces shared by the Characters tab and the character file: a
// student's status on an island, a name that opens a file, section headings,
// and the level scale used to draw a behaviour's observed rate next to the
// level the student's profile expects.

import type { ReactNode } from "react";
import { displayName } from "@/config/roster";
import { LEVELS, type Behaviour, type Level } from "@/config/profiles";
import type { StudentId } from "@/engine/types";
import { LEVEL_THRESHOLDS } from "@/lab/metrics";
import type { LabMatch } from "@/lab/selectors";
import { Label, cx } from "../../primitives";

export interface StudentStatus {
  alive: boolean;
  /** Death time (match ms), cause and killer when dead. */
  t?: number;
  cause?: "combat" | "zone" | "time" | string;
  killerId?: StudentId;
}

/** A student's status on an island, from its lab data. */
export function statusOf(lab: LabMatch | undefined, id: StudentId): StudentStatus {
  const d = lab?.deaths.find((x) => x.id === id);
  if (!d) return { alive: true };
  return { alive: false, t: d.t, cause: d.cause, killerId: d.killerId };
}

/** A classmate's name as a button that opens their file. */
export function NameButton({ id, onStudent, className }: { id: StudentId; onStudent: (id: StudentId) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => onStudent(id)}
      className={cx("text-left font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink", className)}
    >
      {displayName(id)}
    </button>
  );
}

/** A part of the file: a small heading, an optional sample-size note, and its content. */
export function Part({ title, note, children, className }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("border-t rule-ink pt-3", className)}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <Label>{title}</Label>
        {note && <span className="tnum font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** A line of muted text, for empty parts. */
export function Quiet({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[11.5px] leading-[1.5] text-ink-faint">{children}</p>;
}

/**
 * Where a rate sits on the four-level scale (0–1): each level takes a quarter,
 * and the rate moves linearly inside its level's band of LEVEL_THRESHOLDS. So
 * the observed bar and the expected mark share one axis, whatever the behaviour.
 */
export function levelPosition(b: Behaviour, rate: number): number {
  const [a, m, h] = LEVEL_THRESHOLDS[b];
  const edges = [0, a, m, h, 1];
  for (let i = 0; i < 4; i++) {
    const lo = edges[i], hi = edges[i + 1];
    if (rate < hi || i === 3) return (i + Math.max(0, Math.min(1, hi > lo ? (rate - lo) / (hi - lo) : 0))) / 4;
  }
  return 1;
}

/** The centre of a level's band on the same axis. */
export const levelCentre = (l: Level) => (LEVELS.indexOf(l) + 0.5) / 4;
