import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { addMonths, format, parseISO } from 'date-fns'
import { MoveHorizontal } from 'lucide-react'
import { formatReportAmount } from '../../lib/amount'
import type { PeriodReview } from './period-review'
import { pointDate, stepPath, type ReviewTrend, type TrendSelection } from './review-trend'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 })

export function ReviewTrendChart({ trend, review, label, currency, color, chartRef, selection, onSelect }: {
  trend: ReviewTrend
  review: PeriodReview
  label: string
  currency: string
  color: string
  chartRef: RefObject<SVGSVGElement | null>
  selection: TrendSelection
  onSelect: (selection: TrendSelection) => void
}) {
  const touch = useRef(false)
  const [width, setWidth] = useState(600)
  const active = selection?.index ?? null
  const pinned = selection?.pinned ?? false
  useEffect(() => {
    if (!chartRef.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    observer.observe(chartRef.current)
    return () => observer.disconnect()
  }, [chartRef])

  const { current, previous, last, min, max } = trend
  const yearly = review.period === 'year'
  const index = Math.min(active ?? last, last)
  const left = 48, right = Math.max(left + 1, width - 12), top = 12, bottom = 158
  const x = (i: number) => left + (right - left) * i / last
  const y = (value: number) => bottom - (bottom - top) * (value - min) / (max - min)
  const ticks = min < 0 && max > 0
    ? [max, 0, min].filter(value => value === 0 || Math.abs(y(value) - y(0)) >= 20)
    : [max, (max + min) / 2, min]
  const spacing = yearly ? 44 : 34
  const step = Math.max(1, Math.ceil(spacing * last / (right - left)))
  const labels = [1]
  for (let i = 1 + step; i < last && x(i) <= right - spacing; i += step) labels.push(i)
  if (last > 1) labels.push(last)
  const line = stepPath(current, x, y)
  const points = [
    { range: review.previous, values: previous, stroke: 'hsl(var(--muted-foreground))' },
    { range: review.current, values: current, stroke: color },
  ].map(({ range, values, stroke }) => {
    // At rest mark each line's own endpoint. Only compare matching slots while inspecting.
    const marker = active === null ? values.length - 1 : index
    return {
      stroke, marker, value: values[marker],
      date: range && index < values.length ? format(pointDate(range, yearly, index, values.length - 1), 'MMM d, yyyy') : null,
      amount: index < values.length ? formatReportAmount(values[index], true) + ' ' + currency : null,
    }
  })

  const position = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width) return index
    const pixel = (event.clientX - rect.left) * width / rect.width
    return Math.min(last, Math.max(1, Math.round((pixel - left) / (right - left) * last)))
  }
  const preview = (next: number | null) => {
    if (!pinned && active !== next) onSelect(next === null ? null : { index: next, pinned: false })
  }
  const togglePin = (next: number) => {
    onSelect(pinned && next === index ? null : { index: next, pinned: true })
  }

  return <div className="mb-1">
    <div aria-hidden className="grid min-h-11 items-center gap-2 text-xs text-muted-foreground">
      {active === null ? <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium">{yearly ? 'Monthly' : 'Daily'} running total · {currency}</span>
        <span className="inline-flex items-center gap-1"><MoveHorizontal className="size-3.5" />
          <span className="hidden [@media(hover:hover)]:inline">Hover to preview</span>
          <span className="[@media(hover:hover)]:hidden">Tap or drag to pin</span>
        </span>
      </div> : <div className="grid grid-cols-2 gap-2 tabular-nums">
        {points.map(({ stroke, date, amount }, i) => <div key={i} className="min-w-0">
          {date ?? 'No matching day'}
          <p className="break-words text-sm font-semibold" style={{ color: stroke }}>{amount ?? '—'}</p>
        </div>)}
      </div>}
    </div>
    <svg ref={chartRef} width="100%" height="188" role="slider" tabIndex={0}
      aria-label={label + ' running total. Use arrow keys to compare ' + (yearly ? 'months' : 'days') + ' and Enter to pin or unpin.'}
      aria-valuemin={1} aria-valuemax={last} aria-valuenow={index}
      aria-valuetext={points.map(point => point.date ? point.date + ' · ' + point.amount : 'No matching day').join(' / ')}
      className="block cursor-crosshair touch-pan-y rounded-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerMove={event => { if (!pinned) preview(position(event)) }}
      onPointerDown={event => {
        touch.current = event.pointerType === 'touch'
        preview(position(event))
      }}
      onPointerUp={event => {
        // A horizontal swipe may not fire click. A vertical scroll cancels the gesture.
        if (event.pointerType === 'touch') togglePin(position(event))
      }}
      onClick={event => {
        if (!touch.current) togglePin(position(event))
      }}
      onPointerLeave={event => { if (event.pointerType !== 'touch') preview(null) }}
      onPointerCancel={() => preview(null)} onBlur={() => preview(null)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          if (!event.repeat) togglePin(index)
        }
        else if (event.key === 'Home') onSelect({ index: 1, pinned })
        else if (event.key === 'End') onSelect({ index: last, pinned })
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') onSelect({ index: Math.max(1, index - 1), pinned })
        else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') onSelect({ index: Math.min(last, index + 1), pinned })
        else return
        event.preventDefault()
      }}>
      <g aria-hidden="true" className="fill-muted-foreground text-[11px] tabular-nums">
        {ticks.map(tick => <g key={tick}>
          <text x={left - 8} y={y(tick)} dominantBaseline="middle" textAnchor="end">{compact.format(tick)}</text>
          <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="currentColor"
            strokeOpacity={tick === 0 ? 0.22 : 0.12} strokeDasharray={tick === 0 ? undefined : '3 4'} />
        </g>)}
        {labels.map(i => <text key={i} x={x(i)} y={181} textAnchor={i === last ? 'end' : 'middle'}>
          {yearly ? format(addMonths(parseISO(review.current.start), i - 1), 'MMM') : i}
        </text>)}
        <path d={line + 'V' + y(0) + 'H' + left + 'Z'} fill={color} fillOpacity=".08" />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={stepPath(previous, x, y)} stroke={points[0].stroke} strokeWidth="1.75" strokeDasharray="4 5" />
          <path d={line} stroke={color} strokeWidth="2.5" />
        </g>
        {active !== null && <line x1={x(index)} x2={x(index)} y1={top} y2={bottom} stroke="currentColor"
          strokeDasharray={pinned ? undefined : '3 3'} opacity={pinned ? .7 : .45} />}
        {points.map(({ value, stroke, marker }, i) => value !== undefined && <circle key={i} cx={x(marker)} cy={y(value)}
          r={active === null ? 3 : 4.5} fill="hsl(var(--card))" stroke={stroke} strokeWidth="2.5" />)}
      </g>
    </svg>
  </div>
}
