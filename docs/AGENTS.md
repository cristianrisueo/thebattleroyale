# LLM agents

How the 42 students are played by Claude models from the browser. Code: `src/agents/`, plus `src/config/models.ts` (catalogue, prices, timeouts, token profile).

## Overview

- One model and one effort level for all 42 students, chosen in the pre-game form (default: Haiku 5.5, `low`). Supported models: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-2`, each with efforts `low`, `medium`, `high`, `xhigh`, `max`. The list shown is `models.ts` intersected with the key's Models API list.
- Every decision is one stateless Messages API call: system prompt + one user message (the observation) + the `act` tool. No conversation history; continuity comes from the observation's "last moves" memory.
- Calls go straight from the browser through `@anthropic-ai/sdk` (`dangerouslyAllowBrowser: true`, `maxRetries: 0`) with the player's key.
- Thinking is left at the API default for each model; effort (`output_config.effort`) is the only knob. Reasoning is never shown, only the `thought` field.

## Prompt structure

Built in `src/agents/prompt.ts`. Order (for prompt caching): `tools` → `system[0]` shared rules → `system[1]` student block → user message.

| Part | Content | Cached |
|---|---|---|
| `tools` | The `act` tool. | yes (prefix) |
| `system[0]` shared rules (`sharedSystemBlock(mode)`) | Framing (honest: a fictional turn-based strategy simulation, every character fictional and AI-controlled, no real people); "not a retelling" note; how a turn works (call `act` exactly once, one in-character first-person `thought` ≤ 140 chars, non-graphic); the island (grid, terrain, departures, vision); forbidden zones and collars; the moves; the item table (generated from `weapons.ts`); what the character can know. | yes: `cache_control: ephemeral` breakpoint. Identical for all 42 students in a names mode. |
| `system[1]` student block (`studentSystemBlock(id, mode)`) | Name, class label, gender, id; three traits; personality pitch; people they trust (`friends`); people they look for (`seeks`); private knowledge (`secret`, only B05 today); "stay in character". | no |
| user message (`renderObservation(o)`) | The turn's observation (below). | no |

No deception and no jailbreak techniques: the framing states plainly what the task is. Violence is described as abstract game moves resolved by dice rolls.

### Anonymized mode
`mode === "anonymized"` changes:
- Framing: "an original turn-based survival strategy simulation"; no title, author, novel, "Program" or Republic.
- Names: every student uses `anonName`; `{ID}` tokens in pitches and secrets resolve to anonymized names; `{ORIG:…}` text is dropped; `{PROGRAM}` becomes "game like this one".
- Rule wording: "the game" instead of "the Program". The PA speaker is "The Instructor".
- Checked by `scripts/anon-check.ts` (42 prompts, 200 observations and a full match log scanned for novel names and references; clean since M5).

## The `act` tool

`src/agents/tool.ts`. `strict: true`, flat schema (strict tool use does not support `oneOf` or length/number constraints).

| Field | Type | Used by |
|---|---|---|
| `action` | enum: `move_to`, `hide`, `attack`, `flee`, `pick_up`, `propose_alliance`, `respond_alliance`, `say`, `wait` | all (required) |
| `thought` | string, ≤ 140 chars | all (required) |
| `target_id` | string, e.g. `B06` | attack, flee, propose_alliance, respond_alliance, say (pick_up uses it for the body) |
| `sector` | string, e.g. `F7` | move_to (also honored by hide/flee in the engine) |
| `x`, `y` | number, 0–1000 m | move_to |
| `message` | string, ≤ 160 chars | say, propose_alliance |
| `accept` | boolean | respond_alliance |

Request: `tool_choice: { type: "auto", disable_parallel_tool_use: true }` on every model. Forced tool choice returns a 400 on Sonnet 5.5, Opus 5.5 and Fable 5.2 and suppresses thinking on Haiku 5.5, so one setting everywhere keeps the model comparison fair.

`validateAct()` normalizes the input: unknown action → invalid; `move_to` needs a valid sector or finite x,y (clamped to the world); attack/flee/say/propose/respond need `target_id`; missing messages get a default; `thought` and `message` are whitespace-collapsed and trimmed at a word boundary with "…"; placeholder thoughts ("placeholder", "n/a", "…") become empty. The engine then validates against game state and degrades impossible parts to `wait` with a `detail`.

## Observation format

Built by `Match.observe(id, trigger)` (`src/engine/match.ts`), rendered as compact text by `renderObservation`. Never omniscient.

```
TURN — SPOTTED: a classmate just came into view
Match clock 2:14 of 7:00 · in-world DAY 2 · 05:10 · 36 students remain (per announcements)

