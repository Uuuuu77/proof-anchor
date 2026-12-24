# BUDDY v8: Phase U2 chat

Status: merged into `main` via PR #56 (merge commit `5d8048f`, 2026-12-24).
U2 was first merged into `buddy-v8-u1-foundation` as PR #55 (merge commit
`053f1e9`). `buddy-v8-u1-foundation` includes the latest `main` at merge commit
`ac615c4`.

PRs:

- PR #55 merged U2 into `buddy-v8-u1-foundation`:
  https://github.com/Uuuuu77/proof-anchor/pull/55
- PR #56 merged `buddy-v8-u1-foundation` into `main`:
  https://github.com/Uuuuu77/proof-anchor/pull/56

Branch `buddy-v8-u2-chat` was deleted after PR #55 merged.

## Vercel block and fix

Vercel blocked the preview deploy for PR #55 (head `8c58e39`) with
`COMMIT_AUTHOR_REQUIRED`. The commit author email was
`john@proof-anchor.local`, which has no linked GitHub account, so Vercel could
not verify the author's access to the team.

The merge commit `053f1e9` has the GitHub-linked author email
`125473490+Uuuuu77@users.noreply.github.com`. Its deployment for
`buddy-v8-u1-foundation` finished READY. New commits must use that linked email
(not `john@proof-anchor.local`) so Vercel can verify the author and deploy.

## What shipped in this slice

- `POST /api/buddy/chat` now persists each successful exchange. It creates a
  conversation when none is given, validates ownership before the model call,
  and inserts the user and assistant rows in `buddy_messages`. A new
  conversation and both messages save in one SQL statement, so a failed
  message insert rolls back the conversation and leaves no empty thread. It
  returns the existing result fields plus `conversationId`.
- `GET /api/workspace/conversations` lists the owner's conversations, newest
  first.
- `GET /api/workspace/conversations/[id]/messages` returns the owner's messages
  in order after an ownership check. Invalid or foreign ids return 404.
- `/chat` renders `ChatWorkspace` instead of the U1 empty state. It has a
  conversation list and a composer backed by `useApiFetch`. It uses no sample
  data: empty lists and empty threads show honest empty states.
- Error handling reuses the U2 taxonomy. `ApiError` is mapped through
  `chatErrorMessage(status, body)`, so paused (503) and budget (429) responses
  show the server message. A failed send restores the draft.
- Route hardening: the conversation list, message and chat routes wrap database
  queries in try/catch and return clean 500 JSON on failure. The chat route
  also wraps the request body and gateway response parsing, and rejects a
  malformed conversation id before it queries the database. The message route
  validates the UUID format before its ownership check.
- Follow-up chat requests include prior turns. For an existing conversation,
  `POST /api/buddy/chat` reads the last 20 owner-scoped rows from
  `buddy_messages` in chronological order and sends them as `history` to the
  gateway. The gateway validates and caps history (20 turns, 24,000 chars),
  then sends the turns before the new prompt: `messages` for Groq and
  `contents` for Google (assistant becomes `model`). Client-supplied history
  is ignored.
- `ChatWorkspace` tracks a thread token. A send captures the token and drops
  its message updates if the user selects another conversation or starts a new
  one while the request is in flight. A new conversation still refreshes the
  sidebar list.

## Boundaries

- The six destinations are unchanged. No new top-level destination.
- No fake data. No seeded conversations or sample messages.
- The chat mount still calls the existing `POST /api/buddy/chat` gateway.
  Streaming, Realtime, and cancel are out of scope.

## T3 files touched

- `supabase/functions/buddy-chat/index.ts`: validates and forwards bounded
  conversation history to the model providers. The policy checks and provider
  allowlist are unchanged.

## Evidence

- `npm test`: 183 tests, 183 pass, 0 fail. Includes
  `test/u2-chat-contract.test.mjs` with route hardening, atomic new-thread
  persistence, follow-up history and stale-send race coverage,
  `test/u2-chat-routes.test.mjs` with the history query, forged client history
  ignored, history failure cases, and the single-statement new-thread save and
  failure rollback path, and `test/buddy-chat-gateway.test.mjs` with Groq and
  Google prior-turn mapping.
  The runtime tests call the real route handlers with stubbed `pg`, auth,
  `next/server` and fetch. They cover clean 500 JSON for database and gateway
  failures, gateway response parsing failures, and malformed or missing ids
  rejected before any query.
- `npm run build`: passes.
- `npm run gate:regression`: 20/20 golden tasks passed.
- `npx eslint` on the changed files: clean.
