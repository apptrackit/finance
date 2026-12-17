import { memo, useState, type FormEvent } from 'react'
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, CalendarDays, Loader2 } from 'lucide-react'
import { addUtcDays, isoDate, recurringDates, utcDate, type Recurrence } from '../../../../shared/recurring-dates'
import { API_BASE_URL, apiFetch } from '../../config'
import { useAlert } from '../../context/AlertContext'
import { usePrivacy } from '../../context/PrivacyContext'
import type { Category } from '../../hooks/useFinanceData'
import { formatAmount, parseAmount } from '../../lib/amount'
import { cashAccountPickerLabel } from '../../lib/cash-account-label'
import { cn } from '../../lib/utils'
import { useUnsavedChanges } from '../../navigation/UnsavedChanges'
import { AmountInput } from '../common/amount-input'
import { Button } from '../common/button'
import { Input } from '../common/input'
import { Label } from '../common/label'
import { Modal } from '../common/modal'
import { Select } from '../common/select'
import { LinkPayments, type Payment } from './PaymentHistory'
import type { PlannerAccount, RecurringSchedule } from './recurring-plan'

type Props = {
  schedule: RecurringSchedule | null
  accounts: PlannerAccount[]
  categories: Category[]
  onClose: () => void
  onSaved: () => void
}

const kinds = [
  { value: 'expense', label: 'Expense', icon: ArrowUpRight },
  { value: 'income', label: 'Income', icon: ArrowDownLeft },
  { value: 'transfer', label: 'Transfer', icon: ArrowRightLeft },
] as const
type Kind = typeof kinds[number]['value']
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const control = 'h-11 bg-background text-base sm:h-10 sm:text-sm'
const field = 'min-w-0 space-y-1'

function validEndDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = utcDate(value)
  return Number.isFinite(date.getTime()) && isoDate(date) === value
}

const ScheduleDates = memo(function ScheduleDates({ today, ...rule }: Recurrence & { today: string }) {
  // Today's midnight UTC run has passed.
  const dates = recurringDates(rule, addUtcDays(today, 1), addUtcDays(today, 3 * 366), 3)
  const formatter = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: rule.frequency === 'yearly' ? 'numeric' : undefined, timeZone: 'UTC',
  })
  return <div role="status" aria-label="Schedule preview" className="flex items-start gap-2 text-[13px] text-muted-foreground">
    <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
    {dates.length ? <div className="flex flex-wrap gap-x-2 gap-y-1">
      <span>{dates.length === 1 ? 'Next date' : 'Next dates'}</span>
      <span className="font-medium tabular-nums text-foreground">
        {dates.map((date, index) => <span key={date}>
          {index > 0 && <span className="text-muted-foreground"> · </span>}
          <time dateTime={date} className="whitespace-nowrap">{formatter.format(utcDate(date))}</time>
        </span>)}
      </span>
    </div> : <span>{rule.end_date ? 'No dates fall on or before the end date.' : 'No upcoming dates.'}</span>}
  </div>
})

function AmountField({ id, label, value, currency, required, onChange, placeholder }: {
  id: string
  label: string
  value: string
  currency?: string
  required: boolean
  onChange: (value: string) => void
  placeholder: string
}) {
  return <div className={field}>
    <Label htmlFor={id}>{label}</Label>
    <div className="flex h-12 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
      <AmountInput id={id} value={value} onValueChange={onChange} required={required} placeholder={placeholder}
        aria-describedby={currency ? `${id}-currency` : undefined}
        className="min-w-0 flex-1 border-0 bg-transparent px-0 text-xl font-semibold tabular-nums hover:bg-transparent focus-visible:bg-transparent focus-visible:ring-0" />
      {currency && <span id={`${id}-currency`} className="shrink-0 text-sm font-medium text-muted-foreground">{currency}</span>}
    </div>
  </div>
}

