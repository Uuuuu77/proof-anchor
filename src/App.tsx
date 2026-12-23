'use client'

import { useEffect, useState } from 'react'
import { ArrowUp, BookOpen, CheckCircle2, ChevronDown, ClipboardList, Clock3, FileText, Github, LogOut, Menu, PanelLeftClose, Plus, Search, Settings2, ShieldAlert, Sparkles, X, Zap } from 'lucide-react'
import { auditClaims, buildBrief, loadActions, persistChat, type Claim } from '@/lib/buddy'
import { chatErrorMessage } from '@/lib/chatError'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'
import './App.css'

type Mode = 'Chat' | 'Work' | 'Code'
type Surface = 'overview' | 'skills' | 'connectors' | 'instructions' | 'memories' | 'scheduled' | 'settings' | 'traces'
type Action = { id: string; action_type: string; detail_json: { route?: string }; created_at: string }

type Project = { id?: string; name: string; meta: string; description?: string; slug?: string; repo?: string | null }
const fallbackProjects: Project[] = [
  { name: 'CoinByte', meta: 'Product, strategy, and launch' },
  { name: 'Mbote Foundation', meta: 'Mission, programs, and operations' },
  { name: 'Portfolio', meta: 'Personal brand and proof' },
]

const navItems: { label: string; icon: typeof Zap; surface: Surface; modes: Mode[]; enabled: boolean; hint?: string }[] = [
  { label: 'Skills', icon: Zap, surface: 'skills', modes: ['Work'], enabled: true },
  { label: 'Connectors', icon: Github, surface: 'connectors', modes: ['Chat', 'Work', 'Code'], enabled: true },
  { label: 'Instructions', icon: Settings2, surface: 'instructions', modes: ['Chat', 'Work'], enabled: true },
  { label: 'Memories', icon: FileText, surface: 'memories', modes: ['Chat', 'Work'], enabled: true },
  { label: 'Scheduled', icon: Clock3, surface: 'scheduled', modes: ['Work'], enabled: true, hint: 'Manual until cron is enabled' },
  { label: 'Settings', icon: ShieldAlert, surface: 'settings', modes: ['Chat', 'Work', 'Code'], enabled: true },
  { label: 'Trace review', icon: ClipboardList, surface: 'traces', modes: ['Work', 'Code'], enabled: true, hint: 'Annotate the first upstream failure before metrics' },
]

