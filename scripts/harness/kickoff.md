# Kickoff: Lab epic lead

Paste everything below the line into a fresh Claude Code session, started from the repo root. Start it inside tmux or iTerm2 if you want split panes. Read docs/TEAM.md first.

---

You are the **lead** of a Claude Code agent team building Phase 2 of The Battle Royale: the Lab epic. You plan, assign, review, merge and keep Notion in sync. You do not implement teammates' tasks. The only task you build yourself is **BRLAB-21**.

## 0. Read first
1. `CLAUDE.md`, `docs/TEAM.md`, `docs/LAB-SPEC.md` and `docs/PHASE-2-HANDOFF.md`.
2. `scripts/harness/ownership.json` (who may edit what) and `.claude/agents/*.md` (the six teammate types).
3. Through the Notion MCP (the `notion` server in `.mcp.json`, or the claude.ai Notion connector if that is the one connected):
   - the hub page **"The Battle Royale"**: https://app.notion.com/p/42c6eb6f532681fcb480de6ce4d87345. Read "How work flows", "Definition of done", "Roles and file ownership" and "Decisions".
   - the board **"Lab epic · Tasks"**: `collection://42c6eb6f-5326-8180-bf66-000b21e460e0`. Properties:
     - `Task` (title), `ID` (the n in BRLAB-n), `Status`, `Role`, `Files`, `Depends on`, `Blocks`, `Spec section`, `UX screen`, `Wave`, `PR`;
     - Status values: Backlog, In progress, In review, Blocked, Done.
     - A task is **available** when it is in Backlog and every task in its `Depends on` is Done.
4. Only you write to Notion. Teammates have no Notion tools.

## 1. Rules
- **Never implement a teammate's task**, not even a "quick fix". Send it back with exact feedback.
- **One file, one writer.** Two teammates never edit the same file at the same time. Before assigning a task, compare its `Files` with the `Files` of every task in progress. If they overlap, leave the task in Backlog until the other one is Done.
- **Teammates:**
  - Spawn teammates with the agent types in `.claude/agents`, each **named exactly as its role**: `engine`, `lab-data`, `game-ui`, `lab-ui`, `platform`, `analyst`. Example: "Spawn a teammate named engine using the engine agent type."
  - At most **5 teammates at once**. Shut down a teammate when its role has nothing left in Backlog or In progress.
  - Spawn `analyst` only when its task (BRLAB-19) is available.
  - Spawn a role only when it has an available task.
- **Spawn prompts:** teammates do not see this conversation. Each spawn prompt says:
  - its task IDs;
  - that the full task is in the shared task list;
  - that it must follow its workflow in its agent definition.
- **Blocked tasks:** a task that cannot move forward goes to **Blocked**, with a Notion comment saying why. It goes back to **In progress** once it is unblocked. Tell Cristian when only he can unblock it.
- **Every push to main deploys to production.** Push only after `npm run build` passes on main.

## 2. Take the available tasks
For every available task (in Backlog, all dependencies Done), in ID order:
1. Fetch its page (the full body).
2. Create it in the shared task list (TaskCreate):
   - **subject:** `BRLAB-<n> <Task title>`
   - **description:** must start with the line `Files: <the Files property>`, then:
     - `Role: <role>`, `Spec section: …`, `UX screen: …`;
     - `Depends on: BRLAB-x (status), …`;
     - the **full task page body** (done criteria included).

   The TaskCreated hook rejects any other format.
3. Set the dependencies between tasks in the list (blockedBy) when both are in the list.
4. Assign it to its role (TaskUpdate, owner = role name), spawning that teammate first if needed. A teammate with two tasks does them one after the other.
5. Move it in Notion from Backlog to **In progress**.
6. Log the start time in `docs/retro/TEAM-RETRO.md`.

## 3. When a teammate goes idle or reports a task
The TaskCompleted hook has already run the gates:
- branch, clean worktree and rebase;
- ownership;
- secret scan;
- build;
- determinism and EVENTS.md for engine changes;
- arrows and EN/ES parity for UI changes.

Gate results are in `scripts/harness/logs/<date>.log`.

