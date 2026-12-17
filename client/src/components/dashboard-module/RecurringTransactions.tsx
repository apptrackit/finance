import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, List, Plus, Repeat2 } from 'lucide-react'
import { addUtcDays, isoDate } from '../../../../shared/recurring-dates'
import { API_BASE_URL, apiFetch } from '../../config'
import { useAlert } from '../../context/AlertContext'
import { usePrivacy } from '../../context/PrivacyContext'
import type { Category, Transaction } from '../../hooks/useFinanceData'
import { useLoadableData } from '../../hooks/useLoadableData'
import { cn } from '../../lib/utils'
import { Button } from '../common/button'
import { Card } from '../common/card'
import { FinanceDataStatus } from '../common/FinanceDataStatus'
import { FinancePageLoader } from '../common/FinancePageLoader'
import { recurringPlan, type PlannerAccount, type RecurringSchedule } from './recurring-plan'
import { RecurringPlanner } from './RecurringPlanner'
import { ScheduleList } from './ScheduleList'
import { ScheduleEditor } from './ScheduleEditor'

const endpoint = `${API_BASE_URL}/recurring-schedules`

async function readSchedules(): Promise<RecurringSchedule[]> {
  const res = await apiFetch(endpoint, { throwOnError: true })
  const data = await res.json()
  if (!Array.isArray(data) || !data.every(row => row && typeof row.id === 'string'
    && typeof row.account_id === 'string' && Number.isFinite(row.amount)
    && (row.amount_to == null || Number.isFinite(row.amount_to))
    && Number.isFinite(row.created_at) && ['transaction', 'transfer'].includes(row.type)
    && ['daily', 'weekly', 'monthly', 'yearly'].includes(row.frequency))) {
    throw new Error('Invalid recurring schedules')
  }
  return data
}

