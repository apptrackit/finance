import { previousActual } from '../../../shared/recurring-undo'
import { Transaction } from '../models/Transaction'
import { TransactionResponseDto } from '../dtos/transaction.dto'

export class TransactionMapper {
  static toResponseDto(transaction: Transaction): TransactionResponseDto {
    const previous = transaction.status === 'pending' && transaction.occurrence_date ? previousActual(transaction) : null
    return {
      id: transaction.id,
      account_id: transaction.account_id,
      category_id: transaction.category_id,
      amount: transaction.amount,
      description: transaction.description,
      date: transaction.date,
      price: transaction.price,
      linked_transaction_id: transaction.linked_transaction_id,
      exclude_from_estimate: transaction.exclude_from_estimate,
      is_recurring: transaction.is_recurring,
      schedule_id: transaction.schedule_id,
      ...(transaction.status === 'pending' && transaction.occurrence_date && {
        can_revert_actual: !!previous,
        revert_preview: previous ? {
          amount: previous.amount, date: previous.date, review_source: previous.review_source,
        } : undefined,
      }),
      occurrence_date: transaction.occurrence_date,
      estimated_amount: transaction.estimated_amount,
      status: transaction.status || 'posted',
      pending_kind: transaction.pending_kind || 'upcoming',
      review_source: transaction.review_source || 'manual',
      review_batch_id: transaction.review_batch_id,
      review_flags: transaction.review_flags || [],
      split_id: transaction.split_id ?? null,
      split_description: transaction.split_description ?? null,
      confirmed_at: transaction.confirmed_at,
      cancelled_at: transaction.cancelled_at,
      created_at: transaction.created_at,
      updated_at: transaction.updated_at
    }
  }
}
