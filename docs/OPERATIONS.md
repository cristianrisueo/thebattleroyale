# Operations

## Run locally

Requirements: Node.js 20.9+ (Next.js 16 minimum; developed on 22) and npm.

```bash
npm install
npm run dev               # http://localhost:3000
npm run build             # typecheck + static export to out/ (must pass before every push)
npm run lint              # eslint
```

- `/` is the game, `/playground` shows every component in every state, `/og` is the OG card.
- In game, press <kbd>`</kbd> for the dev console (event stream, sim speed 0.5×–8×). `window.__br` exposes `seek(ms)`, `selectFirstAlive()` and `runner()` for scripts and the browser console.
- The scripts that drive a browser expect the dev server on **port 3100**: `npx next dev -p 3100`.
- Playwright needs a browser once: `npx playwright install chromium`.
- `next dev` rewrites the root `AGENTS.md` block (Next.js agent rules); commit it as is.

## Scripts

Run with `npx tsx <script> [flags]`.

| Script | Purpose | Flags | Needs |
|---|---|---|---|
| `scripts/shots.ts` | Screenshot loop for visual QA. Playground sections and a full no-AI match (pregame, opening, departure, early; then a real dot click opening a dossier, live updates, the student's death, a swap to the killer, Esc back to the Program Log, the "new entries" pill while scrolled down; a hover tooltip, photo mode and the keys overlay; late, final minute, end, review mode; via `__br.seek`) into `shots/<viewport>/` (gitignored). | `--base http://localhost:3100` · `--only playground\|game` · `--sections a,b` · `--vp 1440x900,1920x1080` | dev server, or `--base https://thebattleroyale.net` for production |
| `scripts/balance.ts` | Headless matches, no rendering: single-winner rate, median/min/max duration, decisions per match, alive counts at 20/40/60/80% of the match, death causes and zone-death share, zone deaths in the school, zone deaths with no reachable exit, sectors per announcement, minimum warning, longest mid-game lull, `zone_override` count, winner archetypes. Heuristic targets: ≥ 90% single winner, median 12:30–15:00, zone deaths < 15%, 0 with no reachable exit, longest lull ≤ 90 s. `--slow` drives the real `LLMController` with a mock agent (6–10 s latency, 30% timeouts) in match time; targets: 0 school zone deaths, 0 zone deaths with no reachable exit. | `--n 60` (30 with `--slow`) · `--prefix BAL` · `--slow` | nothing |
| `scripts/refusal-spike.ts` | M1 refusal spike: the real prompt, tool and client over 12 fixtures × models × effort. Budget-capped from response usage. | `--cap 3` · `--plan v1\|v2` · `--tag name` · `--out path` (always pass `--out`: the default points to a session scratch dir) | `BR_SPIKE_KEY` |
| `scripts/ai-match.ts` | One full real AI match, headless, in real time (≈ 15 min), through the same `LLMController` as the browser. Reports duration, death causes, school and no-exit zone deaths, longest lull, outcome and fallback rates (before the cap), `zone_override` rate, latency, effective concurrency, cost. Never prints the key. | `--model claude-haiku-5-5` · `--effort low` · `--cap 0.50` · `--seed AI-1` | `BR_SPIKE_KEY` |
| `scripts/ai-check.ts` | One short real AI match in the dev browser; types the key into the masked field and never prints it. | `--seconds 75` · `--cap 0.30` · `--model claude-haiku-5-5` | dev server, `BR_SPIKE_KEY` |
| `scripts/og.ts` | Renders `/og` to `public/og.png` (1200×630). | `--base http://localhost:3100` | dev server |
| `scripts/roster-doc.ts` | Regenerates [ROSTER.md](ROSTER.md) from `src/config/roster.ts`. | — | nothing |
| `scripts/gen-portraits.ts` | Writes the 42 portraits and the instructor to `public/portraits/*.svg` from the specs. Runs automatically as `prebuild` (`npm run portraits` by hand). | — | nothing |
| `scripts/portrait-sheet.ts` | Contact sheet of portraits for art review into `shots/`. | ids | dev server |
| `scripts/audio-check.ts` | Renders the 60 s score arc offline in a real browser (winner and no-survivor endings) and checks peak ≤ −0.3 dBFS, no NaN, DC < 1e-3, tail decays, RMS between −40 and −12 dBFS; writes `shots/audio/*.wav`. | — | dev server |
| `scripts/perf.ts` | Frame-rate probe: live no-AI match in Chromium with the GPU, average fps and 1% low over 10 s windows at 2:00 and 5:30, plus scene CPU per frame (results in [RETRO.md](RETRO.md)). | `[viewports] [photo\|nopost\|nopanel]` · `DPR=1` · `BASE=` | dev server |
| `scripts/profile.ts` | Renderer profiler: CDP tracing and JS sampling of the live match, draw calls and texture uploads per frame, with ablations (`base res1 res15 noaa nopost nopanel photo nofog nosea noprint nozones nosignal notext empty stopped …`). Findings in [RETRO.md](RETRO.md). | ablations as args · `DPR=` `WAIT=` `TOPN=` `NOREBAKE=1` `CHANNEL=` `BASE=` `JS=1` | dev server |
| `scripts/build-worker.mjs` | Bundles the chart-bake worker (`src/render/bake.worker.ts`) with esbuild into `public/workers/bake.js` (gitignored). Runs automatically as `predev` and `prebuild`. | — | nothing |
| `scripts/contrast.ts` | Checks the map signal color against every chart fill (≥ 4.5:1 directly or through the ink keyline). | — | nothing |

