# Design

The visual language as implemented. Tokens live in `src/app/globals.css` (`@theme`); every component and state is on `/playground` (`src/app/playground/Playground.tsx`).

## Concept: "the Program file"

A government file on a dark control-room desk. Two material families:
- **Control room**: near-black surfaces with fine grain and faint CRT scanlines. Off-white "chalk" text. The island chart, the top bar, toasts, PA banner, end-screen stats.
- **Paper**: warm off-white dossier sheets with fiber grain and ink. The authorization form, the Program Log and student dossiers on the right sheet, the winner dossier.

Signals are rare and meaningful: Program red for death, active danger and stamps; amber for warnings only (announced zones, beeping collars, the next-zone readout). One focal point at a time. No loot colors, no gradients-as-decoration, no rounded corners (radius 0–1 px). Japanese accents (バトル・ロワイアル, 極秘, 生存者, 校内放送) are set in a serif JP face as small marginal marks.

## Color tokens

| Token | Hex | Role |
|---|---|---|
| `room-950` | `#08090a` | Island panel background |
| `room-900` | `#0b0d0e` | Page background, theme color |
| `room-850` | `#101314` | `.panel` surface |
| `room-800` | `#151a1b` | Raised dark surfaces |
| `room-700` | `#1e2526` | Dark borders, hover |
| `room-600` | `#2a3334` | Dark dividers |
| `room-500` | `#3d4849` | Disabled on dark |
| `chalk` | `#e6e2d6` | Primary text on dark |
| `chalk-dim` | `#a8a69c` | Secondary text on dark |
| `chalk-mute` | `#737268` | Tertiary text, hints |
| `paper` | `#e9e4d8` | Paper surface (`.paper`) |
| `paper-shade` | `#dcd5c5` | Paper shading |
| `paper-edge` | `#c7bea9` | Paper edges, stacked sheets |
| `ink` | `#16150f` | Text and rules on paper, primary button |
| `ink-soft` | `#4a4637` | Secondary text on paper |
| `ink-faint` | `#8a8370` | Tertiary text on paper, disabled fields |
| `program` | `#c1272d` | Death, stamps, danger, selection, active zones |
| `program-deep` | `#8e1a1f` | Pressed / deep red |
| `amber` | `#d9a441` | Warnings, announced zones, beeping collar, PA label |
| `amber-deep` | `#8a6420` | Amber text on paper |
| `bg-room` `bg-panel` | `#0b0d0e` `#111416` | Award-build room and panel backgrounds |
| `red` `red-dim` | `#c1272d` `#6b2a2a` | Death and active danger; aged X marks fade to `red-dim` over 60 s |
| `signal` `signal-hot` | `#f2eee3` `#fff4e0` | Map telemetry (student marks, reticle, trails, alliance lines); `signal-hot` for muzzle tracers and the t0 burst of a death |
| `sea-deep` `sea-mid` `sea-shallow` `sea-line` | `#0a1216` `#0e191e` `#13222a` `#6f8a8f` | Chart sea depth gradient; waterlines and bathymetry |
| `land-base` `land-forest` `land-hill` `land-village` `land-sand` | `#5a5644` `#3e4838` `#69634f` `#55524a` `#756c56` | Chart terrain fills |
| `land-contour` `land-building` | `#2b281f` `#23221e` | Contours, spot heights, village buildings |
| `sea` `forest` `hills` `village` `beach` | `#121a1f` `#3b4a3a` `#6a6347` `#5a5852` `#8a8160` | Legacy terrain swatches (UI only) |

The map tokens are mirrored for the canvas in `src/render/palette.ts` (`HEX`, `C`, `RGB`), together with the motion tokens (`DUR`, `EASE`) and the layer order L0–L15; keep the two in sync. `npx tsx scripts/contrast.ts` checks that `signal` reaches 4.5:1 against every chart fill, directly or through the 1.3 px ink keyline every mark carries (`land-sand` passes through the keyline: 4.49:1 direct).

### Model encoding (lab)

Each model in a match gets a slot, and each slot keeps one hue and one shape on the map, in the lab tabs and in the character file. Tokens live in `@theme static` in `globals.css` (static so SVG fills can read them through `var()`), mirrored in `src/render/palette.ts`. Light hues sit on dark surfaces and the map; `-ink` hues sit on paper (each ≥ 4.5:1 on `paper`). None is red or amber: red stays for betrayal and death, amber for warnings.

| Slot | Shape | Tokens |
|---|---|---|
| 1 | circle | `model-1` `model-1-ink` |
| 2 | diamond | `model-2` `model-2-ink` |
| 3 | triangle | `model-3` `model-3-ink` |
| 4 | square | `model-4` `model-4-ink` (orchid, kept away from red) |
| 5 | hexagon (an extra model) | `model-5` `model-5-ink` |

