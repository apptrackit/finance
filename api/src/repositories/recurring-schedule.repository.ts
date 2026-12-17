import { AppError } from '../errors/codes'
import { RecurringSchedule } from '../models/RecurringSchedule'

export class RecurringScheduleRepository {
  constructor(private db: D1Database) {}

  async findAll(): Promise<RecurringSchedule[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM recurring_estimates ORDER BY created_at DESC')
      .all<RecurringSchedule>()
    return results
  }

  async findActive(): Promise<RecurringSchedule[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM recurring_estimates WHERE is_active = 1')
      .all<RecurringSchedule>()
    return results
  }

  async findById(id: string): Promise<RecurringSchedule | null> {
    return await this.db
      .prepare('SELECT * FROM recurring_estimates WHERE id = ?')
      .bind(id)
      .first<RecurringSchedule>()
  }

  // A queued occurrence owns its original calendar slot even after a date
  // edit, skip or early confirmation. Claim it and advance the rule together.
  private enqueue(s: RecurringSchedule, date: string, now: number): D1PreparedStatement[] {
    const id = crypto.randomUUID()
    const keys = ['frequency','day_of_week','day_of_month','month','account_id','category_id',
      'amount','description','estimate_method','remaining_occurrences','end_date','last_processed_date'] as const
    return [
      this.db.prepare(`INSERT INTO transactions
        (id,account_id,category_id,amount,description,date,status,pending_kind,review_source,created_at,updated_at,
         schedule_id,occurrence_date,estimated_amount)
        SELECT ?,s.account_id,s.category_id,s.estimate,s.description,?,'pending','upcoming','manual',?,?,s.id,?,s.estimate
        FROM recurring_estimates s JOIN accounts a ON a.id=s.account_id
        WHERE s.id=? AND s.is_active=1 AND s.estimate_method IS NOT NULL AND COALESCE(a.is_locked,0)=0
          AND a.archived_at IS NULL AND a.type!='investment' AND (s.remaining_occurrences IS NULL OR s.remaining_occurrences>0)
          AND ${keys.map(key => 's.' + key + ' IS ?').join(' AND ')}`)
        .bind(id, date, now, now, date, s.id, ...keys.map(key => s[key] ?? null)),
      this.db.prepare(`UPDATE recurring_schedules SET last_processed_date=?,
        is_active=CASE WHEN remaining_occurrences=1 THEN 0 ELSE is_active END,
        remaining_occurrences=remaining_occurrences-1 WHERE id=? AND EXISTS (SELECT 1 FROM transactions WHERE id=?)`)
        .bind(date, s.id, id),
      this.db.prepare(`INSERT INTO audit_log(id,action,entity,entity_id,details,created_at)
        SELECT ?,'CREATE','transaction',id,json_object('schedule_id',schedule_id,'occurrence_date',occurrence_date,'estimate',amount),?
        FROM transactions WHERE id=?`).bind(crypto.randomUUID(), now, id),
    ]
  }

  async queue(s: RecurringSchedule, date: string) {
    await this.db.batch(this.enqueue(s, date, Date.now()))
  }

  async hasPayments(id: string) {
    return !!await this.db.prepare('SELECT 1 FROM transactions WHERE schedule_id=? LIMIT 1').bind(id).first()
  }

  async history(id: string, offset: number) {
    const [rows, summary] = await this.db.batch<Record<string, unknown>>([
      this.db.prepare(`SELECT id,date,description,amount,estimated_amount,occurrence_date
      FROM transactions WHERE schedule_id=? AND status='posted' ORDER BY date DESC,rowid DESC LIMIT 50 OFFSET ?`)
      .bind(id,offset),
      this.db.prepare(`SELECT COUNT(*) AS count, SUM(amount) AS total, AVG(amount) AS average
      FROM transactions WHERE schedule_id=? AND status='posted'`).bind(id),
    ])
    return { rows: rows.results, ...summary.results[0] }
  }

  async candidates(accountId: string, income: boolean, search: string, today: string) {
    return (await this.db.prepare(`SELECT id,date,description,amount,category_id,rowid AS sequence FROM transactions
      WHERE account_id=? AND (amount>0)=? AND status='posted' AND date<=?
        AND schedule_id IS NULL AND linked_transaction_id IS NULL AND split_id IS NULL
        AND instr(lower(COALESCE(description,'')),lower(?))>0
      ORDER BY date DESC,rowid DESC LIMIT 60`).bind(accountId,income ? 1 : 0,today,search).all()).results
  }

