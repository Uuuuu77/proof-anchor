'use client'

import { useRouter } from 'next/navigation'
import { Moon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DESTINATIONS } from '@/components/shell/destinations'

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const nextTheme = resolvedTheme === 'paper' || resolvedTheme === 'light' ? 'ink' : 'paper'

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <DialogTitle className="sr-only">Command palette</DialogTitle>
      <DialogDescription className="sr-only">Jump to a destination or switch the theme.</DialogDescription>
      <CommandInput placeholder="Go to a destination…" />
      <CommandList>
        <CommandEmpty>No destination found.</CommandEmpty>
        <CommandGroup heading="Destinations">
          {DESTINATIONS.map(({ href, label, icon: Icon }) => (
            <CommandItem
              key={href}
              value={label}
              onSelect={() => {
                onOpenChange(false)
                router.push(href)
              }}
            >
              <Icon size={15} className="mr-2 text-text-2" />
              {label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Theme">
          <CommandItem
            value="Switch theme"
            onSelect={() => {
              setTheme(nextTheme)
              onOpenChange(false)
            }}
          >
            <Moon size={15} className="mr-2 text-text-2" />
            Switch to {nextTheme} theme
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
