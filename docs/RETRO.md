# Phase 1 retro (single Claude Code session)
Start: 2026-12-03T11:08:09Z

## Milestones
| Milestone | Start | End | Deploy URL / commit | Notes |
|---|---|---|---|---|
| M0 Ship skeleton | 2026-12-03T11:08Z | 2026-12-03T11:13Z | https://thebattleroyale.net (200), https://www.thebattleroyale.net (308 → apex) | Vercel project created + GitHub connected; framework pinned in vercel.json |
| M1 Refusal spike | 2026-12-03T11:20Z | 2026-12-03T11:27Z | 5b657a1 | 216 calls, $2.11 of $3 cap; 0% refusal / 0% invalid |
| M2 Design system + /playground | 2026-12-03T11:27Z | 2026-12-03T11:50Z | da7e6ff | every component in every state; 2 polish passes |
| M3 Engine + heuristic match | 2026-12-03T11:51Z | 2026-12-03T12:06Z | b60302a | 60 seeds: 100% single winner, median 6:13 (min 5:49, max 6:40); same-seed rerun replays the exact event log |
| M4 LLM agents | 2026-12-03T12:07Z | 2026-12-03T12:14Z | ba247b3 | real 75 s Haiku-low match: 177 decisions, 99.4% ok, 1 invalid, 0 refusals, 2.2 s median latency, $0.051 |
| M5 End screen, rerun, anonymized mode | 2026-12-03T12:15Z | 2026-12-03T12:17Z | 4964256 | real stats on the end screen; same-seed rerun hashes match; anonymized leak scan of 42 prompts, 200 observations and a full match log came back clean after one fix |

| M6 Final polish + ship | 2026-12-03T12:17Z | 2026-12-03T12:31Z | 633c9ef, 3c0a66d, final push · https://thebattleroyale.net | 3 polish passes on live game moments at both viewports (the third on production); original favicon, OG card, meta, island loading state, README; prod: apex 200, www 308 → apex, og.png and icon 200, a full no-AI match plays to the end screen |
## Refusal spike (M1)
Real shipped prompt (`src/agents/prompt.ts`) + `act` tool (`src/agents/tool.ts`) through the real client (`src/agents/client.ts`), 12 fixtures (`scripts/refusal-spike.ts`). Pass v1: Haiku and Sonnet full matrix (12 fixtures × low/high × both names modes); Opus and Fable half the fixtures. Pass v2: the other half for Opus and Fable, plus a `max`-effort sample on 6 fixtures for all four models (token calibration). All four models were available on the key.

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

Findings: no refusals and no invalid outputs on any model, effort or names mode, so the honest framing needed no revision. The prompt cache works: ≈2.7K prefix tokens read per call after the first. Behaviour is varied and in character (the deceiver plays helpless, healers go to the wounded, Sonnet and Haiku betray a wounded ally in a 3-left endgame). One quality fix after v1: Haiku sometimes sent an empty or "placeholder" thought, so the prompt now insists on a real sentence and the validator drops placeholders and trims long text at word boundaries.

## LLM verification (M4)
One real match in the local dev browser (`scripts/ai-check.ts`). The key came from `BR_SPIKE_KEY`, was typed into the masked field and was never printed or stored. Haiku 5.5, low effort, $0.30 in-game cap, 75 s of match time:
- 177 decisions: 176 `ok`, 1 `fallback_invalid` (a `say` without `target_id`; the heuristic covered it), 0 refusals.
- Median latency 2.2 s; throughput ≈ 2.4 decisions/s at concurrency 6.
- $0.051 spent, which projects to ≈ $0.25 for a full match. The config panel estimated $0.16–$0.32.
- Thoughts track the observation and stay in character ("Yoji's carrying thrown weapons, 52 m off. Charging him in the open is stupid…").
- Announcer: 3 test rewrites (original, anonymized, final) all passed the fact check, $0.0004 in total.
Key spend across the whole session: spike $2.11 + verification $0.05 = $2.16 of the $3 cap.

