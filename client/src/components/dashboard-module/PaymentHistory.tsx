import { useEffect, useState } from 'react'
import { API_BASE_URL, apiFetch } from '../../config'
import { useLoadableData } from '../../hooks/useLoadableData'
import { formatStoredCashAmount, sumAmounts } from '../../lib/amount'
import { Button } from '../common/button'
import { Input } from '../common/input'
import { Modal } from '../common/modal'
import type { RecurringSchedule } from './recurring-plan'

export type Payment = { id: string; sequence?: number; date: string; amount: number; description?: string; estimated_amount?: number | null }
type History = { rows: Payment[]; count: number; average: number | null; total: number | null }

function usePayments<T>(url: string, initial: T, delay = 0) {
  const { data, load, status } = useLoadableData(initial)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(async () => (await apiFetch(API_BASE_URL + '/recurring-schedules/' + url, { throwOnError: true })).json())
    }, delay)
    return () => window.clearTimeout(timer)
  }, [url, delay, retry, load])
  const message = status.loading ? <p className="py-2 text-sm">Loading payments…</p> :
    status.error ? <Button type="button" variant="outline" onClick={() => setRetry(n => n + 1)}>Couldn’t load payments · Retry</Button> : null
  return { data, message }
}

const date = (value: string) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const cash = (value: number, hidden: boolean) => hidden ? '••••••' : formatStoredCashAmount(Math.abs(value))

export function LinkPayments({ account, direction, selected, onChange, hidden }: {
  account: string; direction: string; selected: Payment[]; onChange: (rows: Payment[]) => void; hidden: boolean
}) {
  const [search, setSearch] = useState('')
  const params = new URLSearchParams({ account_id: account, direction, search })
  const { data, message } = usePayments<Payment[]>('candidates?' + params, [], 200)
  return <div className="space-y-2">
    <Input aria-label="Search past payments" placeholder="Search past payments" type="search" maxLength={500}
      value={search} onChange={event => setSearch(event.target.value)} />
    {message ?? (!data.length ? <p>No matching payments.</p> :
      <div className="max-h-44 divide-y overflow-y-auto overscroll-contain">
        {data.map(row => {
          const checked = selected.some(item => item.id === row.id)
          return <label key={row.id} className="flex cursor-pointer items-center gap-2 py-2">
            <input type="checkbox" checked={checked} disabled={!checked && selected.length >= 24}
              onChange={() => onChange(checked ? selected.filter(item => item.id !== row.id) : [...selected, row])} />
            <span className="min-w-0 flex-1 truncate">{row.description || 'Payment'}<span className="block text-xs text-muted-foreground">{date(row.date)}</span></span>
            <span className="tabular-nums">{cash(row.amount, hidden)}</span>
          </label>
        })}
      </div>)}
    <p className="text-xs text-muted-foreground">Choose up to 24 posted payments. Linking leaves your balance unchanged.</p>
  </div>
}

function Trend({ rows }: { rows: Payment[] }) {
  const values = rows.map(row => Math.abs(row.amount)).reverse()
  const min = Math.min(...values)
  const range = Math.max(...values) - min
  const points = values.map((value, i) => [6 + 388 * i / (values.length - 1), range ? 62 - 54 * (value - min) / range : 35])
  return <svg viewBox="0 0 400 70" role="img" aria-label="Actual amounts, oldest to newest on this page" className="w-full text-primary">
    <path d="M6 62 H394 M6 35 H394 M6 8 H394" stroke="currentColor" opacity=".16" strokeDasharray="3 4" />
    <polyline fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" points={points.map(p => p.join(',')).join(' ')} />
    {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3} fill="currentColor" />)}
  </svg>
}

export function PaymentHistory({ schedule, title, currency, hidden, onClose }: {
  schedule: RecurringSchedule; title: string; currency?: string; hidden: boolean; onClose: () => void
}) {
  const [offset, setOffset] = useState(0)
  const { data, message } = usePayments<History>(encodeURIComponent(schedule.id) + '/history?offset=' + offset,
    { rows: [], count: 0, average: null, total: null })
  return <Modal isOpen title={title} onClose={onClose} className="sm:max-w-[520px]">
    {message ?? (!data.count ? <p className="text-sm text-muted-foreground">Confirmed payments will appear here.</p> :
      <div className="space-y-4 text-sm tabular-nums">
        <p className="text-muted-foreground">{data.count} confirmed · {currency}</p>
        <dl className="grid grid-cols-2 gap-3">
          {([['Total', data.total], ['Average', data.average]] as const).map(([label, amount]) =>
            <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-all text-lg font-semibold">{cash(Number(amount?.toFixed(2)), hidden)}</dd></div>)}
        </dl>
        {!hidden && data.rows.length > 1 && <Trend rows={data.rows} />}
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="text-muted-foreground"><tr><th className="text-left">Date</th><th>Estimate</th><th>Actual</th><th>Difference</th></tr></thead>
            <tbody>{data.rows.map(row => {
              const difference = row.estimated_amount == null ? null : sumAmounts([Math.abs(row.amount), -Math.abs(row.estimated_amount)])
              return <tr key={row.id} className="border-t">
                <td className="py-3 text-left">{date(row.date)}</td>
                <td>{row.estimated_amount == null ? '—' : cash(row.estimated_amount, hidden)}</td>
                <td className="font-medium">{cash(row.amount, hidden)}</td>
                <td>{difference == null ? '—' : hidden ? '••••••' : (difference > 0 ? '+' : difference < 0 ? '−' : '') + cash(difference, false)}</td>
              </tr>
            })}</tbody>
          </table>
        </div>
        {data.count > 50 && <div className="flex justify-between">
          <Button variant="outline" disabled={!offset} onClick={() => setOffset(offset - 50)}>Newer</Button>
          <Button variant="outline" disabled={offset + 50 >= data.count} onClick={() => setOffset(offset + 50)}>Older</Button>
        </div>}
      </div>)}
  </Modal>
}
