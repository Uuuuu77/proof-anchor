import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/shell/EmptyState'
import { requireOwner } from '@/server/auth'

export default async function TodayPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <EmptyState
      phase="U2"
      title="Today"
      description="The daily surface arrives in U2: a grounded brief, the next decision, and the state of the workspace."
    />
  )
}
