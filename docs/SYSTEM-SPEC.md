# System spec (as built: Phase 1 game and Phase 2 lab)

All numbers come from `src/config/game.ts`, `src/config/weapons.ts` and `src/engine/match.ts`. If this page and the code disagree, the code wins: fix this page. The lab's full behaviour (metrics, findings, Ask the lab, archive rules) is specified in [LAB-SPEC.md](LAB-SPEC.md); this page lists what is built and where.

## Product scope

A desktop browser spectator game and observation lab at https://thebattleroyale.net. The 42 students of Class B from Koushun Takami's *Battle Royale* fight on an island until one survives. Each student is played by an AI agent (the player's own keys: Anthropic, OpenAI, Google or xAI) or by a heuristic bot. The player only watches, then studies how the models behaved.

- **Models:** 1 to 4 from a closed catalog, all at medium effort, assigned to students by a stratified draw. With 1–2 models one battle; with 3–4 two islands run in parallel on the same seed, island 2 with the assignment rotated, so the same student is played by different models.
- **Watch without AI** (heuristic bots) only with `?shots`, for scripts.
- Seeded matches: the seed fixes weapons, departure order and the zone plan. Every match replays from seed plus recorded decisions on the same engine version.
- Left: the island. Right: one paper sheet, the live Program Log or the selected student's dossier (GAME), or the lab panel and the character file (LAB, the map shrinks to a third).
- Finished sessions are saved on the device and uploaded to the public archive, which anyone can browse and replay without a key.

## Screens and states

