import { useState, useRef, useEffect, useCallback } from "react";
import { X, Send, Loader2, Bot, Plus, MessageSquare, Trash2, PanelLeft } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useConversations } from "@/hooks/useConversations";
import type { ProofData } from "@/data/proofData";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface AssistantPanelProps {
  open: boolean;
  onClose: () => void;
  proofData?: ProofData;
}

const SUGGESTED_PROMPTS = [
  "Help me prioritize my week",
  "Explain burn rate simply",
  "I feel stuck — help me reframe",
  "Design a 30-day learning plan",
  "How do I stop context-switching?",
];

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/buddy-chat`;

export const AssistantPanel = ({ open, onClose, proofData }: AssistantPanelProps) => {
  const { session } = useAuth();
  const {
    conversations,
    createConversation,
    deleteConversation,
    renameConversation,
    fetchMessages,
    refresh,
  } = useConversations();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [open, activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Hydrate selected conversation
  const selectConversation = useCallback(
    async (id: string) => {
      setActiveId(id);
      setHydrating(true);
      const rows = await fetchMessages(id);
      setMessages(rows.map((r) => ({ role: r.role, content: r.content })));
      setHydrating(false);
    },
    [fetchMessages],
  );

  const startNewConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteConversation(id);
    if (activeId === id) {
      setActiveId(null);
      setMessages([]);
    }
  };

  const sendMessage = async (userText: string) => {
    if (!userText.trim() || loading || !session) return;

    // Ensure we have a conversation
    let conversationId = activeId;
    if (!conversationId) {
      conversationId = await createConversation();
      if (!conversationId) {
        toast({ title: "Could not start conversation" });
        return;
      }
      setActiveId(conversationId);
    }

    const newMessages: Message[] = [...messages, { role: "user", content: userText }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    // Persist user message immediately
    await supabase.from("messages").insert({
      conversation_id: conversationId,
      user_id: session.user.id,
      role: "user",
      content: userText,
    });

    // Auto-title from first message
    if (messages.length === 0) {
      const title = userText.slice(0, 60).trim() || "New conversation";
      await renameConversation(conversationId, title);
    }

    let assistantSoFar = "";
    const upsertAssistant = (chunk: string) => {
      assistantSoFar += chunk;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant") {
          return prev.map((m, i) =>
            i === prev.length - 1 ? { ...m, content: assistantSoFar } : m,
          );
        }
        return [...prev, { role: "assistant", content: assistantSoFar }];
      });
    };

    try {
      const resp = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ messages: newMessages, proofContext: proofData }),
      });

      if (!resp.ok) {
        if (resp.status === 429) {
          toast({ title: "Rate limit reached", description: "Please wait a moment and try again." });
        } else if (resp.status === 402) {
          toast({ title: "AI credits exhausted", description: "Add credits to your Lovable workspace." });
        } else if (resp.status === 401) {
          toast({ title: "Session expired", description: "Please sign in again." });
        } else {
          toast({ title: "Something went wrong", description: "Please try again." });
        }
        setLoading(false);
        return;
      }
      if (!resp.body) throw new Error("No response body");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = "";
      let streamDone = false;

      while (!streamDone) {
        const { done, value } = await reader.read();
        if (done) break;
        textBuffer += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, nl);
          textBuffer = textBuffer.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") {
            streamDone = true;
            break;
          }
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) upsertAssistant(content);
          } catch {
            textBuffer = line + "\n" + textBuffer;
            break;
          }
        }
      }

      if (textBuffer.trim()) {
        for (let raw of textBuffer.split("\n")) {
          if (!raw) continue;
          if (raw.endsWith("\r")) raw = raw.slice(0, -1);
          if (raw.startsWith(":") || raw.trim() === "") continue;
          if (!raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) upsertAssistant(content);
          } catch {
            /* ignore */
          }
        }
      }

      // Persist assistant message + bump conversation
      if (assistantSoFar.trim()) {
        await supabase.from("messages").insert({
          conversation_id: conversationId,
          user_id: session.user.id,
          role: "assistant",
          content: assistantSoFar,
        });
        await supabase
          .from("conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);
        refresh();
      }
    } catch (err) {
      console.error(err);
      toast({ title: "Connection error", description: "Please try again." });
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Buddy assistant"
        className={`fixed top-0 right-0 z-50 h-full w-full sm:w-[640px] bg-background border-l border-divider shadow-2xl flex transition-transform duration-300 ease-in-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Sidebar */}
        <aside
          className={`flex flex-col border-r border-divider bg-secondary/30 transition-all duration-200 overflow-hidden ${
            sidebarOpen ? "w-56" : "w-0"
          }`}
        >
          <div className="p-3 shrink-0">
            <button
              onClick={startNewConversation}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-divider bg-background hover:bg-secondary text-body transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New chat
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
            {conversations.length === 0 ? (
              <p className="px-3 py-2 text-xs text-text-muted">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => selectConversation(c.id)}
                  className={`group w-full flex items-center gap-2 px-2.5 py-2 text-sm rounded-md transition-colors text-left ${
                    activeId === c.id
                      ? "bg-secondary text-title"
                      : "text-body hover:bg-secondary/60"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 text-text-muted" />
                  <span className="truncate flex-1">{c.title}</span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => handleDelete(c.id, e)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleDelete(c.id, e as unknown as React.MouseEvent);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-background text-text-muted hover:text-destructive transition-opacity cursor-pointer"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3 h-3" />
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Main column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-divider shrink-0">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSidebarOpen((v) => !v)}
                className="p-1.5 rounded-md text-text-muted hover:text-body hover:bg-secondary transition-colors"
                aria-label="Toggle conversations sidebar"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-accent flex items-center justify-center">
                  <Bot className="w-4 h-4 text-accent-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium text-title leading-none">buddy assistant</p>
                  <p className="text-xs text-text-muted mt-1 leading-none">growth · focus · finance</p>
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-text-muted hover:text-body hover:bg-secondary transition-colors"
              aria-label="Close assistant"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {hydrating ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-4 h-4 animate-spin text-text-muted" />
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-6">
                <div className="text-center pt-6">
                  <p className="text-sm text-body leading-relaxed italic">
                    "A calm companion for the hard parts of building."
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-xs text-text-muted uppercase tracking-wider">Try asking</p>
                  <div className="space-y-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => sendMessage(prompt)}
                        className="w-full text-left text-sm text-body px-3 py-2.5 rounded-lg border border-divider hover:border-accent hover:text-accent hover:bg-accent/5 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-title text-background rounded-br-sm"
                        : "bg-secondary text-body rounded-bl-sm"
                    }`}
                  >
                    <MessageText content={msg.content} />
                  </div>
                </div>
              ))
            )}

            {loading && messages[messages.length - 1]?.role !== "assistant" && (
              <div className="flex justify-start">
                <div className="bg-secondary rounded-xl rounded-bl-sm px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="px-4 pb-5 pt-3 border-t border-divider shrink-0">
            <div className="flex items-end gap-2 bg-secondary rounded-xl border border-divider focus-within:border-accent focus-within:ring-1 focus-within:ring-accent transition-all px-3 py-2.5">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything…"
                rows={1}
                className="flex-1 bg-transparent text-sm text-body placeholder:text-text-muted resize-none outline-none leading-relaxed max-h-32 overflow-y-auto"
                onInput={(e) => {
                  const el = e.currentTarget;
                  el.style.height = "auto";
                  el.style.height = Math.min(el.scrollHeight, 128) + "px";
                }}
              />
              <button
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || loading}
                className="shrink-0 w-7 h-7 rounded-lg bg-accent text-accent-foreground flex items-center justify-center hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                aria-label="Send message"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-center text-[10px] text-text-muted mt-2">
              Enter to send · Shift+Enter for new line
            </p>
          </div>
        </div>
      </div>
    </>
  );
};

const MessageText = ({ content }: { content: string }) => {
  const parts = content.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
        }
        return <span key={i} className="whitespace-pre-wrap">{part}</span>;
      })}
    </>
  );
};
