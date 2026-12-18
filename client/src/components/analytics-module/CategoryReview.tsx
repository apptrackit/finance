import { formatReportAmount } from '../../lib/amount'
import { useState } from 'react'
import { ArrowDownUp, ChevronDown, ChevronRight, Shapes } from 'lucide-react'
import { usePrivacy } from '../../context/PrivacyContext'
import { cn } from '../../lib/utils'
import { Change } from './SummaryCards'
import type { Direction, PeriodReview, ReviewRow } from './period-review'

// Assign colors before sorting so the list doubles as the chart legend.
function categoryShares(rows: ReviewRow[], total: number) {
  let offset = 0
  return new Map(rows.map((row, index) => {
    const share = total ? row.current.value / total * 100 : 0
    const slice = { row, offset, share, color: 'var(--chart-category-' + (index % 15 + 1) + ')' }
    offset += share
    return [row.id, slice]
  }))
}

function CategoryRing({ slices, active, total, currency, period, onHighlight, onOpen }: {
  period: PeriodReview['period']
  slices: ReturnType<typeof categoryShares>
  active: string | null
  total: ReviewRow
  currency: string
  onHighlight: (id: string | null) => void
  onOpen: (row: ReviewRow) => void
}) {
  const selected = active === null ? undefined : slices.get(active)
  const highlighted = selected?.row ?? total
  const label = total.metric === 'expense' ? 'Total spending' : 'Total income'
  const visible = [...slices.values()].filter(slice => slice.share > 0)
  return <div className="mt-3 flex grow items-center gap-4 sm:gap-5">
    <div className="relative size-24 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true"
        onPointerLeave={() => onHighlight(null)}>
        {visible.map(({ row, share, offset, color }) => {
          const gap = visible.length === 1 ? 0 : Math.min(0.65, share / 4)
          return <circle key={row.id} cx="50" cy="50" r="40" fill="none" stroke={color} pathLength="100"
            strokeWidth={active === row.id ? 18 : 14} strokeDasharray={String(share - gap) + ' 100'}
            strokeDashoffset={-offset} opacity={selected?.share && active !== row.id ? 0.45 : 1}
            className="cursor-pointer transition-opacity" onPointerEnter={() => onHighlight(row.id)}
            onClick={() => onOpen(row)} />
        })}
      </svg>
      <span className="pointer-events-none absolute inset-0 grid place-content-center text-center text-sm font-semibold tabular-nums">
        {selected ? selected.share.toFixed(1) + '%' : visible.length}
        {!selected && <span className="text-[10px] font-normal text-muted-foreground">active</span>}
      </span>
    </div>
    <div className="min-w-0 tabular-nums">
      <p className="truncate text-[13px] font-medium text-muted-foreground">{selected ? highlighted.name : label}</p>
      <p className="break-words text-xl font-semibold tracking-tight">{formatReportAmount(highlighted.current.value)} <span className="text-xs font-medium text-muted-foreground">{currency}</span></p>
      {highlighted.previous && <p className="text-xs text-muted-foreground"><Change row={highlighted} /> vs last {period}</p>}
    </div>
  </div>
}