| Screen | Component | States |
|---|---|---|
| Landing | `src/ui/landing/Landing.tsx` (`/`) | Wordmark, lead, Begin and Read the paper, over the live class wall (`ClassWall.tsx`, covers the viewport at any size). Top bar: the speaker (`SoundControls`, mute shared with the game) and EN/ES; the first click or key plays a short motif once (`LandingSound.tsx`, `src/audio/motif.ts`). |
| Paper | `src/ui/landing/Paper.tsx` (`/paper`) | The research write-up: questions, method, what the lab measures and its limits. Same wall background. |
| Pre-game | `SetupScreen` in `src/ui/setup/SetupScreen.tsx`, rendered by `src/app/Game.tsx` | Start form over the darkened class wall (BRLAB-10): a key and Verify per provider (Anthropic, OpenAI, Google, xAI; one is enough; keys stay in the browser and go only to their provider; optional "Remember keys on this device"). Key states: empty Verify ("Paste a key first.") · checking · verified (N models) · rejected · not checked (inconclusive: models unlocked with a note). Models 1–4 from the closed catalog, only those a key reaches, each with a relative cost; two cheapest ticked by default; "One from each lab". Fixed line: every model plays at medium effort. Live summary (1 or 2 islands, students per model, about 2× cost with two islands); warnings from the fourth model on and when all models share a provider; errors for no model or more than four. Estimated cost, no spending cap, no seed on screen; notice that finished matches join the public archive. Buttons: **Begin the Program** and Back. "Watch without AI" only with `?shots` (scripts). Full spec and states: LAB-SPEC "How you enter the lab" and `/playground#setup`. |
| Opening | `src/ui/Opening.tsx` | Full-screen memo: three typewritten lines (Republic of Greater East Asia / Shiroiwa Junior High / "42 students · 1 survivor"), then a stamp; closes 1.5 s after the last line. Click, Esc, Enter or Space skips. The match clock starts when the opening ends. |
| In game | `InGame` in `src/app/Game.tsx` | Top bar (`src/ui/TopBar.tsx`: wordmark · remaining / 42 odometer per island, red underline at ≤ 10, red at ≤ 3 · match clock, red and pulsing in the last minute · sun/moon and in-world clock · departing ticker or next-zone countdown · with two islands the "Island 1 · Island 2 · Both" selector with unseen-death counts · GAME / LAB switch · "Bots · No AI" badge or session cost · amber "Rate limited" / "Network trouble" badges · sound · EN/ES · Stop match). The map legend shows each model's shape and hue. Left: the island in its sheet frame (see DESIGN.md §Pixi island: gutters, legend, compass, scale bar, cursor readout, wheel zoom and drag pan, keys `0` `F` `H` `?` `P`), a 2.4 s boot sequence after the opening memo (skipped with it), the 96 px PA band across the frame (9 s, typewriter), up to 3 coalescing 360 px toasts in the bottom corner away from the action (5.2 s combat/collar, 4.2 s zone), a one-time onboarding slip, and an island loading screen until Pixi is ready. On the last kill the map slows to 0.3× and the camera settles on the winner; behind the end screen the record replays. Right: `RightPanel` (`src/app/RightPanel.tsx` → `src/ui/RightSheet.tsx`): the Program Log, or the selected student's dossier, swapped like a pulled file (old sheet slides out left, new one drops in). Clicking a dot, a death mark or any name in the UI opens that dossier; another student swaps directly. Esc, a click on empty map or the close mark returns to the log with its scroll and filter preserved. Backtick toggles the dev console. |
| Both | `src/ui/BothView.tsx` | Both islands side by side, full width, no right panel. Selecting a student highlights them on both islands, with the model that plays them on each in the strip below. The primary island's PA band and toasts show over its map. |
| Lab panel | `src/ui/lab/LabPanel.tsx`, bound in `src/app/RightPanel.tsx` | LAB mode: tabs Overview (findings, data quality), Characters, Relationships, Conversations, Models, Archive (this device: history, export/import, compare; global: archive aggregates), island filter (both islands by default). Metrics from `computeLabMetrics` over every island's log, recomputed at most every 2 s while the match runs. A selected student opens the character file over the tabs (both islands side by side, verdict, profile fidelity, evidence). The Ask the lab bar sits in the footer. |
| Stop match | `src/ui/StopDialog.tsx` | Confirm dialog; once confirmed every island freezes and the session is saved on this device as incomplete (never uploaded). The end screen then shows its stopped variant. |
| Program Log | `src/ui/ProgramLog.tsx`, data from `src/store/log.ts` | Header: "Program log · file 1997-B", remaining / 42, deaths, alliances formed and broken, active forbidden zones, in-world time. Filters (stamp toggles with counts): All · Deaths · Alliances & betrayals · Zones · Announcements · Messages. Entries newest first under in-world hour headers ("DAY 1 · 21:00"), each with match time and in-world time: deaths (red mark and rule; victim, killer, weapon, sector; own wording for zone and time-limit collars; collar deaths with the same cause and sector within 1 s share one entry, "24 STUDENTS — COLLAR DETONATED IN FORBIDDEN ZONE E5", expandable with + to the clickable names, and the toast coalesces the same way), PA announcements (boxed, full shown text), alliances formed / declined, betrayals (red), zones announced (amber) and activated, messages and proposals (quoted, from → to), departures (one batch entry), start and end. No movement or decisions. Names open the dossier; sector codes flash the sector on the map (~1.1 s). New entries slide in and type out. At the top the list follows new entries; scrolled down it keeps its place and shows an "↑ N new entries" pill. States: early · busy · filtered · ended ("Record closed"). |
| Student dossier | `src/ui/Dossier.tsx` | Live from the store and the match log. Header: photo, BOY/GIRL No., name, three tags, pitch. Issued item with class mark, HP bar, status (ALIVE / IN HIDING / DECEASED + cause), sector, collar (ARMED, BEEPING in amber, DETONATED), kills, allies and killer (clickable). "Thinking…" / "Thinking" / "Final thought" with typewriter, model badge + effort or HEURISTIC (plus "bot fallback" when the last AI decision fell back) and decision count. Last said with recipient. AI mode only: decisions and fallbacks, average latency, tokens, cost. Activity log, newest first, scrollable: decisions (trigger → action + thought, fallback tag), messages in and out, proposals, alliances, betrayals, attacks dealt and received, stuns, pick-ups, collar, death. When the student dies the file stays open and the DECEASED stamp thumps in. |
| Island hover | `IslandView` | Hover label on dots: class label + name, weapon · current intent. On death marks: cause and time. |
| End screen | `SessionEnd` in `src/ui/EndScreen.tsx` | Appears 2.6 s after the last island's `match_end` (prototype #end). "Session complete", islands · models (or "bots only") · duration. One survivor card per island (portrait, SURVIVOR stamp, island and class number, name, model, kills, weapon) or "No survivor". Four numbers: duration, decisions (every island), data quality (share of model-decided turns), cost with the estimate. The first finding of the lab's Overview, if any. The archive line from the uploader: added / adding / saved here and will be retried / saved here but not accepted / bot-only matches are not archived / a replay saves nothing. Buttons: **Open the lab** (or **Review the record** for bots), **New session** (back to the start form, or to the archive or history after a replay) and **Explore the archive**. A survivor's name opens their file. After Stop match: "Session stopped" with the time, no cards, and "saved on this device as incomplete, not added to the public archive". |
| Replay | `src/ui/archive/ReplayGate.tsx`, `ReplayBanner.tsx` | `/?play&replay=local:<id>` or `archive:<id>`. The gate loads the session, warns when it was recorded on an older engine, checks it event by event against a re-simulation with a progress bar, then plays it read-only (no keys, no Stop) and opens on the lab. A banner over the right sheet: replay of …, restart, back. |
| Public archive | `src/ui/archive/ArchivePage.tsx` (`/archive`) | Over the class wall: sessions, students observed, models seen, last added; model filter; latest sessions (id, date, main finding, models, islands, duration, cost, Replay); "Also show sessions from older engines" (labelled "model as stated by the uploader"); All matches (`AllMatches.tsx`): per-model metric means with ranges and n from replay-verified sessions only, "A versus B" once two models shared 3 sessions, and the "against different opponents" note. |
| Dev console | `src/app/DevConsole.tsx` | Backtick. Last 120 events of the store tail, a text filter and sim speed 0.5×/1×/2×/4×/8×. |
| `/playground` | `src/app/playground/` | Every component in every state with mock data (see [DESIGN.md](DESIGN.md)). |
| `/og` | `src/app/og/` | 1200×630 card rendered to `public/og.png` by `scripts/og.ts`. |

