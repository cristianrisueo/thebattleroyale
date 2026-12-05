# Event stream

Every state change a spectator can see is an event, emitted by `Match` (`src/engine/match.ts`) and typed in `src/engine/events.ts`. The same log drives the live UI (toasts, PA banner, map effects), the end-screen stats, the backtick dev console and, in Phase 2, the Lab view.

Every event carries:

| Field | Type | Meaning |
|---|---|---|
| `t` | number | Match time in ms (0 → 420000). |
| `seq` | number | Monotonic sequence number within the match (0, 1, 2, …). |
| `type` | string | One of the types below. |

Student ids are stable: `B06` = Boy No.6, `G11` = Girl No.11. Names are resolved at display time.

## Types

| `type` | Fields | When |
|---|---|---|
| `match_start` | `seed`, `aiEnabled`, `model`, `effort`, `weapons` (id → weapon), `departureOrder` (ids), `models?`, `assignment?` (id → model), `profileVersion?`, `stratification?` | Once, at t=0. Weapons and departure order come only from the seed. The four optional fields are the experiment assignment (see below); they are present only when the match runs models. `model` is the single model of a one-model match and null when several models play. |
| `depart` | `id`, `weapon` | A student leaves the school (every 2 s) and walks toward a scripted exit destination. The first decision follows when they leave the school sector (trigger `arrived`). |
| `decision` | `id`, `trigger`, `action`, `thought`, `targetId?`, `sector?`, `message?`, `accept?`, `outcome`, `source`, `latencyMs?`, `usage?`, `costUsd?`, `detail?` | Every decision, AI or heuristic, after it is executed. `detail` explains a degraded action (target out of sight, too far to talk, …). |
| `refusal` | `id`, `model`, `detail?` | The model refused (`stop_reason: "refusal"` or a text-only decline). The heuristic decides instead; a `decision` with `outcome: "fallback_refusal"` follows. |
| `spotted` | `id`, `targetId`, `distance` | A non-ally comes into a student's sight. |
| `attack` | `id`, `targetId`, `weapon`, `hit`, `damage`, `distance`, `targetHp` | One attack roll. |
| `stun` | `id`, `targetId`, `seconds` | A stun-gun hit freezes the target. |
| `death` | `id`, `cause` (`combat` · `zone` · `collar`), `killerId?`, `weapon?`, `sector`, `x`, `y` | A student dies. `zone` = collar went off in a forbidden zone; `collar` = time limit. |
| `say` | `id`, `targetId`, `text` | A message to a student within earshot (45 m, with slack). |
| `alliance_proposed` | `id`, `targetId` | Proposal sent. |
| `alliance_formed` | `id`, `targetId` | Proposal accepted. |
| `alliance_declined` | `id`, `targetId` | Proposal declined. |
| `betrayal` | `id`, `targetId` | A student attacks an ally; the alliance breaks. |
| `pickup` | `id`, `weapon`, `dropped`, `fromId` | Loot: student `id` took `weapon` from the body of `fromId` and left `dropped` (its old item) on the body in its place, lootable in turn (bare hands leave nothing). Only on arrival at the body (within `PICKUP_RANGE`, 6 m) and only if the item is still the one the student went for. The Program Log shows "Mitsuko Souma took Kazuo Kiriyama's Uzi" (under All and Deaths); both dossiers record it. |
| `hide` | `id`, `hiding` | Started or stopped hiding. |
| `zone_announced` | `sectors`, `activatesAt`, `reason` (`cycle` · `school` · `stalemate` · `endgame`) | Sectors will become forbidden at `activatesAt`: at most 3 per event, at least 60 s ahead (75 s normally). The school (`reason: "school"`) is announced at the first departure. `endgame` is kept in the type but no longer emitted: the final stretch is ordinary `cycle` batches scheduled backwards from the end. |
| `zone_active` | `sectors` | Sectors are now forbidden. |
| `collar` | `id`, `state` (`beeping` · `armed`), `sector` | Entered or left a forbidden sector. Beeping for 10 s detonates. |
| `announcement` | `text`, `speaker`, `source` (`template` · `llm`), `dead`, `sectors` | A PA announcement. `dead` and `sectors` are the facts it must contain. |
| `match_end` | `winnerId` (or null), `reason` (`winner` · `collars` · `all_dead`), `durationMs` | Once, last. |

