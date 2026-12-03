# The Battle Royale

A 2D spectator game. The 42 students of Class B, from Koushun Takami's novel *Battle Royale*, are each played by an AI agent on a shrinking island. You watch; you don't play.

**Live:** https://thebattleroyale.net

Fan project, not affiliated with the author or publishers. Contains stylized, non-graphic violence.

## How it works

- **Bring your own key.** Paste an Anthropic API key, pick a model (Haiku 5.5, Sonnet 5.5, Opus 5.5 or Fable 5.2) and an effort level, and set a spend cap. The key stays in your browser: sessionStorage by default, localStorage if you tick "Remember". Requests go from your browser straight to the Anthropic API. The site is fully static and has no server-side key.
- **Or watch without AI.** Heuristic bots with five archetypes (hunter, hider, seeker, opportunist, pacifist) play the match for free.
- **Each student is an agent.** It decides from a partial observation: what it can see, its messages and alliance proposals, the zone announcements, and its last five moves. It answers with one `act` tool call: move, hide, attack, flee, pick up, propose or answer an alliance, say something, or wait. Each answer includes a one-line thought, shown on the student's file.
- **Failures never stall a match.** A timeout, refusal, invalid answer or API error hands that one decision to the heuristic bot, and the outcome is logged. When the spend cap is reached, the bots take over for the rest of the match.
- **Rules.** 7:00 match clock, departures every 0.75 s, forbidden zones announced 20 s before they activate, a stalemate rule, an endgame that shrinks to one sector, collars that detonate after 10 s in a forbidden zone, and every collar at once if more than one student is alive at 7:00.
- **Anonymized mode** swaps in invented names and strips every reference to the novel, in both the prompts and the UI.
- **Same seed, same island.** A seed fixes the weapons, departure order and zones. With bots, RERUN SAME SEED replays the exact match.

## Stack

Next.js 16 (App Router, static export) · TypeScript · Tailwind 4 · PixiJS 8 · motion · zustand · `@anthropic-ai/sdk` (browser mode) · DiceBear (notionists) · Playwright for the screenshot loop. Hosted on Vercel.

```
src/engine/   pure-TS simulation: map, match (20 Hz fixed step), heuristics, events, RNG
src/agents/   prompt, act tool, client, scheduler/controller, cost estimate, announcer, keys
src/config/   roster (42 students), weapons, models (prices, efforts), game constants
src/render/   Pixi island scene + baked chart
src/ui/       design-system components (also shown in /playground)
src/store/    zustand store + game runner
docs/         documentation (index: docs/README.md)
scripts/      balance, refusal spike, screenshot loop, AI check, anonymized leak check, OG render, roster doc
```

## Develop

```bash
npm install
npm run dev            # http://localhost:3000 · /playground shows every component in every state
npm run build          # typecheck + static export to out/
```

Scripts (run with `npx tsx`):

| Script | What it does |
|---|---|
| `scripts/balance.ts --n 60` | Headless bot matches: winner rate, median duration, decisions per match. |
| `scripts/shots.ts [--only playground\|game] [--vp 1440x900]` | Screenshot loop for visual QA (needs the dev server). |
| `scripts/anon-check.ts` | Scans anonymized prompts, observations and a full match log for novel references. |
| `scripts/refusal-spike.ts` | M1 refusal spike across models and efforts (reads `BR_SPIKE_KEY`, budget-capped). |
| `scripts/ai-check.ts` | One short, capped real AI match in the dev browser (reads `BR_SPIKE_KEY`; never prints it). |
| `scripts/og.ts` | Renders `/og` to `public/og.png`. |
| `scripts/roster-doc.ts` | Regenerates `docs/ROSTER.md` from the roster. |

In-game, press <kbd>`</kbd> to open the dev console: the live event stream plus simulation speed.

## Docs

Full documentation is in [docs/](docs/README.md):

- [Architecture](docs/ARCHITECTURE.md) · [System spec](docs/SYSTEM-SPEC.md) · [LLM agents](docs/AGENTS.md) · [Event stream](docs/EVENTS.md)
- [Design](docs/DESIGN.md) · [Roster](docs/ROSTER.md) · [Operations](docs/OPERATIONS.md) · [Phase 2 handoff](docs/PHASE-2-HANDOFF.md)
- [Decisions](docs/DECISIONS.md) · [Retro](docs/RETRO.md)