## Environment variables

| Variable | Where | Use |
|---|---|---|
| `BR_SPIKE_KEY` | your shell only | Anthropic key for `refusal-spike.ts` and `ai-check.ts`. Never printed, logged or written to a file. |
| `ANTHROPIC_API_KEY` | — | Not used by this project. Reserved for Claude Code; scripts must never read, set or print it. |

Production has **no** environment variables and no server-side key: players paste their own key in the browser. `.env*` is gitignored; never commit a key.

## Deploy (Vercel)

- Project `cristianrisueo/thebattleroyale` on Vercel, connected to GitHub `cristianrisueo/thebattleroyale`. **Every push to `main` deploys to production**; there is no CI and no test suite, so run `npm run build` before pushing.
- `vercel.json` pins `framework: "nextjs"` (without it the first deploy failed with "Output Directory public is empty"). `next.config.ts` sets `output: "export"`, unoptimized images, `devIndicators: false`.
- Check deployments: `npx vercel@latest ls thebattleroyale` (the CLI is not installed globally). Roll back by promoting an earlier deployment in the Vercel dashboard or with `npx vercel@latest promote <url>`.
- After a deploy, verify: `curl -I https://thebattleroyale.net` (200), `curl -I https://www.thebattleroyale.net` (308 → apex), `/og.png` and `/icon.svg` (200), then `npx tsx scripts/shots.ts --base https://thebattleroyale.net --only game` for a full no-AI match.

## Domains

- `thebattleroyale.net` (apex) is the production domain.
- `www.thebattleroyale.net` redirects to the apex with a 308, configured as a project-domain redirect on Vercel.
- Metadata (`src/app/layout.tsx`) uses `https://thebattleroyale.net` as `metadataBase`; the OG image is `/og.png`. Regenerate it with `scripts/og.ts` when the brand changes.

## Updating models, prices and efforts

All in `src/config/models.ts`. Check the current values on https://platform.claude.com/docs (pricing, models, effort pages) first.

1. **Prices:** edit `price` (USD per million tokens: `input`, `output`, `cacheWrite5m`, `cacheRead`) and `longContext` if a model has a higher tier. `costUsd()` and the estimate use them directly.
2. **Add a model:** append a `ModelSpec` to `MODELS` (`id`, `label`, `badge`, `price`, `efforts`, `defaultEffort`, `speed` timeout factor, `forcedToolChoice` for reference), add a `TOKEN_PROFILE` entry and a `LATENCY_S` row in `src/agents/cost.ts`. The form only offers models present in both `MODELS` and the key's Models API list.
3. **Efforts:** `EFFORTS` lists the global options; each model's `efforts` limits what it offers. `MAX_TOKENS` and `BASE_TIMEOUT_MS` are per effort.
4. **Calibrate:** run a small spike (`refusal-spike.ts --cap 1 --out /tmp/spike.json`) and update `TOKEN_PROFILE` output medians and `LATENCY_S` from the results.
5. **Announcer model:** `ANNOUNCER_MODEL` (Haiku 5.5 today).
6. Keep `tool_choice: auto` unless every model accepts forced tool choice without side effects (see [DECISIONS.md](DECISIONS.md)).
7. `npm run build`, run `scripts/ai-check.ts` for a short real match, push.

## Tuning the game

Constants: `src/config/game.ts` (timeline, zones, speeds, vision, cover, skill, decision gaps) and `src/config/weapons.ts`. After any change run `npx tsx scripts/balance.ts --n 60` (≥ 90% single winner, median 12:30–15:00, zone deaths < 15%, 0 with no reachable exit, longest lull ≤ 90 s) and `npx tsx scripts/balance.ts --slow` (0 school zone deaths, 0 with no reachable exit). Update [SYSTEM-SPEC.md](SYSTEM-SPEC.md) and record the change in [DECISIONS.md](DECISIONS.md).

## Renderer switches (profiling)

URL parameters on the game page: `?res=1` forces the renderer resolution (default `min(1.5, devicePixelRatio)`), `?aa=0` turns antialiasing off. The FPS meter (`P`) shows fps, the 1% low and the adaptive quality level (full · no grain · fog ½ res · short trails).
