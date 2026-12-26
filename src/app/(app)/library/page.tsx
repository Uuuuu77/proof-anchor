import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/shell/EmptyState'
import { requireOwner } from '@/server/auth'

export default async function LibraryPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <EmptyState
      phase="U5"
      title="Library"
      description="Instructions, memories, decisions, and files arrive in U5, together with the project create sheet."
    />
  )
}
