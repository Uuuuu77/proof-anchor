'use client'

import { useEffect, useState } from 'react'
import { BuddyMark } from '@/components/brand/BuddyMark'
import {
  DATA_VALUES,
  DataBadge,
  RISK_VALUES,
  RiskBadge,
  STATUS_VALUES,
  StatusChip,
  TRUST_VALUES,
  TrustBadge,
} from '@/components/design/StatusChip'
import { EmptyState } from '@/components/shell/EmptyState'
import { ErrorState } from '@/components/shell/ErrorState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

const SURFACE_TOKENS = [
  ['surface-0', 'bg-surface-0'],
  ['surface-1', 'bg-surface-1'],
  ['surface-2', 'bg-surface-2'],
  ['surface-3', 'bg-surface-3'],
] as const

const TEXT_TOKENS = [
  ['text-1', 'bg-text-1'],
  ['text-2', 'bg-text-2'],
  ['text-3', 'bg-text-3'],
] as const

const SIGNAL_TOKENS = [
  ['border', 'bg-border'],
  ['border-strong', 'bg-strong'],
  ['accent', 'bg-live'],
  ['warn', 'bg-warn'],
  ['danger', 'bg-danger'],
  ['info', 'bg-info'],
] as const

const STATUS_TOKENS = [
  ['draft', 'bg-status-draft'],
  ['planned', 'bg-status-planned'],
  ['awaiting', 'bg-status-awaiting'],
  ['running', 'bg-status-running'],
  ['review', 'bg-status-review'],
  ['done', 'bg-status-done'],
  ['failed', 'bg-status-failed'],
  ['cancelled', 'bg-status-cancelled'],
] as const

const RISK_TOKENS = [
  ['T0', 'bg-risk-t0'],
  ['T1', 'bg-risk-t1'],
  ['T2', 'bg-risk-t2'],
  ['T3', 'bg-risk-t3'],
] as const

const TRUST_TOKENS = [
  ['L0', 'bg-trust-l0'],
  ['L1', 'bg-trust-l1'],
  ['L2', 'bg-trust-l2'],
  ['L3', 'bg-trust-l3'],
] as const

const DATA_TOKENS = [
  ['P0', 'bg-data-p0'],
  ['P1', 'bg-data-p1'],
  ['P2', 'bg-data-p2'],
] as const

function Swatches({ label, tokens }: { label: string; tokens: readonly (readonly [string, string])[] }) {
  return (
    <div className="grid gap-1.5">
      <p className="text-[11px] font-medium text-text-2">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {tokens.map(([name, className]) => (
          <span key={name} className="grid gap-1">
            <span className={`h-8 w-14 rounded-sm border border-border ${className}`} />
            <span className="font-mono text-[10px] text-text-3">{name}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Preview({ theme, accent }: { theme: 'ink' | 'paper'; accent: 'a' | 'b' }) {
  return (
    <section
      data-theme={theme}
      data-accent={accent}
      className="grid gap-5 rounded-lg border border-border bg-background p-5 text-foreground"
    >
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-lg">
          {theme === 'ink' ? 'Ink' : 'Paper'} · Variant {accent.toUpperCase()}
        </h2>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-text-2">
          {accent === 'a' ? 'Ink and Sage' : 'Graphite and Amber'}
        </span>
      </header>

      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-md border border-border bg-surface-2 text-live">
          <BuddyMark className="h-9 w-9" />
        </span>
        <div>
          <p className="eyebrow">Brand mark</p>
          <p className="text-sm text-text-2">Outline paths only. No font, no image request.</p>
        </div>
      </div>

      <div className="grid gap-2">
        <p className="eyebrow">Type scale</p>
        <p className="font-serif text-3xl leading-tight">Good afternoon, John.</p>
        <p className="text-lg">Section heading</p>
        <p className="text-sm text-text-2">Body copy uses the UI sans and text token 2.</p>
        <p className="font-mono text-xs text-text-3">task_01HTB2 / run_7fa9</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <p className="eyebrow">Buttons</p>
          <div className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="destructive">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
        </div>
        <div className="grid gap-2">
          <p className="eyebrow">Fields</p>
          <Input placeholder="Input, default" aria-label="Default input" />
          <Input placeholder="Input, disabled" aria-label="Disabled input" disabled />
          <Textarea placeholder="Textarea" aria-label="Textarea" rows={2} />
          <Select>
            <SelectTrigger aria-label="Select">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="work">Work</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-2">
        <p className="eyebrow">Task status</p>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_VALUES.map((status) => (
            <StatusChip key={status} status={status} />
          ))}
        </div>
      </div>

      <div className="grid gap-2">
        <p className="eyebrow">Risk, trust, data class</p>
        <div className="flex flex-wrap gap-1.5">
          {RISK_VALUES.map((tier) => (
            <RiskBadge key={tier} tier={tier} />
          ))}
          {TRUST_VALUES.map((level) => (
            <TrustBadge key={level} level={level} />
          ))}
          {DATA_VALUES.map((dataClass) => (
            <DataBadge key={dataClass} dataClass={dataClass} />
          ))}
          <Badge variant="outline">Outline badge</Badge>
        </div>
      </div>

      <div className="grid gap-2">
        <p className="eyebrow">Empty and error</p>
        <EmptyState phase="U2" title="An empty screen" description="A shared empty state, with the phase that will fill it." />
        <ErrorState title="A failed request" description="A shared error state with a retry control." />
      </div>

      <div className="grid gap-2">
        <p className="eyebrow">Loading</p>
        <div className="grid gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </section>
  )
}

export default function DesignPage() {
  const [accent, setAccent] = useState<'a' | 'b'>('a')

  useEffect(() => {
    document.documentElement.dataset.accent = accent
  }, [accent])

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <header className="grid gap-2">
        <p className="eyebrow">Design system</p>
        <h1 className="text-3xl">U1 components and tokens</h1>
        <p className="max-w-2xl text-sm text-text-2">
          Visual QA surface for every U1 component in both themes. The variant switcher sets the accent for the whole app.
          Remove it and the losing variant block after the gate pick.
        </p>
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-2">Accent variant</span>
          <Button variant={accent === 'a' ? 'default' : 'outline'} size="sm" onClick={() => setAccent('a')}>
            A · Ink and Sage
          </Button>
          <Button variant={accent === 'b' ? 'default' : 'outline'} size="sm" onClick={() => setAccent('b')}>
            B · Graphite and Amber
          </Button>
        </div>
      </header>

      <section className="grid gap-4 rounded-lg border border-border bg-surface-1 p-5">
        <h2 className="text-lg">Tokens</h2>
        <Swatches label="Surfaces" tokens={SURFACE_TOKENS} />
        <Swatches label="Text" tokens={TEXT_TOKENS} />
        <Swatches label="Borders and signals" tokens={SIGNAL_TOKENS} />
        <Swatches label="Task status" tokens={STATUS_TOKENS} />
        <Swatches label="Risk" tokens={RISK_TOKENS} />
        <Swatches label="Trust" tokens={TRUST_TOKENS} />
        <Swatches label="Data class" tokens={DATA_TOKENS} />
      </section>

      <Preview theme="ink" accent="a" />
      <Preview theme="ink" accent="b" />
      <Preview theme="paper" accent="a" />
      <Preview theme="paper" accent="b" />
    </div>
  )
}
