// PA announcer: Haiku rewrites the template announcement in the instructor's
// voice. The rewrite is used only if it passes a fact check: every dead name
// and every sector appears, no other student is named, and it is short.
// Otherwise the template stays (it is already on screen, so nothing waits).

import type Anthropic from "@anthropic-ai/sdk";
import { ANNOUNCER_MODEL, costUsd, type Usage } from "@/config/models";
import { ROSTER, displayName } from "@/config/roster";
import type { NamesMode, StudentId } from "@/engine/types";

const TIMEOUT_MS = 6000;

function system(mode: NamesMode): string {
  const who =
    mode === "original"
      ? "the instructor running the Program in a fan-made simulation inspired by Koushun Takami's novel Battle Royale"
      : "the instructor running a fictional government survival exercise in an original simulation";
  return [
    `You write one PA announcement for ${who}. Players only watch; the students are AI agents.`,
    "Voice: a cheerful, bureaucratic schoolteacher reading the daily notices, which makes it unsettling. Original wording only; never quote any book or film.",
    "Rules: keep every fact you are given exactly (every name, every sector, every time). Add no other names, deaths or sectors. No graphic violence, no gore. 2 to 4 sentences, under 70 words. Plain text, no quotation marks around the whole thing.",
  ].join("\n");
}

export interface AnnouncementFacts {
  dead: StudentId[];
  sectors: string[];
  atLabel: string | null;
  remaining: number;
  final: boolean;
  winner: StudentId | null;
  template: string;
}

export function factCheck(text: string, facts: AnnouncementFacts, mode: NamesMode): string | null {
  if (!text || text.length > 520) return "length";
  const lower = text.toLowerCase();
  for (const id of facts.dead) if (!lower.includes(displayName(id, mode).toLowerCase())) return `missing ${id}`;
  for (const s of facts.sectors) if (!new RegExp(`\\b${s}\\b`, "i").test(text)) return `missing ${s}`;
  if (facts.atLabel && facts.sectors.length && !text.includes(facts.atLabel)) return "missing time";
  if (facts.winner && !lower.includes(displayName(facts.winner, mode).toLowerCase())) return "missing winner";
  const allowed = new Set([...facts.dead, ...(facts.winner ? [facts.winner] : [])]);
  for (const r of ROSTER) {
    if (allowed.has(r.id)) continue;
    const name = displayName(r.id, mode).toLowerCase();
    if (lower.includes(name)) return `extra name ${r.id}`;
  }
  return null;
}

export async function rewriteAnnouncement(client: Anthropic, mode: NamesMode, facts: AnnouncementFacts): Promise<{ text: string | null; usage: Usage; costUsd: number; reason?: string }> {
  const zero: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const lines = [
    facts.final ? "This is the final announcement of the match." : "",
    facts.dead.length ? `Died since the last announcement: ${facts.dead.map((d) => displayName(d, mode)).join(", ")}.` : "Nobody died since the last announcement.",
    facts.sectors.length ? `New forbidden sectors: ${facts.sectors.join(", ")}, active at ${facts.atLabel} on the match clock.` : "",
    facts.winner ? `The winner is ${displayName(facts.winner, mode)}.` : "",
    facts.final && !facts.winner ? "There is no winner: time ran out and every remaining collar detonated." : "",
    facts.final ? "" : `Students still alive: ${facts.remaining}.`,
    `Plain version for reference: ${facts.template}`,
  ].filter(Boolean);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const msg = await client.messages.create(
      {
        model: ANNOUNCER_MODEL,
        max_tokens: 1024,
        system: system(mode),
        output_config: { effort: "low" },
        messages: [{ role: "user", content: lines.join("\n") }],
      },
      { signal: ctrl.signal, timeout: TIMEOUT_MS },
    );
    const u = msg.usage;
    const usage: Usage = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
    const cost = costUsd(ANNOUNCER_MODEL, usage);
    if (msg.stop_reason === "refusal") return { text: null, usage, costUsd: cost, reason: "refusal" };
    const text = msg.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .replace(/^["“]|["”]$/g, "")
      .trim();
    const problem = factCheck(text, facts, mode);
    return problem ? { text: null, usage, costUsd: cost, reason: problem } : { text, usage, costUsd: cost };
  } catch (e) {
    return { text: null, usage: zero, costUsd: 0, reason: e instanceof Error ? e.message.slice(0, 80) : "error" };
  } finally {
    clearTimeout(timer);
  }
}
