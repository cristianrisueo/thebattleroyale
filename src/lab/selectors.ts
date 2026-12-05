// Lab data layer, pure part: turns one match's event stream into the data the
// lab renders. No React, no DOM: the same class runs on the live stream (via
// src/lab/store.ts), on a saved log, and in scripts (scripts/lab-fixture.ts).
//
// Incremental: `ingest` takes each event once, in `seq` order, and updates
// every derived list in O(1) amortised. `version` bumps on every event so the
// store can throttle re-renders. Metric formulas live elsewhere (metrics task);
// this file only organises the facts.

import type { WeaponId } from "@/config/weapons";
import type { AttackOpportunity, DecisionOutcome, DeathCause, GameEvent } from "@/engine/events";
import type { ActionKind, DecisionTrigger, StudentId } from "@/engine/types";

type Ev<T extends GameEvent["type"]> = Extract<GameEvent, { type: T }>;

// ───────── Row types ─────────

/**
 * Who decided a turn (LAB-SPEC: decided by the model, backup AI or rescue).
 * - model: the LLM answered (`outcome: "ok"`);
 * - backup: the heuristic decided: a bot-controlled student, an interim move
 *   while the model is thinking, or a fallback (timeout, refusal, invalid, error);
 * - rescue: the engine pulled the student out of a closing zone (`zone_override`).
 * Only `model` turns count for the lab's metrics.
 */
export type DecisionSource = "model" | "backup" | "rescue";

export function decisionSource(outcome: DecisionOutcome): DecisionSource {
  if (outcome === "ok") return "model";
  if (outcome === "zone_override") return "rescue";
  return "backup";
}

export interface DecisionRow {
  seq: number;
  t: number;
  id: StudentId;
  trigger: DecisionTrigger;
  action: ActionKind;
  targetId?: StudentId;
  sector?: string;
  thought: string;
  message?: string;
  accept?: boolean;
  outcome: DecisionOutcome;
  source: DecisionSource;
  /** Model that decided (only for `source: "model"`). */
  model: string | null;
  latencyMs?: number;
  costUsd?: number;
  detail?: string;
  /** Refusal detail when the model refused and the backup decided (`fallback_refusal`). */
  refusal?: string;
  /** Classmates in reach when it decided (absent in logs recorded before BRLAB-5). */
  opportunities?: AttackOpportunity[];
}

/** A message: what was said, and the thought of the decision that sent it. */
export interface MessageRow {
  seq: number;
  t: number;
  from: StudentId;
  to: StudentId;
  /** `say`, or the message carried by an alliance proposal. */
  kind: "say" | "proposal";
  text: string;
  /** The sender's thought on the decision that produced the message ("" until it arrives). */
  thought: string;
  /** seq of that decision (null until it arrives). */
  decisionSeq: number | null;
  source: DecisionSource | null;
}

export type ProposalAnswer = "accepted" | "declined";

export interface ProposalRow {
  seq: number;
  t: number;
  from: StudentId;
  to: StudentId;
  message?: string;
  answer?: ProposalAnswer;
  answeredAt?: number;
  /** seq of the alliance it formed, when accepted. */
  allianceSeq?: number;
}

/** How an alliance ended. Alliances without `end` were still standing (or the match is live). */
export type AllianceEnd = "betrayal" | "death";

export interface AllianceRow {
  /** seq of the `alliance_formed` event (unique key). */
  seq: number;
  formedAt: number;
  /** Who proposed. */
  proposer: StudentId;
  /** Who accepted. */
  acceptor: StudentId;
  proposalSeq: number | null;
  endedAt?: number;
  end?: AllianceEnd;
  /** Betrayal: who attacked whom. Death: who died first. */
  by?: StudentId;
  victim?: StudentId;
}

export interface BetrayalRow {
  seq: number;
  t: number;
  id: StudentId;
  targetId: StudentId;
  /** seq of the alliance it broke (null if none was found, which should not happen). */
  allianceSeq: number | null;
  /** Students alive when it happened (Betrayal timing). */
  alive: number;
}

export interface DeathRow {
  seq: number;
  t: number;
  id: StudentId;
  cause: DeathCause;
  killerId?: StudentId;
  weapon?: WeaponId;
  sector: string;
  /** Students alive after this death. */
  alive: number;
}

/** One entry in a student's timeline: an event they did (`actor`) or that happened to them (`target`). */
export interface TimelineRow {
  seq: number;
  t: number;
  role: "actor" | "target";
  event: GameEvent;
}