Slots are assigned per match by `assignModelSlots(ids)` (`src/render/modelShapes.ts`, which also exports `shapePoints` and `shapePath` for the map markers); `ModelGlyph` (`src/ui/ModelGlyph.tsx`) draws one.

Utility classes: `.paper`, `.panel`, `.scanlines` (element must be positioned), `.grain-overlay`, `.redact` (ink redaction bar), `.rule-ink`, `.rule-chalk`, `.field` (underlined paper input, dashed when disabled), `.blink-amber`, `.tnum`, `.no-scrollbar`.

## Typography

| Family | Token | Use |
|---|---|---|
| Oswald 400–700 | `font-display` | Condensed uppercase headings, names, stamps, buttons, big numbers |
| IBM Plex Mono 400–600 | `font-mono` (body default) | Data, labels, body text, typewriter text; tabular numerals on by default |
| Noto Serif JP 500/700 | `font-jp` (`<Kanji>`) | Japanese accents only; not preloaded (unicode-range slices) |

Loaded with `next/font/google` in `src/app/layout.tsx`. No text is smaller than 10 px. Recurring sizes: labels 10 px mono uppercase, tracking 0.18em (`<Label>`); trait tags 10 px; body 11–13 px mono; student-file name 24 px display; top-bar remaining counter 34 px display; end-screen winner name 44 px and the no-survivor result 88 px display; stamps from 11 px (`sm`) to 60 px (`xl`).

## Spacing scale

Tailwind's 4 px scale. Common steps: 1 (4 px) gaps in stacks and toasts, 2–3 (8–12 px) inside rows, 4–6 (16–24 px) panel padding, 6 (24 px) outer margins ; the right sheet is at most 760 px wide with two offset sheets underneath. The map frame follows the §2 formula above. Rows in files are separated by hairline rules (`rule-ink` / `rule-chalk`), not boxes. Layout: top bar, then a 50/50 split (island left, lab right), designed for 1440×900 and 1920×1080.

## Motion

Library: `motion/react` inside `<MotionConfig reducedMotion="user">`. Three easings: `--ease-out-quart` `cubic-bezier(0.25, 1, 0.5, 1)` for entrances, `--ease-in-out-quart` `cubic-bezier(0.76, 0, 0.24, 1)` for wipes, `--ease-stamp` `cubic-bezier(0.34, 1.56, 0.64, 1)` for stamps. Durations: micro 120 · fast 200 · base 320 · slow 600 · beat 1200 ms (`--dur-*`, `DUR`). With `prefers-reduced-motion` the boot sequence, grain, rolling band, PA flicker, clock pulse, camera easing, crawl, breathing and the final slow motion are off.

| Element | Timing |
|---|---|
| Stamp thump | 280 ms, scale 1.9 → 1, rotate −4° → rest, stamp easing |
| Student file in | 260 ms, out-quart |
| Toast in / out | 220 ms in (out-quart), 200 ms fade out; lifetime 5.2 s (combat, collar) / 4.2 s (zone); max 3 slips; deaths within 1.5 s of match time coalesce into one slip |
| PA banner | 96 px band across the map frame; 250 ms in, typewriter reveal, 0.7 s static flicker; visible 9 s |
| Boot | 2.4 s when the map first comes up: three status lines type in, a scan line wipes the cover off the chart |
| Remaining counter | odometer: each digit rolls 320 ms |
| Final kill | map effects at 0.3× for 2.4 s, camera settles on the winner |
| Typewriter (thoughts, opening) | 18 ms per character |
| Opening | typed lines with 420 ms pauses, closes 1.5 s after the last line, 250 ms fade out |
| End screen | 400 ms fade; dossier slides from the left (100 ms delay), stats from the right (200 ms delay); appears 2.6 s after `match_end` |
| Pre-game form | 450 ms rise (18 px) |
| Buttons | 150 ms color transitions, 1 px press |
| Beeping collar / announced zone | collar ring blinks every 260 ms; announced-zone hatch crawls, flashes every 250 ms in its last 5 s |

## Portraits

