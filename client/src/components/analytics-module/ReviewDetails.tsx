import { useMemo, useRef, useState } from 'react'
import { format, isLastDayOfMonth, parseISO } from 'date-fns'
import { CalendarDays, Check, Pin, Search, Shapes, X } from 'lucide-react'
import { usePrivacy } from '../../context/PrivacyContext'
import { formatStoredCashAmount, formatReportAmount, sumAmounts } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { Input } from '../common/input'
import { Modal } from '../common/modal'
import { reviewBuckets, type PeriodReview, type ReviewEntry, type ReviewRow } from './period-review'
import { ReviewTrendChart } from './ReviewTrendChart'
import { metricIcons, pointDate, reviewTrend, summaryTone, type TrendSelection } from './review-trend'

function DetailList({ entries, searchable, emptyMessage, currency, metric }: {
  entries: ReviewEntry[]; searchable: boolean; emptyMessage: string; currency: string; metric: ReviewRow['metric']
}) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(30)
  const hidden = usePrivacy().privacyMode === 'hidden'
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase()
    return entries.filter(({ tx, account, category }) => !query ||
      [tx.split_description, tx.description, tx.date, category?.name, account.name].some(value => value?.toLowerCase().includes(query)))
      .sort((a, b) => b.tx.date.localeCompare(a.tx.date))
  }, [entries, search])
  const total = search && !hidden ? sumAmounts(matches.map(item => item.value)) : 0
  return <>
    {(searchable || search) && <div className="relative mt-3">
      <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
      <Input type="search" value={search} onChange={event => { setSearch(event.target.value); setLimit(30) }}
        placeholder="Search these entries" aria-label="Search these entries" className="scroll-mt-44 pl-9" />
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2 pt-4 pb-2 text-xs text-muted-foreground" aria-live="polite">
      <span>{matches.length} {matches.length === 1 ? 'entry' : 'entries'}</span>
      {search && !hidden && <span>Matching total {formatReportAmount(metric === 'expense' ? -total : total)} {currency}</span>}
    </div>
    {matches.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{search && entries.length ? 'No matching entries.' : emptyMessage}</p>}
    <ul className="divide-y border-t">{matches.slice(0, limit).map(({ tx, account, category, value }) =>
      <li key={tx.id} className="flex items-center gap-2.5 py-3 text-sm sm:gap-3">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary/70 text-base">
          {category?.icon || <Shapes className="size-4 text-muted-foreground" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{tx.split_description || tx.description || category?.name || 'Uncategorized'}</p>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">
            {format(parseISO(tx.date), 'MMM d, yyyy')} · {account.name} · {category?.name || 'Uncategorized'}
            {tx.split_id && ' · Split'}{tx.split_description && tx.description && ' · ' + tx.description}
          </p>
        </div>
        <div className="max-w-[46%] shrink-0 break-words text-right tabular-nums">
          <p className={cn('break-words font-medium', !hidden && value > 0 && 'text-success')}>
            {hidden ? '••••••' : formatReportAmount(value, true)} {currency}
          </p>
          {account.currency !== currency && <p className="text-xs text-muted-foreground">
            {hidden ? '••••••' : formatStoredCashAmount(tx.amount)} {account.currency}
          </p>}
          {tx.status === 'pending' && <p className="text-xs text-primary">{tx.occurrence_date ? 'Upcoming estimate' : 'Upcoming'}</p>}
        </div>
      </li>)}
    </ul>
    {limit < matches.length && <button type="button" onClick={() => setLimit(limit + 30)} className="w-full py-3 text-sm text-primary">Show more entries</button>}
  </>
}

function PointSummary({ date, yearly, index, bucket, currency, pinned, onClear }: {
  date: Date | null; yearly: boolean; index: number; bucket?: ReviewEntry[]
  currency: string; pinned: boolean; onClear: () => void
}) {
  const pattern = !yearly || !date || date.getDate() === 1 ? 'MMM d, yyyy'
    : isLastDayOfMonth(date) ? 'MMMM yyyy' : "MMM '1–'d, yyyy"
  const change = bucket && sumAmounts(bucket.map(item => item.value))
  return <div className="col-span-2 flex items-center gap-2 rounded-lg bg-secondary/60 px-2.5 py-1 text-xs">
    {pinned ? <Pin aria-hidden className="size-3.5 shrink-0 text-primary" /> : <CalendarDays aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
    <div role="status" className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1">
      <span className="font-medium">{date ? format(date, pattern) : 'Day ' + index}</span>{' '}
      {change !== undefined && <span className="break-words text-muted-foreground">
        Change <span className="font-semibold text-foreground tabular-nums">{formatReportAmount(change, true)} {currency}</span>
      </span>}
    </div>
    {pinned ? <button type="button" onClick={onClear}
      className="inline-flex shrink-0 items-center gap-1 py-2 font-medium text-primary hover:underline">
      Show all <X aria-hidden className="size-3.5" />
    </button> : <span className="shrink-0 py-2 text-muted-foreground">
      <span className="hidden [@media(hover:hover)]:inline">Click to pin</span>
      <span className="[@media(hover:hover)]:hidden">Release to pin</span>
    </span>}
  </div>
}

export function ReviewDetails({ review, row, summary, currency, onClose }: {
  review: PeriodReview; row: ReviewRow; summary: boolean; currency: string; onClose: () => void
}) {
  const [prior, setPrior] = useState(false)
  const [selection, setSelection] = useState<TrendSelection>(null)
  const entries = useRef<HTMLDivElement>(null)
  const chart = useRef<SVGSVGElement>(null)
  const hidden = usePrivacy().privacyMode === 'hidden'
  const previous = review.previous && row.previous && { ...review.previous, data: row.previous, prior: true }
  const current = { ...review.current, data: row.current, prior: false }
  const selected = prior && previous ? previous : current
  const trend = useMemo(() => summary && !hidden && review.previous && row.previous ? reviewTrend(review, row) : null,
    [summary, hidden, review, row])
  const range = prior && review.previous ? review.previous : review.current
  const buckets = useMemo(() => trend ? reviewBuckets(selected.data, range, review.period) : [],
    [trend, selected.data, range, review.period])
  const index = trend && selection ? Math.min(selection.index, trend.last) : null
  const yearly = review.period === 'year'
  const bucket = index === null ? undefined : buckets[index]
  const date = index !== null && bucket ? pointDate(selected, yearly, index, buckets.length - 1) : null
  // Keep the plot under the pointer when the number of matching rows changes.
  const shortList = Math.max(row.current.entries.length, row.previous?.entries.length ?? 0) <= 3
  const emptyMessage = index === null ? 'No entries in this period.' : !bucket ? 'No matching day in this period.'
    : yearly ? 'No entries this month.' : 'No entries on this day.'
  const Icon = metricIcons[row.metric]
  const tone = summaryTone(row, hidden)
  const color = tone === 'income' ? 'var(--review-positive)' : tone === 'expense' ? 'var(--review-negative)' : 'hsl(var(--primary))'

  function resetListScroll() {
    const list = entries.current
    const scroller = list?.offsetParent
    if (list && scroller && scroller.scrollTop > list.offsetTop) scroller.scrollTop = list.offsetTop
  }

  function clearSelection() {
    setSelection(null)
    resetListScroll()
    chart.current?.focus({ preventScroll: true })
  }

  function choosePeriod(next: boolean) {
    if (selected.prior === next) return
    setPrior(next)
    resetListScroll()
  }

  return <Modal isOpen title={row.name} onClose={onClose}
    headerLeading={summary && <Icon aria-hidden className="size-5" style={{ color }} />}
    className={cn('flex flex-col overflow-hidden', trend ? [shortList ? 'h-[44rem]' : 'h-[52rem]', 'sm:max-w-2xl'] : 'sm:max-w-[540px]')}
    headerClassName="gap-2 py-3 sm:py-4" contentClassName="relative min-h-0 overflow-y-auto overscroll-contain pt-2 sm:pt-3 [scrollbar-gutter:stable]">
    <div onKeyDown={event => {
      if (event.key === 'Escape' && trend && selection?.pinned) {
        event.preventDefault()
        event.stopPropagation()
        clearSelection()
      }
    }}>
      {trend && <ReviewTrendChart trend={trend} review={review} label={row.name} currency={currency} color={color}
        chartRef={chart} selection={selection} onSelect={setSelection} />}
      <div ref={entries}>
        <div role="group" aria-label="Period for entries"
          className={cn('top-0 z-10 grid gap-2 bg-card py-2 [@media(min-height:480px)]:sticky', previous && 'grid-cols-2')}>
          {(previous ? [previous, current] : [current]).map(range => {
            const amount = range.data.value * (summary && row.metric === 'expense' ? -1 : 1)
            return <button type="button" key={range.label} aria-pressed={range === selected}
              onClick={() => choosePeriod(range.prior)} disabled={!previous}
              className={cn('relative min-w-0 rounded-xl border p-2.5 text-left text-xs text-muted-foreground transition-colors sm:px-4 sm:py-3',
                range === selected ? 'border-primary/70 bg-primary/10' : 'hover:border-primary/40 hover:bg-secondary/40')}>
              <span className="flex items-center gap-1.5 font-medium">
                {trend && <span aria-hidden className={cn('w-4 shrink-0 border-t-2', range.prior && 'border-dashed')}
                  style={{ borderColor: range.prior ? 'hsl(var(--muted-foreground))' : color }} />}
                {range.label}
                {previous && range === selected && <Check aria-hidden strokeWidth={3}
                  className="ml-auto size-4 shrink-0 text-primary max-sm:absolute max-sm:-top-1.5 max-sm:-right-1 max-sm:rounded-full max-sm:bg-primary max-sm:p-0.5 max-sm:text-primary-foreground" />}
              </span>
              <span className="mt-1 block break-words text-base font-semibold tracking-tight text-foreground tabular-nums sm:text-xl">
                {hidden ? '••••••' : formatReportAmount(amount, summary)} <span className="text-xs font-medium tracking-normal text-muted-foreground">{currency}</span>
              </span>
            </button>
          })}
          {index !== null && <PointSummary date={date} yearly={yearly} index={index} bucket={bucket} currency={currency}
            pinned={!!selection?.pinned} onClear={clearSelection} />}
        </div>
        <DetailList key={selected.label} entries={index === null ? selected.data.entries : bucket ?? []}
          searchable={selected.data.entries.length > 5} emptyMessage={emptyMessage} metric={row.metric} currency={currency} />
      </div>
    </div>
  </Modal>
}
