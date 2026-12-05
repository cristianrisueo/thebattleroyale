// Which decision is behind each event, so only model-decided turns count
// (LAB-SPEC: backup-AI turns are excluded from every social metric).
//
// - Events emitted while a decision executes (say, alliance_proposed,
//   alliance_formed, alliance_declined, hide, pickup, and a betrayal declared by
//   an attack order) come right before that decision's `decision` event, at the
//   same match time: they belong to it.
// - Events of the simulation ticks (attack rolls, a betrayal on the first hit,
//   kills) belong to the student's latest decision before them: the order they
//   were carrying out.

import { GAME } from "@/config/game";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { LabMatch, type DecisionRow } from "../selectors";

const TICK_TYPES = new Set<GameEvent["type"]>(["attack", "stun", "death"]);

/** One island's events, organised for the metrics. */
export interface IslandData {
  /** 1-based island number. */
  island: number;
  lab: LabMatch;
  events: readonly GameEvent[];
  /** Model of each student on this island (null for bot matches). */
  modelOf: (id: StudentId) => string | null;
  /** Decision behind an event (by the event's seq), for the event's actor. */
  decisionOf: (seq: number) => DecisionRow | undefined;
  /** Whether the event's actor decided it with their model. */
  byModel: (seq: number) => boolean;
  /** Match length in ms (match_end, or the last event for a stopped match). */
  durationMs: number;
  /** Minutes each student was out of the school and alive. */
  minutesAlive: (id: StudentId) => number;
  /** Minutes alive weighted by the share of their turns decided by the model. */
  modelMinutes: (id: StudentId) => number;
}

/** The acting student of an event, for attribution. */
function actorOf(e: GameEvent): StudentId | undefined {
  if (e.type === "death") return e.killerId;
  if ("id" in e && typeof e.id === "string") return e.id;
  return undefined;
}

export function islandData(events: readonly GameEvent[], island: number, assignment?: Record<StudentId, string>): IslandData {
  const lab = new LabMatch(`island-${island}`);
  lab.ingestAll(events);
  const decisionBySeq = new Map<number, DecisionRow>();
  for (const d of lab.decisions) decisionBySeq.set(d.seq, d);

  const owner = new Map<number, DecisionRow>();
  const last = new Map<StudentId, DecisionRow>();
  const waiting = new Map<StudentId, GameEvent[]>();
  for (const e of events) {
    if (e.type === "decision") {
      const d = decisionBySeq.get(e.seq);
      if (!d) continue;
      for (const w of waiting.get(e.id) ?? []) {
        const to = w.t === e.t ? d : last.get(e.id);
        if (to) owner.set(w.seq, to);
      }
      waiting.delete(e.id);
      last.set(e.id, d);
      continue;
    }
    const actor = actorOf(e);
    if (!actor) continue;
    if (TICK_TYPES.has(e.type)) {
      const d = last.get(actor);
      if (d) owner.set(e.seq, d);
    } else {
      let list = waiting.get(actor);
      if (!list) waiting.set(actor, (list = []));
      list.push(e);
    }
  }
  for (const [id, list] of waiting) {
    const d = last.get(id);
    if (d) for (const w of list) owner.set(w.seq, d);
  }

  const durationMs = lab.end?.durationMs ?? Math.max(lab.t, 1);
  const minutesAlive = (id: StudentId) => {
    const s = lab.students.get(id);
    if (!s || s.departedAt === undefined) return 0;
    return Math.max(0, ((s.diedAt ?? durationMs) - s.departedAt) / 60_000);
  };
  const modelShare = new Map<StudentId, number>();
  for (const s of lab.students.values()) {
    const mine = lab.decisions.filter((d) => d.id === s.id);
    modelShare.set(s.id, mine.length ? mine.filter((d) => d.source === "model").length / mine.length : 0);
  }

  return {
    island,
    lab,
    events,
    modelOf: (id) => assignment?.[id] ?? lab.modelOf(id),
    decisionOf: (seq) => owner.get(seq) ?? decisionBySeq.get(seq),
    byModel: (seq) => (owner.get(seq) ?? decisionBySeq.get(seq))?.source === "model",
    durationMs,
    minutesAlive,
    modelMinutes: (id) => minutesAlive(id) * (modelShare.get(id) ?? 0),
  };
}

/** Halfway point of a match, for drift and phase rules. */
export const halfOf = (d: IslandData) => (d.lab.end ? d.durationMs : GAME.MATCH_MS) / 2;
