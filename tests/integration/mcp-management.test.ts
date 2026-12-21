import { beforeEach, expect, it } from 'vitest'
import { useFinanceWorkers } from './harness'
import { addUtcDays, isoDate } from '../../shared/recurring-dates'

const f = useFinanceWorkers()
beforeEach(() => f.seed())
type Preview = { proposal_id: string; preview: { queue_date: string; effect: string; after: { id: string } } }
const prepare = (kind: string, action: string, changes?: object, id?: string) =>
  f.tool<Preview>('prepare_' + kind + '_change', { action, id, changes })
const apply = ({ proposal_id }: Preview) =>
  f.tool<{ target_id: string; idempotent_replay: boolean }>('apply_management_change', { proposal_id })
const schedule = { type: 'transaction', account_id: 'cash', frequency: 'daily', amount: -100, category_id: 'food' }
const upcoming = { account_id: 'cash', category_id: 'food', amount: -100, date: '2030-01-02' }
const tomorrow = () => addUtcDays(isoDate(new Date()), 1)

it('previews enabled automation, edits, pauses, resumes and deletes with one receipt per operation', async () => {
  const p = await prepare('schedule', 'create', schedule)
  expect(p.preview.effect).toContain('Automatic posting')
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({ schedules: [] })
  const results = await Promise.all([apply(p), apply(p)])
  expect(results.filter((x) => !x.idempotent_replay)).toHaveLength(1)
  const id = results[0].target_id
  await apply(await prepare('schedule', 'edit', { amount: -102, is_active: false }, id))
  expect(await f.tool('list_recurring_schedules', { schedule_id: id })).toMatchObject({
    schedules: [{ amount: -102, next_dates: [], is_active: 0 }],
  })
  await apply(await prepare('schedule', 'edit', { is_active: true }, id))
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({ schedules: [{ is_active: 1 }] })
  await apply(await prepare('schedule', 'delete', undefined, id))
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({ schedules: [] })
  expect(await f.db.prepare('SELECT COUNT(*) AS n FROM audit_log WHERE entity_id=?').bind(id).first('n')).toBe(4)
  expect(await f.db.prepare('SELECT count(*) AS n FROM transactions').first('n')).toBe(0)
})

it('shares manual queue consumption with the app and protects the queued occurrence', async () => {
  const p = await prepare('schedule', 'create', { ...schedule, estimate_method: 'median', remaining_occurrences: 3 })
  expect(p.preview.queue_date).toBe(tomorrow())
  const { target_id: id } = await apply(p)
  await apply(await prepare('schedule', 'edit', { amount: -125 }, id))
  const rows = async () =>
    (await f.db.prepare('SELECT * FROM transactions WHERE schedule_id=?').bind(id).all<{ id: string }>()).results
  expect(await rows()).toMatchObject([
    { occurrence_date: tomorrow(), amount: -100, estimated_amount: -100, status: 'pending' },
  ])
  const tx = (await rows())[0]
  expect(await f.tool('search_transactions', { filters: { ordinary_upcoming: true } })).toMatchObject({
    transactions: [],
  })
  expect(await f.tool('search_transactions', { filters: { statuses: ['pending'], schedule_id: id } })).toMatchObject({
    transactions: [{ id: tx.id }],
  })
  await expect(prepare('upcoming', 'decline', undefined, tx.id)).rejects.toThrow('standalone')
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({
    schedules: [{ remaining_occurrences: 2, last_processed_date: tomorrow() }],
  })
  await apply(await prepare('schedule', 'delete', undefined, id))
  expect(await rows()).toHaveLength(1)
})

it('requires explicit cross-currency facts and protects both legs after preview', async () => {
  await f.db.prepare("UPDATE accounts SET currency='EUR' WHERE id='savings'").run()
  const move = {
    type: 'transfer',
    frequency: 'yearly',
    month: 1,
    day_of_month: 31,
    account_id: 'cash',
    to_account_id: 'savings',
    amount: 400,
  }
  await expect(prepare('schedule', 'create', move)).rejects.toThrow('amount_to')
  const p = await prepare('schedule', 'create', { ...move, amount_to: 1 })
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='savings'").run()
  await expect(apply(p)).rejects.toThrow('Data changed')
  await expect(prepare('schedule', 'create', { ...move, amount_to: 1 })).rejects.toThrow('unlocked')
  expect(await f.db.prepare('SELECT count(*) AS n FROM mcp_draft_correction_runs').first('n')).toBe(0)
  await f.db.prepare("UPDATE accounts SET is_locked=0 WHERE id='savings'").run()
  await apply(await prepare('schedule', 'create', { ...move, amount_to: 1 }))
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({
    schedules: [{ amount_to: 1, destination_currency: 'EUR' }],
  })
})

