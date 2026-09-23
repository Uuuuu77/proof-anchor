'use client'

import App from '../App'
import AuthGate from '../components/AuthGate'
import { AuthProvider } from '../hooks/useAuth'

export default function PageClient() {
  return (
    <AuthProvider>
      <AuthGate>
        <App />
      </AuthGate>
    </AuthProvider>
  )
}
