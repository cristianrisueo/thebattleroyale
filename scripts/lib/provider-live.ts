// Shared by scripts/provider-check.ts and scripts/proof-run.ts: the env var per
// provider and the observation fixtures the live decisions are asked on (real
// observations from a seeded bot match, the students who see someone first).
import type { AgentCallResult } from "../../src/agents/client";
import type { Provider } from "../../src/config/models";
import { HeuristicController } from "../../src/engine/heuristics";
import { Match } from "../../src/engine/match";
import type { Observation } from "../../src/engine/types";

/** Env var per provider (docs/OPERATIONS.md). Read by presence and passed straight to the adapter; never printed. Never ANTHROPIC_API_KEY. */
export const KEY_ENV: Record<Provider, string> = { anthropic: "BR_SPIKE_KEY", openai: "BR_OPENAI_KEY", google: "BR_GOOGLE_KEY", xai: "BR_XAI_KEY" };

/** `n` observations from three minutes of a seeded bot match, students who see someone first. */
export function fixtures(n = 3, seed = "PROVIDER-CHECK"): { studentId: string; o: Observation }[] {
  const m = new Match({ seed });
  m.controller = new HeuristicController();
  while (m.t < 180_000 && !m.ended) m.advance(1000);
  const alive = m.students.filter((s) => s.alive);
  const scored = alive.map((s) => ({ s, o: m.observe(s.id, "spotted") })).sort((a, b) => b.o.visible.length - a.o.visible.length);
  return scored.slice(0, n).map(({ s, o }) => ({ studentId: s.id, o }));
}

/** One line for what an answer was: the act, or why there was none. */
export function describeAnswer(r: AgentCallResult): string {
  if (r.outcome === "ok") return `${r.act?.action}${r.act?.target_id ? ` ${r.act.target_id}` : ""}${r.act?.sector ? ` ${r.act.sector}` : ""}`;
  return String(r.refusalText ?? r.invalidReason ?? `${r.errorKind}: ${r.errorMessage}`);
}
