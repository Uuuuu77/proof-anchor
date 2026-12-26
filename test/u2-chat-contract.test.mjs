import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const listRoute = fs.readFileSync('src/app/api/workspace/conversations/route.ts', 'utf8')
const messagesRoute = fs.readFileSync('src/app/api/workspace/conversations/[id]/messages/route.ts', 'utf8')
const chatRoute = fs.readFileSync('src/app/api/chat/route.ts', 'utf8')
const gateway = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
const modelConfig = fs.readFileSync('src/server/models/config.ts', 'utf8')
const bud = fs.readFileSync('buds/coding/BUD.md', 'utf8')
const workspace = fs.readFileSync('src/components/chat/ChatWorkspace.tsx', 'utf8')
const chatPage = fs.readFileSync('src/app/(app)/chat/page.tsx', 'utf8')

test('conversation list route uses the owner gate and the user-scoped Supabase client', () => {
  assert.match(listRoute, /requireOwner\(\)/)
  assert.match(listRoute, /\.from\('buddy_conversations'\)/)
  assert.match(listRoute, /\.eq\('owner_id', owner\.userId\)/)
  assert.doesNotMatch(listRoute, /requireBuddyUser|\bpg\b/)
})

test('message route verifies conversation ownership before returning rows', () => {
  assert.match(messagesRoute, /requireOwner\(\)/)
  assert.match(messagesRoute, /await params/)
  assert.match(messagesRoute, /isUuid\(id\)/)
  assert.match(messagesRoute, /\.from\('buddy_conversations'\)[\s\S]*\.eq\('id', id\)[\s\S]*\.eq\('owner_id', owner\.userId\)/)
  assert.match(messagesRoute, /\.from\('buddy_messages'\)[\s\S]*\.eq\('conversation_id', id\)[\s\S]*\.eq\('owner_id', owner\.userId\)/)
})

test('chat route streams SSE through RPCs and saves the user message before the model call', () => {
  assert.match(chatRoute, /requireOwner\(\)/)
  assert.match(chatRoute, /parseJson\(request, ChatBodySchema\)/)
  assert.match(chatRoute, /checkKillSwitch\(policy\.settings\)/)
  assert.match(chatRoute, /rpc\('buddy_start_chat_turn'/)
  assert.match(chatRoute, /rpc\('buddy_finish_chat_turn'/)
  assert.match(chatRoute, /rpc\('buddy_fail_chat_turn'/)
  assert.match(chatRoute, /loadChatContext\(owner\.supabase, conversationId, userMessageId\)/)
  assert.match(chatRoute, /streamCompletion\(provider, context\.messages/)
  assert.match(chatRoute, /text\/event-stream/)
  assert.match(chatRoute, /send\('start'/)
  assert.match(chatRoute, /send\('delta'/)
  assert.match(chatRoute, /send\('done'/)
  assert.match(chatRoute, /send\('error'/)
  assert.match(chatRoute, /retryOf: userMessageId/)
  assert.match(chatRoute, /p_stopped: args\.stopped/)
  assert.doesNotMatch(chatRoute, /requireBuddyUser|\bpg\b|SERVICE_ROLE|FIRECRAWL/)
  const startAt = chatRoute.indexOf("rpc('buddy_start_chat_turn'")
  const streamAt = chatRoute.indexOf('streamCompletion(provider')
  assert.ok(startAt > 0 && streamAt > 0 && startAt < streamAt, 'user message must be saved before the model call')
})

test('chat screen streams /api/chat with stop and retry, with no placeholder page', () => {
  assert.match(chatPage, /ChatWorkspace/)
  assert.match(chatPage, /requireOwner\(\)/)
  assert.doesNotMatch(chatPage, /EmptyState/)
  assert.match(workspace, /useApiFetch/)
  assert.match(workspace, /chatErrorMessage/)
  assert.match(workspace, /fetch\('\/api\/chat'/)
  assert.doesNotMatch(workspace, /\/api\/buddy\/chat/)
  assert.match(workspace, /readSse/)
  assert.match(workspace, /event === 'delta'/)
  assert.match(workspace, /event === 'done'/)
  assert.match(workspace, /event === 'error'/)
  assert.match(workspace, /Stop/)
  assert.match(workspace, /Retry/)
  assert.match(workspace, /retryOf/)
  assert.match(workspace, /AbortController/)
})

test('model config uses current model IDs in one file and has no retired IDs', () => {
  assert.match(modelConfig, /groq: 'openai\/gpt-oss-120b'/)
  assert.match(modelConfig, /google: 'gemini-3\.8-flash'/)
  assert.match(modelConfig, /GROQ_MODEL/)
  assert.match(modelConfig, /GOOGLE_MODEL/)
  assert.match(bud, /groq\/openai\/gpt-oss-120b/)
  assert.match(bud, /google\/gemini-3\.8-flash/)
  for (const source of [modelConfig, bud, gateway]) {
    assert.doesNotMatch(source, /llama-3\.3-70b-versatile|gemini-2\.0-flash/)
  }
})

test('ChatWorkspace ignores stale stream results after the user switches threads', () => {
  assert.match(workspace, /threadTokenRef/)
  assert.match(workspace, /threadTokenRef\.current !== requestToken/)
  assert.match(workspace, /const requestToken = threadTokenRef\.current/)
  assert.match(workspace, /const conversationForSend = mode\.kind === 'send' \? selectedId : mode\.conversationId/)
})
