import { cn } from '@/lib/utils'

// The mark is one inline SVG with outline paths, so it needs no font and no
// network request. The B path is shared with src/app/icon.svg.
export const BUDDY_B_PATH =
  'M20 16h15.2c6.3 0 10.4 3.1 10.4 8 0 3.3-1.8 5.8-4.8 6.9 4 .9 6.5 3.8 6.5 7.7 0 5.5-4.4 9.4-11.1 9.4H20V16Zm6.7 5.6v8h7.4c2.9 0 4.7-1.6 4.7-4s-1.8-4-4.7-4h-7.4Zm0 13.4v8.4h8.1c3.1 0 5-1.7 5-4.2s-1.9-4.2-5-4.2h-8.1Z'

export function BuddyMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="Buddy"
      className={cn('h-8 w-8', className)}
    >
      <rect x="1" y="1" width="62" height="62" rx="14" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2" />
      <path fill="currentColor" d={BUDDY_B_PATH} />
    </svg>
  )
}