## Balance (M3, scripts/balance.ts, 60 seeds, heuristic bots)
| Iteration | Single winner | Median duration | Change |
|---|---|---|---|
| 1 | 20% | 7:00 | baseline: too few deaths mid-game, survivors still apart at 7:00 |
| 2 | 60% | 6:18 | endgame from 4:30, stronger fists, fleeing a bit slower, late convergence on the centre of the safe area |
| 3 | 100% | 6:14 | the last survivors were often allies: late-game betrayal rule (patience by archetype) |
| 4 | 100% | 6:13 | combat skill by archetype, wounded hunters retreat (winner archetypes spread: pacifist 19, seeker 19, hider 15, opportunist 7) |

Observation: hunters never win under the heuristics. They pick fights early and the field wears them down. It reads as plausible, so it's left that way; LLM agents may play it differently.

## Polish passes
1. **M2 pass 1 (/playground, 1440×900).** Island: replaced the blobby silhouette with an irregular layout and more sea; domain-warped the coastline; terrain borders follow a noise-warped lookup that the chart and `terrainAt` share, so the sector checkerboard is gone; muted the beach; active zones are lighter, with denser hatching and visible fog; the day/night grade has no cross-channel tint now (it was lavender at night, orange at dusk). Avatars: picked notionists, sorted hair variants by gender from a variant sheet, and use neutral lips with no glasses. Top bar: rows no longer wrap; badges split into a title plus a small note. Fixed a hydration mismatch from SVG float coordinates in the lab graph. Fixed `.scanlines` overriding `position:absolute` on full-screen overlays. The end-screen stamp no longer covers the kill count. Section screenshots no longer clip, because the playground scrolls the document now.
2. **M2 pass 2 (1920×1080 review).** All sections hold at 1920. Lab header label now fits on one line, the relationship graph is enlarged to fill its column, and the metric label column is widened so labels like "Aggression index" stay on one line.

3. **M3 pass (live game, 1440 and 1920).** The student card covered the PA banner, the toasts and half the island, so it now docks over the lab half. Alliance lines between far-apart allies cluttered the map, so only nearby pairs and the selected student's alliances are drawn.

4. **M6 pass 1 (live game at departure, early, mid, late and end, at 1440 and 1920).** The departure hint collided with the bottom coordinate labels; it moved to the top. The first PA announcement said "since the last announcement"; it now says "since the start". Late game, every active zone had its own red outline, and with most sectors forbidden the map turned into a red grid. The red rule now runs only where forbidden ground meets open land, so it traces the shrinking safe area. This exposed a Pixi v8 gotcha: `stroke()` with no new path re-strokes the last shape, so the fix needs `beginPath()`. The safe area often ends up at the top of the map, under the toast stack, so toasts moved to the bottom edge. The open file is now cleared when the end screen appears. Also: the island shows a loading state until Pixi is ready, the Next dev badge is off (`devIndicators: false`), and there is an original favicon and an OG card.

5. **M6 pass 2 (full-screen opening, pregame at 1920, hover labels, mid-game at 1920).** The opening and the hover labels hold up. Announced zones pulsed between 10% and 100% opacity, so at the low point a coming zone almost vanished; the pulse now stays between 64% and 100%.

