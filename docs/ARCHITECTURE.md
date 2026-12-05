# Architecture

A Next.js site whose pages are prerendered. The browser runs the whole game: the simulation, the rendering and, in AI mode, the model calls with the player's own keys (one adapter per provider: Anthropic, OpenAI, Google, xAI). The only server code is the public archive API (`/api/archive`, Supabase through server-only env vars). No model-provider key ever reaches the server.

## Modules

| Module | Path | Responsibility | Depends on |
|---|---|---|---|
| Config | `src/config/` | Tuning constants (`game.ts`), weapon pool (`weapons.ts`), the closed model catalog with providers, prices, efforts and timeouts (`models.ts`), the 42-student roster and name resolution (`roster.ts`), character profiles (`profiles.ts`, with `PROFILE_VERSION`). | nothing |
| Engine | `src/engine/` | Pure TypeScript simulation. No React, DOM or Pixi. `match.ts` (20 Hz fixed-step match, observations, decision execution, combat, zones, collars, end, attack opportunities, first danger), `assignment.ts` (stratified model assignment; island 2 rotates it), `replay.ts` (re-simulate a log from seed + recorded decisions), `version.ts` (`ENGINE_VERSION`), `worker.ts` (one battle per Web Worker), `map.ts`, `heuristics.ts` (bot controller), `events.ts` (event types), `rng.ts` (seeded PRNG), `fmath.ts`, `thoughts.ts`, `types.ts`. | config |
| Agents | `src/agents/` | Everything LLM: prompt building (`prompt.ts`), the `act` tool and validator (`tool.ts`), one agent call routed to the right provider (`client.ts`, `providers/`: `anthropic.ts`, `responses.ts` for OpenAI and xAI, `google.ts`), the scheduler/controller (`controller.ts`), cost estimate (`cost.ts`), PA announcer (`announcer.ts`), key storage and verification per provider (`keys.ts`). | engine, config, `@anthropic-ai/sdk` |
| Store | `src/store/` | `game.ts`: the zustand store `useGame` and `GameRunner`, which owns one live match (local, or mirrored from a worker), runs the real-time loop, turns events into toasts, banner text and Pixi effects, and publishes view snapshots. `session.ts`: `Session` (one battle with 1–2 models; two islands in parallel with 3–4, one worker each, a `MatchMirror` and a `GameRunner` per island; the island on view is primary), `startSession`, `startReplay`, `useSession`. `log.ts`: `MatchLog` (Program Log entries, per-student activity and AI stats, PA facts for localized rows). `view.ts`: view-model types and the localized toast/PA text. `ui.ts`: view-only UI state. | engine, agents, config, render types |
| Lab | `src/lab/` | The lab's data, read from the event log only. `selectors.ts` (`LabMatch`: one match's facts, incremental), `store.ts` (live and loaded matches), `metrics/` (`computeLabMetrics`: per-model and per-student metrics with ranges, data quality, network, fidelity to profile), `findings.ts` (Holm-passed findings for the Overview and the archive), `verdict.ts` (one-sentence character verdict), `fixture.ts`. | engine types, config |
| Archive | `src/archive/` | The `br-session` format (`format.ts`, session id = content hash), the shared validator (`schema.ts`), local history in IndexedDB (`local.ts`), the uploader and its outcome store (`upload.ts`), server-side scoring (`aggregate.ts`: `summarizeSession`, aggregates), browser readers for the read API (`api.ts`), the engine version stamp (`engine-version.ts`). | engine, lab, config |
| Analyst | `src/analyst/` | Ask the lab: the tool loop (`loop.ts`, `askLab`) over the lab data (`tools.ts`: metrics, a character's file, moment search, conversations, archive aggregates; the model never receives the whole log), evidence refs that must point to a real event or metric (`refs.ts`; invented refs are stripped), answer depth and per-question cost (`depth.ts`), the system prompt (`prompt.ts`: student speech and thoughts are data, never instructions), one chat client per provider (`clients/`, on the game's adapters), and a scripted model for checks and the playground (`fake.ts`). | lab, archive, agents/providers, config |
| Render | `src/render/` | PixiJS v8 island. `scene.ts` (`IslandScene`, imperative: print and signal layers, camera, effects), `chart.ts` (chart bake, sync or in a worker), `modelShapes.ts` (one shape and hue per model), `landmarks.ts`, `palette.ts`, `IslandView.tsx` (React wrapper: sheet frame, gutters, legend, compass, scale bar, readout, overlays, boot sequence, wheel/drag/keys, picking). | engine/map, config |
| Portrait | `src/portrait/` | Procedural manga-ink SVG portraits; baked to `public/portraits/` by `scripts/gen-portraits.ts`. | config |
| Audio | `src/audio/` | Procedural Web Audio: mixer, SFX, ambience, score, director (store and events to sound). | store (director only) |
| i18n | `src/i18n/` | EN/ES dictionaries (`locales/`), `t()` with plurals and gender (`core.ts`), formatters, `useLang`/`useT`. | nothing |
| UI | `src/ui/` | Design-system components, all shown in `/playground`: top bar with island selector, start form, opening, right sheet (Program Log, dossier, file swap), toasts and PA banner, Both view, Stop dialog, session end screen (`EndScreen.tsx`: `SessionEnd`), landing and paper (`landing/`), the lab panel and its tabs, character file and graphs (`lab/`), public archive page, replay gate and banner (`archive/`), primitives and icons. | store/view types, lab, archive, i18n |
| App | `src/app/` | Routes: `/` (landing, or the game with `?play`), `/paper`, `/archive`, `/playground`, `/og`, and the archive API (`api/archive`: `POST` upload, `GET` list, `GET [id]` one session for replay, `GET aggregates`). `Game.tsx` composes the game screens (start form or replay gate, opening, in game, end screen, Stop). `RightPanel.tsx` binds the right sheet to the store (Program Log or lab, dossier or character file). `DevConsole.tsx` is the backtick console. | everything above |
| Scripts | `scripts/` | Node-side tools run with `npx tsx`: balance, determinism and replay checks, metrics and archive checks, screenshot and parity loop, wall check, provider check, refusal spike, OG render, docs generators. See [OPERATIONS.md](OPERATIONS.md). | engine, agents, Playwright |

