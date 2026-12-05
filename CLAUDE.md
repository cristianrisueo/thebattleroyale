# The Battle Royale

Spectator browser game: the 42 students of Class B (Koushun Takami's *Battle Royale*) are each played by an LLM agent (1 to 4 models from Anthropic, OpenAI, Google or xAI, with the player's own keys, called from the browser) or a heuristic bot, on a shrinking island. Players only watch. Live at https://thebattleroyale.net. Phase 1 (game) and Phase 2 (the observation lab and the public archive) are done.

## Stack
Next.js 16.5 on Vercel: pages prerendered, plus the archive API as server routes (`POST /api/archive` upload, `GET /api/archive` list, `GET /api/archive/[id]` one session for replay, `GET /api/archive/aggregates`; Supabase via server-only env vars; no model-provider key ever reaches the server) · TypeScript strict · Tailwind 4 · PixiJS 8 + pixi-filters · motion · zustand · model calls from the browser through one adapter per provider (`@anthropic-ai/sdk` in browser mode for Anthropic, `fetch` for OpenAI, Google and xAI; src/agents/providers) · procedural SVG portraits (src/portrait) · procedural Web Audio (src/audio) · Playwright (scripts only). Hosted on Vercel; every push to `main` deploys to production.

## Folder map
```
src/engine/   pure-TS simulation (match, map, heuristics, events, rng): no React/DOM/Pixi
src/config/   game constants, weapons, models (prices/efforts), roster
src/agents/   prompt, act tool, client, LLM controller, cost, announcer, keys
src/store/    zustand store (useGame) + GameRunner (owns the live Match)
src/render/   Pixi island scene (print + signal layers, camera), chart bake, landmarks, palette, IslandView
src/portrait/ procedural manga-ink SVG portraits (baked to public/portraits by scripts/gen-portraits.ts)
src/audio/    procedural Web Audio: score, ambience, SFX, director
src/ui/       design-system components (all shown in /playground)
src/app/      routes (/ landing, /?play game, /paper, /playground, /og, api/archive), Game.tsx, DevConsole, globals.css tokens
src/archive/  session format (br-session), validator, local history (IndexedDB)
src/lab/      lab data layer (selectors, store, fixture)
src/i18n/     EN/ES dictionaries and t() helpers
supabase/     archive migrations
scripts/      balance, shots, perf, refusal-spike, ai-check, og, roster-doc, gen-portraits, portrait-sheet, audio-check, contrast
docs/         documentation (start at docs/README.md)
```

## Commands
```bash
npm run dev                         # localhost:3000; scripts expect `npm run dev -- -p 3100` (predev bundles the Web Workers; plain `npx next dev` skips it)
npm run build                       # typecheck + build; must pass before every push
npx tsx scripts/balance.ts --n 60   # bot balance: keep ≥90% single winner, median about 12:40 (15-minute match)
npx tsx scripts/shots.ts --only game --vp 1440x900   # screenshots into shots/ (gitignored)
npx tsx scripts/roster-doc.ts       # regenerate docs/ROSTER.md after roster changes
```

## Conventions
- English only. Desktop only (1440×900, 1920×1080). No tests or CI: `npm run build` is the gate.
- Read `node_modules/next/dist/docs/` before Next.js code (see AGENTS.md at the root); check https://platform.claude.com/docs before using an Anthropic API feature.
- Design tokens only (no raw hex in components); every new component and state goes in `/playground`. See docs/DESIGN.md.
- Every visible state change is an event (docs/EVENTS.md). Keep `src/engine/events.ts` and EVENTS.md in sync.
- All randomness goes through the seeded `Rng`; bot matches must stay deterministic per seed.
- Log non-obvious decisions in one line in docs/DECISIONS.md.
- Secrets: never commit keys (`.env*` is gitignored). Production has no model-provider key; the only server secrets are the archive env vars (docs/OPERATIONS.md). Scripts read `BR_SPIKE_KEY`; never read, set or print `ANTHROPIC_API_KEY`.
- Honest agent framing: no deception or jailbreak techniques in prompts; never sexualize any student; original text only (no novel quotes, no likenesses).

## The engine is off-limits for lab work
`src/engine/**`, `src/agents/**` and `src/config/{game,weapons,roster,models}.ts` stay off-limits, except for the changes LAB-SPEC names:
- the four additions in "Data the engine must record";
- running two islands in parallel, one Web Worker per battle;
- one model adapter per provider (Anthropic, OpenAI, Google, xAI).

Those changes go in their own tasks, keep the event stream backward compatible and update docs/EVENTS.md in the same commit. Everything else reads the event log (`runtime.runner.match.events` + `match.onEvent`) and the `useGame` store. Ownership and gaps: docs/PHASE-2-HANDOFF.md.

## Phase 2: the Lab
- Spec: docs/LAB-SPEC.md. UX: docs/ux/prototype.html.
- The prototype sets the structure, content and behaviour of each screen. When it disagrees with the spec, the spec wins. It is an MVP with sample data, not a pixel-perfect target: never copy its sample data into the app.
- A UI task is done only when a screenshot of the new route has been compared side by side with its prototype screen.
- No arrows (→ or ←) in any button or link.

## Working as a team
The Lab epic runs as a Claude Code agent team: one lead, one teammate per role (`.claude/agents/`), file ownership in `scripts/harness/ownership.json`, gates in `scripts/harness/hooks/`, one worktree per role under `.worktrees/` and one branch per task (`<role>/BRLAB-<n>`). Only the lead talks to Notion, merges and pushes. How it works and how to start a run: docs/TEAM.md.

## Docs
docs/README.md (index) · ARCHITECTURE · SYSTEM-SPEC · AGENTS (LLM agents) · EVENTS · DESIGN · ROSTER · OPERATIONS · PHASE-2-HANDOFF · LAB-SPEC · ux/prototype.html · TEAM · DECISIONS · RETRO · retro/TEAM-RETRO