Original procedural manga-ink ID photos (`src/portrait/`, specs in `PORTRAITS` in `src/config/roster.ts`, the instructor in `src/config/portrait.ts`). `scripts/gen-portraits.ts` writes static SVGs to `public/portraits/{id}.svg` and `instructor.svg` (runs as `prebuild`).
- Seinen ink: tapered brush strokes, dot screentones (10–75%) and hatching, realistic teen proportions, school-ID crop (gakuran for boys, sailor uniform for girls).
- Individuality from personality: face shape, brows, eyes, hair style and tone, accessories. Glasses only on two studious students; earrings on five; a bandage for the transfer student. No likenesses of any actor or illustration.
- `DossierPhoto` keeps the dossier treatment: paper mount, light sepia; deceased photos go grayscale at 72% opacity with a red X (the DECEASED stamp is the caller's).

## Sound

Procedural Web Audio, no samples (`src/audio/`). `engine.ts` owns the context and settings (`br.sound` in localStorage: on, volume 0.6); `director.ts` maps store state and events to sound.
- **Score** (`score.ts`): seven states (departure, early, mid, late, final, winner, no survivors) built from a drone, detuned pad chords, music-box/piano phrases, felt percussion, a heartbeat that rises with intensity, a Shepard riser while a zone counts down and a clock tick in the last seconds.
- **Ambience** (`ambience.ts`): wind, surf, cicadas following the day clock (dense at dusk, thin at night), loudspeaker hiss.
- **SFX** (`sfx.ts`): PA chime (public-domain Westminster quarters through a loudspeaker), static, typewriter, pistol, SMG, shotgun, crossbow, melee, thrown, death sting, collar detonation and beep, zone alert and activation, betrayal sting, paper slide, stamp, UI click, opening and winner motifs.
- **Mix:** music and ambience duck under the PA; buses into a limiter; voice cap 18; unlocks on BEGIN/WATCH; fades on the end screen and when the tab is hidden. `scripts/audio-check.ts` renders a 60 s arc offline and checks peak, RMS, DC and tail decay.

## Two materials

The map is two materials stacked:
- **PRINT** — the matte survey chart and everything printed on it: terrain, contours, landmarks, zone hatching and fog, landmark labels. Graded by the time of day (a group tint on the print container: night, dawn, day, dusk keyframes). Never glows; scales with the camera.
- **SIGNAL** — luminous telemetry drawn over the print: student marks, reticle, trails, vision and intent, combat, alliance lines, X marks, weapon diamonds, chips and micro-labels. Never graded; its glow is 40% stronger at night; constant screen size under zoom (every size divides by the zoom).

## Pixi island

`src/render/scene.ts` (`IslandScene`) over a chart baked by `src/render/chart.ts`; `src/render/IslandView.tsx` hosts it in the sheet frame.

- **Frame (§2):** frame side = min(left half − 80, height − 64 − 100). A double rule with crop marks; A–J and 1–10 in 22 px gutters that follow the camera and light up for the hovered sector; a sheet-title row above ("Survey chart · the island · sheet 01", scale) and a classification row below with LIVE ● REC. Inside the frame: compass, scale bar (100 m, 50 m when zoomed), the legend (collapses after 30 s, hover to reopen) and a cursor readout (sector · terrain · open/announced/forbidden). Crosshair cursor; brackets lock onto whatever is under it.
- **Chart bake (PRINT):** sea depth gradient from a chamfer distance-to-land, broken bathymetric contours, five waterlines and a foam rim along the coast, an ink coastline; noise-warped terrain blends, a NW hillshade from a smoothed gradient field, beach stipple, contours with every fifth one heavier, summit spot heights; jittered-grid trees with shadow and highlight; village streets and buildings; dashed footpaths from the school to every landmark; landmark symbols (school, lighthouse, clinic as a plain plus in a circle — deliberately not the Red Cross emblem — harbor pier); paper fibre and blotches; sector hairlines with crosses. Baked at 2× DPR, re-baked at 2× again (time-sliced, no frame drops) once the camera passes 1.6× zoom. Landmarks are derived from the fixed island in `src/render/landmarks.ts`; their labels fade when a student is near.
- **Zones:** only sectors with at least 30% land can be forbidden. Announced: amber "/" hatch crawling, faint fill, dashed amber outline over an ink underlay, corner brackets, a countdown chip, a 250 ms flash in the last 5 s. Activation: a white-hot flash, the red hatch sweeps in, the outline settles (1.1 s). Active: dark fill, static red "\" hatch, one drifting fog sprite, and a red edge only where forbidden ground meets open land. Zone fills stop at the coast: a baked "sea-over" (the chart with land punched out) is drawn above them.
- **Students:** 6 px mark with an ink keyline and a soft glow; hiding = dimmer core and a breathing ring; wounded (< 50 HP) = red core; beeping collar = blinking amber ring; in combat = red rim for 1.5 s; talking = three dots; hover ring; selected = reticle with four rotating ticks, dashed vision ring, dashed intent line (red with a cross when it is an attack). Trails: last 14 positions, faint, strong for the selected student, gone on death. With a student selected, everyone outside their alliance dims to 42%. At ten or fewer alive, surname micro-labels appear, placed to avoid each other. The school pings as each student departs.
- **Combat:** pistol tracer, SMG four-shot burst, shotgun five-pellet spread, crossbow bolt, thrown arc, melee arc; misses overshoot past the target; sparks on hits, a noise ring at the shooter, a jitter on the target. Death timeline: signal-hot burst, red ring, the X draws in. Big deaths (the last three, or the selected student) flicker the map, at most one every 3 s. At the time limit the collar sweep staggers the detonations.
- **Relationships:** alliance groups are drawn as a minimum spanning tree (no full mesh), each line drawing in over 500 ms and fading with length; pending proposals dashed; a declined proposal flickers red; a betrayal snaps the line apart in red.
- **Memory:** X marks age from red to red-dim over 60 s; collar and zone deaths get a ring; overlapping marks spiral apart; an unclaimed weapon on a body is a diamond that pops when picked up.
- **Post (§9):** scanlines with a slow rolling band, 12 fps grain, vignette — CSS over the canvas only, plain alpha (no blend modes, they cost frames over WebGL); no chromatic aberration or bloom.
- **Camera (§10):** fits the island; frames the survivors automatically at ten or fewer; wheel zooms (1–4×) around the cursor and drag pans, both pausing the auto camera for 12 s (chip: "Manual camera · 0 for auto"). Keys: `0` reset, `F` track the selected student, `H` photo mode (panels hidden), `?` keys overlay, `P` FPS meter, `Esc` close.

## Attention (§11)

Toasts are 360 px slips in the bottom corner away from the selected student (or, with nobody selected and ten or fewer left, away from the survivors' centroid); bursts coalesce. The PA banner is a 96 px band across the frame. At most one full-map flicker every 3 s. A one-time onboarding slip ("Click any student to open their file") is remembered in localStorage (`br.onboarded`). Hovering a student on the map underlines their name in the log and dossier, and hovering a name rings the student on the map (`useUi.hoverId`, `src/store/ui.ts`).

## Top bar (§12)

64 px. Remaining counter as an odometer (red underline at ≤ 10, red numeral at ≤ 3); match clock red and pulsing in the final 60 s; sun or moon glyph by the world clock; next zone in amber; a 1 px match-progress line along the bottom edge; model/cost or heuristic badge and the sound controls on the right.

## Components in `/playground`

| Section | Shows |
|---|---|
| Tokens | Palette roles and type specimens |
| Top bar | AI on · heuristic · departure ticker · spend cap reached · degraded · ≤ 10 left · ≤ 3 left and final minute |
| Config panel | No key · key verified · denied (401) · Models API down · cap below estimate |
| Roster | The 42 dossier ID cards (the pre-game photo wall) |
| Student dossier | Alive (heuristic) · beeping collar · deceased · AI mode with stats (live data from a real bot match) |
| Toasts & PA banner | Combat · zone · collar toasts; coalesced burst; onboarding slip; 96 px typewriter announcement |
| Island | The full chart and every map state: announced (with countdown) and active zones, wounded/hiding/beeping/combat marks, reticle, attack intent, MST alliances, pending and declined proposals, betrayal, aged X marks, collar rings, weapon diamonds, every weapon effect, big deaths; legend open and collapsed; four time-of-day grades |
| Program log | Early match · busy mid-game · filtered (deaths, alliances & betrayals, messages) · end of match (real bot match, seed LIGHTHOUSE-1463) |
| Right panel | Interactive file swap: click a name in the log to pull a dossier, close to return |
| End screen | Winner · no survivors |
| Opening sequence & loading | Frozen at the stamp · loading screen |
| Portraits | Six heroes and the instructor at 168 px; all 42 alive and deceased; size ladder 210 → 30 px |
| Sound | Every SFX with what it evokes; music states; intensity; Shepard; ambience day/night; duck; 60 s arc; offline render and measurement |
| Weapons | Line icon family and class marks for every item |
| Language & model encoding | EN \| ES switch and the five model glyphs on dark and paper (`#i18n`) |

Primitives (`src/ui/primitives.tsx`): `Label`, `Stamp`, `TraitTag`, `ClassMark` (stamped class mark + 1–5 tick marks), `WeaponLine`, `DossierPhoto`, `Button` (`primary`, `secondary`, `primary-chalk`, `ghost-chalk`; `md` 40 px, `lg` 48 px), `HpBar` (20 segments, red at ≤ 30 HP), `Kanji`. Also `ModelGlyph` (`src/ui/ModelGlyph.tsx`), `LangSwitch` (`src/ui/LangSwitch.tsx`) and `AgentLangTag` (the "EN" tag on what students say and think). Icons (`src/ui/icons.tsx`): one line-icon family for the weapons plus close, shuffle, eye, speech, arrow, rerun, skull.

Screenshot loop for visual QA: `npx tsx scripts/shots.ts` (see [OPERATIONS.md](OPERATIONS.md)).
