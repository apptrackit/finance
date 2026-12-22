import { endOfMonth, format, parseISO, subMonths, subYears } from 'date-fns'
import { sumAmounts } from '../../lib/amount'
import { isUpcomingProjectionTransaction } from '../../lib/transaction-review'
import type { Account, Category, TimePeriod, Transaction } from './types'

export type Direction = 'income' | 'expense'
export type Metric = Direction | 'net'
export type ReviewEntry = { tx: Transaction; account: Account; value: number; category?: Category }
type Window = { start: string; end: string; label: string }
export type Activity = { entries: ReviewEntry[]; value: number }
export type ReviewRow = {
  id: string; name: string; icon: string; metric: Metric
  current: Activity; previous?: Activity
}
type Input = {
  accounts: Account[]; categories: Category[]; selected: Transaction[]; history: Transaction[]
  period: TimePeriod; startDate: string; endDate: string; today: string
  projected: boolean; comparisonReady: boolean
  convert: (amount: number, account: string) => number
}

function windowLabel(start: string, end: string, period: TimePeriod): Window {
  const first = parseISO(start)
  const last = parseISO(end)
  let label = 'All time'
  if (period === 'month') label = format(first, 'MMM d') + (end === start ? '' : '–' + last.getDate()) + format(last, ', yyyy')
  if (period === 'year') label = start.endsWith('-01-01') && end.endsWith('-12-31')
    ? format(first, 'yyyy') : format(first, 'MMM d') + ' – ' + format(last, 'MMM d, yyyy')
  return { start, end, label }
}

const isPosted = (tx: Transaction) => !tx.status || tx.status === 'posted'

function activity(entries: ReviewEntry[], metric: Metric): Activity {
  const sum = sumAmounts(entries.map(item => item.value))
  return { entries, value: metric === 'expense' ? Math.abs(sum) : sum }
}

export function buildReview(input: Input) {
  const { period, today, startDate, endDate, projected } = input
  const accounts = new Map(input.accounts.filter(a => a.type !== 'investment').map(a => [a.id, a]))
  const categories = new Map(input.categories.map(c => [c.id, c]))
  const elapsed = startDate <= today && today < endDate && !projected
  const current = windowLabel(startDate, elapsed ? today : endDate, period)
  let previous: Window | undefined
  if (period !== 'allTime' && !projected && startDate <= today && input.comparisonReady) {
    const shift = period === 'month' ? subMonths : subYears
    const start = format(shift(parseISO(startDate), 1), 'yyyy-MM-dd')
    // Compare elapsed dates like for like, but include the entire final month
    // of a completed window, even when February has a different length.
    const shiftedEnd = shift(parseISO(elapsed ? today : endDate), 1)
    const end = format(elapsed ? shiftedEnd : endOfMonth(shiftedEnd), 'yyyy-MM-dd')
    if (input.history.some(tx => accounts.has(tx.account_id) && isPosted(tx) && tx.date <= start)) {
      previous = windowLabel(start, end, period)
    }
  }

  function movements(rows: Transaction[], range?: Window) {
    const entries: ReviewEntry[] = []
    for (const tx of rows) {
      if (tx.linked_transaction_id || !tx.amount) continue
      if (range && (tx.date < range.start || tx.date > range.end)) continue
      if (!isPosted(tx) && !(projected && tx.status === 'pending' && isUpcomingProjectionTransaction(tx))) continue
      const account = accounts.get(tx.account_id)
      if (!account) continue
      entries.push({ tx, account, value: input.convert(tx.amount, tx.account_id), category: categories.get(tx.category_id ?? '') })
    }
    return entries
  }

  const selected = movements(input.selected, period === 'allTime' ? undefined : current)
  const baseline = previous && movements(input.history, previous)
  function row(id: string, name: string, icon: string, metric: Metric, entries: ReviewEntry[], prior?: ReviewEntry[]): ReviewRow {
    return { id, name, icon, metric, current: activity(entries, metric), previous: prior && activity(prior, metric) }
  }
  function direction(metric: Direction) {
    const matches = (entry: ReviewEntry) => metric === 'expense' ? entry.value < 0 : entry.value > 0
    const entries = selected.filter(matches)
    const prior = baseline?.filter(matches)
    const groups = new Map<string, { current: ReviewEntry[]; previous: ReviewEntry[] }>()
    function collect(items: ReviewEntry[], key: 'current' | 'previous') {
      for (const entry of items) {
        const id = entry.tx.category_id ?? ''
        if (!groups.has(id)) groups.set(id, { current: [], previous: [] })
        groups.get(id)![key].push(entry)
      }
    }
    collect(entries, 'current')
    if (prior) collect(prior, 'previous')
    const total = row(metric, metric === 'expense' ? 'Expenses' : 'Income', '', metric, entries, prior)
    const rows = [...groups].map(([id, items]) => {
      const category = categories.get(id)
      return row(id, category?.name || 'Uncategorized', category?.icon || '', metric, items.current, prior && items.previous)
    }).sort((a, b) => b.current.value - a.current.value || a.name.localeCompare(b.name))
    const distribution = rows.filter(r => r.current.value > 0).map(r => ({
      name: r.name, icon: r.icon, value: r.current.value, percentage: 100 * r.current.value / total.current.value,
    }))
    return { total, rows, distribution }
  }
  return {
    period, projected, current, previous, income: direction('income'), expense: direction('expense'),
    net: row('net', 'Net flow', '', 'net', selected, baseline),
  }
}

export type PeriodReview = ReturnType<typeof buildReview>

// The plot and its entry list share one-based calendar slots, with zero reserved for the origin.
export function reviewBuckets(activity: Activity, range: Window, period: TimePeriod) {
  if (period === 'allTime') return []
  const index = (date: string) => period === 'month' ? Number(date.slice(8, 10))
    : Number(date.slice(5, 7)) - Number(range.start.slice(5, 7)) + 1
  const buckets = Array.from({ length: index(range.end) + 1 }, (): ReviewEntry[] => [])
  for (const entry of activity.entries) buckets[index(entry.tx.date)].push(entry)
  return buckets
}

export function cumulative(activity: Activity, range: Window, period: TimePeriod) {
  const buckets = reviewBuckets(activity, range, period)
  if (!buckets.length) return []
  const points = [0]
  for (let i = 1; i < buckets.length; i++) points.push(sumAmounts([points[i - 1], ...buckets[i].map(entry => entry.value)]))
  return points
}
