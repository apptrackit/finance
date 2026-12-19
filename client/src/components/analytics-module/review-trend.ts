import { addDays, addMonths, endOfMonth, parseISO } from 'date-fns'
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight } from 'lucide-react'
import { formatReportAmount } from '../../lib/amount'
import { cumulative, type PeriodReview, type ReviewRow } from './period-review'

export const metricIcons = { income: ArrowDownLeft, expense: ArrowUpRight, net: ArrowRightLeft }

export function summaryTone(row: ReviewRow, hidden: boolean) {
  if (row.metric !== 'net') return row.metric
  if (hidden || formatReportAmount(row.current.value) === '0') return 'neutral'
  return row.current.value > 0 ? 'income' : 'expense'
}

export type ReviewTrend = { current: number[]; previous: number[]; last: number; min: number; max: number }
export type TrendSelection = { index: number; pinned: boolean } | null

// The final yearly point can be partway through a month, even on leap day.
export function pointDate(range: PeriodReview['current'], yearly: boolean, index: number, last: number) {
  if (index === last) return parseISO(range.end)
  const start = parseISO(range.start)
  return yearly ? endOfMonth(addMonths(start, index - 1)) : addDays(start, index - 1)
}

// Keep both plots on the same calendar slots. A shorter month ends early.
export function reviewTrend(review: PeriodReview, row: ReviewRow): ReviewTrend | null {
  const current = cumulative(row.current, review.current, review.period)
  const previous = review.previous && row.previous ? cumulative(row.previous, review.previous, review.period) : []
  const last = Math.max(current.length, previous.length) - 1
  if (last < 1) return null
  const max = Math.max(...current, ...previous)
  const min = Math.min(...current, ...previous)
  if (max === min) return null
  return { current, previous, last, min, max }
}

export function stepPath(points: number[], x: (index: number) => number, y: (value: number) => number) {
  return points.map((value, i) => i === 0 ? `M${x(i)} ${y(value)}` : `H${x(i)}V${y(value)}`).join('')
}
