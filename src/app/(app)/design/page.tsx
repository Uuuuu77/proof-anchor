import { redirect } from 'next/navigation'
import DesignPreview from '@/components/design/DesignPreview'
import { requireOwner } from '@/server/auth'

export default async function DesignPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return <DesignPreview />
}