export function ScheduleEditor({ schedule, accounts, categories, onClose, onSaved }: Props) {
  const { showAlert } = useAlert()
  const { privacyMode } = usePrivacy()
  useUnsavedChanges(true)
  const [saving, setSaving] = useState(false)
  const [method, setMethod] = useState<RecurringSchedule['estimate_method']>(schedule?.estimate_method)
  const [linked, setLinked] = useState<Payment[]>([])
  const [linking, setLinking] = useState(false)
  const recent = [...linked].sort((a,b) => b.date.localeCompare(a.date) || (b.sequence ?? 0) - (a.sequence ?? 0)).slice(0,6)
  const sorted = recent.map(row => Math.abs(row.amount)).sort((a,b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const suggestion = !method || method === 'fixed' || !recent.length ? null : method === 'last'
    ? Math.abs(recent[0].amount)
    : sorted.length % 2 ? sorted[middle] : Number(((sorted[middle] + sorted[middle - 1]) / 2).toPrecision(15))
  const subscription = categories.find(category => category.type === 'expense' && category.name.toLowerCase() === 'subscription')
  const [kind, setKind] = useState<Kind>(schedule?.type === 'transfer' ? 'transfer' : schedule && schedule.amount > 0 ? 'income' : 'expense')
  // Older saves could leave both limits in place. The scheduler respects the first one reached.
  const hasBothLimits = schedule?.remaining_occurrences != null && !!schedule.end_date
  const [draft, setDraft] = useState(() => ({
    account: schedule?.account_id ?? '',
    destination: schedule?.to_account_id ?? '',
    category: schedule ? schedule.category_id ?? '' : subscription?.id ?? '',
    amount: schedule ? formatAmount(Math.abs(schedule.amount)) : '',
    received: schedule?.amount_to == null ? '' : formatAmount(schedule.amount_to),
    description: schedule?.description ?? '',
    frequency: schedule?.frequency ?? 'monthly',
    weekday: schedule?.day_of_week ?? 1,
    day: String(schedule?.day_of_month ?? 1),
    month: schedule?.month ?? new Date(schedule?.created_at ?? Date.now()).getUTCMonth(),
    duration: hasBothLimits ? 'both' : schedule?.remaining_occurrences != null ? 'occurrences' : schedule?.end_date ? 'end_date' : 'unlimited',
    count: schedule?.remaining_occurrences?.toString() ?? '',
    end: schedule?.end_date ?? '',
  }))
  const update = (patch: Partial<typeof draft>) => setDraft(previous => ({ ...previous, ...patch }))
  const transfer = kind === 'transfer'
  const cash = accounts.filter(account => account.type === 'cash' && account.archived_at == null)
  const source = cash.find(account => account.id === draft.account)
  const destination = transfer ? cash.find(account => account.id === draft.destination) : undefined
  const crossCurrency = !!source && !!destination && source.currency !== destination.currency
  const categoryOptions = categories.filter(category => category.type === kind)
  const needsDay = draft.frequency === 'monthly' || draft.frequency === 'yearly'
  const missingAccount = cash.length < (transfer ? 2 : 1)
  const missingCategory = !transfer && !categoryOptions.length

  // Use the same calendar fields for the preview and the save.
  const day = Number(draft.day)
  const usesCount = draft.duration === 'occurrences' || draft.duration === 'both'
  const usesEnd = draft.duration === 'end_date' || draft.duration === 'both'
  const count = usesCount ? Number(draft.count) : null
  const exhausted = usesCount && schedule?.remaining_occurrences === 0 && draft.count === '0'
  const timing = {
    frequency: draft.frequency,
    day_of_week: draft.frequency === 'weekly' ? draft.weekday : undefined,
    day_of_month: needsDay ? day : undefined,
    month: draft.frequency === 'yearly' ? draft.month : undefined,
    remaining_occurrences: count,
    end_date: usesEnd ? draft.end : null,
  }
  const validTiming = (!needsDay || (Number.isInteger(day) && day >= 1 && day <= 31))
    && (timing.month === undefined || (Number.isInteger(timing.month) && timing.month >= 0 && timing.month <= 11))
    && (timing.day_of_week === undefined || (Number.isInteger(timing.day_of_week) && timing.day_of_week >= 0 && timing.day_of_week <= 6))
    && (count === null || exhausted || (Number.isSafeInteger(count) && count > 0))
    && (timing.end_date === null || validEndDate(timing.end_date))
  const today = isoDate(new Date())
  const paused = !!schedule && !schedule.is_active
  const previewable = validTiming && !paused && !exhausted && !missingAccount && !missingCategory
    && !source?.is_locked && !destination?.is_locked && (!draft.account || !!source)
    && (!transfer || !draft.destination || (!!destination && source?.id !== destination.id))

  const changeKind = (next: Kind) => {
    if (kind === next) return
    setKind(next)
    setLinked([])
    if (next !== 'transfer' && !categories.some(category => category.id === draft.category && category.type === next)) {
      update({ category: next === 'expense' ? subscription?.id ?? '' : '' })
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const invalid = (message: string) => showAlert({ type: 'error', message })
    if (!source || (transfer && (!destination || source.id === destination.id))) {
      return invalid(transfer ? 'Choose two different cash accounts.' : 'Choose a cash account.')
    }
    if (!transfer && !categoryOptions.some(category => category.id === draft.category)) return invalid('Choose a category.')
    const amount = draft.amount.trim() || transfer ? parseAmount(draft.amount) : suggestion
    if (amount === null || amount <= 0) return invalid('Enter an amount greater than zero.')
    const received = parseAmount(draft.received)
    if (transfer && (crossCurrency || draft.received.trim()) && (received === null || received <= 0)) {
      return invalid('Enter an amount to receive greater than zero.')
    }
    if (!validTiming) return invalid('Check the schedule dates and duration.')

    // PUT distinguishes clearing a field from omitting it. POST accepts absent optional fields.
    const empty = schedule ? null : undefined
    const body = {
      type: schedule ? undefined : transfer ? 'transfer' : 'transaction',
      estimate_method: transfer ? undefined : method || (schedule?.estimate_method ? null : undefined),
      history_ids: !transfer && method && linked.length ? linked.map(row => row.id) : undefined,
      account_id: source.id,
      amount: kind === 'expense' ? -amount : amount,
      ...(transfer ? { to_account_id: draft.destination, amount_to: received ?? empty } : { category_id: draft.category }),
      description: draft.description.trim() || empty,
      ...timing,
      // A run may have consumed an occurrence while this editor was open.
      remaining_occurrences: count !== null && count === schedule?.remaining_occurrences ? undefined : count,
    }
    setSaving(true)
    try {
      await apiFetch(`${API_BASE_URL}/recurring-schedules${schedule ? `/${encodeURIComponent(schedule.id)}` : ''}`, {
        method: schedule ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      onSaved()
    } catch (error) {
      showAlert({ type: 'error', message: error instanceof Error ? error.message : 'Failed to save schedule.' })
      setSaving(false)
    }
  }

  const accountOption = (account: PlannerAccount) => <option key={account.id} value={account.id}>
    {cashAccountPickerLabel(account, privacyMode === 'hidden')}{account.is_locked ? ' · Locked' : ''}
  </option>
  const close = () => { if (!saving) onClose() }

  return <Modal isOpen title={schedule ? 'Edit Recurring Schedule' : 'New Recurring Schedule'}
    onClose={close} initialFocus="#schedule-account" className="flex min-h-0 flex-col overflow-hidden sm:max-w-[520px]"
    headerClassName="py-2.5 sm:py-3 [&_h2]:text-[17px] [&_button]:flex [&_button]:size-11 [&_button]:items-center [&_button]:justify-center"
    contentClassName="flex min-h-0 flex-col p-0 sm:p-0">
    <form onSubmit={submit} className="flex min-h-0 flex-col">
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <div role="group" aria-label="Schedule type" className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background p-1">
            {kinds.map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-pressed={kind === value}
              disabled={schedule?.estimate_method ? value !== kind : !!schedule && (schedule.type === 'transfer') !== (value === 'transfer')}
              onClick={() => changeKind(value)}
              className={cn('flex h-10 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium transition-colors disabled:opacity-40',
                kind === value ? 'bg-secondary text-foreground' : 'text-muted-foreground enabled:hover:text-foreground')}>
              <Icon aria-hidden="true" className={cn('size-4 max-[360px]:hidden', kind === value &&
                (transfer ? 'text-primary' : kind === 'income' ? 'text-success' : 'text-destructive'))} />{label}
            </button>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={field}>
              <Label htmlFor="schedule-account">{transfer ? 'From Account' : 'Account'}</Label>
              <Select id="schedule-account" disabled={!!schedule?.estimate_method} required className={control} value={draft.account} onChange={event => {
                setLinked([])
                const account = event.target.value
                const currency = cash.find(item => item.id === account)?.currency
                update({
                  account,
                  destination: account === draft.destination ? '' : draft.destination,
                  received: account === draft.destination || source?.currency !== currency ? '' : draft.received,
                })
              }}>
                <option value="">Select account</option>
                {cash.map(accountOption)}
              </Select>
            </div>
            {transfer ? <div className={field}>
              <Label htmlFor="schedule-destination">To Account</Label>
              <Select id="schedule-destination" required className={control} value={draft.destination}
                onChange={event => update({ destination: event.target.value, received: '' })}>
                <option value="">Select account</option>
                {cash.filter(account => account.id !== draft.account).map(accountOption)}
              </Select>
            </div> : <div className={field}>
              <Label htmlFor="schedule-category">Category</Label>
              <Select id="schedule-category" required className={control} value={draft.category} onChange={event => update({ category: event.target.value })}>
                <option value="">Select category</option>
                {categoryOptions.map(category => <option key={category.id} value={category.id}>{category.icon} {category.name}</option>)}
              </Select>
            </div>}
          </div>
          {missingAccount ? <p role="status" className="text-sm text-muted-foreground">{transfer ? 'A transfer needs two cash accounts.' : 'Add a cash account to schedule a transaction.'}</p>
            : missingCategory ? <p role="status" className="text-sm text-muted-foreground">Add an {kind} category in Settings first.</p>
            : (source?.is_locked || destination?.is_locked) && <p role="status" className="text-sm text-muted-foreground">Runs are skipped while an account is locked.</p>}
          {!transfer && <div className="space-y-2 rounded-xl border p-3 text-sm">
            <label className="flex cursor-pointer items-center justify-between gap-3 font-medium">
              Confirm each payment
              <input type="checkbox" role="switch" checked={!!method} className="relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full border bg-muted after:absolute after:top-0.5 after:left-0.5 after:size-[18px] after:rounded-full after:bg-muted-foreground after:transition-transform checked:bg-primary checked:after:translate-x-4 checked:after:bg-primary-foreground focus-visible:ring-2 focus-visible:ring-ring"
                onChange={event => setMethod(event.target.checked ? schedule?.estimate_method || 'median' : null)} />
            </label>
            <p className="text-xs leading-5 text-muted-foreground">{method
              ? 'Review the actual amount on Dashboard when due. Your balance only changes after confirmation.'
              : 'Automatically post the amount on each scheduled date.'}</p>
            {schedule?.estimate_method && <p className="text-xs text-muted-foreground">Changes apply after queued payments. Edit those separately on Dashboard.</p>}
            {method && <>
              <Label htmlFor="estimate-method">Estimate from</Label>
              <Select id="estimate-method" className={control} value={method} onChange={event => setMethod(event.target.value as typeof method)}>
                <option value="median">Median of last 6 payments</option>
                <option value="last">Last payment</option>
                <option value="fixed">Fixed estimate</option>
              </Select>
              {!schedule && source && !source.is_locked && <>
                <button type="button" aria-expanded={linking} onClick={() => setLinking(!linking)}
                  className="py-1 font-medium text-primary">{linking ? 'Hide past payments' : 'Link past payments'}{linked.length > 0 && ' · ' + linked.length + ' selected'}</button>
                {linking && <LinkPayments account={source.id} direction={kind} selected={linked}
                  onChange={setLinked} hidden={privacyMode === 'hidden'} />}
                {suggestion !== null && <p className="flex items-center justify-between border-t pt-2">
                  <span className="text-muted-foreground">Next estimate</span>
                  <strong className="tabular-nums">≈ {privacyMode === 'hidden' ? '••••••' : formatAmount(suggestion)} {source.currency}</strong>
                </p>}
              </>}
            </>}
          </div>}
          <div className={cn('grid gap-3', transfer && 'sm:grid-cols-2')}>
            <AmountField id="schedule-amount" label={transfer ? 'Amount to Send' : method === 'fixed' ? 'Fixed estimate' : method ? suggestion !== null ? 'Fallback estimate (optional)' : 'Estimate without history' : 'Amount'} value={draft.amount}
              currency={source?.currency} required={transfer || suggestion === null} placeholder={!transfer && suggestion !== null && privacyMode !== 'hidden' ? formatAmount(suggestion) : '0'} onChange={amount => update({ amount })} />
            {transfer && <AmountField id="schedule-received" label={crossCurrency ? 'Amount to Receive' : 'Amount to Receive (optional)'}
              value={draft.received} currency={destination?.currency} required={crossCurrency}
              placeholder={crossCurrency ? '0' : 'Same as sent'} onChange={received => update({ received })} />}
          </div>
          <div className={field}>
            <Label htmlFor="schedule-description">Description (optional)</Label>
            <Input id="schedule-description" maxLength={500} className={control} value={draft.description}
              onChange={event => update({ description: event.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
            <div className={cn(field, (draft.frequency === 'daily' || draft.frequency === 'yearly') && 'col-span-2')}>
              <Label htmlFor="schedule-frequency">Frequency</Label>
              <Select id="schedule-frequency" className={control} value={draft.frequency}
                onChange={event => update({ frequency: event.target.value as RecurringSchedule['frequency'] })}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
            {draft.frequency === 'weekly' && <div className={field}>
              <Label htmlFor="schedule-weekday">Day of Week</Label>
              <Select id="schedule-weekday" className={control} value={draft.weekday} onChange={event => update({ weekday: Number(event.target.value) })}>
                {weekdays.map((name, day) => <option key={day} value={day}>{name}</option>)}
              </Select>
            </div>}
            {draft.frequency === 'yearly' && <div className={field}>
              <Label htmlFor="schedule-month">Month</Label>
              <Select id="schedule-month" className={control} value={draft.month} onChange={event => update({ month: Number(event.target.value) })}>
                {months.map((name, month) => <option key={month} value={month}>{name}</option>)}
              </Select>
            </div>}
            {needsDay && <div className={field}>
              <Label htmlFor="schedule-day">Day of Month</Label>
              <Input id="schedule-day" className={control} type="number" inputMode="numeric" min={1} max={31} required
                value={draft.day} onChange={event => update({ day: event.target.value })} />
            </div>}
            <div className={cn(field, 'col-span-2', draft.duration !== 'unlimited' && draft.duration !== 'both' && 'sm:col-span-1')}>
              <Label htmlFor="schedule-duration">Duration</Label>
              <Select id="schedule-duration" className={control} value={draft.duration} onChange={event => update({ duration: event.target.value })}>
                <option value="unlimited">Unlimited</option>
                <option value="occurrences">Number of runs</option>
                <option value="end_date">Until a date</option>
                {hasBothLimits && <option value="both">First limit reached</option>}
              </Select>
            </div>
            {usesCount && <div className={cn(field, 'col-span-2 sm:col-span-1')}>
              <Label htmlFor="schedule-count">Number of Occurrences</Label>
              <Input id="schedule-count" className={control} type="number" inputMode="numeric" min={exhausted ? 0 : 1} required
                value={draft.count} onChange={event => update({ count: event.target.value })} />
            </div>}
            {usesEnd && <div className={cn(field, 'col-span-2 sm:col-span-1')}>
              <Label htmlFor="schedule-end">End Date</Label>
              <Input id="schedule-end" className={control} type="date" required value={draft.end} onChange={event => update({ end: event.target.value })} />
            </div>}
          </div>
          {exhausted && <p role="status" className="text-[13px] text-muted-foreground">No runs remain. Enter a new count or change the duration.</p>}
          {paused && <p className="text-[13px] text-muted-foreground">This schedule stays paused after saving. Resume it from Schedules.</p>}
          {previewable && <ScheduleDates {...timing} today={today} created_at={schedule?.created_at ?? utcDate(today).getTime()}
            last_processed_date={schedule?.last_processed_date} />}
        </fieldset>
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
        <Button type="button" variant="outline" className="h-11" disabled={saving} onClick={close}>Cancel</Button>
        <Button type="submit" className="h-11 flex-1 sm:flex-none" disabled={saving || missingAccount || missingCategory}>
          {saving && <Loader2 className="size-4 animate-spin" />}
          {saving ? 'Saving…' : schedule ? 'Update Schedule' : 'Create Schedule'}
        </Button>
      </div>
    </form>
  </Modal>
}
