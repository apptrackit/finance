import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from './DashboardPage'

const state = vi.hoisted(() => ({ hidden: false, netWorthOnly: false, analyticsVisible: true, finance: {} as Record<string, unknown> }))
vi.mock('react-router', async importOriginal => ({
  ...await importOriginal<typeof import('react-router')>(),
  useOutletContext: () => ({ finance: state.finance, masterCurrency: 'HUF', analyticsVisible: state.analyticsVisible }),
}))
vi.mock('../context/PrivacyContext', () => ({ usePrivacy: () => ({ privacyMode: state.hidden ? 'hidden' : 'visible', shouldHideNetWorth: () => state.hidden || state.netWorthOnly }) }))
vi.mock('../components/dashboard-module/TransactionList', () => ({
  TransactionList: ({ dateRange }: { dateRange: { startDate: string; endDate: string } }) =>
    <div>Ledger {dateRange.startDate} – {dateRange.endDate}</div>,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 15, 12))
  state.hidden = false
  state.netWorthOnly = false
  state.analyticsVisible = true
  const loaded = { loaded: true, loading: false, stale: false, error: false }
  state.finance = {
    accounts: [{ id: 'cash', name: 'Cash account', balance: 100000, currency: 'HUF', type: 'cash' }],
    transactions: [{ id: 'income', account_id: 'cash', amount: 50000 }, { id: 'expense', account_id: 'cash', amount: -20000 }],
    upcomingTransactions: [{ id: 'upcoming', account_id: 'cash', amount: -1000, date: '2026-10-20', pending_kind: 'upcoming' },
      { id: 'draft', account_id: 'cash', amount: -9000, date: '2026-10-20', pending_kind: 'mcp_review' }],
    categories: [], netWorth: 100000, investmentValue: 5000, usableExchangeRates: { HUF: 1 }, netWorthMissingCurrencies: [], investmentMissingCurrencies: [], handleDataChange: vi.fn(),
    dataStatus: Object.fromEntries(['accounts', 'transactions', 'upcoming', 'categories', 'netWorth', 'investment', 'exchangeRates'].map(key => [key, loaded])),
  }
})
afterEach(() => vi.useRealTimers())
const mount = (path = '/dashboard?from=2026-10-01&to=2026-10-31') => render(<MemoryRouter initialEntries={[path]}><DashboardPage /></MemoryRouter>)

