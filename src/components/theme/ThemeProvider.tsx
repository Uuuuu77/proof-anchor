'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'

// next-themes resolves "system" to light or dark before paint. The token file
// maps both names onto ink and paper, so the first paint uses the right tokens.
// The pre-paint script is inline, so the content security policy needs a nonce
// for it. Without the nonce the browser blocks it and the theme flash returns.
export function ThemeProvider({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <NextThemesProvider
      nonce={nonce}
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      themes={['ink', 'paper', 'light', 'dark']}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  )
}
