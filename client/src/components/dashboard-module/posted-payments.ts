import type { RecurringActual } from '../../../../shared/recurring-undo'
import type { TradeFacts } from '../../../../shared/investment-trade'
import type { PendingKind, ReviewSource } from '../../lib/transaction-review'
import { sumAmounts } from '../../lib/amount'

export type Transaction = TradeFacts & {
  id: string
  account_id: string
  category_id?: string | null
  amount: number
  quantity?: number
  price?: number
  description?: string | null
  date: string
  linked_transaction_id?: string
  exclude_from_estimate?: boolean
  status?: 'posted' | 'pending' | 'cancelled'
  can_revert_actual?: boolean
  revert_preview?: RecurringActual
  occurrence_date?: string | null
  estimated_amount?: number | null
  pending_kind?: PendingKind | null
  review_source?: ReviewSource | null
  review_batch_id?: string | null
  review_flags?: unknown
  confirmed_at?: number | null
  cancelled_at?: number | null
  created_at?: number | null
  updated_at?: number | null
  split_id?: string | null
  split_description?: string | null
}

export type PostedPayment = Transaction & {
  relatedTx?: Transaction
  splitGroup?: Transaction[]
  matchingAmount?: number
}

// Filters select individual lines. Keep complete payments for display and
// editing, and expose the matching part for comparisons and subtotals.
export function postedPayments(all: Transaction[], matches: Transaction[]): PostedPayment[] {
  const byId = new Map(all.map(tx => [tx.id, tx]))
  const splits = new Map<string, Transaction[]>()
  for (const tx of all) {
    if (!tx.split_id) continue
    const group = splits.get(tx.split_id) ?? []
    group.push(tx)
    splits.set(tx.split_id, group)
  }

  const matchedIds = new Set(matches.map(tx => tx.id))
  const result: PostedPayment[] = []
  const seen = new Set<string>()
  for (const tx of matches) {
    if (seen.has(tx.id)) continue
    if (tx.split_id) {
      // The API returns lines in reverse entry order.
      const lines = splits.get(tx.split_id)!.reverse()
      for (const line of lines) seen.add(line.id)
      const matched = lines.filter(line => matchedIds.has(line.id))
      result.push({
        ...lines[0], id: 'split:' + tx.split_id, description: tx.split_description, splitGroup: lines,
        amount: sumAmounts(lines.map(line => line.amount)),
        matchingAmount: matched.length < lines.length ? sumAmounts(matched.map(line => line.amount)) : undefined,
      })
      continue
    }

    const other = tx.linked_transaction_id && byId.get(tx.linked_transaction_id)
    if (!other) {
      result.push(tx)
      continue
    }
    // A receiving-account filter can match only the credit. Retain the
    // outgoing-first presentation and the reciprocal leg for pair actions.
    seen.add(other.id)
    result.push((tx.quantity ?? tx.amount) < 0 ? { ...tx, relatedTx: other } : { ...other, relatedTx: tx })
  }
  return result
}
