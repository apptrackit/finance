import { formatReportAmount } from '../../lib/amount'
import { describe, expect, it } from 'vitest'
import { buildReview, cumulative } from './period-review'
import type { Account, Transaction } from './types'
import { convertToMasterCurrency } from './utils'

const accounts: Account[] = [
  { id: 'cash', name: 'Cash', currency: 'HUF', type: 'cash', balance: 0 },
  { id: 'travel', name: 'Travel', currency: 'EUR', type: 'cash', balance: 0, archived_at: 1 },
  { id: 'stock', name: 'Stock', currency: 'USD', type: 'investment', balance: 0 },
]

const tx = (date: string, amount: number, overrides: Partial<Transaction> = {}): Transaction => ({
  id: date + '-' + amount, account_id: 'cash', date, amount, status: 'posted', ...overrides,
})

function review(overrides: Partial<Parameters<typeof buildReview>[0]> = {}) {
  return buildReview({
    accounts, categories: [], period: 'month', today: '2026-01-03', startDate: '2026-01-01', endDate: '2026-01-31',
    selected: [], history: [tx('2023-01-01', 10)], projected: false, comparisonReady: true,
    convert: (amount, id) => {
      const result = convertToMasterCurrency(amount, id, accounts, { EUR: 1 / 400 }, 'HUF')
      if (result === null) throw new Error('Missing rate')
      return result
    },
    ...overrides,
  })
}

describe('review windows', () => {
  it('uses the same inclusive cutoff across New Year and carries net flow over quiet days', () => {
    const data = review({
      selected: [tx('2026-01-01', 50), tx('2026-01-03', -30), tx('2026-01-03', 5), tx('2026-01-04', 700)],
      history: [tx('2025-11-30', 100), tx('2025-12-01', 75), tx('2025-12-03', -5), tx('2025-12-04', 800)],
    })
    expect(data.current.label).toBe('Jan 1–3, 2026')
    expect(data.previous?.label).toBe('Dec 1–3, 2025')
    expect(data.net.current.value).toBe(25)
    expect(data.net.previous?.value).toBe(70)
    expect(cumulative(data.net.current, data.current, data.period)).toEqual([0, 50, 50, 25])
  })

  it.each([['2024', '29'], ['2025', '28']])('clamps a partial March to the end of February in %s', (year, day) => {
    const data = review({ today: year + '-03-30', startDate: year + '-03-01', endDate: year + '-03-31' })
    expect(data.previous?.end).toBe(year + '-02-' + day)
  })

  it('compares a completed February with all of January, including January 31', () => {
    const data = review({
      startDate: '2025-02-01', endDate: '2025-02-28',
      history: [tx('2024-12-01', 5), tx('2025-01-31', 60)],
    })
    expect(data.previous?.end).toBe('2025-01-31')
    expect(data.income.total.previous?.value).toBe(60)
  })

  it('compares a leap day year-to-date to February 28 and groups markers by month', () => {
    const year = { period: 'year' as const, startDate: '2024-01-01', endDate: '2024-12-31' }
    const data = review({ ...year, today: '2024-02-29', selected: [tx('2024-01-31', 40), tx('2024-02-29', -20)] })
    expect(data.previous).toMatchObject({ start: '2023-01-01', end: '2023-02-28' })
    expect(cumulative(data.net.current, data.current, data.period)).toEqual([0, 40, 20])
    expect(review(year).previous).toMatchObject({ start: '2023-01-01', end: '2023-12-31' })
  })

  it('distinguishes a quiet previous period from missing, ineligible or stale history', () => {
    expect(review().net.previous).toEqual({ value: 0, entries: [] })
    const history = [
      tx('2025-12-02', 20), tx('2025-12-01', 10, { account_id: 'stock' }),
      tx('2025-11-30', 40, { status: 'pending', pending_kind: 'upcoming' }),
      tx('2025-11-30', 50, { status: 'cancelled' }), tx('2025-11-30', 60, { account_id: 'unknown' }),
    ]
    expect(review({ history }).previous).toBeUndefined()
    expect(review({ comparisonReady: false }).net.previous).toBeUndefined()
    expect(review({ today: '2025-12-31' }).previous).toBeUndefined()
  })

  it('keeps All Time unbounded, without a comparison or calendar markers', () => {
    const data = review({ period: 'allTime', selected: [tx('1999-12-31', 30), tx('2026-01-01', -5)] })
    expect(data.net.current.value).toBe(25)
    expect(data.previous).toBeUndefined()
    expect(cumulative(data.net.current, data.current, data.period)).toEqual([])
  })
})