it('keeps ordinary upcoming activity separate from posting and MCP drafts', async () => {
  const before = await f.balances()
  const { target_id: id } = await apply(await prepare('upcoming', 'create', upcoming))
  await apply(await prepare('upcoming', 'edit', { amount: -152, date: '2030-02-01' }, id))
  expect(await f.tool('get_recurring_forecast', { start_date: '2030-02-01', end_date: '2030-02-01' })).toMatchObject({
    summary: { pending_expenses: 152 },
  })
  expect(await f.tool('list_mcp_review_drafts', {})).toMatchObject({ drafts: [] })
  expect(await f.tool('search_transactions', { filters: { ordinary_upcoming: true } })).toMatchObject({
    transactions: [{ id, amount: -152 }],
  })
  await apply(await prepare('upcoming', 'decline', undefined, id))
  expect(await f.db.prepare('SELECT status FROM transactions WHERE id=?').bind(id).first('status')).toBe('cancelled')
  for (const [status, kind] of [
    ['posted', 'upcoming'],
    ['pending', 'mcp_review'],
  ]) {
    await f.db
      .prepare(
        "INSERT INTO transactions(id,account_id,date,amount,status,pending_kind) VALUES(?,'cash','2025-01-01',-5,?,?)",
      )
      .bind(status, status, kind)
      .run()
    await expect(prepare('upcoming', 'edit', { amount: 10 }, status)).rejects.toThrow('standalone')
  }
  expect(await f.balances()).toEqual(before)
  await expect(prepare('upcoming', 'create', { ...upcoming, status: 'posted' })).rejects.toThrow('not allowed')
})

it('supports category creation, emoji and rename but never deletion or reclassification', async () => {
  const p = await prepare('category', 'create', { name: 'Baking', type: 'expense', icon: '🥖' })
  await expect(f.tool('apply_mcp_review_draft_corrections', { proposal_id: p.proposal_id })).rejects.toThrow()
  const { target_id: id } = await apply(p)
  await apply(await prepare('category', 'edit', { name: 'Bread', icon: '🍞' }, id))
  expect(await f.db.prepare('SELECT * FROM categories WHERE id=?').bind(id).first()).toMatchObject({
    name: 'Bread',
    icon: '🍞',
  })
  await expect(prepare('category', 'delete', undefined, id)).rejects.toThrow()
  await expect(prepare('category', 'edit', { type: 'income' }, id)).rejects.toThrow('type')
  await expect(prepare('category', 'edit', { icon: 'abc' }, id)).rejects.toThrow('emoji')
})

it('rejects stale approvals, expired and mismatched proposals and rolls back failed audits', async () => {
  const { target_id: id } = await apply(await prepare('upcoming', 'create', upcoming))
  const p = await prepare('upcoming', 'edit', { amount: -500 }, id)
  await f.db.prepare("UPDATE transactions SET status='posted' WHERE id=?").bind(id).run()
  await expect(apply(p)).rejects.toThrow('Data changed')
  expect(await f.db.prepare('SELECT amount FROM transactions WHERE id=?').bind(id).first('amount')).toBe(-100)
  const expired = await prepare('category', 'edit', { icon: '🍔' }, 'food')
  await f.db
    .prepare('UPDATE mcp_draft_correction_proposals SET created_at=1,expires_at=2 WHERE id=?')
    .bind(expired.proposal_id)
    .run()
  await expect(apply(expired)).rejects.toThrow('expired')
  const fresh = await prepare('schedule', 'create', schedule)
  await f.db
    .prepare("CREATE TRIGGER stop_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'test rollback'); END")
    .run()
  await expect(apply(fresh)).rejects.toThrow()
  expect(await f.tool('list_recurring_schedules', {})).toMatchObject({ schedules: [] })
  await f.db.prepare('DROP TRIGGER stop_audit').run()
  expect((await apply(fresh)).idempotent_replay).toBe(false)
})
