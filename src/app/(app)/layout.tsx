import { AuthProvider } from '@/hooks/useAuth'
import AuthGate from '@/components/AuthGate'
import { AppShell } from '@/components/shell/AppShell'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </AuthProvider>
  )
}