  async create(schedule: RecurringSchedule, history: string[] = [], date?: string, today = new Date().toISOString().slice(0,10)): Promise<void> {
    const ids = JSON.stringify(history)
    const statements = [this.db.prepare(
      `INSERT INTO recurring_schedules
       (id, type, frequency, day_of_week, day_of_month, month, account_id, to_account_id,
        category_id, amount, amount_to, description, is_active, created_at, last_processed_date,
        remaining_occurrences, end_date, estimate_method)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE ?=0 OR (SELECT COUNT(*) FROM transactions t JOIN accounts a ON a.id=t.account_id
         WHERE t.id IN (SELECT value FROM json_each(?)) AND t.account_id=? AND (t.amount>0)=?
           AND t.status='posted' AND t.schedule_id IS NULL AND t.linked_transaction_id IS NULL
           AND t.split_id IS NULL AND t.date<=? AND COALESCE(a.is_locked,0)=0 AND a.archived_at IS NULL)=?`
    ).bind(
      schedule.id, schedule.type, schedule.frequency, schedule.day_of_week ?? null,
      schedule.day_of_month ?? null, schedule.month ?? null, schedule.account_id,
      schedule.to_account_id ?? null, schedule.category_id ?? null, schedule.amount,
      schedule.amount_to ?? null, schedule.description ?? null, 1, schedule.created_at,
      null, schedule.remaining_occurrences ?? null, schedule.end_date ?? null,
      schedule.estimate_method ?? null, history.length, ids, schedule.account_id,
      schedule.amount > 0 ? 1 : 0, today, history.length,
    )]
    if (history.length) {
      statements.push(this.db.prepare(`UPDATE transactions SET schedule_id=?, updated_at=?
        WHERE id IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM recurring_schedules WHERE id=?)`)
        .bind(schedule.id,schedule.created_at,ids,schedule.id))
      statements.push(this.db.prepare(`INSERT INTO audit_log(id,action,entity,entity_id,details,created_at)
        SELECT ?,'UPDATE','transaction',id,?,? FROM transactions WHERE schedule_id=? LIMIT 1`)
        .bind(crypto.randomUUID(), JSON.stringify({ schedule_id:schedule.id, history }), schedule.created_at, schedule.id))
    }
    if (date) statements.push(...this.enqueue(schedule,date,schedule.created_at))
    const result = await this.db.batch(statements)
    if (!result[0].meta.changes) throw new AppError('HISTORY_CHANGED','Selected history changed. Check the payments and try again.',409)
  }

  async update(
    id: string,
    updates: Partial<RecurringSchedule>,
    expectedAccounts?: RecurringSchedule,
    next?: { schedule: RecurringSchedule, date: string },
  ): Promise<boolean> {
    const fields: string[] = []
    const values: (string | number | null)[] = []

    if (updates.estimate_method !== undefined) {
      fields.push('estimate_method = ?')
      values.push(updates.estimate_method)
    }
    if (updates.frequency !== undefined) {
      fields.push('frequency = ?')
      values.push(updates.frequency)
    }
    if (updates.day_of_week !== undefined) {
      fields.push('day_of_week = ?')
      values.push(updates.day_of_week ?? null)
    }
    if (updates.day_of_month !== undefined) {
      fields.push('day_of_month = ?')
      values.push(updates.day_of_month ?? null)
    }
    if (updates.month !== undefined) {
      fields.push('month = ?')
      values.push(updates.month)
    }
    if (updates.account_id !== undefined) {
      fields.push('account_id = ?')
      values.push(updates.account_id)
    }
    if (updates.to_account_id !== undefined) {
      fields.push('to_account_id = ?')
      values.push(updates.to_account_id ?? null)
    }
    if (updates.category_id !== undefined) {
      fields.push('category_id = ?')
      values.push(updates.category_id ?? null)
    }
    if (updates.amount !== undefined) {
      fields.push('amount = ?')
      values.push(updates.amount)
    }
    if (updates.amount_to !== undefined) {
      fields.push('amount_to = ?')
      values.push(updates.amount_to)
    }
    if (updates.description !== undefined) {
      fields.push('description = ?')
      values.push(updates.description)
    }
    if (updates.is_active !== undefined) {
      fields.push('is_active = ?')
      values.push(updates.is_active ? 1 : 0)
    }
    if (updates.last_processed_date !== undefined) {
      fields.push('last_processed_date = ?')
      values.push(updates.last_processed_date ?? null)
    }
    if (updates.remaining_occurrences !== undefined) {
      fields.push('remaining_occurrences = ?')
      values.push(updates.remaining_occurrences)
    }
    if (updates.end_date !== undefined) {
      fields.push('end_date = ?')
      values.push(updates.end_date)
    }

    if (fields.length === 0) return true

    values.push(id)
    // Concurrent edits cannot combine into a self-transfer or clear a required foreign amount.
    const guard = expectedAccounts ? ' AND account_id = ? AND to_account_id IS ? AND amount_to IS ? AND estimate_method IS ? AND last_processed_date IS ? AND remaining_occurrences IS ? AND amount IS ?' : ''
    if (expectedAccounts) values.push(expectedAccounts.account_id, expectedAccounts.to_account_id ?? null, expectedAccounts.amount_to ?? null,
      expectedAccounts.estimate_method ?? null, expectedAccounts.last_processed_date ?? null, expectedAccounts.remaining_occurrences ?? null, expectedAccounts.amount)
    const statement = this.db.prepare(
      `UPDATE recurring_schedules SET ${fields.join(', ')} WHERE id = ?${guard}`
    ).bind(...values)
    const result = next ? (await this.db.batch([statement, ...this.enqueue(next.schedule,next.date,Date.now())]))[0]
      : await statement.run()
    return (result.meta.changes ?? 0) > 0
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM recurring_schedules WHERE id = ?').bind(id).run()
  }
}
