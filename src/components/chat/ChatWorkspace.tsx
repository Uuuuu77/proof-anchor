'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, MessageSquarePlus, Send } from 'lucide-react'
import { ModelHealthBanner } from '@/components/chat/ModelHealthBanner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { useApiFetch } from '@/hooks/useApiFetch'
import { ApiError } from '@/lib/apiError'
import { chatErrorMessage } from '@/lib/chatError'
import { cn } from '@/lib/utils'

type Conversation = { id: string; title: string; created_at: string }
type Message = { id: string; role: 'user' | 'assistant'; content: string; model_used: string | null; created_at: string }
type ChatResponse = { text?: string; reply?: string; model?: string; provider?: string; conversationId?: string | null }
type LocalMessage = { id: string; role: 'user' | 'assistant'; content: string; model_used?: string | null }

const MAX_PROMPT_LENGTH = 12000

function errorText(error: unknown): string {
  if (error instanceof ApiError) return chatErrorMessage(error.status, error.body)
  if (error instanceof Error && error.message) return error.message
  return 'Unable to reach Buddy right now.'
}

export function ChatWorkspace() {
  const apiFetch = useApiFetch()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [threadState, setThreadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null)
  const [threadError, setThreadError] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)
  // Incremented on every user-driven thread change (select or new). An
  // in-flight send captures this token and drops its UI updates if the user
  // moved to another thread while the request was running.
  const threadTokenRef = useRef(0)

  const loadConversations = useCallback(async () => {
    setListState('loading')
    try {
      const rows = await apiFetch<Conversation[]>('/api/workspace/conversations')
      setConversations(Array.isArray(rows) ? rows : [])
      setListState('ready')
      return Array.isArray(rows) ? rows : []
    } catch {
      setConversations([])
      setListState('error')
      return []
    }
  }, [apiFetch])

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  useEffect(() => {
    if (!selectedId) {
      setThreadState('idle')
      setMessages([])
      return
    }
    let active = true
    setThreadState('loading')
    apiFetch<Message[]>(`/api/workspace/conversations/${selectedId}/messages`)
      .then((rows) => {
        if (!active) return
        setMessages(Array.isArray(rows) ? rows : [])
        setThreadState('ready')
      })
      .catch(() => {
        if (!active) return
        setMessages([])
        setThreadState('error')
      })
    return () => {
      active = false
    }
  }, [selectedId, apiFetch])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, pendingPrompt])

  const startNewConversation = () => {
    threadTokenRef.current += 1
    setSelectedId(null)
    setMessages([])
    setPendingPrompt(null)
    setThreadError('')
    setThreadState('idle')
  }

  const selectConversation = (id: string) => {
    threadTokenRef.current += 1
    setPendingPrompt(null)
    setThreadError('')
    setSelectedId(id)
  }

  const send = async () => {
    const prompt = draft.trim()
    if (!prompt || sending) return
    if (prompt.length > MAX_PROMPT_LENGTH) {
      setThreadError(`Prompt must be between 1 and ${MAX_PROMPT_LENGTH.toLocaleString()} characters.`)
      return
    }
    const requestToken = threadTokenRef.current
    const conversationForSend = selectedId
    setSending(true)
    setThreadError('')
    setPendingPrompt(prompt)
    setDraft('')
    try {
      const result = await apiFetch<ChatResponse>('/api/buddy/chat', {
        method: 'POST',
        body: JSON.stringify({ prompt, conversationId: conversationForSend ?? undefined }),
      })
      const reply = result.text ?? result.reply ?? ''
      const now = Date.now()
      const appended: LocalMessage[] = [
        { id: `local-user-${now}`, role: 'user', content: prompt },
        { id: `local-assistant-${now}`, role: 'assistant', content: reply, model_used: result.model ?? null },
      ]
      if (threadTokenRef.current !== requestToken) {
        // The user moved to another thread while this send was running. Keep
        // the list fresh so the new conversation appears, but leave the
        // visible thread alone.
        if (!conversationForSend) await loadConversations()
        return
      }
      setPendingPrompt(null)
      if (!conversationForSend && result.conversationId) {
        // A new conversation was created on the server. Selecting it reloads
        // both the list and the persisted messages for this thread.
        setMessages(appended)
        setThreadState('ready')
        await loadConversations()
        if (threadTokenRef.current !== requestToken) return
        setSelectedId(result.conversationId)
      } else if (!conversationForSend) {
        setMessages(appended)
        setThreadState('ready')
      } else {
        setMessages((current) => [...current, ...appended])
        setThreadState('ready')
      }
    } catch (error) {
      if (threadTokenRef.current !== requestToken) return
      setPendingPrompt(null)
      setDraft(prompt)
      setThreadError(errorText(error))
    } finally {
      setSending(false)
    }
  }

  const emptyConversations = listState === 'ready' && conversations.length === 0

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="grid content-start gap-3 rounded-lg border border-border bg-surface-1 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow">Conversations</p>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2" onClick={startNewConversation}>
            <MessageSquarePlus size={14} /> New
          </Button>
        </div>

        {listState === 'loading' ? (
          <div className="grid gap-2" aria-label="Loading conversations">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-2/3" />
          </div>
        ) : null}

        {listState === 'error' ? (
          <div className="grid gap-2">
            <p className="text-xs leading-relaxed text-text-2">Conversations could not load.</p>
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => void loadConversations()}>
              Try again
            </Button>
          </div>
        ) : null}

        {emptyConversations ? (
          <p className="text-xs leading-relaxed text-text-2">
            No conversations yet. Send a prompt to start one.
          </p>
        ) : null}

        {conversations.length > 0 ? (
          <ul className="grid gap-1">
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <button
                  type="button"
                  onClick={() => selectConversation(conversation.id)}
                  aria-current={conversation.id === selectedId ? 'true' : undefined}
                  className={cn(
                    'w-full truncate rounded-sm px-2.5 py-2 text-left text-xs text-text-2 transition-colors duration-fast hover:bg-surface-2 hover:text-text-1',
                    conversation.id === selectedId && 'bg-surface-2 text-text-1 shadow-[inset_2px_0_0_0_var(--color-accent)]',
                  )}
                >
                  {conversation.title}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </aside>

      <section className="flex min-h-[60dvh] flex-col rounded-lg border border-border bg-surface-1">
        <ModelHealthBanner />
        <div className="flex-1 overflow-y-auto p-4">
          {threadState === 'loading' ? (
            <div className="grid gap-3" aria-label="Loading messages">
              <Skeleton className="h-16 w-3/4" />
              <Skeleton className="ml-auto h-12 w-2/3" />
            </div>
          ) : null}

          {threadState === 'error' ? (
            <p className="text-sm leading-relaxed text-text-2">Messages could not load for this conversation.</p>
          ) : null}

          {threadState !== 'loading' && messages.length === 0 && !pendingPrompt ? (
            <div className="grid h-full place-items-center py-10 text-center">
              <div className="grid max-w-sm gap-2">
                <p className="eyebrow">Buddy</p>
                <h1 className="text-xl">Ask about your work.</h1>
                <p className="text-sm leading-relaxed text-text-2">
                  Prompts are sent to the grounded chat gateway. Answers appear here and are saved to the conversation.
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  'max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed',
                  message.role === 'user'
                    ? 'ml-auto bg-surface-3 text-text-1'
                    : 'bg-surface-2 text-text-1',
                )}
              >
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
                {message.role === 'assistant' && message.model_used ? (
                  <p className="mt-1 font-mono text-[10px] text-text-3">{message.model_used}</p>
                ) : null}
              </div>
            ))}

            {pendingPrompt ? (
              <>
                <div className="ml-auto max-w-[85%] rounded-lg bg-surface-3 px-3 py-2 text-sm leading-relaxed text-text-1">
                  <p className="whitespace-pre-wrap break-words">{pendingPrompt}</p>
                </div>
                <div className="flex items-center gap-2 text-xs text-text-2">
                  <Loader2 className="spin" size={14} /> Buddy is thinking…
                </div>
              </>
            ) : null}
          </div>

          {threadError ? (
            <p className="mt-3 rounded-md border border-danger/40 bg-surface-2 px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
              {threadError}
            </p>
          ) : null}
          <div ref={bottomRef} />
        </div>

        <form
          className="grid gap-2 border-t border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void send()
          }}
        >
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
            placeholder="Ask Buddy…"
            aria-label="Message Buddy"
            rows={2}
            maxLength={MAX_PROMPT_LENGTH}
            disabled={sending}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-3">
              {draft.length.toLocaleString()} / {MAX_PROMPT_LENGTH.toLocaleString()}
            </span>
            <Button type="submit" size="sm" disabled={sending || !draft.trim()}>
              {sending ? <Loader2 className="spin" size={14} /> : <Send size={14} />}
              Send
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
