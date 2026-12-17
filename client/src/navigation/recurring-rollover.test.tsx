import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AlertProvider } from '../context/AlertContext'
import { PrivacyProvider } from '../context/PrivacyContext'
import { useFinanceData } from '../hooks/useFinanceData'
import { appRoutes } from './routes'

// Keep the app's account cache alive while switching pages.
function Shell() {
  const finance = useFinanceData({ startDate: '', endDate: '' }, 'HUF', { dashboardEnabled: false })
  return <Outlet context={{ finance }} />
}

let router: ReturnType<typeof createMemoryRouter>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-03-31T23:59:30Z'))
})

afterEach(() => {
  cleanup()
  router.dispose()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function open(path: string, failRefresh = false) {
  const reads = { accounts: 0, schedules: 0 }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost')
    if (url.pathname.endsWith('/accounts')) {
      reads.accounts++
      if (failRefresh && reads.accounts > 1) return Response.json({}, { status: 503 })
      return Response.json([{ id: 'cash', name: 'Cash', type: 'cash', balance: reads.accounts === 1 ? 100 : 90, currency: 'HUF' }])
    }
    if (url.pathname.endsWith('/recurring-schedules')) {
      reads.schedules++
      return Response.json([{ id: 'bill', type: 'transaction', frequency: 'daily', account_id: 'cash',
        amount: -10, description: 'Daily bill', is_active: true, created_at: 1 }])
    }
    if (url.pathname.endsWith('/categories')) return Response.json([{ id: 'food', name: 'Food', type: 'expense' }])
    if (url.pathname.endsWith('/dashboard/net-worth')) return Response.json({ net_worth: 100 })
    if (url.pathname.endsWith('/latest/HUF')) return Response.json({ rates: { HUF: 1 } })
    return Response.json([])
  })
  const recurring = appRoutes[0].children!.find(route => route.path === 'recurring')!
  router = createMemoryRouter([{ element: <Shell />, children: [{ path: 'other', element: <p>Other page</p> }, recurring] }],
    { initialEntries: [path] })
  await act(async () => {
    render(<PrivacyProvider><AlertProvider><RouterProvider router={router} /></AlertProvider></PrivacyProvider>)
  })
  return reads
}

it('refreshes overnight balances when entering Recurring and reuses them on same-day visits', async () => {
  const reads = await open('/other')
  await act(() => vi.advanceTimersByTimeAsync(120_000))
  expect(reads).toEqual({ accounts: 1, schedules: 0 })
  await act(() => router.navigate('/recurring'))
  expect(reads).toEqual({ accounts: 2, schedules: 1 })
  expect(screen.getByText('Starting balance 90 HUF')).toBeInTheDocument()
  await act(() => router.navigate('/other'))
  await act(() => router.navigate('/recurring'))
  expect(reads).toEqual({ accounts: 2, schedules: 2 })
})

it('refreshes the visible planner after the UTC run without discarding the editor draft', async () => {
  const reads = await open('/recurring')
  expect(reads).toEqual({ accounts: 1, schedules: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }))
  fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Draft bill' } })
  await act(() => vi.advanceTimersByTimeAsync(120_000))
  expect(reads).toEqual({ accounts: 2, schedules: 2 })
  expect(screen.getByLabelText('Description (optional)')).toHaveValue('Draft bill')
  expect(screen.getByText('Starting balance 90 HUF')).toBeInTheDocument()
})

it('catches up once on resume, without repeatedly retrying a failed account read', async () => {
  const reads = await open('/recurring', true)
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  await act(() => vi.advanceTimersByTimeAsync(120_000))
  expect(reads).toEqual({ accounts: 1, schedules: 1 })
  visibility.mockReturnValue('visible')
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  expect(reads).toEqual({ accounts: 2, schedules: 2 })
})
