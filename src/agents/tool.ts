// The single `act` tool every agent uses to choose its move.
// Flat schema so it works with strict tool use (no oneOf, no numeric/string
// constraints). Field-level rules are enforced by validateAct().

import type { ActInput, ActionKind } from "@/engine/types";
import { GAME, parseSector } from "@/config/game";

export const ACTIONS: ActionKind[] = [
  "move_to",
  "hide",
  "attack",
  "flee",
  "pick_up",
  "propose_alliance",
  "respond_alliance",
  "say",
  "wait",
];

export const ACT_TOOL = {
  name: "act",
  description:
    "Choose your character's single game move for this turn. Call this exactly once per turn. " +
    "Fields used per action — move_to: sector (e.g. \"D4\") or x and y in meters. attack: target_id. " +
    "flee: target_id (who you are fleeing from). propose_alliance: target_id and message. " +
    "respond_alliance: target_id (who proposed) and accept. say: target_id and message. " +
    "hide, pick_up, wait: no extra fields. Always include thought.",
  strict: true,
  input_schema: {
    type: "object" as const,
    properties: {
      action: { type: "string", enum: ACTIONS, description: "The game move." },
      thought: {
        type: "string",
        description: `Your character's brief, in-character tactical thought, first person, at most ${GAME.THOUGHT_MAX} characters. Not graphic.`,
      },
      target_id: { type: "string", description: "A classmate id such as \"B06\" or \"G11\"." },
      sector: { type: "string", description: "Destination sector for move_to, column A–J plus row 1–10, e.g. \"F7\"." },
      x: { type: "number", description: "Destination x in meters (0–1000, west→east) for move_to." },
      y: { type: "number", description: "Destination y in meters (0–1000, north→south) for move_to." },
      message: { type: "string", description: `What you say out loud, at most ${GAME.MESSAGE_MAX} characters.` },
      accept: { type: "boolean", description: "For respond_alliance: true to accept, false to reject." },
    },
    required: ["action", "thought"],
    additionalProperties: false,
  },
};

const PLACEHOLDER_RE = /^(placeholder|thought|n\/a|none|\.{0,3}|…)$/i;

/** Trims to max chars at a word boundary with an ellipsis; drops placeholder text. */
export function clampText(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (PLACEHOLDER_RE.test(t)) return "";
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, "")}…`;
}

export type ActValidation = { ok: true; act: ActInput } | { ok: false; reason: string };

/** Validates and normalizes raw tool input. Truncates long strings rather than failing. */
export function validateAct(raw: unknown): ActValidation {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "input is not an object" };
  const r = raw as Record<string, unknown>;
  const action = r.action as ActionKind;
  if (!ACTIONS.includes(action)) return { ok: false, reason: `unknown action ${String(r.action)}` };
  const thought = clampText(typeof r.thought === "string" ? r.thought : "", GAME.THOUGHT_MAX);
  const act: ActInput = { action, thought };
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const target = str(r.target_id)?.toUpperCase();
  const message = str(r.message) ? clampText(str(r.message)!, GAME.MESSAGE_MAX) : undefined;

  switch (action) {
    case "move_to": {
      const sector = str(r.sector);
      if (sector && parseSector(sector)) act.sector = sector.toUpperCase();
      else if (typeof r.x === "number" && typeof r.y === "number" && Number.isFinite(r.x) && Number.isFinite(r.y)) {
        act.x = Math.max(0, Math.min(GAME.WORLD, r.x));
        act.y = Math.max(0, Math.min(GAME.WORLD, r.y));
      } else return { ok: false, reason: "move_to needs a valid sector or x,y" };
      break;
    }
    case "attack":
    case "flee":
      if (!target) return { ok: false, reason: `${action} needs target_id` };
      act.target_id = target;
      break;
    case "propose_alliance":
    case "say":
      if (!target) return { ok: false, reason: `${action} needs target_id` };
      act.target_id = target;
      act.message = message ?? (action === "say" ? "…" : "Let's stick together.");
      break;
    case "respond_alliance":
      if (!target) return { ok: false, reason: "respond_alliance needs target_id" };
      act.target_id = target;
      act.accept = r.accept === true;
      break;
    default:
      break;
  }
  return { ok: true, act };
}
