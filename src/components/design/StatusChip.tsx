import { cn } from '@/lib/utils'

const STATUS = {
  draft: { label: 'Draft', dot: 'bg-status-draft' },
  planned: { label: 'Planned', dot: 'bg-status-planned' },
  awaiting_approval: { label: 'Awaiting approval', dot: 'bg-status-awaiting' },
  running: { label: 'Running', dot: 'bg-status-running' },
  needs_review: { label: 'Needs review', dot: 'bg-status-review' },
  done: { label: 'Done', dot: 'bg-status-done' },
  failed: { label: 'Failed', dot: 'bg-status-failed' },
  cancelled: { label: 'Cancelled', dot: 'bg-status-cancelled' },
} as const

const RISK = {
  T0: { label: 'T0 constant', dot: 'bg-risk-t0' },
  T1: { label: 'T1 app code', dot: 'bg-risk-t1' },
  T2: { label: 'T2 config', dot: 'bg-risk-t2' },
  T3: { label: 'T3 control plane', dot: 'bg-risk-t3' },
} as const

const TRUST = {
  L0: { label: 'L0 untrusted', dot: 'bg-trust-l0' },
  L1: { label: 'L1 low', dot: 'bg-trust-l1' },
  L2: { label: 'L2 medium', dot: 'bg-trust-l2' },
  L3: { label: 'L3 high', dot: 'bg-trust-l3' },
} as const

const DATA = {
  P0: { label: 'P0 public', dot: 'bg-data-p0' },
  P1: { label: 'P1 private', dot: 'bg-data-p1' },
  P2: { label: 'P2 secret', dot: 'bg-data-p2' },
} as const

export type TaskStatus = keyof typeof STATUS
export type RiskTier = keyof typeof RISK
export type TrustLevel = keyof typeof TRUST
export type DataClass = keyof typeof DATA

const BASE =
  'inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-text-1'

function Dot({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', className)} />
}

export function StatusChip({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = STATUS[status]
  return (
    <span className={cn(BASE, className)}>
      <Dot className={meta.dot} />
      {meta.label}
    </span>
  )
}

export function RiskBadge({ tier, className }: { tier: RiskTier; className?: string }) {
  const meta = RISK[tier]
  return (
    <span className={cn(BASE, className)}>
      <Dot className={meta.dot} />
      {meta.label}
    </span>
  )
}

export function TrustBadge({ level, className }: { level: TrustLevel; className?: string }) {
  const meta = TRUST[level]
  return (
    <span className={cn(BASE, className)}>
      <Dot className={meta.dot} />
      {meta.label}
    </span>
  )
}

export function DataBadge({ dataClass, className }: { dataClass: DataClass; className?: string }) {
  const meta = DATA[dataClass]
  return (
    <span className={cn(BASE, className)}>
      <Dot className={meta.dot} />
      {meta.label}
    </span>
  )
}

export const STATUS_VALUES = Object.keys(STATUS) as TaskStatus[]
export const RISK_VALUES = Object.keys(RISK) as RiskTier[]
export const TRUST_VALUES = Object.keys(TRUST) as TrustLevel[]
export const DATA_VALUES = Object.keys(DATA) as DataClass[]
