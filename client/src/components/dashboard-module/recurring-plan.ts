import { addUtcDays, isoDate, recurringDates, utcDate, type Recurrence } from '../../../../shared/recurring-dates'
import type { Account } from '../../hooks/useFinanceData'
import { sumAmounts } from '../../lib/amount'

export type PlannerAccount = Pick<Account, 'id' | 'name' | 'balance' | 'currency' | 'type' | 'is_locked' | 'archived_at'>
export type RecurringSchedule = Recurrence & {
  id: string
  type: 'transaction' | 'transfer'
  account_id: string
  to_account_id?: string | null
  category_id?: string | null
  amount: number
  amount_to?: number | null
  description?: string | null
  is_active: boolean | number
}

export type PlannedSchedule = {
  schedule: RecurringSchedule
  account?: PlannerAccount
  destination?: PlannerAccount
  status: 'Active' | 'Paused' | 'Ended' | 'Account locked' | 'Account unavailable'
  next?: string
}

export type PlanDay = {
  date: string
  events: PlannedSchedule[]
}

export type BalancePoint = { date: string; balance: number }

export type AccountPlan = {
  account: PlannerAccount
  opening: number
  points: BalancePoint[]
  lowest: BalancePoint
  firstNegative?: BalancePoint
  payments: number
}

// The default is exactly 30 UTC dates. A calendar month never includes
// historical dates because a schedule is not evidence of a past posting.
export function planRange(firstRun: string, month: number | null) {
  if (month === null) return { start: firstRun, end: addUtcDays(firstRun, 29) }
  const now = utcDate(firstRun)
  const boundary = (offset: number, day: number) => isoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day)))
  return { start: month === 0 ? firstRun : boundary(month, 1), end: boundary(month + 1, 0) }
}

export function outgoing(schedule: RecurringSchedule) {
  return schedule.type === 'transfer' ? -Math.abs(schedule.amount) : schedule.amount
}

export function incoming(schedule: RecurringSchedule) {
  return Math.abs(schedule.amount_to ?? schedule.amount)
}

function scheduleStatus(schedule: RecurringSchedule, account?: PlannerAccount, destination?: PlannerAccount): PlannedSchedule['status'] {
  if (schedule.remaining_occurrences === 0) return 'Ended'
  if (!schedule.is_active) return 'Paused'
  if (!account || (schedule.type === 'transfer' && (!destination || destination.id === account.id))) return 'Account unavailable'
  if (account.is_locked || destination?.is_locked) return 'Account locked'
  return 'Active'
}

export function recurringPlan(schedules: RecurringSchedule[], accounts: PlannerAccount[], firstRun: string, month: number | null) {
  const { start, end } = planRange(firstRun, month)
  const cash = accounts.filter(account => account.type === 'cash' && account.archived_at == null)
  const byId = new Map(cash.map(account => [account.id, account]))
  const days = new Map<string, PlanDay>()
  for (let date = start; date <= end; date = addUtcDays(date, 1)) days.set(date, { date, events: [] })

  const totals = new Map<string, { income: number; expenses: number }>()
  const deltas = new Map<string, Map<string, number[]>>()
  function record(id: string, date: string, amount: number) {
    const ledger = deltas.get(id) ?? new Map<string, number[]>()
    const amounts = ledger.get(date) ?? []
    amounts.push(amount)
    ledger.set(date, amounts)
    deltas.set(id, ledger)
  }

  const horizon = 1 + (utcDate(end).getTime() - utcDate(firstRun).getTime()) / 86_400_000
  const nextYear = addUtcDays(firstRun, 366)
  const rows = schedules.map((schedule): PlannedSchedule => {
    const account = byId.get(schedule.account_id)
    const destination = schedule.type === 'transfer' && schedule.to_account_id ? byId.get(schedule.to_account_id) : undefined
    const status = schedule.end_date && schedule.end_date < firstRun ? 'Ended' : scheduleStatus(schedule, account, destination)
    const row: PlannedSchedule = { schedule, account, destination, status }
    if (status !== 'Active' || !account) return row

    // Always count from firstRun. Intervening dates consume occurrences and
    // change the opening balance, even when viewing a month further ahead.
    const dates = recurringDates(schedule, firstRun, end, horizon)
    row.next = dates[0] ?? recurringDates(schedule, firstRun, nextYear, 1)[0]
    if (!row.next) row.status = 'Ended'
    for (const date of dates) {
      record(account.id, date, outgoing(schedule))
      if (destination) record(destination.id, date, incoming(schedule))
      if (date < start) continue
      days.get(date)!.events.push(row)
      if (destination) continue
      const total = totals.get(account.currency) ?? { income: 0, expenses: 0 }
      const key = schedule.amount < 0 ? 'expenses' : 'income'
      total[key] = sumAmounts([total[key], schedule.amount])
      totals.set(account.currency, total)
    }
    return row
  })

  const calendar = [...days.values()]
  const balances = cash.flatMap((account): AccountPlan[] => {
    const ledger = deltas.get(account.id)
    if (!ledger) return []
    const before = [...ledger].flatMap(([date, amounts]) => date < start ? amounts : [])
    const opening = sumAmounts([account.balance, ...before])
    let balance = opening
    let payments = 0
    const points = calendar.map(({ date }) => {
      const amounts = ledger.get(date) ?? []
      payments += amounts.length
      if (amounts.length) balance = sumAmounts([balance, ...amounts])
      return { date, balance }
    })
    if (!payments) return []
    const lowest = points.reduce((low, point) => point.balance < low.balance ? point : low)
    return [{ account, opening, points, lowest, firstNegative: points.find(point => point.balance < 0), payments }]
  })

  return { start, end, rows, calendar, balances, totals }
}

export type RecurringPlan = ReturnType<typeof recurringPlan>
