import { memo, useState } from 'react'
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, CirclePause, LockKeyhole, Pencil } from 'lucide-react'
import { utcDate } from '../../../../shared/recurring-dates'
import type { Category } from '../../hooks/useFinanceData'
import { cn } from '../../lib/utils'
import { Button } from '../common/button'
import { Card } from '../common/card'
import { Modal } from '../common/modal'
import { Select } from '../common/select'
import { RecurringBalance } from './RecurringBalance'
import { dayLabel, money, ScheduleInfo, titleOf } from './ScheduleList'
import { planRange, type AccountPlan, type PlanDay, type RecurringPlan, type RecurringSchedule } from './recurring-plan'

const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const weekLabel = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })
const dots = { Expense: 'bg-[var(--split-line-5)]', Income: 'bg-success', Transfer: 'bg-primary' }

type Actions = {
  categories: Category[]
  hidden: boolean
  disabled: boolean
  onEdit: (schedule: RecurringSchedule) => void
}

function Calendar({ plan, firstRun, month, active, account, onMonth, onDay }: {
  account?: AccountPlan
  plan: RecurringPlan
  firstRun: string
  month: number | null
  active: number | null
  onMonth: (month: number | null) => void
  onDay: (date: string) => void
}) {
  const offset = (utcDate(plan.start).getUTCDay() + 6) % 7
  return <Card className="flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-5">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{dayLabel(plan.start)} – {dayLabel(plan.end)}</h2>
      <Select aria-label="Planning period" value={month ?? 'rolling'} className="h-9 bg-secondary/60 text-[13px] font-medium"
        onChange={event => onMonth(event.target.value === 'rolling' ? null : Number(event.target.value))}>
        <option value="rolling">Next 30 days</option>
        {Array.from({ length: 13 }, (_, i) =>
          <option value={i} key={i}>{monthLabel.format(utcDate(planRange(firstRun, i).start))}</option>)}
      </Select>
    </div>
    <div className="grid grow grid-cols-7 content-center items-center gap-x-0.5 gap-y-1">
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day =>
        <div key={day} className="pb-1 text-center text-xs font-medium text-muted-foreground">{day}</div>)}
      {plan.calendar.map(({ date, events }, index) => {
        const deficit = account && account.points[index].balance < 0
        const types = new Set(events.map(({ schedule }) => schedule.type === 'transfer' ? 'Transfer' : schedule.amount > 0 ? 'Income' : 'Expense'))
        return <button type="button" key={date} style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
          aria-label={`${dayLabel(date, true)}, ${events.length} scheduled${events.length ? ' · ' + [...types].join(', ') : ''}${deficit ? ` · ${account.account.name} below zero` : ''}`}
          title={deficit ? `${account.account.name} below zero` : undefined}
          onClick={() => onDay(date)}
          className={cn('mx-auto flex h-10 w-full max-w-11 flex-col items-center justify-center gap-1 rounded-xl text-sm tabular-nums hover:bg-secondary',
            !events.length && 'text-muted-foreground', date === firstRun && 'font-semibold',
            deficit && 'rounded-lg bg-destructive/10 text-foreground',
            active === index && 'bg-secondary text-foreground ring-1 ring-primary')}>
          <span className={cn(index > 0 && date.endsWith('-01') && 'text-xs font-semibold')}>{index > 0 && date.endsWith('-01') ? dayLabel(date) : Number(date.slice(-2))}</span>
          <span className="flex h-1.5 items-center gap-0.5">
            {[...types].map(type => <span key={type} className={cn('size-1.5 rounded-full', dots[type])} />)}
          </span>
        </button>
      })}
    </div>
    <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t pt-4 text-xs text-muted-foreground">
      {Object.entries(dots).map(([label, color]) => <span key={label} className="flex items-center gap-1.5">
        <span className={cn('size-1.5 rounded-full', color)} />{label}
      </span>)}
    </div>
    {account?.firstNegative && <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
      <span className="size-2.5 shrink-0 rounded-sm bg-destructive/15 ring-1 ring-destructive/30" />
      <span className="truncate">{account.account.name} below zero</span>
    </p>}
  </Card>
}

