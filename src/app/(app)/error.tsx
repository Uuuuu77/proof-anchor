'use client'

import { ErrorState } from '@/components/shell/ErrorState'

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState title="This screen failed to load" description="Try again. If it keeps failing, the workspace may be paused." onRetry={reset} />
}
