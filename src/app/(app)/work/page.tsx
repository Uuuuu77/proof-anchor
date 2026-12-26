import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/shell/EmptyState'
import { requireOwner } from '@/server/auth'

export default async function WorkPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <EmptyState
      phase="U3"
      title="Work"
      description="Tasks, approvals, artifacts, and signals arrive in U3. This screen stays empty until real data exists."
    />
  )
}
