'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, MessageSquarePlus, RotateCcw, Send, Square } from 'lucide-react'
import { ModelHealthBanner } from '@/components/chat/ModelHealthBanner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { useApiFetch } from '@/hooks/useApiFetch'
import { useAuth } from '@/hooks/useAuth'
import { chatErrorMessage } from '@/lib/chatError'
import { cn } from '@/lib/utils'

type Conversation = { id: string; title: string; created_at: string }
type Message = { id: string; role: 'user' | 'assistant'; content: string; model_used: string | null; created_at: string }
type LocalMessage = { id: string; role: 'user' | 'assistant'; content: string; model_used?: string | null }
type StartEvent = { conversationId: string; userMessageId: string; retryOf?: string | null }
type DeltaEvent = { text: string }
type DoneEvent = { conversationId: string; userMessageId: string; assistantMessageId?: string | null; model?: string; provider?: string }
type ErrorEvent = { code?: string; error?: string; nextStep?: string; conversationId?: string; userMessageId?: string; retryOf?: string }
type RetryTarget = { conversationId: string; retryOf: string }
type RunMode = { kind: 'send'; prompt: string } | { kind: 'retry'; conversationId: string; retryOf: string }

const MAX_PROMPT_LENGTH = 12000

function asEvent<T>(value: unknown): Partial<T> {
  return value && typeof value === 'object' ? value as Partial<T> : {}
}

async function readSse(response: Response, onEvent: (event: string, data: unknown) => Promise<void> | void) {
  if (!response.body) throw new Error('The response stream is not available.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const flush = async () => {
    buffer = buffer.replace(/\r\n/g, '\n')
    let index = buffer.indexOf('\n\n')
    while (index !== -1) {
      const block = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      let event = 'message'
      const dataLines: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
      }
      if (dataLines.length) {
        let data: unknown = null
        let valid = true
        try {
          data = JSON.parse(dataLines.join('\n'))
        } catch {
          valid = false
        }
        if (valid) await onEvent(event, data)
      }
      index = buffer.indexOf('\n\n')
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    await flush()
  }
  buffer += decoder.decode()
  await flush()
}

