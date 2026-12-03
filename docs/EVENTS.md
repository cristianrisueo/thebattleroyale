# Event stream

Every state change a spectator can see is an event, emitted by `Match` (`src/engine/match.ts`) and typed in `src/engine/events.ts`. The same log drives the live UI (toasts, PA banner, map effects), the end-screen stats, the backtick dev console and, in Phase 2, the Lab view.

Every event carries:

| Field | Type | Meaning |
|---|---|---|
| `t` | number | Match time in ms (0 → 420000). |
| `seq` | number | Monotonic sequence number within the match (0, 1, 2, …). |
| `type` | string | One of the types below. |

Student ids are stable across names modes: `B06` = Boy No.6, `G11` = Girl No.11. Names are resolved at display time.

## Types

| `type` | Fields | When |
|---|---|---|
| `match_start` | `seed`, `namesMode`, `aiEnabled`, `model`, `effort`, `weapons` (id → weapon), `departureOrder` (ids) | Once, at t=0. Weapons and departure order come only from the seed. |
| `depart` | `id`, `weapon` | A student leaves the school (every 750 ms). |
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
| `pickup` | `id`, `weapon`, `dropped`, `fromId` | Swapped items with a body. |
| `hide` | `id`, `hiding` | Started or stopped hiding. |
| `zone_announced` | `sectors`, `activatesAt`, `reason` (`cycle` · `school` · `stalemate` · `endgame`) | Sectors will become forbidden at `activatesAt`. |
| `zone_active` | `sectors` | Sectors are now forbidden. |
| `collar` | `id`, `state` (`beeping` · `armed`), `sector` | Entered or left a forbidden sector. Beeping for 10 s detonates. |
| `announcement` | `text`, `speaker`, `source` (`template` · `llm`), `dead`, `sectors` | A PA announcement. `dead` and `sectors` are the facts it must contain. |
| `match_end` | `winnerId` (or null), `reason` (`winner` · `collars` · `all_dead`), `durationMs` | Once, last. |

## Decision fields

- `trigger`: `spotted` · `damaged` · `message` · `alliance_proposal` · `zone_threat` · `arrived` · `heartbeat`. One pending decision per student. Priority when several are queued: damaged > alliance_proposal > message > spotted > zone_threat > arrived > heartbeat. A student decides at most once every 3 s (1.5 s after taking damage) and at least every 10 s.
- `action`: `move_to` · `hide` · `attack` · `flee` · `pick_up` · `propose_alliance` · `respond_alliance` · `say` · `wait` (the `act` tool, `src/agents/tool.ts`).
- `outcome`:
  - `ok`: the LLM's action was used.
  - `heuristic`: no-AI mode.
  - `fallback_timeout`: the call exceeded its timeout; the heuristic decided.
  - `fallback_refusal`: the model refused; the heuristic decided.
  - `fallback_invalid`: no `act` call, or an invalid one; the heuristic decided.
  - `fallback_error`: network, rate limit, server or auth error; the heuristic decided. This value extends the outcomes in the spec.
- `source`: `llm` when `outcome` is `ok`, otherwise `heuristic`.
- `usage`: `{input, output, cacheRead, cacheWrite}` tokens; `costUsd` is computed from the prices in `src/config/models.ts`.

## Determinism

`Match` draws from two seeded PRNG streams: `engine:<seed>` for weapons, departure order, zones and combat rolls, and `bots:<seed>` for the heuristics. A no-AI match is therefore exactly reproducible from its seed (RERUN SAME SEED). In an AI match the island, weapons and departure order are the same for a given seed; only the decisions differ.
