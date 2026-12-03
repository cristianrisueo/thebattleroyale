# Decisions

One line per non-obvious decision: what, and why.

- Static export (`output: "export"`): guarantees no API routes; the browser calls Anthropic directly. Cache Components / Partial Prefetching removed because Next 16.5 does not support them with static export.
- Fonts: Oswald (display), IBM Plex Mono (data), Noto Serif JP (kanji accents) via `next/font`; JP font not preloaded (unicode-range slices) to keep first paint fast.
- Island geography is fixed (hand-authored 10×10 layout + deterministic coastline noise); the seed varies weapons, departure order and all randomness. Same island makes cross-model comparisons cleaner and guarantees a good-looking map.
- `tool_choice: auto` (+ `strict: true`, `disable_parallel_tool_use`) on every model: forced tool choice gives a 400 on Sonnet 5.5, Opus 5.5 and Fable 5.2, and on Haiku 5.5 it suppresses thinking. Using one setting everywhere keeps the lab's model comparison fair. A reply without a valid `act` call counts as `fallback_invalid`.
- `act` schema is flat (action + optional target_id/sector/x/y/message/accept + thought) because strict tool use does not support `oneOf`/length/number constraints; `validateAct()` enforces per-action fields and lengths.
- Server-side refusal `fallbacks` stays OFF: it would silently switch to another model mid-match (mixing models is out of scope). Refusals are data, handled by the heuristic and logged as `refusal` events.
- Thinking is left at the API default (adaptive / on) for all models; effort is the only knob exposed. Thinking display is omitted (we never show reasoning, only the `thought` field).
- Network/rate-limit/server errors get their own decision outcome `fallback_error` (extends the spec's outcome enum) so they are not confused with timeouts; documented in docs/EVENTS.md.
- UI default effort is `low` for every model (cheapest; the spike shows quality is already good at low).
- Per-call max_tokens by effort: 2K/4K/8K/16K/32K; timeouts scale with effort and model speed (12–80 s × 0.7–1.6).
- Avatars: DiceBear `notionists`. Compared side by side with lorelei, personas, micah and open-peeps in /playground; it reads most like a sketched ID portrait under the duotone filter. Hair variants are split by gender presentation from a variant sheet. Lips are limited to neutral expressions; glasses, beards, gestures and body icons are off.
- Terrain boundaries are a noise-warped lookup of the fixed sector layout (`terrainLookup`). Sectors still name places, but the terrain itself looks organic, and the chart and the engine use the same function.
- Zone plan: the safe area shrinks toward a seeded final sector. The farthest sectors go first, with seeded jitter. Regular cycles run at 1:00–4:00 (3/4/6/8 sectors). The school is forbidden 12 s after the last departure. The endgame activates every 30 s from 4:30, keeping 50%, 42% and 34% of the safe sectors, with 1 left at 6:00. The stalemate rule (30 s with no death) adds 2 sectors before the endgame.
- A collar beeps for 10 s in an active zone before it detonates. That leaves time to see the danger and react.
- Heuristic bots read the same Observation an LLM gets, plus the student's own roster entry. They use a separate PRNG stream (`bots:<seed>`), so an AI match on the same seed keeps identical weapons, departure order and zones.
- Combat skill multiplier by archetype (hunter 1.2 … pacifist 0.85), plus a late-game betrayal rule: after 6:00, allies turn on each other with patience by archetype. Both come from balance tuning.
- ~~The open student file docks over the lab half~~ Superseded: the dossier now replaces the right-hand sheet (file swap); nothing floats over the map.
- "Remaining" in an agent's observation counts only deaths announced on the PA, as in the novel's premise. The top bar shows the true count to spectators.
- Default model in the config panel: Haiku 5.5 at low effort. It is the cheapest (≈ $0.25 per match) and plays well in the spike and the verification match, which fits a bring-your-own-key spectator game.
- Scheduler: concurrency 6, priority by trigger, oldest first within a priority. The observation is rebuilt at dispatch, so time spent in the queue never feeds an agent stale data. Backpressure comes from the engine's one-pending-decision-per-student rule, so there is no queue-wait fallback: a student keeps its current intent while it waits.
- Spend cap is checked before every dispatch against actual cost plus projected in-flight cost. Once it is reached, queued and future decisions go to the heuristics, and the top bar shows the badge.
- Errors: a rate limit gives a 4 s dispatch backoff and the amber badge for 15 s. Network or server errors give a 2 s backoff. An auth error mid-match switches the rest of the match to heuristics. Each failed decision is still decided by the heuristic and logged with its outcome.
- PA announcer: Haiku 5.5 at low effort, no matter which agent model is chosen. The banner waits up to 3.5 s for the rewrite, so the typewriter never restarts on new text. If the rewrite fails the fact check or times out, the template is shown. Agents then see whichever text was shown.
- Key storage: sessionStorage by default, localStorage only when "Remember on this device" is ticked. The key is verified with a Models API list call, which also supplies the model list (intersected with models.ts). If the Models API fails for a reason other than auth, the default list is shown with a note and Begin stays enabled.
- Estimate: decisions per match = min(1,800, 6 × 375 s ÷ median latency), × per-call cost from the measured token profile, with a 0.64×–1.3× band. The verification match landed inside the band.
- Anonymized mode: names, pitches, prompts, the opening memo, the PA speaker ("The Instructor") and the end screen ("The Exercise") all switch. The fan-project disclaimer under the config panel keeps naming the novel in both modes, because it is attribution rather than game content.
- The right half is one paper sheet: the live Program Log with no selection, the student's dossier when one is selected. The "lab access pending" placeholder is gone; the lab returns as tabs on this sheet.
- The Program Log stays mounted (hidden) under an open dossier, so closing the file restores its exact scroll position and filter without saving state.
- Program Log and dossier data come from one incremental `MatchLog` (src/store/log.ts) fed by the event stream, not from `eventTail` (trimmed) and not from engine internals. React re-renders through `useGame.logVersion`.
- Program Log scope: deaths, PA texts, alliances, betrayals, zones, messages and proposals; departures collapse into a single batch entry that moves to the top as students leave. Movement and decisions are left out (decisions live in each dossier).
- The log shows the PA text that was actually shown (announcer rewrite), patched in via `setAnnouncementText`, even though the event still carries the template.
- Newest-first log with manual scroll compensation: at the top it follows new entries; scrolled down it keeps the reader's place and counts unseen entries in an "↑ N new entries" pill.
- Red on the log is reserved for deaths, betrayals and the death counter; zone announcements use amber, everything else ink.
- Map clicks no longer bubble to the island section: the old section-level "clear selection" handler swallowed every dot click. Empty-map clicks close the file through the pick handler instead.
- The departure hint sits in the band under the map frame, the only place clear of the A–J labels at both 1440×900 and 1920×1080.
- End screen: names open dossiers and "Review the full record" dismisses the overlay (`reviewing`), with a "Match over · show results" chip to bring it back. The log is the full record of the finished match.
