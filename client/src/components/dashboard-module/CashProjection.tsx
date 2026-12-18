import { useId, useState } from 'react'
import { format, parseISO, differenceInCalendarDays } from 'date-fns'
import { ArrowRight, CalendarClock, ChevronRight, TriangleAlert } from 'lucide-react'
import { formatReportAmount, formatStoredCashAmount } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { Modal } from '../common/modal'
import { AccountFilterSelect } from '../common/AccountFilterSelect'
import { SummaryAmount } from './SummaryAmount'
import { projectCash, type Projection } from './cash-projection'

const dateLabel = (date: string) => format(parseISO(date), date.startsWith(String(new Date().getFullYear())) ? 'MMM d' : 'MMM d, yyyy')
function amount(value: number | null, signed = false) {
  if (value === null) return 'Unavailable'
  return formatReportAmount(value, signed)
}

function Steps({ projection, today, mini = false }: { projection: Projection; today: string; mini?: boolean }) {
  const id = useId()
  const { days, opening, closing } = projection
  if (opening == null || closing == null || !days.length) return null
  const span = differenceInCalendarDays(parseISO(days[days.length - 1].date), parseISO(today)) + 2
  const low = days.reduce((min, day) => Math.min(min, day.balance!), opening)
  const high = days.reduce((max, day) => Math.max(max, day.balance!), opening)
  const y = (v: number) => high === low ? 50 : 88 - 76 * (v - low) / (high - low)
  const step = days.map(day => {
    const elapsed = differenceInCalendarDays(parseISO(day.date), parseISO(today)) + 1
    return 'H' + 400 * elapsed / span + 'V' + y(day.balance!)
  }).join('')
  const path = 'M0 ' + y(opening) + step + 'H400'
  return <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden
    className={cn('w-full overflow-visible text-primary', mini ? 'h-7 sm:h-9' : 'h-24', low < 0 && 'text-destructive')}>
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".23" />
      <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
    </linearGradient></defs>
    <path d={path + 'V100H0Z'} fill={'url(#' + id + ')'} />
    {low < 0 && high > 0 && <path d={'M0 ' + y(0) + 'H400'} stroke="currentColor" strokeDasharray="4 4" opacity=".6" />}
    <path d={path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth={mini ? 1.5 : 2} vectorEffect="non-scaling-stroke" />
  </svg>
}

function ProjectionDetails({ projection, today, currency, onClose }: {
  projection: Projection; today: string; currency: string; onClose: () => void
}) {
  const [scope, setScope] = useState('all')
  const account = projection.cash.find(a => a.id === scope)
  const unit = account?.currency ?? currency
  const values = account ? projectCash([account], projection.days.flatMap(d => d.items.map(p => p.tx)), today, v => v) : projection
  const { days, opening, closing, count } = values
  const low = days.reduce((min, day) => (day.balance ?? Infinity) < min.balance ? { balance: day.balance!, date: day.date } : min,
    { balance: opening ?? Infinity, date: today })
  return <Modal isOpen title="Cash after upcoming payments" onClose={onClose} className="sm:max-w-[560px]" headerClassName="py-3 sm:py-4">
    {(projection.cash.length > 1 || projection.cash[0]?.currency !== currency) && <AccountFilterSelect label="Projection account" accounts={projection.cash}
      value={account?.id ?? 'all'} onChange={setScope} className="mb-4" />}
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs text-muted-foreground">
      <div>Current cash<strong className="mt-1 block break-words text-lg font-semibold text-foreground sm:text-2xl">{amount(opening)} {unit}</strong></div>
      <ArrowRight className="mt-4 size-4" />
      <div className="text-right">After {count} upcoming<strong className="mt-1 block break-words text-lg font-semibold text-foreground sm:text-2xl">{amount(closing)} {unit}</strong></div>
    </div>
    {!days.length ? <p className="mt-5 text-sm text-muted-foreground">No upcoming payments on this account.</p> : <>
      {closing !== null && <div className="mt-4">
        <Steps projection={values} today={today} />
        <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>Now</span><span>{dateLabel(days[days.length - 1].date)}</span></div>
        <p className={cn('mt-3 text-sm', low.balance < 0 && 'text-destructive')}>
          Lowest balance <strong>{amount(low.balance)} {unit}</strong> · {low.date === today ? 'Today' : dateLabel(low.date)}
        </p>
      </div>}
      {!account && projection.cash.length > 1 && projection.shortfalls.length > 0 &&
        <div className="mt-3 rounded-xl border border-destructive/25 bg-destructive/5 p-3">
          <h3 className="flex items-center gap-2 text-sm font-medium"><TriangleAlert className="size-4 text-destructive" />Projected below zero</h3>
          {projection.shortfalls.map(({ account: source, date, balance }) =>
            <button type="button" key={source.id} onClick={() => setScope(source.id)}
              className="mt-2 flex w-full flex-wrap items-center justify-between gap-1 py-1 text-left text-sm hover:underline">
              <span className="min-w-0 break-words">{source.name} · {date === today ? 'Today' : dateLabel(date)}</span>
              <span className="flex items-center gap-1 font-medium tabular-nums text-destructive">
                {formatStoredCashAmount(balance)} {source.currency} <ChevronRight className="size-4" />
              </span>
            </button>)}
        </div>}
      <p className="mt-2 text-xs leading-5 text-muted-foreground">Only payments already in Upcoming are included. Overdue items count today. Balances change on confirmation.</p>
      <ol className="mt-4 space-y-4 tabular-nums">{days.map(day => <li key={day.date}>
        <div className="flex items-center justify-between gap-2 border-y bg-secondary/40 px-2 py-2 text-xs font-medium">
          <span>{day.date === today ? 'Today' : dateLabel(day.date)}</span>
          <span>Closing {amount(day.balance)} {unit}</span>
        </div>
        <ul className="divide-y">{day.items.map(({ tx, account: source, value }) =>
          <li key={tx.id} className="flex items-center justify-between gap-2 px-2 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="break-words font-medium">{tx.description || (tx.amount > 0 ? 'Income' : 'Expense')}</p>
              <p className="text-xs text-muted-foreground">{source.name}{source.is_locked && ' · Locked'}{tx.occurrence_date && ' · Estimate'}{tx.date < today && ' · Due ' + dateLabel(tx.date)}</p>
            </div>
            <div className="max-w-[48%] break-words text-right">
              <p className={cn('font-medium', tx.amount > 0 && 'text-success')}>{tx.occurrence_date && '≈ '}{amount(value, true)} {unit}</p>
              {unit !== source.currency && <p className="text-xs text-muted-foreground">{formatStoredCashAmount(tx.amount)} {source.currency}</p>}
            </div>
          </li>)}</ul>
      </li>)}</ol>
    </>}
  </Modal>
}

export function CashProjection({ projection, today, currency, hidden }: {
  projection: Projection; today: string; currency: string; hidden: boolean
}) {
  const [open, setOpen] = useState(false)
  const last = projection.days[projection.days.length - 1]
  return <>
    <button type="button" disabled={hidden} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="dashboard-summary-balance group col-span-full flex flex-col gap-0.5 bg-card px-4 py-2.5 text-left sm:col-span-1 enabled:hover:bg-secondary/50 sm:px-6 sm:py-5">
      <span className="flex w-full items-center gap-2 text-[13px] font-medium text-muted-foreground">
        <CalendarClock className="size-4 text-primary" />After {projection.count} upcoming
        {!hidden && <span className="ml-auto flex items-center gap-1.5">
          {projection.shortfalls.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-destructive">
            <TriangleAlert className="size-3.5 shrink-0" />
            {projection.shortfalls.length} {projection.shortfalls.length === 1 ? 'shortfall' : 'shortfalls'}
          </span>}
          <ChevronRight className="size-4 group-hover:text-primary" />
        </span>}
      </span>
      <span className="flex w-full items-center justify-between gap-3">
        <span className="break-words text-xl font-semibold tracking-tight tabular-nums sm:text-[28px] sm:leading-tight">
          {projection.closing === null ? <span className="text-base">Projection unavailable</span> : <>
            <SummaryAmount value={projection.closing} hidden={hidden} inButton /> <span className="text-xs font-medium text-muted-foreground sm:text-sm">{currency}</span>
          </>}
        </span>
        {!hidden && <span className="w-1/4 max-w-24 shrink-0"><Steps projection={projection} today={today} mini /></span>}
      </span>
      <span className="dashboard-balance-detail text-xs text-muted-foreground sm:text-[13px]">
        {!hidden && projection.delta != null && <span className="font-medium text-foreground"><SummaryAmount value={projection.delta} hidden={hidden} signed inButton /> {currency} · </span>}
        Through {last.date === today ? 'today' : dateLabel(last.date)}
      </span>
    </button>
    {open && !hidden && <ProjectionDetails projection={projection} today={today} currency={currency} onClose={() => setOpen(false)} />}
  </>
}
