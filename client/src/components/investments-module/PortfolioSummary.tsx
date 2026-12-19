import { Activity, Layers3, TrendingUp } from 'lucide-react'
import type { CurrencyMetrics } from '../../../../shared/investment-metrics'
import { cn } from '../../lib/utils'
import { percentage, tone } from './overview'
import { PortfolioAmount } from './PortfolioAmount'

export function PortfolioSummary({ metrics, hidden, currency }: {
  metrics?: CurrencyMetrics
  hidden: boolean
  currency: string
}) {
  const today = metrics?.market_today
  const gain = metrics?.total_gain
  const invested = metrics?.total_invested
  const ratio = gain != null && invested != null && Number.isFinite(invested) && invested > 0 ? gain / invested * 100 : null
  const gainPercent = ratio != null && Number.isFinite(ratio) ? ratio : null
  const rows = [
    {
      label: 'Total gain', icon: TrendingUp, value: gain, signed: true,
      detail: (hidden || gainPercent != null) && <span title="Total gain divided by net invested. Timing and withdrawals can affect this ratio.">
        {hidden ? '••••' : `${percentage(gainPercent)} · Gain on net invested`}
      </span>,
    },
    { label: 'Net invested', icon: Layers3, value: invested, signed: false, detail: 'Purchases less sales' },
    {
      label: 'Today', icon: Activity, value: today?.gain, signed: true,
      detail: <span>{hidden ? '••••' : today?.estimated_return_percent == null ? 'Estimated return unavailable'
        : `${percentage(today.estimated_return_percent)} estimated`}</span>,
    },
  ]
  return <section aria-label="Portfolio summaries" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border @min-[640px]:grid-cols-3">
    {rows.map(({ label, icon: Icon, value, signed, detail }) =>
      <div key={label} className="@container/stat col-span-1 min-w-0 bg-card px-3.5 py-3 first:col-span-2 @min-[640px]:first:col-span-1 sm:px-5 sm:py-4">
        <h2 className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
          <Icon aria-hidden className="size-4" />{label}
          {label === 'Today' && !hidden && today && today.covered_holdings < today.total_holdings &&
            <span className="ml-auto text-xs">{today.covered_holdings}/{today.total_holdings}<span className="sr-only @min-[180px]/stat:not-sr-only"> holdings</span></span>}
        </h2>
        <p className={cn('my-1 break-words text-[clamp(1rem,12cqi,1.55rem)]/tight font-semibold tracking-tight tabular-nums', signed && tone(value, hidden))}>
          <PortfolioAmount value={value} currency={currency} signed={signed} hidden={hidden} />
        </p>
        <div className="text-xs tabular-nums text-muted-foreground">{detail}</div>
      </div>)}
  </section>
}
