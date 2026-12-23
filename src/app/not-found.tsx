import Link from 'next/link'
import { BuddyMark } from '@/components/brand/BuddyMark'
import { buttonVariants } from '@/components/ui/button'

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6">
      <section className="grid max-w-md justify-items-start gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-md border border-border bg-surface-1 text-live">
          <BuddyMark className="h-8 w-8" />
        </span>
        <p className="eyebrow">Buddy</p>
        <h1 className="text-2xl">Page not found</h1>
        <p className="text-sm text-text-2">This address does not match a Buddy screen.</p>
        <Link href="/today" className={buttonVariants({ variant: 'outline' })}>
          Go to Today
        </Link>
      </section>
    </main>
  )
}
