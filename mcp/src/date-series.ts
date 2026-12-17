import { endOfMonth, isoDate, utcDate } from '../../shared/recurring-dates'
export { addUtcDays, isoDate, recurringDates, utcDate } from '../../shared/recurring-dates'

const DAY_MS = 86_400_000

export function daysBetween(startDate: string, endDate: string) {
  return Math.floor((utcDate(endDate).getTime() - utcDate(startDate).getTime()) / DAY_MS) + 1
}

export function periodEndDates(startDate: string, endDate: string, interval: 'day' | 'week' | 'month', maxPoints = 400) {
  const points: string[] = []
  let cursor = utcDate(startDate)
  const end = utcDate(endDate)
  while (cursor <= end) {
    let point = new Date(cursor)
    if (interval === 'week') point = new Date(Math.min(end.getTime(), cursor.getTime() + 6 * DAY_MS))
    if (interval === 'month') point = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), endOfMonth(cursor.getUTCFullYear(), cursor.getUTCMonth())))
    if (point > end) point = new Date(end)
    points.push(isoDate(point))
    if (points.length > maxPoints) throw new Error(`interval produces more than ${maxPoints} chart points; use a larger interval or shorter date range`)
    if (interval === 'day') cursor = new Date(cursor.getTime() + DAY_MS)
    if (interval === 'week') cursor = new Date(cursor.getTime() + 7 * DAY_MS)
    if (interval === 'month') cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
  }
  return points
}
