import { redirect } from 'next/navigation'
import { AuthProvider } from '@/hooks/useAuth'
import AuthGate from '@/components/AuthGate'
import { AppShell } from '@/components/shell/AppShell'
import { requireOwner } from '@/server/auth'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return (
    <AuthProvider>
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </AuthProvider>
  )
}