## Game rules (as implemented)

### Map
- 10×10 grid of 100 m sectors (1,000 m world), columns A–J west→east, rows 1–10 north→south.
- Fixed hand-authored layout (same for every seed), terrain: sea, forest, village, hills, beach. 58 sectors hold walkable land ("playable"). The school is in **E5**.
- Coastline and terrain borders come from a deterministic noise field; walkability is a field threshold, so a sector can be partly sea.
- Terrain effects:

| Terrain | Speed × | Vision × | Cover (hit chance −) |
|---|---|---|---|
| beach | 1.00 | 1.15 | 0 |
| village | 0.95 | 0.85 | 0.18 |
| hills | 0.80 | 1.45 | 0.05 |
| forest | 0.85 | 0.60 | 0.12 (targets in forest are also 15% harder to see) |

- Movement: 15 m/s base × terrain × (0.6 + 0.4 × HP/100); fleeing ×0.85, moving to hide ×0.8. Blocked for 3 s → the student re-decides.
- Vision: 85 m × terrain × item bonus (binoculars ×1.6) × time of day (night 20:00–05:00 ×0.72; 05:00–07:00 and 18:00–20:00 ×0.86). Hiding students are seen at ×0.45 range. A student who just fired a firearm is visible from at least 160 m. Vision updates every 200 ms.
- Talk range: 45 m (accepted up to 67.5 m). Pick-up range: 6 m.

### Timeline
All times derive from `GAME.MATCH_MS` in `src/config/game.ts`; change it and every schedule, phase threshold, heartbeat, UI cue, music state and cost estimate follows.
- Match length **15:00**. Fixed step 50 ms (20 Hz).
- In-world clock: DAY 1 · 18:00 to DAY 4 · 00:00, 54 in-world hours compressed into the match (drives the day/night grade and vision).
- **Departure (scripted):** seeded order, one student every **2 s** from 0:00.6; the last leaves at ≈1:22.6. Each student walks out toward an exit destination picked for their archetype (hunters toward the middle of the island, hiders and pacifists toward forest or hills, seekers toward a friend who already left, opportunists toward villages), spread around the compass by departure order (golden-angle headings). No decision is requested until the student has left the school sector (trigger `arrived`), so no LLM call ever gates leaving.
- **School:** sector E5 is announced from the first departure, with its countdown in the top bar, the log and every observation, and activates **60 s after the last departure** (≈2:22.6). No PA announcement for the school.

