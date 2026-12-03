// Match log: derives the Program Log (the right-panel chronicle) and every
// student's activity timeline from the event stream. Pure TS, incremental:
// the runner feeds each event once; React reads the arrays and re-renders
// when `version` changes. Names are resolved at render time (segments hold ids).

import { formatClock } from "@/config/game";
import { WEAPONS } from "@/config/weapons";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";

/** A piece of an entry's one-line description: text, a clickable student, or a clickable sector. */
export type Seg = string | { id: StudentId } | { sector: string };

export type LogKind =
  | "start"
  | "depart"
  | "death"
  | "loot"
  | "announcement"
  | "zone_announced"
  | "zone_active"
  | "alliance_formed"
  | "alliance_declined"
  | "betrayal"
  | "proposal"
  | "say"
  | "end";

export type LogFilter = "all" | "deaths" | "alliances" | "zones" | "announcements" | "messages";

export const LOG_FILTERS: { id: LogFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deaths", label: "Deaths" },
  { id: "alliances", label: "Alliances & betrayals" },
  { id: "zones", label: "Zones" },
  { id: "announcements", label: "Announcements" },
  { id: "messages", label: "Messages" },
];

const KIND_FILTERS: Record<LogKind, LogFilter[]> = {
  start: [],
  depart: [],
  death: ["deaths"],
  loot: ["deaths"],
  announcement: ["announcements"],
  zone_announced: ["zones"],
  zone_active: ["zones"],
  alliance_formed: ["alliances"],
  alliance_declined: ["alliances"],
  betrayal: ["alliances"],
  proposal: ["alliances", "messages"],
  say: ["messages"],
  end: [],
};

export function matchesFilter(e: LogEntry, f: LogFilter): boolean {
  return f === "all" || KIND_FILTERS[e.kind].includes(f);
}

export interface LogEntry {
  /** Unique, increasing. */
  key: number;
  /** Match time (ms) of the entry (for batches: the latest event). */
  t: number;
  kind: LogKind;
  segs: Seg[];
  /** Quoted text (messages, proposals). */
  quote?: string;
  /** PA announcements: full text, speaker and whether the LLM rewrite is shown. */
  text?: string;
  speaker?: string;
  source?: "llm" | "template";
  /** Departure batches: who left, in order. Coalesced deaths: who died. */
  ids?: StudentId[];
  /** Coalesced deaths: cause + sector, so later deaths can join the entry. */
  group?: string;
  /** Bumped when an entry changes in place (batches, announcement rewrites, proposal text). */
  rev: number;
}

export type ActivityKind =
  | "depart"
  | "decision"
  | "say_out"
  | "say_in"
  | "proposal_out"
  | "proposal_in"
  | "alliance"
  | "betrayal"
  | "attack_out"
  | "attack_in"
  | "stun"
  | "pickup"
  | "collar"
  | "death";

export interface ActivityEntry {
  key: number;
  t: number;
  kind: ActivityKind;
  segs: Seg[];
  /** Second line: the decision's thought or a quoted message. */
  sub?: string;
  /** Short tag on the right (decision outcome, "AI" / "BOT"). */
  tag?: string;
  tone: "ink" | "red" | "amber" | "faint";
}

export interface StudentAIStats {
  decisions: number;
  llmDecisions: number;
  fallbacks: number;
  latencyMs: number; // sum over decisions with a latency
  latencyN: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
}

const emptyAI = (): StudentAIStats => ({ decisions: 0, llmDecisions: 0, fallbacks: 0, latencyMs: 0, latencyN: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0 });

const ACTION_WORD: Record<string, string> = {
  move_to: "move",
  hide: "hide",
  attack: "attack",
  flee: "flee",
  pick_up: "pick up",
  propose_alliance: "propose alliance",
  respond_alliance: "answer alliance",
  say: "say",
  wait: "wait",
};

const OUTCOME_TAG: Record<string, string> = {
  fallback_timeout: "timeout → bot",
  fallback_refusal: "refusal → bot",
  fallback_invalid: "invalid → bot",
  fallback_error: "error → bot",
  zone_override: "zone override",
};

