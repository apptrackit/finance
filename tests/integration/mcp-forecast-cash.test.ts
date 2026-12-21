import { beforeEach, it, expect } from 'vitest'
import { useFinanceWorkers } from './harness'
import { addUtcDays } from '../../shared/recurring-dates'

const f = useFinanceWorkers()
beforeEach(() => f.seed())
const date = (n: number) => addUtcDays(new Date().toISOString().slice(0, 10), n)
const read = (a: number, b: number, page = 1) => f.tool<{
  occurrences: { date: string }[]
  pending_one_time_transactions: unknown[]
  summary: { total_known_expenses: number }
}>('get_recurring_forecast', { start_date: date(a), end_date: date(b), page })

it('pages evidence independently of totals and counts runs before the window', async () => {
  await f.db.prepare(`INSERT INTO recurring_schedules(id,type,account_id,frequency,amount,created_at)
    VALUES ('daily','transaction','cash','daily',-100,1)`).run()
  await f.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<101)
    INSERT INTO transactions(id,account_id,date,amount,status,pending_kind)
    SELECT 'pending-'||i,'cash',?,-1,'pending','upcoming' FROM n`).bind(date(1)).run()
  const first = await read(1,365)
  const second = await read(1,365,2)
  expect(first).toMatchObject({ summary: { recurring_expenses: 36500, total_known_expenses: 36601 },
    occurrences_truncated: true, pending_truncated: true })
  expect(first.occurrences).toHaveLength(200)
  expect(second.summary).toEqual(first.summary)
  expect(second.occurrences[0].date).toBe(date(201))
  expect(second.pending_one_time_transactions).toHaveLength(1)
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='cash'").run()
  expect((await read(1,1)).summary.total_known_expenses).toBe(0)
  await f.db.prepare("UPDATE accounts SET is_locked=0 WHERE id='cash'").run()
  await f.db.prepare('UPDATE recurring_schedules SET remaining_occurrences=1').run()
  expect((await read(2,2)).summary.total_known_expenses).toBe(0)
})

it('counts only included transfer legs and skips locked destinations', async () => {
  await f.db.prepare("UPDATE accounts SET exclude_from_cash_balance=1 WHERE id='savings'").run()
  await f.db.prepare(`INSERT INTO recurring_schedules(id,type,account_id,to_account_id,frequency,amount,created_at)
    VALUES ('move','transfer','cash','savings','daily',300,1)`).run()
  expect(await read(1,1)).toMatchObject({ liquid_cash_movements: [{ amount: -300 }], summary: { total_known_expenses: 0 } })
  await f.db.prepare('UPDATE accounts SET exclude_from_cash_balance=1-exclude_from_cash_balance').run()
  expect(await read(1,1)).toMatchObject({ liquid_cash_movements: [{ amount: 300 }] })
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='savings'").run()
  expect((await read(1,1)).occurrences).toHaveLength(0)
})

it('accepts a flat cash path when only an excluded account pays a bill', async () => {
  await f.db.prepare("UPDATE accounts SET balance=100000 WHERE id='cash'").run()
  await f.db.prepare("UPDATE accounts SET balance=200000, exclude_from_cash_balance=1 WHERE id='savings'").run()
  await f.db.prepare(`INSERT INTO transactions (id,account_id,amount,date,status,pending_kind)
    VALUES ('excluded','savings',-50000,?,'pending','upcoming')`).bind(date(3)).run()
  const ctx = await f.tool<{source_revision:number;as_of:string}>('get_financial_outlook_context',{})
  expect(ctx).toMatchObject({core_data:{known_future:{liquid_cash_movements:[{amount:0}],summary:{pending_expenses:50000}}}})
  const point = {low:100000,expected:100000,high:100000}
  await f.tool('create_financial_outlook_snapshot',{
    idempotency_key:'forecast-scope-case', source_revision:ctx.source_revision, source_queried_at:ctx.as_of,
    headline:'Cash after excluded payment.', horizons:[7,30,90].map(days=>({days,cash_balance:point})),
    cash_balance_path:Array.from({length:91},(_,day)=>({day,...point})),
  })
})
