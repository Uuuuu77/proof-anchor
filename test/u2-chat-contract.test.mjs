import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const listRoute = fs.readFileSync('src/app/api/workspace/conversations/route.ts', 'utf8')
const messagesRoute = fs.readFileSync('src/app/api/workspace/conversations/[id]/messages/route.ts', 'utf8')
const chatRoute = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')
const workspace = fs.readFileSync('src/components/chat/ChatWorkspace.tsx', 'utf8')
const chatPage = fs.readFileSync('src/app/(app)/chat/page.tsx', 'utf8')

test('conversation list route is allowlisted and scoped to the owner', () => {
  assert.match(listRoute, /requireBuddyUser\(request\)/)
  assert.match(listRoute, /from buddy_conversations where owner_id = \$1/)
})

test('message route verifies conversation ownership before returning rows', () => {
  assert.match(messagesRoute, /requireBuddyUser\(request\)/)
  assert.match(messagesRoute, /await params/)
  assert.match(messagesRoute, /from buddy_conversations where id = \$1 and owner_id = \$2/)
  assert.match(messagesRoute, /from buddy_messages where conversation_id = \$1 and owner_id = \$2/)
})

test('chat route persists the grounded exchange and returns conversationId', () => {
  assert.match(chatRoute, /requireBuddyUser\(request\)/)
  assert.match(chatRoute, /buddy_conversations/)
  assert.match(chatRoute, /buddy_messages/)
  assert.match(chatRoute, /conversationId/)
  assert.match(chatRoute, /Authorization: `Bearer \$\{user\.accessToken\}`/)
})

test('chat screen uses apiFetch and the error taxonomy, with no placeholder page', () => {
  assert.match(chatPage, /ChatWorkspace/)
  assert.doesNotMatch(chatPage, /EmptyState/)
  assert.match(workspace, /useApiFetch/)
  assert.match(workspace, /chatErrorMessage/)
  assert.match(workspace, /\/api\/workspace\/conversations/)
  assert.match(workspace, /\/api\/buddy\/chat/)
})
