import { addDays, format, parseISO } from 'date-fns'
import { sumAmounts } from '../../lib/amount'
import { isUpcomingProjectionTransaction } from '../../lib/transaction-review'
import type { TimePeriod, Transaction, TrendDataPoint } from './types'

type BalancePoint = { date: string; balance: number }

// Clips complete ascending closing balances to a calendar period. The period
// opens on its first day only when an earlier record covers that day, so no
// pre-ledger balance is invented; it closes on the last recorded day (today,
// or a projected date) or carries forward to the end of a finished period.
// Daily mode adds every quiet day so short periods read as a calendar.
export function clipBalancesToPeriod(points: BalancePoint[], { start, end, daily = false }: { start: string; end: string; daily?: boolean }): BalancePoint[] {
  const before = points.filter(point => point.date < start).at(-1)
  const inside = points.filter(point => point.date >= start && point.date <= end)
  const after = points.some(point => point.date > end)
  const clipped = before && inside[0]?.date !== start ? [{ date: start, balance: before.balance }, ...inside] : inside
  const last = clipped.at(-1)
  if (last && after && last.date < end) clipped.push({ date: end, balance: last.balance })
  if (!daily || clipped.length < 2) return clipped

  const filled: BalancePoint[] = []
  for (let index = 0; index < clipped.length; index++) {
    const point = clipped[index]
    filled.push(point)
    const next = clipped[index + 1]
    if (!next) break
    for (let date = addDays(parseISO(point.date), 1); format(date, 'yyyy-MM-dd') < next.date; date = addDays(date, 1)) {
      filled.push({ date: format(date, 'yyyy-MM-dd'), balance: point.balance })
    }
  }
  return filled
}

type BalanceTrendInput = {
  currentBalance: number
  transactions: Transaction[]
  amountOf: (transaction: Transaction) => number
  period: TimePeriod
  startDate: string
  endDate: string
  today: string
}

// The stored balance already includes posted cash movements (including transfer
// legs). Walk those backwards, then walk only the selected upcoming items forwards.
export function buildBalanceTrend({
  currentBalance, transactions, amountOf, period, startDate, endDate, today,
}: BalanceTrendInput): TrendDataPoint[] {
  const posted = new Map<string, number[]>()
  const pending = new Map<string, number[]>()
  for (const tx of transactions) {
    const upcoming = tx.status === 'pending'
    if (upcoming) {
      if (!isUpcomingProjectionTransaction(tx)) continue
      if (period !== 'allTime' && (tx.date < startDate || tx.date > endDate || today > endDate)) continue
    } else if (tx.status && tx.status !== 'posted') continue
    const movements = upcoming ? pending : posted
    const date = upcoming && tx.date < today ? today : tx.date
    const amounts = movements.get(date) ?? []
    amounts.push(amountOf(tx))
    movements.set(date, amounts)
  }

  const closes = new Map([[today, currentBalance]])
  let balance = currentBalance
  for (const date of [...posted.keys()].sort().reverse()) {
    closes.set(date, balance)
    balance = sumAmounts([balance, -sumAmounts(posted.get(date)!)])
  }

  balance = currentBalance
  for (const date of [...pending.keys()].sort()) {
    balance = sumAmounts([balance, sumAmounts(pending.get(date)!)])
    closes.set(date, balance)
  }

  const balances = [...closes].map(([date, balance]) => ({ date, balance })).sort((a, b) => a.date.localeCompare(b.date))
  const points = period === 'allTime' ? balances : clipBalancesToPeriod(balances, {
    start: startDate, end: endDate, daily: period === 'month',
  })
  // Keep the historical trend line stable when pending dates extend the chart.
  const historyLength = points.filter(point => point.date <= today).length
  const span = Math.max(3, Math.min(Math.round(historyLength * 0.3), 20))
  const k = 2 / (span + 1)
  let ema = points[0]?.balance ?? 0
  return points.map((point, index) => {
    if (index) ema += k * (point.balance - ema)
    const projected = point.date > today || (point.date === today && pending.has(today))
    return { ...point, formattedDate: format(parseISO(point.date), 'MMM d'), smoothed: ema, projected }
  })
}
