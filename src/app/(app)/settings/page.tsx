import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/shell/EmptyState'
import { requireOwner } from '@/server/auth'

export default async function SettingsPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <EmptyState
      phase="U6"
      title="Settings"
      description="Settings, pairing, trust levels, and the kill-switch control arrive in U6. The header chip shows the current kill-switch state only."
    />
  )
}
