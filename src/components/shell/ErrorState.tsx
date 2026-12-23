'use client'

import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function ErrorState({
  title = 'Something went wrong',
  description = 'The screen could not load. Try again.',
  onRetry,
}: {
  title?: string
  description?: string
  onRetry?: () => void
}) {
  return (
    <section
      role="alert"
      className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 rounded-lg border border-border bg-surface-1 p-8"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-surface-2 text-danger">
        <AlertTriangle size={18} />
      </span>
      <h1 className="text-xl">{title}</h1>
      <p className="max-w-md text-sm leading-relaxed text-text-2">{description}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </section>
  )
}
