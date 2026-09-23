import { neon } from '@neondatabase/serverless'

export function getSql() {
  const connectionString = process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL
  if (!connectionString) throw new Error('Postgres connection is not configured.')
  return neon(connectionString)
}