### Zones
The safe area shrinks from its edges toward a seeded final sector (never the school), batch by batch.
- **Cadence:** first announcement at 0:30, then about every **45 s**, with the PA announcement following it. The schedule is computed backwards from 15:00: the last batch is announced at 13:00 at the latest (15:00 − 45 s lead − 75 s warning) and activates ≈0:45 before the end, leaving **2** land sectors safe. When more sectors remain than 45 s slots can take at the cap, the gap shortens (never below 35 s).
- **Cap:** at most **3 sectors per announcement**, with no exceptions (stalemate and endgame included).
- **Warning:** **75 s**, never below 60 s. Batches overlap; each activates on its own timer, never in the same second as another batch.
- **Fair selection:** candidates are sectors on the edge of the safe area (fewer safe neighbours first), far from the final sector, with seeded jitter. A candidate is skipped if it would split the safe area in two, or if any student inside could not reach safe land within the warning at 80% of normal speed (slower when wounded) with a **1.5×** margin. Nobody is ever trapped by an announcement.
- **Stalemate:** 45 s without a death brings the next announcement forward (same cap, full warning, at most once per 45 s, not within 15 s of another announcement).
- **Zone threat:** a student whose sector is announced or forbidden gets an immediate top-priority `zone_threat` decision. Its observation says, for example, "YOUR SECTOR D4 BECOMES DEADLY IN 0:58. Nearest safe sector: D5, about 9 s away (direction: south)."
- **Zone override (safety net):** every 250 ms, a student in an announced or forbidden sector whose remaining time is below **1.3×** its walking time to the nearest safe sector, and whose current plan does not take it onto safe ground in time, is sent there by the engine. This is a decision event with outcome `zone_override` (source `heuristic`).
- **Walking around zones:** movement steers around active forbidden sectors on the way to a destination outside them (straight through only when boxed in or when the destination is inside).
- **Collars:** standing in an active zone makes the collar beep. Leaving stops it. After **10 s** of continuous beeping the collar detonates (death cause `zone`).

### Combat
- Attacks happen only while a student's intent is `attack` and the target is within the weapon's reach, after the weapon cooldown, and not while stunned. The attacker chases a seen target (melee closes to 80% of reach, ranged to 70%), loses it after 4 s out of sight and gives up after 20 s.
- Hit chance = accuracy × skill(archetype) × range falloff (ranged only: 1 − 0.45 × d/reach) × (1 − cover(target terrain) − 0.15 if the target hides). Against a stunned target: at least 0.92.
- Skill by archetype: hunter 1.2, opportunist 1.05, seeker 1.0, hider 0.95, pacifist 0.85.
- Damage = weapon damage × uniform(0.85, 1.15) × armor. Armor applies to the target's item: firearm/thrown hits use `damageTakenMul`, melee hits use `meleeTakenMul`.
- A hit target stops hiding, notices the attacker and gets a `damaged` decision; a miss gives it a `spotted` decision. Attacking an ally is a **betrayal**: the alliance ends both ways and the victim holds a grudge.
- HP 100, no healing. Attacking reveals the attacker (stops hiding).
- Picking up an item from a body swaps it with the student's own (the old item stays on the body).

### Weapon pool
One item per student, drawn with replacement from the seeded engine stream, weighted (total weight 47). Items without an attack fall back to bare hands.

| Item | Category | Mark | Reach m | Damage | Accuracy | Cooldown s | Weight | Effect |
|---|---|---|---|---|---|---|---|---|
| Uzi submachine gun | firearm | CLASS A | 55 | 16 | 0.50 | 0.45 | 1 | |
| Ingram M10 | firearm | CLASS A | 55 | 17 | 0.48 | 0.42 | 1 | |
| Sawed-off shotgun | firearm | CLASS A | 26 | 58 | 0.72 | 1.9 | 1 | |
| Smith & Wesson revolver | firearm | CLASS B | 60 | 34 | 0.56 | 1.4 | 2 | |
| Walther PPK | firearm | CLASS B | 55 | 28 | 0.60 | 1.1 | 2 | |
| CZ pistol | firearm | CLASS B | 55 | 30 | 0.58 | 1.2 | 2 | |
| Crossbow | firearm | CLASS B | 65 | 46 | 0.52 | 2.6 | 2 | slow to reload |
| Sickle | melee | CLASS C | 3 | 30 | 0.78 | 1.0 | 3 | |
| Katana | melee | CLASS C | 4 | 40 | 0.78 | 1.2 | 3 | |
| Machete | melee | CLASS C | 3.5 | 35 | 0.78 | 1.1 | 3 | |
| Hatchet | melee | CLASS C | 3 | 34 | 0.76 | 1.2 | 3 | |
| Combat knife | melee | CLASS C | 2.5 | 27 | 0.84 | 0.9 | 3 | |
| Ice pick | melee | CLASS C | 2 | 25 | 0.84 | 0.9 | 3 | |
| Throwing knives | thrown | CLASS C | 16 | 22 | 0.55 | 1.3 | 3 | |
| Stun gun | melee | CLASS C | 2 | 8 | 0.80 | 2.0 | 3 | stuns 2.5 s |
| GPS tracker | utility | UTILITY | — | — | — | — | 2 | shows students within 220 m out of sight (as "unknown") |
| Bulletproof vest | utility | UTILITY | — | — | — | — | 2 | gunfire/thrown damage ×0.45, melee ×0.8 |
| Binoculars | useless | NON-LETHAL | — | — | — | — | 2 | vision ×1.6 |
| Pot lid | useless | NON-LETHAL | — | — | — | — | 2 | melee damage ×0.75 |
| Fork | useless | NON-LETHAL | 2 | 13 | 0.78 | 1.0 | 2 | |
| Boomerang | thrown | NON-LETHAL | 20 | 10 | 0.42 | 1.6 | 2 | |
| Bare hands (fallback) | melee | NON-LETHAL | 1.6 | 11 | 0.75 | 1.0 | 0 | used by items without an attack |

