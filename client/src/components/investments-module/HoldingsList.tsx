import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown, Layers, Plus, Search, SearchX, X } from 'lucide-react'
import { isTotalValueHolding, usesMarketPricing } from '../../../../shared/holding'
import type { HoldingTrend } from '../../../../shared/investment-overview'
import { formatAmount } from '../../lib/amount'
import { cn } from '../../lib/utils'
import { Input } from '../common/input'
import { Select } from '../common/select'
import { HoldingSparkline } from './HoldingSparkline'
import { holdingSourceTime } from './holding-presentation'
import {
  amount, categories, category, categoryLabel, dailyMove, initialOverview, mask, percentage,
  pricingCurrency, quoteFor, signedAmount, sortHoldings, tone, unitPrice, type OverviewView,
} from './overview'
import { quotePresentation } from './quote-presentation'
import type { Account, MarketQuote, Position } from './types'

type Props = {
  positions: Position[]
  quotes: Record<string, MarketQuote>
  privacyMode: string
  onOpenDetail: (account: Account) => void
  trends?: Record<string, HoldingTrend>
  view?: OverviewView
  onViewChange?: (patch: Partial<OverviewView>) => void
  archivedOnly?: boolean
  query?: string
  onQueryChange?: (query: string) => void
  loading?: boolean
  refreshing?: boolean
  onRefresh?: () => void
}

