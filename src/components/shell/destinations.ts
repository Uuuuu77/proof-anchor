import { CalendarDays, Library, ListChecks, MessageSquare, Settings2, Terminal } from 'lucide-react'

// The six top-level destinations. No other top-level destination is added.
export const DESTINATIONS = [
  { href: '/today', label: 'Today', icon: CalendarDays },
  { href: '/chat', label: 'Chat', icon: MessageSquare },
  { href: '/work', label: 'Work', icon: ListChecks },
  { href: '/code', label: 'Code', icon: Terminal },
  { href: '/library', label: 'Library', icon: Library },
  { href: '/settings', label: 'Settings', icon: Settings2 },
] as const
