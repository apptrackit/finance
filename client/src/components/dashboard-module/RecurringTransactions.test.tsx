import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecurringTransactions } from './RecurringTransactions'
import type { RecurringSchedule } from './recurring-plan'

const { showAlert, confirm, privacy } = vi.hoisted(() => ({
  showAlert: vi.fn(), confirm: vi.fn(), privacy: { privacyMode: 'visible' },
}))
vi.mock('../../context/AlertContext', () => ({ useAlert: () => ({ confirm, showAlert }) }))
vi.mock('../../context/PrivacyContext', () => ({ usePrivacy: () => privacy }))

const accounts = [{ id: 'cash', name: 'Test cash', type: 'cash' as const, balance: 1000, currency: 'HUF' }]
const categories = [{ id: 'food', name: 'Test food', type: 'expense' as const }]
const yearly: RecurringSchedule = {
  id: 'yearly', type: 'transaction', frequency: 'yearly', day_of_month: 31,
  account_id: 'cash', category_id: 'food', amount: -25, description: 'Annual bill',
  is_active: true, created_at: Date.UTC(2025, 2, 1),
}
const rent = { ...yearly, id: 'rent', month: 2, day_of_month: 3, amount: -1100.125, description: 'Rent' }
const payday = { ...yearly, id: 'income', month: 2, day_of_month: 7, amount: 1500, description: 'Payday' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
  privacy.privacyMode = 'visible'
  showAlert.mockClear()
  confirm.mockResolvedValue(true)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function mockSchedules(rows: RecurringSchedule[]) {
  const fetch = vi.fn(async (_input, init?: RequestInit) => {
    if (init?.method === 'PUT') rows[0] = { ...rows[0], ...JSON.parse(String(init.body)) }
    if (init?.method === 'DELETE') rows.shift()
    return Response.json(rows)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
async function schedulesView() {
  fireEvent.click(await screen.findByRole('button', { name: /Schedules/ }))
}
async function openEdit() {
  await schedulesView()
  fireEvent.click(button('Edit Annual bill'))
}

describe('recurring planner', () => {
  it('finds a temporary shortfall, inspects the day from the chart or calendar and opens its bill without writing', async () => {
    const fetch = mockSchedules([rent, payday])
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    const alert = await screen.findByRole('button', { name: /Below zero on Mar 3/ })
    expect(alert).toHaveTextContent('−100,125 HUF')
    const slider = screen.getByRole('slider')
    expect(slider).toHaveAttribute('aria-valuetext', 'Mar 31, 2026 · 1 399,875 HUF')
    fireEvent.keyDown(slider, { key: 'Home' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuetext', 'Mar 3, 2026 · −100,125 HUF')
    fireEvent.keyDown(slider, { key: 'Enter' })
    expect(screen.getByRole('dialog')).toHaveTextContent('Rent')
    expect(screen.getByRole('dialog')).toHaveTextContent('4 days below zero')
    fireEvent.click(button(/Recovered.*Payday/))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Mar 7, 2026')
    fireEvent.click(button('Close'))
    fireEvent.click(alert)
    fireEvent.click(button('Next day'))
    expect(screen.getByRole('dialog')).toHaveTextContent('0 scheduled payments')
    fireEvent.click(button('Close'))
    fireEvent.click(button(/Mar 3, 2026, 1 scheduled/))
    expect(screen.getByRole('dialog')).toHaveTextContent('−100,125 HUF')
    fireEvent.click(button('Close'))
    fireEvent.click(alert)
    fireEvent.click(button('Edit Rent'))
    expect(screen.getByLabelText('Amount')).toHaveValue('1 100.125')
    expect(button('Transfer')).toBeDisabled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('counts from the next UTC run and shows exactly 30 daily occurrences even when today has no processing marker', async () => {
    mockSchedules([{ ...yearly, frequency: 'daily', amount: -0.1 }])
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    expect(await screen.findByText('30 scheduled')).toBeInTheDocument()
    expect(screen.getByText('−3 HUF')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mar 1, 2026,/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Planning period'), { target: { value: '1' } })
    expect(screen.getByText(/Starting balance 997 HUF/)).toBeInTheDocument()
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Apr 30, 2026 · 994 HUF')
  })

  it('masks the graph, deficit, day details, saved balances and schedule amounts in privacy mode', async () => {
    privacy.privacyMode = 'hidden'
    mockSchedules([rent, payday])
    const { container } = render(<RecurringTransactions accounts={accounts} categories={categories} />)
    expect(await screen.findByText('Chart hidden for privacy')).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.click(button(/Mar 3, 2026, 1 scheduled/))
    expect(screen.getByRole('dialog')).toHaveTextContent('•••••• HUF')
    expect(container.innerHTML).not.toMatch(/Below zero|1 000|100,125|399,875/)
    fireEvent.click(button('Close'))
    await schedulesView()
    expect(container.innerHTML).not.toMatch(/100,125|1 500/)
    fireEvent.click(button('Edit Rent'))
    expect(within(screen.getByLabelText('Account')).getByRole('option', { name: '🇭🇺 Test cash • •••••• HUF' })).toHaveValue('cash')
  })

  it('distinguishes a failed read from an empty result and retries', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'Offline' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json([])))
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    expect(screen.getByRole('status', { name: 'Loading your finances' })).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Recurring schedules')
    expect(screen.queryByText(/No recurring schedules/)).not.toBeInTheDocument()
    fireEvent.click(button('Retry'))
    expect(await screen.findByText(/No recurring schedules/)).toBeInTheDocument()
  })

  it('refreshes after pausing, resuming and confirmed deletion', async () => {
    mockSchedules([yearly])
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    await schedulesView()
    fireEvent.click(button('Pause Annual bill'))
    fireEvent.click(await screen.findByRole('button', { name: 'Resume Annual bill' }))
    await screen.findByRole('button', { name: 'Pause Annual bill' })
    fireEvent.click(button('Delete Annual bill'))
    expect(await screen.findByText(/No recurring schedules/)).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledOnce()
  })
})

describe('recurring editor', () => {
  it('opens a search-selected schedule after loading and does not overwrite its draft on refresh', async () => {
    mockSchedules([yearly])
    const { rerender } = render(<RecurringTransactions accounts={accounts} categories={categories} editScheduleId="yearly" requestKey="search-result" />)
    const description = await screen.findByLabelText('Description (optional)')
    expect(description).toHaveValue('Annual bill')
    fireEvent.change(description, { target: { value: 'Retained draft' } })
    rerender(<RecurringTransactions accounts={[...accounts]} categories={categories} editScheduleId="yearly" requestKey="search-result" />)
    expect(description).toHaveValue('Retained draft')
  })

  it('opens creation from a command request and previews clamped dates and remaining counts', async () => {
    mockSchedules([])
    render(<RecurringTransactions accounts={accounts} categories={categories} addRequest requestKey="new-schedule" />)
    expect(await screen.findByLabelText('Description (optional)')).toHaveValue('')
    expect(within(screen.getByLabelText('Account')).getByRole('option', { name: '🇭🇺 Test cash • 1 000 HUF' })).toHaveValue('cash')
    fireEvent.change(screen.getByLabelText('Day of Month'), { target: { value: '31' } })
    const preview = screen.getByRole('status', { name: 'Schedule preview' })
    expect(preview).toHaveTextContent('Mar 31 · Apr 30 · May 31')
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: 'occurrences' } })
    fireEvent.change(screen.getByLabelText('Number of Occurrences'), { target: { value: '1' } })
    expect(screen.getByRole('status', { name: 'Schedule preview' }).querySelectorAll('time')).toHaveLength(1)
  })

  it.each([
    { month: 6, selected: '6', next: 'Jul 31, 2026', inWindow: false },
    { month: 0, selected: '0', next: 'Jan 31, 2027', inWindow: false },
    { month: null, selected: '2', next: 'Mar 31, 2026', inWindow: true },
    { month: undefined, selected: '2', next: 'Mar 31, 2026', inWindow: true },
  ])('uses month $month for next date, upcoming impact, calendar and edit defaults', async ({ month, selected, next, inWindow }) => {
    mockSchedules([{ ...yearly, month }])
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    await screen.findByLabelText('Planning period')
    expect(button(/Mar 31, 2026,/)).toHaveAccessibleName(new RegExp(inWindow ? '1 scheduled' : '0 scheduled'))
    expect(screen.queryAllByText('−25 HUF')).toHaveLength(inWindow ? 2 : 0)
    await schedulesView()
    expect(screen.getByText(`Next ${next}`)).toBeInTheDocument()
    fireEvent.click(button('Edit Annual bill'))
    expect(screen.getByLabelText('Month')).toHaveValue(selected)
  })

  it('keeps January and explicitly clears unused limits after saving and reloading', async () => {
    const stored = [{ ...yearly, month: 6, remaining_occurrences: 2 }]
    mockSchedules(stored)
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    await openEdit()
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: 'unlimited' } })
    fireEvent.click(button('Update Schedule'))
    expect(await screen.findByText('Next Jan 31, 2027')).toBeInTheDocument()
    expect(stored[0]).toMatchObject({ month: 0, remaining_occurrences: null, end_date: null })
    fireEvent.click(button('Edit Annual bill'))
    expect(screen.getByLabelText('Month')).toHaveValue('0')
  })

  it('keeps both legacy cutoffs and does not restore a consumed run on a description edit', async () => {
    const rows = [{ ...yearly, remaining_occurrences: 3, end_date: '2027-04-30' }]
    const fetch = mockSchedules(rows)
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    await openEdit()
    expect(screen.getByLabelText('Duration')).toHaveValue('both')
    expect(screen.getByLabelText('End Date')).toHaveValue('2027-04-30')
    expect(screen.getByRole('status', { name: 'Schedule preview' }).querySelectorAll('time')).toHaveLength(2)
    rows[0].remaining_occurrences--
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'New name' } })
    fireEvent.click(button('Update Schedule'))
    await screen.findByText('New name')
    const put = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).not.toHaveProperty('remaining_occurrences')
    expect(rows[0]).toMatchObject({ remaining_occurrences: 2, end_date: '2027-04-30' })
  })

  it('keeps both native amounts in the agenda and changes the chart to the receiving account', async () => {
    const second = { ...accounts[0], id: 'eur', name: 'Travel', currency: 'EUR', balance: 1.15 }
    mockSchedules([{ ...rent, type: 'transfer', to_account_id: 'eur', amount: 400, amount_to: 1.05, description: 'Travel fund' }])
    render(<RecurringTransactions accounts={[...accounts, second]} categories={categories} />)
    expect(await screen.findByText('−400 HUF')).toBeInTheDocument()
    expect(screen.getByText('+1,05 EUR')).toBeInTheDocument()
    expect(screen.queryByText('Cash flow')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Chart account'), { target: { value: 'eur' } })
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Mar 31, 2026 · 2,20 EUR')
    await schedulesView()
    fireEvent.change(screen.getByLabelText('Search schedules'), { target: { value: 'travel' } })
    fireEvent.click(button('Edit Travel fund'))
    expect(button('Income')).toBeDisabled()
    expect(screen.getByLabelText('Amount to Receive')).toBeRequired()
  })

  it('preserves the month draft when an edit fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_input, init?: RequestInit) => init?.method === 'PUT'
      ? Response.json({ error: 'Save failed' }, { status: 500 })
      : Response.json([{ ...yearly, month: 6 }])))
    render(<RecurringTransactions accounts={accounts} categories={categories} />)
    await openEdit()
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '1' } })
    fireEvent.click(button('Update Schedule'))
    await waitFor(() => expect(showAlert).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })))
    expect(screen.getByLabelText('Month')).toHaveValue('1')
    expect(screen.getByText('Edit Recurring Schedule')).toBeInTheDocument()
  })
})

it('lets a new variable bill use only explicitly selected history and shows the median before save', async () => {
  const fetch = vi.fn(async (input, init?: RequestInit) => Response.json(!init?.method && String(input).includes('candidates') ? [
    { id: 'one', date: '2026-02-01', amount: -8950, description: 'Studio' },
    { id: 'two', date: '2026-01-01', amount: -8900, description: 'Studio' },
  ] : []))
  vi.stubGlobal('fetch', fetch)
  render(<RecurringTransactions accounts={accounts} categories={categories} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Add schedule' }))
  fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'cash' } })
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food' } })
  fireEvent.click(screen.getByRole('switch', { name: 'Confirm each payment' }))
  fireEvent.click(button('Link past payments'))
  for (const box of await screen.findAllByRole('checkbox')) fireEvent.click(box)
  expect(screen.getByText('≈ 8 925 HUF')).toBeInTheDocument()
  fireEvent.click(button('Create Schedule'))
  await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
  const payload = fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1]?.body
  expect(JSON.parse(String(payload))).toMatchObject({ amount: -8925, estimate_method: 'median', history_ids: ['one', 'two'] })
})
