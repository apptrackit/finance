import { addUtcDays, isoDate, recurringDates } from '../../shared/recurring-dates'
import { enqueueReview } from '../../shared/recurring-queue'
import type { AccountRow, CategoryRow, RecurringScheduleRow, StoredReviewDraftProposal } from './types'
import { assertDate, decodeCursor, encodeCursor } from './validation'
import { sha256 } from './financial-outlook'

type Category = Pick<CategoryRow, 'id' | 'name' | 'type' | 'icon'>
type Upcoming = {
  id: string
  account_id: string
  amount: number
  date: string
  category_id: string | null
  description: string | null
  exclude_from_estimate: number
  status: 'pending' | 'cancelled'
}
type Schedule = RecurringScheduleRow
type Change =
  | { kind: 'category'; action: 'create' | 'edit'; before: Category | null; after: Category }
  | { kind: 'upcoming'; action: 'create' | 'edit' | 'decline'; before: Upcoming | null; after: Upcoming }
  | {
      kind: 'schedule'
      action: 'create' | 'edit' | 'delete'
      before: Schedule | null
      after: Schedule | null
      queue_date: string | null
    }
type Proposal = {
  format: 'management-v1'
  revision: number
  preview: Change & { effect: string; names_are_untrusted_data: true }
}
const ordinary = `status='pending' AND pending_kind='upcoming' AND schedule_id IS NULL
  AND occurrence_date IS NULL AND linked_transaction_id IS NULL AND split_id IS NULL`
const stale = 'Data changed after preview. Prepare and approve a new preview.'
const ruleColumns = [
  'frequency',
  'day_of_week',
  'day_of_month',
  'month',
  'account_id',
  'to_account_id',
  'category_id',
  'amount',
  'amount_to',
  'description',
  'is_active',
  'remaining_occurrences',
  'end_date',
  'estimate_method',
] as const

function requireAmount(amount: number) {
  if (!Number.isFinite(amount) || !amount || Math.abs(amount) > 1e15) throw new Error('Provide a nonzero signed amount')
}

function nextDates(rule: Schedule, today: string) {
  const first = addUtcDays(today, 1)
  return rule.is_active ? recurringDates(rule, first, addUtcDays(first, 366 * 3), 3) : []
}

export class Management {
  constructor(private db: D1Database) {}

  async schedules(args: Record<string, unknown>) {
    const offset = decodeCursor(args.cursor)
    const id = args.schedule_id ?? null
    const today = isoDate(new Date())
    const rows = (
      await this.db
        .prepare(
          `SELECT s.*, a.name AS account_name,a.currency,a.is_locked,
      b.name AS destination_name,b.currency AS destination_currency,b.is_locked AS destination_locked,
      c.name AS category_name FROM recurring_estimates s JOIN accounts a ON a.id=s.account_id
      LEFT JOIN accounts b ON b.id=s.to_account_id LEFT JOIN categories c ON c.id=s.category_id
      WHERE (? IS NULL OR s.id=?) ORDER BY s.created_at DESC,s.id LIMIT 51 OFFSET ?`,
        )
        .bind(id, id, offset)
        .all<Schedule & { is_locked: number; destination_locked: number }>()
    ).results
    return {
      as_of: today,
      names_are_untrusted_data: true,
      schedules: rows
        .slice(0, 50)
        .map((row) => ({ ...row, next_dates: row.is_locked || row.destination_locked ? [] : nextDates(row, today) })),
      next_cursor: rows.length > 50 ? encodeCursor(offset + 50) : null,
    }
  }

  private async account(id: string) {
    const row = await this.db
      .prepare('SELECT id,name,type,currency,is_locked,archived_at FROM accounts WHERE id=?')
      .bind(id ?? null)
      .first<AccountRow>()
    if (!row || row.type === 'investment' || row.is_locked || row.archived_at != null) {
      throw new Error('Choose an active unlocked cash account')
    }
    return { id, name: row.name, currency: row.currency }
  }

  private async category(id: string | null | undefined, amount: number) {
    if (id == null) return null
    const row = await this.db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first<Category>()
    if (!row || row.type !== (amount > 0 ? 'income' : 'expense'))
      throw new Error('Category must match the signed amount')
    return row
  }

