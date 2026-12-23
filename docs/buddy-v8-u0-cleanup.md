# BUDDY v8: Phase U0 clean the ground

Status: DONE_WITH_CONCERNS. Offline checks pass. The Vercel preview is Ready and
returns HTTP 200 on `/` and `/sign-in`. Production still needs John's merge check.
The CI concern from the first review is now closed: a read-only GitHub Actions
workflow runs on pull requests and on `main`.

Branch: `buddy-v8-u0-cleanup`. Base: `main` `02bd476`. The branch now includes
`main` `aa05179` (see Merge below).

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
- Added `.github/workflows/ci.yml`: on pull requests and pushes to `main`, it runs
  `npm ci`, `npm test`, `npm run gate:regression` and `npm run build` on Node 22.
  It uses only official open-source actions (`actions/checkout`, `actions/setup-node`),
  has `contents: read` permission, turns off persisted git credentials, uses no
  secrets, has no `pull_request_target`, and cancels stale runs. Public-repo
  GitHub Actions minutes are free. This is a T3 path, so John must review it.
- Added `test/u0-cleanup.test.mjs` to keep these removals and the CI workflow in
  place.

## Merge with `main`

`main` moved after this branch opened. Two Dependabot PRs merged:
`sharp` 0.35.6 (lockfile only) and `vite` 8.4.5 (`package.json` and lockfile).
The merge conflicted only in `package.json` and `package-lock.json`.

Resolution:

- `package.json`: kept this branch's file. `vite` stays removed. The Dependabot
  `vite` bump no longer applies because U0 removed Vite.
- `package-lock.json`: started from `main`'s lockfile, then ran
  `npm install --package-lock-only`. The lock keeps `sharp` 0.35.6 and has no
  `vite`, `recharts`, `jspdf` or `react-router-dom` entries.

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
| First-load JS on `/` before | 746,527 bytes uncompressed (`.next/diagnostics/route-bundle-stats.json`). |
| First-load JS on `/` after | 746,101 bytes uncompressed. Change: -426 bytes. |
| First-load JS on `/sign-in` | 719,563 bytes before and after (unchanged). |
| Vercel preview loads | Vercel preview is Ready. `/` returns HTTP 200 (615,848 bytes) and `/sign-in` returns HTTP 200 (616,233 bytes). Re-check after the merge commit. |
| `npm audit` | 16 vulnerabilities: 4 moderate, 10 high, 2 critical. Reported only. No upgrades in this PR. |

## CI run result

The workflow is valid and starts on PR #34, but the job does not run. The check
run annotation for `8bf137a` says: "The job was not started because your account
is locked due to a billing issue." Public-repo Actions minutes are free, but
GitHub still blocks runs while the account is locked. John must fix the GitHub
billing setting (Account settings, Billing) before any Actions job can run. The
same checks were run locally and pass: `npm ci`, `npm test` (135 pass),
`npm run gate:regression` (20/20) and `npm run build`.

## What needs John

1. Review the full PR, including the T3 file `.github/workflows/ci.yml`.
2. Fix the GitHub billing lock so the CI job can start. Re-run the `CI` check.
3. Merge the PR.
4. Confirm production loads on https://proof-anchor.vercel.app after merge, and
   that the CI job passes on `main`.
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
