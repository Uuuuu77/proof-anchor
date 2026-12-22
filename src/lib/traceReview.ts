// Trace review helpers. A trace may not produce eval metrics until John has
// annotated its first upstream failure in free text.

export function hasAnnotation(annotation: unknown): boolean {
  return typeof annotation === 'string' && annotation.trim().length > 0
}

export function canWriteMetrics(annotation: unknown): boolean {
  return hasAnnotation(annotation)
}

export function traceSummary(payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of ['error', 'reason', 'model', 'provider', 'requested_provider']) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 80)
    }
  }
  const text = JSON.stringify(payload ?? '')
  return text.length > 80 ? `${text.slice(0, 77)}...` : text
}