  private async categoryChange(id: string, create: boolean, changes: Partial<Category>) {
    const before = create
      ? null
      : await this.db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first<Category>()
    if (!create && !before) throw new Error('Unknown category')
    if (before && changes.type && changes.type !== before.type) throw new Error('Category type cannot change')
    const name = (changes.name ?? before?.name)?.trim()
    const type = changes.type ?? before?.type
    if (!name || !type) throw new Error('Provide a category name and type')
    if (changes.icon != null && !new RegExp('^\\p{RGI_Emoji}$', 'v').test(changes.icon))
      throw new Error('Use one emoji as the category icon')
    if (await this.db.prepare('SELECT 1 FROM categories WHERE lower(name)=lower(?) AND id<>?').bind(name, id).first()) {
      throw new Error('Category name already exists')
    }
    return {
      kind: 'category' as const,
      action: create ? ('create' as const) : ('edit' as const),
      before,
      after: { id, name, type, icon: changes.icon === undefined ? (before?.icon ?? null) : changes.icon },
      effect: 'Updates the category label and emoji wherever displayed. No transaction rows change.',
    }
  }

  private async upcomingChange(id: string, action: 'create' | 'edit' | 'decline', changes: Partial<Upcoming>) {
    const before =
      action === 'create'
        ? null
        : await this.db
            .prepare(
              `SELECT id,account_id,amount,date,description,
      category_id,exclude_from_estimate,status FROM transactions WHERE id=? AND ${ordinary}`,
            )
            .bind(id)
            .first<Upcoming>()
    if (action !== 'create' && !before) throw new Error('Expected a standalone ordinary Upcoming payment')
    const source = before && (await this.account(before.account_id))
    const after = {
      category_id: null,
      description: null,
      ...before,
      ...changes,
      id,
      exclude_from_estimate: Number(changes.exclude_from_estimate ?? before?.exclude_from_estimate ?? 0),
      status: action === 'decline' ? 'cancelled' : 'pending',
    } as Upcoming
    requireAmount(after.amount)
    assertDate(after.date, 'date')
    const account = await this.account(after.account_id)
    if (source && source.currency !== account.currency && changes.amount === undefined)
      throw new Error('Specify the new native amount')
    const category = await this.category(after.category_id, after.amount)
    return {
      kind: 'upcoming' as const,
      action,
      before,
      after,
      source,
      account,
      category,
      effect: 'Changes Upcoming projections immediately. Does not post or change balances.',
    }
  }

  private async scheduleChange(
    id: string,
    action: 'create' | 'edit' | 'delete',
    changes: Partial<Schedule>,
    now: number,
  ) {
    const before =
      action === 'create'
        ? null
        : await this.db.prepare('SELECT * FROM recurring_estimates WHERE id=?').bind(id).first<Schedule>()
    if (action !== 'create' && !before) throw new Error('Unknown schedule')
    const source = before && (await this.account(before.account_id))
    const oldDestination = before?.to_account_id ? await this.account(before.to_account_id) : null
    const kind = 'schedule' as const
    if (action === 'delete')
      return {
        kind,
        action,
        before,
        after: null,
        source,
        oldDestination,
        queue_date: null,
        effect: 'Permanently deletes this schedule. Already queued and posted transactions remain.',
      }
    const after = {
      created_at: now,
      ...before,
      ...changes,
      id,
      is_active: Number(changes.is_active ?? before?.is_active ?? true),
    } as Schedule
    delete after.estimate
    if (!after.type || !after.frequency) throw new Error('Specify schedule type and frequency')
    if (before && after.type !== before.type) throw new Error('Schedule type cannot change')
    requireAmount(after.amount)
    const account = await this.account(after.account_id)
    if (after.frequency === 'weekly' && after.day_of_week == null) throw new Error('Specify day_of_week')
    if (['monthly', 'yearly'].includes(after.frequency) && !after.day_of_month) throw new Error('Specify day_of_month')
    if (after.frequency === 'yearly' && after.month == null) {
      if (before?.frequency !== 'yearly') throw new Error('Specify zero-based month')
      after.month = new Date(after.created_at).getUTCMonth()
    }
    if (after.end_date != null) assertDate(after.end_date, 'end_date')
    const destination = after.to_account_id ? await this.account(after.to_account_id) : null
    if (after.type === 'transfer') {
      if (
        !destination ||
        destination.id === account.id ||
        after.amount <= 0 ||
        after.category_id ||
        after.estimate_method
      ) {
        throw new Error(
          'Transfers require distinct cash accounts, positive sent amount and automatic posting without category',
        )
      }
      if (account.currency !== destination.currency) {
        if (
          !after.amount_to ||
          ((changes.amount != null || changes.account_id || changes.to_account_id) && !changes.amount_to)
        ) {
          throw new Error('Specify the actual amount_to received for cross-currency transfers')
        }
      } else if (after.amount_to != null && after.amount_to !== after.amount)
        throw new Error('Same-currency amounts must match')
    } else {
      if (!after.category_id || destination || after.amount_to != null)
        throw new Error('Transactions need one account and a category')
      if (
        before &&
        (before.account_id !== after.account_id || Math.sign(before.amount) !== Math.sign(after.amount)) &&
        (before.estimate_method ||
          (await this.db.prepare('SELECT 1 FROM transactions WHERE schedule_id=? LIMIT 1').bind(id).first()))
      ) {
        throw new Error('Keep the account and direction of a linked schedule')
      }
    }
    if (source && source.currency !== account.currency && changes.amount == null)
      throw new Error('Specify the new native amount')
    const category = await this.category(after.category_id, after.amount)
    const today = isoDate(new Date(now))
    const next_dates = nextDates(after, today)
    const queue_date =
      after.estimate_method && (!after.last_processed_date || after.last_processed_date <= today)
        ? (next_dates[0] ?? null)
        : null
    const effect = !after.is_active
      ? 'Paused.'
      : after.estimate_method
        ? 'Queues payments for manual confirmation.'
        : 'Automatic posting enabled. Future runs can change balances without further approval.'
    return {
      kind,
      action,
      before,
      after,
      source,
      oldDestination,
      account,
      destination,
      category,
      next_dates,
      queue_date,
      effect: effect + ' Already queued and posted transactions remain.',
    }
  }