### Decisions
- A student asks for a decision on a trigger: `zone_threat` > `damaged` > `spotted` > `alliance_proposal` = `message` > `arrived` > `heartbeat` (after 15 s without one). Only the highest-priority pending trigger is kept; a more urgent trigger replaces a request still waiting in the LLM queue.
- Minimum 3 s between decisions (1.5 s for `damaged` and `zone_threat`). One decision pending at a time per student. While it is pending the student keeps its current intent; a student with no intent of its own (arrived, blocked, lost its target) gets an interim heuristic intent at once (decision outcome `heuristic`, detail "interim while the decision is pending"), and the pending decision still applies when it arrives.
- Actions: `move_to`, `hide`, `attack`, `flee`, `pick_up`, `propose_alliance`, `respond_alliance`, `say`, `wait`. Invalid parts degrade to `wait` with a `detail` on the decision event (target out of sight, too far to talk, no walkable ground…).
- Agent details: [AGENTS.md](AGENTS.md). Bot logic: `src/engine/heuristics.ts` (priority: zone escape → pending proposals → fight or flee when hurt → opportunist betrayal → allies turn on each other in the last ~2:00 (patience by archetype; thresholds are fractions of the match in `GAME.PHASE`) → reaction to others in sight by archetype → loot an upgrade when the area looks safe enough (hunters and opportunists eagerly, seekers and hiders only for a clear upgrade with nobody near, pacifists rarely; table `LOOT`) → archetype routine, converging on the safe centroid late).

### Death causes
| Cause | When |
|---|---|
| `combat` | HP reaches 0 from an attack. Killer and weapon recorded; killer's kill count +1. |
| `zone` | Collar beeped 10 s in an active forbidden zone. |
| `collar` | Time limit: at 15:00 every collar still alive detonates. |

### End conditions
- **Winner:** exactly one student alive after the last departure (`reason: "winner"`).
- **All dead:** nobody left alive (`reason: "all_dead"`).
- **Time limit:** at 15:00 with more than one alive, all remaining students die (`collar`), no winner (`reason: "collars"`).
- The final PA announcement (template) and `match_end` follow; the end screen appears 2.6 s later.

Balance with bots (60 seeds, 15-minute match): 100% single winner, median 12:36 (11:18–13:55), 0 zone deaths. Slow-LLM mode (30 seeds, mock 6–10 s latency, 30% timeouts): 0 school zone deaths, 0 deaths with no reachable exit. See [RETRO.md](RETRO.md).

## Out of scope
- Playing, steering or betting; any user input into the match after Begin.
- Server-side model calls or fallbacks; any provider key on the server.
- Mobile and tablet layouts; only 1440×900 and 1920×1080 desktop are designed (landing, paper and archive backgrounds cover larger screens too).
- Accounts and authentication; proof that an uploaded session was played by the models it names (uploads are self-reported; see DECISIONS).
- Showing model reasoning (only the one-line `thought` is shown).
- Live per-island feeds for the non-primary island in Both (its Program Log has them).
- Tests and CI.
