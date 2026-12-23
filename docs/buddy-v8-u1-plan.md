# BUDDY v8: Phase U1 foundation plan

Status: implemented on `buddy-v8-u1-foundation`, waiting for John's gate. PR #34
is merged and the CI config is in follow-up PR #53. See
[buddy-v8-u1-foundation.md](buddy-v8-u1-foundation.md) for evidence.

Branch: `buddy-v8-u1-foundation`, cut from updated `main`. One PR for U1.

Goal: one design system, one shell, six empty destinations, installable PWA
chrome, and no raw colors or raw form fields. No product data or workflows in
this phase; those arrive in U2 to U6.

## Read first

Read these Next.js 16 guides in `node_modules/next/dist/docs/` before writing
code (the local version may differ from older knowledge):

- `01-app/01-getting-started/13-fonts.md` for `next/font`.
- `01-app/03-api-reference/04-functions/generate-viewport.md` for the `viewport`
  export (`themeColor`, `viewportFit`, `interactiveWidget`).
- `01-app/03-api-reference/03-file-conventions/01-metadata/manifest.md` for
  `src/app/manifest.ts`.
- `01-app/03-api-reference/03-file-conventions/01-metadata/app-icons.md` for
  `icon.svg` and `apple-icon.png`.
- `01-app/02-guides/content-security-policy.md` for CSP options.
- `01-app/01-getting-started/11-css.md` for global CSS imports.

## Current state to replace

- `src/index.css` holds duplicate shadcn HSL tokens, a Google Fonts `@import`,
  and hardcoded colors. `src/App.css` holds 40 dense lines with 29 raw colors
  and one 760px breakpoint. `src/App.tsx` is one client component with all
  screens behind a `Surface` state.
- `tailwind.config.ts` maps colors to `hsl(var(--x))`. `components.json` points
  Tailwind and shadcn to `src/index.css`.
- Auth is `AuthProvider` (`src/hooks/useAuth.tsx`) + `AuthGate`
  (`src/components/AuthGate.tsx`) + `src/proxy.ts` (T3). Keep the Bearer-token
  API calls and current auth behaviour.
- Existing APIs the shell uses:
  - `GET /api/workspace/projects` (Bearer token) for the project switcher.
  - `GET /api/workspace/settings` (Bearer token) returns `{ killSwitch }`.
  - `GET /api/workspace/nodes` (Bearer token) returns `{ status, nodes }`; it
    returns 503 with `offline` when the node table is not reachable.

## Work items, in order

### 1. Tokens and themes

- Create `src/styles/tokens.css` as the only file with color values. Use
  semantic tokens: surface 0 to 3, text 1 to 3, border, accent (live), warn,
  danger, info; status for draft, planned, awaiting_approval, running,
  needs_review, done, failed, cancelled; risk T0 to T3; trust L0 to L3; data
  class P0 to P2; focus ring; radius; spacing (4px base); type scale; motion
  (120ms and 200ms, disabled under `prefers-reduced-motion`).
- Two themes on `[data-theme]`: `ink` (dark, default) and `paper` (light).
  Extract the current values from `App.css` and the old paper tokens.
- Two accent variants on the same token set:
  - Variant A, "Ink and Sage": current identity (warm near-black, paper-white B
    tile, sage green live/ok, serif display headings).
  - Variant B, "Graphite and Amber": same tokens, warm amber accent.
- Map Tailwind colors and shadcn variables in `tailwind.config.ts` and
  `src/index.css` directly to `var(--token)` (not `hsl(var(--x))`). Update
  `components.json` if the CSS path changes.
- Delete `src/App.css`. Move global base styles into `src/index.css` with no
  color literals.
- Theme control: `next-themes` (installed) with `attribute="data-theme"`,
  values `ink` and `paper`, system default, no flash before paint. Add a small
  toggle in the shell.
- Add `scripts/check-contrast.mjs` and a test that checks WCAG AA contrast for
  text, buttons, focus ring, status, risk, trust and data-class tokens in both
  themes and both variants. Fix token values until it passes.

### 2. Fonts

- Use `next/font/google` (self-hosted at build; no runtime request):
  - Source Serif 4 for H1 display only.
  - Inter for UI sans.
  - JetBrains Mono for ids, diffs and logs.
- Expose `--font-serif`, `--font-sans`, `--font-mono` and map them in Tailwind.
- Remove the Google `@import` from `src/index.css`.

Note: `next/font/google` fetches fonts at build time, so builds need network.
That is true for Vercel and any CI runner.

### 3. Brand mark

- Add `BuddyMark` (for example `src/components/brand/BuddyMark.tsx`) as an
  inline SVG with the B converted to outline paths. No font dependency, no
  `<text>`.
