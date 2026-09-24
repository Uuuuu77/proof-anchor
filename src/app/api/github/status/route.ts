import { NextRequest, NextResponse } from 'next/server'
import { requireBuddyUser } from '@/lib/server/auth'

const repositories = ['proof-anchor', 'CoinByte-Web', 'grounds-to-gather']
export async function GET(request: NextRequest) {
  if (!(await requireBuddyUser(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const rows = await Promise.all(repositories.map(async (repo) => {
    const response = await fetch(`https://api.github.com/repos/Uuuuu77/${repo}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'buddy-personal-assistant' }, next: { revalidate: 60 } })
    if (!response.ok) return { repo, connected: false, detail: response.status === 404 ? 'Repository not found' : 'GitHub unavailable' }
    const data = await response.json()
    return { repo, connected: true, detail: `${data.default_branch} · ${data.open_issues_count} open issues`, updatedAt: data.updated_at, url: data.html_url }
  }))
  return NextResponse.json(rows)
}
