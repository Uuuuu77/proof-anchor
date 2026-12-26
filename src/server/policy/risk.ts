import { matchesGlob, normalizePath } from './glob.ts'

export type RiskTier = 'T0' | 'T1' | 'T2' | 'T3'

export type RiskRule = {
  tier: RiskTier
  rule: string
  patterns: string[]
}

// Order matters: the first matching rule wins. T3 is checked before T0 so that a
// docs file inside a protected path (for example `buds/coding/BUD.md`) stays T3.
export const RISK_RULES: RiskRule[] = [
  {
    tier: 'T3',
    rule: 'auth',
    patterns: [
      'src/server/auth/**',
      'src/server/db/**',
      'src/lib/server/auth.ts',
      'src/proxy.ts',
      'src/components/AuthGate.tsx',
      'src/hooks/useAuth.tsx',
      'src/integrations/supabase/**',
      'src/app/auth/**',
      'src/app/sign-in/**',
      'src/app/api/auth/**',
      'supabase/functions/**',
    ],
  },
  {
    tier: 'T3',
    rule: 'rls-and-migrations',
    patterns: ['supabase/migrations/**', '**/*.sql'],
  },
  {
    tier: 'T3',
    rule: 'secrets-and-env',
    patterns: ['.env', '.env.*', '**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/secrets/**'],
  },
  {
    tier: 'T3',
    rule: 'payments',
    patterns: ['**/*payment*', '**/*x402*', '**/*billing*', '**/*checkout*'],
  },
  {
    tier: 'T3',
    rule: 'workflows',
    patterns: ['.github/workflows/**'],
  },
  {
    tier: 'T3',
    rule: 'deploy-config',
    patterns: ['vercel.json', 'next.config.*', 'supabase/config.toml', 'netlify.toml', 'Dockerfile'],
  },
  {
    tier: 'T3',
    rule: 'policy',
    patterns: ['src/server/policy/**', 'src/lib/policy/**'],
  },
  {
    tier: 'T3',
    rule: 'buds',
    patterns: ['buds/**'],
  },
  {
    tier: 'T3',
    rule: 'library-core',
    patterns: ['library/soul.md', 'library/goals.md'],
  },
  {
    tier: 'T3',
    rule: 'trust-settings',
    patterns: ['**/*trust*', 'src/app/api/workspace/settings/**'],
  },
  {
    tier: 'T2',
    rule: 'dependencies',
    patterns: ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'bun.lock', 'bun.lockb', 'pnpm-lock.yaml', 'yarn.lock'],
  },
  {
    tier: 'T2',
    rule: 'config',
    patterns: ['tsconfig*.json', '*.config.*', 'components.json', '.eslintrc*', '.prettierrc*'],
  },
  {
    tier: 'T2',
    rule: 'api-contracts',
    patterns: ['src/app/api/**'],
  },
  {
    tier: 'T2',
    rule: 'database-queries',
    patterns: ['src/server/**', 'src/lib/server/**', 'scripts/**'],
  },
  {
    tier: 'T0',
    rule: 'docs',
    patterns: ['**/*.md', '**/*.mdx', 'docs/**', 'LICENSE', 'library/**'],
  },
  {
    tier: 'T0',
    rule: 'tests',
    patterns: ['test/**', '**/*.test.*', '**/*.spec.*', '**/__tests__/**'],
  },
]

const TIER_RANK: Record<RiskTier, number> = { T0: 0, T1: 1, T2: 2, T3: 3 }

function maxTier(a: RiskTier, b: RiskTier): RiskTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b
}

export type FileRisk = { path: string; tier: RiskTier; rule: string }

export type RiskClassification = {
  tier: RiskTier
  files: FileRisk[]
}

export function classifyFile(path: string): FileRisk {
  const clean = normalizePath(path.trim())
  for (const entry of RISK_RULES) {
    for (const pattern of entry.patterns) {
      if (matchesGlob(clean, pattern)) return { path: clean, tier: entry.tier, rule: entry.rule }
    }
  }
  return { path: clean, tier: 'T1', rule: 'app-code' }
}

// Deterministic tier from a list of changed paths. The highest tier wins.
// An empty list cannot prove T0, so it returns T1.
export function classifyRisk(files: string[]): RiskClassification {
  const list = Array.isArray(files) ? files.filter((file) => typeof file === 'string' && file.trim().length > 0) : []
  if (list.length === 0) return { tier: 'T1', files: [] }
  const classified = list.map(classifyFile)
  const tier = classified.reduce<RiskTier>((current, file) => maxTier(current, file.tier), 'T0')
  return { tier, files: classified }
}

export function isProtectedPath(path: string): boolean {
  return classifyFile(path).tier === 'T3'
}
