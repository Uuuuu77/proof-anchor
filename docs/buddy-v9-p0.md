# BUDDY v9 P0: sign-in and chat work

Status: DONE_WITH_CONCERNS. Code, tests and build pass. No production action
has run. Live chat is not verified.

Branch: `buddy-v9-p0`. PR: from this branch into `main`. John merges.

## Section 1 re-check: plan facts against the live project and code

Checked on 2026-12-26.

| Plan fact | What I found | Difference |
| --- | --- | --- |
| The old public `buddy-chat` gateway accepts unauthenticated calls and uses a retired model | The live function returns `500` with the retired model `llama-3.3-70b-versatile`. A no-login call does not reach a provider answer. | The public path is broken, not a working scrape proxy. It must still be retired and locked. |
| A model health Edge Function exists | The live URL returns `404`. `buddy-model-health` was never deployed, or is gone. | Docs said it was deployed. The P0 code removes it and moves the probe to the owner-only Next.js route. |
| The root sends a visitor to `/sign-in` | Confirmed: `/` redirected to `/sign-in`. | The plan expected `/today`. P0 sends signed-in users to `/chat`. |
| The auth callback is a client page | Confirmed: `src/app/auth/callback/page.tsx` exchanged the code in the browser. | P0 replaces it with a server route and disables browser URL detection. |
| Workspace API routes return `401` without a session | Confirmed. | No difference. |
| The database, Auth users and RLS can be re-checked from this workspace | Not possible. The legacy service-role JWT is disabled, the database host does not resolve here, and the local allowlist value is the placeholder `test@example.com`. | DB facts stay unverified. The migration and RLS proof need John to run them, or a working owner session. |
| The old gateway has a copied policy folder and a sync script | Confirmed in code. | P0 deletes both. One policy engine remains in `src/server/policy`. |
| Production dependencies have known vulnerabilities | `npm audit --omit=dev` reports 0 after the upgrade. | No open vulnerability. |

## What P0 changes

- **One backend.** Chat runs in `POST /api/chat`. The `buddy-chat` Edge Function
  is a deny-all `401` stub. `buddy-model-health`, the copied policy folder and
  `npm run sync:policy` are gone.
- **One auth rule.** `requireOwner()` needs a valid Supabase session and a row
  for `auth.uid()` in `buddy_workspace_members`. Every page, API route and the
  proxy uses it. The old `buddy_access_token` cookie path is removed. A bearer
  user access token is accepted for scripts and smoke tests only; it still goes
  through RLS.
- **One data path.** Request handlers use `@supabase/ssr` with the user session
  and RPCs. No `pg` client and no service-role key in a request handler.
- **Callback.** `GET /auth/callback` exchanges the PKCE code once on the
  server, writes the cookies on the redirect and sends the user to `/chat` (or
  a safe `next` path).
- **Chat turn.** `POST /api/chat` checks the owner, validates a zod body, then
  calls `buddy_start_chat_turn`. That RPC locks settings, checks the kill
  switch and the 20-per-minute limit, reserves budget atomically, saves the user
  message and inserts a 2-minute hold. The route then loads context, streams the
  requested provider, falls back only before any text, and calls
  `buddy_finish_chat_turn`. Finish saves the assistant message, writes one
  `model_call` event with model, tokens and cost, and settles the hold. A
  stop or failure saves partial text with `stopped: true`, or releases the hold.
- **Retry.** `{ conversationId, retryOf }` retries the newest user message with
  no duplicate prompt. A turn already in progress returns `409`.
- **Errors.** Signed out, not a member, paused, over budget, rate limited,
  provider down and database down return a real message, a safe `code` and a
  `nextStep`. Provider errors stay in server logs and `buddy_task_events`.
- **Health.** `GET /api/health` is owner-only. It reports database reachability,
  each provider probe, the configured model IDs and whether env names are
  present. It never returns values.
- **Shell.** Only `/chat` is in the nav. The Today, Work, Code, Library and
  Settings pages still exist for their phases, but their nav items are hidden
  because they do not work yet. The disabled "New project" item is removed.
- **Tests.** 238 behavior tests, including the chat SSE path, retry, stop,
  fallback, finish failure, auth callback, membership gate, migrated workspace
  routes, same-origin writes, the health route and smoke script.
- **Build guard.** `prebuild` runs `verify:models --if-configured`. A missing
  provider key skips the check with a message. With keys, a model ID that the
  provider does not list stops the build. Use `npm run verify:models` for the
  strict check.

## Migration

File: `supabase/migrations/20261226130000_buddy_v9_p0_runtime.sql`.

