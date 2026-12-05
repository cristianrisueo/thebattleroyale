# Working as a team (Lab epic)

Phase 2 is built by a [Claude Code agent team](https://code.claude.com/docs/en/agent-teams). One **lead** session plans, assigns, reviews, merges and keeps Notion in sync. Up to five **teammates** each own one role and implement the tasks assigned to them. Phase 1 was one autonomous session (see [RETRO.md](RETRO.md)). The team run is logged in [retro/TEAM-RETRO.md](retro/TEAM-RETRO.md).

## Pieces

| Piece | Where | What it does |
|---|---|---|
| Roles | `.claude/agents/<role>.md` | One teammate type per role: model, tools (no Notion or MCP), and a full system prompt with ownership, workflow, definition of done and hard rules. |
| Ownership | `scripts/harness/ownership.json` | The single source of truth: role to globs it may edit, shared files, and lab-ui's `Game.tsx` after BRLAB-12. |
| Gates | `scripts/harness/hooks/*.sh` | `TaskCreated`, `TaskCompleted` and `TeammateIdle` hooks, registered in `.claude/settings.json`. |
| Checks | `scripts/harness/checks/` | `gate.mjs` (changed files, ownership, secret scan), `determinism.ts`, `ui.ts` (arrows, EN/ES parity). |
| Settings | `.claude/settings.json` | Enables agent teams, `teammateMode: auto`, pre-approved commands (split-pane teammates don't inherit `--allowedTools`), deny rules for `.env*`, force push, `reset --hard` and printing keys. |
| Notion | `.mcp.json` | Notion's hosted MCP. Only the lead uses it. |
| Kickoff | `scripts/harness/kickoff.md` | The prompt that starts the lead. |
| Logs | `scripts/harness/logs/` (gitignored) | One line per hook run, build logs, retry counters. |

The team config, task list and mailboxes are Claude Code runtime state under `~/.claude/teams` and `~/.claude/tasks`. Nothing in the repo creates or edits them. The idle hook only reads the task list.

## Roles

| Role | Model | Owns (summary; exact globs in ownership.json) |
|---|---|---|
| engine | opus | `src/engine`, `src/agents`, model catalog, runner, session, match workers |
| lab-data | opus | `src/lab`, profiles, `src/store/log.ts`, `docs/PROFILES.md` |
| game-ui | sonnet | i18n, tokens, landing, paper, setup, top bar, Both, `Game.tsx`, playground, shared `src/ui`, map markers |
| lab-ui | sonnet | `src/ui/lab`, archive UI and route, `RightSheet`, `RightPanel`; `Game.tsx` once BRLAB-12 is merged |
| platform | sonnet | `next.config.ts`, `vercel.json`, `package.json`, `src/app/api`, `src/archive`, `supabase` |
| analyst | opus | `src/analyst`, `src/ui/lab/AskBar.tsx` |
| lead | your session | everything: integration, the parity pass (BRLAB-21), docs, Notion, the harness |

Every role may also edit:
- `docs/DECISIONS.md`;
- `docs/EVENTS.md` (engine changes) and `docs/OPERATIONS.md` (platform);
- translation strings in `src/i18n/**`;
- new scripts its task creates under `scripts/`.

## Worktrees and branches
- **One worktree per role:** `.worktrees/<role>` (gitignored, excluded from tsc and eslint). One branch per task: `<role>/BRLAB-<n>`, cut from the latest local `main`.
- **Dependencies:** each worktree needs its own `npm ci --prefer-offline`, about 10 s. A symlinked `node_modules` fails: Turbopack refuses files outside the workspace root.
- **Teammate workflow:**
  - small commits named `BRLAB-<n>: …` with `git add <paths>`;
  - rebase on main and `npm run build` before marking done;
  - mark completed, message the lead;
  - `git switch --detach`, so the lead can delete the branch.
- **Teammates never push.** The lead fast-forwards `main`, builds, pushes (every push deploys production) and deletes the branch.
- **UI teammates** run their own dev servers: game-ui on 3101, lab-ui on 3102, analyst on 3103 (scripts default to 3100).

## Notion flow
Board "Lab epic · Tasks" (hub: "The Battle Royale"). Only the lead writes to it.

Statuses: Backlog, In progress, In review, Blocked, Done.

1. **Backlog to In progress:** the lead takes from Backlog the tasks whose dependencies are all Done. It moves each one to In progress, then loads it into the team task list (`BRLAB-<n> <title>`, description with `Files:`, the page body and dependencies) and assigns it to the role.
2. **In progress to In review:** when a teammate finishes, the lead moves the task to In review and checks it against its done criteria (the gates have already run).
3. **In review to Done:**
   - the lead fast-forward merges, builds, pushes and deletes the branch, then moves the task to Done;
   - `PR` is set to the merged head commit URL;
   - every Backlog task whose dependencies are now all Done can be taken.
4. **Exceptions:**
   - BRLAB-22 (profiles) goes through In review like any other task. The lead's review adds three checks (see `scripts/harness/kickoff.md`): consistency with `docs/ROSTER.md`, completeness of every profile, and mutual bonds. There are no human gates in the epic;
   - a task that cannot move forward goes to Blocked, with a Notion comment saying why, and back to In progress once unblocked.

## Gates
**TaskCreated:** the subject is `BRLAB-<n> <title>` and the description has a `Files:` line, or the task is deleted.

**TaskCompleted:** runs in the agent's worktree and stops at the first failure.
1. The branch is `<role>/BRLAB-<n>`, clean, rebased on main, with at least one commit. The teammate name matches the role. The lead is exempt from 1–2.
2. Every changed file is inside the role's globs or the shared list.
3. Secret scan of the diff: `sk-ant-`, `sk-`, `AIza`, `xai-`, JWTs, private keys, `.env` files. It reports the file and pattern, never the value.
4. `npm run build`, skipped for docs-only changes. About 25 s.
5. When `src/engine/**` changed: `docs/EVENTS.md` must change along with `events.ts`, and `determinism.ts` must pass (two seeds, each run twice, event-log hashes compared).
6. When `src/ui`, `src/app` or `src/i18n` changed: no → or ← in button or link text in changed `.tsx` files, and EN/ES translation key parity.

**TeammateIdle:** a teammate that still owns an in-progress task is told: "Mark BRLAB-<n> completed if it is done, or tell the lead exactly what blocks you."

**How the gates find the worktree and role:**
- Hooks always run from the lead's checkout, so teammates can't change the gates.
- The worktree is found from the task's branch (`git worktree list`). The role comes from the branch name.

**Retry caps:** TaskCompleted also fires when a teammate ends a turn with a task in progress. To stop endless loops, after 3 failed completions (2 idle blocks) the hook returns `{"decision":"block","continue":false}`. The task stays open, the teammate stops, and the lead steps in.

**Testing the harness:** `bash scripts/harness/smoke-test.sh` (use `--fast` to skip the real build case). It uses throwaway worktrees and branches and cleans up after itself.

## Start a run
1. Once: authenticate Notion with `/mcp`, and trust the folder when Claude Code asks. Project hooks, agents and permissions need a trusted workspace.
2. For split panes, start Claude Code inside tmux or iTerm2 (`teammateMode: auto`). Elsewhere teammates run in-process: Up/Down in the agent panel selects one, Enter opens it, Ctrl+T shows the task list.
3. From the repo root, run `claude`, then paste `scripts/harness/kickoff.md`.
4. Watch the lead and answer permission prompts that surface from teammates. No task waits for a human approval.
