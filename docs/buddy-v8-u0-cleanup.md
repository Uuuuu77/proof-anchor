# BUDDY v8: Phase U0 clean the ground

Status: DONE. John merged PR #34 into `main` on 23 December 2026 (merge commit
`8efc1c4`). Offline checks pass. The Vercel preview returned HTTP 200 on `/` and
`/sign-in`.

Open concern: the CI job has not run yet. GitHub Actions is blocked on this
account by a billing lock, so the workflow was removed. The AppVeyor config is
in follow-up PR #53, not in #34. John must connect the AppVeyor project before a
job can run (see CI below).

Branch: `buddy-v8-u0-cleanup`, merged. Base: `main` `02bd476`. The branch
included `main` `aa05179` (see Merge below).

## What changed

- Removed the Vite entry (`index.html`, `src/main.tsx`, `vite.config.ts`,
  `src/vite-env.d.ts`), the Vite-only dependencies, old Proof File components and
  hooks, `src/legacy-pages/`, old `AssistantPanel`, `exportPdf`, `.lovable/` and
  `.gitlab-ci.yml`.
- Kept one lockfile: `package-lock.json`. Removed `bun.lock` and `bun.lockb`.
  Vercel has no custom install command, so it uses npm from the lockfile.
- Renamed the package from `vite_react_shadcn_ts` to `buddy`.
- Pruned unused dependencies: `jspdf`, `recharts`, `react-router-dom`, `vite`,
  `@vitejs/plugin-react-swc`, `lovable-tagger`, `drizzle-orm`, `drizzle-kit`
  and `@tailwindcss/typography`. Also removed `src/components/ui/chart.tsx`, which
  imported the pruned `recharts` package and was unused.
- Removed the unused `src/lib/server/db.ts` helper. It imported
  `@neondatabase/serverless`, which is not in `package.json`, and no live file
  called `getSql`. The risk table test in `test/policy.test.mjs` now uses
  `src/lib/server/runner.ts` as its T2 server-code example.
- Removed the `window.prompt` project create flow. The "New project" row is now
  disabled with the reason "Coming in U5". The replacement sheet is queued for
  U5. The `POST /api/workspace/projects` route is unchanged.
- Added `npm run ci`: it runs `npm test`, `npm run gate:regression` and
  `npm run build`. It works on any machine or CI runner and needs no account.
- Added `test/u0-cleanup.test.mjs` to keep these removals and the `ci` script in
  place.
- No T3 paths are touched by this PR.

## Merge with `main`

`main` moved after this branch opened. Two Dependabot PRs merged:
`sharp` 0.35.6 (lockfile only) and `vite` 8.4.5 (`package.json` and lockfile).
The merge conflicted only in `package.json` and `package-lock.json`.

Resolution:

- `package.json`: kept this branch's file. `vite` stays removed. The Dependabot
  `vite` bump no longer applies because U0 removed Vite.
- `package-lock.json`: started from `main`'s lockfile, then ran
  `npm install --package-lock-only`. The lock keeps `sharp` 0.35.6 and has no
  `vite`, `recharts`, `jspdf` or `react-router-dom` entries. The lock root
  dependency lists match `package.json`.

## Dead-file proof

Before deletion, `npx --yes knip@5 --reporter compact` listed these as unused
files: `src/components/AddItemButton.tsx`, `AddItemDialog.tsx`,
`AssistantPanel.tsx`, `BuddyShell.tsx`, `EditableText.tsx`, `EmptyState.tsx`,
`ExportDialog.tsx`, `NavLink.tsx`, `ProofCard.tsx`, `ProofLanding.tsx`,
`ProofSection.tsx`, `ProofTabs.tsx`, `ProtectedRoute.tsx`,
`SyncIndicator.tsx`, `UserAvatar.tsx`, `src/data/proofData.ts`,
`src/hooks/useCloudProofData.ts`, `src/hooks/useConversations.ts`,
`src/hooks/useProofData.ts`, `src/hooks/use-toast.ts`,
`src/legacy-pages/*`, and `src/utils/exportPdf.ts`. No live file imported them.
Knip also listed `src/hooks/use-toast.ts`; it was kept because UI and the toast
components use it. `scripts/risk-tier-check.mjs` was also kept for the same
reason. `src/components/ui/chart.tsx` was unused and imported `recharts`, which
this PR removed, so it was deleted in the review pass. `src/lib/server/db.ts`
had no importer and a missing package, so it was deleted too.