## Experiment assignment (match_start)

Added for the Lab (LAB-SPEC, "Data the engine must record", addition 1). Optional and additive: bot matches and older logs have none of these fields.

- `models`: the match's 1–4 models in wheel order.
- `assignment`: each student's model. A student's decisions, refusals and costs all go to this model. No agent learns which model controls the others: the prompt and observation never mention models.
- `profileVersion`: `PROFILE_VERSION` from `src/config/profiles.ts`, whose aggression tiers were balanced.
- `stratification`: `{ criteria, island, sizes }`.
  - `criteria`: `["aggression_tier", "weapon_rarity", "novel_groups"]`, in priority order: aggression tier from each student's profile, rarity of the weapon issued at the school, the novel's groups spread across models. Archetypes are never used.
  - `island`: `1` for the balanced assignment, `2` for the rotated one (each student moves to the next model on the wheel, so nobody repeats a model).
  - `sizes`: students per model, in `models` order. As even as possible: 42, 21/21, 14/14/14, 10/11/10/11 (larger slots alternate, so with 4 models each model plays 21 students across two islands).

The split depends only on the seed and the number of models, and draws from its own stream `assign:<seed>:<k>`, so it never changes weapons, departures, zones or combat rolls. Tier and rarity counts per model differ by at most one (`npx tsx scripts/assignment-check.ts`). Implementation: `src/engine/assignment.ts`.

## Decision fields

- `trigger`: `spotted` · `damaged` · `message` · `alliance_proposal` · `zone_threat` · `arrived` · `heartbeat`. One pending decision per student. Priority when several are queued: zone_threat > damaged > spotted > alliance_proposal = message > arrived > heartbeat. A student decides at most once every 3 s (1.5 s after damage or a zone threat) and at least every 15 s.
- `action`: `move_to` · `hide` · `attack` · `flee` · `pick_up` · `propose_alliance` · `respond_alliance` · `say` · `wait` (the `act` tool, `src/agents/tool.ts`).
- `outcome`:
  - `ok`: the LLM's action was used.
  - `heuristic`: no-AI mode, the spend cap, or an interim heuristic intent while an LLM decision is pending (detail "interim while the decision is pending").
  - `fallback_timeout`: no answer within the timeout, counted from when the request was queued (a request that waited too long in the queue is never sent); the heuristic decided.
  - `fallback_refusal`: the model refused; the heuristic decided.
  - `fallback_invalid`: no `act` call, or an invalid one; the heuristic decided.
  - `fallback_error`: network, rate limit, server or auth error; the heuristic decided. This value extends the outcomes in the spec.
  - `zone_override`: the engine's safety net. The student was in an announced or forbidden sector with less than 1.3× its walking time to safety left, and its plan did not take it out in time, so the engine sent it to the nearest safe sector. Always `trigger: "zone_threat"`, `action: "move_to"`, `sector` = the safe sector, `source: "heuristic"`, `detail` "N s left, M s to D5".
- `source`: `llm` when `outcome` is `ok`, otherwise `heuristic`.
- `usage`: `{input, output, cacheRead, cacheWrite}` tokens; `costUsd` is computed from the prices in `src/config/models.ts`.

## Determinism

`Match` draws from two seeded PRNG streams: `engine:<seed>` for weapons, departure order, zones and combat rolls, and `bots:<seed>` for the heuristics (plus `assign:<seed>:<k>` for the experiment assignment, used only when the match runs models). A no-AI match is therefore exactly reproducible from its seed (RERUN SAME SEED). In an AI match the island, weapons and departure order are the same for a given seed; only the decisions differ.
