import { useMemo, useState } from 'react'
import { ChartSpline } from 'lucide-react'
import type { PortfolioHistoryResponse } from '../../../../shared/investment-history-contract'
import type { usePortfolioHistory } from '../../hooks/usePortfolioHistory'
import { cn } from '../../lib/utils'
import { AreaChartRanges } from '../common/area-chart-ranges'
import { InteractiveAreaChart } from '../common/interactive-area-chart'
import { amount, percentage, signedAmount, tone } from './overview'
import { PortfolioDayReadout } from './PortfolioDayReadout'
import { PortfolioAmount } from './PortfolioAmount'
import { PortfolioChanges } from './PortfolioChanges'
import type { Account } from './types'

const ranges = [['1m', '1M'], ['3m', '3M'], ['6m', '6M'], ['1y', '1Y'], ['ytd', 'YTD'], ['all', 'All']] as const
const calendar = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const plotHeight = 'h-[210px] @min-[520px]/history:h-[255px]'

function series(data: PortfolioHistoryResponse, showFlows: boolean) {
  return data.points.map(({ date, value, net_invested, contribution, withdrawal }) => {
    const flows = []
    if (showFlows && contribution !== 0) flows.push(`Purchases ${amount(contribution, data.currency)}`)
    if (showFlows && withdrawal !== 0) flows.push(`Sale proceeds ${amount(withdrawal, data.currency)}`)
    return { date, value, reference: net_invested, marker: flows.join(' · ') || undefined }
  })
}

type Props = {
  history: ReturnType<typeof usePortfolioHistory>
  hidden: boolean
  currency: string
  stale?: boolean
  currentValue?: number | null
  accounts?: Account[]
  onOpen?: (account: Account) => void
}

export function PortfolioHistoryChart({ history, hidden, currency, stale, currentValue, accounts = [], onOpen }: Props) {
  const { data, range, setRange, loading, error, refresh } = history
  const summary = data?.summary
  const [showInvested, setShowInvested] = useState(false)
  const [showFlows, setShowFlows] = useState(true)
  const [selection, setSelection] = useState<{ key: string; index: number } | null>(null)
  const key = `${range}:${currency}:${data?.as_of}`
  const index = !hidden && selection?.key === key ? selection.index : null
  const selected = index !== null ? data?.points[index] : undefined
  const displayedValue = selected ? selected.value : currentValue !== undefined ? currentValue : summary?.end_value
  const points = useMemo(() => data && !hidden ? series(data, showFlows) : [], [data, hidden, showFlows])
  const known = points.some(p => p.value !== null)
  const hasTrades = data?.points.some(p => p.contribution !== 0 || p.withdrawal !== 0)
  const period = data ? calendar.formatRange(new Date(data.from), new Date(data.to)) : ''
  const control = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground'

  return <section aria-label="Portfolio history" className="@container/history flex min-w-0 flex-col rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-col items-start justify-between gap-x-3 gap-y-2 @min-[520px]/history:flex-row">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <ChartSpline aria-hidden className="size-4 text-primary" />Portfolio value{' '}{selected && <span className="text-xs font-medium text-muted-foreground">· <time dateTime={selected.date}>{selected.date}</time></span>}
        </h2>
        <p className="mt-1 break-words text-[clamp(1.6rem,6cqi,2rem)]/tight font-semibold tracking-tight tabular-nums">
          <PortfolioAmount value={displayedValue} currency={currency} hidden={hidden} />
        </p>
      </div>
      <div className="flex max-w-full flex-col items-end gap-2">
        <AreaChartRanges label="Portfolio history range" options={ranges} value={range} onChange={setRange} />
        {data && <span className="hidden text-xs text-muted-foreground @min-[520px]/history:block">{period}</span>}
      </div>
    </div>
    <div className="mt-2 flex min-h-14 flex-wrap content-start items-center gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground @min-[340px]/history:min-h-9 @min-[620px]/history:min-h-4">
      {selected ? <PortfolioDayReadout point={selected} currency={currency} /> : <>
        <p>Range gain <span className={cn('font-semibold', tone(summary?.gain, hidden))}>{signedAmount(summary?.gain, currency, hidden)}</span></p>
        <span>{percentage(summary?.estimated_return_percent, hidden)} estimated return</span>
        <span>Excludes dividends</span>
      </>}
    </div>
    {error && <p role="alert" className="mt-3 text-sm">{data ? 'Showing saved history. Refresh failed.' : 'Portfolio history could not be loaded.'} {history.errorMessage}{' '}
      <button type="button" onClick={refresh} className="text-primary underline">Retry history</button>
    </p>}
    {loading && <p role="status" className="mt-3 text-xs text-muted-foreground">{data ? 'Refreshing history…' : 'Loading portfolio history…'}</p>}
    <div className="order-1 my-auto min-w-0 @min-[520px]/history:order-none" aria-label={hidden ? 'Portfolio chart hidden' : 'Daily portfolio value and net invested'}>
      {hidden || !data || !known ?
        <div className={cn(plotHeight, 'flex items-center justify-center text-sm text-muted-foreground')}>
          {hidden ? 'Chart hidden for privacy' : data ? 'No known portfolio values in this range.' : loading ? 'Loading daily values…' : 'History unavailable'}
        </div> :
        <InteractiveAreaChart key={key} data={points} label="Portfolio value" formatValue={n => amount(n, currency)} className={plotHeight}
          reference={showInvested ? { label: 'Net invested', color: 'hsl(var(--muted-foreground))', dashed: true, step: true } : undefined}
          activeIndex={index} onInspect={i => setSelection(i === null ? null : { key, index: i })}
          showTooltip={false}
          footer={<>
            {hasTrades && <button type="button" aria-pressed={showFlows} onClick={() => setShowFlows(!showFlows)} className={control}>
              <span className="size-2 rounded-full border-2 border-primary" />Trade days
            </button>}
            <button type="button" aria-pressed={showInvested} onClick={() => setShowInvested(!showInvested)} className={control}>
              <span className="w-4 border-t border-dashed border-current" />Net invested
            </button>
          </>} />}
    </div>
    {data && !hidden && <>
      <PortfolioChanges key={`${range}:${currency}:${data.source_revision}`} data={data} accounts={accounts} period={period} saved={error || !!stale} onOpen={onOpen} />
      <p className="order-last mt-2 flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
        <span className="@min-[520px]/history:hidden">{period}</span>
        <span>{data.timezone}{data.points.at(-1)?.provisional ? ' · Today is provisional' : ''}</span>
        <time dateTime={data.as_of} title={new Date(data.as_of).toLocaleString()}>{error || stale ? 'Saved' : 'Read'} {new Date(data.as_of).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
      </p>
    </>}
  </section>
}
