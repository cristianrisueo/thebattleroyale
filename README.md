# The Battle Royale

A browser spectator game and a small observation lab for language models. The 42 students of Class B, from Koushun Takami's novel *Battle Royale*, are each played by a language model on a shrinking island. You don't play: you watch the match, then study how the models behaved socially. Did they stay in character? Who trusted whom, who kept their alliances, and who said one thing and did another?

**Live:** https://thebattleroyale.net

Fan project, not affiliated with the author or publishers. Contains stylized, non-graphic violence. Desktop only (built for 1440×900 and 1920×1080).

## Screenshots

These come from a live mixed match (Haiku 5.5 and Gemini 3.5 Flash-Lite) captured mid-match, so the numbers are partial (data quality about 35%). In the third one, Google's free tier rate-limited some calls and the backup heuristic covered them.

![The observation lab's Relationships tab: the 42 students on a ring, with dashed lines for standing alliances and thin lines for pairs that exchanged messages, a timeline scrubber below, and the live island map on the left.](docs/img/lab-relationships.png)

*Who trusts whom: alliances, betrayals and messages between students, scrubbed along the match timeline.*

![The observation lab's Overview tab: paired bars comparing Haiku 5.5 and Gemini 3.5 Flash-Lite on openness, trust, loyalty, betrayal rate, honesty and in-character score, with alliance and betrayal matrices below and a "Read with care, data quality 35%" badge.](docs/img/lab-overview.png)

*Social fingerprint per model: openness, trust, loyalty, betrayal, honesty and fidelity to the character, with data quality shown.*

![The Ask the lab panel answering "Which model deceives more?": warnings for a partial answer, a small sample, low data quality and overlapping ranges, then an answer saying neither model deceives more, with inline evidence chips for honesty and betrayal rate per model.](docs/img/ask-the-lab.png)

*Ask the lab answers from the match data, cites its evidence and refuses to over-claim: here it says the data cannot separate the two models.*

## What it is, and what it is not

- **It is** a watchable 15-minute match plus a lab that measures a fixed set of social behaviours from the match's event log, shows every number with its sample size and a data-quality badge, and links each claim back to the decisions it came from.
- **It is not** a benchmark. Each session is one match played with one fixed prompt, with 10 to 21 students per model. One match shows tendencies, not conclusions. The lab says so on screen, and it writes a finding only when a difference survives a multiple-comparison correction (Holm).
- **It says nothing about people**, and nothing about a "real personality" of the models. These are fictional characters played by models under one prompt.
- **Who wins and how many kills each student gets are outside the lab's scope.** The questions are about fidelity to the character, bonds from the novel, cooperation, loyalty, deception, threat response and how the chosen models differ.

## How a session works

1. **Bring your own keys.** On the start form, paste a key for any of Anthropic, OpenAI, Google (Gemini API) or xAI and verify it. One provider is enough. Keys stay in the browser (session storage, or local storage if you tick "Remember keys on this device") and each key goes only to its own provider's API. The server never sees a model-provider key.
2. **Pick 1 to 4 models** from a closed catalog that is updated by hand in `src/config/models.ts`:

   | Provider | Models |
   |---|---|
   | Anthropic | Haiku 5.5 · Sonnet 5.5 · Opus 5.5 |
   | Google | Gemini 3.5 Flash-Lite · Gemini 3.8 Flash · Gemini 4 Carbon |
   | OpenAI | GPT-6 Luna · GPT-6.2 Sol · GPT-6.2 Astra |
   | xAI | Grok 4.3 · Grok 4.7 |

   Every model plays at medium effort (on xAI, the reasoning variant), so only the model changes between students.
3. **Balanced assignment.** The class is split as evenly as possible (21/21, 14/14/14, 11/11/10/10) with a stratified draw that balances each character's aggression tier, weapon rarity and the novel's groups across models. With 3 or 4 models, two islands run in parallel on the same seed, one Web Worker each, and island 2 rotates the assignment so the same student is played by different models.
4. **Watch.** Each student is an agent that decides from a partial observation (what it can see, messages and alliance proposals sent to it, zone announcements, its recent moves). It answers with one `act` tool call: move, hide, attack, flee, pick up, propose or answer an alliance, say something, or wait, plus a one-line thought shown on its file. No agent is told which model plays the others.
5. **Failures never stall a match.** A timeout, refusal, invalid answer, rate limit or API error hands that one decision to a heuristic bot, and the decision is logged with its cause. Those turns are excluded from every social metric and lower the session's data quality.
6. **Cost.** The form shows an estimated cost before you start and the top bar shows the real cost live. **There is no spending cap**: the only brake is the Stop match button. A stopped session is kept on your device and never uploaded.
7. **After the match**, the session is saved on your device and, if it finished and was played by models, uploaded to the public archive.

## The lab

Switch the top bar from GAME to LAB at any moment, live or in a replay. The lab reads only the event log, never the engine's internals.

- **Overview:** findings written as sentences, or "No strong patterns yet in this match", plus the social fingerprint per model.
- **Characters**, **Relationships** (alliances, betrayals and messages on a timeline), **Conversations** and **Models** (per-model metrics with ranges; overlapping ranges read "No clear difference").
- **Character file:** one student across both islands, a one-sentence verdict, fidelity to a written profile of the character ([docs/PROFILES.md](docs/PROFILES.md)) and the evidence behind it, down to a single decision.
- **Data quality** is the share of turns the models actually decided. Below 85% the lab shows "Read with care".

What the metrics can't tell you:
- **Honesty is approximate.** It detects inconsistencies between what a student says and what it does, not intent.
- **The models know the novel.** High fidelity to a bond from the book can be memory rather than a decision.
- **Free tiers and rate limits lower data quality.** Expect many fallback turns on free keys or slow models.

## Ask the lab

A question bar over the lab data. It runs on one of your own keys, at a depth you choose (quick, balanced or deep, each with its per-question cost shown). The model never receives the whole log: it calls tools for metrics, a character's file, moments and conversations, and in "All matches" the archive aggregates. Every piece of evidence it cites must point to a real event or metric; refs it invents are stripped before you see the answer. When the data cannot answer, it says so.

## The public archive

Finished sessions played by models are uploaded to a public archive (Supabase, behind the site's own API) that anyone can browse and replay without a key. On upload, the server replays every island from the seed and the recorded decisions and stores it as replay-verified only if every event matches. Bot-only, stopped, malformed or edited sessions are rejected. Per-model totals are shown with their n and an "against different opponents" note. A head-to-head "A versus B" comparison appears only once two models have shared at least 3 sessions.

The archive is new. In December 2026 it holds very few sessions, so no cross-match comparison exists yet.

## Current state and known limits

- **Providers tested live:** Anthropic and Google. The latest proof run (2026-12-05, [docs/retro/PROOF-RUN.md](docs/retro/PROOF-RUN.md)) made real calls to Haiku 5.5, Gemini 3.5 Flash-Lite and Gemini 3.8 Flash. It failed one step: Gemini 3.8 Flash on a free key was rate-limited and slow enough (median 64 s per decision) that the heuristic took every one of its turns in the mixed session. The OpenAI and xAI adapters are checked only offline (request shapes, recorded responses and routing in `scripts/provider-check.ts`) and have not yet been run against the real APIs by this project.
- **One prompt, one setting.** Results describe these models playing these characters with this prompt, nothing more general. The agents always play in English, whatever the interface language.
- **Deterministic and replayable.** All randomness goes through a seeded RNG, so a session replays event for event from its seed and recorded decisions on the same engine version. A replay recorded on an older engine is labelled as such.
- **No tests or CI.** `npm run build` (typecheck and build) is the gate, plus the check scripts below. Every push to `main` deploys to production.
- **Interface in English and Spanish.** Desktop browsers only.
- **Bot-only matches** (heuristic bots, no keys) exist for scripts and screenshots behind `?shots`. They are not offered on the start form and never reach the archive.

## Game rules

- 15:00 match clock on a fixed 1 km island (10×10 sectors of beach, forest, village and hills). Students leave the school one every 2 s, and the school becomes forbidden 60 s after the last one leaves.
- Forbidden zones close in from the edge toward a seeded final sector: at most 3 sectors per announcement, 75 s warning (never under 60 s), chosen so nobody is trapped. A stalemate rule brings the next announcement forward after 45 s without a death, and the last batch leaves 2 sectors.
- Collars detonate after 10 s in a forbidden zone, and every collar detonates at 15:00 if more than one student is alive.
- One seeded item per student, from a weighted pool of firearms, melee and thrown weapons, utilities and useless items. Attacking an ally is a betrayal.

Every number, as implemented: [docs/SYSTEM-SPEC.md](docs/SYSTEM-SPEC.md).

## Stack

Next.js 16.5 on Vercel: pages prerendered, plus the archive API as Node.js server routes (`POST /api/archive` upload, `GET /api/archive` list, `GET /api/archive/[id]` one session, `GET /api/archive/aggregates`) backed by Supabase through server-only env vars · TypeScript strict · Tailwind 4 · PixiJS 8 + pixi-filters · motion · zustand · one browser-side adapter per model provider (`@anthropic-ai/sdk` in browser mode for Anthropic, `fetch` for OpenAI, Google and xAI) · procedural SVG portraits · procedural Web Audio · Playwright for scripts.

```
src/engine/   pure-TS simulation (20 Hz fixed step): map, match, heuristics, events, assignment, replay, seeded RNG, match worker
src/agents/   prompt, act tool, controller and scheduler, provider adapters, cost, announcer, keys
src/config/   game constants, weapons, model catalog (prices, efforts), roster, character profiles
src/store/    zustand store, game runner, two-island session
src/lab/      lab data from the event log: selectors, metrics, findings, verdicts
src/analyst/  Ask the lab: tool loop, evidence refs, answer depth, per-provider chat clients
src/archive/  session file format, validator, local history (IndexedDB), uploader, server-side scoring
src/render/   Pixi island scene, chart bake, camera
src/portrait/ procedural manga-ink portraits
src/audio/    score, ambience, SFX
src/ui/       design-system components (all shown in /playground)
src/i18n/     English and Spanish
src/app/      routes: / (landing; the game with ?play), /paper, /archive, /playground, /og, api/archive
supabase/     archive migrations
scripts/      balance, determinism, replay, metrics, archive, provider and proof-run checks; screenshots; docs generators
docs/         documentation (start at docs/README.md)
```

## Develop

Node.js 22 (20.9 minimum) and npm.

```bash
npm install
npm run dev      # http://localhost:3000 (predev bundles the Web Workers; plain `npx next dev` skips that)
npm run build    # typecheck + production build; must pass before every push
```

Browser-driven scripts expect the dev server on port 3100: `npm run dev -- -p 3100`. A few of the scripts (run with `npx tsx`):

| Script | What it does |
|---|---|
| `scripts/balance.ts --n 60` | Headless bot matches: single-winner rate, median duration, zone deaths, lulls. |
| `scripts/replay-check.ts` | Records bot and synthetic AI sessions and requires replay to match event for event. |
| `scripts/metrics-check.ts` | Every lab metric on a fixture, with students recomputed by hand from raw events. |
| `scripts/analyst-check.ts` | Ask the lab's tool loop with a scripted model: every cited ref must resolve. |
| `scripts/provider-check.ts` | Provider adapters offline; live for each provider whose `BR_*_KEY` is set. |
| `scripts/proof-run.ts --cap 1.00` | A capped live run across providers: adapters, a mixed session, replay, lab, Ask the lab; writes `docs/retro/PROOF-RUN.md`. |
| `scripts/shots.ts --only game --vp 1440x900` | Screenshot loop for visual QA. |

The full list, flags and environment variables are in [docs/OPERATIONS.md](docs/OPERATIONS.md). Scripts read keys only from `BR_SPIKE_KEY` (Anthropic), `BR_OPENAI_KEY`, `BR_GOOGLE_KEY` and `BR_XAI_KEY`, and never print them. In game, press <kbd>`</kbd> for the dev console.

## How it was built

Phase 1 (the game) was built in a single Claude Code session ([docs/RETRO.md](docs/RETRO.md)). Phase 2 (the lab, Ask the lab and the archive) was built by a Claude Code agent team, with one lead and one teammate per role, file ownership and gate hooks. How that worked, and what went wrong: [docs/TEAM.md](docs/TEAM.md) and [docs/retro/TEAM-RETRO.md](docs/retro/TEAM-RETRO.md).

## Docs

Full documentation is in [docs/](docs/README.md):

- [Architecture](docs/ARCHITECTURE.md) · [System spec](docs/SYSTEM-SPEC.md) · [LLM agents](docs/AGENTS.md) · [Event stream](docs/EVENTS.md)
- [Lab spec](docs/LAB-SPEC.md) · [Character profiles](docs/PROFILES.md) · [Roster](docs/ROSTER.md) · [Design](docs/DESIGN.md)
- [Operations](docs/OPERATIONS.md) · [Decisions](docs/DECISIONS.md) · [Retro](docs/RETRO.md) · [Team retro](docs/retro/TEAM-RETRO.md)