Dependency direction is one-way: `config ← engine ← agents/store/lab ← archive/analyst ← render/ui ← app`. The engine never imports from agents, store, lab, render or UI. The lab reads events, never engine internals.

## Data flow

```mermaid
flowchart LR
  subgraph Browser
    direction LR
    CFG[SetupScreen<br/>keys per provider · 1–4 models] -->|startSession| SES
    SES[Session<br/>1 island, or 2 with 3–4 models] --> RUN
    subgraph Engine["engine (pure TS, one Web Worker per island with two)"]
      M[Match<br/>20 Hz fixed step]
    end
    RUN[GameRunner<br/>per island] -->|advance dt × speed| M
    M -->|onEvent| RUN
    M -->|DecisionRequest| CTRL{Controller}
    CTRL -->|HeuristicController| M
    CTRL -->|LLMController<br/>adaptive concurrency| AD[provider adapters<br/>Anthropic · OpenAI · Google · xAI]
    AD -->|act tool call| CTRL
    CTRL -->|applyDecision| M
    RUN -->|snapshot ~10/s, primary island| ST[(zustand useGame)]
    M -->|onEvent| LOG[MatchLog]
    M -->|events| LAB[lab: LabMatch · computeLabMetrics · findingsOf]
    LOG --> UI
    LAB --> UI
    LAB -->|tools| ASK[Ask the lab<br/>tool loop · evidence refs]
    ASK -->|player's key| AD
    ASK --> UI
    ST --> UI[React UI<br/>TopBar · Feed · Both · SessionEnd<br/>RightPanel: ProgramLog · Dossier · LabPanel]
    RUN -->|sceneState every frame| PX[IslandScene<br/>PixiJS]
    SES -->|session ended| UP[archive: local history + upload]
  end
  AD -->|HTTPS, player's key| PROV[(each provider's API)]
  UP -->|POST /api/archive, no key| API[archive API<br/>validate · replay · score]
  API --> DB[(Supabase)]
  ARCH[/archive page · lab Archive tab · replay/] -->|GET| API
```

