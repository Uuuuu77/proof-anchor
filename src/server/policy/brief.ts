export type Brief = {
  goal?: unknown
  repo?: unknown
  acceptanceCriteria?: unknown
  constraints?: unknown
}

export type BriefValidation = {
  valid: boolean
  errors: string[]
}

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

// Checks a task brief before it can become a plan. Pure and deterministic.
export function validateBrief(brief: Brief | null | undefined, options: { allowedRepos?: string[] } = {}): BriefValidation {
  const errors: string[] = []
  if (!brief || typeof brief !== 'object') return { valid: false, errors: ['Brief must be an object.'] }

  if (typeof brief.goal !== 'string' || !brief.goal.trim()) {
    errors.push('Goal is required.')
  } else if (brief.goal.trim().length > 2000) {
    errors.push('Goal must be 2000 characters or fewer.')
  }

  if (typeof brief.repo !== 'string' || !REPO_PATTERN.test(brief.repo.trim())) {
    errors.push('Repo must use the owner/name format.')
  } else if (options.allowedRepos && !options.allowedRepos.includes(brief.repo.trim())) {
    errors.push('Repo is not in the Bud allowlist.')
  }

  if (!Array.isArray(brief.acceptanceCriteria) || brief.acceptanceCriteria.length === 0) {
    errors.push('At least one acceptance criterion is required.')
  } else {
    if (brief.acceptanceCriteria.length > 20) errors.push('Use 20 acceptance criteria or fewer.')
    brief.acceptanceCriteria.forEach((item, index) => {
      if (typeof item !== 'string' || !item.trim()) errors.push(`Acceptance criterion ${index + 1} must be a non-empty string.`)
      else if (item.trim().length > 500) errors.push(`Acceptance criterion ${index + 1} must be 500 characters or fewer.`)
    })
  }

  if (brief.constraints !== undefined) {
    if (!Array.isArray(brief.constraints)) {
      errors.push('Constraints must be a list of strings.')
    } else if (brief.constraints.length > 20) {
      errors.push('Use 20 constraints or fewer.')
    } else {
      brief.constraints.forEach((item, index) => {
        if (typeof item !== 'string' || item.trim().length > 1000) errors.push(`Constraint ${index + 1} must be a string of 1000 characters or fewer.`)
      })
    }
  }

  return { valid: errors.length === 0, errors }
}
