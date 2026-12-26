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

export type TokenCostInput = {
  inputTokens: number
  outputTokens: number
  inputUsdPerMillion: number
  outputUsdPerMillion: number
}

// Real cost from provider token counts. Round up to the 4 decimals the cost columns store,
// so a small call never records as zero. Invalid values return NaN for a safe fallback.
export function calculateTokenCostUsd({ inputTokens, outputTokens, inputUsdPerMillion, outputUsdPerMillion }: TokenCostInput): number {
  const values = [inputTokens, outputTokens, inputUsdPerMillion, outputUsdPerMillion]
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
    return Number.NaN
  }
  const raw = (inputTokens * inputUsdPerMillion + outputTokens * outputUsdPerMillion) / 1_000_000
  if (raw === 0) return 0
  return Math.ceil(raw * 10000 - 1e-9) / 10000
}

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