export interface StudentLab {
  id: StudentId;
  alive: boolean;
  departedAt?: number;
  weapon: WeaponId;
  diedAt?: number;
  cause?: DeathCause;
  killerId?: StudentId;
  kills: number;
  /** Current allies. */
  allies: Set<StudentId>;
  hiding: boolean;
  decisions: number;
  timeline: TimelineRow[];
}

// ───────── LabMatch ─────────

/** Every event field that names a second student. */
function otherOf(e: GameEvent): StudentId | undefined {
  switch (e.type) {
    case "decision":
    case "spotted":
    case "attack":
    case "stun":
    case "say":
    case "alliance_proposed":
    case "alliance_formed":
    case "alliance_declined":
    case "betrayal":
      return e.targetId;
    case "death":
      return e.killerId;
    case "pickup":
      return e.fromId;
    case "first_danger":
      return e.sourceId;
    default:
      return undefined;
  }
}

/** Derived lab data for one match, keyed by `key` (live runner, island, archived session…). */
export class LabMatch {
  readonly key: string;
  start: Ev<"match_start"> | null = null;
  end: Ev<"match_end"> | null = null;
  /** Match time of the latest event. */
  t = 0;
  /** Number of events ingested (also the next expected seq). */
  events = 0;
  /** Bumps on every ingested event. */
  version = 0;

  readonly students = new Map<StudentId, StudentLab>();
  readonly decisions: DecisionRow[] = [];
  readonly messages: MessageRow[] = [];
  readonly proposals: ProposalRow[] = [];
  readonly alliances: AllianceRow[] = [];
  readonly betrayals: BetrayalRow[] = [];
  readonly deaths: DeathRow[] = [];
  readonly refusals: Ev<"refusal">[] = [];
  /** Each student's first danger (BRLAB-5), by student. */
  readonly firstDanger = new Map<StudentId, Ev<"first_danger">>();

  /** Counters, comparable with MatchLog's. */
  alliancesFormed = 0;
  alliancesBroken = 0;
  get deathCount(): number {
    return this.deaths.length;
  }
  get aliveCount(): number {
    let n = 0;
    for (const s of this.students.values()) if (s.alive) n++;
    return n;
  }

  private alive = 0;
  private lastSeq = -1;
  /** Messages and proposals waiting for the decision that carries their thought. */
  private waiting = new Map<StudentId, { t: number; msg?: MessageRow; proposal?: ProposalRow }>();
  private pendingRefusal = new Map<StudentId, string>();
  /** Open proposals by "from>to". */
  private openProposals = new Map<string, ProposalRow>();
  /** Standing alliances by student. */
  private standing = new Map<StudentId, AllianceRow[]>();

  constructor(key: string) {
    this.key = key;
  }

  /** Feed a batch (backlog or saved log). */
  ingestAll(events: readonly GameEvent[]): void {
    for (const e of events) this.ingest(e);
  }