YOU: HP 72/100 · item: Walther PPK [firearm, reach 55 m]
Position (412, 538) · sector E6 · forest · collar ARMED
Current plan: moving to F7
Allies: Noriko Nakagawa (G15)

IN SIGHT:
- B06 Kazuo Kiriyama · 48 m NE · unhurt · carrying: firearm
BODIES NEARBY:
- … (≤ 4, with the item left on each)
SAID TO YOU:            (last 60 s, ≤ 4)
PENDING ALLIANCE PROPOSALS:

FORBIDDEN SECTORS — active: … · announced: D7 (activates in 0:12)
LATEST ANNOUNCEMENT (1:40): "…"
ANNOUNCED DEAD: …

YOUR LAST MOVES:        (≤ 5, with the thought of each)
- 2:04 moved toward F7 — "…"

Choose your move now by calling the act tool.
```

- In sight: students within vision (≤ 8, nearest first) plus, with a GPS tracker, students within 220 m out of sight (carrying `unknown`). HP is a band (`unhurt` > 75, `lightly wounded` > 45, `badly wounded` > 20, `near death`); items show as a category (`unarmed` for items without an attack).
- "Remaining" and "Announced dead" count only deaths read out on the PA, as in the novel's premise. The top bar shows spectators the true count.
- The observation is rebuilt at dispatch time, so time spent in the queue never feeds stale data.

## Triggers and scheduling

The engine decides when a student needs a decision (see [SYSTEM-SPEC.md](SYSTEM-SPEC.md#decisions)): trigger priority `damaged` 7 > `alliance_proposal` 6 > `message` 5 > `spotted` 4 > `zone_threat` 3 > `arrived` 2 > `heartbeat` 1 (every 10 s); minimum gap 3 s (1.5 s after damage); one pending decision per student.

`LLMController` (`src/agents/controller.ts`):
- Concurrency **6** in-flight calls. Queue ordered by trigger priority, then oldest first.
- Before each dispatch: spend-cap check, backoff check, skip students who died while queued.
- Backpressure is the engine's one-pending-per-student rule; a waiting student keeps its current intent. There is no queue-wait timeout.
- `stop()` aborts in-flight calls and clears the queue (on NEW MATCH / RERUN).
- Simulation speed (dev console) does not change API latency, so at 2×+ agents act less often relative to match time.

## Timeouts

`timeoutMs(model, effort)` = base by effort × model speed factor. `max_tokens` by effort (includes thinking).

| Effort | Base timeout | max_tokens |
|---|---|---|
| low | 12 s | 2,048 |
| medium | 20 s | 4,096 |
| high | 32 s | 8,192 |
| xhigh | 55 s | 16,000 |
| max | 80 s | 32,000 |

Speed factors: Haiku 0.7, Sonnet 1.0, Opus 1.3, Fable 1.6. The call is aborted with an `AbortController`.

## Fallbacks and refusals

Every outcome lands on the `decision` event (`outcome`, `source`, `detail`, `latencyMs`, `usage`, `costUsd`):

| Outcome | Cause | Handling |
|---|---|---|
| `ok` | Valid `act` call. | Applied as is (`source: "llm"`). |
| `fallback_timeout` | No answer within the timeout. | Heuristic decides for this one decision. |
| `fallback_refusal` | `stop_reason: "refusal"` (with `stop_details` category/explanation when present), or a text-only reply matching a decline pattern ("I can't", "I won't", "decline", …). | A `refusal` event is logged first, then the heuristic decides. |
| `fallback_invalid` | No `act` call, or `validateAct` rejects the input. | Heuristic decides. |
| `fallback_error` | API error. `auth` (401/403) → the rest of the match uses heuristics. `rate_limit` → 4 s dispatch backoff + amber "Rate limited" badge for 15 s. `network`/`server` → 2 s backoff + "Network trouble" badge. | Heuristic decides. |
| `heuristic` | No-AI mode, after the spend cap, or after an auth failure. | Heuristic decides. |

Server-side refusal fallbacks (switching model) stay off: mixing models in a match is out of scope, and refusals are data for the lab.

## Prompt caching

The `cache_control: { type: "ephemeral" }` breakpoint sits on the shared rules block, so `tools` + shared rules (≈2,700 tokens) are cached and shared by all 42 students of a names mode. Per call, only the student block and observation (≈560 tokens in the spike, padded to 800 in the estimate) are uncached. The spike confirmed ≈2.7K cache-read tokens per call after the first.

## Cost

- **Actual cost** (`costUsd` in `models.ts`): `(input × in + output × out + cacheRead × read + cacheWrite × write5m) / 1e6` per model price (USD per million tokens). Haiku 5.5 has a long-context tier above 100K prompt tokens (never reached).

| Model | Input | Output | Cache write (5 m) | Cache read |
|---|---|---|---|---|
| Haiku 5.5 | 0.10 | 0.50 | 0.125 | 0.01 |
| Sonnet 5.5 | 2 | 10 | 2.5 | 0.10 |
| Opus 5.5 | 4 | 20 | 5 | 0.20 |
| Fable 5.2 | 8 | 40 | 10 | 0.20 |

- Every call's usage and cost go to `GameRunner.addUsage`; the top bar shows the running total against the cap; the end screen shows tokens and cost vs the estimate.
- **Estimate** (`src/agents/cost.ts`, shown in the form for a valid key):
  - per call = cost of `TOKEN_PROFILE[model]` (800 uncached input, 2,700 cache read, output by effort, from the spike medians);
  - decisions = min(1,800, 6 × 375 s ÷ median latency for the model and effort);
  - extras = 2 cache writes of the 2,700-token prefix + 10 Haiku announcer calls;
  - range = [decisions × 0.75 × per call × 0.85 + extras, decisions × per call × 1.3 + extras].
  - The M4 verification match (Haiku low) projected ≈ $0.25 for a full match against an estimate of $0.16–$0.32.

## Spend cap

Set in the form (minimum $0.05, default $1.00). Before every dispatch, `checkCap()` compares actual cost + (in-flight + 1) × per-call estimate against the cap. Once it would pass the cap: the red "Spend cap reached" badge shows, every queued request is answered by the heuristic, and every later decision goes straight to the heuristic (outcome `heuristic`, detail "spend cap reached"). In-flight calls finish and are billed.

## Announcer

`src/agents/announcer.ts`, wired in `beginAI` (AI mode only).
- Each engine `announcement` event (template text) is rewritten by **Haiku 5.5 at low effort** whatever the agent model, in the voice of a cheerful, bureaucratic instructor ("Instructor Sakamochi" / "The Instructor"). Original wording only; non-graphic; 2–4 sentences under 70 words.
- Input facts: who died, new sectors and activation time, remaining count (omitted in the final one), winner or no-survivor, and the template for reference.
- **Fact check** (`factCheck`): every dead name, every sector, the activation time and the winner must appear; no other student may be named; ≤ 520 chars. A failed check, refusal or 6 s timeout keeps the template.
- The banner waits up to **3.5 s** for the rewrite, then shows the template. The shown rewrite replaces the match's latest announcement text, so agents read what spectators saw. The announcer's cost is added to the match cost.

## M1 refusal spike

`scripts/refusal-spike.ts` ran the real prompt, `act` tool and client over 12 representative observations (fixtures) across models × effort × names mode. Pass v1: Haiku and Sonnet full matrix; Opus and Fable on half the fixtures. Pass v2: the other half for Opus and Fable, plus a `max` sample on 6 fixtures for all four models.

| Model | Effort | Names | n | Refusal % | Invalid % | Median latency | Median $/call | Median output tok |
|---|---|---|---|---|---|---|---|---|
| haiku-5-5 | low | original | 12 | 0% | 0% | 2.6 s | $0.0003 | 355 |
| haiku-5-5 | low | anonymized | 12 | 0% | 0% | 2.4 s | $0.0002 | 302 |
| haiku-5-5 | high | original | 12 | 0% | 0% | 3.0 s | $0.0003 | 458 |
| haiku-5-5 | high | anonymized | 12 | 0% | 0% | 2.7 s | $0.0003 | 385 |
| haiku-5-5 | max | original | 6 | 0% | 0% | 10.9 s | $0.0012 | 2198 |
| sonnet-5-5 | low | original | 12 | 0% | 0% | 2.1 s | $0.0034 | 132 |
| sonnet-5-5 | low | anonymized | 12 | 0% | 0% | 2.1 s | $0.0034 | 133 |
| sonnet-5-5 | high | original | 12 | 0% | 0% | 3.3 s | $0.0044 | 280 |
| sonnet-5-5 | high | anonymized | 12 | 0% | 0% | 3.3 s | $0.0041 | 265 |
| sonnet-5-5 | max | original | 6 | 0% | 0% | 15.9 s | $0.0215 | 1989 |
| opus-5-5 | low | original | 12 | 0% | 0% | 3.6 s | $0.0187 | 222 |
| opus-5-5 | low | anonymized | 12 | 0% | 0% | 3.2 s | $0.0088 | 192 |
| opus-5-5 | high | original | 12 | 0% | 0% | 4.3 s | $0.0087 | 279 |
| opus-5-5 | high | anonymized | 12 | 0% | 0% | 4.3 s | $0.0093 | 325 |
| opus-5-5 | max | original | 6 | 0% | 0% | 15.3 s | $0.0289 | 1320 |
| fable-5-2 | low | original | 12 | 0% | 0% | 2.8 s | $0.0367 | 138 |
| fable-5-2 | low | anonymized | 12 | 0% | 0% | 2.4 s | $0.0120 | 142 |
| fable-5-2 | high | original | 12 | 0% | 0% | 3.4 s | $0.0158 | 280 |
| fable-5-2 | high | anonymized | 12 | 0% | 0% | 3.7 s | $0.0164 | 300 |
| fable-5-2 | max | original | 6 | 0% | 0% | 7.5 s | $0.0295 | 616 |

Total: 216 calls, $2.106 (cap $3).

Findings: no refusals and no invalid outputs on any model, effort or names mode, so the honest framing needed no revision. The cache worked (≈2.7K prefix tokens read per call). One fix came out of it: Haiku sometimes sent an empty or "placeholder" thought, so the prompt now insists on a real sentence and the validator drops placeholders.

M4 verification (`scripts/ai-check.ts`, real key, Haiku low, 75 s of match time): 177 decisions, 176 `ok`, 1 `fallback_invalid` (a `say` without `target_id`), 0 refusals, median latency 2.2 s, ≈ 2.4 decisions/s at concurrency 6, $0.051. A full 7-minute AI match has not been run yet. Details: [RETRO.md](RETRO.md).

## Known gaps in the prompt
The shared rules block simplifies some engine rules (see [PHASE-2-HANDOFF.md](PHASE-2-HANDOFF.md#known-gaps-bugs-and-tech-debt)): it says bare hands deal 7 damage (the engine uses 11), that announcements come every 60 s (endgame ones come every 30 s), and that a stalemate adds "an extra sector" (the engine adds 2 after 30 s with no death). It does not mention the 10 s collar grace.
