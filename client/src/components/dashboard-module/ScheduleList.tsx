import { useState } from 'react'
import { PaymentHistory } from './PaymentHistory'
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Loader2, Pause, Pencil, Play, Search, Trash2 } from 'lucide-react'
import type { Category } from '../../hooks/useFinanceData'
import { formatStoredCashAmount } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { Button } from '../common/button'
import { Card } from '../common/card'
import { Input } from '../common/input'
import { Select } from '../common/select'
import { incoming, outgoing, type PlannedSchedule, type RecurringSchedule } from './recurring-plan'

const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const longFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })
export const dayLabel = (date: string, year = false) => (year ? longFormat : dateFormat).format(new Date(date))

export function money(value: number, currency: string | undefined, hidden: boolean, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  return `${hidden ? '••••••' : sign + formatStoredCashAmount(Math.abs(value))} ${currency ?? ''}`.trim()
}

export const titleOf = ({ schedule }: PlannedSchedule, categories: Category[]) =>
  schedule.description || (schedule.type === 'transfer' ? 'Transfer' :
    categories.find(c => c.id === schedule.category_id)?.name || (schedule.amount > 0 ? 'Income' : 'Expense'))

export function ScheduleInfo({ row, categories, hidden }: { row: PlannedSchedule; categories: Category[]; hidden: boolean }) {
  const { schedule, account, destination } = row
  const transfer = schedule.type === 'transfer'
  const income = schedule.amount > 0
  const Icon = transfer ? ArrowRightLeft : income ? ArrowDownLeft : ArrowUpRight
  const category = categories.find(c => c.id === schedule.category_id)
  const subtitle = transfer ? `${account?.name ?? 'Unknown'} → ${destination?.name ?? 'Unknown'}` :
    [account?.name ?? 'Unknown', schedule.description && category?.name].filter(Boolean).join(' · ')
  return <>
    <span className={cn('hidden size-9 shrink-0 items-center justify-center rounded-full min-[370px]:flex',
      transfer ? 'bg-primary/10 text-primary' : income ? 'bg-success/10 text-success' : 'bg-secondary text-muted-foreground')}>
      <Icon aria-hidden className="size-[17px]" />
    </span>
    <span className="min-w-0 flex-1 text-left">
      <span className="block truncate text-sm font-medium">{titleOf(row, categories)}</span>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>
      {transfer && account && destination && account.currency !== destination.currency && schedule.amount_to == null &&
        <span className="block text-xs text-destructive">No received amount saved. Both accounts use the same numeric amount.</span>}
    </span>
    <span className="max-w-[46%] text-right text-[13px] font-medium tabular-nums [overflow-wrap:anywhere] sm:text-sm">
      <span className={cn(!hidden && income && !transfer && 'text-success')}>{(row.payment || schedule.estimate_method) && <span title="Estimate">≈ </span>}{money(row.payment?.amount ?? outgoing(schedule), account?.currency, hidden, true)}</span>
      {(row.payment || schedule.estimate_method) && <span className="block text-xs font-normal text-muted-foreground">{row.payment ? 'Upcoming' : 'Estimate'}</span>}
      {transfer && <span className="block text-xs font-normal text-muted-foreground">{money(incoming(schedule), destination?.currency, hidden, true)}</span>}
    </span>
  </>
}

function cadence(schedule: RecurringSchedule) {
  const options = { timeZone: 'UTC' }
  switch (schedule.frequency) {
    case 'daily': return 'Daily'
    case 'weekly': return `Weekly · ${new Date(Date.UTC(2023, 0, 1 + (schedule.day_of_week ?? 0))).toLocaleDateString('en', { ...options, weekday: 'long' })}`
    case 'monthly': return `Monthly · day ${schedule.day_of_month}`
    case 'yearly': {
      const month = schedule.month ?? new Date(schedule.created_at).getUTCMonth()
      return `Yearly · ${new Date(Date.UTC(2024, month, 1)).toLocaleDateString('en', { ...options, month: 'short' })} ${schedule.day_of_month}`
    }
  }
}

