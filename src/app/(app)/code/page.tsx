import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/shell/EmptyState'
import { requireOwner } from '@/server/auth'

export default async function CodePage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <EmptyState
      phase="U4"
      title="Code"
      description="Read-only run views arrive in U4. Code mode stays read-only."
    />
  )
}