describe('review entries and totals', () => {
  it('includes only posted cash flows in actuals and adds only upcoming rows in projections', () => {
    const date = '2026-01-02'
    const selected = [
      tx(date, 20, { status: undefined }), tx(date, -10, { pending_kind: 'mcp_review' }),
      tx(date, 30, { linked_transaction_id: 'other' }), tx(date, -50, { status: 'cancelled' }),
      tx(date, 60, { account_id: 'stock' }), tx(date, -70, { status: 'pending' }),
      tx(date, 80, { status: 'pending', pending_kind: 'mcp_review' }),
      tx('2026-01-30', -90, { status: 'pending', pending_kind: 'upcoming' }),
    ]
    const actual = review({ selected })
    expect(actual.income.total.current.value).toBe(20)
    expect(actual.expense.total.current.value).toBe(10)
    const projected = review({ selected, projected: true })
    expect(projected.current.end).toBe('2026-01-31')
    expect(projected.previous).toBeUndefined()
    expect(projected.net.current.entries.map(item => item.value)).toEqual([20, -10, -90])
    expect(projected.net.current.value).toBe(-80)
  })

  it('keeps split lines distinct by category ID, preserving native amounts and prior-only categories', () => {
    const data = review({
      categories: ['one', 'two', 'old'].map(id => ({ id, name: 'Food', type: 'expense' })),
      selected: [
        tx('2026-01-01', -300, { split_id: 's', category_id: 'one' }),
        tx('2026-01-01', -100, { split_id: 's', category_id: 'two' }),
      ],
      history: [tx('2025-12-01', -2, { category_id: 'old', account_id: 'travel' })],
    })
    const { rows, distribution } = data.expense
    expect(rows.map(row => [row.id, row.current.value, row.previous?.value])).toEqual([
      ['one', 300, 0], ['two', 100, 0], ['old', 0, 800],
    ])
    expect(rows[2].previous?.entries[0]).toMatchObject({ tx: { amount: -2 }, value: -800 })
    expect(distribution.map(item => item.percentage)).toEqual([75, 25])
  })

  it('sums fractional amounts before formatting and avoids signed zero', () => {
    const data = review({ selected: [tx('2026-01-01', 0.1), tx('2026-01-02', 0.2), tx('2026-01-03', -0.3)] })
    expect(data.income.total.current.value).toBe(0.3)
    expect(data.net.current.value).toBe(0)
    expect(cumulative(data.net.current, data.current, data.period)).toEqual([0, 0.1, 0.3, 0])
    expect(formatReportAmount(0.3, true)).toBe('+0,3')
    expect(formatReportAmount(-0.001, true)).toBe('0')
  })
})

it('compares only matching quarter months and starts the running total in October', () => {
  const data = review({
    period: 'year', today: '2027-01-01', startDate: '2026-10-01', endDate: '2026-12-31',
    selected: [tx('2026-09-30', 100), tx('2026-10-01', 5), tx('2026-12-31', 7)],
    history: [tx('2025-10-01', 3), tx('2026-01-01', 200)],
  })
  expect(data.current.label).toBe('Oct 1 – Dec 31, 2026')
  expect(data.previous?.label).toBe('Oct 1 – Dec 31, 2025')
  expect(data.net.previous?.value).toBe(3)
  expect(cumulative(data.net.current, data.current, data.period)).toEqual([0, 5, 5, 12])
})
