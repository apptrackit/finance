import { useEffect, useId, useRef, useState } from 'react'
import { ChevronRight, EyeOff, TrendingDown, TriangleAlert } from 'lucide-react'
import { cn } from '../../lib/utils'
import { calendarTicks } from '../common/calendar-ticks'
import { Card } from '../common/card'
import { Select } from '../common/select'
import { dayLabel, money } from './ScheduleList'
import type { AccountPlan, BalancePoint } from './recurring-plan'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 })
const positive = 'hsl(var(--primary))'
const negative = 'color-mix(in srgb, hsl(var(--destructive)) 75%, hsl(var(--foreground)))'

// Each horizontal segment is one full day at its closing balance. Splitting
// the line and fill at zero makes a shortfall visible even between paydays.
function BalanceSteps({ points, currency, active, onInspect, onDay }: {
  points: BalancePoint[]
  currency: string
  active: number | null
  onInspect: (index: number | null) => void
  onDay: (date: string) => void
}) {
  const id = useId()
  const ref = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(600)
  useEffect(() => {
    const svg = ref.current
    if (!svg || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  const values = points.map(point => point.balance)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const spread = max - min || Math.abs(max) * 0.1 || 1
  const high = max + spread * 0.1
  const low = min - spread * 0.1
  // Don't label different balance levels with the same compact amount.
  const candidates = [max, (max + min) / 2, min]
  const closeTicks = min !== max && new Set(candidates.map(value => compact.format(value))).size < 3
  const left = closeTicks ? 8 : 51, right = width - 8, bottom = 164
  const step = (right - left) / points.length
  const x = (index: number) => left + step * (index + 0.5)
  const y = (value: number) => bottom - (bottom - 6) * ((value - low) / (high - low))
  const zero = Math.min(bottom, Math.max(6, y(0)))
  const ticks = closeTicks ? [] : min < 0 && max > 0
    ? [max, 0, min].filter(value => value === 0 || Math.abs(y(value) - zero) >= 20)
    : min === max ? [min] : candidates

  // Keep the endpoints legible, including ranges that cross a month boundary.
  const first = points[0].date, last = points.at(-1)!.date
  const labels = [{ date: first, label: dayLabel(first), pos: x(0) }]
  const lastX = x(points.length - 1)
  for (const tick of calendarTicks(first, last, right - left)) {
    const pos = x(points.findIndex(point => point.date === tick.date))
    if (pos - labels.at(-1)!.pos >= 60 && lastX - pos >= 72) labels.push({ ...tick, pos })
  }
  if (first !== last) labels.push({ date: last, label: dayLabel(last), pos: lastX })
  const line = `M ${left} ${y(values[0])}` + values.map((value, i) => ` V ${y(value)} H ${left + step * (i + 1)}`).join('')
  const index = active ?? values.length - 1
  const shown = points[index]
  const atPointer = (clientX: number) => {
    const pixel = clientX - (ref.current?.getBoundingClientRect().left ?? 0)
    return Math.max(0, Math.min(points.length - 1, Math.floor((pixel - left) / step)))
  }

  return <svg ref={ref} width="100%" height="194" role="slider" tabIndex={0} aria-label="Daily closing balance"
    aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={index}
    aria-valuetext={`${dayLabel(shown.date, true)} · ${money(shown.balance, currency, false)}`}
    className="block cursor-crosshair touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onPointerMove={event => onInspect(atPointer(event.clientX))}
    onPointerDown={event => onInspect(atPointer(event.clientX))}
    onPointerLeave={() => onInspect(null)} onPointerCancel={() => onInspect(null)} onBlur={() => onInspect(null)}
    onClick={event => onDay(points[atPointer(event.clientX)].date)}
    onKeyDown={event => {
      if (event.key === 'Home') onInspect(0)
      else if (event.key === 'End') onInspect(points.length - 1)
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') onInspect(Math.max(0, index - 1))
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') onInspect(Math.min(points.length - 1, index + 1))
      else if (event.key === 'Escape') onInspect(null)
      else if (event.key === 'Enter' || event.key === ' ') onDay(shown.date)
      else return
      event.preventDefault()
    }}>
    <defs>
      <linearGradient id={`${id}-color`} x1="0" x2="0" y1="0" y2={bottom} gradientUnits="userSpaceOnUse">
        <stop offset={zero / bottom} stopColor={positive} />
        <stop offset={zero / bottom} stopColor={negative} />
      </linearGradient>
      <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2={bottom} gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor={positive} stopOpacity=".26" />
        <stop offset={zero / bottom} stopColor={positive} stopOpacity=".025" />
        <stop offset={zero / bottom} stopColor={negative} stopOpacity=".15" />
        <stop offset="1" stopColor={negative} stopOpacity=".28" />
      </linearGradient>
    </defs>
    <g aria-hidden="true" className="select-none text-xs tabular-nums">
      {ticks.map(tick => <g key={tick}>
        <text x={left - 10} y={y(tick)} dominantBaseline="middle" textAnchor="end" className="fill-muted-foreground">{compact.format(tick)}</text>
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--border))'}
          strokeDasharray={tick === 0 ? '4 4' : undefined} opacity={tick === 0 ? .7 : 1} />
      </g>)}
      {labels.map(({ date, pos, label }) => <text key={date} y={188} x={pos} className="fill-muted-foreground"
        textAnchor={pos < 22 ? 'start' : pos > right - 18 ? 'end' : 'middle'}>{label}</text>)}
      <path d={`${line} L ${right} ${zero} H ${left} Z`} fill={`url(#${id}-fill)`} />
      <path d={line} fill="none" stroke={`url(#${id}-color)`} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map(({ balance, date }, i) => i > 0 && balance !== values[i - 1] &&
        <circle key={date} cx={x(i)} cy={y(balance)} r={points[i].estimated ? 4 : 3.5} fill={points[i].estimated ? 'hsl(var(--card))' : balance < 0 ? negative : positive} stroke={points[i].estimated ? (balance < 0 ? negative : positive) : 'hsl(var(--card))'} strokeWidth="1.5" />)}
      {active !== null && <>
        <line x1={x(index)} x2={x(index)} y1="0" y2={bottom} stroke="currentColor" opacity=".4" strokeDasharray="3 3" />
        <circle cx={x(index)} cy={y(shown.balance)} r="5" fill="hsl(var(--card))" stroke={shown.balance < 0 ? negative : positive} strokeWidth="3" />
      </>}
    </g>
  </svg>
}

