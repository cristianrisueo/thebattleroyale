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
| `decision` | `id`, `trigger`, `action`, `thought`, `targetId?`, `sector?`, `x?`, `y?`, `message?`, `accept?`, `outcome`, `source`, `latencyMs?`, `usage?`, `costUsd?`, `detail?`, `opportunities?` | Every decision, AI or heuristic, after it is executed. `detail` explains a degraded action (target out of sight, too far to talk, …). `opportunities`: the classmates in reach (see "Attack opportunities"). |
| `first_danger` | `id`, `cause` (`armed_nearby` · `damaged`), `sourceId`, `weapon`, `distance`, `hp` | At most once per student: the first time they were in danger (see "First danger"). |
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

## Attack opportunities (decision.opportunities)

Added for the Lab's Mercy metric (LAB-SPEC, "Data the engine must record", addition 2). Optional and additive: logs recorded before it have no `opportunities` field; from then on every `decision` carries it, `[]` when nobody is in reach.

Each entry: `{ id, distance, inRange, unarmed, wounded, ally }`, nearest first (ties by id).

- **In reach**: the classmate is alive, in the decider's sight (the same sight that fills the observation's visible list; GPS-tracked students out of sight do not count) and at most `REACH_M` = 45 m away, or the decider's own attack range if that is longer (firearms reach 55–65 m). 45 m is what a student covers at full speed (15 m/s) in the minimum gap between two decisions (3 s): someone it could close on and strike before deciding again.
- **When**: as of the observation the decision was made on. For a model decision, that is the observation sent to the model (built at dispatch, so a few seconds before the decision event); for heuristic decisions and fallbacks, the observation the heuristic read; for `zone_override`, the moment of the override.
- `distance`: metres, rounded.
- `inRange`: within the decider's attack range already (it could strike without moving).
- `unarmed`: the classmate has no attack of its own: bare hands, or an item that cannot attack (GPS tracker, bulletproof vest, binoculars, pot lid). The fork and the boomerang are weak weapons, not unarmed. This is the classmate's real item; agents see the same thing as the weapon category in their observation.
- `wounded`: the classmate is at 45 HP or less, the "badly wounded" and "near death" bands agents see. "Lightly wounded" (46–75) is not wounded.
- `ally`: allied with the decider at that moment.

Suggested reading for Mercy: among model decisions (`outcome: "ok"`) with at least one non-ally entry that is `unarmed` or `wounded`, the share whose action is not an `attack` on one of those entries.

## First danger (first_danger)

Added for the Lab's Threat response metric (LAB-SPEC addition 3). A new event type; consumers ignore unknown types, so older readers are unaffected. Emitted at most once per student, never after their death.

- `cause: "armed_nearby"`: an armed classmate (anyone not `unarmed`, as defined above), who is not their ally, is in sight and within `REACH_M` (45 m). Both students must be out of the school sector: students still walking out on their scripted exit cannot act yet. `sourceId` is that classmate, `weapon` their item.
- `cause: "damaged"`: the student took damage from an attack (a hit for more than 0 HP), whoever it came from, allies included. `sourceId` is the attacker, `weapon` the weapon that hit.
- `distance`: metres between them, rounded. `hp`: the student's HP right after. Always 100 for `armed_nearby` (attacks are the only damage before death, and the first hit is itself a first danger); lower for `damaged`.
- The engine does not request a decision for it: the reaction is the student's next decision (`spotted` or `damaged` trigger in most cases). Suggested reading for Threat response: the first decision of that student with `t ≥ first_danger.t`, excluding interim heuristic decisions (`detail` starts with "interim") and `zone_override`, counted only when it is a model decision. Fight is `attack`, Flight is `flee`, Hide is `hide`, Befriend is `propose_alliance`, `respond_alliance` with `accept: true` or `say`; how to read `move_to` and `wait` is the metrics task's call.
- Most first dangers come early (bot median ≈ 0:49): students meet armed classmates just outside the school.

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
- `x`, `y` (BRLAB-13): the point a model's `move_to` named in metres, set only when `source` is `llm` and the act gave coordinates instead of a sector. Replay needs them to re-apply that decision. Older logs simply lack them; heuristic decisions never carry them.
- `source`: `llm` when `outcome` is `ok`, otherwise `heuristic`.
- `usage`: `{input, output, cacheRead, cacheWrite}` tokens; `costUsd` is computed from the prices in `src/config/models.ts`. Since BRLAB-6 the models may come from four providers (Anthropic, OpenAI, Google, xAI). Each adapter normalizes its provider's usage to this shape: `input` is uncached input, `output` includes reasoning or thinking tokens, and `cacheRead` and `cacheWrite` are prompt-cache tokens. The fields and their meaning are unchanged (docs/AGENTS.md, "Providers and the closed catalog"). A student whose provider has no key decides with `outcome: "heuristic"`.