export function ScheduleList({ rows, categories, hidden, disabled, busy, onEdit, onChange }: {
  rows: PlannedSchedule[]
  categories: Category[]
  hidden: boolean
  disabled: boolean
  busy?: string
  onEdit: (schedule: RecurringSchedule) => void
  onChange: (schedule: RecurringSchedule, action: 'toggle' | 'delete') => void
}) {
  const [history, setHistory] = useState<PlannedSchedule>()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const visible = rows.filter(row => {
    const { schedule, status, account, destination } = row
    if (filter === 'active' && status !== 'Active') return false
    if (filter === 'inactive' && status === 'Active') return false
    const text = [titleOf(row, categories), account?.name, destination?.name, account?.currency, destination?.currency,
      categories.find(cat => cat.id === schedule.category_id)?.name, schedule.type, cadence(schedule), status].join(' ')
    return text.toLowerCase().includes(query.trim().toLowerCase())
  }).sort((a, b) => (a.next ?? 'z').localeCompare(b.next ?? 'z') || titleOf(a, categories).localeCompare(titleOf(b, categories)))

  return <Card className="overflow-hidden">
    <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
      <div className="relative min-w-40 flex-1">
        <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
        <Input type="search" aria-label="Search schedules" value={query} onChange={event => setQuery(event.target.value)}
          className="pl-9" placeholder="Search…" />
      </div>
      <Select aria-label="Schedule status" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All schedules</option>
        <option value="active">Active</option>
        <option value="inactive">Not running</option>
      </Select>
    </div>
    {!visible.length && <p className="p-8 text-center text-sm text-muted-foreground">No schedules match these filters.</p>}
    {history && <PaymentHistory schedule={history.schedule} currency={history.account?.currency} hidden={hidden}
      title={titleOf(history, categories)} onClose={() => setHistory(undefined)} />}
    <ul className="divide-y">
      {visible.map(row => {
        const { schedule, status, next } = row
        const title = titleOf(row, categories)
        const toggle = schedule.is_active ? 'Pause' : 'Resume'
        const Toggle = busy === schedule.id ? Loader2 : schedule.is_active ? Pause : Play
        return <li key={schedule.id} className="grid items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-5 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(11rem,23%)_auto]">
          <button type="button" disabled={disabled} onClick={() => onEdit(schedule)}
            className="flex min-w-0 items-center gap-3 text-left hover:text-primary" aria-label={`Edit ${title}`}>
            <ScheduleInfo row={row} categories={categories} hidden={hidden} />
          </button>
          <div className="col-start-1 row-start-2 pr-[7.5rem] text-xs leading-5 min-[900px]:pr-0 text-muted-foreground min-[900px]:col-start-2 min-[900px]:row-start-1">
            <p className={cn('font-medium text-foreground', status.startsWith('Account') && 'text-destructive')}>
              {next ? `${status === 'Active' ? 'Next' : status + ' · Queued'} ${dayLabel(next, true)}` : status}
            </p>
            {cadence(schedule)}
            {schedule.remaining_occurrences != null && ` · ${schedule.remaining_occurrences} left`}
            {schedule.end_date && ` · Until ${dayLabel(schedule.end_date, true)}`}
            {schedule.estimate_method && <button type="button" className="block py-1 font-medium text-primary hover:underline"
              aria-label={'Payment history for ' + title} onClick={() => setHistory(row)}>Payment history</button>}
          </div>
          <div className="col-start-1 row-start-2 flex items-center justify-end justify-self-end min-[900px]:col-start-3 min-[900px]:row-start-1">
            <Button type="button" variant="ghost" size="icon" aria-label={`${toggle} ${title}`} title={toggle}
              disabled={disabled || (!schedule.is_active && status === 'Ended')} onClick={() => onChange(schedule, 'toggle')}>
              <Toggle className={cn('size-4', busy === schedule.id && 'animate-spin')} />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Edit schedule for ${title}`} title="Edit"
              disabled={disabled} onClick={() => onEdit(schedule)}>
              <Pencil className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" title="Delete"
              aria-label={`Delete ${title}`} disabled={disabled} onClick={() => onChange(schedule, 'delete')}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        </li>
      })}
    </ul>
  </Card>
}