describe('dashboard summary', () => {
  it('omits empty upcoming and investment details', () => {
    state.finance.upcomingTransactions = []
    state.finance.investmentValue = 0
    mount()
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).not.toHaveTextContent(/upcoming|Incl\./i)
  })

  it('shows current balances, period activity, and only upcoming cash changes', () => {
    mount()
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(summary).toHaveTextContent('105 000 HUF')
    expect(summary).toHaveTextContent('Incl. 5 000 HUF investments')
    expect(summary).toHaveTextContent('100 000 HUF')
    const projection = within(summary).getByRole('button', { name: /After 1 upcoming/ })
    expect(projection).toHaveTextContent('99 000 HUF')
    expect(projection).toHaveTextContent('−1 000 HUF · Through Oct 20')
    fireEvent.click(projection)
    expect(screen.getByRole('dialog')).toHaveTextContent('Closing 99 000 HUF')
    expect(summary).toHaveTextContent('40% of income spent')
    expect(summary).toHaveTextContent('30 000 HUF')
    expect(summary).not.toHaveTextContent('−9 000')
    expect(summary).not.toHaveTextContent('+0 upcoming')
    expect(summary).not.toHaveTextContent('Spent')
    expect(summary).toHaveTextContent('Expense')
    expect(within(summary).getAllByText('+50 000', { exact: false }).some(element => element.classList.contains('text-success'))).toBe(true)
    expect(within(summary).getAllByText('−20 000', { exact: false }).some(element => element.classList.contains('text-destructive'))).toBe(true)
    expect(summary).toHaveTextContent('−1 000 upcoming')
    expect(screen.getByRole('button', { name: /Choose period: October 2026/ })).toBeInTheDocument()
  })

  it('masks balances, cash deltas, leftovers, ratios, and the spending bar', () => {
    state.hidden = true
    mount()
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(summary).not.toHaveTextContent(/Cash account|105 000|100 000|99 000|30 000|40%|−1 000/)
    const projection = within(summary).getByRole('button', { name: /After 1 upcoming/ })
    expect(projection).toBeDisabled()
    fireEvent.click(projection)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(summary).toHaveTextContent('••%')
    expect(within(summary).queryByRole('button', { name: 'Show net worth' })).not.toBeInTheDocument()
    for (const bar of within(summary).getAllByTestId(/-(posted|upcoming)-bar$/)) expect(bar).toHaveStyle({ width: '0%' })
  })

  it('supports the separate startup net-worth preference without hiding cash', () => {
    state.netWorthOnly = true
    mount()
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(summary).not.toHaveTextContent('105 000')
    expect(summary).toHaveTextContent('100 000')
    expect(within(summary).getByRole('button', { name: /After 1 upcoming/ })).toHaveTextContent('99 000 HUF')
    fireEvent.click(screen.getByRole('button', { name: 'Show net worth' }))
    expect(summary).toHaveTextContent('105 000')
  })

  it('uses the balance detail row for an investment load failure and keeps cash visible', () => {
    const statuses = state.finance.dataStatus as Record<string, object>
    statuses.investment = { loaded: false, loading: false, stale: false, error: true }
    state.finance.investmentValue = null
    state.finance.upcomingTransactions = []
    mount()

    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    const status = within(summary).getByRole('status')
    expect(status).toHaveTextContent('Data unavailable.')
    expect(status.parentElement).toHaveClass('dashboard-balance-detail')
    expect(status.closest('.dashboard-summary-balance')).toHaveTextContent('Net worth')
    expect(within(summary).getByText('100 000')).toBeVisible()
  })

  it('keeps native values and makes required missing-rate totals unavailable', () => {
    state.finance.accounts = [{ id: 'cash', name: 'Foreign account', balance: 10, currency: 'MXN', type: 'cash' }]
    state.finance.netWorth = null
    state.finance.netWorthMissingCurrencies = ['MXN']
    mount()
    expect(screen.getByRole('alert')).toHaveTextContent('MXN')
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).toHaveTextContent('Unavailable')
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).not.toHaveTextContent('40%')
    expect(screen.getByTestId('income-posted-bar')).toHaveStyle({ width: '0%' })
    expect(screen.getByTestId('expense-posted-bar')).toHaveStyle({ width: '0%' })
    const projection = screen.getByRole('button', { name: /After 1 upcoming/ })
    expect(projection).toHaveTextContent('Projection unavailable')
    fireEvent.click(projection)
    const dialog = screen.getByRole('dialog')
    expect(dialog).not.toHaveTextContent('Lowest balance')
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Projection account' }), { target: { value: 'cash' } })
    expect(dialog).toHaveTextContent('Closing −990 MXN')
    expect(dialog).toHaveTextContent('Lowest balance −990 MXN · Oct 20')
  })

  it('compares posted and upcoming amounts on one scale without including MCP drafts', () => {
    state.finance.upcomingTransactions = [...state.finance.upcomingTransactions as object[],
      { id: 'incoming', account_id: 'cash', amount: 50000, date: '2026-10-20', pending_kind: 'upcoming' }]
    mount()
    expect(screen.getByTestId('income-posted-bar')).toHaveStyle({ width: '50%' })
    expect(screen.getByTestId('income-upcoming-bar')).toHaveStyle({ width: '50%' })
    expect(screen.getByTestId('expense-posted-bar')).toHaveStyle({ width: '20%' })
    expect(screen.getByTestId('expense-upcoming-bar')).toHaveStyle({ width: '1%' })
  })

  it.each([
    [0, -20000, '0%', '100%'],
    [10000, -20000, '50%', '100%'],
    [0.5, -0.25, '100%', '50%'],
    [0, 0, '0%', '0%'],
  ])('keeps bars finite with income %s and expense %s', (income, expense, incomeWidth, expenseWidth) => {
    state.finance.transactions = [{ id: 'income', account_id: 'cash', amount: income }, { id: 'expense', account_id: 'cash', amount: expense }]
    state.finance.upcomingTransactions = []
    mount()
    expect(screen.getByTestId('income-posted-bar')).toHaveStyle({ width: incomeWidth })
    expect(screen.getByTestId('expense-posted-bar')).toHaveStyle({ width: expenseWidth })
  })

  it('flags a negative daily close on one account even when combined cash stays positive', () => {
    state.finance.accounts = [...state.finance.accounts as object[],
      { id: 'eur', name: 'Euro', type: 'cash', currency: 'EUR', balance: 10 }]
    state.finance.usableExchangeRates = { HUF: 1, EUR: 1 / 400 }
    state.finance.upcomingTransactions = [
      { id: 'bill', account_id: 'eur', amount: -17, date: '2026-10-18', pending_kind: 'upcoming' },
      { id: 'pay', account_id: 'eur', amount: 25, date: '2026-10-19', pending_kind: 'upcoming' },
    ]
    mount()
    const tile = screen.getByRole('button', { name: /After 2 upcoming/ })
    expect(tile).toHaveTextContent('107 200 HUF')
    expect(tile).toHaveTextContent('1 shortfall')
    fireEvent.click(tile)
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.click(dialog.getByRole('button', { name: /Euro · Oct 18/ }))
    expect(dialog.getByRole('combobox')).toHaveValue('eur')
    expect(dialog.getByText(/Lowest balance/)).toHaveTextContent('−7 EUR · Oct 18')
  })

  it('does not subtract a confirmed payment again while upcoming rows refresh', () => {
    const statuses = state.finance.dataStatus as Record<string, object>
    statuses.upcoming = { loaded: true, loading: true, stale: false, error: false }
    mount()
    expect(screen.queryByRole('button', { name: /After .* upcoming/ })).toBeNull()
    expect(screen.getByTestId('expense-upcoming-bar')).toHaveStyle({ width: '0%' })
  })

  it('keeps whole amounts static and limits hover values to two decimals', () => {
    state.finance.accounts = [{ id: 'cash', name: 'Cash', balance: 100.436996587, currency: 'HUF', type: 'cash' }]
    state.finance.upcomingTransactions = [{ id: 'next', account_id: 'cash', amount: -0.15, date: '2026-10-17', pending_kind: 'upcoming' }]
    mount()
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(summary).toHaveTextContent('100 HUF')
    expect(summary).toHaveTextContent('0 upcoming')
    const cash = within(summary).getByTitle('100,44')
    expect(cash).not.toHaveAttribute('tabindex')
    fireEvent.click(cash)
    expect(cash).not.toHaveFocus()
    expect(cash).toHaveTextContent(/^100$/)
    const projection = within(summary).getByRole('button', { name: /After 1 upcoming/ })
    expect(within(projection).getByTitle('100,29')).toHaveTextContent(/^100$/)
    expect(within(summary).getAllByTitle('−0,15')).toHaveLength(2)
  })

  it('keeps the original signs and computes leftover before dropping fractions', () => {
    state.finance.investmentValue = 5000.89
    state.finance.transactions = [{ account_id: 'cash', amount: 50000.12 }, { account_id: 'cash', amount: -20000.90765 }]
    mount()
    const summary = within(screen.getByRole('region', { name: 'Dashboard summary' }))
    expect(summary.getByTitle('105 000,89')).toHaveTextContent(/^105 000$/)
    expect(summary.getByTitle('5 000,89')).toHaveTextContent(/^5 000$/)
    expect(summary.getByTitle('+50 000,12')).toHaveTextContent(/^\+50 000$/)
    expect(summary.getByTitle('−20 000,91')).toHaveTextContent(/^−20 000$/)
    expect(summary.getByTitle('29 999,21')).toHaveTextContent(/^29 999$/)
  })

  it.each([true, false])('omits private hover values with full privacy %s', hidden => {
    state.hidden = hidden
    state.netWorthOnly = true
    state.finance.investmentValue = 5000.89
    state.finance.transactions = [{ account_id: 'cash', amount: 50000.12 }]
    mount()
    const summary = within(screen.getByRole('region', { name: 'Dashboard summary' }))
    expect(summary.queryByTitle(/5 000,89/)).toBeNull()
    expect(summary.queryAllByTitle('+50 000,12')).toHaveLength(hidden ? 0 : 1)
  })

  it('does not represent unavailable upcoming data as a projection', () => {
    const statuses = state.finance.dataStatus as Record<string, object>
    statuses.upcoming = { loaded: false, loading: false, stale: false, error: true }
    mount()
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).toHaveTextContent('Upcoming unavailable')
    expect(screen.getByTestId('income-upcoming-bar')).toHaveStyle({ width: '0%' })
    expect(screen.getByTestId('expense-upcoming-bar')).toHaveStyle({ width: '0%' })
  })

  it.each(['upcoming', 'accounts'])('hides the cash projection if %s are stale', key => {
    const statuses = state.finance.dataStatus as Record<string, object>
    statuses[key] = { loaded: true, loading: false, stale: true, error: true }
    mount()
    expect(screen.queryByRole('button', { name: /After .* upcoming/ })).not.toBeInTheDocument()
  })

  it('projects overdue estimates today and future payments across months in both master and account currency', () => {
    state.finance.accounts = [...state.finance.accounts as object[],
      { id: 'eur', name: 'Euro', type: 'cash', currency: 'EUR', balance: 12.5, is_locked: true, exclude_from_net_worth: true }]
    state.finance.usableExchangeRates = { HUF: 1, EUR: 1 / 400 }
    state.finance.upcomingTransactions = [
      { id: 'refund', account_id: 'eur', amount: 2.5, date: '2026-11-03', status: 'pending', pending_kind: 'upcoming' },
      { id: 'plan', account_id: 'eur', amount: -8.25, date: '2026-10-11', status: 'pending', pending_kind: 'upcoming',
        description: 'Studio', occurrence_date: '2026-10-11' },
    ]
    mount()
    const tile = screen.getByRole('button', { name: /After 2 upcoming/ })
    expect(tile).toHaveTextContent('102 700 HUF')
    expect(tile).toHaveTextContent('−2 300 HUF · Through Nov 3')
    expect(screen.getByText('−3 300 upcoming')).toBeVisible()
    expect(screen.getByTestId('income-upcoming-bar')).toHaveStyle({ width: '0%' })
    fireEvent.click(tile)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Lowest balance 101 700 HUF · Today')
    expect(dialog).toHaveTextContent('Euro · Locked · Estimate · Due Oct 11')
    expect(dialog).toHaveTextContent('≈ −3 300 HUF')
    expect(dialog).toHaveTextContent('Closing 102 700 HUF')
    const scope = within(dialog).getByRole('combobox', { name: 'Projection account' })
    fireEvent.change(scope, { target: { value: 'eur' } })
    expect(dialog).toHaveTextContent('Closing 4,25 EUR')
    expect(dialog).toHaveTextContent('Closing 6,75 EUR')
    expect(dialog).not.toHaveTextContent('102 700')
    fireEvent.change(scope, { target: { value: 'cash' } })
    expect(dialog).toHaveTextContent('No upcoming payments on this account.')
    expect(dialog).not.toHaveTextContent('Studio')
  })
})