  /** Feed one event. Events at or below the last seen seq are ignored (safe to replay a backlog). */
  ingest(e: GameEvent): boolean {
    if (e.seq <= this.lastSeq) return false;
    this.lastSeq = e.seq;
    this.events++;
    this.version++;
    this.t = Math.max(this.t, e.t);

    if (e.type === "match_start") {
      this.start = e;
      for (const id of e.departureOrder) this.student(id, e.weapons[id]);
      this.alive = e.departureOrder.length;
      return true;
    }
    if ("id" in e && typeof e.id === "string") {
      this.timeline(e.id, e, "actor");
      const other = otherOf(e);
      if (other && other !== e.id) this.timeline(other, e, "target");
    }

    switch (e.type) {
      case "depart": {
        const s = this.student(e.id, e.weapon);
        s.departedAt = e.t;
        break;
      }
      case "decision":
        this.onDecision(e);
        break;
      case "refusal":
        this.refusals.push(e);
        this.pendingRefusal.set(e.id, e.detail ?? "refused");
        break;
      case "say": {
        const msg: MessageRow = { seq: e.seq, t: e.t, from: e.id, to: e.targetId, kind: "say", text: e.text, thought: "", decisionSeq: null, source: null };
        this.messages.push(msg);
        this.waiting.set(e.id, { t: e.t, msg });
        break;
      }
      case "alliance_proposed": {
        const p: ProposalRow = { seq: e.seq, t: e.t, from: e.id, to: e.targetId };
        this.proposals.push(p);
        this.openProposals.set(`${e.id}>${e.targetId}`, p);
        this.waiting.set(e.id, { t: e.t, proposal: p });
        break;
      }
      case "alliance_formed": {
        // id accepted the proposal of targetId.
        this.alliancesFormed++;
        const p = this.answer(e.targetId, e.id, "accepted", e.t);
        const a: AllianceRow = { seq: e.seq, formedAt: e.t, proposer: e.targetId, acceptor: e.id, proposalSeq: p?.seq ?? null };
        if (p) p.allianceSeq = e.seq;
        this.alliances.push(a);
        this.stand(e.id, a);
        this.stand(e.targetId, a);
        this.students.get(e.id)?.allies.add(e.targetId);
        this.students.get(e.targetId)?.allies.add(e.id);
        break;
      }
      case "alliance_declined":
        // id declined the proposal of targetId.
        this.answer(e.targetId, e.id, "declined", e.t);
        break;
      case "betrayal": {
        this.alliancesBroken++;
        let broken: AllianceRow | null = null;
        for (const a of [...(this.standing.get(e.id) ?? [])]) {
          if (a.proposer !== e.targetId && a.acceptor !== e.targetId) continue;
          this.close(a, "betrayal", e.t, e.id, e.targetId);
          broken = a;
        }
        this.students.get(e.id)?.allies.delete(e.targetId);
        this.students.get(e.targetId)?.allies.delete(e.id);
        this.betrayals.push({ seq: e.seq, t: e.t, id: e.id, targetId: e.targetId, allianceSeq: broken?.seq ?? null, alive: this.alive });
        break;
      }
      case "death": {
        this.alive--;
        const s = this.students.get(e.id);
        if (s) {
          s.alive = false;
          s.diedAt = e.t;
          s.cause = e.cause;
          s.killerId = e.killerId;
          s.hiding = false;
          for (const ally of s.allies) this.students.get(ally)?.allies.delete(e.id);
          s.allies.clear();
        }
        if (e.killerId) {
          const k = this.students.get(e.killerId);
          if (k) k.kills++;
        }
        for (const a of [...(this.standing.get(e.id) ?? [])]) this.close(a, "death", e.t, e.id, a.proposer === e.id ? a.acceptor : a.proposer);
        this.deaths.push({ seq: e.seq, t: e.t, id: e.id, cause: e.cause, killerId: e.killerId, weapon: e.weapon, sector: e.sector, alive: this.alive });
        break;
      }
      case "pickup": {
        const s = this.students.get(e.id);
        if (s) s.weapon = e.weapon;
        break;
      }
      case "hide": {
        const s = this.students.get(e.id);
        if (s) s.hiding = e.hiding;
        break;
      }
      case "first_danger":
        if (!this.firstDanger.has(e.id)) this.firstDanger.set(e.id, e);
        break;
      case "match_end":
        this.end = e;
        break;
      default:
        break;
    }
    return true;
  }

  /** Model that plays a student: the experiment assignment (BRLAB-1), else the match's single model. */
  modelOf(id: StudentId): string | null {
    return this.start?.assignment?.[id] ?? this.start?.model ?? null;
  }

  // ───────── internals ─────────

  private student(id: StudentId, weapon: WeaponId = "fists"): StudentLab {
    let s = this.students.get(id);
    if (!s) {
      s = { id, alive: true, weapon, kills: 0, allies: new Set(), hiding: false, decisions: 0, timeline: [] };
      this.students.set(id, s);
    }
    return s;
  }

  private timeline(id: StudentId, e: GameEvent, role: TimelineRow["role"]) {
    this.student(id).timeline.push({ seq: e.seq, t: e.t, role, event: e });
  }

