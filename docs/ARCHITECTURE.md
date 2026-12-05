# Architecture

A fully static Next.js site. The browser runs the whole game: the simulation, the rendering and, in AI mode, the calls to the Anthropic API with the player's own key. There is no backend, no API route and no server-side key.

## Modules

| Module | Path | Responsibility | Depends on |
|---|---|---|---|
| Config | `src/config/` | Tuning constants (`game.ts`), weapon pool (`weapons.ts`), model catalogue, prices, timeouts and token profile (`models.ts`), the 42-student roster and name resolution (`roster.ts`). | nothing |
| Engine | `src/engine/` | Pure TypeScript simulation. No React, DOM or Pixi. `match.ts` (20 Hz fixed-step match, observations, decision execution, combat, zones, collars, end), `map.ts` (fixed island layout + noise fields), `heuristics.ts` (bot controller), `events.ts` (event types), `rng.ts` (seeded PRNG), `thoughts.ts` (canned bot thoughts), `types.ts`. | config |
| Agents | `src/agents/` | Everything LLM: prompt building (`prompt.ts`), the `act` tool and validator (`tool.ts`), one agent call (`client.ts`), the scheduler/controller (`controller.ts`), cost estimate (`cost.ts`), PA announcer (`announcer.ts`), key storage and verification (`keys.ts`). | engine, config, `@anthropic-ai/sdk` |
| Store | `src/store/` | `ui.ts`: view-only UI state (`useUi`: cross-highlight hover, photo mode, keys overlay, camera status, FPS meter). `game.ts`: the zustand store `useGame` and `GameRunner`, which owns the live `Match`, runs the real-time loop, turns events into toasts, banner text and Pixi effects, and publishes view snapshots. `log.ts`: `MatchLog`, which derives the Program Log entries, per-student activity and per-student AI stats incrementally from events. `view.ts`: plain view-model types. | engine, config, render types |
| Render | `src/render/` | PixiJS v8 island. `scene.ts` (`IslandScene`, imperative, framework-free: print and signal layers, camera, effects), `chart.ts` (bakes the printed chart to a canvas, sync or time-sliced), `landmarks.ts` (named places derived from the fixed island), `palette.ts` (canvas mirror of the design tokens, motion tokens, layer order), `IslandView.tsx` (React wrapper: sheet frame, gutters, legend, compass, scale bar, readout, post layer, boot sequence, wheel/drag/keys, picking). | engine/map, config |
| Portrait | `src/portrait/` | Procedural manga-ink SVG portraits from specs (`render.ts`, `geom.ts`); baked to `public/portraits/` by `scripts/gen-portraits.ts`. | config |
| Audio | `src/audio/` | Procedural Web Audio: `core.ts` (mixer, buses, reverbs, noise), `sfx.ts`, `ambience.ts`, `score.ts` (seven music states), `engine.ts` (context, settings, unlock), `director.ts` (store and events → sound), `offline.ts` (offline render and measurement). | store (director only) |
| UI | `src/ui/` | React components of the design system: top bar, config panel, right sheet (Program Log, student dossier, file-swap container, clickable name/sector segments), toasts and PA banner, end screen, opening sequence, ID cards, sound controls, primitives, icons, mock data for `/playground`. | store/view types, config |
| App | `src/app/` | Routes: `/` (`page.tsx` → `Game.tsx`), `/playground`, `/og`. `Game.tsx` composes screens and wires the AI match (`beginAI`). `DevConsole.tsx` is the backtick console. `layout.tsx` holds fonts and metadata. | everything above |
| Scripts | `scripts/` | Node-side tools run with `npx tsx`: balance runs, screenshot loop, refusal spike, AI check, OG render, roster doc. | engine, agents, Playwright |

Dependency direction is one-way: `config ← engine ← agents/store ← render/ui ← app`. The engine never imports from agents, store, render or UI.

## Data flow

```mermaid
flowchart LR
  subgraph Browser
    direction LR
    CFG[SetupScreen<br/>keys per provider · 1–4 models] -->|startSession| RUN
    subgraph Engine["engine (pure TS)"]
      M[Match<br/>20 Hz fixed step]
    end
    RUN[GameRunner<br/>rAF loop] -->|advance dt × speed| M
    M -->|onEvent| RUN
    M -->|DecisionRequest| CTRL{Controller}
    CTRL -->|HeuristicController<br/>sync| M
    CTRL -->|LLMController<br/>async, adaptive concurrency 8| SDK[Anthropic SDK<br/>browser mode]
    SDK -->|act tool call| CTRL
    CTRL -->|applyDecision| M
    RUN -->|snapshot ~10/s| ST[(zustand useGame)]
    RUN -->|toasts · banner · eventTail · logVersion| ST
    M -->|onEvent| LOG[MatchLog<br/>log entries · activity · AI stats]
    LOG --> UI
    ST --> UI[React UI<br/>TopBar · Feed · EndScreen<br/>RightPanel: ProgramLog · Dossier]
    RUN -->|sceneState every frame| PX[IslandScene<br/>PixiJS]
    RUN -->|effects: tracer · melee · pulse …| PX
    RUN -->|announcement| ANN[announcer<br/>Haiku rewrite + fact check]
    ANN --> SDK
  end
  SDK -->|HTTPS, player's key| API[(api.anthropic.com)]
```