## Gate evidence

| Check | Result |
| --- | --- |
| `npm test` | Pass: 135 tests, 135 pass, 0 fail. |
| `npm run build` | Pass. |
| `npm run gate:regression` | Pass: 20/20 golden tasks. |
| `npm run ci` | Pass (runs the three checks above in one command). |
| First-load JS on `/` before | 746,527 bytes uncompressed (`.next/diagnostics/route-bundle-stats.json`). |
| First-load JS on `/` after | 746,101 bytes uncompressed. Change: -426 bytes. |
| First-load JS on `/sign-in` | 719,563 bytes before and after (unchanged). |
| Vercel preview loads | Vercel preview was Ready. `/` returned HTTP 200 (615,848 bytes) and `/sign-in` returned HTTP 200 (616,233 bytes). |
| `npm audit` | 16 vulnerabilities: 4 moderate, 10 high, 2 critical. Reported only. No upgrades in this PR. |
| `npm run lint` | Fails with 2 pre-existing errors (`no-control-regex`) in `src/lib/policy/egress.ts` and its copy in `supabase/functions/buddy-chat/policy/egress.ts`. Both are T3 paths and were not changed. |

## CI

A read-only GitHub Actions workflow was added, then removed. It started on
PR #34, but the job did not run. GitHub reported: "The job was not started
because your account is locked due to a billing issue." GitHub Actions is not
usable on this account as it stands.

`npm run ci` is the single check command for now:

```bash
npm ci && npm run ci
```

The AppVeyor config is in follow-up PR #53, because PR #34 merged before it
landed. PR #53 adds `appveyor.yml`, a guard test and these doc notes. It holds
no app code.

Free option chosen: AppVeyor. Its open-source plan needs no card and allows
unlimited public projects, 1 concurrent job and a 60-minute job limit. The
check takes a few minutes, so the limit is fine. The repo is public, so it
qualifies.

`appveyor.yml` is the only config file. It runs `npm ci`, then `npm run ci` on
the `Ubuntu2404` image.

Why not the others:

- Cirrus CI shut down on 1 June 2026.
- CircleCI and GitLab CI need an account and, for the full free open-source
  allowance, a program application. Their standard free tier also works, but is
  smaller.
- Woodpecker CI and Jenkins are open source but need a server to host them.

GitHub workflows will not be used again. `test/u0-cleanup.test.mjs` fails if
`.github/workflows` returns or if the AppVeyor config stops running
`npm ci && npm run ci`.

## What needs John

1. Review and merge PR #53 (the CI follow-up).
2. Connect the AppVeyor project, then check that the first job passes:
   1. Sign up at https://ci.appveyor.com/signup/free with GitHub.
   2. Add the `Uuuuu77/proof-anchor` project. Pick the public-repositories scope.
   3. Confirm the first build reads `appveyor.yml` and runs `npm ci`, then
      `npm run ci`.
5. At the U1 gate, pick theme Variant A or B.

The other decisions use the defaults in the plan: Variant A, Bearer-token API
calls, Library Files only if Storage is ready, chat streaming later, npm lockfile.

## What to restart

- Local only: run `npm ci`, then stop and start `npm run dev`, because the
  lockfile and dependencies changed.
- Vercel: trigger a new preview build after the PR opens, and confirm it uses
  npm. No server process in this workspace was restarted.

## Queued for later phases

- U1: tokens, themes, fonts, brand mark, icons, manifest, AppShell, `/design`,
  raw color and raw input lint tests, security headers (CSP report-only). Plan:
  [buddy-v8-u1-plan.md](buddy-v8-u1-plan.md).
- U5: project create sheet to replace the disabled "New project" row and the
  removed `window.prompt` flow.
