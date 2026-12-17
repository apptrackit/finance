import { describe, expect, it } from 'vitest'
import { recurringPlan, type PlannerAccount, type RecurringSchedule } from './recurring-plan'

const cash: PlannerAccount = { id: 'cash', name: 'Everyday', type: 'cash', currency: 'HUF', balance: 1000 }
const today = '2026-12-17'

function monthly(id: string, day: number, amount: number, overrides: Partial<RecurringSchedule> = {}): RecurringSchedule {
  return {
    id, account_id: cash.id, type: 'transaction', frequency: 'monthly', day_of_month: day,
    amount, is_active: true, created_at: Date.parse('2026-01-01T00:00:00Z'), ...overrides,
  }
}

describe('recurring account balances', () => {
  it('distinguishes the first shortfall from the lowest daily close even when payday restores a positive balance', () => {
    const plan = recurringPlan([
      monthly('salary', 2, 2000),
      monthly('rent', 28, -1100),
      monthly('electricity', 30, -80),
    ], [cash], today, null)

    const [account] = plan.balances
    expect(account.opening).toBe(1000)
    expect(account.firstNegative).toEqual({ date: '2026-12-28', balance: -100 })
    expect(account.lowest).toEqual({ date: '2026-12-30', balance: -180 })
    expect(account.points.at(-1)).toEqual({ date: '2027-01-15', balance: 1820 })
    expect(account.payments).toBe(3)
    expect(cash.balance).toBe(1000)
  })

  it('tests the close after all movements, without a false intraday or floating-point shortfall', () => {
    const plan = recurringPlan([
      monthly('bill', 17, -0.3),
      monthly('credit', 17, 0.1),
    ], [{ ...cash, balance: 0.2 }], today, null)

    expect(plan.calendar[0].events).toHaveLength(2)
    expect(plan.balances[0].lowest).toEqual({ date: today, balance: 0 })
    expect(plan.balances[0].firstNegative).toBeUndefined()
  })

  it('counts a transfer once, applies each native leg once and keeps both legs out of income and expenses', () => {
    const travel = { ...cash, id: 'travel', currency: 'EUR', balance: 0.1 }
    const plan = recurringPlan([
      monthly('exchange', 18, 400, { type: 'transfer', to_account_id: travel.id, amount_to: 1.05 }),
      monthly('groceries', 19, -50),
      monthly('interest', 19, 0.2, { account_id: travel.id }),
      monthly('ticket', 20, -0.15, { account_id: travel.id }),
    ], [cash, travel], today, null)

    expect(plan.calendar.flatMap(day => day.events)).toHaveLength(4)
    expect(plan.totals.get('HUF')).toEqual({ income: 0, expenses: -50 })
    expect(plan.totals.get('EUR')).toEqual({ income: 0.2, expenses: -0.15 })
    const balances = Object.fromEntries(plan.balances.map(row => [row.account.id, row.points.at(-1)?.balance]))
    expect(balances).toEqual({ cash: 550, travel: 1.2 })
  })

  it.each([
    { id: 'locked', status: 'Account locked', fields: { is_locked: true } },
    { id: 'archived', status: 'Account unavailable', fields: { archived_at: 1 } },
    { id: 'investment', status: 'Account unavailable', fields: { type: 'investment' as const } },
    { id: 'missing', status: 'Account unavailable', fields: null },
  ])('skips $id accounts on either side without moving the other account', ({ id, status, fields }) => {
    const accounts = fields ? [cash, { ...cash, id, ...fields }] : [cash]
    const plan = recurringPlan([
      monthly('expense', 20, -100, { account_id: id }),
      monthly('out', 20, 100, { type: 'transfer', to_account_id: id }),
      monthly('in', 20, 100, { type: 'transfer', account_id: id, to_account_id: cash.id }),
    ], accounts, today, null)

    expect(plan.rows.map(row => row.status)).toEqual([status, status, status])
    expect(plan.rows.every(row => !row.next)).toBe(true)
    expect(plan.calendar.flatMap(day => day.events)).toEqual([])
    expect(plan.balances).toEqual([])
    expect(plan.totals.size).toBe(0)
  })

  it('keeps paused and invalid schedules visible without projecting them', () => {
    const plan = recurringPlan([
      monthly('paused', 18, -50, { is_active: 0 }),
      monthly('no destination', 18, 50, { type: 'transfer' }),
      monthly('same account', 18, 50, { type: 'transfer', to_account_id: cash.id }),
    ], [cash], today, null)
    expect(plan.rows.map(row => row.status)).toEqual(['Paused', 'Account unavailable', 'Account unavailable'])
    expect(plan.balances).toEqual([])
    expect(plan.totals.size).toBe(0)
  })
})