function Shortfall({ item, index, plan, categories, onDay }: {
  item: AccountPlan
  index: number
  plan: RecurringPlan
  categories: Category[]
  onDay: (date: string) => void
}) {
  const { points, account } = item
  let start = index, end = index
  while (start > 0 && points[start - 1].balance < 0) start--
  while (end + 1 < points.length && points[end + 1].balance < 0) end++
  const days = end - start + 1
  const lowest = points.slice(start, end + 1).reduce((a, b) => a.balance <= b.balance ? a : b)
  const milestones = [{ label: 'Below zero', point: points[start] }]
  if (lowest !== points[start]) milestones.push({ label: 'Lowest close', point: lowest })
  if (points[end + 1]) milestones.push({ label: 'Recovered', point: points[end + 1] })

  return <section className="mt-5">
    <h3 className="mb-1 text-[13px] font-medium [overflow-wrap:anywhere]">{account.name} · {days} {days === 1 ? 'day' : 'days'} below zero</h3>
    {milestones.map(({ label, point }) => {
      const events = plan.calendar[points.indexOf(point)].events.filter(row => row.account?.id === account.id || row.destination?.id === account.id)
      return <button type="button" key={point.date} disabled={points[index] === point} onClick={() => onDay(point.date)}
        className="flex w-full items-center gap-3 border-b py-2.5 text-left text-xs last:border-0 enabled:hover:text-primary">
        <span className="w-11 shrink-0 text-muted-foreground">{dayLabel(point.date)}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{label}</span>
          {events.length > 0 && <span className="block truncate text-muted-foreground">{events.map(row => titleOf(row, categories)).join(', ')}</span>}
        </span>
        <span className="max-w-[42%] text-right text-[13px] font-medium tabular-nums [overflow-wrap:anywhere]">{money(point.balance, account.currency, false)}</span>
        <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground', points[index] === point && 'invisible')} />
      </button>
    })}
    {!points[end + 1] && <p className="text-xs text-muted-foreground">Still below zero at the end of this period.</p>}
  </section>
}

function DayDetails({ plan, index, onClose, onDay, categories, hidden, disabled, onEdit }: Actions & {
  plan: RecurringPlan
  index: number
  onClose: () => void
  onDay: (date: string) => void
}) {
  const { date, events } = plan.calendar[index]
  return <Modal isOpen title={dayLabel(date, true)} onClose={onClose} className="sm:max-w-[480px]" contentClassName="pt-3 sm:pt-3">
    <div className="mb-3 flex items-center justify-between">
      <Button variant="outline" size="icon" aria-label="Previous day" disabled={!index} onClick={() => onDay(plan.calendar[index - 1].date)}><ChevronLeft className="size-4" /></Button>
      <h3 className="text-sm font-medium">{events.length} scheduled {events.length === 1 ? 'payment' : 'payments'}</h3>
      <Button variant="outline" size="icon" aria-label="Next day" disabled={index === plan.calendar.length - 1}
        onClick={() => onDay(plan.calendar[index + 1].date)}><ChevronRight className="size-4" /></Button>
    </div>
    <div className="divide-y">
      {events.map(row => <button key={row.payment?.id ?? row.schedule.id} type="button" disabled={disabled}
        onClick={() => onEdit(row.schedule)} aria-label={`Edit ${titleOf(row, categories)}`}
        className="flex w-full items-center gap-3 py-3 hover:text-primary">
        <ScheduleInfo row={row} categories={categories} hidden={hidden} />
        <Pencil className="size-4 shrink-0 text-muted-foreground" />
      </button>)}
    </div>
    {events.some(row => row.payment) && <p className="text-xs text-muted-foreground">Edit the rule here. Change or skip an individual payment on Dashboard.</p>}
    {!!plan.balances.length && <div className="mt-3 space-y-3 rounded-xl bg-background p-4">
      <h3 className="text-xs font-medium text-muted-foreground">Opening → Closing balance</h3>
      {plan.balances.map(({ account, points, opening }) => {
        const close = points[index].balance
        return <div key={account.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px]">
          <span className="min-w-0 break-words font-medium">{account.name}</span>
          <span className="flex flex-wrap items-center gap-1.5 tabular-nums [overflow-wrap:anywhere]">
            <span className="text-muted-foreground">{money(points[index - 1]?.balance ?? opening, account.currency, hidden)}</span>
            <ArrowRight className="size-3 text-muted-foreground" />
            <strong className={cn('font-medium', !hidden && close < 0 && 'text-destructive')}>{money(close, account.currency, hidden)}</strong>
          </span>
        </div>
      })}
    </div>}
    {!hidden && plan.balances.filter(item => item.points[index].balance < 0).map(item =>
      <Shortfall key={item.account.id} item={item} index={index} plan={plan} categories={categories} onDay={onDay} />)}
  </Modal>
}

