import { format, parseISO } from 'date-fns'
import { sumAmounts } from '../../lib/amount'
import type { IncomeExpensesTrendResolution, IncomeExpensesTrendResolutionOption } from './IncomeExpensesTrendChart'
import type { ReviewEntry } from './period-review'
import type { TimePeriod } from './types'

type FlowTrendInput = {
  period: TimePeriod
  resolution: IncomeExpensesTrendResolution
  today: string
  startDate: string
  endDate: string
  entries: ReviewEntry[]
  incomeCategory: string
  expenseCategory: string
}

type Bucket = {
  key: string
  label: string
  tooltipLabel: string
  income: number[]
  expenses: number[]
  categoryIncome: number[]
  categoryExpenses: number[]
}

function bucket(key: string, label: string, tooltipLabel = label): Bucket {
  return { key, label, tooltipLabel, income: [], expenses: [], categoryIncome: [], categoryExpenses: [] }
}

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1
}

function calendar({ period, resolution, startDate, endDate, today, entries }: FlowTrendInput) {
  const buckets: Bucket[] = []
  const options: IncomeExpensesTrendResolutionOption[] = []
  if (period === 'month') {
    // The first and last Monday–Sunday weeks may be partial.
    const offset = (parseISO(startDate).getDay() + 6) % 7
    const last = Number(endDate.slice(-2))
    const indexOf = (date: string) => Math.floor((Number(date.slice(-2)) - 1 + offset) / 7)
    for (let first = 1; first <= last;) {
      const end = Math.min(last, first === 1 ? 7 - offset : first + 6)
      const label = first === end ? String(first) : `${first}–${end}`
      const key = startDate.slice(0, 8) + String(first).padStart(2, '0')
      buckets.push(bucket(key, label, `${format(parseISO(startDate), 'MMM')} ${label}`))
      first = end + 1
    }
    return { buckets, options, indexOf }
  }

  if (period === 'allTime') {
    startDate = entries.reduce((first, { tx }) => tx.date < first ? tx.date : first, entries[0].tx.date)
    endDate = entries.reduce((last, { tx }) => tx.date > last ? tx.date : last, today)
  }
  const first = monthIndex(startDate)
  const last = monthIndex(endDate)
  const years = Math.floor(last / 12) - Math.floor(first / 12) + 1
  const quarters = Math.floor(last / 3) - Math.floor(first / 3) + 1
  // Bound the default All Time view to twelve bars without losing older years.
  const defaultStep = last - first < 12 ? 1 : quarters <= 12 ? 3 : 12 * Math.ceil(years / 12)
  if (defaultStep === 1) options.push({ value: 'default', label: 'Months' })
  options.push({ value: defaultStep === 3 ? 'default' : 'quarter', label: 'Quarters' })
  if (period === 'allTime') {
    options.push({ value: defaultStep === 12 ? 'default' : 'year', label: 'Years' })
    if (defaultStep > 12) options.push({ value: 'default', label: `${defaultStep / 12}-year groups` })
  }

  const step = resolution === 'quarter' ? 3 : resolution === 'year' ? 12 : defaultStep
  const start = first - first % Math.min(step, 12)
  for (let index = start; index <= last; index += step) {
    const year = Math.floor(index / 12)
    const month = index % 12
    if (step === 1) {
      const date = new Date(year, month, 1)
      buckets.push(bucket(format(date, 'yyyy-MM'), format(date, years > 1 ? 'MMM yy' : 'MMM'), format(date, 'MMMM yyyy')))
    } else if (step === 3) {
      const quarter = month / 3 + 1
      buckets.push(bucket(`${year}-Q${quarter}`, `Q${quarter} ${year}`))
    } else {
      const end = Math.min(Math.floor(last / 12), year + step / 12 - 1)
      buckets.push(bucket(String(year), end === year ? String(year) : `${year}–${end}`))
    }
  }
  return { buckets, options, indexOf: (date: string) => Math.floor((monthIndex(date) - start) / step) }
}

// All three charts share one calendar and the review's converted amounts.
// Category filters narrow only their own bar series.
export function buildFlowTrends(input: FlowTrendInput) {
  if (!input.entries.length) return {
    incomeChartData: [], expensesChartData: [], incomeExpensesTrendData: [], incomeExpensesTrendResolutionOptions: [],
  }
  const { buckets, options, indexOf } = calendar(input)
  for (const { tx, value: amount } of input.entries) {
    const point = buckets[indexOf(tx.date)]
    if (amount > 0) {
      point.income.push(amount)
      if (input.incomeCategory === tx.category_id) point.categoryIncome.push(amount)
    } else {
      point.expenses.push(-amount)
      if (input.expenseCategory === tx.category_id) point.categoryExpenses.push(-amount)
    }
  }
  const incomeExpensesTrendData = buckets.map(({ key, label, tooltipLabel, income, expenses }) => {
    const received = sumAmounts(income)
    const spent = sumAmounts(expenses)
    return { key, label, tooltipLabel, income: received, expenses: spent, netIncome: sumAmounts([received, -spent]) }
  })
  return {
    incomeChartData: incomeExpensesTrendData.map(({ key, label, income }, index) => ({
      key, label, amount: input.incomeCategory === 'all' ? income : sumAmounts(buckets[index].categoryIncome),
    })),
    expensesChartData: incomeExpensesTrendData.map(({ key, label, expenses }, index) => ({
      key, label, amount: input.expenseCategory === 'all' ? expenses : sumAmounts(buckets[index].categoryExpenses),
    })),
    incomeExpensesTrendData,
    incomeExpensesTrendResolutionOptions: options,
  }
}
