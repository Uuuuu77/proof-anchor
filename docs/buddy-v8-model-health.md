# BUDDY v8: Daily chat model health check

> **Superseded by v9 P0.** The `buddy-model-health` Edge Function is deleted.
> The probe now runs in the owner-only Next.js route
> `/api/workspace/model-health`, and its rows are saved through RLS. See
> [buddy-v9-p0.md](buddy-v9-p0.md). This page is kept as history.

Status: ready for review on branch `buddy-v8-model-health` (PR #60). The
Check now follow-up is on branch `buddy-v8-model-health-check-now`, stacked on
PR #60.

## Problem

The chat gateway used retired model IDs and failed only when John sent a
prompt. There was no earlier warning and no stored record of whether the
configured Groq and Google models still answer.

## What shipped

- New Edge Function `supabase/functions/buddy-model-health/index.ts`. It checks
  the session and allowlisted email the same way as `buddy-chat`, then probes
  both providers with the configured model IDs:
  - Groq uses `GROQ_MODEL` or the default `openai/gpt-oss-120b`.
  - Google uses `GOOGLE_MODEL` or the default `gemini-3.8-flash`.
  - Each probe sends the prompt `Reply with the single word OK.` and stops
    after 8 seconds.
  - A probe passes when the HTTP call succeeds and the reply has text. Any
    error, timeout, or empty reply is a fail. Error text is cleaned and capped
    at 300 characters. Network errors use a fixed message, and key-like values
    are redacted, so a request URL or API key cannot reach the table or banner.
  - Google thinking parts are ignored and are not counted as answer text.
  - The two probes run at the same time. There is no fallback between
    providers, so each provider gets its own result.
- New table `public.buddy_model_health` in
  `supabase/migrations/20261226120000_buddy_v8_model_health.sql`. Each run
  stores one row per provider with model, pass or fail, error, latency and
  time. The table has owner-scoped RLS for reads. The app role cannot insert,
  update or delete rows; the server route writes them with the server database
  connection.
- Route `src/app/api/workspace/model-health/route.ts`. Both methods need the
  allowlisted user.
  - `GET` reads the latest rows. If either provider has no row or its latest
    check is at least 24 hours old, it calls the Edge Function with the user's
    session, saves both results, then returns the state. There is no cron job
    and no GitHub workflow.
  - `POST` is the manual Check now action. It runs the probe even when the last
    check is fresh, saves both results, then returns the state. If the probe
    cannot run, it returns the last state with a `checkError` message.
- New helper `src/lib/modelHealth.ts` validates the probe response, decides if
  a check is due and builds the state: `ok`, `failed`, `stale` or `unknown`.
- New `ModelHealthBanner` in `src/components/chat/ModelHealthBanner.tsx`, shown
  at the top of the chat panel. It shows:
  - `Models OK`: both pass, with the model IDs and check time.
  - `Model check failed`: the failed provider, its model and error text.
  - `Model check is stale`: the 24-hour check could not run; the last saved
    result and the error show.
  - `Model health: not checked yet` or `Model health: unavailable`.
  - A Check now button in the banner calls the `POST` route. It is disabled
    while the probe runs and updates the banner from the response. If the
    probe cannot run or save, the banner keeps the current state and shows the
    error.
- `supabase/config.toml` sets `verify_jwt = true` for `buddy-model-health`.

## How the daily run works

The route runs the check when it is due. The Chat page loads that route when it
opens, so the check runs on the first Chat visit after 24 hours. It does not
run while no one opens Chat. This is deliberate: it uses the same Edge secrets
as chat and needs no extra scheduler or secret. If the check cannot run, the
last saved state stays visible and is marked `stale` or `unknown` with a
`checkError` message. A stored failure stays visible until a later run passes.

The Check now button runs the same probe at any time, without the 24-hour
wait. Use it right after changing `GROQ_MODEL`, `GOOGLE_MODEL`, or a provider
key. Each press makes up to two provider calls, still outside the chat budget.

## Boundaries

- The chat gateway (`buddy-chat`) and its API are unchanged.
- No new Edge secret is required. `buddy-model-health` uses `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `BUDDY_ALLOWED_EMAIL`, `GROQ_API_KEY` and
  `GOOGLE_AI_API_KEY`, plus the optional `GROQ_MODEL` and `GOOGLE_MODEL` that
  `buddy-chat` already uses.
- The probes do not pass through the kill switch or the chat budget gate. They
  are not written to `buddy_task_events` and do not count toward the daily chat
  budget. One automatic run makes two small provider calls at most, and each
  Check now press makes up to two more.
- The Check now action can run the probe at any time for the allowlisted
  owner. It bypasses the 24-hour wait. To make the next Chat load run the
  automatic check, delete the owner's rows or wait 24 hours.
- No pruning of old rows. Two rows per day is small; the route reads the latest
  20 rows.
- No new destination. No fake data.

## What to deploy

This follow-up adds only the `POST` route, the Check now button, tests and
docs. Once PR #60 and its migration and Edge Function are deployed, deploy the
app on Vercel. The same app deploy applies once both PRs are merged. The steps
below cover the full feature.

1. Merge PR #60, then this follow-up.
2. Apply the migration:
   `supabase db push --project-ref fuanoafqqoqscokxiozb`, or paste
   `supabase/migrations/20261226120000_buddy_v8_model_health.sql` in the SQL
   editor.
3. Deploy the new function:
   `supabase functions deploy buddy-model-health --project-ref fuanoafqqoqscokxiozb`.
   Keep `verify_jwt` on. `supabase/config.toml` sets it.
4. Confirm the Edge secrets for `buddy-model-health` exist. They are the same
   secrets the chat gateway uses. No new secret is required.
5. Deploy the app on Vercel from `main` so the new route and the Chat banner
   are live.
6. Open Chat and sign in. On the first load with no recent rows, both probes
   run and the banner shows `Models OK` with the model IDs and time. Then ask
   Buddy a question to confirm chat still works. Check the saved rows:

   ```sql
   select provider, model, status, error, latency_ms, checked_at
   from public.buddy_model_health
   order by checked_at desc
   limit 4;
   ```

   To see the failure state, break `GROQ_MODEL` in the Edge secrets, wait for
   the Edge Function to pick up the secret (redeploy it if needed), and press
   Check now in the Chat banner. The banner must show `Model check failed`
   with the provider, model and provider error. Then restore the secret, wait
   for the Edge Function to pick it up, and press Check now again. The banner
   must return to `Models OK`. Do not leave the bad model in place.

## T3 files touched

- `supabase/migrations/20261226120000_buddy_v8_model_health.sql`: new table.
- `supabase/functions/buddy-model-health/index.ts`: new Edge Function.
- `supabase/config.toml`: `verify_jwt = true` for the new function.
- This Check now follow-up touches no T3 files.

## Evidence

- `npm test`: 213 tests, 213 pass, 0 fail. New `test/model-health.test.mjs`
  covers the probe contract, model ID overrides, provider errors, empty
  replies, timeouts, auth, response validation, the 24-hour rule, state
  building, route caching and saving, probe failure paths, Check now, and the
  wiring.
- `npm run gate:regression`: 20/20 golden tasks.
- `npm run build`: passes, and lists `/api/workspace/model-health`.
- `npx eslint` on the changed app, route, banner and test files: clean.
- Not tested live: this workspace has no live Groq or Google key, no Supabase
  session and no database access. Provider replies are verified with stubs
  only. I did not view the banner or click Check now in a browser. Steps 6
  above are still needed.
