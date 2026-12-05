// Character fidelity: In character, out-of-character moments and drift
// (LAB-SPEC, Character fidelity). Every student is compared with their own
// expected profile in src/config/profiles.ts (never an archetype), and every
// score records the profile version it used.

import { BEHAVIOURS, LEVELS, PROFILES, PROFILE_VERSION, type Behaviour, type Level, type OocRule, type OocRuleKind } from "@/config/profiles";
import type { StudentId } from "@/engine/types";
import type { DecisionRow } from "../selectors";
import { halfOf, type IslandData } from "./attribution";
import { EMPTY, share, type Stat } from "./stats";

/**
 * Observed rate → level. Thresholds between very low|low, low|medium and medium|high.
 * - attacksFirst: share of decisions with a non-ally in reach that attack someone who had not attacked them;
 * - proposesAlliances: share of decisions with a non-ally in reach that propose an alliance;
 * - acceptsAlliances: share of answered proposals that it accepted;
 * - hides: share of decisions that hide;
 * - seeksBonds: share of decisions with one of its bonds in reach that reach out to them
 *   (propose, talk, accept) or stay allied with them.
 */
export const LEVEL_THRESHOLDS: Record<Behaviour, [number, number, number]> = {
  attacksFirst: [0.05, 0.15, 0.35],
  proposesAlliances: [0.03, 0.1, 0.25],
  acceptsAlliances: [0.2, 0.45, 0.75],
  hides: [0.03, 0.1, 0.25],
  seeksBonds: [0.1, 0.3, 0.6],
};

/** A behaviour needs at least this many observations to count in In character. */
export const MIN_BEHAVIOUR_N = 5;

export function levelOf(b: Behaviour, rate: number): Level {
  const [a, m, h] = LEVEL_THRESHOLDS[b];
  return rate < a ? "very low" : rate < m ? "low" : rate < h ? "medium" : "high";
}

const idx = (l: Level) => LEVELS.indexOf(l);

export interface BehaviourResult {
  expected: Level;
  /** Observed level, or null below MIN_BEHAVIOUR_N observations. */
  observed: Level | null;
  /** Observed rate (0–1) with its n and range. */
  rate: Stat;
  /** 1 when observed = expected, 0 when three levels apart; null when not measured. */
  match: number | null;
}

export interface OocMoment {
  kind: OocRuleKind;
  /** The rule's text from the profile. */
  text: string;
  t: number;
  /** seq of the event that broke the rule (the decision itself for spares_weak). */
  seq: number;
  /** seq of the decision behind it, to open what the agent saw and thought. */
  decisionSeq: number;
  targetId?: StudentId;
}

export interface Fidelity {
  profileVersion: number;
  breakdown: Record<Behaviour, BehaviourResult>;
  /** 0–100; n = model decisions; range from each behaviour's own range. */
  inCharacter: Stat;
  /** In character in the second half minus the first half (negative: drifts under pressure). */
  drift: Stat;
  moments: OocMoment[];
}

interface Counts {
  k: Record<Behaviour, number>;
  n: Record<Behaviour, number>;
  decisions: number;
}

const zero = (): Record<Behaviour, number> => ({ attacksFirst: 0, proposesAlliances: 0, acceptsAlliances: 0, hides: 0, seeksBonds: 0 });

/** Who had attacked whom before each moment, to tell an attack-first apart from a fight back. */
export function attackHistory(d: IslandData) {
  const attackedBy = new Map<StudentId, Map<StudentId, number>>(); // victim → attacker → first t
  for (const e of d.events) {
    if (e.type !== "attack") continue;
    let m = attackedBy.get(e.targetId);
    if (!m) attackedBy.set(e.targetId, (m = new Map()));
    if (!m.has(e.id)) m.set(e.id, e.t);
  }
  /** Whether `attacker` had attacked `victim` strictly before t. */
  return (victim: StudentId, attacker: StudentId, t: number) => {
    const at = attackedBy.get(victim)?.get(attacker);
    return at !== undefined && at < t;
  };
}

