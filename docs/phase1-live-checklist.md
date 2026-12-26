# Phase 1 live checklist

> **Superseded by v9 P0.** The Edge gateway, its secrets and the
> `sync:policy` step are retired. Chat now runs in `/api/chat`, and the
> `buddy-chat` function is a deny-all stub. Use
> [buddy-v9-p0.md](buddy-v9-p0.md) for the current deploy steps. This page is
> kept as history.

Run these steps after PR #25 is merged. The baseline is BLOCKED until step 1 passes.
Paste the output of each step into the PR or the chat.

State on 2026-12-22: steps 2 and 3 are applied, and step 4 is deployed with a complete Vercel env. Step 1 is open. Steps 5 and 6 are open.

## 1. Redeploy `buddy-chat` (baseline check 2)

**Open.** The live function is version 4 with `verify_jwt: false`. A no-login probe returns `500 {"error":"Invalid API Key"}`.

Set the Edge secrets for `buddy-chat` in the Supabase dashboard:
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BUDDY_ALLOWED_EMAIL`, `GROQ_API_KEY`, `GOOGLE_AI_API_KEY`.
Optional model overrides: `GROQ_MODEL` (default `openai/gpt-oss-120b`) and
`GOOGLE_MODEL` (default `gemini-3.8-flash`). Optional price overrides for the
daily budget: `GROQ_INPUT_USD_PER_MTOK`, `GROQ_OUTPUT_USD_PER_MTOK`,
`GOOGLE_INPUT_USD_PER_MTOK`, `GOOGLE_OUTPUT_USD_PER_MTOK`. See
[buddy-v8-chat-budget.md](buddy-v8-chat-budget.md).
Check both provider keys first. The old live function reported both as invalid.

```bash
npm run sync:policy
supabase functions deploy buddy-chat --project-ref fuanoafqqoqscokxiozb
```

Do not pass `--no-verify-jwt`. `verify_jwt` must stay on.

`supabase/config.toml` already sets `verify_jwt = true`.

Probe with no login. It must return 401 or `{"error":"Unauthorized"}`, with no provider error:

```bash
curl -s -i -X POST https://fuanoafqqoqscokxiozb.supabase.co/functions/v1/buddy-chat \
  -H 'Content-Type: application/json' -d '{"prompt":"hi"}'
```

Until step 2 runs, a signed-in chat returns `503` with `paused: true`, because the gateway cannot read `buddy_settings` and fails closed.

## 2. Apply the migration

**Applied on 2026-12-22.** Migration `buddy_v7_phase1_foundations`, version `20261222142815`. The verification queries ran and passed: RLS on all 18 `buddy_*` tables, the expected policies, the `buddy_memories` provenance columns, the append-only trigger, and revoked update/delete on `buddy_task_events`.

```bash
supabase db push --project-ref fuanoafqqoqscokxiozb
```

Or paste `supabase/migrations/20261222120000_buddy_v7_phase1_foundations.sql` in the SQL editor.

## 3. Seed the Bud registry

**Applied on 2026-12-22.** The `coding` Bud row exists with runner `github-actions`, memory namespace `bud:coding`, data classes P0 and P1, 6 tools, and `enabled = true`. Its workspace member and settings row exist.

Needs `POSTGRES_URL` or `POSTGRES_PRISMA_URL` in your shell. `--dry-run` needs no database.

```bash
node scripts/seed-buds.mjs --dry-run
npm run seed:buds
```

## 4. Deploy the app

**Done.** Vercel production is READY at `main` `8b9b1cbd`. The env keys are complete: `BUDDY_ALLOWED_EMAIL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`), and `POSTGRES_URL`/`POSTGRES_PRISMA_URL`.

Deploy the merged branch on Vercel. Then open https://proof-anchor.vercel.app and sign in.

## 5. Verify the kill switch

1. Open **Settings** and turn **Kill switch** on.
2. Ask Buddy a question. The chat must show the paused message (`Buddy is paused. Turn off the kill switch in settings to resume.`), and the network call to `/api/buddy/chat` or `buddy-chat` must return `503` with `paused: true`.
3. Turn **Kill switch** off. Ask again. Buddy must answer.

## 6. Check RLS and append-only events

Run the verification queries at the end of the migration file in the SQL editor.
They must show RLS enabled on all `buddy_*` tables and the expected policies.

Then check that `buddy_task_events` cannot be changed. Ask Buddy a question first so the table has at least one row. Then run this as a signed-in user (not the service role):

```sql
UPDATE public.buddy_task_events SET event_type = 'tampered';
DELETE FROM public.buddy_task_events;
```

Both must fail. `UPDATE` hits the append-only trigger. `DELETE` is refused because the update and delete rights are revoked.

## Done when

- Step 1 probe returns 401, and a signed-in chat question gets a real answer (baseline checks 1 and 2).
- Steps 2 to 6 pass, and the kill switch and RLS output are pasted as evidence.
