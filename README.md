# Buddy

Buddy is John's private, Supabase-authenticated operating workspace for grounded project thinking, daily briefs, claims audits, and a private action trail.

## Security contract

- Browser code receives only the Supabase URL and publishable key. Model keys, the Supabase service-role key, database URL, and the allowlisted email are deployment-only environment variables.
- Google and GitHub OAuth are the only active sign-in methods. The Next.js proxy, API, and Edge Function independently validate the session and match its email to `BUDDY_ALLOWED_EMAIL`; a valid session alone is not enough.
- Every Buddy and legacy Proof File table has RLS. It requires both a record in `buddy_workspace_members` and a row owned by `auth.uid()`.
- The model gateway accepts only Groq or Gemini requests from that verified user. It does not expose a direct browser-to-provider path.

## Deploy safely

1. Set the server and Edge Function secrets listed in `.env.example` in Vercel/Supabase. Do not add them to `.env`, client variables, or git.
2. In **Supabase Dashboard → Authentication → URL Configuration**, set the Site URL to the deployed Buddy URL and add both `https://YOUR_DEPLOYED_DOMAIN/auth/callback` and `http://localhost:3000/auth/callback` as Redirect URLs.
3. In **Authentication → Providers**, enable Google and GitHub. Create an OAuth application with each provider, then paste that provider's Client ID and Client Secret into Supabase. For both providers, use `https://fuanoafqqoqscokxiozb.supabase.co/auth/v1/callback` as the provider-side callback URL. These credentials belong in the Supabase dashboard, never in this repository or Vercel.
4. Set `BUDDY_ALLOWED_EMAIL` in both Vercel and the Edge Function secrets to John's Google/GitHub email address. It must exactly match the email returned by the provider, apart from case.
5. Apply the schema: `supabase db push`.
6. After the first OAuth sign-in, add John's Supabase Auth user to the database allowlist. Replace the email and run:
   ```sql
   INSERT INTO public.buddy_workspace_members (user_id)
   SELECT id FROM auth.users WHERE lower(email) = lower('john@example.com');
   ```
7. Run the two verification queries at the end of `supabase/migrations/20260924150000_secure_buddy_workspace.sql`. They must show RLS enabled and policies that require membership plus ownership.
8. Configure Edge Function secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BUDDY_ALLOWED_EMAIL`, `GROQ_API_KEY`, and `GOOGLE_AI_API_KEY`. Optional model overrides: `GROQ_MODEL` (default `openai/gpt-oss-120b`) and `GOOGLE_MODEL` (default `gemini-3.8-flash`). Optional price overrides for the daily budget: `GROQ_INPUT_USD_PER_MTOK`, `GROQ_OUTPUT_USD_PER_MTOK`, `GOOGLE_INPUT_USD_PER_MTOK`, `GOOGLE_OUTPUT_USD_PER_MTOK`. See [docs/buddy-v8-chat-budget.md](docs/buddy-v8-chat-budget.md). Then deploy `buddy-chat` and `buddy-model-health` (`supabase functions deploy <name> --project-ref fuanoafqqoqscokxiozb`, keep `verify_jwt` on). The model health check uses the same Edge secrets and runs on the first Chat load after 24 hours, or when you press Check now in Chat; see [docs/buddy-v8-model-health.md](docs/buddy-v8-model-health.md).

## Phase 1 live verification

In an incognito window, visit the deployed URL and confirm that the sign-in screen is the only visible page. Sign in with the allowlisted Google or GitHub account, ask Buddy a question, and confirm it responds. Then sign out and reload the URL: the sign-in screen must appear again. A provider cannot work until its Client ID, Client Secret, and callback URL have been configured in the Supabase dashboard.

## BUDDY v7 Phase 1 foundations (migration and seed applied)

The migration and the Bud seed are applied to Supabase project `fuanoafqqoqscokxiozb`. The app is deployed on Vercel with all env keys set. The gateway deploy is the remaining step. Follow [docs/phase1-live-checklist.md](docs/phase1-live-checklist.md) for the live steps. In short:

1. **Applied.** Migration `buddy_v7_phase1_foundations` (version `20261222142815`) adds `buddy_settings`, `buddy_buds`, `buddy_repos`, `buddy_tasks`, append-only `buddy_task_events`, `buddy_artifacts`, `buddy_comments`, `buddy_approvals`, `buddy_trust`, `buddy_signals`, and provenance columns on `buddy_memories`. Each workspace member gets one `buddy_settings` row. A fresh project still runs `supabase db push` (or pastes `supabase/migrations/20261222120000_buddy_v7_phase1_foundations.sql` in the SQL editor).
2. **Applied.** The `coding` Bud row exists in `buddy_buds` with its 6 tools and settings row. A fresh project runs `npm run seed:buds` (needs `POSTGRES_URL`); check the files first with `node scripts/seed-buds.mjs --dry-run`.
3. **Open.** Deploy the gateway: `supabase functions deploy buddy-chat` (keep `verify_jwt` on). The live function is still version 4 with `verify_jwt: false`, so this step comes first. The function imports its own copy of the policy engine from `supabase/functions/buddy-chat/policy/`. After editing `src/lib/policy/`, run `npm run sync:policy` to refresh that copy.
4. **Applied.** Vercel production is READY at `main` `8b9b1cbd` with every env key the app reads. The Settings panel shows one control: the kill switch. While it is on, `buddy-chat` returns `503` with `paused: true`.
5. **Verified.** The verification queries at the end of the migration file were run: RLS is on for all 18 `buddy_*` tables, the expected policies exist, `buddy_task_events` is append-only, and `buddy_trust` is read-only for the app role. The signed-in RLS and append-only check is still open.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Use `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only for browser configuration. Keep all remaining values server-side. `npm test` runs the fast security regression suite; `npm run lint` and `npm run build` are required before deploy.
