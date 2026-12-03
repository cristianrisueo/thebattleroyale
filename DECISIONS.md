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
- The open student file docks over the lab half, not the island, so the map is never covered. Phase 2 can move it once the Lab is real.
- "Remaining" in an agent's observation counts only deaths announced on the PA, as in the novel's premise. The top bar shows the true count to spectators.