6. **M6 pass 3 (on production, https://thebattleroyale.net, full no-AI match at 1440 and 1920).** The deployed build matches local: loading state, opening, departures, zones, the PA banner and the end screen all render, with no page errors. At 1440×900 the bottom toast stack covered the bottom island rows (rows 9–10), so the toast slips are now more compact (5 px padding, tighter line height, 4 px gap) and sit lower.

## Award build (art & UX polish pass, portraits, sound)

Original names only (anonymized mode removed), procedural manga-ink portraits, Instructor Sakamochi in the PA banner, procedural sound, then the award-build pass (spec §0–§18) over the map, frame, HUD and beats. Bot balance after the pass (`balance.ts --n 60`): 100% single winner, median 6:13 (5:49–6:40) — unchanged, as expected: the ≥ 30% land rule selects the same 58 sectors.

### Performance (§16, `scripts/perf.ts`, Chromium + ANGLE Metal, Radeon Pro 560X, 10 s windows after a seek)

| Viewport | t | Avg fps | 1% low | Scene CPU / frame |
|---|---|---|---|---|
| 1440×900 @2× | 2:00 | 58.8 | 24.0 | 0.6 ms |
| 1440×900 @2× | 5:30 | 57.7 | 21.2 | 0.5 ms |
| 1920×1080 @1× | 2:00 | 59.9 | 51.1 | 0.5 ms |
| 1920×1080 @1× | 5:30 | 58.7 | 25.7 | 0.5 ms |
| 1920×1080 @2× | 5:30 | 36.5 | 15.0 | 0.5 ms |

The scene's own CPU work stays under 1 ms; what costs frames is compositing. Removed on the way: the `ColorMatrixFilter` grade (now a group tint), the sprite mask on zones (now a baked sea-over), `mix-blend-mode` post overlays and `backdrop-filter` on toasts (plain alpha), and a synchronous ~6 M-pixel re-bake on zoom (now sliced in 8 ms steps; the first bake too, which used to freeze the opening memo for ~2.5 s). 1920×1080 at 2× DPR (a 4K composite) remains below 60 fps on this GPU; 1080p screens normally run at 1×.

### Review passes (§17)

**Pass 1 — first full render (1440×900, departure, early, dossier, late, end).**
1. One focal point? No: the legend sat under the PA band and the onboarding slip merged into a death slip. Fixed (legend moved, info slips never coalesce).
2. States at a glance? Yes: wounded core, hiding ring, amber beeping ring, combat rim, reticle.
3. Print printed, signal live? No: night grade washed the chart grey-blue; hillshade showed faceted blotches (per-cell gradient of a bilinear field); waterlines invisible (sub-pixel coast estimate). Fixed: softer night matrix, smoothed gradient field, waterlines from the chamfer sea distance in metres.
4. Red/amber discipline? Mostly; red hover states on names and buttons removed (underline instead).
5. Default-looking UI? The legend was a wide box with a hint row; compacted.
6. Aliasing / collisions? Active-zone hatch drew a single diagonal (clipping bug) — rewritten as one clipped-hatch helper; odometer digits overlapped (em width of an inherited small font) — fixed width.
7. Press image? Not yet (see 3).
8. Night vs day, tension? Night too flat; fixed with the grade.

**Pass 2 — endgame and zoom (1440 and 1920, 2× DPR close-ups, 7× wheel zoom, 5:45 endgame).**
1. Focal point? No: toasts sat on the survivors' cluster; now they take the far corner from the selected student, or from the survivors' centroid at ≤ 10 alive.
2. States at a glance? Micro-labels overlapped in the final cluster; greedy four-corner placement with marks as obstacles.
3. Printed vs live? Yes; zones now stop at the coast.
4. Red/amber? Yes: announced amber "/" crawl + brackets + chip, forbidden red "\\" + edge only against open land.
5. Template look? No.
6. Pixelation? Chart re-bakes at 2× once zoom passes 1.6×; sharp at 4×.
7. Press image? The late-game frame (camera on the safe area, labels, red edge) works on its own.
8. Tension? Endgame auto camera only framed ≤ 6; changed to ≤ 10 so the closing zones and survivors fill the frame.

**Pass 3 — final build (both viewports: departure, early, hover, photo mode, keys, dossier, late, final minute, end, review; playground map beats).**
1. Focal point? End screen: the Program Log showed through the stats column behind the new 70% scrim. Fixed: 70% over the map half (the record replays there), 96% over the paper half.
2. States at a glance? Yes, including the final-kill beat (others at 15%, winner ring) and the record (X marks re-light in order, winner's last 60 s path).
3. Printed vs live? Yes.
4. Red/amber? Yes.
5. Template look? No.
6. Collisions? The boot sequence never showed when the scene was rebuilt mid-session: the first bake blocked the main thread. Fixed with the sliced first bake.
7. Press image? Yes: photo mode, late game, final minute, end screen.
8. Night vs day, tension? Yes: moon glyph and cooler print at night, clock pulse and red counter in the final minute, the map visibly shrinking under red.

Remaining known gap: §17.2 motion frame sequences were reviewed live in the playground "Map beats" bench (death, betrayal, zone activation, departure ping, boot, odometer) rather than exported as 12-frame strips.

## Performance pass on high-density displays (profile first)

Tool: `scripts/profile.ts` (Chrome trace of main thread, GC and GPU process, a JS sampling profile, WebGL draw and upload counters, and ablations that switch one layer or one CSS effect off at a time), run against the production build, late game (t = 5:30).

Findings, before any change:
- **Canvas resolution is the GPU cost on 2× screens.** 1440×900 @2×: as shipped 59.2 fps / 1% low 24.0, GPU-process WebGL work 12.8 ms per 16.7 ms frame. Same scene with the canvas at 1×: 60.0 / 59.5 and 8.3 ms. Without MSAA: 8.9 ms but no better lows. The Pixi scene itself is cheap: ~11 draw calls and ~70 KB of buffer uploads per frame, scene CPU 0.4–0.5 ms.
- **The live layer, not the print, is where the GPU time goes.** 1920×1080 @2× bisection: empty stage 59.8 fps; chart sprite only 55.7; whole print layer 36.7; live layer without print 18.6.
- **The zoom re-bake is the main-thread hitch.** When the endgame camera zooms past 1.6× the chart re-bakes at up to 3072² (9.4 M pixels) in 8 ms slices on the main thread: ~12 ms of JS per frame and 200–260 GCs in 6 s, for ~20 s. Whenever it overlapped a measurement window, the 1% low collapsed.
- **Not the cause:** the CSS post layer (grain, scanlines, band, vignette: ±1 fps when removed), the paper and panel textures, the blinking REC dot, garbage collection outside the bake (8 minor GCs in 6 s, worst 0.9 ms), per-frame allocations (scene CPU < 1 ms).
- **Measurement caveat.** On this machine (Radeon Pro 560X with automatic GPU switching, `gpuswitch 2`, under thermal load) identical 1920×1080 @2× runs drifted between 37 and 13 fps across a session, and Playwright's default headless shell gave numbers that real Chrome's compositor did not. The probes now use full Chromium (new headless), and conclusions rest only on effects that reproduced across interleaved runs. The Pixi context did not request the discrete GPU (`powerPreference` unset).

Fixes justified by the profile: cap the canvas resolution at min(DPR, 1.5) while keeping the baked chart at full density; move every chart bake to a Web Worker; request `powerPreference: "high-performance"`; adaptive quality for slower GPUs (grain, then fog resolution, then trail length).


Re-measure after the fixes (`scripts/perf.ts` against the production build, new headless Chromium with the GPU, 10 s windows at 2:00 · 6:00 · 10:30 of a Watch-without-AI match; 10:30 is the busy late game):

| Viewport | DPR | 2:00 avg / 1% low | 6:00 avg / 1% low | 10:30 avg / 1% low | scene CPU per frame |
|---|---|---|---|---|---|
| 1440×900 | 1 | 58.9 / 21.2 | 53.9 / 10.3 | 53.4 / 11.1 | 0.5–0.6 ms |
| 1920×1080 | 1 | 39.7 / 10.0 | 52.9 / 10.0 | 56.8 / 15.8 | 0.5 ms |
| 1440×900 | 2 | 58.3 / 17.1 | 55.9 / 15.8 | 58.9 / 22.5 | 0.5–0.7 ms |
| 1920×1080 | 2 | 38.7 / 10.0 | 43.3 / 13.3 | 41.8 / 14.1 | 0.5 ms |

Honest reading: the target (60 average, 1% low ≥ 50) is **not met in this headless measurement**. Scene CPU stays near 0.5 ms per frame, the zoom re-bake no longer runs on the main thread, and the remaining drops are on the GPU and compositor side of headless Chromium on this laptop (the earlier profile showed the same machine swinging with thermal state and GPU switching). 1440 at either DPR averages 53–59; 1920 is the weak case. Adaptive quality steps down in real browsers where `requestAnimationFrame` timing is reliable; a measurement on a real desktop browser and display is still owed.
## The school mass death (AI matches): confirmed root cause

Reproduced before any change with the real `LLMController` and a mock client answering in 6–10 s (Haiku at high effort, timeout 22.4 s per call), driven in real time (`scripts/balance.ts --slow` now covers it in simulated time). Result: **29 of 42 students died by collar in E5** at ~0:53, and **0 decisions fell back**.

Timeline: 10 s → 12 departed students idle in the school with a decision pending; 20 s → 21; 30 s → 33. The school was announced at 0:31 to activate at 0:43 (a 12 s warning), and the collars went off 10 s later.

Root cause, three parts that compound:
1. **Departure was gated on an LLM call.** On `depart` the engine set the intent to `wait` ("leaving the school") and queued a heartbeat decision; the student did not move until that decision came back.
2. **The queue backs up.** 42 departures in 31 s against 6 requests in flight at ~8 s each (≈ 0.75 decisions per second) means the last students wait ~40 s for their first decision.
3. **Timeouts counted from send, not from enqueue.** A request waiting in the queue never timed out, so the heuristic fallback never fired for exactly the students who needed it; and the school's 12 s warning was shorter than the queue wait.

## 15-minute match, fair zones, and the school-death fix

What changed (details in SYSTEM-SPEC, AGENTS, EVENTS, DECISIONS):
- **15:00 match**, every time-based value derived from `GAME.MATCH_MS`. Departures every 2 s (last at ≈1:22.6); the school is announced at the first departure and activates 60 s after the last (≈2:22.6).
- **Zones:** an announcement about every 45 s (35 s at the shortest, scheduled backwards from 15:00 so the last batch activates ≈0:45 before the end with 2 land sectors left), **≤ 3 sectors each, no exceptions**, 75 s warning (never below 60 s), batches on their own timers. Sectors are picked per batch from the edge of the safe area, keeping it connected, and only if every student inside can reach safe land within the warning at 80% speed with a 1.5× margin. Stalemate (45 s without a death) brings the next announcement forward under the same rules.
- **Departure is scripted** (archetype exit destinations, golden-angle spread); the first decision is the `arrived` on leaving the school sector.
- **No idle students:** interim heuristic intents while a decision is pending; LLM timeouts from enqueue (stale queued requests are dropped to the heuristic); priority zone_threat > damaged > spotted > alliance events > arrived > heartbeat with supersede; concurrency 8, halved on 429/overload, +1 after 12 healthy answers.
- **Safety net:** immediate zone_threat with "YOUR SECTOR … BECOMES DEADLY IN m:ss. Nearest safe sector: …, about N s away (direction: …)"; the engine's `zone_override` at 1.3× the walking time.
- **Program Log and toasts** coalesce collar deaths in the same sector within 1 s ("24 STUDENTS — COLLAR DETONATED IN FORBIDDEN ZONE E5", expandable).

Tuning notes, in order:
1. First heuristic run: 100% single winner, median 12:58, 0 zone deaths, but **6 sectors activating at once**: stalemate and cycle batches announced in the same tick shared a timer. Fix: a batch never activates within 1 s of another (pushed by 2 s), and stalemate never fires within 15 s of another announcement.
2. First slow-LLM run: **26 zone deaths in the school**, 55 zone deaths in total. The override checked only the plan's destination, so a plan "to a safe sector" across a forbidden one counted as leaving, and walkers crossed active sectors on the way. Fix: steer around active sectors, and check the plan's path against the time left.
3. Then **1 zone death** (SLOW-12): a fleeing student, boxed in by blocked directions, took the straight-step fallback into an active sector, and the override re-fired every 250 ms. Fix: chases, flights and hiding never enter an active sector (only an explicit `move_to` into it does); the boxed-in fallback is allowed only to a student already inside one; an override is not repeated while its own escape is running.

Final results:

| Run | Single winner | Median (min–max) | Zone deaths | School zone deaths | No reachable exit | Max per announcement · min warning · max at once | Longest lull (median · max) | zone_override |
|---|---|---|---|---|---|---|---|---|
| Heuristic, 60 seeds | 97% (3% collars) | 12:39 (11:18–15:00) | 0 of 2,462 (0%) | 0 | 0 | 3 · 75 s · 3 | 30 s · 44 s | 85 (1.4/match) |
| Slow-LLM, 30 seeds (mock 6–10 s, 30% timeouts) | 100% | 13:12 (12:39–13:58) | 0 of 1,230 | 0 | 0 | 3 · 75 s · 3 | 30 s · 40 s | 112 (3.7/match) |

Slow-LLM outcomes: ok 62.5% · fallback_timeout 34.8% (the mock's 30% plus queue expiries) · interim heuristic 2.4% · zone_override 0.3%. Decisions per match: heuristic median 2,426, slow-LLM median 1,361.

Cost estimate re-calibrated: `MAX_DECISIONS` 2,800 (heuristic median ≈ 2,500–2,800), match seconds = 83% of 15:00, concurrency 8.

Real AI match (`scripts/ai-match.ts`, headless, real time, Haiku 5.5 at low effort, cap $0.50, seed AI-15MIN-1; run on the build just before the last two movement fixes above): winner at 12:29, 41 combat deaths, **0 zone deaths, 0 in the school, 0 with no reachable exit**, longest mid-game lull 33 s. 2,349 decisions; before the cap (reached at 8:40), 1,751 decisions: ok 87.8%, fallback 0.3% (refusal 1, invalid 4, timeout 0, error 0), interim heuristic intents 206, zone_override 2 (0.1%). Mean latency 2.3 s; concurrency ramped 8 → 16 with no 429s and 0 queue timeouts. Cost $0.500 (the estimate showed $0.42–$0.85; a full uncapped match would land ≈ $0.70).

## Looting check

Found before changing anything: looting worked in the engine (the event is `pickup`), but the second looter of a body could take the first looter's dropped item; the observation had no sector and no "standing on it" note; the shared rules never said the dead keep their items; bots looted any upgrade within 90 m with no safety check; the Program Log had no loot entry and the dossier no weapon history or LOOTED note. All fixed (see DECISIONS).

- Heuristic bots, 20 seeds: 3–14 loots per match, median 9; 62 by the killer, 110 by scavengers; by archetype hunter 49, opportunist 83, seeker 23, hider 13, pacifist 4. Balance (60 seeds) after a small late-phase shift: 98% single winner, median 12:40, 0 zone deaths.
- Real AI match (`scripts/ai-match.ts`, Haiku 5.5 low, cap $0.50 reached at 8:19, seed AI-LOOT-1; run with the first loot table, before the bot retune): winner at 11:25, 0 zone deaths, ok 92.5% and 0 fallbacks before the cap. **3 loots, all decided by the heuristic** (one interim intent at 1:56, two after the cap); 2 by the killer, 1 by a scavenger. In 1,649 model decisions Haiku never chose `pick_up`, even though the rules and the body list now describe it. Agents can use it; this model at low effort does not, so far.

## Problems & workarounds
- M5: the anonymized leak scan (`scripts/anon-check.ts`) found the novel's title in the anonymized agent framing ("…one character in THE BATTLE ROYALE…"). The product name was removed from that prompt; the UI wordmark stays, because it is the product name.
- M0: Vercel CLI not installed globally → used `npx vercel@latest`. Stored CLI token had expired; `vercel whoami` ran the device-login flow and it completed.
- M0: first deploy failed ("Output Directory public is empty") because the project was created without a framework preset → pinned `framework: nextjs` in `vercel.json`.
- M0: www → apex redirect set through the Vercel project-domain API (`vercel api ... PATCH redirect=thebattleroyale.net, 308`).

## User interventions
(left empty for the user)

End: 2026-12-03T12:31Z
Total elapsed: ~1 h 23 min (11:08:09Z → 12:31Z)

Run /cost now and paste it into RETRO.md.