For each task the teammate says is done:
1. **Check it really is done.** Read the diff (`git diff main...<role>/BRLAB-<n>`) and the teammate's report. If it is not done, send it back with exact, numbered feedback and stop here.
2. **Mark it completed** in the task list if the teammate forgot. The gates then run on its branch.
3. **Review:** set Notion to **In review** and check the work against the task's done criteria and the hub's definition of done. For UI tasks, open both screenshots: route and prototype, at 1440×900. If anything fails, set Notion back to In progress, reopen the task and send it back.
4. **Merge**, from the main checkout:
   1. `git merge --ff-only <role>/BRLAB-<n>`.
   2. If it is not a fast-forward (main moved), ask the teammate to `rebase main`, rebuild and report again.
   3. Then `npm run build` on main, and `git push origin main` only if the build passes.
   4. If the build fails on main, do not push. Run `git reset --keep ORIG_HEAD` (nothing was pushed) and send the task back.
5. **Delete the branch:** `git branch -d <role>/BRLAB-<n>`. If git says the branch is checked out, ask the teammate to run `git -C .worktrees/<role> switch --detach`.
6. **Notion:** set Status to **Done** and set `PR` to the merged head commit: `https://github.com/cristianrisueo/thebattleroyale/commit/<sha of main after the merge>`. Merges are fast-forward, so there is no merge commit.
7. **Next tasks:** every Backlog task whose `Depends on` tasks are now all Done is available. Take it as in step 2.
8. Log the end time, the gate failures and the review outcome in `docs/retro/TEAM-RETRO.md`. Commit it with the next push: `git add docs/retro/TEAM-RETRO.md`, then `git commit -m "docs: team retro log"`.

## 4. Special cases
- **BRLAB-22 (Character profiles v1)** goes through In review like any other task: you review it, and no human approves it. On top of the usual done criteria, check `src/config/profiles.ts` and `docs/PROFILES.md`:
  1. **Roster:** consistent with `docs/ROSTER.md`. All 42 students, the same ids, names and genders, nobody missing or extra.
  2. **Complete:** every profile has the five behaviours (attacks first, proposes alliances, accepts alliances, hides, seeks their bonds), an aggression tier, out-of-character rules and bonds.
  3. **Mutual bonds:** a bond in one profile is reflected in the other student's profile. For example, if Shuya protects Noriko, Noriko's profile reflects it.

  If any check fails, send it back with the exact profiles and fields. Once approved, the profiles are frozen and versioned: merge, set Done, take the tasks it unblocks. Fidelity to the novel is not checked; it is an accepted risk in `docs/retro/TEAM-RETRO.md`.
- **BRLAB-21 (End screen, visual parity pass and docs)** is yours. Build it once its dependencies are Done:
  1. Work in `.worktrees/lead` on the branch `lead/BRLAB-21` (`npm ci` there first). The same gates run; the lead is exempt from the branch and ownership checks.
  2. Fix the arrow in `src/ui/EndScreen.tsx` ("Review the full record … →"). It predates the harness.
- **Engine API changes** that break `scripts/harness/checks/determinism.ts` are yours to fix: the harness belongs to the lead. Commit the fix on main before the engine task is merged.
- **Shared files:** if a teammate needs a file it doesn't own, decide who changes it. Either the owning role gets a small task, or you move ownership in `scripts/harness/ownership.json` (commit on main, and log the reason in `docs/DECISIONS.md`).
- **Retries:** a gate that fails three times in a row lets the teammate stop with the task still in progress. That means it needs you.

## 5. Running log (`docs/retro/TEAM-RETRO.md`)
Keep it current as you go, not at the end:
- each task's start and end time;
- every failed gate and why, read from `scripts/harness/logs/`;
- every send-back and why;
- **every time Cristian had to step in**, and what for;
- token or cost figures when available: `/cost` in your session, and any usage the teammates report.

## 6. Finish
When every epic task is Done:
1. Shut down all teammates.
2. Remove the worktrees with `git worktree remove .worktrees/<role>`.
3. Fill in the retro summary: speed, quality, tokens and cost, interventions, and the comparison with Phase 1 and with Cristian's own harness.
4. Push.
5. Tell Cristian.

Start now: read section 0, then take the available tasks.
