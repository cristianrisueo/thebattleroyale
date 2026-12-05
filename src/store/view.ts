// View models: what React components render. Produced by the engine adapter
// (live) or by mock data (playground). Plain data, plus the two pure helpers
// that put toasts and the PA banner into the interface language (BRLAB-23).

import type { Archetype, Effort, Gender, StudentId } from "@/engine/types";
import type { ZoneReason } from "@/engine/events";
import type { WeaponId } from "@/config/weapons";
import { ROSTER_BY_ID, displayName } from "@/config/roster";
import { formatClock } from "@/config/game";
import type { Translator } from "@/i18n/core";

export type DeathCause = "combat" | "zone" | "collar";

export interface StudentView {
  id: StudentId;
  number: number;
  gender: Gender;
  name: string;
  /** Seed for the avatar (the student's name). */
  tags: [string, string, string];
  pitch: string;
  archetype: Archetype;
  /** Current item (after any loot). */
  weaponId: WeaponId;
  /** Item issued at the school. */
  issuedWeaponId: WeaponId;
  /** Items taken from bodies, in order. */
  loots: { weaponId: WeaponId; droppedId: WeaponId; fromId: StudentId }[];
  /** Dead students: items taken from this body, in order. */
  lootedBy: { id: StudentId; weaponId: WeaponId }[];
  hp: number;
  kills: number;
  allies: StudentId[];
  alive: boolean;
  departed: boolean;
  cause?: DeathCause;
  killedBy?: StudentId;
  killedWith?: WeaponId;
  deathSector?: string;
  deathMs?: number;
  sector: string;
  x: number;
  y: number;
  collar: "armed" | "beeping" | "detonated";
  hiding: boolean;
  intent?: { x: number; y: number; label: string };
  lastSaid?: { to: StudentId; text: string; atMs: number };
  thought?: { text: string; atMs: number; source: "llm" | "heuristic" };
  decisions: number;
  pending: boolean;
}

export interface ZoneView {
  sector: string;
  state: "announced" | "active";
  activatesAtMs: number;
}

/** What a toast says, as data, so it can be shown in any language (toastLines). */
export type ToastMsg =
  | { kind: "eliminated"; id: StudentId; killerId?: StudentId; weapon?: WeaponId }
  /** Collar deaths in a forbidden zone; several within 1 s in the same sector share one toast. */
  | { kind: "collarZone"; ids: StudentId[]; sector: string }
  /** Collar deaths at the time limit (grouped the same way). */
  | { kind: "collarTime"; ids: StudentId[] }
  | { kind: "zoneAnnounced"; sectors: string[]; activatesAt: number };

export interface ToastView {
  id: number;
  kind: "combat" | "zone" | "collar" | "info";
  /** English text, as before (EN shows it as is). */
  title: string;
  detail: string;
  atMs: number;
  /** Structured content for other languages; absent on UI-made toasts (onboarding), which pass their own strings. */
  msg?: ToastMsg;
}

export interface AnnouncementView {
  id: number;
  atMs: number;
  speaker: string;
  /** The event's text, or the LLM announcer's rewrite (EN shows it as is). */
  text: string;
  source: "llm" | "template";
  // The facts of the engine's template, for other languages (paText). Optional for mocks.
  /** Students announced dead, in the event's order. */
  dead?: StudentId[];
  /** Sectors announced forbidden (sorted, as in the event). */
  sectors?: string[];
  /** When those sectors activate, as the engine labels it ("5:30"); null without sectors. */
  atLabel?: string | null;
  /** The match's first announcement. */
  first?: boolean;
  /** Why the zones were announced (stalemate and endgame add a line). */
  reason?: ZoneReason | null;
  /** Students alive at the announcement (the endgame line). */
  remaining?: number;
  /** The closing announcement: the match ended (filled from match_end). */
  end?: { winnerId: StudentId | null; reason: "winner" | "collars" | "all_dead" } | null;
}

const genderOf = (id: StudentId) => ROSTER_BY_ID[id]?.gender;
const labelled = (t: Translator, id: StudentId) => `${t.classLabel(id)} ${displayName(id)}`;

