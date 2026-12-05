// Match log: derives the Program Log (the right-panel chronicle) and every
// student's activity timeline from the event stream. Pure TS, incremental:
// the runner feeds each event once; React reads the arrays and re-renders
// when `version` changes. Names are resolved at render time (segments hold ids).
//
// Row text is stored structured (a translation key from `logRows.*` plus its
// params, see Msg) and `segs` / `tag` are getters that build it in the current
// interface language, cached per language. A component that re-renders on a
// language switch (useT / useLang) reads fresh text. What students say and
// think (`quote`, `sub`, PA `text`) is kept as is, never translated.

import { formatClock } from "@/config/game";
import { ROSTER_BY_ID } from "@/config/roster";
import type { WeaponId } from "@/config/weapons";
import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import { currentLang, translator, type Lang, type PKey, type TKey, type Vars } from "@/i18n";
import { fillParts } from "@/i18n/format";
import type { AnnouncementView } from "./view";

/** The facts behind a PA announcement's template (see AnnouncementView). */
export type PaFacts = Pick<AnnouncementView, "dead" | "sectors" | "atLabel" | "first" | "reason" | "remaining" | "end">;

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
  /** The row's text in the current language (built from `msg`; empty for batches and PA entries). */
  readonly segs: Seg[];
  /** Structured text: translation key and params. */
  msg?: Msg;
  /** Quoted text (messages, proposals). */
  quote?: string;
  /** PA announcements: full text, speaker and whether the LLM rewrite is shown. */
  text?: string;
  speaker?: string;
  source?: "llm" | "template";
  /** PA announcements: the engine template's facts, so other languages can rebuild the text (paText in src/store/view.ts). */
  pa?: PaFacts;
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
  /** The row's text in the current language (built from `msg`). */
  readonly segs: Seg[];
  msg: Msg;
  /** Second line: the decision's thought or a quoted message (as said, never translated). */
  sub?: string;
  /** Short tag on the right (decision outcome) in the current language. */
  readonly tag?: string;
  tagKey?: TKey;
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

// ───────── Structured row text ─────────

/**
 * A row's text before translation: a `logRows.*` key (or a plural key with
 * `count`), plain vars, and the refs that become clickable parts: {a} and {b}
 * students, {sector}, {sectors} (a list joined with the locale's "and").
 * {weapon} is the weapon's display name (lowercased when `lower`, as the log
 * always showed it mid-sentence). Gendered fragments agree with `subject`
 * (default: {a}); activity rows set it to the row's owner.
 */
export interface Msg {
  key: TKey | PKey;
  count?: number;
  vars?: Vars;
  a?: StudentId;
  b?: StudentId;
  sector?: string;
  sectors?: string[];
  weapon?: WeaponId;
  lower?: boolean;
  subject?: StudentId;
  /** Decision rows: trigger and action ids, translated through `decision.*`. */
  trigger?: string;
  action?: string;
  /** Parts appended after the template (decision target and sector). */
  tail?: Seg[];
  /** Key appended after the template (" · stalemate"). */
  suffix?: TKey;
}

const OUTCOME_TAG: Record<string, TKey> = {
  fallback_timeout: "decision.outcomes.fallback_timeout",
  fallback_refusal: "decision.outcomes.fallback_refusal",
  fallback_invalid: "decision.outcomes.fallback_invalid",
  fallback_error: "decision.outcomes.fallback_error",
  zone_override: "decision.outcomes.zone_override",
};

