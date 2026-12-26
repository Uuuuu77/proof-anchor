# Buddy

Buddy is John's private, Supabase-authenticated operating workspace for grounded
project thinking, daily briefs, claims audits and a private action trail.

## Current architecture (v9 P0)

- **One backend.** Chat runs in the Next.js route `POST /api/chat` with SSE.
  The old Supabase Edge gateway is a deny-all `401` stub. There is no public
  scrape path and no browser-to-provider path.
- **One sign-in path.** Supabase OAuth (Google or GitHub) sends the browser to
  `GET /auth/callback`. That server route exchanges the PKCE code once and
  writes the session cookies.
- **One allowlist.** `requireOwner()` needs a valid session and a row in
  `buddy_workspace_members` for `auth.uid()`. Every page, API route and the
  proxy uses it. A bearer user token is accepted for scripts only.
- **One data path.** Request handlers use `@supabase/ssr` with the user session
  and RPCs. RLS applies. No `pg` client and no service-role key is used in a
  request.
- **Chat gates.** The `buddy_start_chat_turn` RPC locks settings, checks the
  kill switch and a 20-per-minute limit, reserves the daily budget atomically
  and saves the user message before the model call. Finish saves the assistant
  message, the `model_call` event and the settled hold in one transaction.
- **Health.** `GET /api/health` is owner-only. It checks the database, both
  providers, the model IDs and whether env names are present.

The Today, Work, Code, Library and Settings pages remain placeholders. Their
nav items are hidden until those phases make them work.

## Environment

Browser-safe values:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Server-only values:

- `GROQ_API_KEY`
- `GOOGLE_AI_API_KEY`

Optional:

- `GROQ_MODEL` (default `openai/gpt-oss-120b`)
- `GOOGLE_MODEL` (default `gemini-3.8-flash`)
- `GROQ_INPUT_USD_PER_MTOK`, `GROQ_OUTPUT_USD_PER_MTOK`
- `GOOGLE_INPUT_USD_PER_MTOK`, `GOOGLE_OUTPUT_USD_PER_MTOK`
- `POSTGRES_URL` for `npm run seed:buds` only

The app does not need a service-role key, a database URL or
`BUDDY_ALLOWED_EMAIL` at runtime. The member table is the allowlist. Keep all
key values out of git and out of browser variables. See [.env.example](.env.example).

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The root sends you to `/chat`; a signed-out visitor
goes to `/sign-in`.

## Checks

```bash
npm test
npm run gate:regression
npm run lint
npm run typecheck
npm run build
npm audit --omit=dev
```

`npm run build` runs `npm run verify:models --if-configured`. With provider keys
present, a model ID that the live provider list does not contain stops the
build. Run `npm run verify:models` for the strict check.

After a deploy, run smoke with a short-lived owner access token:

```bash
SMOKE_ACCESS_TOKEN='<owner access token>' npm run smoke -- https://proof-anchor.vercel.app
```

Smoke fails unless unauthenticated requests get `401`, an authenticated
`POST /api/chat` returns text, and the new conversation has exactly 2 message
rows. The script never prints the token. Do not commit a session.

## Deploy P0 after John merges

No step below is approved to run automatically.

1. Apply `supabase/migrations/20261226130000_buddy_v9_p0_runtime.sql`. It is
   additive and must come after `20261226120000_buddy_v8_model_health.sql`. Use
   the SQL editor, or `supabase db push` only with John's approval. Never run
   `db reset` or a `DROP` on the shared project.
2. Deploy the deny-all stub and keep `verify_jwt` on:
   `supabase functions deploy buddy-chat --project-ref fuanoafqqoqscokxiozb`.
   Then check that a no-login POST to the function URL returns `401` with no
   provider error.
3. In **Supabase Dashboard → Authentication → Providers**, disable email/password
   signup and sign-in. Keep Google and GitHub.
4. Confirm John's Auth user is in `public.buddy_workspace_members`. If it is
   not, ask John which account is his before adding a row.
5. In **Authentication → URL Configuration**, set the Site URL to the deployed
   URL and add `https://YOUR_DEPLOYED_DOMAIN/auth/callback` and
   `http://localhost:3000/auth/callback` as Redirect URLs. Use
   `https://fuanoafqqoqscokxiozb.supabase.co/auth/v1/callback` as the
   provider-side callback.
6. Set the Vercel env values above, then deploy `main`.
7. Sign in as the owner and open `/api/health`. Database, env and both providers
   must pass.
8. Run smoke and ask one real question. Check that the conversation has 2 new
   `buddy_messages` rows and one `model_call` event with model, tokens and cost.

## Docs

- [BUDDY v9 P0: sign-in and chat work](docs/buddy-v9-p0.md) — fact re-check,
  changes, migration, approvals, verification and risks.
- [Phase 1 live checklist](docs/phase1-live-checklist.md) — historical; the
  v9 P0 doc replaces its Edge gateway steps.
- [v8 model health](docs/buddy-v8-model-health.md) — historical; the probe now
  runs in `/api/workspace/model-health`.
- [v8 chat budget](docs/buddy-v8-chat-budget.md) — historical; spend now settles
  through the P0 RPCs.
