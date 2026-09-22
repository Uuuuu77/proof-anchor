import { useEffect, useMemo, useState } from 'react'
import { ArrowUp, ChevronDown, Clock3, FileText, Github, Menu, Search, Settings2, X, Zap } from 'lucide-react'
import { askProvider, auditClaims, buildBrief, loadActions, persistChat, type Claim, type Provider } from '@/lib/buddy'
import './App.css'

type Mode = 'Chat' | 'Work' | 'Code'
type Action = { id: string; action_type: string; detail_json: { route?: string }; created_at: string }

const navItems = [
  { label: 'Skills', icon: Zap, modes: ['Work', 'Code'] },
  { label: 'Connectors', icon: Github, modes: ['Chat', 'Work', 'Code'] },
  { label: 'Instructions', icon: Settings2, modes: ['Chat', 'Work'] },
  { label: 'Memories', icon: FileText, modes: ['Chat', 'Work'] },
  { label: 'Scheduled', icon: Clock3, modes: ['Work'] },
]

function App() {
  const [mode, setMode] = useState<Mode>('Chat')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modeOpen, setModeOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([])
  const [claims, setClaims] = useState<Claim[]>([])
  const [actions, setActions] = useState<Action[]>([])
  const [busy, setBusy] = useState(false)
  const [provider, setProvider] = useState<Provider>('groq')
  const brief = useMemo(() => buildBrief(), [])

  useEffect(() => { setClaims(auditClaims()); loadActions().then(setActions) }, [])

  async function ask() {
    const text = query.trim()
    if (!text || busy) return
    setBusy(true); setQuery(''); setMessages((current) => [...current, { role: 'user', content: text }])
    try {
      const result = await askProvider(`You are Buddy. Use only the provided library context and be concise. If unsupported, say so. Context: goals.md, soul.md, project files. User request: ${text}`, provider === 'firecrawl' ? 'groq' : provider)
      const reply = result.text || 'The provider returned no grounded answer.'
      setMessages((current) => [...current, { role: 'assistant', content: reply }])
      await persistChat(text, reply, result.model, { provider, mode, grounded: true }); setActions(await loadActions())
    } catch (error) { setMessages((current) => [...current, { role: 'assistant', content: `Provider unavailable. ${error instanceof Error ? error.message : 'Check the Buddy function.'}` }]) }
    finally { setBusy(false) }
  }

  const greeting = mode === 'Code' ? 'ready to review what shipped?' : mode === 'Work' ? 'ready to start a task?' : 'ready to think clearly?'

  return <main className="app-shell">
    <header className="topbar">
      <button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={24} /></button>
      <div className="mode-wrap"><button className="mode-button" onClick={() => setModeOpen(!modeOpen)}>{mode}<ChevronDown size={18} /></button>{modeOpen && <div className="mode-menu">{(['Chat', 'Work', 'Code'] as Mode[]).map((item) => <button key={item} onClick={() => { setMode(item); setModeOpen(false) }}><strong>{item}</strong><span>{item === 'Chat' ? 'Get answers fast' : item === 'Work' ? 'Get complex tasks done' : 'See what shipped'}</span></button>)}</div>}</div>
      <div className="brand-mark"><img src="/favicon.svg" alt="Buddy" /></div>
    </header>

    {sidebarOpen && <><button className="scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" /><aside className="sidebar"><div className="sidebar-top"><button className="mode-button">{mode}<ChevronDown size={18} /></button><Search size={22} /></div><nav>{navItems.filter((item) => item.modes.includes(mode)).map(({ label, icon: Icon }) => <button key={label} className="nav-item" onClick={() => setSidebarOpen(false)}><Icon size={22} />{label}</button>)}</nav><div className="sidebar-projects"><p>Projects <span>+</span></p><span>CoinByte</span><span>Mbote Foundation</span><span>Portfolio</span></div><button className="new-button" onClick={() => { setMessages([]); setSidebarOpen(false) }}><span>+</span> New {mode === 'Code' ? 'session' : 'chat'}</button><div className="profile"><b>JN</b><div><strong>John</strong><small>Private workspace</small></div></div></aside></>}

    <section className={`hero mode-${mode.toLowerCase()}`}><div className="buddy-glyph"><img src="/favicon.svg" alt="Buddy" /></div><p className="greeting">Afternoon John,<br />{greeting}</p><span className="status-chip">grounded / private</span></section>

    {mode === 'Chat' && <section className="chat-content"><div className="thread">{messages.length === 0 ? <p className="empty">No conversation yet. Ask about CoinByte, Mbote, your portfolio, or Buddy.</p> : messages.map((message, index) => <div className={`message ${message.role}`} key={`${message.role}-${index}`}><span>{message.role === 'user' ? 'you' : 'buddy'}</span><p>{message.content}</p></div>)}</div><div className="composer"><textarea value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); ask() } }} placeholder="Ask anything" rows={1} /><button onClick={ask} disabled={busy} aria-label="Send"><ArrowUp size={20} /></button></div><div className="provider-row"><span>Model</span>{(['groq', 'google'] as const).map((item) => <button key={item} className={provider === item ? 'selected' : ''} onClick={() => setProvider(item)}>{item === 'groq' ? 'Groq' : 'Google AI Studio'}</button>)}</div></section>}

    {mode === 'Work' && <section className="work-grid"><article className="surface"><div className="surface-title"><span>Latest run</span><small>daily-brief / goals.md</small></div>{brief.map((item) => <div className="brief-row" key={item.project}><span className="check">✓</span><div><b>{item.project}</b><p>{item.text}</p></div></div>)}</article><article className="surface"><div className="surface-title"><span>Claims audit</span><small>CoinByte facts</small></div>{claims.map((claim) => <div className="claim-row" key={claim.text}><i className={claim.status === 'Verified' ? 'good' : 'bad'} /> <span>{claim.text}</span><b>{claim.status}</b></div>)}</article></section>}

    {mode === 'Code' && <section className="work-grid code-grid"><article className="surface"><div className="surface-title"><span>Repositories</span><small>read-only connector</small></div>{['proof-anchor', 'CoinByte-Web', 'grounds-to-gather'].map((repo) => <div className="repo-row" key={repo}><Github size={20} /><span>{repo}</span><small>recent changes</small></div>)}</article><article className="surface"><div className="surface-title"><span>Next signal</span><small>no writes enabled</small></div><p className="code-note">Buddy reports what changed. Claude Code remains the place where code is written, reviewed, and shipped.</p></article></section>}

    <section className="actions-section"><button className="actions-toggle" onClick={() => setActions(actions.length ? [] : actions)}><span>Action log</span><small>{actions.length || 0} recorded</small><ChevronDown size={16} /></button></section>
  </main>
}

export default App

