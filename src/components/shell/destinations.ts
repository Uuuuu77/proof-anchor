import { MessageSquare } from 'lucide-react'

// Only destinations that work are listed. The Today, Work, Code, Library and
// Settings pages are still placeholders, so their nav items stay hidden until
// those phases make them useful. No link here may lead to an empty page.
export const DESTINATIONS = [
  { href: '/chat', label: 'Chat', icon: MessageSquare },
] as const