export function RecurringTransactions({
  accounts, categories, upcoming, onChanged, dataLoading = false, addRequest, editScheduleId, requestKey = '', refreshAfter,
}: {
  accounts: PlannerAccount[]
  upcoming?: Transaction[]
  onChanged?: () => void
  categories: Category[]
  dataLoading?: boolean
  addRequest?: boolean
  editScheduleId?: string
  requestKey?: string
  refreshAfter?: number
}) {
  const { confirm, showAlert } = useAlert()
  const { privacyMode } = usePrivacy()
  const hidden = privacyMode === 'hidden'
  const { data: schedules, status, load } = useLoadableData<RecurringSchedule[]>([])
  const refresh = useCallback(() => load(readSchedules), [load])
  const [view, setView] = useState<'plan' | 'schedules'>('plan')
  const [month, setMonth] = useState<number | null>(null)
  const [editor, setEditor] = useState<RecurringSchedule | null | undefined>()
  const [busy, setBusy] = useState<string>()
  const [notice, setNotice] = useState<string>()
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(undefined), 2500)
    return () => window.clearTimeout(timeout)
  }, [notice])
  const disabled = !!busy || status.loading || status.error
  // The only automatic run for the current UTC date has already passed.
  const nextRun = addUtcDays(isoDate(new Date()), 1)
  const plan = useMemo(() => recurringPlan(schedules, accounts, nextRun, month, upcoming), [schedules, accounts, nextRun, month, upcoming])

  useEffect(() => { void refresh() }, [refresh, refreshAfter])

  const handled = useRef<string | null>(null)
  useEffect(() => {
    if (dataLoading || status.loading || status.error || handled.current === requestKey || (!addRequest && !editScheduleId)) return
    const schedule = schedules.find(row => row.id === editScheduleId)
    handled.current = requestKey
    if (editScheduleId && !schedule) {
      showAlert({ type: 'error', message: 'This schedule is no longer available.' })
      return
    }
    setView('schedules')
    setEditor(schedule ?? null)
  }, [status, dataLoading, requestKey, addRequest, editScheduleId, schedules, showAlert])

  async function change(schedule: RecurringSchedule, action: 'toggle' | 'delete') {
    if (disabled) return
    if (action === 'delete' && !await confirm({
      title: 'Delete recurring schedule?',
      message: `This stops future payments for ${schedule.description || 'this schedule'}. Posted transactions will stay in your history.${schedule.estimate_method ? " Already queued payments stay in Upcoming until you skip or confirm them." : ""}`,
      confirmText: 'Delete', cancelText: 'Cancel',
    })) return
    setBusy(schedule.id)
    try {
      await apiFetch(`${endpoint}/${encodeURIComponent(schedule.id)}`, action === 'delete' ? { method: 'DELETE' } : {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !schedule.is_active }),
      })
      const verb = action === 'delete' ? 'deleted' : schedule.is_active ? 'paused' : 'resumed'
      setNotice(`Schedule ${verb}`)
      onChanged?.()
      await refresh()
    } catch (error) {
      showAlert({ type: 'error', message: error instanceof Error ? error.message : 'Could not change schedule.' })
    } finally {
      setBusy(undefined)
    }
  }

  if (dataLoading || (!status.loaded && status.loading)) return <FinancePageLoader view="recurring" />
  const hasCash = accounts.some(account => account.type === 'cash' && account.archived_at == null)
  return <>
    <FinanceDataStatus datasets={[{ label: 'Recurring schedules', status }]} onRetry={refresh} />
    {status.loaded && <div className="space-y-4 sm:space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="hidden text-2xl font-semibold tracking-tight lg:block">Recurring</h1>
        <div role="group" aria-label="Recurring views" className="inline-flex min-w-0 items-center rounded-xl border bg-card p-1 lg:mr-auto lg:ml-5">
          {(['plan', 'schedules'] as const).map(key => {
            const Icon = key === 'plan' ? CalendarDays : List
            return <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={cn('inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:px-4',
                view === key && 'bg-secondary text-foreground')}>
              <Icon className="hidden size-4 sm:block" />
              {key === 'plan' ? 'Planner' : 'Schedules'}
              {key === 'schedules' && <span className="hidden text-xs text-muted-foreground sm:inline">{schedules.length}</span>}
            </button>
          })}
        </div>
        <Button type="button" disabled={disabled || !hasCash} onClick={() => setEditor(null)}
          className="gap-1.5 px-3 shadow-none sm:px-4" aria-label="Add schedule">
          <Plus className="size-4" /><span>Add<span className="hidden min-[380px]:inline"> schedule</span></span>
        </Button>
      </div>
      {!schedules.length ? <Card className="px-6 py-16 text-center">
        <Repeat2 aria-hidden className="mx-auto mb-4 size-8 text-primary" />
        <h2 className="font-semibold">No recurring schedules yet</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          {hasCash ? 'Add a bill, payday or transfer to see how your daily balance will change.' : 'Add a cash account in Accounts to start scheduling payments.'}
        </p>
      </Card> : view === 'plan' ?
        <RecurringPlanner plan={plan} firstRun={nextRun} month={month} onMonth={setMonth} categories={categories}
          hidden={hidden} disabled={disabled} onEdit={setEditor} onManage={() => setView('schedules')} /> :
        <ScheduleList rows={plan.rows} categories={categories} hidden={hidden} disabled={disabled}
          busy={busy} onEdit={setEditor} onChange={change} />}
    </div>}
    {notice && editor === undefined && <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center lg:bottom-5 lg:left-[240px]">
      <span className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg">
        <CheckCircle2 className="size-4 text-success" />{notice}
      </span>
    </div>}
    {editor !== undefined && <ScheduleEditor schedule={editor} accounts={accounts} categories={categories}
      onClose={() => setEditor(undefined)} onSaved={() => {
        setNotice(editor ? 'Schedule updated' : 'Schedule created')
        setEditor(undefined)
        onChanged?.()
        void refresh()
      }} />}
  </>
}
