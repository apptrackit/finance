import type { Account, Transaction } from '../../hooks/useFinanceData'
import { sumAmounts } from '../../lib/amount'
import { isUpcomingProjectionTransaction } from '../../lib/transaction-review'

function total(values: (number | null)[]) {
  return values.every(value => value !== null) ? sumAmounts(values) : null
}

export function projectCash(accounts: Account[], upcoming: Transaction[], today: string,
  convert: (amount: number, id: string) => number | null) {
  const cash = accounts.filter(a => a.type === 'cash' && a.archived_at == null && !a.exclude_from_cash_balance)
  const byId = new Map(cash.map(a => [a.id, a]))
  const balances = cash.map(a => convert(a.balance, a.id))
  const payments = upcoming.flatMap(tx => {
    const account = byId.get(tx.account_id)
    if (!account || (tx.status && tx.status !== 'pending') || !isUpcomingProjectionTransaction(tx)) return []
    return [{ tx, account, value: convert(tx.amount, account.id) }]
  }).sort((a, b) => a.tx.date.localeCompare(b.tx.date))

  const opening = total(balances)
  const groups = new Map<string, typeof payments>()
  for (const payment of payments) {
    const date = payment.tx.date < today ? today : payment.tx.date
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date)!.push(payment)
  }
  // A positive combined balance can hide a shortfall on the paying account.
  // Check each native daily close, independent of FX and same-day item order.
  const native = new Map(cash.map(a => [a.id, a.balance]))
  const shortfalls = new Map<string, { account: Account; date: string; balance: number }>()
  let balance = opening
  const days = [...groups].map(([date, items]) => {
    const changed = new Set<Account>()
    for (const { account, tx } of items) {
      native.set(account.id, sumAmounts([native.get(account.id)!, tx.amount]))
      changed.add(account)
    }
    for (const account of changed) {
      const close = native.get(account.id)!
      if (close < 0 && !shortfalls.has(account.id)) shortfalls.set(account.id, { account, date, balance: close })
    }
    const amounts = items.map(item => item.value)
    const delta = total(amounts)
    balance = balance === null || delta === null ? null : sumAmounts([balance, delta])
    return { date, items, balance, delta }
  })
  const closing = days.length ? days[days.length - 1].balance : opening
  const delta = opening !== null && closing !== null ? sumAmounts([closing, -opening]) : null
  return { cash, opening, closing, delta, days, count: payments.length, shortfalls: [...shortfalls.values()] }
}
export type Projection = ReturnType<typeof projectCash>
