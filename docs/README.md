# Documentation

Phase 1 as built, plus the spec for Phase 2. Start with ARCHITECTURE, then the page for the area you are changing.

- [ARCHITECTURE.md](ARCHITECTURE.md): modules, data flow (engine → store → UI/Pixi, browser → Anthropic), folder map, key design choices.
- [SYSTEM-SPEC.md](SYSTEM-SPEC.md): product scope, screens and states, the game rules exactly as implemented, out of scope.
- [AGENTS.md](AGENTS.md): LLM agent design: prompt, `act` tool, observation, scheduling, fallbacks, caching, cost, spend cap, announcer, M1 spike results.
- [EVENTS.md](EVENTS.md): the event stream contract: every event type and field.
- [DESIGN.md](DESIGN.md): visual language: tokens, type, spacing, motion, portraits, sound, the two map materials (print and signal), camera, attention rules, `/playground` components.
- [ROSTER.md](ROSTER.md): the 42 students, generated from `src/config/roster.ts`.
- [OPERATIONS.md](OPERATIONS.md): running locally, scripts, environment variables, Vercel deploy, domains, updating models and prices.
- [PHASE-2-HANDOFF.md](PHASE-2-HANDOFF.md): building the lab without touching the engine: data access, ownership, known gaps, suggested tasks.
- [LAB-SPEC.md](LAB-SPEC.md): Phase 2, the Lab epic: research questions, start form, two islands, metrics, lab screens, character file, Ask the lab, global archive, the paper page.
- [ux/prototype.html](ux/prototype.html): clickable UX prototype of every screen, with sample data. Open it in a browser; each screen has its own anchor: #landing, #paper, #setup, #opening, #game, #both, #lab, #file, #archive, #end.
- [TEAM.md](TEAM.md): how the Lab epic is built by a Claude Code agent team: roles, file ownership, worktrees and branches, Notion flow, gates, starting a run.
- [DECISIONS.md](DECISIONS.md): one line per non-obvious decision and why.
- [RETRO.md](RETRO.md): Phase 1 retro: milestones, refusal spike, balance tuning, polish passes, problems.
- [retro/TEAM-RETRO.md](retro/TEAM-RETRO.md): the Lab epic agent-team run: running log and retro.
