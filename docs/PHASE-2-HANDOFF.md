# Phase 2 handoff: building the lab

Phase 2 replaces the right-half placeholder with the observation lab. It can be built entirely from the event stream and the store, without touching the engine or the agents.

The placeholder (`src/ui/LabPlaceholder.tsx`) already shows the planned modules:
1. **Decision feed**: every move, its trigger and the thought behind it.
2. **Relationship graph**: alliances, messages and betrayals as they form.
3. **Per-model metrics**: refusal rate, betrayals, aggression index, alliance fidelity, canon recall.

## The event contract

[EVENTS.md](EVENTS.md) documents every event type and field; types are in `src/engine/events.ts`. Rules:
- Events are the lab's only input about what happened. Student ids (`B06`, `G11`) are stable across names modes; resolve names with `displayName(id, settings.namesMode)` from `src/config/roster.ts`.
- `t` is match time in ms; `seq` orders events within a match. Each `GameRunner` (each match, including RERUN) has a new `Match` with `seq` starting at 0.
- Bot matches are deterministic: the same seed gives the same event log, which makes fixtures easy (`new Match({ seed, namesMode })` + `HeuristicController` + `runToEnd()` in a script).

Useful mappings:

| Lab need | Events |
|---|---|
| Decision feed | `decision` (`id`, `trigger`, `action`, `thought`, `targetId`, `sector`, `message`, `accept`, `outcome`, `source`, `latencyMs`, `usage`, `costUsd`, `detail`), `refusal` |
| Relationship graph | `alliance_proposed` / `alliance_formed` / `alliance_declined`, `betrayal`, `say`, `attack` (pairs), `spotted`, `death` (`killerId`) |
| Per-model metrics | `match_start` (`model`, `effort`, `namesMode`, `seed`), `decision.outcome` and `source`, `refusal`, `betrayal`, `attack`, alliance events, `match_end` |
| Context | `zone_announced`, `zone_active`, `collar`, `announcement`, `depart`, `pickup`, `hide`, `stun` |

## Where the lab lives and how it reads data

- **Mount point:** `src/app/Game.tsx`, `InGame`, the second `<section className="relative min-h-0">`. It renders `<LabPlaceholder />` and, on top, the open `StudentCard` docked at `absolute left-6 top-5 z-30`. Replace `<LabPlaceholder />` with the lab component and decide where the student file goes (it was docked there only so the island stays clear; see [DECISIONS.md](DECISIONS.md)).
- **Live match:** `runtime.runner` (`src/store/game.ts`) is the single live `GameRunner`, or `null` in pre-game.
  - `runtime.runner.match.events`: the **full** event log of the current match (append-only array).
  - `runtime.runner.match.onEvent(cb)`: subscribe; returns an unsubscribe function.
  - `runtime.runner.stats`: live counters (`decisions`, `byOutcome`, `refusals`, `tokens`, `costUsd`, `estimate`).
  - `runtime.runner.settings`: `MatchSettings` (seed, names mode, AI on/off, model, effort, cap, estimate).