describe('dashboard period context', () => {
  it.each([
    ['/dashboard', '/analytics?month=2026-10'],
    ['/dashboard?from=2026-09-01&to=2026-09-30', '/analytics?month=2026-09'],
    ['/dashboard?range=allTime', '/analytics?period=allTime'],
  ])('links %s to the matching Analytics period', (path, target) => {
    mount(path)
    expect(screen.getByRole('link', { name: 'Review this period in Analytics' })).toHaveAttribute('href', target)
  })

  it.each([
    ['/dashboard', false],
    ['/dashboard?from=2026-09-12&to=2026-09-30', true],
  ] as const)('omits Review when Analytics is hidden or the dates are unsupported (%s)', (path, visible) => {
    state.analyticsVisible = visible
    mount(path)
    expect(screen.queryByRole('link', { name: /Review/ })).not.toBeInTheDocument()
  })

  it.each([true, false])('keeps the previous period attached to retained rows while switching months (failed: %s)', error => {
    const statuses = state.finance.dataStatus as Record<string, object>
    statuses.transactions = { loaded: true, loading: !error, stale: true, error }
    state.finance.transactionPeriod = { startDate: '2026-09-01', endDate: '2026-09-30' }
    mount('/dashboard')
    expect(screen.getByRole('button', { name: 'Choose period: October 2026' })).toBeVisible()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(error ? 'Couldn’t load the selected period.' : 'Loading the selected period…')
    expect(status).toHaveTextContent('Showing 2026-09-01 – 2026-09-30.')
    expect(screen.getByText('Ledger 2026-09-01 – 2026-09-30')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'September activity' })).toBeVisible()
    expect(screen.getByTestId('expense-upcoming-bar')).toHaveStyle({ width: '0%' })
    expect(screen.queryByRole('link', { name: /Review/ })).not.toBeInTheDocument()
  })

  it.each([
    ['Previous period', 'September activity', 'Next period'],
    ['Next period', 'November activity', 'Previous period'],
  ])('restores the current-month countdown after using %s and returning', (away, heading, back) => {
    mount('/dashboard')
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    fireEvent.click(screen.getByRole('button', { name: away }))
    expect(within(summary).getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(summary).not.toHaveTextContent(/days? left/)
    fireEvent.click(screen.getByRole('button', { name: back }))
    expect(within(summary).getByRole('heading', { name: 'October so far' })).toBeInTheDocument()
    expect(summary).toHaveTextContent('16 days left')
  })

  it('restores the countdown when selecting the current month in the month picker', () => {
    mount('/dashboard?from=2026-09-01&to=2026-09-30')
    fireEvent.click(screen.getByRole('button', { name: 'Choose period: September 2026' }))
    fireEvent.click(screen.getByRole('button', { name: 'Oct', exact: true }))
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).toHaveTextContent('16 days left')
  })

  it('keeps the countdown hidden when applying the same dates through Custom', () => {
    mount('/dashboard')
    fireEvent.click(screen.getByRole('button', { name: 'Choose period: October 2026' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Custom', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply timeframe' }))
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(within(summary).getByRole('heading', { name: 'October activity' })).toBeInTheDocument()
    expect(summary).not.toHaveTextContent(/days? left/)
  })

  it.each([
    ['/dashboard', 'October so far', '16 days left'],
    ['/dashboard?from=2026-10-01&to=2026-10-31', 'October activity', null],
    ['/dashboard?from=2026-10-10&to=2026-10-20', 'Period activity', null],
    ['/dashboard?from=2026-09-20&to=2026-11-10', 'Period activity', null],
    ['/dashboard?from=2026-09-01&to=2026-09-30', 'September activity', null],
    ['/dashboard?from=2026-11-01&to=2026-11-30', 'November activity', null],
    ['/dashboard?range=allTime', 'All time', null],
    ['/dashboard?from=2026-10-10&to=2026-10-20&view=calendar', 'October activity', null],
  ])('shows accurate period context for %s', (path, heading, countdown) => {
    mount(path)
    const summary = screen.getByRole('region', { name: 'Dashboard summary' })
    expect(within(summary).getByRole('heading', { name: heading })).toBeInTheDocument()
    if (countdown) expect(summary).toHaveTextContent(countdown)
    else expect(summary).not.toHaveTextContent(/days? left/)
  })

  it.each([
    [new Date(2026, 9, 25, 23, 59), '6 days left'],
    [new Date(2026, 9, 30, 23, 59), '1 day left'],
    [new Date(2026, 9, 31, 23, 59), '0 days left'],
    [new Date(2024, 1, 28, 23, 59), '1 day left'],
    [new Date(2026, 11, 31, 23, 59), '0 days left'],
    [new Date(2027, 0, 1, 0, 1), '30 days left'],
  ])('counts local calendar days at %s', (now, countdown) => {
    vi.setSystemTime(now)
    mount('/dashboard')
    expect(screen.getByRole('region', { name: 'Dashboard summary' })).toHaveTextContent(countdown)
  })
})
