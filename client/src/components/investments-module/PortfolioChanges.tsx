import { useState } from 'react'
import { ArrowUpRight, ChartNoAxesColumn, ChevronDown, ChevronRight } from 'lucide-react'
import type { HistoryRangeSummary } from '../../../../shared/investment-history'
import type { PortfolioHistoryResponse } from '../../../../shared/investment-history-contract'
import { cn } from '../../lib/utils'
import { Modal } from '../common/modal'
import { amount, percentage, signedAmount, tone } from './overview'
import type { Account } from './types'

type Contribution = PortfolioHistoryResponse['holdings'][number]
type Props = {
  data: PortfolioHistoryResponse
  period: string
  saved: boolean
  accounts: Account[]
  onOpen?: (account: Account) => void
}

function compareImpact(a: Contribution, b: Contribution) {
  const magnitude = (row: Contribution) => row.summary.gain === null ? -1 : Math.abs(row.summary.gain)
  return magnitude(b) - magnitude(a) || a.name.localeCompare(b.name)
}

// A sale takes cash out of the portfolio. Keep both gross flows even on round-trip days.
function ValueChange({ summary, currency }: { summary: HistoryRangeSummary; currency: string }) {
  const { start_value, contribution, withdrawal, gain, end_value } = summary
  const rows = [
    ['Opening value', amount(start_value, currency)],
    ['Purchases', signedAmount(contribution, currency)],
    ['Sale proceeds', signedAmount(withdrawal ? -withdrawal : withdrawal, currency)],
    ['Range gain', signedAmount(gain, currency)],
    ['Closing value', amount(end_value, currency)],
  ]
  return <dl className="grid gap-x-3 gap-y-1.5 rounded-xl bg-secondary/45 px-3 py-3 text-xs sm:grid-cols-5 sm:px-4 sm:py-4">
    {rows.map(([label, text]) => <div key={label} className="flex min-w-0 justify-between gap-2 sm:block">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 break-words text-right font-semibold tabular-nums sm:mt-1.5 sm:text-left sm:text-[13px]',
        label === 'Range gain' && tone(gain))}>{text}</dd>
    </div>)}
  </dl>
}

function coverageNote({ gain, reasons, estimated_return_percent: estimate, status }: HistoryRangeSummary) {
  if (status === 'complete' || estimate !== null) return null
  if (reasons.includes('noncash_position_boundary')) return 'An opening or position correction falls in this range.'
  if (reasons.includes('unsupported_event')) return 'Historical units could not be verified for this period.'
  if (reasons.includes('unknown_cash_flow')) return 'Some trade amounts are unknown.'
  if (gain !== null) return 'The estimated return needs a complete daily history.'
  return 'Some prices, exchange rates or position details are missing.'
}

function ImpactBar({ gain, peak }: { gain: number | null; peak: number }) {
  if (gain === null) return <span />
  return <span aria-hidden className="relative block h-4">
    <span className="absolute inset-y-0 left-1/2 w-px bg-muted-foreground/50" />
    {gain !== 0 && <span className={cn('absolute top-1 h-2 rounded-full',
      gain > 0 ? 'left-1/2 bg-success' : 'right-1/2 bg-destructive')}
      style={{ width: `${Math.abs(gain) / peak * 50}%` }} />}
  </span>
}