export function ChatWorkspace() {
  const apiFetch = useApiFetch()
  const { session } = useAuth()
  const token = session?.access_token ?? null
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [threadState, setThreadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null)
  const [streamText, setStreamText] = useState('')
  const [threadError, setThreadError] = useState('')
  const [retryTarget, setRetryTarget] = useState<RetryTarget | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  // Incremented on every user-driven thread change (select or new). An
  // in-flight stream captures this token and drops its UI updates if the user
  // moved to another thread while it was running.
  const threadTokenRef = useRef(0)
  const activeAbortRef = useRef<AbortController | null>(null)
  const sendingRef = useRef(false)
  const stopRequestedRef = useRef(false)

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

  const refreshMessages = useCallback(async (conversationId: string, requestToken: number) => {
    try {
      const rows = await apiFetch<Message[]>(`/api/workspace/conversations/${conversationId}/messages`)
      if (threadTokenRef.current !== requestToken) return
      setMessages(Array.isArray(rows) ? rows : [])
      setThreadState('ready')
    } catch {
      // Keep the current thread on screen; the next reload will fetch messages.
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
  }, [messages, pendingPrompt, streamText])

  useEffect(() => () => {
    activeAbortRef.current?.abort()
  }, [])

  const cancelActive = () => {
    stopRequestedRef.current = false
    activeAbortRef.current?.abort()
    activeAbortRef.current = null
    sendingRef.current = false
    setSending(false)
  }

  const startNewConversation = () => {
    cancelActive()
    threadTokenRef.current += 1
    setSelectedId(null)
    setMessages([])
    setPendingPrompt(null)
    setStreamText('')
    setThreadError('')
    setRetryTarget(null)
    setThreadState('idle')
  }

  const selectConversation = (id: string) => {
    cancelActive()
    threadTokenRef.current += 1
    setPendingPrompt(null)
    setStreamText('')
    setThreadError('')
    setRetryTarget(null)
    setSelectedId(id)
  }

  const stop = () => {
    stopRequestedRef.current = true
    activeAbortRef.current?.abort()
  }

  const runChat = async (mode: RunMode) => {
    if (sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    stopRequestedRef.current = false

    const requestToken = threadTokenRef.current
    const conversationForSend = mode.kind === 'send' ? selectedId : mode.conversationId
    const prompt = mode.kind === 'send' ? mode.prompt : ''
    const controller = new AbortController()
    activeAbortRef.current = controller
    const progress: { conversationId: string | null; userMessageId: string | null; finished: boolean; failed: boolean } = {
      conversationId: conversationForSend,
      userMessageId: null,
      finished: false,
      failed: false,
    }

    setThreadError('')
    setRetryTarget(null)
    setStreamText('')
    setPendingPrompt(mode.kind === 'send' ? mode.prompt : null)

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) headers.Authorization = `Bearer ${token}`
      const payload = mode.kind === 'send'
        ? { prompt, conversationId: conversationForSend ?? undefined }
        : { conversationId: mode.conversationId, retryOf: mode.retryOf }
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers,
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null)
        if (threadTokenRef.current === requestToken) {
          setPendingPrompt(null)
          if (mode.kind === 'send') setDraft(mode.prompt)
          setThreadError(chatErrorMessage(response.status, body))
        }
        return
      }

      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('text/event-stream')) {
        if (threadTokenRef.current === requestToken) {
          setPendingPrompt(null)
          if (mode.kind === 'send') setDraft(mode.prompt)
          setThreadError(chatErrorMessage(response.status, null))
        }
        return
      }

      await readSse(response, async (event, value) => {
        if (event === 'start') {
          const data = asEvent<StartEvent>(value)
          if (typeof data.conversationId === 'string') progress.conversationId = data.conversationId
          if (typeof data.userMessageId === 'string') progress.userMessageId = data.userMessageId
          return
        }

        if (event === 'delta') {
          const data = asEvent<DeltaEvent>(value)
          if (threadTokenRef.current !== requestToken) return
          if (typeof data.text === 'string' && data.text) setStreamText((current) => current + data.text)
          return
        }

        if (event === 'done') {
          progress.finished = true
          const data = asEvent<DoneEvent>(value)
          const cid = typeof data.conversationId === 'string' ? data.conversationId : progress.conversationId
          if (cid) progress.conversationId = cid
          if (threadTokenRef.current !== requestToken) return
          setPendingPrompt(null)
          setStreamText('')
          setRetryTarget(null)
          if (!conversationForSend && cid) {
            await loadConversations()
            if (threadTokenRef.current !== requestToken) return
            setSelectedId(cid)
          } else if (cid) {
            await refreshMessages(cid, requestToken)
          }
          return
        }

        if (event === 'error') {
          progress.failed = true
          const data = asEvent<ErrorEvent>(value)
          const cid = typeof data.conversationId === 'string' ? data.conversationId : progress.conversationId
          const uid = typeof data.userMessageId === 'string' ? data.userMessageId : progress.userMessageId
          if (cid) progress.conversationId = cid
          if (uid) progress.userMessageId = uid
          if (threadTokenRef.current !== requestToken) return
          setPendingPrompt(null)
          setStreamText('')
          setThreadError(chatErrorMessage(0, value))
          const retryOf = typeof data.retryOf === 'string' ? data.retryOf : data.code === 'provider_down' ? uid : null
          if (cid && retryOf) setRetryTarget({ conversationId: cid, retryOf })
          if (cid) {
            if (!conversationForSend) {
              await loadConversations()
              if (threadTokenRef.current !== requestToken) return
              setSelectedId(cid)
            } else {
              await refreshMessages(cid, requestToken)
            }
          }
        }
      })

      if (!progress.finished && !progress.failed && !controller.signal.aborted) {
        if (threadTokenRef.current !== requestToken) return
        setPendingPrompt(null)
        setStreamText('')
        setThreadError(chatErrorMessage(0, {
          code: 'provider_down',
          error: 'Buddy stopped before finishing.',
          nextStep: 'Press Retry to try again.',
        }))
        if (progress.conversationId && progress.userMessageId) {
          setRetryTarget({ conversationId: progress.conversationId, retryOf: progress.userMessageId })
          await refreshMessages(progress.conversationId, requestToken)
        }
      }
    } catch {
      if (controller.signal.aborted) {
        if (threadTokenRef.current === requestToken && stopRequestedRef.current) {
          setPendingPrompt(null)
          setStreamText('')
          if (progress.conversationId) {
            // The server saves the partial reply when it sees the abort.
            await new Promise((resolve) => setTimeout(resolve, 500))
            await refreshMessages(progress.conversationId, requestToken)
          }
          if (mode.kind === 'send' && !conversationForSend) await loadConversations()
        }
        return
      }
      if (threadTokenRef.current !== requestToken) return
      setPendingPrompt(null)
      setStreamText('')
      if (progress.conversationId && progress.userMessageId) {
        setRetryTarget({ conversationId: progress.conversationId, retryOf: progress.userMessageId })
        setThreadError(chatErrorMessage(0, { code: 'network' }))
        await refreshMessages(progress.conversationId, requestToken)
      } else {
        if (mode.kind === 'send') setDraft(prompt)
        setThreadError(chatErrorMessage(0, { code: 'network' }))
      }
    } finally {
      if (activeAbortRef.current === controller) activeAbortRef.current = null
      if (threadTokenRef.current === requestToken) {
        sendingRef.current = false
        setSending(false)
      }
    }
  }

  const send = () => {
    const prompt = draft.trim()
    if (!prompt || sendingRef.current) return
    if (prompt.length > MAX_PROMPT_LENGTH) {
      setThreadError(`Prompt must be between 1 and ${MAX_PROMPT_LENGTH.toLocaleString()} characters.`)
      return
    }
    setDraft('')
    void runChat({ kind: 'send', prompt })
  }

  const retry = () => {
    if (!retryTarget || sendingRef.current) return
    void runChat({ kind: 'retry', conversationId: retryTarget.conversationId, retryOf: retryTarget.retryOf })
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

          {threadState !== 'loading' && messages.length === 0 && !pendingPrompt && !streamText && !sending ? (
            <div className="grid h-full place-items-center py-10 text-center">
              <div className="grid max-w-sm gap-2">
                <p className="eyebrow">Buddy</p>
                <h1 className="text-xl">Ask about your work.</h1>
                <p className="text-sm leading-relaxed text-text-2">
                  Answers stream here and are saved to the conversation.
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
              <div className="ml-auto max-w-[85%] rounded-lg bg-surface-3 px-3 py-2 text-sm leading-relaxed text-text-1">
                <p className="whitespace-pre-wrap break-words">{pendingPrompt}</p>
              </div>
            ) : null}

            {streamText ? (
              <div className="max-w-[85%] rounded-lg bg-surface-2 px-3 py-2 text-sm leading-relaxed text-text-1">
                <p className="whitespace-pre-wrap break-words">{streamText}</p>
              </div>
            ) : sending ? (
              <div className="flex items-center gap-2 text-xs text-text-2" role="status">
                <Loader2 className="spin" size={14} /> {pendingPrompt ? 'Buddy is thinking…' : 'Buddy is answering…'}
              </div>
            ) : null}
          </div>

          {threadError ? (
            <div className="mt-3 grid justify-start gap-2 rounded-md border border-danger/40 bg-surface-2 px-3 py-2" role="alert">
              <p className="text-xs leading-relaxed text-danger">{threadError}</p>
              {retryTarget && !sending ? (
                <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2" onClick={retry}>
                  <RotateCcw size={14} /> Retry
                </Button>
              ) : null}
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>

        <form
          className="grid gap-2 border-t border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
        >
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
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
            {sending ? (
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={stop}>
                <Square size={12} /> Stop
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={!draft.trim()}>
                <Send size={14} /> Send
              </Button>
            )}
          </div>
        </form>
      </section>
    </div>
  )
}
