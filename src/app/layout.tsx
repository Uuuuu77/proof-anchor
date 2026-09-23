import type { Metadata } from 'next'
import '../index.css'

export const metadata: Metadata = {
  title: 'Buddy',
  description: 'A grounded workspace for conversations, work, and project status.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>
}
