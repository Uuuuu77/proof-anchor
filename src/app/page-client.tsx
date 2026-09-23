'use client'

import dynamic from 'next/dynamic'

const BuddyShell = dynamic(() => import('../components/BuddyShell'), { ssr: false })

export default function PageClient() {
  return <BuddyShell />
}