export function CategoryReview({ review, currency, spending, income, paired, onOpen }: {
  review: PeriodReview; currency: string; spending: boolean; income: boolean; paired: boolean; onOpen: (row: ReviewRow) => void
}) {
  const hidden = usePrivacy().privacyMode === 'hidden'
  const [active, setActive] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Direction>('expense')
  const [sortChanges, setSortChanges] = useState(false)
  const [expanded, setExpanded] = useState(false)
  if (!income && !spending) return null
  const side = !income ? 'expense' : !spending ? 'income' : chosen
  const { rows, total } = review[side]
  const slices = categoryShares(rows, total.current.value)
  const change = (row: ReviewRow) => Math.abs(row.current.value - (row.previous?.value ?? 0))
  const byChange = review.previous && sortChanges
  const ordered = hidden ? [...rows].sort((a, b) => a.name.localeCompare(b.name))
    : byChange ? [...rows].sort((a, b) => change(b) - change(a)) : rows
  const peak = rows.reduce((max, row) => Math.max(max, row.current.value, row.previous?.value ?? 0), 1)
  return <section aria-label="Category breakdown" className="min-w-0 rounded-2xl border bg-card px-4 py-4 sm:px-5 xl:flex xl:flex-col">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {income && spending ? <div role="group" aria-label="Breakdown type" className="flex rounded-lg bg-secondary/60 p-1">
        {(['expense', 'income'] as const).map(type => <button key={type} type="button" aria-pressed={side === type}
          onClick={() => { setChosen(type); setExpanded(false); setActive(null) }}
          className={cn('rounded-md px-3 py-1.5 text-[13px] font-medium', type === side ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {type === 'expense' ? 'Spending' : 'Income'}
        </button>)}
      </div> : <h3 className="text-sm font-semibold">{side === 'expense' ? 'Spending' : 'Income'} by category</h3>}
      {!hidden && review.previous && rows.length > 1 && <button type="button" className="inline-flex items-center gap-1.5 py-2 text-xs text-muted-foreground hover:text-foreground"
        aria-label="Sort categories by biggest change" aria-pressed={sortChanges} onClick={() => setSortChanges(!sortChanges)}>
        <ArrowDownUp className="size-3.5" /><span className="max-[370px]:sr-only">{sortChanges ? 'Biggest change' : 'Largest first'}</span>
      </button>}
    </div>
    {!rows.length ? <p className="my-auto py-12 text-center text-sm text-muted-foreground">No {side === 'income' ? 'income' : 'expenses'} in this period.</p> :
      <>
        {!hidden && total.current.value > 0 && <CategoryRing period={review.period} slices={slices} total={total} active={active}
          currency={currency} onHighlight={setActive} onOpen={onOpen} />}
        <div className="mt-3 mb-1 flex justify-between text-xs text-muted-foreground">
          <h3>Category · {currency}</h3>
          {!hidden && <span>{review.previous ? 'Amount / Change' : 'Amount / Share'}</span>}
        </div>
        <ul className={cn('divide-y', paired && expanded && 'xl:max-h-96 xl:overflow-y-auto')}>
          {(expanded ? ordered : ordered.slice(0, 5)).map(row => {
            const { share, color } = slices.get(row.id)!
            return <li key={row.id}><button type="button" onClick={() => onOpen(row)}
              onPointerEnter={() => setActive(row.id)} onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(row.id)} onBlur={() => setActive(null)}
              className={cn('group flex min-h-12 w-full items-center gap-3 py-1.5 text-left text-sm hover:text-primary',
                !hidden && active === row.id && 'text-primary')}>
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary/70 text-base">
                {row.icon || <Shapes className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{row.name}</span>
                  {!hidden && review.previous && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{share.toFixed(1)}%</span>}
                </span>
                {!hidden && <span className="relative mt-1.5 block h-1 rounded-full bg-secondary" aria-hidden>
                  <span className="block h-full rounded-full"
                    style={{ backgroundColor: color, width: row.current.value / peak * 100 + '%' }} />
                  {!!row.previous?.value && <span className="absolute -top-0.5 h-2 w-0.5 rounded-full bg-foreground/90 ring-1 ring-card"
                    style={{ left: row.previous.value / peak * 100 + '%' }} />}
                </span>}
              </span>
              <span className="min-w-[24%] max-w-[43%] break-words text-right font-medium tabular-nums">
                {hidden ? '••••••' : formatReportAmount(row.current.value)}
                {!hidden && <span className="block text-xs font-normal text-muted-foreground">
                  {review.previous ? <Change row={row} /> : share.toFixed(1) + '%'}
                </span>}
              </span>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
            </button></li>
          })}
        </ul>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 border-t pt-2 text-xs text-muted-foreground">
          {review.previous && !hidden && <span className="inline-flex items-center gap-2 py-2"><span className="h-3 w-0.5 rounded bg-foreground" />{review.previous.label}</span>}
          {rows.length > 5 && <button type="button" className="ml-auto flex items-center gap-1 py-2 font-medium text-primary" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : 'All ' + rows.length + ' categories'}<ChevronDown className={cn('size-4', expanded && 'rotate-180')} /></button>}
        </div>
      </>}
  </section>
}
