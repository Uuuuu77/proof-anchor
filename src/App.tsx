import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Circle, LockKeyhole, Sparkles } from 'lucide-react'
import { askProvider, auditClaims, buildBrief, loadActions, persistChat, type Claim, type Provider } from '@/lib/buddy'
import './App.css'

type Action = { id: string; action_type: string; detail_json: { route?: string }; created_at: string }

function App() {
  const [query, setQuery] = useState('')
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([])
  const [claims, setClaims] = useState<Claim[]>([])
  const [showActions, setShowActions] = useState(false)
  const [actions, setActions] = useState<Action[]>([])
  const [busy, setBusy] = useState(false)
  const [provider, setProvider] = useState<Provider>('groq')
  const brief = buildBrief()

  useEffect(() => {
    setClaims(auditClaims())
    loadActions().then(setActions)
  }, [])

  async function ask() {
    const text = query.trim()
    if (!text || busy) return
    setBusy(true)
    setQuery('')
    setMessages((current) => [...current, { role: 'user', content: text }])
    try {
      const result = await askProvider(`You are Buddy. Use only the provided library context and be concise. If the context does not support an answer, say so.\n\nLibrary context: goals.md, soul.md, project files.\n\nUser request: ${text}`, provider === 'firecrawl' ? 'groq' : provider)
      const reply = result.text || 'The provider returned no grounded answer.'
      setMessages((current) => [...current, { role: 'assistant', content: reply }])
      await persistChat(text, reply, result.model, { provider, path: 'supabase-edge-function' })
      setActions(await loadActions())
    } catch (error) {
      setMessages((current) => [...current, { role: 'assistant', content: `Provider unavailable. ${error instanceof Error ? error.message : 'Check the Buddy edge function deployment.'}` }])
    } finally {
      setBusy(false)
    }
  }

  return <main className="buddy-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><Sparkles size={15} /></span><span>buddy</span><span className="status-dot" /> <span className="status-copy">grounded</span></div>
      <div className="top-meta"><span>private workspace</span><LockKeyhole size={14} /></div>
    </header>

    <section className="hero">
      <p className="eyebrow">Friday, September 19, 2026</p>
      <h1>Start with what&apos;s<br /><em>actually true.</em></h1>
      <p className="lede">A quiet layer between your work and the next decision. Every answer stays close to its source.</p>
    </section>

    <section className="grid-layout">
      <article className="card brief-card">
        <div className="card-heading"><div><p className="eyebrow">On the desk</p><h2>Today&apos;s brief</h2></div><span className="source-pill">goals.md</span></div>
        <div className="brief-list">{brief.map((item) => <div className="brief-row" key={item.project}><span className="tiny-check"><Check size={12} /></span><div><span className="project-name">{item.project}</span><p>{item.text}</p></div></div>)}</div>
      </article>
      <article className="card audit-card">
        <div className="card-heading"><div><p className="eyebrow">Claims audit</p><h2>CoinByte copy</h2></div><span className="source-pill">verified facts</span></div>
        <p className="audit-intro">A literal check against the current facts file. No new claims authored.</p>
        <div className="claim-list">{claims.map((claim) => <div className="claim-row" key={claim.text}><Circle size={9} className={claim.status === 'Verified' ? 'verified' : 'unverified'} /><span>{claim.text}</span><span className={`claim-status ${claim.status.toLowerCase()}`}>{claim.status}</span></div>)}</div>
      </article>
    </section>

    <section className="chat-section">
      <div className="section-heading"><div><p className="eyebrow">Ask Buddy</p><h2>What are you working through?</h2></div><span className="route-note">rules first / sources always</span></div>
      <div className="provider-bar" aria-label="Provider selection">
        <span className="provider-label">Provider</span>
        {(['groq', 'google'] as const).map((item) => <button key={item} className={provider === item ? 'provider-choice active' : 'provider-choice'} onClick={() => setProvider(item)} disabled={busy}>{item === 'groq' ? 'Groq' : 'Google AI Studio'}</button>)}
        <span className="provider-secure">keys stay server-side</span>
      </div>
      <div className="thread">{messages.length === 0 ? <div className="empty-thread"><span>01</span><p>Ask about CoinByte, Mbote, your portfolio, or Buddy itself.</p></div> : messages.map((message, index) => <div className={`message ${message.role}`} key={`${message.role}-${index}`}><span>{message.role === 'user' ? 'you' : 'buddy'}</span><p>{message.content}</p></div>)}</div>
      <div className="composer"><textarea value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); ask() } }} placeholder="Write a question or point Buddy at a decision..." rows={2} /><button onClick={ask} aria-label="Send to Buddy"><ArrowUpRight size={19} /></button></div>
    </section>

    <section className="actions-section"><button className="actions-toggle" onClick={() => setShowActions((value) => !value)}><span>Action log</span><span className="action-count">{actions.length || 0} recorded</span><ChevronDown size={16} className={showActions ? 'rotated' : ''} /></button>{showActions && <div className="action-log">{actions.length === 0 ? <p>No actions recorded in this workspace yet.</p> : actions.map((action) => <div className="action-row" key={action.id}><span>{action.action_type}</span><strong>{action.detail_json.route ?? 'service'}</strong><time>{new Date(action.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>)}</div>}</section>
    <footer><span>Proof over vision.</span><span>Library-backed by design.</span></footer>
  </main>
}

export default App