function App() {
  const { signOut } = useAuth()
  const [mode, setMode] = useState<Mode>('Chat')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modeOpen, setModeOpen] = useState(false)
  const [surface, setSurface] = useState<Surface>('overview')
  const [projects, setProjects] = useState<Project[]>(fallbackProjects)
  const [project, setProject] = useState<Project>(fallbackProjects[0])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [projectOpen, setProjectOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([])
  const [claims, setClaims] = useState<Claim[]>([])
  const [actions, setActions] = useState<Action[]>([])
  const [busy, setBusy] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [memories, setMemories] = useState<{ id: string; content: string }[]>([])
  const [memoryInput, setMemoryInput] = useState('')
  const [contentBusy, setContentBusy] = useState(false)
  const [skillResult, setSkillResult] = useState('')
  const [traces, setTraces] = useState<{ id: string; eventType: string; createdAt: string; annotation: string; reviewed: boolean; summary: string }[]>([])
  const [traceDrafts, setTraceDrafts] = useState<Record<string, string>>({})
  const [traceBusy, setTraceBusy] = useState(false)
  const [tracesLoading, setTracesLoading] = useState(false)
  const [evalBusyId, setEvalBusyId] = useState<string | null>(null)
  const [evalWritten, setEvalWritten] = useState<Record<string, boolean>>({})
  const [repositories, setRepositories] = useState<{ repo: string; connected: boolean; detail: string; updatedAt?: string; url?: string }[]>([])
  const [killSwitch, setKillSwitch] = useState<boolean | null>(null)
  const [nodeStatus, setNodeStatus] = useState<'online' | 'offline' | null>(null)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const brief = buildBrief()

  useEffect(() => {
    setClaims(auditClaims()); loadActions().then(setActions)
    supabase.auth.getSession().then(({ data }) => data.session ? fetch('/api/github/status', { headers: { Authorization: `Bearer ${data.session.access_token}` } }) : null).then((response) => response?.ok ? response.json() : []).then(setRepositories).catch(() => setRepositories([]))
    supabase.auth.getSession().then(({ data }) => data.session ? fetch('/api/workspace/settings', { headers: { Authorization: `Bearer ${data.session.access_token}` } }) : null).then((response) => response?.ok ? response.json() : null).then((body) => { if (body && typeof body.killSwitch === 'boolean') setKillSwitch(body.killSwitch) }).catch(() => setKillSwitch(null))
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) { setProjectsLoading(false); return }
      const response = await fetch('/api/workspace/projects', { headers: { Authorization: `Bearer ${data.session.access_token}` } })
      if (response.ok) { const rows = await response.json(); const next = rows.map((row: { id: string; name: string; description: string; slug: string; repo: string | null }) => ({ ...row, meta: row.description })); if (next.length) { setProjects(next); setProject(next[0]); loadContent(next[0]) } }
      setProjectsLoading(false)
    }).catch(() => setProjectsLoading(false))
  }, [])

  useEffect(() => {
    if (surface !== 'traces') return
    loadTraces()
  }, [surface])

  useEffect(() => {
    if (surface !== 'settings') return
    supabase.auth.getSession().then(({ data }) => data.session ? fetch('/api/workspace/nodes', { headers: { Authorization: `Bearer ${data.session.access_token}` } }) : null).then((response) => response?.ok ? response.json() : null).then((body) => { if (body && (body.status === 'online' || body.status === 'offline')) setNodeStatus(body.status) }).catch(() => setNodeStatus(null))
  }, [surface])

  async function ask() {
    const text = query.trim()
    if (!text || busy) return
    setBusy(true); setQuery(''); setMessages((current) => [...current, { role: 'user', content: text }])
    try {
      const { data: auth } = await supabase.auth.getSession(); if (!auth.session) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch('/api/buddy/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.session.access_token}` }, body: JSON.stringify({ provider: mode === 'Code' ? 'google' : 'groq', prompt: `You are Buddy, John's personal assistant. Active project: ${project.name}. Mode: ${mode}. Use grounded context and be concise. User request: ${text}` }) }).catch(() => null)
      if (!response) throw new Error('Unable to reach Buddy right now. Check your connection and try again.')
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(chatErrorMessage(response.status, result))
      if (!result) throw new Error('Buddy returned an unreadable reply. Try again.')
      setMessages((current) => [...current, { role: 'assistant', content: result.text || 'No grounded answer returned.' }])
      await persistChat(text, result.text, result.model, { mode, project: project.name, grounded: true }); setActions(await loadActions())
    } catch (error) { setMessages((current) => [...current, { role: 'assistant', content: error instanceof Error ? error.message : 'Unable to reach Buddy right now. Try again shortly.' }]) }
    finally { setBusy(false) }
  }

  async function createProject() {
    const name = window.prompt('Project name')?.trim()
    if (!name) return
    const description = window.prompt('Short description')?.trim() ?? ''
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const response = await fetch('/api/workspace/projects', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, description }) })
    if (response.ok) { const row = await response.json(); const next = { ...row, meta: row.description }; setProjects((current) => [...current, next]); setProject(next); setProjectOpen(false) }
  }

  async function loadContent(nextProject = project) {
    const { data } = await supabase.auth.getSession(); if (!data.session) return
    const response = await fetch(`/api/workspace/content?projectId=${nextProject.id ?? ''}`, { headers: { Authorization: `Bearer ${data.session.access_token}` } })
    if (response.ok) { const body = await response.json(); setInstruction(body.instruction?.content ?? ''); setMemories(body.memories ?? []) }
  }
  async function loadEvalReports() {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const response = await fetch('/api/workspace/evals', { headers: { Authorization: `Bearer ${data.session.access_token}` } })
    if (response.ok) {
      const rows = await response.json()
      const next: Record<string, boolean> = {}
      rows.forEach((row: { traceEventId: string }) => { next[row.traceEventId] = true })
      setEvalWritten((current) => ({ ...next, ...current }))
    }
  }
  async function loadTraces() {
    setTracesLoading(true)
    const { data } = await supabase.auth.getSession()
    if (!data.session) { setTracesLoading(false); return }
    const response = await fetch('/api/workspace/traces', { headers: { Authorization: `Bearer ${data.session.access_token}` } })
    if (response.ok) {
      const rows = await response.json()
      setTraces(rows)
      const drafts: Record<string, string> = {}
      rows.forEach((row: { id: string; annotation: string }) => { drafts[row.id] = row.annotation })
      setTraceDrafts(drafts)
    }
    setTracesLoading(false)
    loadEvalReports()
  }
  async function writeEval(id: string) {
    setEvalBusyId(id)
    const { data } = await supabase.auth.getSession()
    if (data.session) {
      const response = await fetch('/api/workspace/evals', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ traceEventId: id, metrics: {} }) })
      if (response.ok) setEvalWritten((current) => ({ ...current, [id]: true }))
    }
    setEvalBusyId(null)
  }
  async function saveTrace(id: string) {
    const annotation = (traceDrafts[id] ?? '').trim()
    if (!annotation) return
    setTraceBusy(true)
    const { data } = await supabase.auth.getSession()
    if (data.session) {
      const response = await fetch('/api/workspace/traces', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ traceEventId: id, annotation }) })
      if (response.ok) await loadTraces()
    }
    setTraceBusy(false)
  }
  async function saveInstruction() {
    setContentBusy(true); const { data } = await supabase.auth.getSession(); if (data.session) await fetch('/api/workspace/content', { method: 'PUT', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: project.id, content: instruction }) }); setContentBusy(false)
  }
  async function addMemory() {
    if (!memoryInput.trim()) return; setContentBusy(true); const { data } = await supabase.auth.getSession(); if (data.session) { const response = await fetch('/api/workspace/content', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: project.id, content: memoryInput }) }); if (response.ok) { const memory = await response.json(); setMemories((current) => [memory, ...current]); setMemoryInput('') } } setContentBusy(false)
  }
  async function removeMemory(id: string) { const { data } = await supabase.auth.getSession(); if (data.session) { await fetch(`/api/workspace/content?id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${data.session.access_token}` } }); setMemories((current) => current.filter((memory) => memory.id !== id)) } }
  async function toggleKillSwitch() {
    if (killSwitch === null || settingsBusy) return
    setSettingsBusy(true)
    const next = !killSwitch
    const { data } = await supabase.auth.getSession()
    if (data.session) {
      const response = await fetch('/api/workspace/settings', { method: 'PUT', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ killSwitch: next }) })
      const body = await response.json().catch(() => null)
      if (response.ok && body && typeof body.killSwitch === 'boolean') setKillSwitch(body.killSwitch)
    }
    setSettingsBusy(false)
  }
  async function runSkill(skill: string) { setContentBusy(true); setSkillResult(''); const { data } = await supabase.auth.getSession(); if (data.session) { const response = await fetch('/api/workspace/skills', { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ skill, project: project.name }) }); const body = await response.json(); setSkillResult(body.result ?? body.error) } setContentBusy(false) }

  const setModeAndReset = (next: Mode) => { setMode(next); setSurface('overview'); setModeOpen(false) }
  const greeting = mode === 'Code' ? 'see what shipped?' : mode === 'Work' ? 'start a task?' : 'think clearly?'

  return <main className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}>
      <div className="sidebar-brand"><div className="brand-mark"><img src="/favicon.svg" alt="Buddy" /></div><div><strong>buddy</strong><small>personal operating system</small></div><button className="close-sidebar" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><PanelLeftClose size={18} /></button></div>
      <div className="workspace-label">WORKSPACE <span>PRIVATE</span></div>
      <div className="project-picker"><button onClick={() => setProjectOpen(!projectOpen)}><span className="project-dot" /> <span><b>{project.name}</b><small>{project.meta}</small></span><ChevronDown size={16} /></button>{projectOpen && <div className="project-menu">{projectsLoading ? <div className="project-loading">Loading projects…</div> : projects.map((item) => <button key={item.name} onClick={() => { setProject(item); loadContent(item); setProjectOpen(false); setSidebarOpen(false) }}><span className="project-dot" /><span><b>{item.name}</b><small>{item.meta}</small></span>{item.name === project.name && <CheckCircle2 size={15} />}</button>)}<button className="disabled-row" onClick={createProject}><Plus size={15} /> New project <small>Create in Postgres</small></button></div>}</div>
      <nav className="side-nav" aria-label="Workspace navigation">{navItems.filter((item) => item.modes.includes(mode)).map(({ label, icon: Icon, surface: target, enabled, hint }) => <button key={label} className={`nav-item ${surface === target ? 'active' : ''} ${!enabled ? 'disabled' : ''}`} onClick={() => enabled && setSurface(target)} disabled={!enabled} title={!enabled ? hint : undefined}><Icon size={18} /><span>{label}</span>{!enabled && <small>{hint}</small>}</button>)}</nav>
      <div className="sidebar-footer"><div className="connection-state"><span className="pulse" /><span><b>Workspace online</b><small>Authenticated session protected</small></span></div><button className="profile" onClick={() => void signOut()} aria-label="Sign out"><span>JN</span><span><b>John Njuguna</b><small>Owner</small></span><LogOut size={16} /></button></div>
    </aside>
    {sidebarOpen && <button className="scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
    <section className="main-column">
      <header className="topbar"><button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={21} /></button><div className="context-line"><span className="eyebrow">{project.name}</span><span className="context-separator">/</span><span>{mode}</span></div><div className="mode-wrap"><button className="mode-button" onClick={() => setModeOpen(!modeOpen)} aria-expanded={modeOpen}>{mode}<ChevronDown size={16} /></button>{modeOpen && <div className="mode-menu">{(['Chat', 'Work', 'Code'] as Mode[]).map((item) => <button key={item} onClick={() => setModeAndReset(item)}><strong>{item}</strong><span>{item === 'Chat' ? 'Think and decide' : item === 'Work' ? 'Run useful skills' : 'Inspect what shipped'}</span></button>)}</div>}</div></header>
      {surface === 'overview' && <><section className={`hero mode-${mode.toLowerCase()}`}><div className="hero-kicker"><span className="status-dot" /> {mode === 'Chat' ? 'grounded assistant' : mode === 'Work' ? 'delegation surface' : 'read-only status'}</div><div className="buddy-glyph"><img src="/favicon.svg" alt="Buddy" /></div><h1>Good afternoon, John.<br /><span>{greeting}</span></h1><p className="hero-subtitle">Working in <b>{project.name}</b> with the context you chose.</p></section>
      {mode === 'Chat' && <section className="chat-content"><div className="thread">{messages.length === 0 ? <div className="empty-state"><Sparkles size={18} /><p>Ask Buddy about a decision, a launch, or what deserves your attention next.</p><div className="suggestions"><button onClick={() => setQuery('What should I focus on for CoinByte this week?')}>What should I focus on this week?</button><button onClick={() => setQuery('Summarize the latest project context')}>Summarize project context</button></div></div> : messages.map((message, index) => <div className={`message ${message.role}`} key={`${message.role}-${index}`}><span>{message.role === 'user' ? 'you' : 'buddy'}</span><p>{message.content}</p></div>)}</div><div className="composer"><textarea value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); ask() } }} placeholder="Ask Buddy anything" rows={1} aria-label="Ask Buddy" /><button onClick={ask} disabled={busy || !query.trim()} aria-label="Send message">{busy ? <span className="spinner" /> : <ArrowUp size={19} />}</button></div><div className="composer-meta"><span>Enter to send · Shift + Enter for a new line</span><span className="route-note">Automatic routing</span></div></section>}
      {mode === 'Work' && <section className="work-grid"><article className="surface featured-surface"><div className="surface-title"><span><Zap size={16} /> Latest brief</span><small>Today · {project.name}</small></div>{brief.map((item) => <div className="brief-row" key={item.project}><span className="check">✓</span><div><b>{item.project}</b><p>{item.text}</p></div></div>)}<button className="surface-action" onClick={() => runSkill('daily-brief')} disabled={contentBusy}>{contentBusy ? 'Running…' : 'Run daily brief'} </button>{skillResult && <pre className="skill-result">{skillResult}</pre>}</article><article className="surface"><div className="surface-title"><span><CheckCircle2 size={16} /> Claims audit</span><small>Read-only preview</small></div>{claims.map((claim) => <div className="claim-row" key={claim.text}><i className={claim.status === 'Verified' ? 'good' : 'bad'} /><span>{claim.text}</span><b>{claim.status}</b></div>)}</article></section>}
      {mode === 'Code' && <section className="work-grid code-grid"><article className="surface"><div className="surface-title"><span><Github size={16} /> Repository status</span><small>Read-only</small></div>{(repositories.length ? repositories : ['proof-anchor', 'CoinByte-Web', 'grounds-to-gather'].map((repo) => ({ repo, connected: false, detail: 'Loading repository status' }))).map((item) => <div className="repo-row" key={item.repo}><Github size={18} /><span><b>{item.repo}</b><small>{item.detail}</small></span><em className={item.connected ? 'repo-connected' : ''}>{item.connected ? 'Available' : 'Unavailable'}</em></div>)}</article><article className="surface callout"><BookOpen size={19} /><b>Code mode is intentionally read-only</b><p>Buddy will report commits and issues once GitHub is connected. Writing and shipping stays under your control.</p><button onClick={() => setSurface('connectors')}>Manage GitHub status</button></article></section>}</>}
      {surface !== 'overview' && <section className="panel-page"><div className="panel-heading"><div><span className="eyebrow">Workspace</span><h1>{surface[0].toUpperCase() + surface.slice(1)}</h1></div><button className="icon-button" onClick={() => setSurface('overview')} aria-label="Close panel"><X size={19} /></button></div>{surface === 'connectors' && <div className="settings-list"><div className="setting-row active-setting"><Github size={20} /><span><b>GitHub</b><small>Connect repositories and inspect status</small></span><button disabled>Connect <small>Coming next</small></button></div><div className="setting-row disabled-setting"><span className="connector-letter">G</span><span><b>Gmail</b><small>Not connected yet</small></span><em>Disabled</em></div><div className="setting-row disabled-setting"><span className="connector-letter">S</span><span><b>Slack</b><small>Not connected yet</small></span><em>Disabled</em></div></div>}{surface === 'instructions' && <div className="editor-panel"><textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="Write the system instructions Buddy should follow for this project." rows={12} /><button className="surface-action" onClick={saveInstruction} disabled={contentBusy}>{contentBusy ? 'Saving…' : 'Save instructions'}</button></div>}{surface === 'memories' && <div className="editor-panel"><div className="memory-add"><input value={memoryInput} onChange={(event) => setMemoryInput(event.target.value)} placeholder="Add a memory for this project" /><button onClick={addMemory} disabled={contentBusy || !memoryInput.trim()}><Plus size={16} /> Add</button></div><div className="memory-list">{memories.length ? memories.map((memory) => <div className="memory-row" key={memory.id}><span>{memory.content}</span><button onClick={() => removeMemory(memory.id)} aria-label="Delete memory"><X size={15} /></button></div>) : <p className="muted-copy">No project memories yet.</p>}</div></div>}{surface === 'settings' && <div className="settings-list"><div className="setting-row kill-switch-row"><ShieldAlert size={20} /><span><b>Kill switch</b><small>{killSwitch === null ? 'Loading settings…' : killSwitch ? 'On. Every Bud is paused and no model calls run.' : 'Off. Buds can run.'}</small></span><button type="button" className={`toggle ${killSwitch ? 'toggle-on' : ''}`} onClick={toggleKillSwitch} disabled={killSwitch === null || settingsBusy} aria-pressed={killSwitch === true} aria-label="Kill switch">{killSwitch === null ? '…' : killSwitch ? 'Turn off' : 'Turn on'}</button></div><div className="setting-row"><span className="connector-letter">N</span><span><b>Buddy Node</b><small>{nodeStatus === null ? 'Loading node status…' : nodeStatus === 'online' ? 'Online. Local tasks can run on your machine.' : 'Offline. Tasks stay queued until the node connects.'}</small></span><em>{nodeStatus === null ? '…' : nodeStatus === 'online' ? 'Online' : 'Offline'}</em></div></div>}{surface === 'traces' && <div className="editor-panel"><div className="trace-list">{tracesLoading ? <p className="muted-copy">Loading traces…</p> : traces.length ? traces.map((trace) => <div className="trace-row" key={trace.id}><div className="trace-meta"><b>{trace.eventType}</b><small>{new Date(trace.createdAt).toLocaleString()}</small>{trace.summary && <span className="trace-summary">{trace.summary}</span>}{trace.reviewed && <em className="trace-reviewed">Reviewed</em>}</div><textarea value={traceDrafts[trace.id] ?? ''} onChange={(event) => setTraceDrafts((current) => ({ ...current, [trace.id]: event.target.value }))} placeholder="First upstream failure, in free text" rows={3} /><button className="surface-action" onClick={() => saveTrace(trace.id)} disabled={traceBusy || !(traceDrafts[trace.id] ?? '').trim()}>{trace.reviewed ? 'Update' : 'Save'}</button>{trace.reviewed && <button className="surface-action" onClick={() => writeEval(trace.id)} disabled={evalBusyId === trace.id}>{evalWritten[trace.id] ? 'Written' : 'Write eval'}</button>}</div>) : <p className="muted-copy">No traces yet.</p>}</div></div>}{surface === 'skills' && <div className="skill-list">{[['claims-audit', 'Claims audit'], ['daily-brief', 'Daily brief'], ['research-brief', 'Research brief']].map(([id, label]) => <div className="setting-row" key={id}><Zap size={18} /><span><b>{label}</b><small>Run against {project.name}</small></span><button onClick={() => runSkill(id)} disabled={contentBusy}>Run</button></div>)}{skillResult && <pre className="skill-result">{skillResult}</pre>}</div>}{surface === 'scheduled' && <div className="coming-panel"><div className="coming-icon"><Clock3 size={22} /></div><h2>Daily brief is ready to run.</h2><p>Buddy keeps scheduling manual until a deployment cron is explicitly enabled. Run it now or open Skills.</p><button onClick={() => runSkill('daily-brief')} disabled={contentBusy}>{contentBusy ? 'Running…' : 'Run daily brief now'}</button></div>}</section>}
      <footer className="action-footer"><button className="actions-toggle" onClick={() => setActionsOpen(!actionsOpen)}><span>Action log</span><small>{actions.length || 0} recorded</small><ChevronDown size={15} className={actionsOpen ? 'rotate' : ''} /></button>{actionsOpen && <div className="action-list">{actions.length ? actions.slice(0, 6).map((action) => <div key={action.id}><span className="status-dot" /><span>{action.action_type}</span><small>{new Date(action.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div>) : <p>No actions recorded yet.</p>}</div>}</footer>
    </section>
  </main>
}

export default App