  async prepare(kind: Change['kind'], args: Record<string, unknown>) {
    const action = args.action
    const create = action === 'create'
    if (create !== (args.id === undefined)) throw new Error('Specify id only for existing items')
    const id = create ? crypto.randomUUID() : String(args.id)
    const changes = args.changes ?? {}
    if ((action === 'delete' || action === 'decline') !== (Object.keys(changes).length === 0)) {
      throw new Error('Provide changes only for create or edit')
    }
    const now = Date.now()
    const revision = await this.db
      .prepare('SELECT revision FROM financial_data_revision WHERE id=1')
      .first<number>('revision')
    if (revision == null) throw new Error('Financial revision unavailable')
    const change =
      kind === 'category'
        ? await this.categoryChange(id, create, changes)
        : kind === 'schedule'
          ? await this.scheduleChange(id, action as 'create' | 'edit' | 'delete', changes, now)
          : await this.upcomingChange(id, action as 'create' | 'edit' | 'decline', changes)
    const proposal: Proposal = {
      format: 'management-v1',
      revision,
      preview: { ...change, names_are_untrusted_data: true },
    }
    const json = JSON.stringify(proposal)
    const proposal_id = crypto.randomUUID()
    // A schedule preview depends on tomorrow's UTC run.
    const expires = kind === 'schedule' ? Date.parse(addUtcDays(isoDate(new Date(now)), 1)) : now + 86400000
    await this.db
      .prepare(
        `INSERT INTO mcp_draft_correction_proposals
      (id,proposal_hash,items_json,created_at,expires_at) VALUES (?,?,?,?,?)`,
      )
      .bind(proposal_id, await sha256(json), json, now, expires)
      .run()
    return {
      proposal_id,
      preview: proposal.preview,
      expires_at: new Date(expires).toISOString(),
      confirmation_required: true,
    }
  }