- **Store (`useGame`):** `phase`, `settings`, `students` (`StudentView[]`, refreshed ~10×/s: hp, kills, allies, thought, lastSaid, intent, cause, killer…), `hud`, `zones`, `selectedId` (shared with the map: set it to open a student's file and highlight the dot), `eventTail`, `stats` (set only when the match ends), `winnerId`.
- **Recommended pattern:** a lab store under `src/lab/` that (1) reads the backlog from `match.events`, (2) subscribes with `match.onEvent`, and (3) re-attaches when a new match starts (watch `useGame` for `phase === "opening"` or a new `settings` object; each `startMatch` sets both). Derive feed rows, graph edges and metrics incrementally from events; render with throttling (the stream reaches dozens of events per second in fights).
- Do **not** build the lab on `eventTail`: it is trimmed to the last ~300–400 events for the dev console.
- `match_start` is emitted inside the `Match` constructor, before any listener can attach. Always read it from `match.events[0]`.

## File ownership boundaries

| Area | Paths | Lab work |
|---|---|---|
| Engine | `src/engine/**` | **Off-limits.** Changes alter balance, determinism and the event contract. |
| Game config | `src/config/game.ts`, `weapons.ts`, `roster.ts` | **Off-limits** (balance and prompts depend on them). |
| Agents | `src/agents/**`, `src/config/models.ts` | **Off-limits.** Prompt changes change model behavior and the cached prefix, and invalidate comparisons with the M1 spike. |
| Renderer | `src/render/**` | Off-limits, except reading `selectedId` behavior through the store. |
| Runner and store | `src/store/game.ts`, `src/store/view.ts` | Avoid. If the lab truly needs a hook (for example a "runner changed" signal), add it minimally and keep existing fields and behavior. |
| Lab | `src/lab/**` (new), `src/ui/LabPlaceholder.tsx` | **Owned by the lab.** Replace or delete the placeholder. |
| Composition | `src/app/Game.tsx` (lab `<section>` only), `src/app/playground/Playground.tsx` (add lab sections with mock events) | Shared; keep changes inside the lab section. |
| Design tokens | `src/app/globals.css` | Add tokens; do not change existing ones. Follow [DESIGN.md](DESIGN.md). |

If a lab feature needs data that is not in the events, write it down as an engine request (new field or event, documented in EVENTS.md) instead of reading engine internals.

## Known gaps, bugs and tech debt

**Prompt vs engine**
1. The shared prompt says bare hands deal 7 damage; the engine uses 11 (`WEAPONS.fists`, raised during balance tuning).
2. The prompt says announcements come every 60 s; endgame announcements come every 30 s (4:10, 4:40, 5:10, 5:40), plus stalemate ones.
3. The prompt says a stalemate adds "an extra sector"; the engine adds 2 after 30 s with no death.
4. The prompt does not mention the 10 s collar grace in an active zone.
Fixing these is an agents change (outside lab scope); re-run a small spike afterwards.

**Event log**
5. The announcer's rewrite is not in the event log. `announcement` events always carry the template text and `source: "template"`; the rewritten text only reaches the store's `announcement` and the match's latest-announcement text that agents read. A lab feed built from events shows the template.
6. Queue wait is not recorded: `decision.latencyMs` is API latency only; the time between the engine's request and dispatch is not on the event.
7. Announcer failures (fact-check rejections, timeouts) are not logged, and announcer calls do not check the spend cap (their cost is still counted).

**AI runtime**
8. A full 7-minute AI match has never been run; only a 75 s Haiku-low verification (177 decisions, 99.4% ok). At ≈ 2.4 decisions/s with concurrency 6, 42 students can trigger more decisions than the scheduler serves, so the queue grows in busy phases; nobody has measured this over a full match.
9. A mid-match auth failure switches the rest of the match to heuristics without a top-bar badge (only the decision outcomes show it).
10. Simulation speed (dev console) changes match time but not API latency, so AI outcomes depend on speed. AI matches are not reproducible by design.
11. No adaptive concurrency on rate limits (fixed 4 s backoff).

**Game and UI**
12. Hunters never win under the heuristics (they fight early and wear down). LLM agents may differ.
13. `GameRunner.paused` exists but there is no pause control.
14. Toast removal timers are not cleared when a new match starts (harmless store writes).
15. Desktop only (1440×900, 1920×1080).

**Code**
16. `src/agents/client.ts` redefines a `DecisionOutcome` type next to the one in `src/engine/events.ts`.
17. `ModelSpec.forcedToolChoice` is informational only (tool choice is always `auto`).
18. `scripts/refusal-spike.ts` defaults `--out` to a session scratch path that no longer exists.
19. No tests and no CI: `npm run build` is the only gate. Determinism and balance are checked by hand with `scripts/balance.ts`.

## Suggested lab tasks

1. **Lab data layer** (`src/lab/store.ts`): backlog + subscription + re-attach on new match; selectors for feed rows, graph nodes/edges and per-match metrics. Fixture: a bot match event log generated from a fixed seed.
2. **Decision feed**: virtualized list (newest first or pinned to the latest), filters by student, action, trigger and outcome; badges for fallbacks and refusals with `detail`; click a row to set `selectedId`.
3. **Relationship graph**: 42 nodes in the placeholder's ring layout; edges for alliances (solid), messages (thin, fading), attacks (red), betrayals (snap); dead nodes greyed; scrub by match time.
4. **Per-match metrics**: refusal rate (`refusal` ÷ LLM decisions), fallback rate by outcome, betrayals, aggression index (attack decisions ÷ decisions), alliance fidelity (alliances formed minus those ended by betrayal, ÷ formed), latency and cost per decision.
5. **Per-model comparison**: matches use one model each, so comparing models needs a history: store a summary per finished match (model, effort, names mode, seed, metrics) in localStorage and compare runs on the same seed.
6. **Define "canon recall"** before building it: nothing in the event stream measures it today (for example, how often an agent's behavior matches its character's arc in the novel, judged offline). It may need an engine or agents request, or a separate evaluation script.
7. **Playground**: add lab sections in every state (empty, live, ended, AI vs bots, anonymized) with mock events, and extend `scripts/shots.ts` if needed.
8. Optional engine requests to file (not to implement inside lab work): an event for the announcer rewrite (gap 5) and queue wait on `decision` (gap 6).
