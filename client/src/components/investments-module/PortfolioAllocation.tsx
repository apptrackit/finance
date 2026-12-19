import { useState } from 'react'
import { ChartPie, ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'
import { allocationRows, amount, percentage } from './overview'
import type { OverviewView, HoldingFilter } from './overview'
import type { Account, Position } from './types'

type Row = ReturnType<typeof allocationRows>['rows'][number]
type Props = {
  positions: Position[]
  view: OverviewView
  onChange: (patch: Partial<OverviewView>) => void
  onOpen: (account: Account) => void
  hidden: boolean
  currency: string
}

const weightLabel = (n: number) => n > 0 && n < 0.01 ? '<0,01%' : percentage(n).replace('+', '')
const modeLabels = { holding: 'holdings', type: 'types', currency: 'currencies' }

function allocationSlices(rows: Row[]) {
  let offset = 0
  return rows.flatMap(row => {
    if (!row.weight) return []
    const slice = { row, start: offset, share: row.weight }
    offset += row.weight
    return [slice]
  })
}

function AllocationRing({ rows, active, mode, highlight, select }: {
  rows: Row[]
  active?: Row
  mode: OverviewView['allocation']
  highlight: (key: string | null) => void
  select: (row: Row) => void
}) {
  const slices = allocationSlices(rows)
  return <div className="relative mx-auto size-40 shrink-0 @min-[520px]/allocation:size-44">
    <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full -rotate-90" onPointerLeave={() => highlight(null)}>
      {slices.map(({ row, share, start }) => {
        const gap = slices.length === 1 ? 0 : Math.min(0.52, share / 4)
        return <circle key={row.key} cx="50" cy="50" r="41" pathLength="100" fill="none" stroke={row.color}
          strokeDasharray={`${share - gap} 100`} strokeDashoffset={-start} strokeWidth={active === row ? 15 : 12}
          opacity={!active || active === row ? 1 : 0.4}
          className="cursor-pointer motion-safe:transition-[stroke-width,opacity]"
          onPointerEnter={() => highlight(row.key)} onClick={() => select(row)} />
      })}
    </svg>
    <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <span className="text-xl font-semibold tracking-tight tabular-nums">{active?.weight != null ? weightLabel(active.weight) : rows.length}</span>
      <span className="max-w-[62%] truncate text-xs text-muted-foreground">{active?.label ?? (rows.length === 1 ? mode : modeLabels[mode])}</span>
    </div>
  </div>
}

export function PortfolioAllocation({ positions, view, onChange, onOpen, hidden, currency }: Props) {
  const mode = view.allocation
  const { rows, complete, total } = allocationRows(positions, mode)
  const [highlighted, highlight] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const ring = !hidden && complete
  // Colors stay attached to identities across sorts. Masked lists never rank by money.
  rows.sort((a, b) => {
    if (hidden || a.value === b.value) return a.label.localeCompare(b.label)
    if (a.value === null || b.value === null) return a.value === null ? 1 : -1
    return b.value - a.value
  })
  const active = ring ? rows.find(r => r.key === highlighted) : undefined
  const select = (row: Row) => {
    if (mode === 'holding') onOpen(row.items[0].account)
    if (mode === 'type') onChange({ filter: row.key as HoldingFilter, pricingCurrency: null })
    if (mode === 'currency') onChange({ filter: 'all', pricingCurrency: row.key })
  }
  const limit = ring ? 4 : 7
  const showAll = expanded && rows.length > limit
  return <section aria-label="Portfolio allocation" className="@container/allocation flex min-w-0 flex-col rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-base font-semibold"><ChartPie aria-hidden className="size-4 text-primary" />Allocation</h2>
      <div role="group" aria-label="Allocation mode" className="flex rounded-lg bg-secondary/60 p-1">
        {(['holding', 'type', 'currency'] as const).map(key =>
          <button type="button" key={key} aria-pressed={mode === key} onClick={() => {
            highlight(null)
            setExpanded(false)
            onChange({ allocation: key })
          }} className={cn('min-h-8 rounded-md px-2 text-xs font-medium capitalize',
            mode === key ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{key}</button>)}
      </div>
    </div>
    {!rows.length ? <p className="my-auto py-10 text-center text-sm text-muted-foreground">Add a holding to see its portfolio share.</p> :
      <div className="mt-3 flex grow flex-col justify-evenly gap-3 @min-[520px]/allocation:flex-row @min-[520px]/allocation:items-center @min-[520px]/allocation:gap-8">
        {ring && !showAll && <AllocationRing rows={rows} active={active} mode={mode} highlight={highlight} select={select} />}
        <div className="min-w-0 @min-[520px]/allocation:grow">
          <ul className={cn('divide-y', showAll && 'max-h-88 overflow-y-auto')}>
            {(showAll ? rows : rows.slice(0, limit)).map(row => {
              const pressed = mode === 'type' ? view.filter === row.key : mode === 'currency' ? view.pricingCurrency === row.key : undefined
              return <li key={row.key}>
                <button type="button" aria-pressed={pressed} onClick={() => select(row)}
                  onPointerEnter={() => highlight(row.key)} onPointerLeave={() => highlight(null)}
                  onFocus={() => highlight(row.key)} onBlur={() => highlight(null)}
                  className={cn('flex min-h-11 w-full items-center gap-2 rounded py-1 text-left text-[13px] tabular-nums hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                    (active === row || pressed) && 'text-primary')}>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                  <span className="min-w-0 flex-1 truncate font-medium" title={row.label}>{row.label}</span>
                  <span className="max-w-[48%] break-words text-right text-xs text-muted-foreground">{amount(row.value, currency, hidden)}</span>
                  {ring && row.weight != null && <span className="w-14 shrink-0 text-right font-semibold">{weightLabel(row.weight)}</span>}
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            })}
          </ul>
          {!hidden && !complete && <p className="mt-2 text-xs text-muted-foreground">{total === 0 ? 'Weights need a positive portfolio value.' : 'Complete weights unavailable until every holding has a known value.'}</p>}
          <div className="mt-1 flex min-h-9 items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>{mode === 'type' ? 'Select a type to filter holdings' : mode === 'currency' ? 'Quote or valuation currency, not geographic exposure.' : 'Current values'}</p>
            {rows.length > limit && <button type="button" aria-expanded={showAll} onClick={() => setExpanded(!showAll)}
              className="inline-flex min-h-9 items-center gap-1 font-medium text-primary">
              {showAll ? 'Show fewer' : `All ${rows.length} ${modeLabels[mode]}`}<ChevronDown className={cn('size-4', showAll && 'rotate-180')} aria-hidden />
            </button>}
          </div>
        </div>
      </div>}
  </section>
}