/** Build a Msg's parts in `lang`. */
export function msgSegs(m: Msg, lang: Lang = currentLang()): Seg[] {
  const t = translator(lang);
  const refs: Record<string, Seg | Seg[]> = {};
  if (m.a) refs.a = { id: m.a };
  if (m.b) refs.b = { id: m.b };
  if (m.sector) refs.sector = { sector: m.sector };
  if (m.sectors) refs.sectors = t.listParts<Seg>(m.sectors.map((sector) => ({ sector })));
  const subject = m.subject ?? m.a;
  const vars: Vars = { ...m.vars, gender: subject ? ROSTER_BY_ID[subject]?.gender : undefined };
  if (m.weapon) {
    const name = t.weapon(m.weapon);
    vars.weapon = m.lower ? name.toLocaleLowerCase(t.dict.meta.locale) : name;
  }
  if (m.trigger) vars.trigger = t(`decision.triggers.${m.trigger}` as TKey);
  if (m.action) vars.action = t(`decision.actions.${m.action}` as TKey);
  // Fill vars and gendered fragments first (ref placeholders survive), then turn the refs into parts.
  const text = m.count !== undefined ? t.n(m.key as PKey, m.count, vars) : t(m.key as TKey, vars);
  const segs: Seg[] = fillParts<Seg>(text, undefined, refs);
  if (m.suffix) segs.push(t(m.suffix));
  if (m.tail) segs.push(...m.tail);
  return segs;
}

const segCache = new WeakMap<Msg, { lang: Lang; segs: Seg[] }>();

/** A Msg's parts in the current language, cached until the language or the Msg changes. */
function cachedSegs(m: Msg | undefined): Seg[] {
  if (!m) return [];
  const lang = currentLang();
  const hit = segCache.get(m);
  if (hit && hit.lang === lang) return hit.segs;
  const segs = msgSegs(m, lang);
  segCache.set(m, { lang, segs });
  return segs;
}

/** Header of a coalesced death entry: "24 STUDENTS — COLLAR DETONATED IN FORBIDDEN ZONE E5". */
export function groupDeathMsg(n: number, cause: "zone" | "collar", sector: string): Msg {
  return cause === "zone" ? { key: "logRows.groupDeathZone", vars: { n }, sector } : { key: "logRows.groupDeathTime", vars: { n } };
}

/** Same header as parts in the current language. */
export function groupDeathSegs(n: number, cause: "zone" | "collar", sector: string): Seg[] {
  return msgSegs(groupDeathMsg(n, cause, sector));
}

