'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'

// next-themes resolves "system" to light or dark before paint. The token file
// maps both names onto ink and paper, so the first paint uses the right tokens.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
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