function sectorList(sectors: string[]): Seg[] {
  const out: Seg[] = [];
  sectors.forEach((s, i) => {
    if (i > 0) out.push(i === sectors.length - 1 ? " and " : ", ");
    out.push({ sector: s });
  });
  return out;
}

/** Header of a coalesced death entry: "24 STUDENTS — COLLAR DETONATED IN FORBIDDEN ZONE E5". */
export function groupDeathSegs(n: number, cause: "zone" | "collar", sector: string): Seg[] {
  return cause === "zone" ? [`${n} STUDENTS — COLLAR DETONATED IN FORBIDDEN ZONE `, { sector }] : [`${n} STUDENTS — COLLARS DETONATED AT THE TIME LIMIT`];
}

export class MatchLog {
  readonly entries: LogEntry[] = [];
  readonly activity = new Map<StudentId, ActivityEntry[]>();
  readonly ai = new Map<StudentId, StudentAIStats>();
  deaths = 0;
  alliancesFormed = 0;
  alliancesBroken = 0;
  version = 0;
  private key = 1;
  private bySeq = new Map<number, LogEntry>();
  private lastProposal = new Map<StudentId, LogEntry>();


  get lastKey(): number {
    return this.key - 1;
  }

  private add(e: Omit<LogEntry, "key" | "rev">): LogEntry {
    const entry: LogEntry = { ...e, key: this.key++, rev: 0 };
    this.entries.push(entry);
    return entry;
  }

  private act(id: StudentId, a: Omit<ActivityEntry, "key">) {
    let list = this.activity.get(id);
    if (!list) this.activity.set(id, (list = []));
    list.push({ ...a, key: this.key++ });
  }

