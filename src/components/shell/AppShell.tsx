'use client'

import { Suspense, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogOut, Search } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { BuddyMark } from '@/components/brand/BuddyMark'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DESTINATIONS } from '@/components/shell/destinations'
import { KillSwitchChip } from '@/components/shell/KillSwitchChip'
import { NodeChip } from '@/components/shell/NodeChip'
import { ProjectSwitcher } from '@/components/shell/ProjectSwitcher'
import { ThemeToggle } from '@/components/shell/ThemeToggle'
import { cn } from '@/lib/utils'

// The palette needs cmdk and a dialog. Load that chunk on first use so every
// destination does not pay for it on first load.
const CommandPalette = dynamic(() => import('@/components/shell/CommandPalette').then((mod) => mod.CommandPalette), {
  ssr: false,
})

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { signOut } = useAuth()
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setPaletteOpen((current) => !current)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-surface-1 px-4 py-5 lg:flex">
        <Link href="/today" className="flex items-center gap-2.5 px-2 pb-6 text-text-1">
          <BuddyMark className="h-8 w-8 text-live" />
          <span>
            <strong className="block text-base tracking-tight">buddy</strong>
            <small className="block text-[10px] text-text-3">personal operating system</small>
          </span>
        </Link>

        <Suspense fallback={null}>
          <ProjectSwitcher />
        </Suspense>

        <nav aria-label="Workspace navigation" className="mt-5 grid gap-1">
          {DESTINATIONS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                'flex min-h-10 items-center gap-2.5 rounded-sm px-2.5 text-[13px] text-text-2 transition-colors duration-fast hover:bg-surface-2 hover:text-text-1',
                isActive(href) && 'bg-surface-2 text-text-1 shadow-[inset_2px_0_0_0_var(--color-accent)]',
              )}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
          <div className="flex flex-wrap gap-1.5">
            <KillSwitchChip />
            <NodeChip />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left text-text-1 transition-colors duration-fast hover:bg-surface-2"
              >
                <span className="grid h-8 w-8 place-items-center rounded-sm bg-surface-3 text-[10px] font-bold">JN</span>
                <span className="min-w-0">
                  <span className="block truncate text-[12px]">John Njuguna</span>
                  <span className="block text-[10px] text-text-3">Owner</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuLabel>Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void signOut()}>
                <LogOut size={14} className="mr-2" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur sm:px-6">
          <Link href="/today" className="flex items-center gap-2 text-text-1 lg:hidden">
            <BuddyMark className="h-6 w-6 text-live" />
            <span className="text-sm font-medium">buddy</span>
          </Link>

          <div className="hidden min-w-40 max-w-56 sm:block">
            <Suspense fallback={null}>
              <ProjectSwitcher />
            </Suspense>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <div className="hidden flex-wrap gap-1.5 md:flex">
              <KillSwitchChip />
              <NodeChip />
            </div>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-text-2"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
            >
              <Search size={14} />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden rounded border border-border px-1 text-[10px] text-text-3 sm:inline">⌘K</kbd>
            </Button>
            <ThemeToggle />
          </div>
        </header>

        <main className="px-3 pb-24 pt-5 sm:px-6 lg:pb-10">{children}</main>
      </div>

      <nav
        aria-label="Workspace navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {DESTINATIONS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? 'page' : undefined}
            className={cn(
              'flex flex-1 flex-col items-center gap-1 py-2 text-[10px] text-text-3 transition-colors duration-fast',
              isActive(href) && 'text-live',
            )}
          >
            <Icon size={18} />
            {label}
          </Link>
        ))}
      </nav>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}
