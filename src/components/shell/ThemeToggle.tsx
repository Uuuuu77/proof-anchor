'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  const next = resolvedTheme === 'paper' || resolvedTheme === 'light' ? 'ink' : 'paper'
  const label = next === 'ink' ? 'Switch to ink theme' : 'Switch to paper theme'

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => setTheme(next)}
      disabled={!mounted}
    >
      {next === 'ink' ? <Moon size={17} /> : <Sun size={17} />}
    </Button>
  )
}
