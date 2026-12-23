import { cn } from '@/lib/utils'

export function EmptyState({
  phase,
  title,
  description,
  className,
}: {
  phase: string
  title: string
  description: string
  className?: string
}) {
  return (
    <section
      className={cn(
        'mx-auto flex w-full max-w-xl flex-col items-start gap-3 rounded-lg border border-border bg-surface-1 p-8',
        className,
      )}
    >
      <p className="eyebrow">Phase {phase}</p>
      <h1 className="text-2xl">{title}</h1>
      <p className="max-w-md text-sm leading-relaxed text-text-2">{description}</p>
      <p className="text-xs text-text-3">This screen is empty by design. It holds no sample data.</p>
    </section>
  )
}
