import type { RecurringActual } from '../../../shared/recurring-undo'
import { TransactionPendingKind, TransactionReviewSource, TransactionStatus } from '../models/Transaction'

export interface CreateTransactionDto {
  account_id: string
  category_id?: string | null
  amount: number
  description?: string | null
  date: string
  price?: number
  linked_transaction_id?: string
  exclude_from_estimate?: boolean
  status?: Extract<TransactionStatus, 'pending' | 'posted'>
}

export interface UpdateTransactionDto {
  expected_version?: number
  idempotency_key?: string
  execution_currency?: string
  fee_status?: 'known' | 'unknown'
  fee_amount?: number | null
  account_id?: string
  to_account_id?: string
  category_id?: string | null
  amount?: number
  amount_to?: number
  price?: number
  description?: string | null
  date?: string
  exclude_from_estimate?: boolean
}

export interface TransactionResponseDto {
  id: string
  account_id: string
  category_id?: string | null
  amount: number
  description?: string | null
  date: string
  price?: number
  linked_transaction_id?: string
  exclude_from_estimate?: boolean
  schedule_id?: string | null
  can_revert_actual?: boolean
  revert_preview?: RecurringActual
  occurrence_date?: string | null
  estimated_amount?: number | null
  is_recurring?: boolean
  status: TransactionStatus
  pending_kind: TransactionPendingKind
  review_source: TransactionReviewSource
  review_batch_id?: string | null
  review_flags: string[]
  split_id?: string | null
  split_description?: string | null
  confirmed_at?: number | null
  cancelled_at?: number | null
  created_at?: number | null
  updated_at?: number | null
}
