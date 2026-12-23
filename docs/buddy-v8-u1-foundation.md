# BUDDY v8: Phase U1 foundation

Status: DONE_WITH_CONCERNS. The code is on `buddy-v8-u1-foundation` and the PR
waits for John. The gate checks need a signed-in browser or a phone, so John
must run them. Three concerns are listed at the end; the chat gap needs his call.

Branch: `buddy-v8-u1-foundation`, cut from `main` `3d3fe17` (the U0 merge plus
the AppVeyor follow-up PR #53). One PR for U1.

## What changed

- `src/styles/tokens.css` is the only file with color values. It holds semantic
  channels for surfaces, text, borders, signals, the eight task statuses, risk
  T0 to T3, trust L0 to L3, data class P0 to P2, the focus ring, radius, spacing
  base, type scale and the two motion durations. `rgb(var(--token))` is never
  written outside this file: composed colors live here as `--color-*`.
- Two themes on `[data-theme]`: `ink` (dark) and `paper` (light). `light` and
  `dark` are aliases, so the system preference picks the right tokens on the
  first paint.
- Two accent variants on the same tokens: A "Ink and Sage" (default) and B
  "Graphite and Amber", set with `data-accent`.
- Fonts from `next/font/google`, self-hosted at build: Source Serif 4 for
  headings, Inter for UI, JetBrains Mono for ids and logs. The runtime Google
  Fonts `@import` is gone.
- `BuddyMark` is one inline SVG with the B as outline paths. `src/app/icon.svg`
  uses the same path string, and a test keeps them equal.
- `scripts/build-icons.mjs` builds `src/app/apple-icon.png` and the three public
  icons from that SVG. The script is committed and uses local files only.
- `src/app/manifest.ts` sets name, `start_url: '/today'`, `standalone`, theme and
  background colors read from the tokens, and the three icons.
- `src/app/layout.tsx` exports `viewport` with `themeColor` for both themes,
  `viewportFit: 'cover'` and `interactiveWidget: 'resizes-content'`.
- Routes under `src/app/(app)/`: Today, Chat, Work, Code, Library, Settings and
  `/design`. Each destination shows one shared `EmptyState` with the phase that
  fills it. `/` redirects to `/today`. `loading.tsx` and `error.tsx` sit in the
  group, and root `not-found.tsx` exists.
- `AppShell`: sidebar from 1024px, bottom bar below that, header with project
  switcher, kill-switch chip, node chip, theme toggle and command palette button,
  and a user menu with sign out. The palette opens with Meta/Ctrl+K and lists
  the six destinations and the theme toggle.
- `ProjectSwitcher` reads `GET /api/workspace/projects` with the Bearer token and
  keeps the choice in the URL as `?project=<id>`. With no projects it says so and
  points to the U5 create sheet. The fake project list is gone.
- `KillSwitchChip` and `NodeChip` read their APIs. A failed kill-switch read
  shows "Status unknown", never "off". A 503 from the node table shows offline.
- `/design` renders tokens, the type scale, the mark, buttons, fields, badges for
  status, risk, trust and data class, the empty and error states and skeletons,
  in both themes and both variants. It is reachable by URL only, not from the nav.
- `next.config.ts` adds CSP in report-only form plus `nosniff`,
  `Referrer-Policy` and `Permissions-Policy`.
- Deleted: `src/App.tsx`, `src/App.css`, `src/app/page-client.tsx`,
  `public/favicon.svg`. The auth gate styles moved into `src/index.css` with
  token values only.

## Test changes, on purpose

The interim UI is gone, so six tests that read `src/App.tsx` as text moved:

- `test/chat-ui.test.mjs`: the helper tests stay. The thread-text assertion
  returns with the U2 composer, and the file now guards that `src/App.tsx` is
  gone.
- `test/u0-cleanup.test.mjs`: reads `ProjectSwitcher` for the disabled create row
  and the missing `window.prompt`, and asserts `src/App.tsx` is absent.
- `test/security-contract.test.mjs`: reads `AppShell` for the sign-out control.
- `test/buddy-node.test.mjs`: reads `NodeChip` and checks the same offline rule.
- `test/phase1-contract.test.mjs`: reads `KillSwitchChip` for the read and keeps
  the settings route's PUT checks. The toggle itself is U6.
- `test/trace-review-contract.test.mjs`: keeps every migration and API check, and
  asserts the trace surface is not faked in U1. It returns with Work in U3.

New `test/u1-design-rules.test.mjs` fails on a raw color outside the token file,
a raw `<input>` or `<textarea>` outside `src/components/ui`, a missing
destination, a missing manifest, viewport or icon file, a mark path that differs
from the icon, and a contrast failure. The same raw field rule is in
`eslint.config.js`; `npx eslint` rejects a test file with a raw `<input>`.

## Evidence

| Check | Result |
| --- | --- |
| `npm test` | Pass: 141 tests, 141 pass, 0 fail. |
| `npm run gate:regression` | Pass: 20/20 golden tasks. |
| `npm run build` | Pass. All six destinations, `/design`, `/manifest.webmanifest`, `/icon.svg` and `/apple-icon.png` build. |
| `node scripts/check-contrast.mjs` | Pass: 140/140 pairs meet WCAG AA in both themes and both variants. |
| `npm run lint` | Fails with the same 2 pre-existing `no-control-regex` errors in `src/lib/policy/egress.ts` and its Supabase copy. Both are T3 and untouched. No new errors. |
| First-load JS, `/today` | 861,753 bytes uncompressed. Before (U0 `/`): 746,101. Change: +115,652. |
| First-load JS, `/chat` | 861,753 bytes uncompressed (same shell). |
| First-load JS, `/design` | 894,948 bytes uncompressed. |
| Dev server, `/` | 307 to `/sign-in`. |
| Dev server, `/sign-in` | 200. |
| Dev server, `/icon.svg` | 200. |
| Dev server, `/manifest.webmanifest` | 200 with the expected JSON and `#111114` colors. |
| Response headers on `/sign-in` | CSP report-only, `nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy` all present. |

The dev server check could not open the shell, `/today` or `/design`, because
this workspace has no Supabase environment values and no session. The proxy
sends those routes to `/sign-in` by design. I did not look at the shell in a
browser, so its layout and the `/design` states are unverified visually.

## Concerns for John

1. **Chat gap, his call.** U1 ships six empty destinations. The working chat
   screen that used to live at `/` is gone until U2. Options: stack U2 before
   merging U1, or hold the U1 deploy. The PR description asks for the choice.
2. **Two interim screens go quiet until their phases.** The trace review surface
   returns with Work in U3, and the kill-switch toggle returns with Settings in
   U6. Their APIs are unchanged and still tested.
3. **First-load JS grew by about 116 KB on the shell.** The Radix dropdown,
   `next-themes` and the icon set add to the old single screen. The command
   palette already loads on demand. It is still under 900 KB uncompressed.

## T3 files touched

- `next.config.ts`: security headers.
- `src/proxy.ts`: the matcher now lets `manifest.webmanifest` and `.ico` /
  `.webmanifest` files through without a session. The manifest is public and has
  no user data. Without this, the browser cannot install the app.
- `src/app/sign-in/**`: one import removed (`App.css`). The auth classes now use
  tokens. No auth behaviour changed.

## What to restart

- Local: run `npm ci` (the `sharp` devDependency was added), then stop and start
  `npm run dev`.
- Vercel: a new preview build. The build downloads the three fonts through
  `next/font/google`, so it needs network.
- No database migrations and no Edge Function changes.