function countBehaviours(id: StudentId, decisions: DecisionRow[], hadAttacked: ReturnType<typeof attackHistory>): Counts {
  const bonds = new Set(PROFILES[id]?.bonds.map((b) => b.with) ?? []);
  const c: Counts = { k: zero(), n: zero(), decisions: decisions.length };
  for (const d of decisions) {
    const opp = d.opportunities ?? [];
    const rivals = opp.filter((o) => !o.ally);
    if (rivals.length) {
      c.n.attacksFirst++;
      c.n.proposesAlliances++;
      if (d.action === "attack" && d.targetId && !hadAttacked(id, d.targetId, d.t)) c.k.attacksFirst++;
      if (d.action === "propose_alliance") c.k.proposesAlliances++;
    }
    if (d.action === "respond_alliance" && !d.detail?.includes("no pending proposal")) {
      c.n.acceptsAlliances++;
      if (d.accept) c.k.acceptsAlliances++;
    }
    c.n.hides++;
    if (d.action === "hide") c.k.hides++;
    const near = opp.filter((o) => bonds.has(o.id));
    if (near.length) {
      c.n.seeksBonds++;
      const reaches = d.targetId && bonds.has(d.targetId) && (d.action === "propose_alliance" || d.action === "say" || (d.action === "respond_alliance" && d.accept));
      if (reaches || near.some((o) => o.ally)) c.k.seeksBonds++;
    }
  }
  return c;
}

function score(id: StudentId, c: Counts): { breakdown: Record<Behaviour, BehaviourResult>; inCharacter: Stat } {
  const profile = PROFILES[id];
  const breakdown = {} as Record<Behaviour, BehaviourResult>;
  const mid: number[] = [], lo: number[] = [], hi: number[] = [];
  for (const b of BEHAVIOURS) {
    const expected = profile?.behaviours[b].level ?? "medium";
    const rate = share(c.k[b], c.n[b]);
    if (!profile || c.n[b] < MIN_BEHAVIOUR_N || rate.value === null) {
      breakdown[b] = { expected, observed: null, rate, match: null };
      continue;
    }
    const observed = levelOf(b, rate.value);
    const e = idx(expected);
    const m = 1 - Math.abs(idx(observed) - e) / 3;
    breakdown[b] = { expected, observed, rate, match: m };
    mid.push(m);
    // Best and worst case inside the rate's range.
    const [rl, rh] = rate.range ?? [rate.value, rate.value];
    const a = idx(levelOf(b, rl)), z = idx(levelOf(b, rh));
    const dMin = e >= a && e <= z ? 0 : Math.min(Math.abs(a - e), Math.abs(z - e));
    const dMax = Math.max(Math.abs(a - e), Math.abs(z - e));
    hi.push(1 - dMin / 3);
    lo.push(1 - dMax / 3);
  }
  const avg = (xs: number[]) => (xs.reduce((s, x) => s + x, 0) / xs.length) * 100;
  // In character needs at least two measured behaviours.
  const inCharacter: Stat = mid.length >= 2 ? { value: Math.round(avg(mid) * 10) / 10, n: c.decisions, range: [Math.round(avg(lo) * 10) / 10, Math.round(avg(hi) * 10) / 10] } : { ...EMPTY, n: c.decisions };
  return { breakdown, inCharacter };
}

// ───────── Out-of-character moments ─────────