1. **Start.** The pre-game form builds a `MatchSettings`. `startMatch(settings, controller?)` creates a `GameRunner`, which creates a `Match` and attaches a controller (heuristic by default; `LLMController` in AI mode via `beginAI` in `src/app/Game.tsx`). The opening memo plays, then `runner.start()` begins the loop.
2. **Simulation.** Each animation frame, `GameRunner` calls `match.advance(dt × speed)`. The match runs fixed 50 ms ticks: schedule → departures → movement → vision (every 4 ticks) → combat → collars → stalemate → decision pump → end check.
3. **Decisions.** When a student needs a decision, the match builds an `Observation` and calls `controller.request(match, req)`. The controller eventually calls `match.applyDecision(id, act, meta)`. The heuristic controller answers synchronously; the LLM controller queues, calls the API and answers when the reply arrives (or falls back). The match keeps running meanwhile; the student keeps its current intent.
4. **Events.** Every visible state change is emitted as a typed event ([EVENTS.md](EVENTS.md)) to `match.events` (full log) and to listeners. `GameRunner.onEvent` turns events into Pixi effects, toasts, the PA banner, stats and the store's `eventTail` (last ~300–400 events), and feeds `runner.log` (`MatchLog`), whose `version` is mirrored to `useGame.logVersion` for the Program Log and dossiers.
5. **Views.** Every ~100 ms the runner writes `students`, `hud` and `zones` snapshots to the store; React renders from the store. Pixi pulls `runner.sceneState(selectedId)` every frame through `IslandView`'s `getState` callback, so the map is smooth without React re-renders.
6. **Anthropic.** All calls go from the browser straight to `api.anthropic.com` through `@anthropic-ai/sdk` (`dangerouslyAllowBrowser: true`, `maxRetries: 0`). The key lives in sessionStorage (or localStorage when "Remember" is ticked) and in memory for RERUN.

## Folder map

```
src/
  app/        routes (/, /playground, /og), Game.tsx, RightPanel.tsx, DevConsole.tsx, layout, globals.css (design tokens), icon.svg
  config/     game.ts · weapons.ts · models.ts · roster.ts
  engine/     match.ts · map.ts · heuristics.ts · events.ts · rng.ts · thoughts.ts · types.ts
  agents/     prompt.ts · tool.ts · client.ts · controller.ts · cost.ts · announcer.ts · keys.ts
  store/      game.ts (useGame, GameRunner, runtime, startMatch) · log.ts (MatchLog) · view.ts (view models) · ui.ts (useUi)
  render/     scene.ts (IslandScene) · chart.ts (chart bake) · landmarks.ts · palette.ts · IslandView.tsx
  portrait/   render.ts · geom.ts (procedural SVG portraits)
  audio/      core · sfx · ambience · score · engine · director · offline
  ui/         TopBar · setup/SetupScreen · RightSheet · ProgramLog · Dossier · Segs · Feed · EndScreen · Opening · IdCard · SoundControls · primitives · icons · useTypewriter · mock
scripts/      balance · shots · refusal-spike · ai-check · og · roster-doc · gen-portraits · portrait-sheet · audio-check · contrast
public/       og.png · portraits/ (generated SVGs)
docs/         this documentation
```

## Key design choices

- **Static export, bring your own key.** `output: "export"` guarantees there is no server code to hold a key. Cost and rate limits belong to the player's account.
- **Pure engine behind a controller interface.** The engine only asks for decisions and validates and executes them. Heuristic bots, LLM agents, the refusal spike and headless balance runs all use the same `Match` and `Observation`.
- **Deterministic seeds.** Two PRNG streams per seed: `engine:<seed>` (weapons, departure order, zones, combat rolls) and `bots:<seed>` (heuristic choices). A no-AI match replays exactly; an AI match on the same seed keeps identical weapons, departure order and zone plan. Same seed → same event-log hash (verified in M3).
- **Fixed island.** The 10×10 layout is hand-authored and the same for every seed; a continuous noise field gives the coastline and terrain borders. The engine (`isWalkable`, `terrainAt`) and the chart bake use the same functions, so what is drawn is what is walkable.
- **Events as the contract.** Everything a spectator can see is an event. The UI, end-screen stats, dev console and the Phase 2 lab read events; nothing reads engine internals except the runner.
- **Mutable match outside React.** The `Match` is a plain mutable object in module scope (`runtime.runner`). React gets throttled immutable snapshots; Pixi pulls state per frame. This keeps 42 agents at 20 Hz off React's render path.
- **One decision in flight per student.** The engine never asks a student twice while a decision is pending. This is the backpressure for the LLM scheduler, so there is no queue-wait timeout.
- **Fallback, never stall.** Every failed LLM decision (timeout, refusal, invalid, error) is decided by the heuristic for that student and logged with its outcome.

Decision log with the reasoning: [DECISIONS.md](DECISIONS.md).
