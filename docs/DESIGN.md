# Design

The visual language as implemented. Tokens live in `src/app/globals.css` (`@theme`); every component and state is on `/playground` (`src/app/playground/Playground.tsx`).

## Concept: "the Program file"

A government file on a dark control-room desk. Two material families:
- **Control room**: near-black surfaces with fine grain and faint CRT scanlines. Off-white "chalk" text. The island chart, the top bar, toasts, PA banner, end-screen stats.
- **Paper**: warm off-white dossier sheets with fiber grain and ink. The authorization form, the Program Log and student dossiers on the right sheet, the winner dossier.

Signals are rare and meaningful: Program red for death, danger and stamps; amber for warnings, announced zones and beeping collars. No loot colors, no gradients-as-decoration, no rounded corners (radius 0–1 px). Japanese accents (バトル・ロワイアル, 極秘, 生存者, 校内放送) are set in a serif JP face as small marginal marks.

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
| `sea` `forest` `hills` `village` `beach` | `#121a1f` `#3b4a3a` `#6a6347` `#5a5852` `#8a8160` | Terrain tokens (UI swatches); the baked chart uses darker `CHART_COLORS` in `src/render/chart.ts` |

Utility classes: `.paper`, `.panel`, `.scanlines` (element must be positioned), `.grain-overlay`, `.redact` (ink redaction bar), `.rule-ink`, `.rule-chalk`, `.field` (underlined paper input, dashed when disabled), `.blink-amber`, `.tnum`, `.no-scrollbar`.

## Typography

| Family | Token | Use |
|---|---|---|
| Oswald 400–700 | `font-display` | Condensed uppercase headings, names, stamps, buttons, big numbers |
| IBM Plex Mono 400–600 | `font-mono` (body default) | Data, labels, body text, typewriter text; tabular numerals on by default |
| Noto Serif JP 500/700 | `font-jp` (`<Kanji>`) | Japanese accents only; not preloaded (unicode-range slices) |

Loaded with `next/font/google` in `src/app/layout.tsx`. Recurring sizes: labels 10 px mono uppercase, tracking 0.18em (`<Label>`); trait tags 9.5 px; body 11–13 px mono; student-file name 24 px display; top-bar remaining counter 34 px display; end-screen winner name 44 px and the no-survivor result 88 px display; stamps from 11 px (`sm`) to 60 px (`xl`).

## Spacing scale

Tailwind's 4 px scale. Common steps: 1 (4 px) gaps in stacks and toasts, 2–3 (8–12 px) inside rows, 4–6 (16–24 px) panel padding, 6 (24 px) outer margins (lab docking offset `left-6 top-5`). The island keeps an 18 px margin around the chart. Rows in files are separated by hairline rules (`rule-ink` / `rule-chalk`), not boxes. Layout: top bar, then a 50/50 split (island left, lab right), designed for 1440×900 and 1920×1080.

## Motion

Library: `motion/react`. Two easings: `--ease-out-quart` `cubic-bezier(0.25, 1, 0.5, 1)` for entrances, `--ease-stamp` `cubic-bezier(0.34, 1.56, 0.64, 1)` for stamps.

| Element | Timing |
|---|---|
| Stamp thump | 280 ms, scale 1.9 → 1, rotate −4° → rest, stamp easing |
| Student file in | 260 ms, out-quart |
| Toast in / out | 220 ms in (out-quart), 200 ms fade out; lifetime 5.2 s (combat, collar) / 4.2 s (zone); max 3 |
| PA banner | 250 ms in, typewriter reveal, 0.7 s static flicker; visible 9 s |
| Typewriter (thoughts, opening) | 18 ms per character |
| Opening | typed lines with 420 ms pauses, closes 1.5 s after the last line, 250 ms fade out |
| End screen | 400 ms fade; dossier slides from the left (100 ms delay), stats from the right (200 ms delay); appears 2.6 s after `match_end` |
| Pre-game form | 450 ms rise (18 px) |
| Buttons | 150 ms color transitions, 1 px press |
| Beeping collar / announced zone | collar dot blinks every 260 ms; announced zones pulse 64–100% opacity |

## Avatars

