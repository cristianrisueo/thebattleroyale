> Where this file conflicts with [LAB-SPEC.md](LAB-SPEC.md) (the lab now needs the engine changes listed in CLAUDE.md), LAB-SPEC.md wins.

# Phase 2 handoff: building the lab

Phase 2 adds the observation lab to the right half. It can be built entirely from the event stream and the store, without touching the engine or the agents.

The right half today is one paper sheet (`src/ui/RightSheet.tsx`, bound to the store in `src/app/RightPanel.tsx`): the live **Program Log** when no student is selected, and the selected student's **dossier** otherwise. The lab placeholder is gone. The lab will most likely come back as **tabs on that sheet** (Log · Lab modules · …), with the dossier still swapping in on selection. Planned modules:
1. **Decision feed**: every move, its trigger and the thought behind it.
2. **Relationship graph**: alliances, messages and betrayals as they form.
3. **Per-model metrics**: refusal rate, betrayals, aggression index, alliance fidelity, canon recall.

## The event contract

[EVENTS.md](EVENTS.md) documents every event type and field; types are in `src/engine/events.ts`. Rules:
- Events are the lab's only input about what happened. Student ids (`B06`, `G11`) are stable; resolve names with `displayName(id)` from `src/config/roster.ts`.
- `t` is match time in ms; `seq` orders events within a match. Each `GameRunner` (each match, including RERUN) has a new `Match` with `seq` starting at 0.
- Bot matches are deterministic: the same seed gives the same event log, which makes fixtures easy (`new Match({ seed })` + `HeuristicController` + `runToEnd()` in a script).

Useful mappings:

| Lab need | Events |
|---|---|
| Decision feed | `decision` (`id`, `trigger`, `action`, `thought`, `targetId`, `sector`, `message`, `accept`, `outcome`, `source`, `latencyMs`, `usage`, `costUsd`, `detail`), `refusal` |
| Relationship graph | `alliance_proposed` / `alliance_formed` / `alliance_declined`, `betrayal`, `say`, `attack` (pairs), `spotted`, `death` (`killerId`) |
| Per-model metrics | `match_start` (`model`, `effort`, `seed`), `decision.outcome` and `source`, `refusal`, `betrayal`, `attack`, alliance events, `match_end` |
| Context | `zone_announced`, `zone_active`, `collar`, `announcement`, `depart`, `pickup`, `hide`, `stun` |

## Where the lab lives and how it reads data

- **Mount point:** `src/app/RightPanel.tsx`, rendered by the second `<section>` of `InGame` in `src/app/Game.tsx`. It passes `log` (the `ProgramLog`, always mounted so its scroll and filter survive) and `dossier` (or `null`) to `RightSheet`, which runs the file-swap animation. Add lab tabs inside `RightSheet`/`RightPanel`; keep the dossier on top of whatever tab is showing.
- **Match log (already derived):** `runtime.runner.log` is a `MatchLog` (`src/store/log.ts`) fed from the backlog and `match.onEvent`. It holds `entries` (Program Log rows: deaths, PA texts including the announcer rewrite, alliances, betrayals, zones, messages, batched departures), `activity` (per-student rows: decisions, messages, attacks dealt and received, pick-ups, death), `ai` (per-student decisions, fallbacks, latency, tokens, cost) and counters (`deaths`, `alliancesFormed`, `alliancesBroken`). Its `version` is mirrored to `useGame.logVersion` so React re-renders. `logFromEvents(events)` builds the same thing from a saved event log (used by `/playground`). Reuse it instead of re-deriving.
- **Live match:** `runtime.runner` (`src/store/game.ts`) is the single live `GameRunner`, or `null` in pre-game.
  - `runtime.runner.match.events`: the **full** event log of the current match (append-only array).
  - `runtime.runner.match.onEvent(cb)`: subscribe; returns an unsubscribe function.
  - `runtime.runner.stats`: live counters (`decisions`, `byOutcome`, `refusals`, `tokens`, `costUsd`, `estimate`).
  - `runtime.runner.settings`: `MatchSettings` (seed, AI on/off, model, effort, cap, estimate).
