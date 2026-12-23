import type { MetadataRoute } from 'next'
import { tokenHex } from '@/lib/themeTokens'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Buddy',
    short_name: 'Buddy',
    description: 'A grounded workspace for conversations, work, and project status.',
    start_url: '/today',
    display: 'standalone',
    background_color: tokenHex('surface-0', 'ink'),
    theme_color: tokenHex('surface-0', 'ink'),
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
