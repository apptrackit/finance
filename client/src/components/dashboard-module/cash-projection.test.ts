import { describe, expect, it } from 'vitest'
import type { Account, Transaction } from '../../hooks/useFinanceData'
import { projectCash } from './cash-projection'

const today = '2026-10-15'
const cash: Account = { id: 'cash', type: 'cash', name: 'Cash', currency: 'HUF', balance: 100, updated_at: 1 }
const due: Transaction = { id: 'due', account_id: cash.id, amount: -10, date: today, status: 'pending', pending_kind: 'upcoming' }

describe('cash projection', () => {
  it('applies the cash exclusion independently and ignores drafts, unknown kinds, resolved rows and inactive accounts', () => {
    const accounts: Account[] = [
      { ...cash, exclude_from_net_worth: true },
      { ...cash, id: 'reserve', exclude_from_cash_balance: true },
      { ...cash, id: 'closed', archived_at: 1 },
      { ...cash, id: 'etf', type: 'investment' },
    ]
    const projection = projectCash(accounts, [
      due,
      { ...due, id: 'draft', pending_kind: 'mcp_review' },
      { ...due, id: 'unknown', pending_kind: null },
      { ...due, id: 'confirmed', status: 'posted' },
      { ...due, id: 'declined', status: 'cancelled' },
      ...['reserve', 'closed', 'etf', 'missing'].map(id => ({ ...due, id, account_id: id })),
    ], today, value => value)
    expect(projection).toMatchObject({ opening: 100, closing: 90, delta: -10, count: 1 })
    expect(projection.days[0].items[0].tx).toEqual(due)
  })

  it('checks day-end native balances even during an FX outage and avoids intraday false alarms', () => {
    const projection = projectCash([cash], [
      { ...due, amount: -110 },
      { ...due, id: 'pay', amount: 10 },
      { ...due, id: 'later', date: '2026-10-16' },
      { ...due, id: 'more', date: '2026-10-17' },
    ], today, () => null)
    expect(projection.closing).toBeNull()
    expect(projection.shortfalls).toEqual([{ account: cash, date: '2026-10-16', balance: -10 }])
  })

  it('groups overdue and due payments once, keeps their original dates and carries exact daily balances forward', () => {
    const projection = projectCash([{ ...cash, balance: 0.3 }], [
      { ...due, id: 'later', amount: 0.1, date: '2026-10-16' },
      { ...due, amount: -0.1 },
      { ...due, id: 'overdue', amount: -0.2, date: '2026-10-14' },
    ], today, value => value)
    expect(projection.days).toMatchObject([
      { date: today, delta: -0.3, balance: 0, items: [{ tx: { date: '2026-10-14' } }, { tx: { date: today } }] },
      { date: '2026-10-16', delta: 0.1, balance: 0.1 },
    ])
    expect(projection.delta).toBe(-0.2)
    expect(projection.shortfalls).toEqual([])
  })
})
