// The Relationships graph's edges over time, precomputed once per match (and
// island) so scrubbing only filters arrays: no event replay per frame.
//
// - Alliances: a span from formed to ended (betrayal or death); drawn while standing.
// - Betrayals: from their time on, for good.
// - Messages: one edge per pair (says and proposal messages, either direction),
//   from the pair's first message on, with the count so far.
// - Deaths: each student's death time, to fade the node.
//
// The graph shows everything that happened (factual). A betrayal the backup
// bot carried out is flagged so it can be drawn hollow, as in the character
// file; the network metrics (Centrality, Isolation, Clusters) only count
// model-decided turns (lab-data, src/lab/metrics/network.ts).

import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { islandData } from "@/lab/metrics/attribution";
import type { LabMatch } from "@/lab/selectors";

export interface AllianceEdge {
  key: string;
  a: StudentId;
  b: StudentId;
  from: number;
  /** End time (match ms), undefined while standing. */
  to?: number;
  end?: "betrayal" | "death";
}

export interface BetrayalEdge {
  key: string;
  /** Betrayer. */
  a: StudentId;
  b: StudentId;
  t: number;
  /** Carried out by the backup bot, not the betrayer's model. */
  backup: boolean;
}

export interface MessageEdge {
  key: string;
  a: StudentId;
  b: StudentId;
  /** Times of every message between the two, ascending. */
  times: number[];
}

export interface EdgeTimeline {
  /** Match time covered so far (ms): the end, or now while live. */
  end: number;
  alliances: AllianceEdge[];
  betrayals: BetrayalEdge[];
  messages: MessageEdge[];
  deaths: Map<StudentId, number>;
}

const pairKey = (a: StudentId, b: StudentId) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function edgeTimeline(lab: LabMatch, events: readonly GameEvent[], island: number): EdgeTimeline {
  const hasModels = lab.decisions.some((d) => d.model);
  const byModel = hasModels ? islandData(events, island).byModel : null;
  const alliances = lab.alliances.map((x) => ({ key: `a${x.seq}`, a: x.proposer, b: x.acceptor, from: x.formedAt, to: x.endedAt, end: x.end }));
  const betrayals = lab.betrayals.map((x) => ({ key: `b${x.seq}`, a: x.id, b: x.targetId, t: x.t, backup: !!byModel && !byModel(x.seq) }));
  const pairs = new Map<string, MessageEdge>();
  for (const m of lab.messages) {
    const k = pairKey(m.from, m.to);
    let e = pairs.get(k);
    if (!e) pairs.set(k, (e = { key: `m${k}`, a: m.from, b: m.to, times: [] }));
    e.times.push(m.t);
  }
  const deaths = new Map(lab.deaths.map((d) => [d.id, d.t] as const));
  return { end: Math.max(1, lab.end?.durationMs ?? lab.t), alliances, betrayals, messages: [...pairs.values()], deaths };
}

/** How many of a sorted array are ≤ t (binary search). */
export function countUpTo(times: readonly number[], t: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface GraphAt {
  alliances: AllianceEdge[];
  betrayals: BetrayalEdge[];
  messages: { e: MessageEdge; n: number }[];
  dead: Set<StudentId>;
}

/** What the graph shows at match time t. */
export function graphAt(tl: EdgeTimeline, t: number): GraphAt {
  const alliances = tl.alliances.filter((x) => x.from <= t && (x.to === undefined || x.to > t));
  const betrayals = tl.betrayals.filter((x) => x.t <= t);
  const messages: GraphAt["messages"] = [];
  for (const e of tl.messages) {
    const n = countUpTo(e.times, t);
    if (n) messages.push({ e, n });
  }
  const dead = new Set<StudentId>();
  for (const [id, at] of tl.deaths) if (at <= t) dead.add(id);
  return { alliances, betrayals, messages, dead };
}