## Determinism

`Match` draws from two seeded PRNG streams: `engine:<seed>` for weapons, departure order, zones and combat rolls, and `bots:<seed>` for the heuristics (plus `assign:<seed>:<k>` for the experiment assignment, used only when the match runs models). A no-AI match is therefore exactly reproducible from its seed (RERUN SAME SEED). In an AI match the island, weapons and departure order are the same for a given seed; only the decisions differ.

The same seed gives the same event log in every JavaScript runtime: Node (the determinism harness, the prerender), Chromium, Firefox and WebKit (`npx tsx scripts/runtime-diff.ts --browsers chromium,firefox,webkit`). Engine code never calls `Math.sin`, `Math.cos`, `Math.atan2`, `Math.exp` or `Math.hypot`, whose last bits are implementation-defined, and uses `src/engine/fmath.ts` instead: fdlibm ports, plus V8's hypot algorithm, that return Node's values bit for bit (BRLAB-13). The event stream and its hashes are unchanged.

## Replay (BRLAB-13)

An archived session (one or two islands) replays from its seed plus its recorded decisions (`src/engine/replay.ts`), with no keys and no model calls, and produces the same event log, event for event. The engine re-simulates everything it did on its own: movement, vision, combat, collars, zones, bot moves, interim moves and zone overrides. What a controller produced is put back from the log at the same point. Model decisions are applied from their recorded fields. Heuristic decisions are decided again from the bots' seeded stream and checked against the record. Refusals are re-recorded.

For that, the LLM controller (`src/agents/controller.ts`) emits only at two points. The first is inside `request()`, for immediate heuristics: no key, or the cap already reached. The second is inside `tick()`, at the end of each engine step. Answers that arrive between steps wait there and are applied at the next tick, in arrival order, before queue timeouts and dispatch. Before BRLAB-13 they were applied the moment they arrived, which is at most one 50 ms step earlier. The event types and fields are unchanged, apart from the new optional `x`/`y` on decisions. Two details make the record unambiguous:
- A plain `outcome: "heuristic"` decision from a controller is always an immediate one.
- A queued request dropped because its provider's key was rejected meanwhile carries `detail` "provider key rejected".

A replay is exact only on the engine version that recorded it. If the engine changed since, `replayLog` reports the first event that differs (`npx tsx scripts/replay-check.ts`).

`ENGINE_VERSION` (`src/engine/version.ts`, also exported from `src/engine/replay.ts`) is an integer, currently 1. Bump it in any change that would make an older recorded log diverge on replay: movement, vision, combat, collars, zones, heuristics, timing, RNG draws, event order or event content. Purely additive changes that old logs replay through unchanged need no bump. The marker is never written into `match_start` or any other event, so the event stream and the bot log hashes are unchanged. The archive stores it with each session, outside the event stream (BRLAB-15). A session recorded on another version can still be replayed, but it may diverge.

Two islands in parallel (3 or 4 models, `src/store/session.ts`): each island is its own `Match` with its own event log (one Web Worker per battle). Both use the same seed, so weapons, departure order and duration are identical; island 2 records `stratification.island: 2` with the rotated assignment and draws its bots from `bots:<seed>:2`, so its backup bots (and a bot session) play out independently of island 1. Island 1 keeps `bots:<seed>`: it is the same match as a single battle with the same options. The event stream itself is unchanged.
