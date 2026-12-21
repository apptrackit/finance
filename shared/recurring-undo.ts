export type RecurringActual = { amount: number; date: string; review_source: 'manual' | 'chatgpt_mcp' }
type Payment = {
  amount: number
  date: string
  review_source?: RecurringActual['review_source'] | null
  recurring_undo?: string | null
  occurrence_date?: string | null
  estimated_amount?: number | null
}

// Keep the original estimate independently so it remains reachable after many edits.
function history(row: Payment): RecurringActual[] {
  return JSON.parse(row.recurring_undo ?? '[]')
}

export function rememberActual(row: Payment): string {
  const prior = history(row)
  prior.push({ amount: row.amount, date: row.date, review_source: row.review_source ?? 'manual' })
  return JSON.stringify(prior.slice(-20))
}

export function previousActual(row: Payment) {
  if (!row.occurrence_date || row.estimated_amount == null) return null
  const prior = history(row)
  const previous = prior.pop()
  if (!previous && row.amount === row.estimated_amount && row.date === row.occurrence_date && row.review_source !== 'chatgpt_mcp') return null
  return {
    ...(previous ?? { amount: row.estimated_amount, date: row.occurrence_date, review_source: 'manual' as const }),
    recurring_undo: prior.length ? JSON.stringify(prior) : null,
  }
}