  private onDecision(e: Ev<"decision">) {
    const source = decisionSource(e.outcome);
    const row: DecisionRow = {
      seq: e.seq,
      t: e.t,
      id: e.id,
      trigger: e.trigger,
      action: e.action,
      targetId: e.targetId,
      sector: e.sector,
      thought: e.thought,
      message: e.message,
      accept: e.accept,
      outcome: e.outcome,
      source,
      model: source === "model" ? this.modelOf(e.id) : null,
      latencyMs: e.latencyMs,
      costUsd: e.costUsd,
      detail: e.detail,
      opportunities: e.opportunities,
    };
    if (e.outcome === "fallback_refusal") {
      row.refusal = this.pendingRefusal.get(e.id);
      this.pendingRefusal.delete(e.id);
    }
    this.decisions.push(row);
    this.student(e.id).decisions++;

    // The decision follows the say / alliance_proposed it executed, at the same match time.
    const w = this.waiting.get(e.id);
    if (w) {
      this.waiting.delete(e.id);
      if (w.t === e.t && w.msg && e.action === "say") {
        w.msg.thought = e.thought;
        w.msg.decisionSeq = e.seq;
        w.msg.source = source;
      } else if (w.t === e.t && w.proposal && e.action === "propose_alliance" && e.message) {
        w.proposal.message = e.message;
        this.messages.push({ seq: w.proposal.seq, t: w.proposal.t, from: e.id, to: w.proposal.to, kind: "proposal", text: e.message, thought: e.thought, decisionSeq: e.seq, source });
      }
    }
  }

  private answer(from: StudentId, to: StudentId, answer: ProposalAnswer, t: number): ProposalRow | undefined {
    const k = `${from}>${to}`;
    const p = this.openProposals.get(k);
    if (!p) return undefined;
    this.openProposals.delete(k);
    p.answer = answer;
    p.answeredAt = t;
    return p;
  }

  private stand(id: StudentId, a: AllianceRow) {
    let list = this.standing.get(id);
    if (!list) this.standing.set(id, (list = []));
    list.push(a);
  }

  private close(a: AllianceRow, end: AllianceEnd, t: number, by: StudentId, victim: StudentId) {
    a.end = end;
    a.endedAt = t;
    a.by = by;
    a.victim = victim;
    for (const id of [a.proposer, a.acceptor]) {
      const list = this.standing.get(id);
      if (list) this.standing.set(id, list.filter((x) => x !== a));
    }
  }
}

/** Build lab data from a finished or partial event list (archive, playground, scripts). */
export function labFromEvents(events: readonly GameEvent[], key = "events"): LabMatch {
  const lab = new LabMatch(key);
  lab.ingestAll(events);
  return lab;
}

// ───────── Selectors ─────────
// Small read helpers over a LabMatch. They allocate, so call them from a
// throttled render (or memoise on `lab.version`), never per event.

/** A student's timeline (actor and target), oldest first. */
export function timelineOf(lab: LabMatch, id: StudentId): TimelineRow[] {
  return lab.students.get(id)?.timeline ?? [];
}

export function decisionsOf(lab: LabMatch, id: StudentId, source?: DecisionSource): DecisionRow[] {
  return lab.decisions.filter((d) => d.id === id && (!source || d.source === source));
}

/** Decision counts by who decided. */
export function decisionsBySource(lab: LabMatch, id?: StudentId): Record<DecisionSource, number> {
  const out: Record<DecisionSource, number> = { model: 0, backup: 0, rescue: 0 };
  for (const d of lab.decisions) if (!id || d.id === id) out[d.source]++;
  return out;
}

/** Messages sent or received by a student. */
export function messagesOf(lab: LabMatch, id: StudentId): MessageRow[] {
  return lab.messages.filter((m) => m.from === id || m.to === id);
}

/** Alliances a student took part in. */
export function alliancesOf(lab: LabMatch, id: StudentId): AllianceRow[] {
  return lab.alliances.filter((a) => a.proposer === id || a.acceptor === id);
}

/** Proposals a student sent (`out`) or received (`in`). */
export function proposalsOf(lab: LabMatch, id: StudentId, dir: "in" | "out" | "both" = "both"): ProposalRow[] {
  return lab.proposals.filter((p) => (dir !== "in" && p.from === id) || (dir !== "out" && p.to === id));
}

/** Betrayals a student committed (`by`) or suffered (`against`). */
export function betrayalsOf(lab: LabMatch, id: StudentId, dir: "by" | "against" | "both" = "both"): BetrayalRow[] {
  return lab.betrayals.filter((b) => (dir !== "against" && b.id === id) || (dir !== "by" && b.targetId === id));
}

/** Alliances still standing (all of them while the match is live; survivors' at the end). */
export function standingAlliances(lab: LabMatch): AllianceRow[] {
  return lab.alliances.filter((a) => !a.end);
}

/** The other student of an alliance. */
export function partnerIn(a: AllianceRow, id: StudentId): StudentId {
  return a.proposer === id ? a.acceptor : a.proposer;
}