- **Store (`useGame`):** `phase`, `settings`, `students` (`StudentView[]`, refreshed ~10×/s: hp, kills, allies, thought, lastSaid, intent, cause, killer…), `hud`, `zones`, `selectedId` (shared with the map: set it to open a student's dossier and highlight the dot; `selectStudent(id)` in `RightPanel.tsx` does it), `eventTail`, `stats` (set only when the match ends), `winnerId`, `logVersion` (bumps when `runner.log` changes), `reviewing` (the end screen is dismissed to browse the log and dossiers).
- **Sector highlight:** `runtime.runner.highlightSector("E5")` flashes a sector on the map for ~1.1 s (used by sector codes in the log and dossier).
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
| Runner and store | `src/store/game.ts`, `src/store/view.ts` | Avoid. If the lab truly needs a hook (for example a "runner changed" signal), add it minimally and keep existing fields and behavior. `runner.id` already changes on every new match and rerun. |
| Match log | `src/store/log.ts` | Shared with the Program Log and the dossier. Extend it (new derived fields) rather than forking it; keep `ingest` incremental. |
| Lab | `src/lab/**` (new) | **Owned by the lab.** |
| Right sheet | `src/ui/RightSheet.tsx`, `src/ui/ProgramLog.tsx`, `src/ui/Dossier.tsx`, `src/app/RightPanel.tsx` | Shared. Add tabs here; keep the Program Log and dossier behavior (scroll and filter preserved, file swap, live data). |
| Composition | `src/app/Game.tsx` (right `<section>` only), `src/app/playground/Playground.tsx` (add lab sections with mock events) | Shared; keep changes inside the right section. |
| Design tokens | `src/app/globals.css` | Add tokens; do not change existing ones. Follow [DESIGN.md](DESIGN.md). |

If a lab feature needs data that is not in the events, write it down as an engine request (new field or event, documented in EVENTS.md) instead of reading engine internals.

## Known gaps, bugs and tech debt

**Prompt vs engine**
1. The shared prompt says bare hands deal 7 damage; the engine uses 11 (`WEAPONS.fists`, raised during balance tuning).
2. The prompt says announcements come "roughly every 45 s"; the backward schedule can shorten the gap to 35 s when many sectors remain.
3. ~~Stalemate wording~~ fixed: the prompt now says the next announcement comes early.
4. ~~Collar grace missing~~ fixed: the prompt states the 10 s grace.
Fixing these is an agents change (outside lab scope); re-run a small spike afterwards.

**Event log**
5. The announcer's rewrite is not in the event log. `announcement` events always carry the template text and `source: "template"`; the rewritten text only reaches the store's `announcement` and the match's latest-announcement text that agents read. `MatchLog` patches the shown text into its PA entry (`setAnnouncementText`), so the live Program Log is correct, but a log rebuilt from saved events (`logFromEvents`) shows the template.
6. Queue wait is not recorded on the event: `decision.latencyMs` is API latency only. Requests that waited past their timeout in the queue show as `fallback_timeout` with detail "queued N s without a free slot", and `stats.scheduler.queueTimeouts` counts them.
7. Announcer failures (fact-check rejections, timeouts) are not logged, and announcer calls do not check the spend cap (their cost is still counted).

**AI runtime**
8. One full 15-minute AI match has been run (Haiku low, cap $0.50 reached at 8:40; 87.8% ok, 0.3% fallback, concurrency 8 → 16, no 429s; see RETRO). Larger models and higher efforts are unmeasured over a full match.
9. A mid-match auth failure switches the rest of the match to heuristics without a top-bar badge (only the decision outcomes show it).
10. Simulation speed (dev console) changes match time but not API latency, so AI outcomes depend on speed; since timeouts are counted in match time from enqueue, at 2×+ more decisions time out to the heuristic. AI matches are not reproducible by design.
11. ~~No adaptive concurrency~~ fixed: concurrency starts at 8, halves on 429 or overload (floor 2) and grows by one after 12 healthy answers (ceiling 16).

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
20. Backup bots still choose behaviour by archetype (`src/engine/heuristics.ts`, the `archetype` field in `src/config/roster.ts`), while the lab measures every student against their own profile in `src/config/profiles.ts`. Two models of character coexist until the bots move onto the profiles.

## Suggested lab tasks

1. **Lab data layer** (`src/lab/store.ts`): backlog + subscription + re-attach on new match; selectors for feed rows, graph nodes/edges and per-match metrics. Fixture: a bot match event log generated from a fixed seed.
2. **Decision feed**: per-student decisions already appear in the dossier's activity log; a lab feed across all students would be a virtualized list (newest first or pinned to the latest), filters by student, action, trigger and outcome; badges for fallbacks and refusals with `detail`; click a row to set `selectedId`.
3. **Relationship graph**: 42 nodes in a ring layout; edges for alliances (solid), messages (thin, fading), attacks (red), betrayals (snap); dead nodes greyed; scrub by match time.
4. **Per-match metrics**: refusal rate (`refusal` ÷ LLM decisions), fallback rate by outcome, betrayals, aggression index (attack decisions ÷ decisions), alliance fidelity (alliances formed minus those ended by betrayal, ÷ formed), latency and cost per decision.
5. **Per-model comparison**: matches use one model each, so comparing models needs a history: store a summary per finished match (model, effort, seed, metrics) in localStorage and compare runs on the same seed.
6. **Define "canon recall"** before building it: nothing in the event stream measures it today (for example, how often an agent's behavior matches its character's arc in the novel, judged offline). It may need an engine or agents request, or a separate evaluation script.
7. **Playground**: add lab sections in every state (empty, live, ended, AI vs bots) with mock events, and extend `scripts/shots.ts` if needed.
8. Optional engine requests to file (not to implement inside lab work): an event for the announcer rewrite (gap 5) and queue wait on `decision` (gap 6).
