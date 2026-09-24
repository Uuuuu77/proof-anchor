# Buddy

Buddy is John's private, Supabase-authenticated operating workspace for grounded project thinking, daily briefs, claims audits, and a private action trail.

## Security contract

- Browser code receives only the Supabase URL and publishable key. Model keys, the Supabase service-role key, database URL, and the allowlisted email are deployment-only environment variables.
- Email/password Supabase Auth is the active sign-in method. The API and Edge Function independently validate the session and match its email to `BUDDY_ALLOWED_EMAIL`; a valid session alone is not enough.
- Every Buddy and legacy Proof File table has RLS. It requires both a record in `buddy_workspace_members` and a row owned by `auth.uid()`.
- The model gateway accepts only Groq or Gemini requests from that verified user. It does not expose a direct browser-to-provider path.

## Deploy safely

1. Set the server and Edge Function secrets listed in `.env.example` in Vercel/Supabase. Do not add them to `.env`, client variables, or git.
2. Apply the schema: `supabase db push`.
3. Add John's existing Supabase Auth user to the database allowlist. Replace the email and run:
   ```sql
   INSERT INTO public.buddy_workspace_members (user_id)
   SELECT id FROM auth.users WHERE lower(email) = lower('john@example.com');
   ```
4. Run the two verification queries at the end of `supabase/migrations/20260924150000_secure_buddy_workspace.sql`. They must show RLS enabled and policies that require membership plus ownership.
5. Configure Edge Function secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BUDDY_ALLOWED_EMAIL`, `GROQ_API_KEY`, and `GOOGLE_AI_API_KEY`. Then deploy `buddy-chat`.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Use `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only for browser configuration. Keep all remaining values server-side. `npm test` runs the fast security regression suite; `npm run lint` and `npm run build` are required before deploy.