const Agenda = memo(function Agenda({ calendar, categories, hidden, onDay }: Pick<Actions, 'categories' | 'hidden'> & {
  calendar: PlanDay[]
  onDay: (date: string) => void
}) {
  const count = calendar.reduce((n, day) => n + day.events.length, 0)
  return <Card className="@container min-w-0 self-start overflow-hidden rounded-2xl max-[860px]:order-last">
    <div className="flex items-center justify-between gap-3 border-b px-4 py-4 sm:px-5">
      <h2 className="font-semibold">Upcoming payments</h2>
      <span className="text-xs text-muted-foreground">{count} scheduled</span>
    </div>
    <ul className="divide-y">
      {calendar.filter(day => day.events.length).map(({ date, events }) =>
        <li key={date}>
          <button type="button" onClick={() => onDay(date)} className="flex w-full items-center gap-3 px-4 py-3 hover:bg-secondary/40 @md:gap-5 @md:px-5">
            <span className="w-11 shrink-0 text-left @md:w-[52px]">
              <span className="block whitespace-nowrap text-[13px] font-medium">{dayLabel(date)}</span>
              <span className="block text-xs text-muted-foreground">{weekLabel.format(utcDate(date))}</span>
            </span>
            <span className="min-w-0 flex-1 space-y-3">
              {events.map(row => <span key={row.payment?.id ?? row.schedule.id} className="flex items-center gap-2 @md:gap-3">
                <ScheduleInfo row={row} categories={categories} hidden={hidden} />
              </span>)}
            </span>
            <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground @md:block" />
          </button>
        </li>)}
    </ul>
  </Card>
})

