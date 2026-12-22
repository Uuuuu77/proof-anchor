export type BudgetInput = {
  spentUsd: number
  budgetUsd: number
  estimatedUsd?: number
}

export type BudgetDecision = {
  allowed: boolean
  remainingUsd: number
  reason?: string
}

const round = (value: number) => Math.round(value * 10000) / 10000

// Deterministic spend gate. Invalid numbers fail closed.
export function enforceBudget({ spentUsd, budgetUsd, estimatedUsd = 0 }: BudgetInput): BudgetDecision {
  if (![spentUsd, budgetUsd, estimatedUsd].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
    return { allowed: false, remainingUsd: 0, reason: 'Budget values are invalid. Model calls are paused.' }
  }
  const remaining = round(Math.max(0, budgetUsd - spentUsd))
  if (budgetUsd <= 0) {
    return { allowed: false, remainingUsd: 0, reason: 'Daily model budget is zero. Raise it in settings to allow model calls.' }
  }
  if (spentUsd + estimatedUsd > budgetUsd + 1e-9) {
    return { allowed: false, remainingUsd: remaining, reason: 'Daily model budget reached. Model calls resume after the daily reset.' }
  }
  return { allowed: true, remainingUsd: remaining }
}
