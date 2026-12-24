# BUDDY v8: Chat model ID refresh

Status: ready for review. Fixes the chat error
`The model llama-3.3-70b-versatile does not exist or you do not have access to it.`

## Root cause

The chat gateway had two hard-coded model IDs, and both were retired by the
providers:

| Provider | Old model ID | Shut down | Current ID used now |
| --- | --- | --- | --- |
| Groq | `llama-3.3-70b-versatile` | August 16, 2026 (free and developer keys) | `openai/gpt-oss-120b` |
| Google | `gemini-2.0-flash` | June 1, 2026 | `gemini-3.8-flash` |

Groq recommends `openai/gpt-oss-120b` for Llama 3.3 70B Versatile. Google
recommends Gemini 3.8 Flash for Gemini 2.0 Flash. Because both IDs were stale,
the Groq call failed and the Google fallback could not answer either.

## Changes

- `supabase/functions/buddy-chat/index.ts` now defaults to
  `openai/gpt-oss-120b` for Groq and `gemini-3.8-flash` for Google.
- Optional Edge secrets `GROQ_MODEL` and `GOOGLE_MODEL` override the defaults.
  A future retirement then needs a secret change, not a code change.
- The Gemini request no longer sends `generationConfig.temperature`. Gemini 3.6
  and later ignore it and will reject it in a future release.
- `buds/coding/BUD.md` lists the current model IDs in `model_policy`.
- Tests assert the default IDs, both overrides, the Gemini request body and the
  absence of the retired IDs. Docs and tests are in the same commit.

## Boundaries

- The gateway still calls only Groq or Google. The policy gates, auth check,
  budget check, provider allowlist and fallback order are unchanged.
- No new destination, no fake data, no database migration.
- `buddy_buds.model_policy` in the database still has the old text until
  `npm run seed:buds` runs. The gateway reads only `providers` from that row, so
  runtime chat is not blocked. Run the seed to keep the registry in sync.

## What to deploy

1. Merge the PR.
2. Deploy the gateway: `supabase functions deploy buddy-chat --project-ref fuanoafqqoqscokxiozb`
   (keep `verify_jwt` on). No new secret is required unless you want an override.
3. Ask Buddy a question in chat. A successful reply confirms both the model fix
   and the live gateway deploy.

## Evidence

- `npm test`: 185 tests, 185 pass, 0 fail. Includes the new override test and
  the current-model-ID contract test.
- `npm run build`: passes.
- `npx eslint` on changed test files: clean.
- Not tested live: this workspace has no live Groq or Google key, so the real
  provider calls were verified offline only. The live chat check in step 3 is
  still needed.