describe('recurring calendar', () => {
  it('includes today and 29 more dates across New Year, keeping the next date outside the window visible', () => {
    const plan = recurringPlan([
      monthly('daily', 1, -0.1, { frequency: 'daily', remaining_occurrences: null }),
      monthly('later', 16, -100),
    ], [cash], today, null)
    expect(plan.calendar).toHaveLength(30)
    expect(plan.calendar[0].date).toBe(today)
    expect(plan.calendar.at(-1)?.date).toBe('2027-01-15')
    expect(plan.calendar.every(day => day.events.length === 1)).toBe(true)
    expect(plan.rows[1]).toMatchObject({ status: 'Active', next: '2027-01-16' })
    expect(plan.totals.get('HUF')?.expenses).toBe(-3)
    expect(plan.balances[0].points.at(-1)?.balance).toBe(997)
  })

  it('skips already processed dates, starts at creation and includes the end date', () => {
    const plan = recurringPlan([
      monthly('processed', 17, 100, { last_processed_date: today }),
      monthly('new', 1, -5, {
        frequency: 'daily', created_at: Date.parse('2026-12-19T23:59:59Z'), end_date: '2026-12-20',
      }),
      monthly('expired', 25, -10, { end_date: '2026-12-16' }),
      monthly('exhausted', 25, -10, { remaining_occurrences: 0 }),
    ], [cash], today, 0)

    expect(plan.start).toBe(today)
    expect(plan.end).toBe('2026-12-31')
    expect(plan.rows.map(row => row.next)).toEqual(['2027-01-17', '2026-12-19', undefined, undefined])
    expect(plan.rows.map(row => row.status)).toEqual(['Active', 'Active', 'Ended', 'Ended'])
    expect(plan.calendar.filter(day => day.events.length).map(day => day.date)).toEqual(['2026-12-19', '2026-12-20'])
    expect(plan.totals.get('HUF')).toEqual({ income: 0, expenses: -10 })
  })

  it.each(['2027-02-28', '2028-02-29'])('clamps monthly and annual payments to %s, including legacy creation months', last => {
    const plan = recurringPlan([
      monthly('monthly', 31, -10),
      monthly('annual', 31, -20, { frequency: 'yearly', month: 1 }),
      monthly('legacy', 31, -30, { frequency: 'yearly', month: null, created_at: Date.parse('2026-02-28T23:59:59Z') }),
    ], [cash], last.slice(0, 8) + '01', 0)
    expect(plan.rows.map(row => row.next)).toEqual([last, last, last])
    expect(plan.calendar.at(-1)?.events).toHaveLength(3)
    expect(plan.balances[0].lowest).toEqual({ date: last, balance: 940 })
  })

  it('carries balances and consumes limited occurrences before a future month without recounting them', () => {
    const reserve = { ...cash, id: 'reserve', balance: 50 }
    const plan = recurringPlan([
      monthly('savings', 31, 100, { type: 'transfer', to_account_id: reserve.id, remaining_occurrences: 3 }),
      monthly('instalment', 20, -30, { remaining_occurrences: 2 }),
      monthly('annual', 1, 200, { frequency: 'yearly', month: 0 }),
    ], [cash, reserve], today, 2)

    // December and January each have a transfer and an instalment. January also has the annual credit.
    expect(plan.rows.map(row => row.next)).toEqual(['2026-12-31', '2026-12-20', '2027-01-01'])
    expect(plan.calendar.flatMap(day => day.events.map(row => [day.date, row.schedule.id]))).toEqual([['2027-02-28', 'savings']])
    expect(plan.totals.size).toBe(0)
    const balances = Object.fromEntries(plan.balances.map(row => [row.account.id, [row.opening, row.points.at(-1)?.balance]]))
    expect(balances).toEqual({ cash: [940, 840], reserve: [250, 350] })
  })
})

it('counts a moved pending estimate once, then plans the remaining runs from confirmed history', () => {
  const schedule = monthly('bill', 18, -50, {
    estimate_method: 'median', estimate: -90, last_processed_date: '2026-12-18', remaining_occurrences: 1,
  })
  const payment = {
    id: 'queued', account_id: 'cash', schedule_id: 'bill', occurrence_date: '2026-12-18',
    status: 'pending' as const, pending_kind: 'upcoming' as const, date: '2026-12-20', amount: -95,
  }
  const plan = recurringPlan([schedule], [cash], today, null, [payment, { ...payment, id: 'draft', pending_kind: 'mcp_review' }])
  expect(plan.rows[0].next).toBe(payment.date)
  expect(plan.balances[0]).toMatchObject({ payments: 1, estimates: 1, lowest: { balance: 905, date: payment.date } })
  expect(plan.totals.get('HUF')?.expenses).toBe(-95)
  const january = recurringPlan([schedule], [cash], today, 1, [payment])
  expect(january.balances[0]).toMatchObject({ opening: 905, lowest: { balance: 815, date: '2027-01-18' } })
  expect(recurringPlan([{ ...schedule, is_active: false }], [cash], today, null, [payment]).balances[0].payments).toBe(1)
})