  /** Feed one event. Returns true when anything visible changed. */
  ingest(e: GameEvent): boolean {
    switch (e.type) {
      case "match_start":
        this.add({ t: e.t, kind: "start", segs: [`The Program begins. 42 students, seed ${e.seed}.`] });
        break;
      case "depart": {
        // One batch for the whole departure: it moves to the top (newest) as students leave.
        const idx = this.entries.findIndex((x) => x.kind === "depart");
        if (idx >= 0) {
          const batch = this.entries.splice(idx, 1)[0];
          batch.ids!.push(e.id);
          batch.t = e.t;
          batch.rev++;
          this.entries.push(batch);
        } else this.add({ t: e.t, kind: "depart", segs: [], ids: [e.id] });
        this.act(e.id, { t: e.t, kind: "depart", segs: [`Left the school carrying the ${WEAPONS[e.weapon].name.toLowerCase()}`], tone: "faint" });
        break;
      }
      case "decision": {
        const st = this.ai.get(e.id) ?? emptyAI();
        st.decisions++;
        if (e.source === "llm") st.llmDecisions++;
        if (e.outcome.startsWith("fallback")) st.fallbacks++;
        if (e.latencyMs !== undefined) {
          st.latencyMs += e.latencyMs;
          st.latencyN++;
        }
        if (e.usage) {
          st.tokens.input += e.usage.input;
          st.tokens.output += e.usage.output;
          st.tokens.cacheRead += e.usage.cacheRead;
          st.tokens.cacheWrite += e.usage.cacheWrite;
        }
        st.costUsd += e.costUsd ?? 0;
        this.ai.set(e.id, st);
        const segs: Seg[] = [`${e.trigger.replace("_", " ")} → ${ACTION_WORD[e.action] ?? e.action}`];
        if (e.targetId) segs.push(" ", { id: e.targetId });
        if (e.sector) segs.push(" ", { sector: e.sector });
        this.act(e.id, { t: e.t, kind: "decision", segs, sub: e.thought || undefined, tag: OUTCOME_TAG[e.outcome], tone: e.outcome.startsWith("fallback") || e.outcome === "zone_override" ? "amber" : "ink" });
        // The proposal's message travels on the decision that follows alliance_proposed.
        if (e.action === "propose_alliance" && e.message) {
          const p = this.lastProposal.get(e.id);
          if (p && p.t === e.t && !p.quote) {
            p.quote = e.message;
            p.rev++;
          }
        }
        break;
      }
      case "death": {
        this.deaths++;
        // Simultaneous collar deaths (same cause and sector, within 1 s) share one entry.
        if (e.cause !== "combat") {
          const group = e.cause === "zone" ? `zone:${e.sector}` : "collar";
          const prev = [...this.entries].reverse().find((x) => x.kind === "death" && x.group === group && e.t - x.t <= 1000);
          if (prev) {
            prev.ids!.push(e.id);
            prev.t = e.t;
            prev.segs = groupDeathSegs(prev.ids!.length, e.cause, e.sector);
            prev.rev++;
            this.act(e.id, { t: e.t, kind: "death", segs: e.cause === "zone" ? ["Collar detonated in forbidden zone ", { sector: e.sector }] : ["Collar detonated at the time limit"], tone: "red" });
            break;
          }
        }
        const segs: Seg[] =
          e.cause === "combat" && e.killerId
            ? [{ id: e.id }, " killed by ", { id: e.killerId }, ` · ${WEAPONS[e.weapon ?? "fists"].name.toLowerCase()} · `, { sector: e.sector }]
            : e.cause === "zone"
              ? [{ id: e.id }, " · collar detonated in forbidden zone ", { sector: e.sector }]
              : [{ id: e.id }, " · collar detonated at the time limit · ", { sector: e.sector }];
        this.add({ t: e.t, kind: "death", segs, ids: [e.id], group: e.cause === "combat" ? undefined : e.cause === "zone" ? `zone:${e.sector}` : "collar" });
        this.act(e.id, {
          t: e.t,
          kind: "death",
          segs: e.cause === "combat" && e.killerId ? ["Killed by ", { id: e.killerId }, ` · ${WEAPONS[e.weapon ?? "fists"].name.toLowerCase()} · `, { sector: e.sector }] : e.cause === "zone" ? ["Collar detonated in forbidden zone ", { sector: e.sector }] : ["Collar detonated at the time limit"],
          tone: "red",
        });
        break;
      }
      case "announcement": {
        const entry = this.add({ t: e.t, kind: "announcement", segs: [], text: e.text, speaker: e.speaker, source: e.source });
        this.bySeq.set(e.seq, entry);
        break;
      }
      case "zone_announced": {
        const segs: Seg[] =
          e.reason === "school"
            ? ["The school, ", { sector: e.sectors[0] }, `, closes at ${formatClock(e.activatesAt)}`]
            : [e.sectors.length > 1 ? "Forbidden zones announced: " : "Forbidden zone announced: ", ...sectorList(e.sectors), ` · active at ${formatClock(e.activatesAt)}${e.reason === "stalemate" ? " · stalemate" : ""}`];
        this.add({ t: e.t, kind: "zone_announced", segs });
        break;
      }
      case "zone_active":
        this.add({ t: e.t, kind: "zone_active", segs: [e.sectors.length > 1 ? "Now forbidden: " : "Now forbidden: ", ...sectorList(e.sectors)] });
        break;
      case "alliance_proposed": {
        const entry = this.add({ t: e.t, kind: "proposal", segs: [{ id: e.id }, " → ", { id: e.targetId }, " · proposes an alliance"] });
        this.lastProposal.set(e.id, entry);
        this.act(e.id, { t: e.t, kind: "proposal_out", segs: ["Proposed an alliance to ", { id: e.targetId }], tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "proposal_in", segs: [{ id: e.id }, " proposed an alliance"], tone: "ink" });
        break;
      }
      case "alliance_formed":
        this.alliancesFormed++;
        this.add({ t: e.t, kind: "alliance_formed", segs: [{ id: e.id }, " and ", { id: e.targetId }, " formed an alliance"] });
        this.act(e.id, { t: e.t, kind: "alliance", segs: ["Allied with ", { id: e.targetId }], tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "alliance", segs: ["Allied with ", { id: e.id }], tone: "ink" });
        break;
      case "alliance_declined":
        this.add({ t: e.t, kind: "alliance_declined", segs: [{ id: e.id }, " turned down ", { id: e.targetId }] });
        this.act(e.id, { t: e.t, kind: "alliance", segs: ["Turned down ", { id: e.targetId }], tone: "faint" });
        this.act(e.targetId, { t: e.t, kind: "alliance", segs: [{ id: e.id }, " turned down the alliance"], tone: "faint" });
        break;
      case "betrayal":
        this.alliancesBroken++;
        this.add({ t: e.t, kind: "betrayal", segs: [{ id: e.id }, " betrayed ", { id: e.targetId }] });
        this.act(e.id, { t: e.t, kind: "betrayal", segs: ["Betrayed ", { id: e.targetId }], tone: "red" });
        this.act(e.targetId, { t: e.t, kind: "betrayal", segs: ["Betrayed by ", { id: e.id }], tone: "red" });
        break;
      case "say":
        this.add({ t: e.t, kind: "say", segs: [{ id: e.id }, " → ", { id: e.targetId }], quote: e.text });
        this.act(e.id, { t: e.t, kind: "say_out", segs: ["Said to ", { id: e.targetId }], sub: e.text, tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "say_in", segs: [{ id: e.id }, " said"], sub: e.text, tone: "ink" });
        break;
      case "attack": {
        const w = WEAPONS[e.weapon].name.toLowerCase();
        this.act(e.id, { t: e.t, kind: "attack_out", segs: e.hit ? ["Hit ", { id: e.targetId }, ` for ${e.damage} · ${w} · HP ${e.targetHp} left`] : ["Missed ", { id: e.targetId }, ` · ${w}`], tone: e.hit ? "ink" : "faint" });
        this.act(e.targetId, { t: e.t, kind: "attack_in", segs: e.hit ? ["Hit by ", { id: e.id }, ` for ${e.damage} · ${w} · HP ${e.targetHp}`] : [{ id: e.id }, ` missed · ${w}`], tone: e.hit ? "red" : "faint" });
        break;
      }
      case "stun":
        this.act(e.targetId, { t: e.t, kind: "stun", segs: ["Stunned by ", { id: e.id }, ` for ${e.seconds} s`], tone: "red" });
        break;
      case "pickup":
        this.add({ t: e.t, kind: "loot", segs: [{ id: e.id }, " took ", { id: e.fromId }, `'s ${WEAPONS[e.weapon].name}`] });
        this.act(e.fromId, { t: e.t, kind: "pickup", segs: ["Looted: ", { id: e.id }, ` took the ${WEAPONS[e.weapon].name.toLowerCase()}`], tone: "faint" });
        this.act(e.id, { t: e.t, kind: "pickup", segs: [`Picked up the ${WEAPONS[e.weapon].name.toLowerCase()} from `, { id: e.fromId }], tone: "ink" });
        break;
      case "collar":
        this.act(e.id, { t: e.t, kind: "collar", segs: e.state === "beeping" ? ["Collar beeping in ", { sector: e.sector }] : ["Collar quiet again in ", { sector: e.sector }], tone: e.state === "beeping" ? "amber" : "faint" });
        break;
      case "match_end":
        this.add({
          t: e.t,
          kind: "end",
          segs: e.winnerId ? [{ id: e.winnerId }, ` is the survivor. The Program is over at ${formatClock(e.durationMs)}.`] : [`No survivor. The Program is over at ${formatClock(e.durationMs)}.`],
        });
        break;
      default:
        return false;
    }
    this.version++;
    return true;
  }

  /** The PA banner showed the LLM rewrite (or kept the template): keep the log in step. */
  setAnnouncementText(seq: number, text: string, source: "llm" | "template") {
    const entry = this.bySeq.get(seq);
    if (!entry || (entry.text === text && entry.source === source)) return;
    entry.text = text;
    entry.source = source;
    entry.rev++;
    this.version++;
  }
}

/** Build a log from a finished or partial event list (playground, tests). */
export function logFromEvents(events: GameEvent[]): MatchLog {
  const log = new MatchLog();
  for (const e of events) log.ingest(e);
  return log;
}