export function PortfolioChanges({ data, accounts, period, saved, onOpen }: Props) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const { currency, summary } = data
  // The server summarizes the unsampled history, including positions no longer in the overview.
  const ranked = [...data.holdings].sort(compareImpact)
  const peak = Math.abs(ranked[0]?.summary.gain ?? 0)
  const active = new Map(accounts.map(a => [a.id, a]))
  const leaders = ranked.filter(row => row.summary.gain !== null && row.summary.gain !== 0).slice(0, 2)
  const note = coverageNote(summary)
  const close = () => { setOpen(false); setExpanded(null) }
  return <>
    <button type="button" aria-haspopup="dialog" aria-label="What changed" onClick={() => setOpen(true)}
      className="group mt-3 flex min-h-12 w-full items-center gap-3 rounded-xl bg-secondary/55 px-3 py-2 text-left text-xs hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary">
      <span className="flex shrink-0 items-center gap-2 text-[13px] font-semibold">
        <ChartNoAxesColumn aria-hidden className="size-4 text-primary" />What changed
      </span>
      <span className="ml-auto hidden min-w-0 flex-1 justify-end @min-[270px]/history:flex gap-x-5 gap-y-1">
        {leaders.map(row => <span key={row.account_id} className="flex min-w-0 flex-col items-end gap-x-1.5 text-muted-foreground even:hidden @min-[470px]/history:even:flex @min-[620px]/history:flex-row">
          <span className="max-w-full truncate">{active.get(row.account_id)?.symbol || row.name}</span>
          <span className={cn('max-w-full break-words text-right font-medium tabular-nums', tone(row.summary.gain))}>{signedAmount(row.summary.gain, currency)}</span>
        </span>)}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden />
    </button>
    {open && <Modal isOpen title="What changed" subtitle={period} onClose={close}
      className="sm:max-w-3xl" headerClassName="sticky top-0 z-10 bg-card" contentClassName="px-4 py-4 sm:px-5 sm:py-5">
      {saved && <p role="status" className="mb-3 text-sm text-muted-foreground">Showing saved history.</p>}
      <ValueChange summary={summary} currency={currency} />
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-1 text-xs text-muted-foreground">
        <span>Estimated return <strong className={cn('font-semibold tabular-nums', tone(summary.estimated_return_percent))}>
          {percentage(summary.estimated_return_percent)}
        </strong></span>
        <span>Excludes dividends{data.points.at(-1)?.provisional ? ' · Today is provisional' : ''}</span>
      </div>
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-6 flex items-baseline justify-between gap-3 border-b pb-2">
        <h3 className="text-sm font-semibold">Gain by holding</h3>
        <span className="text-xs text-muted-foreground">Largest moves first</span>
      </div>
      <ul className="divide-y">
        {ranked.map(row => {
          const account = row.archived ? undefined : active.get(row.account_id)
          const { gain, estimated_return_percent: estimate } = row.summary
          const detail = expanded === row.account_id
          const reason = coverageNote(row.summary)
          return <li key={row.account_id}>
            <button type="button" aria-expanded={detail} onClick={() => setExpanded(detail ? null : row.account_id)}
              className="grid min-h-14 w-full grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_1rem] items-center gap-2 rounded-lg py-2 text-left text-[13px] hover:bg-secondary/40 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_1rem] sm:gap-4 sm:px-2">
              <span className="min-w-0">
                <span className={cn('block font-medium', detail ? 'break-words' : 'truncate')}>{account?.symbol || row.name}</span>
                {row.archived ? <span className="block text-xs text-muted-foreground">Archived</span>
                  : account?.symbol && <span className={cn('block text-xs text-muted-foreground', detail ? 'break-words' : 'truncate')}>{row.name}</span>}
              </span>
              <ImpactBar gain={gain} peak={peak} />
              <span className={cn('break-words text-right font-semibold tabular-nums', tone(gain))}>{signedAmount(gain, currency)}</span>
              <ChevronDown aria-hidden className={cn('size-4 text-muted-foreground', detail && 'rotate-180')} />
            </button>
            {detail && <div className="pb-3">
              <ValueChange summary={row.summary} currency={currency} />
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 px-2 text-xs text-muted-foreground">
                <span className="py-2">Estimated return {percentage(estimate)}</span>
                {account && onOpen && <button type="button" className="flex min-h-10 items-center gap-1 font-medium text-primary"
                  onClick={() => { close(); onOpen(account) }}>Open holding <ArrowUpRight aria-hidden className="size-4" /></button>}
              </div>
              {reason && <p className="px-2 text-xs text-muted-foreground">{reason}</p>}
            </div>}
          </li>
        })}
      </ul>
      {!ranked.length && <p className="py-6 text-center text-sm text-muted-foreground">No holding history in this range.</p>}
    </Modal>}
  </>
}
