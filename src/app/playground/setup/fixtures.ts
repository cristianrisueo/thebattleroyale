// Start-form starting states for the playground and the /playground/setup preview.
// Placeholder key strings only: nothing here is a real key and nothing is sent.

import type { SetupInitial } from "@/ui/setup/SetupScreen";

const ANTHROPIC = { status: "valid" as const, value: "playground-anthropic", models: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] };
const OPENAI = { status: "valid" as const, value: "playground-openai", models: ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.2-astra"] };
const GOOGLE = { status: "valid" as const, value: "playground-google", models: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-carbon"] };
const XAI = { status: "valid" as const, value: "playground-xai", models: ["grok-4.3", "grok-4.7"] };

export const SETUP_STATES: { id: string; label: string; initial: SetupInitial }[] = [
  { id: "empty", label: "No key yet · models locked", initial: {} },
  { id: "defaults", label: "Anthropic + OpenAI verified · two cheap models ticked by default · 1 island", initial: { keys: { anthropic: ANTHROPIC, openai: OPENAI } } },
  { id: "three", label: "Three keys · three models · 2 islands, about 2× cost", initial: { keys: { anthropic: ANTHROPIC, google: GOOGLE, xai: XAI }, selected: ["claude-haiku-5-5", "gemini-3.8-flash", "grok-4.3"] } },
  { id: "four", label: "Four models, one from each lab · 2 islands · fewer students per model", initial: { keys: { anthropic: ANTHROPIC, openai: OPENAI, google: GOOGLE, xai: XAI }, selected: ["claude-haiku-5-5", "gpt-6-luna", "gemini-3.5-flash-lite", "grok-4.3"] } },
  { id: "samekey", label: "Three models from one key · 2 islands · one-key warning", initial: { keys: { anthropic: ANTHROPIC }, selected: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] } },
  { id: "five", label: "Five models · error: up to four", initial: { keys: { anthropic: ANTHROPIC, openai: OPENAI }, selected: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "gpt-6-luna", "gpt-6.2-sol"] } },
  { id: "none", label: "BEGIN with no model · error: pick one", initial: { keys: { anthropic: ANTHROPIC }, selected: [], tried: true } },
  {
    id: "keystates",
    label: "Key states: checking · rejected · not checked · empty after Verify",
    initial: { keys: { anthropic: { value: "playground-anthropic", status: "checking" }, openai: { value: "playground-rejected", status: "denied" }, google: { value: "playground-google", status: "unknown", models: GOOGLE.models }, xai: { value: "", error: true } }, selected: ["gemini-3.5-flash-lite"] },
  },
];
