// Recurring jobs run on UTC calendar dates. Both forecast readers use the
// same inclusive window, with the remaining count measured from its start.
export type Recurrence = {
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
  day_of_week?: number | null
  day_of_month?: number | null
  month?: number | null
  created_at: number
  last_processed_date?: string | null
  remaining_occurrences?: number | null
  end_date?: string | null
}

const DAY_MS = 86_400_000

export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function utcDate(value: string) {
  return new Date(`${value}T00:00:00Z`)
}

export function addUtcDays(value: string, days: number) {
  return isoDate(new Date(utcDate(value).getTime() + days * DAY_MS))
}

export function endOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

export function recurringDates(schedule: Recurrence, startDate: string, endDate: string, maxOccurrences: number) {
  const dates: string[] = []
  const start = utcDate(startDate)
  const end = utcDate(schedule.end_date && schedule.end_date < endDate ? schedule.end_date : endDate)
  const created = new Date(schedule.created_at)
  const createdDate = new Date(Date.UTC(created.getUTCFullYear(), created.getUTCMonth(), created.getUTCDate()))
  const nextUnprocessedDate = schedule.last_processed_date ? utcDate(addUtcDays(schedule.last_processed_date, 1)) : createdDate
  let cursor = new Date(Math.max(start.getTime(), createdDate.getTime(), nextUnprocessedDate.getTime()))
  const remaining = schedule.remaining_occurrences == null ? maxOccurrences : Math.min(schedule.remaining_occurrences, maxOccurrences)

  while (cursor <= end && dates.length < remaining) {
    const day = cursor.getUTCDay()
    const dayOfMonth = cursor.getUTCDate()
    const lastDay = endOfMonth(cursor.getUTCFullYear(), cursor.getUTCMonth())
    const targetDay = Math.min(schedule.day_of_month || 1, lastDay)
    const matches = schedule.frequency === 'daily'
      || (schedule.frequency === 'weekly' && day === schedule.day_of_week)
      || (schedule.frequency === 'monthly' && dayOfMonth === targetDay)
      || (schedule.frequency === 'yearly' && cursor.getUTCMonth() === (schedule.month ?? created.getUTCMonth()) && dayOfMonth === targetDay)
    const value = isoDate(cursor)
    if (matches) dates.push(value)
    cursor = new Date(cursor.getTime() + DAY_MS)
  }
  return dates
}
