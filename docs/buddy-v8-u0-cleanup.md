# BUDDY v8: Phase U0 clean the ground

Status: DONE_WITH_CONCERNS. Offline checks pass. The Vercel preview is Ready and
returns HTTP 200 on `/` and `/sign-in`. Production still needs John's merge check.
One open concern: no CI workflow remains to run tests after `.gitlab-ci.yml` was
removed (see Open concern below).

Branch: `buddy-v8-u0-cleanup`. Base: `main` `02bd476`.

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
  and   `@tailwindcss/typography`. Also removed `src/components/ui/chart.tsx`, which
  imported the pruned `recharts` package and was unused.
- Removed the `window.prompt` project create flow. The "New project" row is now
  disabled with the reason "Coming in U5". The replacement sheet is queued for
  U5. The `POST /api/workspace/projects` route is unchanged.
- Added `test/u0-cleanup.test.mjs` to keep these removals in place.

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
this PR removed, so it was deleted in the review pass.

## Gate evidence

| Check | Result |
| --- | --- |
| `npm test` | Pass: 134 tests, 134 pass, 0 fail. |
| `npm run build` | Pass, including TypeScript. |
| First-load JS on `/` before | 746,527 bytes uncompressed (`.next/diagnostics/route-bundle-stats.json`). |
| First-load JS on `/` after | 746,101 bytes uncompressed. Change: -426 bytes. |
| First-load JS on `/sign-in` | 719,563 bytes before and after (unchanged). |
| Vercel preview loads | Vercel preview is Ready. `/` returns HTTP 200 (615,848 bytes) and `/sign-in` returns HTTP 200 (616,233 bytes). |
| `npm audit` | 16 vulnerabilities: 4 moderate, 10 high, 2 critical. Reported only. No upgrades in this PR. |

## Open concern

`.gitlab-ci.yml` was removed because the repo is on GitHub. The repo has no
`.github/workflows` file, so no CI job runs `npm test` or `gate:regression` on
pull requests now. A GitHub Actions workflow is a T3 path and was not part of
U0. John should decide whether to add one before U1.

## What needs John

1. Merge the PR.
2. Confirm production loads on https://proof-anchor.vercel.app after merge.
3. Check that Vercel installs with npm and the preview build succeeds.
4. At the U1 gate, pick theme Variant A or B.

The other decisions use the defaults in the plan: Variant A, Bearer-token API
calls, Library Files only if Storage is ready, chat streaming later, npm lockfile.

## What to restart

- Local only: stop and start `npm run dev` after `npm ci`, because the lockfile
  and dependencies changed.
- Vercel: trigger a new preview build after the PR opens, and confirm it uses
  npm. No server process in this workspace was restarted.

## Queued for later phases

- U1: tokens, themes, fonts, brand mark, icons, manifest, AppShell, `/design`,
  raw color and raw input lint tests, security headers (CSP report-only).
- U5: project create sheet to replace the disabled "New project" row and the
  removed `window.prompt` flow.
