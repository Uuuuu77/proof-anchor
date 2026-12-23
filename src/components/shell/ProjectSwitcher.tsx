'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Check, ChevronDown, FolderOpen, Plus } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'

type Project = { id: string; name: string; description: string | null }

export function ProjectSwitcher() {
  const { session } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const selectedId = searchParams.get('project')

  const [projects, setProjects] = useState<Project[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let active = true
    setState('loading')
    fetch('/api/workspace/projects', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load projects')
        const rows = (await response.json()) as Project[]
        if (!active) return
        setProjects(rows.map((row) => ({ id: row.id, name: row.name, description: row.description ?? null })))
        setState('ready')
      })
      .catch(() => {
        if (active) setState('error')
      })
    return () => {
      active = false
    }
  }, [session?.access_token])

  useEffect(() => {
    if (state !== 'ready' || projects.length === 0) return
    if (selectedId && projects.some((project) => project.id === selectedId)) return
    const params = new URLSearchParams(searchParams.toString())
    params.set('project', projects[0].id)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }, [pathname, projects, router, searchParams, selectedId, state])

  const selected = projects.find((project) => project.id === selectedId) ?? null
  const label =
    state === 'loading'
      ? 'Loading projects…'
      : state === 'error'
        ? 'Projects unavailable'
        : selected?.name ?? (projects.length ? 'Choose a project' : 'No projects yet')

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-md border border-border bg-surface-1 px-2.5 py-1.5 text-left text-xs text-text-1 transition-colors duration-fast hover:border-strong"
      >
        <FolderOpen size={14} className="shrink-0 text-text-2" />
        <span className="truncate">{label}</span>
        <ChevronDown size={14} className="ml-auto shrink-0 text-text-3" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+0.375rem)] z-20 grid w-64 gap-1 rounded-md border border-border bg-surface-2 p-1.5 shadow-lg"
        >
          {projects.map((project) => (
            <button
              key={project.id}
              type="button"
              role="menuitem"
              onClick={() => {
                const params = new URLSearchParams(searchParams.toString())
                params.set('project', project.id)
                router.replace(`${pathname}?${params.toString()}`, { scroll: false })
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-xs text-text-1 transition-colors duration-fast hover:bg-surface-3',
              )}
            >
              <span className="truncate">{project.name}</span>
              {project.id === selectedId ? <Check size={13} className="ml-auto text-live" /> : null}
            </button>
          ))}

          {state === 'ready' && projects.length === 0 ? (
            <p className="px-2 py-2 text-xs leading-relaxed text-text-2">
              No projects yet. The create sheet arrives in U5.
            </p>
          ) : null}
          {state === 'error' ? (
            <p className="px-2 py-2 text-xs leading-relaxed text-text-2">
              Projects could not load. The list stays empty until the request works.
            </p>
          ) : null}

          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-xs text-text-3"
            title="Creating a project from the UI is queued for U5."
            disabled
          >
            <Plus size={13} /> New project <small>Coming in U5</small>
          </button>
        </div>
      ) : null}
    </div>
  )
}
