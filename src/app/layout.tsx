import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import { Inter, JetBrains_Mono, Source_Serif_4 } from 'next/font/google'
import '../index.css'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import { tokenRgb } from '@/lib/themeTokens'

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata: Metadata = {
  title: 'Buddy',
  description: 'A grounded workspace for conversations, work, and project status.',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: tokenRgb('surface-0', 'ink') },
    { media: '(prefers-color-scheme: light)', color: tokenRgb('surface-0', 'paper') },
  ],
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // src/proxy.ts sets this header with the same nonce the CSP sends.
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sans.variable} ${serif.variable} ${mono.variable}`}
    >
      <body>
        <ThemeProvider nonce={nonce}>{children}</ThemeProvider>
      </body>
    </html>
  )
}
