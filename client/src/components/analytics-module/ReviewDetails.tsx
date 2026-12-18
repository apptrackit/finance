import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Search, Shapes } from 'lucide-react'
import { usePrivacy } from '../../context/PrivacyContext'
import { formatStoredCashAmount, formatReportAmount, sumAmounts } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { Input } from '../common/input'
import { Modal } from '../common/modal'
import type { PeriodReview, ReviewRow } from './period-review'

function DetailList({ activity, currency, metric }: { activity: ReviewRow['current']; currency: string; metric: ReviewRow['metric'] }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(30)
  const hidden = usePrivacy().privacyMode === 'hidden'
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase()
    return activity.entries.filter(({ tx, account, category }) => !query ||
      [tx.split_description, tx.description, tx.date, category?.name, account.name].some(value => value?.toLowerCase().includes(query)))
      .sort((a, b) => b.tx.date.localeCompare(a.tx.date))
  }, [activity, search])
  const total = sumAmounts(matches.map(item => item.value))
  return <>
    {(activity.entries.length > 5 || search) && <div className="relative mt-3">
      <Search aria-hidden className="absolute top-3 left-3 size-4 text-muted-foreground" />
      <Input type="search" value={search} onChange={event => { setSearch(event.target.value); setLimit(30) }}
        placeholder="Search these entries" aria-label="Search these entries" className="pl-9" />
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2 pt-4 pb-2 text-xs text-muted-foreground" aria-live="polite">
      <span>{matches.length} {matches.length === 1 ? 'entry' : 'entries'}</span>
      {search && !hidden && <span>Matching total {formatReportAmount(metric === 'expense' ? -total : total)} {currency}</span>}
    </div>
    {matches.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{search ? 'No matching entries.' : 'No entries in this period.'}</p>}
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

export function ReviewDetails({ review, row, currency, onClose }: {
  review: PeriodReview; row: ReviewRow; currency: string; onClose: () => void
}) {
  const [prior, setPrior] = useState(false)
  const hidden = usePrivacy().privacyMode === 'hidden'
  const ranges = [{ ...review.current, data: row.current }]
  if (review.previous && row.previous) ranges.push({ ...review.previous, data: row.previous })
  const index = prior && ranges.length > 1 ? 1 : 0
  return <Modal isOpen title={row.name} onClose={onClose} className="flex flex-col overflow-hidden sm:max-w-[540px]"
    headerClassName="py-3 sm:py-4" contentClassName="flex min-h-0 flex-col overflow-hidden">
    <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-2">
      {ranges.map(({ label, data }, i) => <button type="button" key={label} aria-pressed={i === index}
        onClick={() => setPrior(i === 1)} disabled={ranges.length === 1}
        className={cn('rounded-xl border p-3 text-left text-xs text-muted-foreground',
          index === i && 'border-primary/50 bg-primary/5 text-primary')}>
        {label}
        <span className="mt-1 block break-words text-base font-semibold tabular-nums text-foreground sm:text-xl">
          {hidden ? '••••••' : formatReportAmount(data.value)} <span className="text-xs font-medium">{currency}</span>
        </span>
      </button>)}
    </div>
    <div key={index} className="min-h-0 overflow-y-auto overscroll-contain px-1">
      <DetailList activity={ranges[index].data} metric={row.metric} currency={currency} />
    </div>
  </Modal>
}
