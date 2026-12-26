# BUDDY v8: Chat spend in the daily budget

> **Superseded by v9 P0.** Chat now runs in `/api/chat`. The budget is reserved
> before the call and settled through `buddy_start_chat_turn` and
> `buddy_finish_chat_turn`; the policy copy and Edge gateway are gone. See
> [buddy-v9-p0.md](buddy-v9-p0.md). This page is kept as history.

Status: ready for review on branch `buddy-v8-chat-budget`. Fixes the chat
budget gap found after the model ID refresh.

## Problem

The budget gate read spend from `buddy_tasks.cost_usd` only. The chat gateway
wrote its model cost to `buddy_task_events.cost_usd` with event type
`model_call`. Chat does not create task rows, so no chat spend reached
`spentToday`. The daily budget could not stop chat calls.

The chat gateway also stored a flat estimate of `$0.001` per call. That value
ignored the real token counts in each provider reply.

## Changes

- The chat gateway reads real token usage from each provider reply:
  - Groq: `usage.prompt_tokens` and `usage.completion_tokens`.
  - Google: `usageMetadata.promptTokenCount`, `candidatesTokenCount` and
    `thoughtsTokenCount`. Thinking tokens bill as output, so they are added to
    the output count.
- `calculateTokenCostUsd` in `src/lib/policy/budget.ts` turns token counts and
  per-million prices into USD. It rounds up to 4 decimals, the precision of the
  cost columns, so a small call never stores as `$0`. The copy in
  `supabase/functions/buddy-chat/policy/` matches it through
  `npm run sync:policy`.
- The `model_call` event now stores the real cost in `cost_usd` and adds
  `input_tokens`, `output_tokens` and `cost_estimated` to `payload`.
- If a reply has no usable token counts, the event stores the safe estimate of
  `$0.001` and sets `cost_estimated: true`. Invalid prices fall back to the
  default price.
- `spentToday` now sums two reads for the owner and the day: `buddy_tasks`
  rows and `buddy_task_events` `model_call` rows with `task_id is null`. Chat
  events have no task, so each dollar is counted once. If either read fails,
  spent is `NaN` and the budget gate fails closed, as before.
- The provider response to the browser keeps the same fields. The token counts
  live in the audit event only.

## Prices

Defaults in the gateway, in USD per million tokens:

| Provider | Model | Input | Output | Checked |
| --- | --- | --- | --- | --- |
| Groq | `openai/gpt-oss-120b` | 0.33 | 0.71 | 2026-12-24 |
| Google | `gemini-3.8-flash` | 0.75 | 3.75 | 2026-12-25 |

Sources: Groq model docs (`console.groq.com/docs/model/openai/gpt-oss-120b`) and
Google AI pricing (`ai.google.dev/pricing`).

Google lists `$0.75` input and `$3.75` output through 2026-12-31, then `$1.50`
and `$7.50` from 2027-01-01. Set the Google secrets before that date so the
budget stays accurate:

- `GOOGLE_INPUT_USD_PER_MTOK=1.50`
- `GOOGLE_OUTPUT_USD_PER_MTOK=7.50`

Optional price secrets for both providers:

- `GROQ_INPUT_USD_PER_MTOK`, `GROQ_OUTPUT_USD_PER_MTOK`
- `GOOGLE_INPUT_USD_PER_MTOK`, `GOOGLE_OUTPUT_USD_PER_MTOK`

Prices change on provider schedules. Update the secrets or the defaults when a
price changes. The budget still runs when a secret is missing, but it uses the
default or fallback price.

## Boundaries

- No database migration. No Next.js or API contract change.
- The policy gates, provider allowlist, fallback order and history cap are
  unchanged.
- No new destination, no fake data.
- Task spend is still read from `buddy_tasks.cost_usd`. Chat events are filtered
  to `task_id is null` so a task that also writes a `model_call` event is not
  counted twice.
- Cached input tokens bill at the full input price in this calculation. That
  overestimates the cost, so the budget stays safe.
- The pre-call gate still adds the `$0.001` estimate. The real cost is known
  after the call and counts on the next call. One call can therefore cross the
  limit by more than the estimate.
- Event inserts stay best effort. If the `model_call` insert fails, the reply
  still returns and the spend is not counted. This is the existing audit
  behavior.
- A provider price change is not detected by code. A review or test update is
  needed when prices move.

## What to deploy

1. Merge the PR.
2. Deploy the gateway only:
   `supabase functions deploy buddy-chat --project-ref fuanoafqqoqscokxiozb`
   (keep `verify_jwt` on).
3. Set the Google price secrets before 2027-01-01, or now if you want the
   standard rate early.
4. Ask Buddy a question in chat. A successful reply confirms the deploy.
   Check the latest `model_call` event in `buddy_task_events`: it must have
   `cost_usd` from the token usage, `input_tokens`, `output_tokens` and
   `cost_estimated: false`.

No new required secret. No migration. No Vercel deploy is needed for this fix.

## Evidence

- `npm test`: 193 tests, 193 pass, 0 fail. New tests cover the cost helper, the
  real Groq and Google costs, the missing-usage fallback, price overrides, chat
  spend counted in the budget, and the fail-closed path when the chat spend
  read fails.
- `git diff --check`: pass.
- Not tested live: this workspace has no live Groq or Google key and no
  Supabase project access. Provider usage payloads are verified with stubs
  only. Step 4 above is still needed.