`src/ui/avatar.ts` + `DossierPhoto` in `src/ui/primitives.tsx`.
- DiceBear **notionists**, seeded by the student's name in the active names mode (so anonymized mode gets different faces). Generic cartoon portraits: no likenesses of any actor or illustration.
- Hair variants split into boy and girl lists from a variant sheet; lips limited to neutral, closed-mouth expressions; beards, glasses, gestures and body icons off. Memoized as data URIs.
- Dossier treatment in CSS: grayscale + light sepia + contrast, grain overlay, inner vignette, white instant-photo frame with the student number (`B-06`, `G-11`) on the bottom margin, slight per-card rotation, optional paper clip. Deceased: full grayscale, lower contrast, 75% opacity, plus a red DECEASED stamp in the file.

## Pixi island

`src/render/scene.ts` (`IslandScene`) over a chart baked once per size by `src/render/chart.ts`.

- **Chart bake (canvas):** terrain tints with soft borders, contour lines from the elevation field, coastline with chart-style echo lines in the sea, sector grid, coordinate labels (drawn by the React wrapper).
- **Layers (bottom → top):** terrain container (chart, active-zone fill and hatching, drifting fog masked to active zones, announced-zone outlines) → sector flashes → school marker → alliance lines → selected student's vision circle and dashed intent line → death marks (red X) → student dots → selected ring → effects.
- **Filters:** `ColorMatrixFilter` on the terrain for the day/night grade (keyframes: night until 05:00, dawn 06:30, day 08:30–17:00, dusk 19:00, night from 20:30); `GlowFilter` (chalk) on the selected ring.
- **Zones:** active sectors get a dark shade at 50%, red diagonal hatching and drifting fog. The red outline is drawn only where forbidden ground meets open land, so it traces the safe area. Announced sectors: amber outline with corner ticks, faint amber fill, pulsing.
- **Dots:** chalk dots with a dark halo; hiding students are dimmer with a thin ring; beeping collars blink amber.
- **Effects (life):** tracer for firearm/thrown attacks (120 ms), melee burst (300 ms), red hit pulse ring (380 ms), death flash (300 ms), sector flash on activation (600 ms), betrayal snap between former allies (600 ms), speech glyph over a speaker (2 s).
- **Interaction:** click a dot or death mark to open the file; hover shows a label; click empty map to close.

## Components in `/playground`

| Section | Shows |
|---|---|
| Tokens | Palette roles and type specimens |
| Top bar | AI on · heuristic · departure ticker · spend cap reached · degraded |
| Config panel | No key · key verified · denied (401) · Models API down · cap below estimate |
| Roster | The 42 dossier ID cards (the pre-game photo wall) |
| Student dossier | Alive (heuristic) · beeping collar · deceased · AI mode with stats (live data from a real bot match) |
| Toasts & PA banner | Combat · zone · collar toasts; typewriter announcement |
| Island | Announced and active zones, death flash, dots, alliance line, betrayal snap, tracers, melee, hit pulse, X marks, beeping collar, speech glyph, vision and intent (effects pinned mid-animation) |
| Program log | Early match · busy mid-game · filtered (deaths, alliances & betrayals, messages) · end of match (real bot match, seed LIGHTHOUSE-1463) |
| Right panel | Interactive file swap: click a name in the log to pull a dossier, close to return |
| End screen | Winner · no survivors |
| Opening sequence & loading | Frozen at the stamp · anonymized variant · loading screen |
| Avatar candidates | DiceBear styles compared under the dossier treatment (why notionists) |
| Notionists hair & lips | Variant sheet used to pick the gendered hair lists and neutral lips |
| Weapons | Line icon family and class marks for every item |

Primitives (`src/ui/primitives.tsx`): `Label`, `Stamp`, `TraitTag`, `ClassMark` (stamped class mark + 1–5 tick marks), `WeaponLine`, `DossierPhoto`, `Button` (`primary`, `secondary`, `primary-chalk`, `ghost-chalk`; `md` 40 px, `lg` 48 px), `HpBar` (20 segments, red at ≤ 30 HP), `Kanji`. Icons (`src/ui/icons.tsx`): one line-icon family for the weapons plus close, shuffle, eye, speech, arrow, rerun, skull.

Screenshot loop for visual QA: `npx tsx scripts/shots.ts` (see [OPERATIONS.md](OPERATIONS.md)).
