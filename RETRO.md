# Phase 1 retro (single Claude Code session)
Start: 2026-12-03T11:08:09Z

## Milestones
| Milestone | Start | End | Deploy URL / commit | Notes |
|---|---|---|---|---|
| M0 Ship skeleton | 2026-12-03T11:08Z | 2026-12-03T11:13Z | https://thebattleroyale.net (200), https://www.thebattleroyale.net (308 → apex) | Vercel project created + GitHub connected; framework pinned in vercel.json |

## Refusal spike (M1)

## Polish passes

## Problems & workarounds
- M0: Vercel CLI not installed globally → used `npx vercel@latest`. Stored CLI token had expired; `vercel whoami` ran the device-login flow and it completed.
- M0: first deploy failed ("Output Directory public is empty") because the project was created without a framework preset → pinned `framework: nextjs` in `vercel.json`.
- M0: www → apex redirect set through the Vercel project-domain API (`vercel api ... PATCH redirect=thebattleroyale.net, 308`).

## User interventions
(left empty for the user)

End:
Total elapsed:
