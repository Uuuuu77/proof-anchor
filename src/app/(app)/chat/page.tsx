import { redirect } from 'next/navigation'
import { ChatWorkspace } from '@/components/chat/ChatWorkspace'
import { requireOwner } from '@/server/auth'

export default async function ChatPage() {
  const auth = await requireOwner()
  if (auth.ok === false) redirect('/sign-in')
  return <ChatWorkspace />
}
