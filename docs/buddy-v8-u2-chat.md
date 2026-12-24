# BUDDY v8: Phase U2 chat

Status: MERGED into `buddy-v8-u1-foundation` as PR #55 on 24 December 2026
(merge commit `053f1e9`). Not merged into `main`; `main` has U1 only
(`2d32b64`).

Branch: `buddy-v8-u2-chat`, stacked on `buddy-v8-u1-foundation` and deleted
after the merge. PR: https://github.com/Uuuuu77/proof-anchor/pull/55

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
  and inserts the user and assistant rows in `buddy_messages`. It returns the
  existing result fields plus `conversationId`.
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
- `ChatWorkspace` tracks a thread token. A send captures the token and drops
  its message updates if the user selects another conversation or starts a new
  one while the request is in flight. A new conversation still refreshes the
  sidebar list.

## Boundaries

- The six destinations are unchanged. No new top-level destination.
- No fake data. No seeded conversations or sample messages.
- The chat mount still calls the existing `POST /api/buddy/chat` gateway.
  Streaming, Realtime, and cancel are out of scope.

## Evidence

- `npm test`: includes `test/u2-chat-contract.test.mjs` with route
  hardening and stale-send race coverage, and `test/u2-chat-routes.test.mjs`.
  The runtime tests call the real route handlers with stubbed `pg`, auth,
  `next/server` and fetch. They cover clean 500 JSON for database and gateway
  failures, gateway response parsing failures, and malformed or missing ids
  rejected before any query.
- `npm run build`: passes.
- `npm run gate:regression`: 20/20 golden tasks passed.
- `npx eslint` on the changed files: clean.