- Use it in the AppShell sidebar, `/sign-in` and loading states.
- Delete `public/favicon.svg` when the old `src/App.tsx` goes. The tab icon is
  `src/app/icon.svg` (item 4).
- The sign-in page is a T3 path (`src/app/sign-in/**`). Keep changes there to
  the minimum (mark and token classes) so John can review them easily.

### 4. Icons, manifest and viewport

- One icon source: `src/app/icon.svg` (the same B as the mark).
- Generate PNGs from that SVG with a committed `scripts/build-icons.mjs` that
  reads `src/app/icon.svg`:
  - `src/app/apple-icon.png` (180)
  - `public/icons/icon-192.png`
  - `public/icons/icon-512.png`
  - `public/icons/icon-maskable-512.png` (safe zone around the B)
  Add `sharp` as a devDependency at the version already in the lockfile
  (0.35.6) so the script has a declared dependency. The script must be
  deterministic and use only local files.
- Add `src/app/manifest.ts` with name `Buddy`, short name `Buddy`,
  `start_url: '/today'`, `display: 'standalone'`, theme and background colors
  that match the `ink` theme, and the three public icons.
- Add `export const viewport: Viewport` in `src/app/layout.tsx` with `themeColor`
  for both themes, `viewportFit: 'cover'`, and `interactiveWidget:
  'resizes-content'` (confirm the exact field names and values in the Next docs
  before writing it).

### 5. Routes and AppShell

- Move to `src/app/(app)/`:
  - `layout.tsx`: server layout wraps `AuthProvider` + `AuthGate` + `AppShell`
    (auth wrapper is a client component).
  - `today/page.tsx`, `chat/page.tsx`, `work/page.tsx`, `code/page.tsx`,
    `library/page.tsx`, `settings/page.tsx`: each renders the shared
    `EmptyState` with the phase that will fill it (U2, U3, U4, U5, U6). No fake
    data, no placeholder counts.
  - `loading.tsx` and `error.tsx` in `(app)`, plus root `src/app/not-found.tsx`.
- `src/app/page.tsx` redirects to `/today` (server `redirect()`).
- Delete `src/app/page-client.tsx` and the old `src/App.tsx` once nothing
  imports them. **Move `test/chat-ui.test.mjs` assertions on purpose** to the
  new file that holds the chat UI, or keep only assertions that still apply
  until U2. Do not delete tests to get green.
- The six top-level destinations stay: Today, Chat, Work, Code, Library,
  Settings. No new top-level destination.
- The existing `/sign-in`, `/auth/callback` and `src/proxy.ts` keep working.
  The proxy matcher already protects all non-api routes.
- Risk to flag to John: U1 ships six empty routes, so the interim one-screen UI
  (including chat) is gone from `/` until U2 lands. The plan says to do this.
  If John wants chat live without a gap, stack U2 before merging U1 or hold U1
  deployment.

### 6. Shell chrome

- `AppShell`: sidebar or bottom bar at 375px, sidebar at 1280px, single
  breakpoint set from tokens; header with project switcher, kill-switch chip,
  node chip, theme toggle, command palette button; user menu with sign out.
- `ProjectSwitcher`: read projects from `GET /api/workspace/projects`; keep the
  selected project in the URL as `?project=<id>` (use `useSearchParams` and
  `router.replace`, no localStorage). Fall back to the first project only when
  the list has items. With no projects, show an honest empty state and point to
  the U5 create sheet. Remove the old fake `fallbackProjects` list.
- `KillSwitch` chip: computed from `GET /api/workspace/settings`. Values:
  on / off / unknown. Null or a failed request shows "Status unknown", never
  "off". No toggle here yet; the confirm toggle is U6.
- `Node` chip: computed from `GET /api/workspace/nodes`; 503 shows offline.
- `CommandPalette` skeleton: use `cmdk` (installed) in the existing Dialog.
  Opens with Meta/Ctrl+K and the header button. Lists the six destinations and
  the theme toggle. No fake task or project commands.
- Every control has hover, focus, active, disabled and pending states.

### 7. `/design` page

- Protected route under `(app)/design/page.tsx`, not in the main nav. It is
  reachable by URL.
- Renders every U1 component in default, loading, empty, error and disabled
  states, in both `ink` and `paper`, and both variants A and B:
  token swatches, type scale, BuddyMark, Button, Input, Textarea, Select,
  badges for risk, trust, data class and the eight task statuses, StatusChip,
  EmptyState, ErrorState and skeletons.
- Later phases add their components (TaskCard, ApprovalCard, ArtifactView,
  Timeline, DiffSummary, Composer, NodeCard, ConfirmSheet, etc.) to this page.
- It is the visual QA surface for the gate screenshots.