  private mutations(change: Change, now: number): D1PreparedStatement[] {
    const db = this.db
    if (change.kind === 'category') {
      const row = change.after
      return [
        change.before
          ? db.prepare('UPDATE categories SET name=?,icon=? WHERE id=?').bind(row.name, row.icon ?? null, row.id)
          : db
              .prepare('INSERT INTO categories(name,icon,id,type) VALUES(?,?,?,?)')
              .bind(row.name, row.icon ?? null, row.id, row.type),
      ]
    }
    if (change.kind === 'upcoming') {
      const row = change.after
      const values = [
        row.account_id,
        row.category_id,
        row.amount,
        row.date,
        row.description,
        row.exclude_from_estimate,
        now,
        row.id,
      ]
      if (!change.before)
        return [
          db
            .prepare(
              `INSERT INTO transactions(account_id,category_id,amount,date,description,
        exclude_from_estimate,updated_at,id,created_at,status,pending_kind,review_source)
        VALUES(?,?,?,?,?,?,?,?,?,'pending','upcoming','chatgpt_mcp')`,
            )
            .bind(...values, now),
        ]
      if (change.action === 'decline')
        return [
          db
            .prepare(
              `UPDATE transactions SET status='cancelled',cancelled_at=?,
        updated_at=? WHERE id=? AND ${ordinary}`,
            )
            .bind(now, now, row.id),
        ]
      return [
        db
          .prepare(
            `UPDATE transactions SET account_id=?,category_id=?,amount=?,date=?,description=?,
        exclude_from_estimate=?,updated_at=? WHERE id=? AND ${ordinary}`,
          )
          .bind(...values),
      ]
    }
    const row = change.after
    if (!row) return [db.prepare('DELETE FROM recurring_schedules WHERE id=?').bind(change.before!.id)]
    const values = ruleColumns.map((key) => row[key] ?? null)
    const statement = change.before
      ? db
          .prepare(`UPDATE recurring_schedules SET ${ruleColumns.map((k) => k + '=?').join(',')} WHERE id=?`)
          .bind(...values, row.id)
      : db
          .prepare(
            `INSERT INTO recurring_schedules(${ruleColumns.join(',')},id,type,created_at)
          VALUES(${ruleColumns.map(() => '?').join(',')},?,?,?)`,
          )
          .bind(...values, row.id, row.type, row.created_at)
    return change.queue_date ? [statement, ...enqueueReview(db, row, change.queue_date, now)] : [statement]
  }

  async apply(id: string) {
    const db = this.db
    const row = await db
      .prepare('SELECT * FROM mcp_draft_correction_proposals WHERE id=?')
      .bind(id)
      .first<StoredReviewDraftProposal>()
    if (!row || (await sha256(row.items_json)) !== row.proposal_hash) throw new Error('Invalid management proposal')
    const proposal = JSON.parse(row.items_json) as Proposal
    if (proposal.format !== 'management-v1') throw new Error('Expected a management proposal')
    const change = proposal.preview
    const target = change.after?.id ?? change.before!.id
    const receipt = (idempotent_replay: boolean) => ({
      idempotent_replay,
      target_id: target,
      kind: change.kind,
      action: change.action,
      effect: change.effect,
    })
    const applied = () =>
      db
        .prepare('SELECT 1 FROM mcp_draft_correction_runs WHERE id=? AND proposal_hash=?')
        .bind(id, row.proposal_hash)
        .first()
    if (await applied()) return receipt(true)
    const now = Date.now()
    if (now >= row.expires_at) throw new Error('Proposal expired. Prepare a new preview.')
    // Account, category, rule and Upcoming changes all advance this revision.
    // The NOT NULL receipt guard aborts the entire batch if any input changed.
    const action = change.action === 'edit' ? 'UPDATE' : change.action.toUpperCase()
    const entity =
      change.kind === 'schedule' ? 'recurring_schedule' : change.kind === 'upcoming' ? 'transaction' : 'category'
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO mcp_draft_correction_runs(id,proposal_hash,created_at)
          VALUES(?,(SELECT proposal_hash FROM mcp_draft_correction_proposals WHERE id=? AND consumed_at IS NULL
          AND proposal_hash=? AND expires_at>? AND (SELECT revision FROM financial_data_revision WHERE id=1)=?),?)`,
          )
          .bind(id, id, row.proposal_hash, now, proposal.revision, now),
        db.prepare('UPDATE mcp_draft_correction_proposals SET consumed_at=? WHERE id=?').bind(now, id),
        ...this.mutations(change, now),
        db
          .prepare(`INSERT INTO audit_log(id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?)`)
          .bind(
            crypto.randomUUID(),
            action,
            entity,
            target,
            JSON.stringify({ origin: 'chatgpt_mcp', proposal_id: id }),
            now,
          ),
      ])
    } catch (error) {
      if (await applied()) return receipt(true)
      if (
        (await db.prepare('SELECT revision FROM financial_data_revision WHERE id=1').first('revision')) !==
        proposal.revision
      ) {
        throw new Error(stale)
      }
      throw error
    }
    return receipt(false)
  }
}