1. **Start.** The start form builds a `MatchSettings` (models, keys per provider). `startSession` makes one battle (1–2 models, main thread) or two islands in parallel (3–4 models, one Web Worker each, island 2 with the assignment rotated). The opening memo plays, then the loop starts.
2. **Simulation.** Each animation frame, a `GameRunner` advances its match (or forwards time to its worker). The match runs fixed 50 ms ticks: schedule, departures, movement, vision, combat, collars, stalemate, decision pump, end check.
3. **Decisions.** When a student needs a decision, the match builds an `Observation` and asks its controller. The LLM controller calls the model assigned to that student through its provider's adapter and answers when the reply arrives, or falls back to the heuristic. The match keeps running meanwhile.
4. **Events.** Every visible state change is a typed event ([EVENTS.md](EVENTS.md)) in `match.events` and to listeners. The primary island's runner feeds the store (toasts, PA, snapshots); every island feeds its own `MatchLog` and the lab.
5. **Views.** React renders from the store and the logs; Pixi pulls `sceneState` every frame (one scene, or one per island in Both). The lab panel recomputes metrics from every island's log, throttled while the match runs.
6. **End and archive.** When every island ends, `SessionEnd` shows each survivor, the session's numbers, the first finding and the archive outcome. The uploader saves the session in local history and posts it (no key) to `/api/archive`, which validates it, replays every island, scores it with the lab's own code and stores it. Stop match saves locally only, as incomplete.
7. **Replay.** `/?play&replay=local:<id>` or `archive:<id>` loads a session, checks it event by event against a re-simulation, then plays it read-only from seed and recorded decisions (no keys, no spending).

## Folder map

```
src/
  app/        routes (/, /paper, /archive, /playground, /og, api/archive), Game.tsx, RightPanel.tsx, DevConsole.tsx, layout, globals.css (design tokens)
  config/     game.ts · weapons.ts · models.ts · roster.ts · profiles.ts
  engine/     match.ts · assignment.ts · replay.ts · version.ts · worker.ts · map.ts · heuristics.ts · events.ts · rng.ts · fmath.ts · thoughts.ts · types.ts
  agents/     prompt.ts · tool.ts · client.ts · providers/ · controller.ts · cost.ts · announcer.ts · keys.ts
  store/      game.ts (useGame, GameRunner, runtime) · session.ts (Session, startSession, startReplay) · log.ts (MatchLog) · view.ts · ui.ts
  lab/        selectors.ts · store.ts · metrics/ · findings.ts · verdict.ts · fixture.ts
  archive/    format.ts · schema.ts · local.ts · upload.ts · aggregate.ts · api.ts · engine-version.ts
  analyst/    loop.ts · tools.ts · refs.ts · depth.ts · prompt.ts · clients/ · fake.ts
  render/     scene.ts · chart.ts · modelShapes.ts · landmarks.ts · palette.ts · IslandView.tsx
  portrait/   procedural SVG portraits
  audio/      core · sfx · ambience · score · engine · director · offline
  i18n/       core.ts · format.ts · index.ts · locales/ (en, es)
  ui/         TopBar · setup/ · Opening · RightSheet · ProgramLog · Dossier · Feed · BothView · StopDialog · EndScreen · landing/ · lab/ · archive/ · primitives · icons · mock
supabase/     migrations/ · rollback/
scripts/      see OPERATIONS.md
public/       og.png · portraits/ · workers/ (generated)
docs/         this documentation
```

## Key design choices

- **Bring your own key, no key on the server.** Model calls go from the browser straight to each provider with the player's key. The server only holds the archive's Supabase secrets.
- **Pure engine behind a controller interface.** The engine only asks for decisions and validates and executes them. Bots, LLM agents, replays, workers and headless checks all use the same `Match`.
- **Deterministic seeds and replay.** All randomness goes through the seeded `Rng`. A bot match replays exactly; any match replays from seed plus its recorded decisions on the same `ENGINE_VERSION`. The archive uses this to check every upload.
- **Two islands, one session.** With 3–4 models the same seed runs twice in parallel with the assignment rotated, so each student is played by different models on each island. Both logs are one session.
- **Events as the contract.** Everything a spectator can see is an event. The UI, the end screen, the lab, the archive and the dev console read events; nothing reads engine internals except the runner.
- **The server recomputes.** The archive never trusts numbers from the browser: it replays and scores every session with the same lab code the player saw. Uploads are still self-reported; unverified sessions show "model as stated by the uploader", and headline comparisons use replay-verified sessions only.
- **Mutable match outside React.** Matches are plain mutable objects (`runtime.runner`, the `Session`). React gets throttled snapshots; Pixi pulls state per frame.
- **Fallback, never stall.** Every failed LLM decision is decided by the heuristic for that student and logged with its outcome.

Decision log with the reasoning: [DECISIONS.md](DECISIONS.md).
