# Lab epic: agent-team retro

The lead keeps this log during the run (see `scripts/harness/kickoff.md`, section 5) and writes the summary at the end. Times are local (Europe/Madrid), as `YYYY-MM-DD HH:MM`.

## Summary (fill in at the end)

| | Value |
|---|---|
| Run window | start, end, wall-clock hours |
| Tasks Done / total in the epic | |
| Teammates used (peak at once) | |
| Gate failures (all / per gate) | |
| Send-backs after review | |
| Cristian's interventions | count, total minutes |
| Tokens (lead + teammates) | |
| Cost (USD) | |
| Production deploys (pushes to main) | |

### Speed
- Wall-clock per wave, and the critical path.
- Median task time from In progress to Done, by role.
- Parallelism: how often 3 or more teammates were working at once, and idle time waiting on dependencies or review.

### Quality
- Gate failures by type (branch, ownership, secrets, build, engine, UI) and what they caught.
- Review send-backs: why, and whether the gates should have caught them.
- Bugs found after merge, and in which task.
- Visual parity: prototype vs route at the end (BRLAB-21).

### Tokens and cost
- Per role and model (opus vs sonnet), from `/cost` and teammate reports.
- Cost per task and per merged line, compared with Phase 1.

### Cristian's interventions
Every time Cristian had to step in: when, why, how long it took, and whether the harness could have avoided it.

### Comparison
| | Phase 1 (one autonomous session, Dec 3) | Lab epic (agent team) | Cristian's own harness |
|---|---|---|---|
| Scope | | | |
| Wall-clock | | | |
| Human interventions | | | |
| Tokens / cost | | | |
| Gate failures / rework | | | |
| What worked | | | |
| What did not | | | |

### Accepted risks
- **Character profiles (BRLAB-22): fidelity to the novel is not checked.** There are no human gates in the epic (see `docs/DECISIONS.md`, 2026-12-05). The lead checks the profiles for consistency with `docs/ROSTER.md`, completeness (five behaviours, aggression tier, out-of-character rules, bonds) and mutual bonds, but nobody checks them against the novel. A profile can be internally consistent and still misread its character. Every fidelity metric is measured against these profiles, so such errors would show up as agents "breaking character" when they are in fact following the book.

### Harness changes to make next time

---

## Running log

### Tasks
| Task | Role | Started | In review | Done | Gate failures | Send-backs | Notes |
|---|---|---|---|---|---|---|---|
| BRLAB-22 | lab-data | 2026-12-05 11:36 | | | | | Wave 0. Done first: critical path (unblocks BRLAB-1). |
| BRLAB-2 | lab-data | 2026-12-05 11:36 | | | | | Wave 0. Queued behind BRLAB-22 on the same teammate. |
| BRLAB-3 | game-ui | 2026-12-05 11:36 | | | | | Wave 0. |
| BRLAB-4 | platform | 2026-12-05 11:36 | | | | | Wave 0. Provisioning approved by Cristian at kickoff (npx vercel@latest). |

### Gate failures
| Time | Task | Role | Gate | Why | Fixed by |
|---|---|---|---|---|---|

### Cristian stepped in
| Time | What for | Minutes | Avoidable? |
|---|---|---|---|
| 2026-12-05 11:30 | Kickoff note: approved BRLAB-4 provisioning by the platform teammate (Supabase + Vercel via `npx vercel@latest`); restated only the lead pushes to main. | 1 | Partly: the hub already says "no human gates"; the CLI choice could live in the platform agent definition. |

### Tokens and cost
| Time | Source (/cost, teammate) | Tokens | USD | Notes |
|---|---|---|---|---|