This is additive. Apply it after `20261226120000_buddy_v8_model_health.sql`.
Do not run `supabase db push`, `db reset` or any `DROP` on the shared project
without John's approval. Paste the SQL in the Supabase SQL editor if John
prefers that.

It adds:

- `buddy_budget_reservations` with owner-scoped RLS, one open hold per turn and
  a 2-minute expiry.
- An insert policy on `buddy_model_health` so the user-scoped route can save
  probe rows through RLS.
- Three `SECURITY INVOKER` RPCs: `buddy_start_chat_turn`,
  `buddy_finish_chat_turn`, `buddy_fail_chat_turn`.
- Indexes for messages, conversations and open holds.

Verification queries are at the end of the file. Paste their output in the PR.

## Production actions waiting for approval

None of these has run.

1. Apply the migration above.
2. Deploy the deny-all stub:
   `supabase functions deploy buddy-chat --project-ref fuanoafqqoqscokxiozb`.
   Keep `verify_jwt` on. Then check that a no-login POST returns `401` and no
   provider error.
3. In Supabase **Authentication → Providers**, disable email/password signup
   and email/password sign-in. Keep Google and GitHub. The P0 code does not
   change dashboard settings.
4. Confirm the owner row: `select user_id from public.buddy_workspace_members`.
   It must contain John's Auth user. If it does not, ask John which account is
   his before adding a row.
5. Set the Vercel env values in the next section, then deploy the app.
6. Run `npm run smoke -- https://proof-anchor.vercel.app` with a short-lived
   owner `SMOKE_ACCESS_TOKEN`. Never commit or print the token.

## Environment variables

Required in Vercel:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `GROQ_API_KEY`
- `GOOGLE_AI_API_KEY`

Optional:

- `GROQ_MODEL` (default `openai/gpt-oss-120b`)
- `GOOGLE_MODEL` (default `gemini-3.8-flash`)
- `GROQ_INPUT_USD_PER_MTOK`, `GROQ_OUTPUT_USD_PER_MTOK`
- `GOOGLE_INPUT_USD_PER_MTOK`, `GOOGLE_OUTPUT_USD_PER_MTOK`
- `POSTGRES_URL` for `npm run seed:buds` only

No service-role key, database URL, Edge secret or `BUDDY_ALLOWED_EMAIL` is
needed by the app at runtime. The member table is the allowlist.

## Verification

Passed here:

- `npm test`: 238 tests, 238 pass, 0 fail.
- `npm run gate:regression`: 20/20 golden tasks.
- `npm run lint`: 0 errors, 14 existing fast-refresh warnings in UI files.
- `npm run typecheck`: pass.
- `npm run build`: pass; `/`, `/chat`, `/sign-in`, `/auth/callback`,
  `/api/chat`, `/api/health` and the workspace routes build.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `git diff --check`: clean.

Not verified:

- No migration, Edge deploy, Auth setting, Vercel deploy or live request ran.
- No true RLS test against Postgres ran. The migration is checked statically and
  by unit tests only.
- `npm run smoke` was not run against the live app. Its logic is tested against
  a local fake HTTP server.
- I did not view the chat UI in a browser. The code, tests and build pass, but
  the streaming bubble, Stop, Retry and error text need a live look.
- The daily model check has no scheduler. It runs on the first Chat load after
  24 hours, or when Check now is pressed. A daily cron is still a gap.

## Risks

- The RPCs are new SQL. A live apply can fail on a policy or grant detail that a
  static check cannot see.
- The membership RPC adds one database read to each protected request. If that
  read fails, the app fails closed.
- The health route probes both providers on each call. It is owner-only, but a
  loop of calls costs provider quota.
- A held budget reservation releases after 2 minutes. A crashed server process
  cannot hold budget forever, but a long model call can outlive the hold.
- The chat route stores the user message before the model call. A provider
  failure leaves the user message in history with no assistant reply; Retry is
  the recovery path.

## Score

7/10 for P0.

The code path is complete, single, owner-gated and covered. The remaining
points are live proof: migration apply, stub deploy and 401 check, Auth settings,
a real owner session, smoke against production, true RLS output and a browser
look. Until John approves and runs those steps, chat is not proven live.

## Deploy order after merge

1. Apply the migration (after the v8 model health migration).
2. Deploy the `buddy-chat` stub and verify anon `401`.
3. Disable email/password sign-in and signup.
4. Set Vercel env.
5. Deploy the app from `main`.
6. Check `/api/health` while signed in as the owner.
7. Run smoke with an owner token.
8. Ask one real question, then check 2 new `buddy_messages` rows and one
   `model_call` event with tokens and cost.
