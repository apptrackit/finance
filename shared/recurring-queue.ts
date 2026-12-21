import type { Recurrence } from './recurring-dates'

type QueueRule = Recurrence & {
  id: string
  account_id: string
  category_id?: string | null
  amount: number
  description?: string | null
  estimate_method?: string | null
}

// A queued occurrence owns its original calendar slot even after a date
// edit, skip or early confirmation. Claim it and advance the rule together.
export function enqueueReview(db: D1Database, s: QueueRule, date: string, now: number): D1PreparedStatement[] {
  const id = crypto.randomUUID()
  const keys = [
    'frequency',
    'day_of_week',
    'day_of_month',
    'month',
    'account_id',
    'category_id',
    'amount',
    'description',
    'estimate_method',
    'remaining_occurrences',
    'end_date',
    'last_processed_date',
  ] as const
  return [
    db
      .prepare(
        `INSERT INTO transactions
      (id,account_id,category_id,amount,description,date,status,pending_kind,review_source,created_at,updated_at,
       schedule_id,occurrence_date,estimated_amount)
      SELECT ?,s.account_id,s.category_id,s.estimate,s.description,?,'pending','upcoming','manual',?,?,s.id,?,s.estimate
      FROM recurring_estimates s JOIN accounts a ON a.id=s.account_id
      WHERE s.id=? AND s.is_active=1 AND s.estimate_method IS NOT NULL AND COALESCE(a.is_locked,0)=0
        AND a.archived_at IS NULL AND a.type!='investment' AND (s.remaining_occurrences IS NULL OR s.remaining_occurrences>0)
        AND ${keys.map((key) => 's.' + key + ' IS ?').join(' AND ')}`,
      )
      .bind(id, date, now, now, date, s.id, ...keys.map((key) => s[key] ?? null)),
    db
      .prepare(
        `UPDATE recurring_schedules SET last_processed_date=?,
      is_active=CASE WHEN remaining_occurrences=1 THEN 0 ELSE is_active END,
      remaining_occurrences=remaining_occurrences-1 WHERE id=? AND EXISTS (SELECT 1 FROM transactions WHERE id=?)`,
      )
      .bind(date, s.id, id),
    db
      .prepare(
        `INSERT INTO audit_log(id,action,entity,entity_id,details,created_at)
      SELECT ?,'CREATE','transaction',id,json_object('schedule_id',schedule_id,'occurrence_date',occurrence_date,'estimate',amount),?
      FROM transactions WHERE id=?`,
      )
      .bind(crypto.randomUUID(), now, id),
  ]
}