function PlanSummary({ plan, hidden, onDay, onManage }: {
  plan: RecurringPlan
  hidden: boolean
  onDay: (date: string) => void
  onManage: () => void
}) {
  const skipped = plan.rows.filter(row => row.status !== 'Active')
  const blocked = skipped.filter(row => row.status.startsWith('Account'))
  return <aside className="min-w-0 space-y-4 sm:space-y-5">
    {!!plan.balances.length && <Card className="rounded-2xl p-4 sm:p-5">
      <h2 className="mb-2 font-semibold">Lowest daily balances</h2>
      <div className="divide-y">
        {plan.balances.map(({ account, lowest, firstNegative }) =>
          <button type="button" key={account.id} onClick={() => onDay(lowest.date)} disabled={hidden}
            className="flex w-full items-center gap-2 py-3 text-left text-sm last:pb-0 enabled:hover:text-primary">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{account.name}</span>
              {!hidden && <span className="text-xs text-muted-foreground">{dayLabel(lowest.date)}</span>}
            </span>
            <span className={cn('max-w-[60%] text-right font-medium tabular-nums [overflow-wrap:anywhere]', !hidden && firstNegative && 'text-destructive')}>
              {money(lowest.balance, account.currency, hidden)}
            </span>
            {!hidden && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
          </button>)}
      </div>
    </Card>}
    {!!plan.totals.size && <Card className="rounded-2xl p-4 sm:p-5">
      <h2 className="font-semibold">Cash flow</h2>
      <p className="mt-1 text-xs text-muted-foreground">All accounts, excluding transfers</p>
      <div className="mt-2 divide-y">
        {[...plan.totals].map(([currency, total]) => <div key={currency} className="space-y-2 py-3 text-[13px] last:pb-0">
          {(['income', 'expenses'] as const).map(key =>
            <div className="flex justify-between gap-2" key={key}>
              <span className="text-muted-foreground">{key === 'income' ? 'Income' : 'Expenses'}</span>
              <span className={cn('text-right font-medium tabular-nums [overflow-wrap:anywhere]', key === 'income' && !hidden && total.income > 0 && 'text-success')}>
                {money(total[key], currency, hidden, true)}
              </span>
            </div>)}
        </div>)}
      </div>
    </Card>}

    <p className="px-1 text-xs leading-relaxed text-muted-foreground">The planner includes recurring schedules only. The next run is at midnight UTC.</p>
    {!!skipped.length && <button type="button" onClick={onManage} className="flex w-full items-center gap-2 px-1 text-left text-[13px] text-muted-foreground hover:text-foreground">
      {blocked.length ? <LockKeyhole className="size-4" /> : <CirclePause className="size-4" />}
      <span className="flex-1">{skipped.length} {skipped.length === 1 ? 'schedule' : 'schedules'} excluded
        {!!blocked.length && ` · ${blocked.length} blocked`}</span>
      <ChevronRight className="size-4" />
    </button>}
  </aside>
}

function priorityAccount(balances: AccountPlan[], hidden: boolean) {
  return [...balances].sort((a, b) => {
    if (!hidden) {
      const first = (a.firstNegative?.date ?? 'z').localeCompare(b.firstNegative?.date ?? 'z')
      if (first) return first
    }
    return b.payments - a.payments
  })[0]
}

export function RecurringPlanner({ plan, firstRun, month, onMonth, onManage, ...actions }: Actions & {
  plan: RecurringPlan
  firstRun: string
  month: number | null
  onMonth: (month: number | null) => void
  onManage: () => void
}) {
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState<string>()
  const [inspected, setInspected] = useState<number | null>(null)
  const { hidden, categories } = actions
  const selected = plan.balances.find(row => row.account.id === accountId) ?? priorityAccount(plan.balances, hidden)
  const index = plan.calendar.findIndex(day => day.date === date)
  const active = !hidden && inspected != null && plan.calendar[inspected] ? inspected : null
  return <>
    {plan.awaiting > 0 && <p className="text-sm text-muted-foreground">{plan.awaiting} awaiting confirmation on Dashboard · Excluded from future balances</p>}
    <div className="grid grid-cols-1 gap-4 sm:gap-5 min-[860px]:grid-cols-[minmax(0,1.8fr)_minmax(315px,1fr)]">
      {selected ? <RecurringBalance balances={plan.balances} selected={selected} hidden={hidden} active={active}
        onAccount={setAccountId} onInspect={setInspected} onDay={setDate} /> :
        <Card className="flex flex-col items-center justify-center gap-3 p-6 text-center">
          <CalendarDays className="size-7 text-muted-foreground" />
          <h2 className="font-semibold">No payments in this period</h2>
          <Button variant="outline" onClick={onManage}>View schedules</Button>
        </Card>}
      <Calendar plan={plan} firstRun={firstRun} month={month} active={active} account={hidden ? undefined : selected} onMonth={value => {
        setInspected(null)
        onMonth(value)
      }} onDay={setDate} />
      {selected && <Agenda calendar={plan.calendar} onDay={setDate} categories={categories} hidden={hidden} />}
      <PlanSummary plan={plan} hidden={hidden} onDay={setDate} onManage={onManage} />
    </div>

    {index !== -1 && <DayDetails {...actions} plan={plan} index={index} onDay={setDate} onClose={() => setDate(undefined)}
      onEdit={schedule => { setDate(undefined); actions.onEdit(schedule) }} />}
  </>
}