export function RecurringBalance({ balances, selected, hidden, active, onAccount, onInspect, onDay }: {
  balances: AccountPlan[]
  selected: AccountPlan
  hidden: boolean
  active: number | null
  onAccount: (id: string) => void
  onInspect: (index: number | null) => void
  onDay: (date: string) => void
}) {
  const { account, points, opening, lowest, firstNegative } = selected
  const current = points[active ?? points.length - 1]
  const issue = !hidden && firstNegative
  const format = (amount: number) => money(amount, account.currency, hidden)
  return <Card className="flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-5" aria-label="Projected account balance">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium text-muted-foreground">Projected balance · {dayLabel(current.date)}</h2>
        <p className="mt-0.5 text-[26px] font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-3xl">
          {money(current.balance, undefined, hidden)} <span className="text-sm font-medium tracking-normal text-muted-foreground">{account.currency}</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Starting balance {format(opening)}{selected.estimates ? ` · ${selected.estimates} estimated` : null}</p>
      </div>
      <div className="min-w-0 max-w-full sm:max-w-[48%]">
        <Select aria-label="Chart account" value={account.id} className="h-9 w-full max-w-48 truncate bg-secondary/60 text-[13px] font-medium"
          onChange={event => onAccount(event.target.value)}>
          {balances.map(({ account: a }) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
        </Select>
      </div>
    </div>
    <div className="my-3">
      {hidden ? <p className="flex h-32 items-center justify-center gap-2 text-sm text-muted-foreground sm:h-[194px]">
        <EyeOff className="size-4" />Chart hidden for privacy</p> :
        <BalanceSteps points={points} active={active} currency={account.currency} onInspect={onInspect} onDay={onDay} />}
    </div>
    {hidden ? <p className="text-xs text-muted-foreground">Daily balances hidden</p> :
      <button type="button" onClick={() => onDay((firstNegative ?? lowest).date)}
        className={cn('flex w-full items-center gap-2 rounded-xl bg-secondary/60 px-2.5 sm:gap-3 sm:px-3 py-2.5 text-left text-[13px] hover:bg-secondary',
          issue && 'bg-destructive/[0.08] hover:bg-destructive/[0.13]')}>
        {issue ? <TriangleAlert className="size-[18px] shrink-0" style={{ color: negative }} /> : <TrendingDown className="size-[18px] shrink-0 text-primary" />}
        <span className="grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-1 gap-y-0.5 tabular-nums">
          <span className="font-medium">{issue ? `Below zero on ${dayLabel(issue.date)}` : `Lowest close on ${dayLabel(lowest.date)}`}</span>
          <span className="max-w-[32vw] text-right font-semibold [overflow-wrap:anywhere]" style={issue ? { color: negative } : undefined}>{format((firstNegative ?? lowest).balance)}</span>
          {issue && issue.date !== lowest.date && <>
            <span className="text-xs text-muted-foreground">Low on {dayLabel(lowest.date)}</span>
            <span className="max-w-[32vw] text-right text-xs text-muted-foreground [overflow-wrap:anywhere]">{format(lowest.balance)}</span>
          </>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>}
  </Card>
}
