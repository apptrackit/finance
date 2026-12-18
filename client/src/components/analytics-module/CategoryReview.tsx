import { formatReportAmount } from '../../lib/amount'
import { useState } from 'react'
import { ArrowDownUp, ChevronDown, ChevronRight, Shapes } from 'lucide-react'
import { usePrivacy } from '../../context/PrivacyContext'
import { cn } from '../../lib/utils'
import { Change } from './SummaryCards'
import { type Direction, type PeriodReview, type ReviewRow } from './period-review'

export function CategoryReview({ review, currency, spending, income, onOpen }: {
  review: PeriodReview; currency: string; spending: boolean; income: boolean; onOpen: (row: ReviewRow) => void
}) {
  const hidden = usePrivacy().privacyMode === 'hidden'
  const [chosen, setChosen] = useState<Direction>('expense')
  const [sortChanges, setSortChanges] = useState(false)
  const [expanded, setExpanded] = useState(false)
  if (!income && !spending) return null
  const side = !income ? 'expense' : !spending ? 'income' : chosen
  const { rows, total } = review[side]
  const change = (row: ReviewRow) => Math.abs(row.current.value - (row.previous?.value ?? 0))
  const byChange = review.previous && sortChanges
  const ordered = hidden ? [...rows].sort((a, b) => a.name.localeCompare(b.name))
    : byChange ? [...rows].sort((a, b) => change(b) - change(a)) : rows
  const peak = rows.reduce((max, row) => Math.max(max, row.current.value, row.previous?.value ?? 0), 1)
  return <section aria-label="Category breakdown" className="min-w-0 rounded-2xl border bg-card px-4 py-4 sm:px-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {income && spending ? <div role="group" aria-label="Breakdown type" className="flex rounded-lg bg-secondary/60 p-1">
        {(['expense', 'income'] as const).map(type => <button key={type} type="button" aria-pressed={side === type}
          onClick={() => { setChosen(type); setExpanded(false) }}
          className={cn('rounded-md px-3 py-1.5 text-[13px] font-medium', type === side ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {type === 'expense' ? 'Spending' : 'Income'}
        </button>)}
      </div> : <h3 className="text-sm font-semibold">{side === 'expense' ? 'Spending' : 'Income'} by category</h3>}
      {!hidden && review.previous && rows.length > 1 && <button type="button" className="inline-flex items-center gap-1.5 py-2 text-xs text-muted-foreground hover:text-foreground"
        aria-label="Sort categories by biggest change" aria-pressed={sortChanges} onClick={() => setSortChanges(!sortChanges)}>
        <ArrowDownUp className="size-3.5" /><span className="max-[370px]:sr-only">{sortChanges ? 'Biggest change' : 'Largest first'}</span>
      </button>}
    </div>
    {!rows.length ? <p className="py-12 text-center text-sm text-muted-foreground">No {side === 'income' ? 'income' : 'expenses'} in this period.</p> :
      <>
        <div className="mt-4 mb-1 flex justify-between text-xs text-muted-foreground">
          <h3>Category · {currency}</h3>
          {!hidden && <span>{review.previous ? 'Amount / Change' : 'Amount / Share'}</span>}
        </div>
        <ul className="divide-y">
          {(expanded ? ordered : ordered.slice(0, 5)).map(row => {
            const share = total.current.value ? row.current.value / total.current.value * 100 : 0
            return <li key={row.id}><button type="button" onClick={() => onOpen(row)}
              className="group flex min-h-14 w-full items-center gap-3 py-2.5 text-left text-sm hover:text-primary xl:py-3">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary/70 text-base">
                {row.icon || <Shapes className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{row.name}</span>
                {!hidden && <span className="relative mt-2 block h-1.5 rounded-full bg-secondary" aria-hidden>
                  <span className={cn('block h-full rounded-full', side === 'expense' ? 'bg-primary' : 'bg-success')}
                    style={{ width: row.current.value / peak * 100 + '%' }} />
                  {!!row.previous?.value && <span className="absolute -top-0.5 h-2.5 w-0.5 rounded-full bg-foreground/90 ring-1 ring-card"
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
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t pt-2 text-xs text-muted-foreground">
          {review.previous && !hidden && <span className="inline-flex items-center gap-2 py-2"><span className="h-3 w-0.5 rounded bg-foreground" />{review.previous.label}</span>}
          {rows.length > 5 && <button type="button" className="ml-auto flex items-center gap-1 py-2 font-medium text-primary" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : 'All ' + rows.length + ' categories'}<ChevronDown className={cn('size-4', expanded && 'rotate-180')} /></button>}
        </div>
      </>}
  </section>
}
