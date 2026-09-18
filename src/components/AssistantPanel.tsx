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

const truncateTitle = (title: string) => (title.length > 45 ? `${title.slice(0, 45)}…` : title);

export const AssistantPanel = ({ open, onClose, proofData }: AssistantPanelProps) => {
  const { session } = useAuth();
  const { conversations, createConversation, deleteConversation, renameConversation, fetchMessages, refresh } = useConversations();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrating, setHydrating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 250);
    }
  }, [open, activeId]);

  useEffect(() => {
    if (open && window.innerWidth >= 640) setSidebarOpen(true);
    if (open && window.innerWidth < 640) setSidebarOpen(false);
  }, [open]);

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

  const selectConversation = useCallback(async (id: string) => {
    setActiveId(id);
    setHydrating(true);
    const rows = await fetchMessages(id);
    setMessages(rows.map((r) => ({ role: r.role, content: r.content })));
    setHydrating(false);
  }, [fetchMessages]);

  const startNewConversation = useCallback(() => {
    setActiveId(null);
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }, []);

  const clearConversation = async () => {
    if (!activeId) return;
    await supabase.from("buddy_messages" as any).delete().eq("conversation_id", activeId);
    setMessages([]);
    toast({ title: "Conversation cleared" });
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteConversation(id);
    if (activeId === id) {
      setActiveId(null);
      setMessages([]);
    }
  };

  const sendMessage = async (userText: string) => {
    if (!userText.trim() || loading || !session || isOffline) return;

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

    await supabase.from("buddy_messages" as any).insert({
      conversation_id: conversationId,
      user_id: session.user.id,
      role: "user",
      content: userText,
    });

    if (messages.length === 0) {
      const title = truncateTitle(userText.trim() || "New conversation");
      await renameConversation(conversationId, title);
    }

    let assistantSoFar = "";
    const upsertAssistant = (chunk: string) => {
      assistantSoFar += chunk;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant") {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: assistantSoFar } : m));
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
          toast({ title: "Rate limit reached", description: "You're sending messages quickly — take a breath." });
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        textBuffer += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, nl);
          textBuffer = textBuffer.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || !line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) upsertAssistant(content);
          } catch {
            // ignore malformed chunk
          }
        }
      }

      if (assistantSoFar.trim()) {
        await supabase.from("buddy_messages" as any).insert({
          conversation_id: conversationId,
          user_id: session.user.id,
          role: "assistant",
          content: assistantSoFar,
        });
        await supabase.from("buddy_conversations" as any).update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
        refresh();
      }
    } catch {
      toast({ title: "Connection error", description: "Please try again." });
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px] transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`} onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label="Buddy assistant"
        className={`fixed top-0 right-0 z-50 h-full w-full sm:w-[640px] bg-background border-l border-divider shadow-2xl flex transition-transform duration-300 ${open ? "translate-x-0" : "translate-x-full"}`}
        style={{ transitionTimingFunction: "cubic-bezier(0.34, 1.56, 0.64, 1)" }}
      >
        <aside className={`flex-col border-r border-divider bg-secondary/30 transition-all duration-200 overflow-hidden ${sidebarOpen ? "w-56 flex" : "w-0 hidden sm:flex"}`}>
          <div className="p-3 shrink-0">
            <button onClick={startNewConversation} className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md border border-divider bg-background hover:bg-secondary text-body transition-colors">
              <Plus className="w-3.5 h-3.5" /> New chat
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
            {conversations.length === 0 ? <p className="px-3 py-2 text-xs text-text-muted">No conversations yet.</p> : conversations.map((c) => (
              <button key={c.id} onClick={() => selectConversation(c.id)} className={`group w-full flex items-center gap-2 px-2.5 py-2 text-sm rounded-md transition-colors text-left ${activeId === c.id ? "bg-secondary text-title" : "text-body hover:bg-secondary/60"}`}>
                <MessageSquare className="w-3.5 h-3.5 shrink-0 text-text-muted" />
                <span className="truncate flex-1">{truncateTitle(c.title)}</span>
                <span role="button" tabIndex={0} onClick={(e) => handleDelete(c.id, e)} className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-background text-text-muted hover:text-destructive transition-opacity cursor-pointer" aria-label="Delete conversation">
                  <Trash2 className="w-3 h-3" />
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center justify-between px-5 py-4 border-b border-divider shrink-0">
            <div className="flex items-center gap-2">
              <button onClick={() => setSidebarOpen((v) => !v)} className="p-1.5 rounded-md text-text-muted hover:text-body hover:bg-secondary transition-colors" aria-label="Toggle conversations sidebar">
                <PanelLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-accent flex items-center justify-center"><Bot className="w-4 h-4 text-accent-foreground" /></div>
                <div>
                  <p className="text-sm font-medium text-title leading-none">buddy assistant</p>
                  <p className="text-xs text-text-muted mt-1 leading-none">growth · focus · finance</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeId && <button onClick={clearConversation} className="p-1.5 rounded-md text-text-muted hover:text-destructive hover:bg-secondary transition-colors" aria-label="Clear conversation"><Trash2 className="w-4 h-4" /></button>}
              <button onClick={onClose} className="p-1.5 rounded-md text-text-muted hover:text-body hover:bg-secondary transition-colors" aria-label="Close assistant"><X className="w-4 h-4" /></button>
            </div>
          </div>

          {isOffline && <div className="px-4 py-2 text-xs bg-amber-100/70 text-amber-800 border-b border-amber-200">You're offline — messages will send when reconnected.</div>}

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {hydrating ? <div className="flex items-center justify-center py-10"><Loader2 className="w-4 h-4 animate-spin text-text-muted" /></div> : messages.length === 0 ? (
              <div className="space-y-6">
                <div className="text-center pt-6"><p className="text-sm text-body leading-relaxed italic">"A calm companion for the hard parts of building."</p></div>
                <div className="space-y-2">
                  <p className="text-xs text-text-muted uppercase tracking-wider">Try asking</p>
                  <div className="space-y-2">
                    {SUGGESTED_PROMPTS.map((prompt, i) => (
                      <button key={prompt} onClick={() => sendMessage(prompt)} className="w-full text-left text-sm text-body px-3 py-2.5 rounded-lg border border-divider hover:border-accent hover:text-accent hover:bg-accent/5 transition-all opacity-0 translate-y-1 animate-[fadeInUp_.25s_ease-out_forwards]" style={{ animationDelay: `${i * 80}ms` }}>
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${msg.role === "user" ? "bg-title text-background rounded-br-sm" : "bg-secondary text-body rounded-bl-sm"}`}>
                  <MessageText content={msg.content} />
                </div>
              </div>
            ))}

            {loading && messages[messages.length - 1]?.role !== "assistant" && (
              <div className="flex justify-start"><div className="bg-secondary rounded-xl rounded-bl-sm px-4 py-3"><div className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "0ms" }} /><div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "150ms" }} /><div className="w-1.5 h-1.5 rounded-full bg-text-muted animate-bounce" style={{ animationDelay: "300ms" }} /></div></div></div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="px-4 pb-5 pt-3 border-t border-divider shrink-0">
            <label htmlFor="buddy-message" className="sr-only">Message Buddy</label>
            <div className="flex items-end gap-2 bg-secondary rounded-xl border border-divider focus-within:border-accent focus-within:ring-1 focus-within:ring-accent transition-all px-3 py-2.5">
              <textarea
                id="buddy-message"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 4000))}
                onKeyDown={handleKeyDown}
                placeholder={isOffline ? "Waiting for connection…" : "Ask Buddy anything…"}
                rows={1}
                maxLength={4000}
                className="flex-1 bg-transparent text-sm text-body placeholder:text-text-muted resize-none outline-none leading-relaxed max-h-32 overflow-y-auto"
                onInput={(e) => {
                  const el = e.currentTarget;
                  el.style.height = "auto";
                  el.style.height = Math.min(el.scrollHeight, 128) + "px";
                }}
              />
              <button onClick={() => sendMessage(input)} disabled={!input.trim() || loading || isOffline} className="shrink-0 w-8 h-8 rounded-lg bg-accent text-accent-foreground flex items-center justify-center hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all" aria-label="Send message">
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="flex items-center justify-between px-1 mt-2">
              <p className="text-[10px] text-text-muted">Enter to send · Shift+Enter for new line</p>
              <p className={`text-[10px] tabular-nums ${input.length > 3600 ? "text-destructive" : "text-text-muted"}`}>{input.length}/4000</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

const renderInlineMarkdown = (line: string) => {
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={idx}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return <em key={idx}>{token.slice(1, -1)}</em>;
    }
    return <span key={idx}>{token}</span>;
  });
};

const MessageText = ({ content }: { content: string }) => {
  const lines = content.split("\n");
  const listLines = lines.filter((line) => line.trim().startsWith("- ") || line.trim().startsWith("• "));

  if (listLines.length === lines.length && lines.length > 0) {
    return <ul className="list-disc pl-5 space-y-1">{lines.map((line, i) => <li key={i}>{renderInlineMarkdown(line.replace(/^\s*[-•]\s+/, ""))}</li>)}</ul>;
  }

  return <span className="whitespace-pre-wrap">{lines.map((line, i) => <span key={i}>{renderInlineMarkdown(line)}{i < lines.length - 1 ? "\n" : ""}</span>)}</span>;
};
