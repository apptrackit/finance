import { ArrowDownLeft, ArrowUpRight, ArrowRightLeft, ChevronRight } from 'lucide-react'
import { usePrivacy } from '../../context/PrivacyContext'
import { formatReportAmount, sumAmounts } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { cumulative, type PeriodReview, type ReviewRow } from './period-review'

function Sparkline({ review, row }: { review: PeriodReview; row: ReviewRow }) {
  const current = cumulative(row.current, review.current, review.period)
  const previous = review.previous && row.previous ? cumulative(row.previous, review.previous, review.period) : []
  if (current.length < 3) return null
  const max = Math.max(...current, ...previous)
  const min = Math.min(...current, ...previous)
  if (max === min) return null
  function line(points: number[]) {
    const width = 90 / (Math.max(current.length, previous.length) - 1)
    return points.map((value, i) => (i ? 'H' + i * width + 'V' : 'M0 ') + (34 - 31 * (value - min) / (max - min))).join('')
  }
  return <svg viewBox="0 0 90 38" className="hidden w-[22%] max-w-24 shrink-0 @[320px]:block" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={line(previous)} stroke="currentColor" className="text-muted-foreground" strokeWidth="1.25" strokeDasharray="2 3" />
    <path d={line(current)} stroke="currentColor" strokeWidth="2" />
  </svg>
}

export function Change({ row, currency }: { row: ReviewRow; currency?: string }) {
  if (!row.previous) return null
  const delta = sumAmounts([row.current.value, -row.previous.value])
  const text = formatReportAmount(delta, true)
  const favorable = row.metric === 'expense' ? delta < 0 : delta > 0
  return <span className={cn('tabular-nums', text === '0' ? 'text-muted-foreground' : favorable ? 'text-[color:var(--review-positive)]' : 'text-[color:var(--review-negative)]')}>
    {text === '0' ? 'No change' : text + (currency ? ' ' + currency : '')}
  </span>
}

export function SummaryCards({ review, currency, onOpen }: {
  review: PeriodReview; currency: string; onOpen: (row: ReviewRow) => void
}) {
  const hidden = usePrivacy().privacyMode === 'hidden'
  return <section aria-label="Period totals" className="grid gap-2 md:grid-cols-3 md:gap-4">
    {[review.income.total, review.expense.total, review.net].map(row => {
      const amount = row.current.value * (row.metric === 'expense' ? -1 : 1)
      const Icon = row.metric === 'income' ? ArrowDownLeft : row.metric === 'expense' ? ArrowUpRight : ArrowRightLeft
      const tone = row.metric === 'net'
        ? hidden || formatReportAmount(amount) === '0' ? 'neutral' : amount > 0 ? 'income' : 'expense'
        : row.metric
      const pending = row.current.entries.filter(entry => entry.tx.status === 'pending').length
      return <button key={row.id} type="button" onClick={() => onOpen(row)}
        className={cn('@container flex min-w-0 items-center justify-between gap-2 rounded-2xl border bg-card bg-linear-to-br to-transparent px-3 py-2.5 text-left tabular-nums transition-colors md:p-4 lg:px-5',
          tone === 'income' ? 'border-success/35 from-success/15 text-[color:var(--review-positive)] hover:border-success/75'
            : tone === 'expense' ? 'border-destructive/35 from-destructive/15 text-[color:var(--review-negative)] hover:border-destructive/75'
            : 'border-border from-primary/10 text-foreground hover:border-primary/60')}>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2 md:block">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-semibold">
            <Icon aria-hidden className="size-4 max-[360px]:hidden" />{row.name}
          </span>
          <span className="min-w-0 text-right text-foreground md:block md:text-left">
            <span className="block break-words text-lg font-semibold tracking-tight md:my-1 md:text-[clamp(1.1rem,8cqw,1.65rem)]">
              {hidden ? '••••••' : formatReportAmount(amount, true)} <span className="text-xs font-medium text-muted-foreground">{currency}</span>
            </span>
            {!hidden && (row.previous || pending > 0) && <span className="block text-xs text-muted-foreground">
              {row.previous ? <Change row={row} currency={currency} /> : 'Includes ' + pending + ' upcoming'}
            </span>}
          </span>
        </span>
        {!hidden && <Sparkline review={review} row={row} />}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    })}
  </section>
}