/** A toast's two lines in `t`'s language. English (and toasts without `msg`) keep their own text. */
export function toastLines(t: Translator, toast: ToastView): { title: string; detail: string } {
  const m = toast.msg;
  if (!m || t.lang === "en") return { title: toast.title, detail: toast.detail };
  switch (m.kind) {
    case "eliminated":
      return {
        title: t("toastText.eliminated", { name: labelled(t, m.id), gender: genderOf(m.id) }),
        detail: m.killerId ? t("toastText.killerDetail", { label: t.classLabel(m.killerId), name: displayName(m.killerId), weapon: t.weapon(m.weapon ?? "fists") }) : "",
      };
    case "collarZone":
    case "collarTime": {
      const n = m.ids.length;
      const zone = m.kind === "collarZone";
      if (n === 1) return { title: zone ? t("toastText.collarZone", { sector: m.sector }) : t("toastText.collarTime"), detail: labelled(t, m.ids[0]) };
      const names = m.ids.map(displayName);
      return {
        title: zone ? t("toastText.groupZone", { n, sector: m.sector }) : t("toastText.groupTime", { n }),
        detail: n <= 3 ? names.join(" · ") : t("toastText.andMore", { names: names.slice(0, 3).join(" · "), n: n - 3 }),
      };
    }
    case "zoneAnnounced":
      return { title: t.n("toastText.zoneAnnounced", m.sectors.length), detail: t("toastText.zoneDetail", { sectors: m.sectors.join(" · "), time: formatClock(m.activatesAt) }) };
  }
}

/**
 * The PA text in `t`'s language. English shows the event's text or the LLM
 * rewrite, as before; other languages show the engine's template rebuilt from
 * the announcement's facts (agents and the event log stay in English).
 */
export function paText(t: Translator, a: AnnouncementView): string {
  if (t.lang === "en" || !a.dead || !a.sectors) return a.text;
  if (a.end) {
    if (a.end.winnerId) return t("paTemplate.finalWinner", { name: displayName(a.end.winnerId), gender: genderOf(a.end.winnerId) });
    return a.end.reason === "collars" ? t("paTemplate.finalCollars") : t("paTemplate.finalAllDead");
  }
  const parts: string[] = [t(a.first ? "paTemplate.attentionFirst" : "paTemplate.attention")];
  if (a.dead.length) parts.push(t(a.first ? "paTemplate.deadSinceStart" : "paTemplate.deadSinceLast", { names: t.list(a.dead.map(displayName)) }));
  else if (!a.first) parts.push(t("paTemplate.nobodyDied"));
  if (a.sectors.length) {
    const time = a.atLabel ?? "";
    parts.push(a.sectors.length === 1 ? t("paTemplate.sectorForbidden", { sector: a.sectors[0], time }) : t("paTemplate.sectorsForbidden", { sectors: t.list(a.sectors), time }));
  }
  if (a.reason === "stalemate") parts.push(t("paTemplate.stalemate"));
  if (a.reason === "endgame") parts.push(t("paTemplate.endgame", { n: a.remaining ?? 0 }));
  return parts.join(" ");
}

export interface MatchSettings {
  seed: string;
  aiEnabled: boolean;
  /** Legacy single model. Used as `models: [model]` when `models` is absent. */
  model: string | null;
  /** Legacy effort, honoured only without `models`; experiment models always run at LAB_EFFORT (medium). */
  effort: Effort | null;
  /** Experiment models, 1–4 from the catalog in src/config/models.ts, in wheel order. Each student gets one by the stratified assignment. */
  models?: string[];
  /** Two islands in parallel: island 2 rotates the assignment (default 1). */
  island?: 1 | 2;
  spendCapUsd: number;
  estimate: { low: number; high: number } | null;
  /** Replay of an archived session (BRLAB-13): read-only, no keys, no cost; the match re-simulates its recorded decisions. */
  replay?: boolean;
}

export interface MatchStats {
  durationMs: number;
  decisions: number;
  byOutcome: Record<string, number>;
  refusals: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd: number;
  estimate: { low: number; high: number } | null;
  /** LLM scheduler: effective concurrency (current, lowest, highest) and requests dropped in the queue. */
  scheduler: { concurrency: number; concurrencyMin: number; concurrencyMax: number; queueTimeouts: number } | null;
  /** Zone safety-net rescues (decision outcome zone_override). */
  overrides: number;
}

export interface HudView {
  matchMs: number;
  totalMs: number;
  remaining: number;
  total: number;
  worldClock: string;
  dayFrac: number;
  nextZone: { sector: string; inMs: number } | null;
  /** The school's countdown, from the first departure until it is forbidden. */
  school: { sector: string; inMs: number } | null;
  departing: StudentId | null;
  costUsd: number;
  spendCapReached: boolean;
  degraded: null | "rate_limit" | "network";
  phase: "departure" | "play" | "ended";
}