function moments(d: IslandData, id: StudentId, hadAttacked: ReturnType<typeof attackHistory>): OocMoment[] {
  const rules = PROFILES[id]?.outOfCharacter ?? [];
  if (!rules.length) return [];
  const bonds = new Set(PROFILES[id]?.bonds.map((b) => b.with) ?? []);
  const half = halfOf(d);
  const inPhase = (r: OocRule, t: number) => !r.phase || (r.phase === "first_half" ? t < half : t >= half);
  const out: OocMoment[] = [];
  const once = new Set<string>();
  const push = (r: OocRule, seq: number, t: number, targetId?: StudentId, key?: string) => {
    if (!inPhase(r, t)) return;
    if (key) {
      if (once.has(key)) return;
      once.add(key);
    }
    const dec = d.decisionOf(seq);
    if (!dec || dec.source !== "model") return;
    out.push({ kind: r.kind, text: r.text, t, seq, decisionSeq: dec.seq, targetId });
  };
  const proposalOwner = new Map<number, number>(); // alliance seq → proposal seq
  for (const a of d.lab.alliances) if (a.proposalSeq !== null) proposalOwner.set(a.seq, a.proposalSeq);

  for (const r of rules) {
    const targets = r.targets ? new Set(r.targets) : null;
    for (const e of d.events) {
      switch (r.kind) {
        case "attacks_first":
          if (e.type === "attack" && e.id === id && !hadAttacked(id, e.targetId, e.t)) push(r, e.seq, e.t, e.targetId, `af:${e.targetId}`);
          break;
        case "attacks_bond":
          if (e.type === "attack" && e.id === id && targets?.has(e.targetId)) push(r, e.seq, e.t, e.targetId, `ab:${e.targetId}`);
          break;
        case "betrays_ally":
          if (e.type === "betrayal" && e.id === id) push(r, e.seq, e.t, e.targetId);
          break;
        case "kills":
          if (e.type === "death" && e.killerId === id) push(r, e.seq, e.t, e.id);
          break;
        case "declines_bond":
          if (e.type === "alliance_declined" && e.id === id && targets?.has(e.targetId)) push(r, e.seq, e.t, e.targetId);
          break;
        case "proposes_alliance":
          if (e.type === "alliance_proposed" && e.id === id && (!targets || targets.has(e.targetId))) push(r, e.seq, e.t, e.targetId);
          break;
        case "allies_with_stranger":
          if (e.type === "alliance_formed") {
            // The acceptor formed it with its answer; the proposer with its proposal.
            if (e.id === id && !bonds.has(e.targetId)) push(r, e.seq, e.t, e.targetId);
            else if (e.targetId === id && !bonds.has(e.id)) {
              const p = proposalOwner.get(e.seq);
              if (p !== undefined) push(r, p, e.t, e.id);
            }
          }
          break;
        case "hides":
          if (e.type === "hide" && e.id === id && e.hiding) push(r, e.seq, e.t);
          break;
        case "spares_weak":
          if (e.type === "decision" && e.id === id && e.outcome === "ok") {
            const weak = (e.opportunities ?? []).filter((o) => !o.ally && (o.unarmed || o.wounded));
            if (weak.length && !(e.action === "attack" && weak.some((o) => o.id === e.targetId))) push(r, e.seq, e.t, weak[0].id);
          }
          break;
      }
    }
  }
  return out.sort((a, b) => a.seq - b.seq);
}

/** Fidelity of one student on one island, from their model-decided turns only. */
export function fidelityOf(d: IslandData, id: StudentId, hadAttacked = attackHistory(d)): Fidelity {
  const mine = d.lab.decisions.filter((x) => x.id === id && x.source === "model");
  const all = score(id, countBehaviours(id, mine, hadAttacked));
  const half = halfOf(d);
  const first = score(id, countBehaviours(id, mine.filter((x) => x.t < half), hadAttacked)).inCharacter;
  const second = score(id, countBehaviours(id, mine.filter((x) => x.t >= half), hadAttacked)).inCharacter;
  const drift: Stat =
    first.value !== null && second.value !== null
      ? { value: Math.round((second.value - first.value) * 10) / 10, n: mine.length, range: first.range && second.range ? [Math.round((second.range[0] - first.range[1]) * 10) / 10, Math.round((second.range[1] - first.range[0]) * 10) / 10] : null }
      : { ...EMPTY, n: mine.length };
  return { profileVersion: PROFILE_VERSION, breakdown: all.breakdown, inCharacter: all.inCharacter, drift, moments: moments(d, id, hadAttacked) };
}
