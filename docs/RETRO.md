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