function HoldingRow({ position, quotes, trend, hidden, onOpenDetail }: {
  position: Position
  quotes: Props['quotes']
  trend?: HoldingTrend
  hidden: boolean
  onOpenDetail: Props['onOpenDetail']
}) {
  const { account, actualQuantity, metrics, reportingCurrency } = position
  const descriptionId = useId()
  const label = account.symbol || account.name
  const total = isTotalValueHolding(account)
  const market = usesMarketPricing(account)
  const quote = quoteFor(position, quotes)
  const move = dailyMove(position, quotes)
  const price = market ? quote?.price ?? quote?.regularMarketPrice : account.manual_price
  const priceCurrency = market ? quote?.currency || position.quoteCurrency : position.quoteCurrency
  const timestamp = market ? quote?.as_of : account.manual_valuation?.as_of ?? account.manual_price_date
  const freshness = quotePresentation(quote)
  const sourceTime = holdingSourceTime(timestamp)
  const priceLabel = market ? (freshness.label === 'Price as of' ? 'As of' : freshness.label) : 'Valued'
  const unit = account.currency === 'SHARE' ? (actualQuantity === 1 ? 'share' : 'shares') : account.currency
  const open = () => onOpenDetail(account)

  return <tr data-holding-id={account.id} onClick={event => {
    if (!(event.target as Element).closest('button')) open()
  }} className="grid cursor-pointer grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 text-xs tabular-nums hover:bg-secondary/30 @min-[540px]:grid-cols-3 @min-[840px]:table-row">
    <th scope="row" className="col-start-1 row-start-1 min-w-0 text-left font-normal @min-[540px]:col-span-2 @min-[840px]:px-5 @min-[840px]:py-3">
      <button type="button" onClick={open} aria-describedby={descriptionId} aria-label={`Open ${label} details`}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-primary @min-[540px]:gap-3">
        <span aria-hidden className={cn('hidden size-8 shrink-0 place-items-center rounded-xl font-semibold @min-[350px]:grid @min-[540px]:size-9',
          account.asset_type === 'crypto' ? 'bg-forecast/15 text-forecast' : total ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-primary/10 text-primary')}>
          {label.slice(0, 2).toUpperCase()}
        </span>
        <span id={descriptionId} className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="truncate text-sm font-semibold" title={label}>{label}</span>
            <span className="text-muted-foreground">{categoryLabel(position)}</span>
          </span>
          {account.name !== label && <span className="block truncate text-muted-foreground" title={account.name}>{account.name}</span>}
          {!total && <span className="block break-words text-muted-foreground">
            {hidden ? mask : `${formatAmount(actualQuantity).replace('.', ',')} ${unit}`}
          </span>}
        </span>
      </button>
    </th>
    <td className="col-start-2 row-start-1 min-w-0 pr-11 @min-[540px]:col-start-3 @min-[840px]:px-2">
      <span className="mb-1 block text-muted-foreground @min-[840px]:hidden">30 days</span>
      <HoldingSparkline trend={trend} quote={quote} hidden={hidden} />
    </td>
    <td className="col-span-2 col-start-1 row-start-3 flex min-w-0 flex-wrap items-baseline gap-x-1.5 break-words @min-[540px]:col-span-1 @min-[540px]:row-start-2 @min-[540px]:block @min-[540px]:space-y-0.5 @min-[840px]:table-cell @min-[840px]:px-3 @min-[840px]:py-3 @min-[840px]:text-right">
      <span className={cn('text-muted-foreground @min-[540px]:block @min-[840px]:sr-only', total && 'hidden')}>
        {total ? 'Appraisal' : <>Price<span className="sr-only"> in native currency</span></>}
      </span>
      <p className="text-[13px] font-medium">{total ? 'Manual value' : unitPrice(price, priceCurrency, hidden)}</p>
      {market && <p className={tone(move, hidden)}>{hidden ? mask : move === null ? 'Today move unavailable' : `${percentage(move)} today`}</p>}
      {timestamp && sourceTime && <p className={cn('ml-auto @min-[540px]:ml-0', market && freshness.needsAttention ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
        {priceLabel}{market && freshness.ageLabel ? ` · ${freshness.ageLabel} ·` : ''}{' '}
        <time dateTime={timestamp} title={`${sourceTime.full} · ${timestamp}`}>{sourceTime.short}</time>
      </p>}
    </td>
    <td className="col-start-1 row-start-2 min-w-0 space-y-0.5 break-words @min-[540px]:col-start-2 @min-[540px]:text-right @min-[840px]:px-3">
      <span className="block text-muted-foreground @min-[840px]:sr-only">Value</span>
      <p className="text-sm font-semibold">{amount(position.currentValue, reportingCurrency, hidden)}</p>
      <p className="text-muted-foreground">{hidden ? mask : metrics.allocation_percent == null ? 'Weight unavailable'
        : `${metrics.allocation_percent.toLocaleString('hu-HU', { maximumFractionDigits: 1 })}% of portfolio`}</p>
    </td>
    <td className="col-start-2 row-start-2 min-w-0 space-y-0.5 break-words text-right @min-[540px]:col-start-3 @min-[840px]:px-3">
      <span className="block text-muted-foreground @min-[840px]:sr-only">Unrealized gain</span>
      <p className={cn('text-[13px] font-semibold', tone(metrics.unrealized_gain, hidden))}>
        {signedAmount(metrics.unrealized_gain, reportingCurrency, hidden)}
      </p>
      <p className={tone(metrics.unrealized_gain_percent, hidden)}>
        {hidden ? mask : metrics.unrealized_gain_percent == null ? 'Return unavailable' : percentage(metrics.unrealized_gain_percent)}
      </p>
    </td>
    <td className="col-start-2 row-start-1 self-center justify-self-end @min-[540px]:col-start-3 @min-[840px]:pr-2">
      <button type="button" onClick={open} aria-label={`View ${label} details`}
        className="ml-auto grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </td>
  </tr>
}

export function HoldingsList(props: Props) {
  const { positions, quotes, trends, onOpenDetail } = props
  const [localView, setLocalView] = useState(initialOverview)
  const [localQuery, setLocalQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const query = props.query ?? localQuery
  const setQuery = (text: string) => {
    if (props.query === undefined) setLocalQuery(text)
    props.onQueryChange?.(text)
  }
  const clearSearch = () => {
    setQuery('')
    search.current?.focus()
  }
  const update = (patch: Partial<OverviewView>) => {
    if (props.onViewChange) props.onViewChange(patch)
    else setLocalView(previous => ({ ...previous, ...patch }))
  }

  // Financial ordering discloses relative amounts. Keep the saved sort intact while masked.
  const hidden = props.privacyMode === 'hidden'
  const saved = props.view ?? localView
  const view: OverviewView = hidden ? { ...saved, sort: 'name', direction: 'asc' } : saved
  const term = query.trim().toLowerCase()
  const priced = view.pricingCurrency ? positions.filter(p => pricingCurrency(p) === view.pricingCurrency) : positions
  const matches = term ? priced.filter(({ account }) =>
    account.name.toLowerCase().includes(term) || account.symbol?.toLowerCase().includes(term)
  ) : priced
  const rows = sortHoldings(matches, quotes, view)
  const selectedCategory = categories.find(([key]) => key === view.filter)?.[1]

  const column = (field: OverviewView['sort'], label: string) => {
    const active = view.sort === field
    const ascending = view.direction === 'asc'
    const Icon = active ? (ascending ? ArrowUp : ArrowDown) : ChevronsUpDown
    const direction = active ? (ascending ? 'desc' : 'asc') : field === 'name' ? 'asc' : 'desc'
    return <th scope="col" aria-sort={active ? (ascending ? 'ascending' : 'descending') : undefined}
      className={cn('h-10 font-medium', field === 'name' ? 'px-5 text-left' : 'px-3 text-right', active && 'text-foreground')}>
      {hidden ? label : <button type="button" onClick={() => update({ sort: field, direction })}
        className="inline-flex min-h-10 items-center gap-1 rounded hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
        {label}<Icon aria-hidden className={cn('size-3.5', !active && 'opacity-60')} />
      </button>}
    </th>
  }

  if (!props.loading && !positions.length) {
    return <section aria-labelledby="holdings-title" className="rounded-2xl border bg-card px-5 py-12 text-center sm:py-16">
      <span className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Layers aria-hidden className="size-6" />
      </span>
      <h2 id="holdings-title" className="text-lg font-semibold">{props.archivedOnly ? 'No active holdings' : 'No investment accounts yet'}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Track an ETF, stock or cryptocurrency, or add an asset you value yourself.</p>
      <Link to="/accounts" state={{ addAccount: true, investment: true }}
        className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
        <Plus aria-hidden className="size-4" />{props.archivedOnly ? 'Add holding' : 'Add first holding'}
      </Link>
    </section>
  }

  return <section aria-labelledby="holdings-title" aria-busy={props.loading || props.refreshing}
    className="@container min-w-0 overflow-hidden rounded-2xl border bg-card">
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-3 @min-[350px]:px-4 @min-[540px]:gap-x-3 @min-[540px]:px-5">
      <div className="mr-auto">
        <div className="flex items-center gap-2">
          <h2 id="holdings-title" tabIndex={-1} className="flex scroll-mt-24 items-center gap-2 rounded text-base font-semibold focus-visible:outline-2 focus-visible:outline-primary">
            <Layers aria-hidden className="size-4 text-primary" />Holdings
          </h2>
          {!!positions.length && <span aria-live="polite" className="text-xs tabular-nums text-muted-foreground">
            {rows.length === positions.length ? rows.length : `${rows.length} of ${positions.length}`}<span className="sr-only"> holdings</span>
          </span>}
        </div>
        {!!positions.length && <p className="text-xs text-muted-foreground">Returns exclude dividends</p>}
      </div>
      {!!positions.length && <>
        <div role="group" aria-label="Holding categories" className="order-3 flex w-full flex-wrap rounded-lg bg-secondary/60 p-1 @min-[840px]:order-none @min-[840px]:w-auto">
          {categories.map(([key, label]) => {
            const count = key === 'all' ? priced.length : priced.filter(p => category(p) === key).length
            if (!count && key !== view.filter) return null
            return <button key={key} type="button" aria-pressed={view.filter === key} onClick={() => update({ filter: key })}
              className={cn('min-h-8 flex-auto rounded-md px-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary @min-[420px]:px-2',
                view.filter === key ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {label}{' '}<span className="sr-only tabular-nums text-muted-foreground @min-[420px]:not-sr-only">{count}</span>
            </button>
          })}
        </div>
        <div className="order-2 flex w-full min-w-0 items-center gap-2 @min-[620px]:order-none @min-[620px]:w-auto">
          <div className="relative min-w-0 flex-1 @min-[620px]:w-48">
            <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
            <Input ref={search} type="search" aria-label="Search holdings" placeholder="Name or ticker" autoComplete="off"
              className={cn('pl-9 text-base @min-[620px]:text-[13px] [&::-webkit-search-cancel-button]:hidden', query ? 'pr-9' : 'pr-2')}
              value={query} onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  clearSearch()
                }
              }} />
            {query && <button type="button" onClick={clearSearch} aria-label="Clear holding search"
              className="absolute inset-y-0 right-0 grid size-10 place-items-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
              <X aria-hidden className="size-4" />
            </button>}
          </div>
          {!hidden && <div className="@min-[840px]:hidden">
            <Select aria-label="Sort holdings" value={`${view.sort}:${view.direction}`} className="text-xs"
              onChange={event => {
                const [sort, direction] = event.target.value.split(':')
                update({ sort: sort as OverviewView['sort'], direction: direction as OverviewView['direction'] })
              }}>
              <option value="value:desc">Value ↓</option><option value="value:asc">Value ↑</option>
              <option value="name:asc">A to Z</option><option value="name:desc">Z to A</option>
              <option value="return:desc">Gain ↓</option><option value="return:asc">Gain ↑</option>
              <option value="day:desc">Today ↓</option><option value="day:asc">Today ↑</option>
            </Select>
          </div>}
        </div>
        <Link to="/accounts" state={{ addAccount: true, investment: true }}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg px-1 text-[13px] font-medium text-primary hover:bg-primary/10">
          <Plus aria-hidden className="size-4" />Add holding
        </Link>
      </>}
    </div>

    {view.pricingCurrency && !!positions.length && <div className="border-b px-4 py-1.5">
      <button type="button" className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-secondary px-3 text-xs font-medium"
        aria-label={`Clear pricing currency filter, ${view.pricingCurrency}`}
        onClick={() => { update({ pricingCurrency: null }); search.current?.focus() }}>
        Pricing currency · {view.pricingCurrency} <X aria-hidden className="size-3.5" />
      </button>
    </div>}
    {props.loading ? <p role="status" className="p-8 text-center text-sm text-muted-foreground">Loading holdings…</p>
      : !rows.length ? <div className="px-5 py-8 text-center text-sm">
        <SearchX aria-hidden className="mx-auto mb-2 size-5 text-muted-foreground" />
        <p>{term || view.pricingCurrency ? 'No matching holdings' : `No ${selectedCategory} holdings`}</p>
        <button type="button" className="min-h-11 text-primary hover:underline" onClick={() => {
          update({ filter: 'all', pricingCurrency: null })
          clearSearch()
        }}>Show all holdings</button>
      </div>
      : <table aria-label="Investment holdings" className="block w-full table-fixed @min-[840px]:table">
        <colgroup className="hidden @min-[840px]:table-column-group">
          <col className="w-[28%]" /><col className="w-[13%]" /><col className="w-[20%]" />
          <col className="w-[16%]" /><col /><col className="w-14" />
        </colgroup>
        <thead className="hidden border-b bg-secondary/25 text-xs text-muted-foreground @min-[840px]:table-header-group">
          <tr>
            {column('name', 'Holding')}
            <th scope="col" className="px-2 text-left font-medium">30 days</th>
            {column('day', 'Price · today')}
            {column('value', 'Value')}
            {column('return', 'Unrealized gain')}
            <th scope="col"><span className="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody className="block divide-y @min-[840px]:table-row-group">
          {rows.map(position => <HoldingRow key={position.account.id} position={position} quotes={quotes}
            trend={trends?.[position.account.id]} hidden={hidden} onOpenDetail={onOpenDetail} />)}
        </tbody>
      </table>}
  </section>
}
