# BUDDY v8: Phase U2 chat

Status: in progress on `buddy-v8-u2-chat`, stacked on `buddy-v8-u1-foundation`.
No PR yet.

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

## Boundaries

- The six destinations are unchanged. No new top-level destination.
- No fake data. No seeded conversations or sample messages.
- The chat mount still calls the existing `POST /api/buddy/chat` gateway.
  Streaming, Realtime, and cancel are out of scope.

## Evidence

- `npm test`: 164 pass, 0 fail (includes `test/u2-chat-contract.test.mjs`).
- `npm run build`: passes.
- `npm run gate:regression`: 20/20 golden tasks passed.
- `npx eslint` on the changed files: clean.
