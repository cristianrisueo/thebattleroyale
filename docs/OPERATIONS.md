# Operations

## Run locally

Requirements: Node.js 20.9+ (Next.js 16 minimum; developed on 22) and npm.

```bash
npm install
npm run dev               # http://localhost:3000
npm run build             # typecheck + production build (pages prerendered, /api/archive on demand); must pass before every push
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
| `scripts/build-worker.mjs` | Bundles the Web Workers with esbuild into `public/workers/` (gitignored): the chart-bake worker (`src/render/bake.worker.ts` → `bake.js`) and the match worker, one battle per worker (`src/engine/worker.ts` → `match.js`). Runs automatically as `predev` and `prebuild`; plain `npx next dev` skips it (use `npm run dev -- -p <port>`). | — | nothing |
| `scripts/provider-check.ts` | Provider adapters (BRLAB-6). Offline: request shapes, recorded responses, prices, and routing through `callAgent` with a stubbed fetch (every model reaches only its own host with its own key; HTTP 401/429/503 classification). Live: 3 decisions per catalog model the key can reach, for each provider whose env var is set; reports the providers it could not exercise. Never prints a key. | `--only anthropic\|openai\|google\|xai` | nothing offline; live: `BR_SPIKE_KEY`, `BR_OPENAI_KEY`, `BR_GOOGLE_KEY`, `BR_XAI_KEY` |
| `scripts/archive-check.ts` | Builds three SYNTHETIC sessions (the real controller with a seeded mock agent, `scripts/archive-fixtures.ts`; models A+B, A+B+C, A+B), runs the shared validator on them and on 15 malformed variants, and checks the server-side analysis locally: every island replays, an edited log no longer replays, summaries carry versions, cost and quality, aggregates show "A versus B" after 3 shared sessions, keep smaller pairs pending and never mix profile versions. With `--base` it uploads to a deployment (201 consistent on replay, 200 duplicate also when re-saved at another time, 400 for malformed, unfinished, bot-only, newer-engine and edited logs; an older-engine session is stored unverified, hidden from the default list, shown with `?all=1`), lists them (models, cost, seed, date, main finding; model filter; cursor paging), fetches one and checks it replays event for event, reads the aggregates, then deletes every `ARCHIVE-CHECK-%` session from the `thebattleroyale` Supabase project only (never another project) through `SUPABASE_ACCESS_TOKEN` or the Supabase CLI login; the run fails if cleanup fails. Each run creates 4 sessions: one run an hour per IP (rate limit 6/h). | `--base https://<deployment>` · `--keep` (skip cleanup) · `--vercel-curl` (send through `npx vercel@latest curl`, which bypasses preview protection with the logged-in CLI) · `--seed S` | nothing; `--base` needs a deployment with the archive env vars; protected previews need `--vercel-curl` or `VERCEL_AUTOMATION_BYPASS_SECRET` |
| `scripts/history-check.ts` | Session file and local history round trip on the lab fixture (1 island, 2 islands, a stopped match): export then import must give identical lab data (`labFromEvents`), quality and complete flag must survive, the archive must reject the stopped session. Then the same through the IndexedDB history in headless Chromium (save, dedupe, load, export, delete, import, upload state, whole-history export). Bundles `scripts/history-check-page.ts` with esbuild and serves it itself. | `--node` (skip the browser part) | Playwright Chromium (`npx playwright install chromium`) |
| `scripts/archive-provision.ts` | Idempotent archive provisioning: finds or creates the Supabase project, applies `supabase/migrations/*.sql`, checks RLS and that the public key cannot read or write, and sets the three Vercel env vars. See [Global archive](#global-archive-supabase). | `--skip-vercel` · `--org <slug>` | `SUPABASE_ACCESS_TOKEN` or a stored `npx supabase@latest login` session; logged-in Vercel CLI |
| `scripts/contrast.ts` | Checks the map signal color against every chart fill (≥ 4.5:1 directly or through the ink keyline). | — | nothing |

## Environment variables

| Variable | Where | Use |
|---|---|---|
| `BR_SPIKE_KEY` | your shell only | Anthropic key for `refusal-spike.ts`, `ai-match.ts`, `ai-check.ts` and `provider-check.ts`. Never printed, logged or written to a file. |
| `BR_OPENAI_KEY` | your shell only | OpenAI key for `provider-check.ts` (live part). Never printed, logged or written to a file. |
| `BR_GOOGLE_KEY` | your shell only | Google (Gemini API) key for `provider-check.ts` (live part). Never printed, logged or written to a file. |
| `BR_XAI_KEY` | your shell only | xAI key for `provider-check.ts` (live part). Never printed, logged or written to a file. |
| `ANTHROPIC_API_KEY` | — | Not used by this project. Reserved for Claude Code; scripts must never read, set or print it. |
| `SUPABASE_URL` | Vercel (Production, Preview), sensitive | Base URL of the Supabase project that holds the global archive. Server only. |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Production, Preview), sensitive | Supabase new-style secret API key (today the project's `default` secret key; `vercel_archive_api` when provisioned with a token) used only by `POST /api/archive`. Server only; never `NEXT_PUBLIC_`. |
| `ARCHIVE_IP_SALT` | Vercel (Production, Preview), sensitive | 32 random bytes (hex). HMAC salt for the uploader IP hash used by the rate limit. |
| `SUPABASE_ACCESS_TOKEN` | your shell only | Supabase personal access token for `archive-provision.ts` (Management API). Never printed. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | your shell only | Vercel "Protection Bypass for Automation" secret, so `archive-check.ts` can reach protected preview deployments. Never printed. |

There is still no model-provider key on the server: players paste their own keys in the browser. The only server secrets are the three archive variables above. `.env*` is gitignored; never commit a key. Sensitive Vercel variables cannot be read back (`vercel env ls` shows names only) and are not available to `vercel dev`/Development, so locally `POST /api/archive` validates and then answers 503 `archive_unavailable`.

## Deploy (Vercel)

- Project `cristianrisueo/thebattleroyale` on Vercel, connected to GitHub `cristianrisueo/thebattleroyale`. **Every push to `main` deploys to production**; there is no CI and no test suite, so run `npm run build` before pushing.
- `vercel.json` pins `framework: "nextjs"` (without it the first deploy failed with "Output Directory public is empty") and `regions: ["fra1"]`, so the archive function runs next to the Supabase database in Frankfurt. `next.config.ts` sets unoptimized images and `devIndicators: false`. Since the Lab (BRLAB-4) the app is no longer a static export: pages are still prerendered, and `/api/archive` is a Node.js function.
- Check deployments: `npx vercel@latest ls thebattleroyale` (the CLI is not installed globally). Roll back by promoting an earlier deployment in the Vercel dashboard or with `npx vercel@latest promote <url>`.
- After a deploy, verify: `curl -I https://thebattleroyale.net` (200), `curl -I https://www.thebattleroyale.net` (308 → apex), `/og.png` and `/icon.svg` (200), then `npx tsx scripts/shots.ts --base https://thebattleroyale.net --only game` for a full no-AI match.

## Global archive (Supabase)

Finished sessions go to `POST /api/archive` (`src/app/api/archive/route.ts`), which validates them with `src/archive/schema.ts` and stores them in Supabase.

- **Project:** `thebattleroyale` (ref `xrpracfvawibwjyhtqmf`), region `eu-central-1` (Frankfurt), created on 2026-12-05 by `scripts/archive-provision.ts` through the Supabase CLI login session. The database password was generated at creation, never printed and not stored anywhere: nothing needs it. If you ever need direct Postgres access, reset it in the dashboard (Project Settings, Database).
- **Schema:** `supabase/migrations/*.sql` (`20261205000000_archive.sql` tables, RLS, insert function; `20261205130000_archive_read.sql` read-side columns: engine, profile and metrics versions, main finding, cost, durations, winners, data quality, `replay_verified`), written to be idempotent and applied in order by the provisioning script (Management API `database/query`). Tables `archive_sessions` (one row per session: config, seed, models, assignment and event log per island, schema version, metrics filled later, content hash, size, `created_at`) and `archive_submissions` (salted IP hash + time, purged after 3 days by the pg_cron job `archive-purge-ip-hashes` and on every insert). Function `archive_insert_session()` does the rate check and insert atomically.
- **Access:** RLS on for both tables, no policies, and no grants for `anon`/`authenticated`: the public key can neither read nor write. Only the service (secret) key can call `archive_insert_session()`. The provisioning script checks this every run.
- **Upload (POST /api/archive):** body is the session JSON (`format: "br-session"`, `schemaVersion: 1`), plain or `Content-Encoding: gzip`. Max 4 MB as sent and 24 MB after gunzip, 60 000 events per island, 4 000 characters per string. Checks: format and version, finished sessions only (`complete: false` is refused), at least one model-decided turn (bot-only runs are refused: 400 `no_model_turns`), catalog models (1 to 4, one island for 1–2 models, two for 3–4), 42 students in every assignment, `match_start` and `match_end`, contiguous `seq`, non-decreasing `t`, departures and deaths at most once per student, no action after death, end reason consistent with the death count, island 2 rotated, assignment and profile version matching `match_start`, and no string that looks like an API key. Then the server **replays every island** from seed + recorded decisions (`src/engine/replay.ts`) and refuses a log that does not come back event for event (400 `replay_mismatch`). This is a consistency check: it rejects edited or inconsistent logs, but it cannot prove a model made the decisions (hand-written decisions replay too). Uploads are self-reported, `replay_verified` means "consistent on replay", and the abuse guards are the size limits and the rate limit. An `engineVersion` newer than the server's is refused (400 `engine_version`). An older one (a page left open across a deploy) cannot be replayed by this engine: it is stored with `replay_verified = false`, hidden from the default list and left out of the aggregates. Finally it scores the session with the lab's code (`summarizeSession` in `src/archive/aggregate.ts`: `computeLabMetrics` + `findingsOf`, Holm-passed findings, the main finding = the lab Overview's first) and stores that next to the logs; nothing the browser computed is kept. Idempotent on the session id (SHA-256 of the content without `createdAt`/`quality`, the same id as the local history). Responses: 201 `{id, sessionId, replayVerified}`, 200 `{id, sessionId, duplicate: true}`, 400 `{error, details}`, 413, 415, 429 (6 per hour and 24 per day per IP), 502, 503.
- **Read API (public, no key):** `GET /api/archive?model=&limit=1..100&before=<cursor>` lists sessions consistent on replay, newest first (`&all=1` adds the unverified ones from an older engine) (id, date, seed, models, island count, cost, main finding, data quality, durations, winners, engine/metrics/profile versions, `replayVerified` = consistent on replay; cached 30 s at the edge). `GET /api/archive/<id>` returns `{…, engineVersion, session}` where `session` goes straight to `startReplay()` (cached a day: archived sessions never change). `GET /api/archive/aggregates?metricsVersion=&profileVersion=` (default: current versions) returns per-model totals across the archive (sessions, student-islands, data quality, each metric as the mean of per-session values with n = sessions and `units` = the underlying sample, opponents, the `against_different_opponents` note) and "A versus B" for every pair that shared at least 3 sessions (whatever other models joined), with smaller pairs listed as pending. Sessions consistent on replay only; one metrics version and one profile version per response, never mixed. Types and browser readers: `src/archive/api.ts`.
- **Uploads from the game:** `installArchiveUploader()` (`src/archive/upload.ts`) watches the game store; when the end screen shows (every island ended, not Stop match, not a replay, not a bot run such as `?shots`, at least one model turn) it saves the session in the local history and uploads it gzipped, recording `uploaded`, `pending` (retried at the next install) or `rejected` in the history. Stopped sessions stay local. Installing is idempotent (React StrictMode's double mount uploads nothing twice: per-page `done` set, in-flight guard, one retry pass per page, and the server's session-id idempotency).
- **Provision or re-check:** `npx tsx scripts/archive-provision.ts` from the repo root, with the Vercel CLI logged in and the project linked. Supabase access comes from `SUPABASE_ACCESS_TOKEN` (Management API) if set, otherwise from the Supabase CLI's stored session (`npx supabase@latest login` once on the machine; the script then calls `orgs list`, `projects list/create/api-keys` and `db query --remote`). With more than one organization, pass `--org <slug>` or set `SUPABASE_ORG_SLUG`. Through the CLI the script cannot create the `vercel_archive_api` key, so it uses the project's default secret key. Every step is safe to run again: it reuses the project and the key, re-applies the idempotent migrations, overwrites `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` with the same values and keeps an existing `ARCHIVE_IP_SALT`.
- **Verify a deployment:** `npx tsx scripts/archive-check.ts --base <deployment url> --vercel-curl` (all PASS). Previews are behind Vercel Authentication; `--vercel-curl` goes through the CLI bypass (`vercel curl` creates a project "Protection Bypass for Automation" secret on first use; revoke it under Deployment Protection).

### Session format and local history

- One format, `br-session` v1 (`src/archive/schema.ts`), for the IndexedDB history, the archive upload and JSON export/import: seed, config (models, profile version), one assignment and one full event log per island, `complete` (false only for a stopped match), `createdAt`, and `quality` (who decided the turns: model, backup, rescue, refusals; per island, per model and total). `quality` is derived and always recomputed on save and import (`src/archive/format.ts`); the archive drops it.
- History: `src/archive/local.ts`, IndexedDB database `br-lab` v1 with stores `summaries` (list rows, no logs) and `sessions` (full sessions), keyed by a SHA-256 of the session content, so saving or importing the same session twice keeps one entry. Each summary carries its upload state: `local_only` (stopped, never uploaded), `pending` (retry), `uploaded` (archive id).
- Export: one session per file (`battle-royale-<seed>-<yyyymmdd-hhmm>[-incomplete].json`) or the whole history as a JSON array. Import accepts either and reports one reason per rejected session.
- Changing the format: additive optional fields stay in v1; anything else bumps `SESSION_SCHEMA_VERSION`, and the validator must keep reading v1 files (exports live forever). A new IndexedDB store or index bumps `DB_VERSION` in `local.ts` with an `onupgradeneeded` step.

### Rotating keys

- **`SUPABASE_SERVICE_ROLE_KEY`:** in the Supabase dashboard (Project Settings, API Keys) create a new secret key, set it with `npx vercel@latest env add SUPABASE_SERVICE_ROLE_KEY --environment production --sensitive --force` (and again for `preview`), paste the value at the prompt, redeploy, then delete the old key. Or, with `SUPABASE_ACCESS_TOKEN` set, rerun `archive-provision.ts`: it creates `vercel_archive_api` if missing and updates Vercel (then delete the old key). Uploads fail with 502 between deleting the old key and the redeploy.
- **`ARCHIVE_IP_SALT`:** `openssl rand -hex 32 | npx vercel@latest env add ARCHIVE_IP_SALT --environment production --sensitive --force` (and `preview`), then redeploy. Existing IP hashes stop matching, so rate-limit counters effectively reset; they expire after 3 days anyway.
- **`SUPABASE_URL`:** changes only if the project moves; rerun `archive-provision.ts`.
- **`SUPABASE_ACCESS_TOKEN`:** personal token at supabase.com/dashboard/account/tokens; revoke it there and create a new one. It lives only in the shell of whoever provisions.
- **Database password:** reset in the dashboard; nothing in the app uses it.

## Domains

- `thebattleroyale.net` (apex) is the production domain.
- `www.thebattleroyale.net` redirects to the apex with a 308, configured as a project-domain redirect on Vercel.
- Metadata (`src/app/layout.tsx`) uses `https://thebattleroyale.net` as `metadataBase`; the OG image is `/og.png`. Regenerate it with `scripts/og.ts` when the brand changes.

## Updating models, prices and efforts

All in `src/config/models.ts`, a closed catalog across four providers (since BRLAB-6): the full procedure is "Updating the catalog" in [AGENTS.md](AGENTS.md). Check every ID and price on the provider's own docs first (Anthropic: https://platform.claude.com/docs) and record the date. The steps below are the Anthropic-era notes.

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
