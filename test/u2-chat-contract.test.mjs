import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const listRoute = fs.readFileSync('src/app/api/workspace/conversations/route.ts', 'utf8')
const messagesRoute = fs.readFileSync('src/app/api/workspace/conversations/[id]/messages/route.ts', 'utf8')
const chatRoute = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')
const gateway = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
const bud = fs.readFileSync('buds/coding/BUD.md', 'utf8')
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
  assert.match(chatRoute, /with created as \(/)
  assert.match(chatRoute, /insert into buddy_messages[\s\S]*select \$1, created\.id/)
  assert.match(chatRoute, /returning conversation_id/)
})

test('chat screen uses apiFetch and the error taxonomy, with no placeholder page', () => {
  assert.match(chatPage, /ChatWorkspace/)
  assert.doesNotMatch(chatPage, /EmptyState/)
  assert.match(workspace, /useApiFetch/)
  assert.match(workspace, /chatErrorMessage/)
  assert.match(workspace, /\/api\/workspace\/conversations/)
  assert.match(workspace, /\/api\/buddy\/chat/)
})

test('conversation, message and chat routes return clean 500 JSON on database or parse failure', () => {
  for (const source of [listRoute, messagesRoute, chatRoute]) {
    assert.match(source, /try \{/)
    assert.match(source, /catch \{/)
    assert.match(source, /status: 500/)
  }
  assert.match(chatRoute, /response\.json\(\)/)
  assert.match(chatRoute, /const UUID = /)
  assert.match(messagesRoute, /const UUID = /)
  assert.match(messagesRoute, /!UUID\.test\(id\)[\s\S]*?Conversation not found\.[\s\S]*?status: 404/)
})

test('chat route rejects a malformed conversation id before querying the database', () => {
  const formatCheck = chatRoute.search(/!UUID\.test\(requestedConversation\)/)
  const firstQuery = chatRoute.search(/pool\.query\(/)
  assert.ok(formatCheck > -1, 'chat route must validate the conversation id format')
  assert.ok(firstQuery > -1, 'chat route must query the database')
  assert.ok(formatCheck < firstQuery, 'format check must run before the first query')
})

test('follow-ups load owner-scoped history and forward prior turns to the model', () => {
  assert.match(chatRoute, /from buddy_messages where conversation_id = \$1 and owner_id = \$2/)
  assert.match(chatRoute, /body: JSON\.stringify\(\{ prompt, provider, history \}\)/)
  assert.match(gateway, /function cleanHistory\(value: unknown\)/)
  assert.match(gateway, /\.\.\.history\.map\(\(turn\) => \(\{ role: turn\.role, content: turn\.content \}\)\)/)
  assert.match(gateway, /\.\.\.history\.map\(\(turn\) => \(\{ role: turn\.role === 'assistant' \? 'model' : 'user'/)
})

test('model config uses current model IDs and has no retired IDs', () => {
  assert.match(gateway, /const DEFAULT_GROQ_MODEL = 'openai\/gpt-oss-120b'/)
  assert.match(gateway, /const DEFAULT_GOOGLE_MODEL = 'gemini-3\.8-flash'/)
  assert.match(gateway, /Deno\.env\.get\('GROQ_MODEL'\)/)
  assert.match(gateway, /Deno\.env\.get\('GOOGLE_MODEL'\)/)
  assert.match(bud, /groq\/openai\/gpt-oss-120b/)
  assert.match(bud, /google\/gemini-3\.8-flash/)
  for (const source of [gateway, bud]) {
    assert.doesNotMatch(source, /llama-3\.3-70b-versatile|gemini-2\.0-flash/)
  }
})

test('ChatWorkspace ignores stale send results after the user switches threads', () => {
  assert.match(workspace, /threadTokenRef/)
  assert.match(workspace, /threadTokenRef\.current !== requestToken/)
  assert.match(workspace, /const requestToken = threadTokenRef\.current/)
  assert.match(workspace, /const conversationForSend = selectedId/)
})