### 8. Lint tests

- `test/u1-design-rules.test.mjs`:
  - Fail on raw `#hex`, `rgb(` or `hsl(` in `src/**/*.{css,ts,tsx}` and
    `tailwind.config.ts` outside `src/styles/tokens.css`. Generated files and
    `node_modules` are excluded. Check existing shadcn components and fix any
    match (for example `sonner.tsx` or inline styles) instead of adding
    exemptions.
  - Fail on raw `<input` or `<textarea` in `src/**/*.tsx` outside
    `src/components/ui/**`. This is the rule that ends the white-box bug.
  - Check the six page files exist and the root redirects to `/today`.
  - Check `manifest.ts`, the viewport export, the icon files and the maskable
    icon exist.
- Add the same raw input rule to `eslint.config.js` with `no-restricted-syntax`
  for `JSXOpeningElement` names `input` and `textarea` outside the UI folder, so
  editors catch it too. The node test runs in `npm test`.
- Lint baseline today: `npm run lint` fails with 2 pre-existing
  `no-control-regex` errors in `src/lib/policy/egress.ts` and its copy in
  `supabase/functions/buddy-chat/policy/egress.ts`. Both are T3 and stay out of
  U1. Check the new raw input rule on changed files with `npx eslint <files>`.
  Do not claim `npm run lint` passes until a separate T3 change fixes those 2.
- `test/chat-ui.test.mjs` reads `src/App.tsx` as text. When that file moves or
  goes away, the test moves its assertions to the new file in the same commit.

### 9. Security headers (T3, `next.config.ts`)

- Add `headers()` in `next.config.ts`:
  - `Content-Security-Policy-Report-Only`: `default-src 'self'`;
    `script-src 'self'`; `style-src 'self' 'unsafe-inline'` (needed by Next and
    Radix styles for now); `img-src 'self' data: blob:`;
    `font-src 'self'`; `connect-src 'self' https://*.supabase.co wss://*.supabase.co`;
    `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`.
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  Use `frame-ancestors 'none'` for clickjacking; do not add `X-Frame-Options`.
- Keep it report-only in U1. Enforcing CSP needs a nonce in `src/proxy.ts`, which
  is also T3 and a separate change. Confirm the header names and matcher in the
  Next CSP guide.
- No analytics and no third-party scripts are added.

## Tests and checks to run

- `npm ci && npm run ci` (runs tests, the regression gate and the build).
- `npm test` includes the new U1 tests and the contrast check.
- `npm run gate:regression` must still pass 20/20.
- `npx eslint <changed files>` must reject a test raw `<input>` and pass on the
  U1 files. The full `npm run lint` has 2 pre-existing T3 errors (see item 8).
- Report first-load JS for `/today`, `/chat` and `/design` before and after.
- Confirm Vercel preview loads `/sign-in`, `/today` and `/design` (sign-in
  required for `/design`).

## Gate: John's checks

1. Pick Variant A or B from screenshots of `/design` at 375px, 768px and 1280px
   in both themes. After the pick, delete the other variant block and the
   variant switcher in a small follow-up commit on the same PR. The default is
   Variant A.
2. Confirm the tab icon shows on production after a hard refresh.
3. Check the Android install prompt appears (Chrome on Android, HTTPS origin).
4. Lighthouse mobile on `/today`: performance 90 or higher, accessibility 95 or
   higher, PWA installable. Paste the numbers.
5. Confirm no raw colors exist outside `src/styles/tokens.css`.
6. Review T3 files touched: `next.config.ts` (headers), `src/app/sign-in/**`
   (mark and tokens only), and any change to `src/proxy.ts` (none planned).
7. U2 starts after U1 merges.

## What automated checks cannot cover

- `npm run ci` runs `npm test`, `npm run gate:regression` and `npm run build`.
  `appveyor.yml` runs it on the free AppVeyor plan, once John connects the
  project. GitHub workflows are not used.
- Lighthouse, the Android install prompt and the production tab icon need a
  browser or a phone, so they stay with John.

## Restart list

- Local: run `npm ci` after adding the `sharp` devDependency, then restart
  `npm run dev`.
- Vercel: new preview build. Confirm the build downloads the three fonts through
  `next/font/google`.
- No database migrations and no Edge Function changes in U1.

## Out of scope for U1

- `apiFetch` client, error taxonomy, conversations, grounded chat contract (U2).
- Tasks, approvals, artifacts, signals, Realtime (U3).
- Code run views (U4).
- Library editors, memories, decisions, files (U5).
- Settings screens, pairing, trust changes (U6).
- Push notifications, offline banner, axe checks (U7).
- Auth changes, RLS changes, cookie sessions, chat streaming.