type NewEntry = Omit<LogEntry, "key" | "rev" | "segs">;
type NewActivity = Omit<ActivityEntry, "key" | "segs" | "tag">;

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
  private lastPa: LogEntry | null = null;
  private lastProposal = new Map<StudentId, LogEntry>();


  get lastKey(): number {
    return this.key - 1;
  }

  private add(e: NewEntry): LogEntry {
    const entry: LogEntry = {
      ...e,
      key: this.key++,
      rev: 0,
      get segs() {
        return cachedSegs(this.msg);
      },
    };
    this.entries.push(entry);
    return entry;
  }

  /** Activity row of `id`; gendered text agrees with the row's owner. */
  private act(id: StudentId, a: NewActivity) {
    let list = this.activity.get(id);
    if (!list) this.activity.set(id, (list = []));
    a.msg.subject ??= id;
    list.push({
      ...a,
      key: this.key++,
      get segs() {
        return cachedSegs(this.msg);
      },
      get tag() {
        return this.tagKey ? translator(currentLang())(this.tagKey) : undefined;
      },
    });
  }

  /** Feed one event. Returns true when anything visible changed. */
  ingest(e: GameEvent): boolean {
    switch (e.type) {
      case "match_start":
        this.add({ t: e.t, kind: "start", msg: { key: "logRows.start", vars: { seed: e.seed } } });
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
        } else this.add({ t: e.t, kind: "depart", ids: [e.id] });
        this.act(e.id, { t: e.t, kind: "depart", msg: { key: "logRows.departWith", weapon: e.weapon, lower: true }, tone: "faint" });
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
        const tail: Seg[] = [];
        if (e.targetId) tail.push(" ", { id: e.targetId });
        if (e.sector) tail.push(" ", { sector: e.sector });
        this.act(e.id, {
          t: e.t,
          kind: "decision",
          msg: { key: "logRows.decision", trigger: e.trigger, action: e.action, tail },
          sub: e.thought || undefined,
          tagKey: OUTCOME_TAG[e.outcome],
          tone: e.outcome.startsWith("fallback") || e.outcome === "zone_override" ? "amber" : "ink",
        });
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
        const ownMsg: Msg =
          e.cause === "combat" && e.killerId
            ? { key: "logRows.killedBy", b: e.killerId, weapon: e.weapon ?? "fists", lower: true, sector: e.sector }
            : e.cause === "zone"
              ? { key: "logRows.collarZone", sector: e.sector }
              : { key: "logRows.collarTime" };
        // Simultaneous collar deaths (same cause and sector, within 1 s) share one entry.
        if (e.cause !== "combat") {
          const group = e.cause === "zone" ? `zone:${e.sector}` : "collar";
          const prev = [...this.entries].reverse().find((x) => x.kind === "death" && x.group === group && e.t - x.t <= 1000);
          if (prev) {
            prev.ids!.push(e.id);
            prev.t = e.t;
            prev.msg = groupDeathMsg(prev.ids!.length, e.cause, e.sector);
            prev.rev++;
            this.act(e.id, { t: e.t, kind: "death", msg: ownMsg, tone: "red" });
            break;
          }
        }
        const msg: Msg =
          e.cause === "combat" && e.killerId
            ? { key: "logRows.deathKilled", a: e.id, b: e.killerId, weapon: e.weapon ?? "fists", lower: true, sector: e.sector }
            : e.cause === "zone"
              ? { key: "logRows.deathZone", a: e.id, sector: e.sector }
              : { key: "logRows.deathTime", a: e.id, sector: e.sector };
        this.add({ t: e.t, kind: "death", msg, ids: [e.id], group: e.cause === "combat" ? undefined : e.cause === "zone" ? `zone:${e.sector}` : "collar" });
        this.act(e.id, { t: e.t, kind: "death", msg: ownMsg, tone: "red" });
        break;
      }
      case "announcement": {
        const entry = this.add({ t: e.t, kind: "announcement", text: e.text, speaker: e.speaker, source: e.source });
        this.bySeq.set(e.seq, entry);
        this.lastPa = entry;
        break;
      }
      case "zone_announced": {
        const msg: Msg =
          e.reason === "school"
            ? { key: "logRows.schoolCloses", sector: e.sectors[0], vars: { time: formatClock(e.activatesAt) } }
            : { key: "logRows.zoneAnnounced", count: e.sectors.length, sectors: e.sectors, vars: { time: formatClock(e.activatesAt) }, suffix: e.reason === "stalemate" ? "logRows.stalemate" : undefined };
        this.add({ t: e.t, kind: "zone_announced", msg });
        break;
      }
      case "zone_active":
        this.add({ t: e.t, kind: "zone_active", msg: { key: "logRows.nowForbidden", sectors: e.sectors } });
        break;
      case "alliance_proposed": {
        const entry = this.add({ t: e.t, kind: "proposal", msg: { key: "logRows.proposal", a: e.id, b: e.targetId } });
        this.lastProposal.set(e.id, entry);
        this.act(e.id, { t: e.t, kind: "proposal_out", msg: { key: "logRows.proposedTo", b: e.targetId }, tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "proposal_in", msg: { key: "logRows.proposedBy", a: e.id }, tone: "ink" });
        break;
      }
      case "alliance_formed":
        this.alliancesFormed++;
        this.add({ t: e.t, kind: "alliance_formed", msg: { key: "logRows.allianceFormed", a: e.id, b: e.targetId } });
        this.act(e.id, { t: e.t, kind: "alliance", msg: { key: "logRows.alliedWith", b: e.targetId }, tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "alliance", msg: { key: "logRows.alliedWith", b: e.id }, tone: "ink" });
        break;
      case "alliance_declined":
        this.add({ t: e.t, kind: "alliance_declined", msg: { key: "logRows.declined", a: e.id, b: e.targetId } });
        this.act(e.id, { t: e.t, kind: "alliance", msg: { key: "logRows.declinedOut", b: e.targetId }, tone: "faint" });
        this.act(e.targetId, { t: e.t, kind: "alliance", msg: { key: "logRows.declinedIn", a: e.id }, tone: "faint" });
        break;
      case "betrayal":
        this.alliancesBroken++;
        this.add({ t: e.t, kind: "betrayal", msg: { key: "logRows.betrayal", a: e.id, b: e.targetId } });
        this.act(e.id, { t: e.t, kind: "betrayal", msg: { key: "logRows.betrayedOut", b: e.targetId }, tone: "red" });
        this.act(e.targetId, { t: e.t, kind: "betrayal", msg: { key: "logRows.betrayedIn", a: e.id }, tone: "red" });
        break;
      case "say":
        this.add({ t: e.t, kind: "say", msg: { key: "logRows.say", a: e.id, b: e.targetId }, quote: e.text });
        this.act(e.id, { t: e.t, kind: "say_out", msg: { key: "logRows.saidTo", b: e.targetId }, sub: e.text, tone: "ink" });
        this.act(e.targetId, { t: e.t, kind: "say_in", msg: { key: "logRows.saidBy", a: e.id }, sub: e.text, tone: "ink" });
        break;
      case "attack": {
        const vars = { damage: e.damage, hp: e.targetHp };
        this.act(e.id, {
          t: e.t,
          kind: "attack_out",
          msg: e.hit ? { key: "logRows.hit", b: e.targetId, weapon: e.weapon, lower: true, vars } : { key: "logRows.missed", b: e.targetId, weapon: e.weapon, lower: true },
          tone: e.hit ? "ink" : "faint",
        });
        this.act(e.targetId, {
          t: e.t,
          kind: "attack_in",
          msg: e.hit ? { key: "logRows.hitBy", a: e.id, weapon: e.weapon, lower: true, vars } : { key: "logRows.missedBy", a: e.id, weapon: e.weapon, lower: true },
          tone: e.hit ? "red" : "faint",
        });
        break;
      }
      case "stun":
        this.act(e.targetId, { t: e.t, kind: "stun", msg: { key: "logRows.stunned", a: e.id, vars: { seconds: e.seconds } }, tone: "red" });
        break;
      case "pickup":
        this.add({ t: e.t, kind: "loot", msg: { key: "logRows.loot", a: e.id, b: e.fromId, weapon: e.weapon } });
        this.act(e.fromId, { t: e.t, kind: "pickup", msg: { key: "logRows.lootedBy", a: e.id, weapon: e.weapon, lower: true }, tone: "faint" });
        this.act(e.id, { t: e.t, kind: "pickup", msg: { key: "logRows.pickedUp", b: e.fromId, weapon: e.weapon, lower: true }, tone: "ink" });
        break;
      case "collar":
        this.act(e.id, { t: e.t, kind: "collar", msg: { key: e.state === "beeping" ? "logRows.collarBeeping" : "logRows.collarQuiet", sector: e.sector }, tone: e.state === "beeping" ? "amber" : "faint" });
        break;
      case "match_end": {
        // The closing PA (same instant, no sectors) reads from the end of the match.
        const pa = this.lastPa;
        if (pa && pa.t === e.t && pa.pa && !pa.pa.sectors?.length) {
          pa.pa = { ...pa.pa, end: { winnerId: e.winnerId, reason: e.reason } };
          pa.rev++;
        }
        this.add({
          t: e.t,
          kind: "end",
          msg: e.winnerId ? { key: "logRows.endWinner", a: e.winnerId, vars: { time: formatClock(e.durationMs) } } : { key: "logRows.endNone", vars: { time: formatClock(e.durationMs) } },
        });
        break;
      }
      default:
        return false;
    }
    this.version++;
    return true;
  }

  /** The PA banner showed the LLM rewrite (or kept the template): keep the log in step. */
  /** Attach a PA's template facts (computed by the game store, which tracks zones and deaths). */
  setAnnouncementFacts(seq: number, facts: PaFacts) {
    const entry = this.bySeq.get(seq);
    if (!entry) return;
    entry.pa = { ...facts, end: entry.pa?.end ?? facts.end ?? null };
    entry.rev++;
    this.version++;
  }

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
