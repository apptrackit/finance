import type { ReactNode } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Analytics } from './Analytics'
import { WIDGET_DEFS } from './widgetConfig'
import type { Account, Transaction } from './types'
import type { CashBalanceComparison } from './cash-balance-comparison'

vi.mock('../../config', () => ({
  API_BASE_URL: '/api',
  apiFetch: vi.fn(() => new Promise(() => {})),
}))
vi.mock('../../context/PrivacyContext', () => ({
  usePrivacy: () => ({ privacyMode: 'visible' }),
}))
vi.mock('./IncomeExpensesTrendChart', () => ({
  IncomeExpensesTrendChart: ({ data }: { data: Array<{ income: number }> }) => (
    <div data-testid="income-expenses-trend" data-income={data.reduce((total, point) => total + point.income, 0)} />
  ),
}))
vi.mock('./IncomeChart', () => ({
  IncomeChart: ({ data }: { data: unknown[] }) => <div data-testid="income-bars" data-points={JSON.stringify(data)} />,
}))
vi.mock('./ExpensesChart', () => ({
  ExpensesChart: ({ data }: { data: unknown[] }) => <div data-testid="expense-bars" data-points={JSON.stringify(data)} />,
}))
vi.mock('./NetWorthTrendChart', () => ({
  NetWorthTrendChart: ({ data, comparison, comparisonDisabledReason, controls }: { controls?: ReactNode; data: Array<{ date: string; balance: number }>; comparison?: CashBalanceComparison; comparisonDisabledReason?: string }) => (
    <div data-testid="cash-trend" data-points={JSON.stringify(data)} data-comparison={JSON.stringify(comparison)} data-disabled-reason={comparisonDisabledReason}>{controls}</div>
  ),
}))

vi.mock('./PerAccountTrendChart', () => ({
  PerAccountTrendChart: ({ account, data }: { account: Account; data: Array<{ date: string; balance: number }> }) => (
    <div data-testid={`account-trend-${account.id}`} data-points={JSON.stringify(data.map(({ date, balance }) => ({ date, balance })))} />
  ),
}))

const accounts: Account[] = [
  { id: 'cash', name: 'Cash', type: 'checking', balance: 100, currency: 'HUF' },
  { id: 'investment', name: 'Investments', type: 'investment', balance: 0, currency: 'HUF' },
]
const posted: Transaction = { id: 'posted', account_id: 'cash', date: '2026-09-15', amount: 100, status: 'posted' }

function upcoming(id: string, date: string, amount = 10, overrides: Partial<Transaction> = {}): Transaction {
  return { id, account_id: 'cash', date, amount, status: 'pending', pending_kind: 'upcoming', ...overrides }
}

function renderAnalytics(upcomingTransactions: Transaction[] = []) {
  return render(<Analytics transactions={[posted]} upcomingTransactions={upcomingTransactions} accounts={accounts} categories={[]} />)
}

function income() {
  return screen.getByText('Income').parentElement?.textContent
}

function showIncomeExpensesTrend() {
  const visibility = JSON.parse(localStorage.getItem('analytics-widget-visibility') || '{}')
  localStorage.setItem('analytics-widget-visibility', JSON.stringify({ ...visibility, 'income-expenses-trend': true }))
}

describe('Analytics Projected mode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 8, 15, 12))
    localStorage.clear()
    localStorage.setItem('analytics-widget-visibility', JSON.stringify(Object.fromEntries(
      WIDGET_DEFS.map(widget => [widget.id, widget.id === 'summary-cards'])
    )))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps Customize out of keyboard navigation until opened and persists independent breakdown switches', () => {
    renderAnalytics()
    expect(screen.queryByRole('switch')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }))
    const panel = within(screen.getByRole('dialog', { name: 'Customize Analytics' }))
    fireEvent.click(panel.getByRole('switch', { name: 'Spending Breakdown' }))
    expect(panel.getByRole('switch', { name: 'Income Breakdown' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText('Spending by category')).toBeVisible()
    expect(JSON.parse(localStorage.getItem('analytics-widget-visibility')!)).toMatchObject({
      'income-breakdown': false, 'spending-breakdown': true,
    })
  })

  it('scopes actual and projected totals and ignores unrelated missing exchange rates', () => {
    render(<Analytics
      accounts={[
        { ...accounts[0], type: 'cash' },
        { id: 'foreign', name: 'Foreign account', type: 'cash', balance: 300, currency: 'EUR' },
      ]}
      transactions={[posted, { ...posted, id: 'foreign-posted', account_id: 'foreign', amount: 300 }]}
      upcomingTransactions={[
        upcoming('cash-upcoming', '2026-09-20'),
        upcoming('foreign-upcoming', '2026-09-21', 50, { account_id: 'foreign' }),
        upcoming('review', '2026-09-20', 20, { pending_kind: 'mcp_review' }),
      ]}
      categories={[]}
    />)
    const select = screen.getByRole('combobox', { name: 'Analytics account' })
    fireEvent.change(select, { target: { value: 'cash' } })
    expect(income()).toContain('+100')
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    expect(income()).toContain('+110')
    fireEvent.change(select, { target: { value: 'all' } })
    expect(screen.getByRole('button', { name: 'Projected (2)' })).toBeInTheDocument()
    expect(screen.getByText(/unavailable until exchange rates recover/)).toBeInTheDocument()
  })

  it('applies the chart range pill to the page filters and returns projected data to Actual in one update', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'cash-balance-trend': true }))
    const onFiltersChange = vi.fn()
    render(<Analytics transactions={[posted]} upcomingTransactions={[upcoming('future', '2026-09-20')]} accounts={accounts} categories={[]}
      filters={{ account: 'all', period: 'month', date: '2026-09-01', pinned: false, mode: 'projected', expenseCategory: 'all', incomeCategory: 'all', resolution: 'quarter' }} onFiltersChange={onFiltersChange} />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Cash balance range' })).getByRole('button', { name: '1Y' }))
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith({ period: 'year', mode: 'actual', resolution: 'default' }, false)
  })

  it('hides the switch and keeps Actual values when only other periods or ineligible rows exist', () => {
    renderAnalytics([
      upcoming('october', '2026-10-01'),
      upcoming('review', '2026-09-15', 20, { pending_kind: 'mcp_review' }),
      upcoming('posted-upcoming', '2026-09-15', 30, { status: 'posted' }),
      upcoming('investment', '2026-09-15', 40, { account_id: 'investment' }),
    ])

    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()
    expect(income()).toContain('+100')
  })

  it('keeps loading and empty views coherent when an upcoming-only month becomes projectable', () => {
    const props = { transactions: [], accounts, categories: [] }
    const { rerender } = render(<Analytics {...props} loading />)
    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()

    rerender(<Analytics {...props} />)
    expect(screen.getByText('No transactions for september')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()

    rerender(<Analytics {...props} upcomingTransactions={[upcoming('only', '2026-09-15')]} />)
    expect(screen.getByRole('button', { name: 'Projected (1)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    expect(income()).toContain('+10')
  })

  it('counts both inclusive month boundaries and uses the same rows for projected totals', () => {
    showIncomeExpensesTrend()
    renderAnalytics([
      upcoming('first', '2026-09-01'),
      upcoming('last', '2026-09-30', 20),
      upcoming('before', '2026-08-31', 30),
      upcoming('after', '2026-10-01', 40),
      upcoming('review', '2026-09-15', 50, { pending_kind: 'mcp_review' }),
    ])

    expect(screen.getByRole('button', { name: 'Projected (2)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Projected (2)' }))
    expect(income()).toContain('+130')
    expect(screen.getByTestId('income-expenses-trend')).toHaveAttribute('data-income', '130')
  })

  it('keeps the same quarter across years and offers only started quarters', () => {
    renderAnalytics()
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    click('Year')
    expect(screen.queryByRole('button', { name: 'Q4' })).toBeNull()
    click('Q3')
    expect(screen.getByText('Jul 1 – Sep 15, 2026')).toBeInTheDocument()
    expect(income()).toContain('100')
    click('Show previous year')
    expect(screen.getByRole('button', { name: 'Q3' })).toHaveAttribute('aria-pressed', 'true')
    click('Q4')
    click('Show next year')
    expect(screen.getByRole('button', { name: 'Full year' })).toHaveAttribute('aria-pressed', 'true')
    click('Month')
    expect(screen.queryByRole('group', { name: 'Quarter' })).toBeNull()
  })

  it('uses inclusive year boundaries and all available dates for All Time', () => {
    renderAnalytics([
      upcoming('first', '2026-01-01'),
      upcoming('last', '2026-12-31', 20),
      upcoming('before', '2025-12-31', 30),
      upcoming('after', '2027-01-01', 40),
    ])

    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))
    expect(screen.getByRole('button', { name: 'Projected (2)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Projected (2)' }))
    expect(income()).toContain('+130')
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }))
    expect(screen.getByRole('button', { name: 'Projected (4)' })).toHaveAttribute('aria-pressed', 'false')
    expect(income()).toContain('+100')
    fireEvent.click(screen.getByRole('button', { name: 'Projected (4)' }))
    expect(income()).toContain('+200')
  })

  it('waits for fresh projection data and skips rows already in posted history', () => {
    const onFiltersChange = vi.fn()
    const props = { transactions: [posted], accounts, categories: [], onFiltersChange,
      filters: { period: 'month', date: '2026-09-01', mode: 'projected', pinned: true, account: 'all',
        expenseCategory: 'all', incomeCategory: 'all', resolution: 'default' } as const,
      upcomingTransactions: [upcoming(posted.id, posted.date, posted.amount), upcoming('future', '2026-09-16', 15)] }
    const { rerender } = render(<Analytics {...props} projectionReady={false} />)
    expect(income()).toContain('+100')
    expect(screen.getByRole('status')).toHaveTextContent('Showing actuals')
    expect(onFiltersChange).not.toHaveBeenCalled()
    rerender(<Analytics {...props} projectionReady />)
    expect(screen.getByRole('button', { name: 'Projected (1)' })).toHaveAttribute('aria-pressed', 'true')
    expect(income()).toContain('+115')
  })

  it('keeps future-dated posted entries out of actual charts and top expenses', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'cash-balance-trend': true, 'top-expenses': true }))
    render(<Analytics transactions={[posted, { ...posted, id: 'late', amount: -10, description: 'Tomorrow', date: '2026-09-16' }]}
      accounts={accounts} categories={[]} />)
    expect(screen.queryByText('Tomorrow')).toBeNull()
    expect(screen.getByTestId('cash-trend').getAttribute('data-points')).not.toContain('2026-09-16')
  })

  it('returns to Actual on month navigation and after the last upcoming row is resolved', () => {
    const item = upcoming('september', '2026-09-15')
    const { rerender } = renderAnalytics([item])
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    expect(income()).toContain('+110')

    fireEvent.click(screen.getByRole('button', { name: 'Show previous month' }))
    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show next month' }))
    expect(screen.getByRole('button', { name: 'Projected (1)' })).toHaveAttribute('aria-pressed', 'false')
    expect(income()).toContain('+100')

    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    rerender(<Analytics transactions={[posted]} upcomingTransactions={[]} accounts={accounts} categories={[]} />)
    expect(screen.queryByRole('button', { name: /Projected/ })).not.toBeInTheDocument()
    expect(income()).toContain('+100')
    rerender(<Analytics transactions={[posted]} upcomingTransactions={[item]} accounts={accounts} categories={[]} />)
    expect(screen.getByRole('button', { name: 'Projected (1)' })).toHaveAttribute('aria-pressed', 'false')
    expect(income()).toContain('+100')
  })
  it('withholds converted charts for missing FX and restores them when rates recover', () => {
    showIncomeExpensesTrend()
    const foreignAccounts = [{ ...accounts[0], currency: 'EUR' }]
    const props = { transactions: [posted], categories: [], accounts: foreignAccounts }
    const { rerender } = render(<Analytics {...props} exchangeRates={{ HUF: 1 }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Missing or invalid exchange rates: EUR')
    expect(screen.queryByTestId('income-expenses-trend')).not.toBeInTheDocument()
    expect(screen.queryByText('Income')).not.toBeInTheDocument()
    rerender(<Analytics {...props} exchangeRates={{ HUF: 1, EUR: 1 / 400 }} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(income()).toContain('40')
    expect(screen.getByTestId('income-expenses-trend')).toHaveAttribute('data-income', '40000')
  })

  it('keeps review drafts outside required projection conversions', () => {
    const foreignAccounts = [...accounts, { ...accounts[0], id: 'eur', currency: 'EUR', exclude_from_net_worth: true, exclude_from_cash_balance: true }]
    render(<Analytics transactions={[posted]} categories={[]} accounts={foreignAccounts}
      upcomingTransactions={[upcoming('review', '2026-09-15', 20, { account_id: 'eur', pending_kind: 'mcp_review' })]} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(income()).toContain('+100')
  })

  it('uses cash exclusions independently from net-worth exclusions and includes cash transfer movements', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify(Object.fromEntries(
      WIDGET_DEFS.map(widget => [widget.id, widget.id === 'cash-balance-trend'])
    )))
    render(<Analytics accounts={[
      { id: 'cash', name: 'Cash', type: 'checking', balance: 1000, currency: 'HUF', exclude_from_net_worth: true },
      { id: 'excluded', name: 'Excluded cash', type: 'checking', balance: 5000, currency: 'HUF', exclude_from_cash_balance: true },
      accounts[1],
    ]} transactions={[
      { id: 'salary', account_id: 'cash', date: '2026-09-01', amount: 500, status: 'posted' },
      { id: 'transfer', account_id: 'cash', date: '2026-09-10', amount: -200, status: 'posted', linked_transaction_id: 'other-leg' },
      { id: 'other-leg', account_id: 'excluded', date: '2026-09-10', amount: 200, status: 'posted', linked_transaction_id: 'transfer' },
    ]} categories={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }))
    const points = JSON.parse(screen.getByTestId('cash-trend').getAttribute('data-points')!)
    expect(points.map((point: { date: string; balance: number }) => ({ date: point.date, balance: point.balance }))).toEqual([
      { date: '2026-09-01', balance: 1200 },
      { date: '2026-09-10', balance: 1000 },
      { date: '2026-09-15', balance: 1000 },
    ])
  })

  it('rebuilds per-account trends from the whole ledger and opens month views on the 1st', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'account-trends': true }))
    const ledger: Transaction[] = [
      { id: 'august', account_id: 'cash', date: '2026-08-10', amount: 300, status: 'posted' },
      { id: 'september', account_id: 'cash', date: '2026-09-05', amount: -100, status: 'posted' },
    ]
    const cash: Account = { id: 'cash', name: 'Cash', type: 'checking', balance: 1000, currency: 'HUF' }
    const filters = (date: string) => ({ account: 'all', period: 'month' as const, date, pinned: false, mode: 'actual' as const, expenseCategory: 'all', incomeCategory: 'all', resolution: 'default' as const })
    const points = () => JSON.parse(screen.getByTestId('account-trend-cash').getAttribute('data-points')!)
    const { rerender } = render(<Analytics accounts={[cash]} transactions={ledger} categories={[]} filters={filters('2026-09-01')} onFiltersChange={vi.fn()} />)
    expect(points()).toHaveLength(15)
    expect(points()[0]).toEqual({ date: '2026-09-01', balance: 1100 })
    expect(points()[4]).toEqual({ date: '2026-09-05', balance: 1000 })
    expect(points().at(-1)).toEqual({ date: '2026-09-15', balance: 1000 })
    // A past month excludes later movements and carries its closing balance to month end.
    rerender(<Analytics accounts={[cash]} transactions={ledger} categories={[]} filters={filters('2026-08-01')} onFiltersChange={vi.fn()} />)
    expect(points()[0]).toEqual({ date: '2026-08-10', balance: 1100 })
    expect(points().at(-1)).toEqual({ date: '2026-08-31', balance: 1100 })
  })

  it('reconstructs actual closes before applying due and future items in reporting and native currencies', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'cash-balance-trend': true, 'account-trends': true }))
    render(<Analytics accounts={[{ ...accounts[0], currency: 'EUR' }]} exchangeRates={{ EUR: 0.0025 }}
      transactions={[{ ...posted, date: '2026-09-10' }, { ...posted, id: 'later', amount: -20, date: '2026-09-14' }]}
      upcomingTransactions={[
        upcoming('overdue', '2026-09-11', -10), upcoming('due', '2026-09-15', 5),
        upcoming('future', '2026-09-17', -25), upcoming('second', '2026-09-17', 10),
        upcoming('review', '2026-09-18', 5000, { pending_kind: 'mcp_review' }),
        upcoming('other-month', '2026-10-01', 80),
      ]} categories={[]} />)
    const points = (chart: string) => JSON.parse(screen.getByTestId(chart).getAttribute('data-points')!)
    const actual = points('cash-trend')
    expect(actual.at(-1)).toMatchObject({ date: '2026-09-15', balance: 40000 })
    fireEvent.click(screen.getByRole('button', { name: 'Projected (4)' }))
    const cash = points('cash-trend')
    expect(cash.slice(0, 5)).toEqual(actual.slice(0, 5))
    expect(cash.slice(-3)).toMatchObject([
      { date: '2026-09-15', balance: 38000, projected: true },
      { date: '2026-09-16', balance: 38000, projected: true },
      { date: '2026-09-17', balance: 32000, projected: true },
    ])
    const native = points('account-trend-cash')
    expect(native.map((point: { balance: number }) => point.balance)).toEqual([120, 120, 120, 120, 100, 95, 95, 80])
  })

  it('leaves completed periods unchanged when projecting overdue transactions', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'cash-balance-trend': true, 'account-trends': true }))
    render(<Analytics accounts={accounts} categories={[]}
      transactions={[{ ...posted, date: '2026-08-03' }, { ...posted, id: 'later', amount: 25 }]}
      upcomingTransactions={[upcoming('overdue', '2026-08-10', -50)]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show previous month' }))
    const points = () => ['cash-trend', 'account-trend-cash'].map(chart => screen.getByTestId(chart).getAttribute('data-points'))
    const actual = points()
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    expect(points()).toEqual(actual)
  })

  it('uses the selected calendar year for category bars and keeps the combined chart unfiltered', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'income-chart': true, 'expenses-chart': true, 'income-expenses-trend': true }))
    render(<Analytics accounts={accounts} categories={[]}
      filters={{ period: 'year', date: '2024-01-01', mode: 'actual', pinned: true, account: 'all', expenseCategory: 'food', incomeCategory: 'salary', resolution: 'default' }}
      transactions={[
        { ...posted, date: '2024-01-01', category_id: 'salary' },
        { ...posted, id: 'leap', date: '2024-02-29', amount: 35, category_id: 'bonus' },
        { ...posted, id: 'dinner', date: '2024-12-31', amount: -65, category_id: 'food' },
        { ...posted, id: 'subscription', date: '2024-12-31', amount: -80, category_id: 'services' },
        { ...posted, id: 'transfer', date: '2024-12-31', amount: -5, category_id: 'food', linked_transaction_id: 'pair' },
        { ...posted, id: 'next', date: '2025-01-01', amount: 50, category_id: 'salary' },
      ]} />)
    const bars = (chart: string) => JSON.parse(screen.getByTestId(chart).getAttribute('data-points')!)
    expect(bars('income-bars')).toHaveLength(12)
    expect(bars('income-bars')[0]).toMatchObject({ key: '2024-01', amount: 100 })
    expect(bars('income-bars')[1].amount).toBe(0)
    expect(bars('expense-bars').at(-1)).toMatchObject({ key: '2024-12', amount: 65 })
    expect(screen.getByTestId('income-expenses-trend')).toHaveAttribute('data-income', '135')
  })

  it('uses the same Monday–Sunday boundaries for partial weeks and includes the end of the month', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'income-chart': true, 'expenses-chart': true, 'income-expenses-trend': true }))
    render(<Analytics accounts={accounts} categories={[]}
      transactions={[{ ...posted, date: '2026-09-06' }, { ...posted, id: 'monday', date: '2026-09-07', amount: 25 }]}
      upcomingTransactions={[upcoming('last', '2026-09-30', 5), upcoming('outside', '2026-10-01', 10)]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    const bars = JSON.parse(screen.getByTestId('income-bars').getAttribute('data-points')!)
    expect(bars[0]).toMatchObject({ label: '1–6', amount: 100 })
    expect(bars[1]).toMatchObject({ label: '7–13', amount: 25 })
    expect(bars.at(-1)).toMatchObject({ label: '28–30', amount: 5 })
    expect(screen.getByTestId('income-expenses-trend')).toHaveAttribute('data-income', '130')
  })

  it('projects only selected-year items from current cash, including a future January 1 payment', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'cash-balance-trend': true, 'expenses-chart': true }))
    render(<Analytics accounts={accounts} categories={[]} transactions={[posted]}
      filters={{ period: 'year', date: '2027-01-01', mode: 'projected', pinned: true, account: 'all', expenseCategory: 'all', incomeCategory: 'all', resolution: 'quarter' }}
      upcomingTransactions={[upcoming('before', '2026-12-31', 150), upcoming('next', '2027-01-01', -20)]} />)
    const bars = JSON.parse(screen.getByTestId('expense-bars').getAttribute('data-points')!)
    expect(bars).toHaveLength(4)
    expect(bars[0]).toMatchObject({ label: 'Q1 2027', amount: 20 })
    const cash = JSON.parse(screen.getByTestId('cash-trend').getAttribute('data-points')!)
    expect(cash).toMatchObject([{ date: '2027-01-01', balance: 80, projected: true }])
  })

  it('keeps older decades and future projected months in All Time without double-counting rows', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify({ 'income-chart': true, 'expenses-chart': true, 'income-expenses-trend': true }))
    render(<Analytics accounts={accounts} categories={[]}
      transactions={[{ ...posted, date: '2002-05-01', amount: -30 }, { ...posted, id: 'recent' }]}
      upcomingTransactions={[upcoming('next', '2027-01-01', 200)]} />)
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    const bars = (chart: string) => JSON.parse(screen.getByTestId(chart).getAttribute('data-points')!)
    expect(bars('expense-bars')[0]).toMatchObject({ key: '2002', amount: 30 })
    expect(bars('income-bars').length).toBeLessThanOrEqual(12)
    expect(bars('income-bars').at(-1).amount).toBe(300)
    expect(screen.getByTestId('income-expenses-trend')).toHaveAttribute('data-income', '300')
  })

  it('requires FX for accounts included in cash even when excluded from net worth', () => {
    render(<Analytics transactions={[]} categories={[]} accounts={[
      { id: 'eur', name: 'Cash', type: 'checking', balance: 100, currency: 'EUR', exclude_from_net_worth: true },
    ]} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Missing or invalid exchange rates: EUR')
  })

  it('provides posted monthly comparison only, disables it in Projected, and preserves quiet-month history', () => {
    localStorage.setItem('analytics-widget-visibility', JSON.stringify(Object.fromEntries(
      WIDGET_DEFS.map(widget => [widget.id, widget.id === 'cash-balance-trend'])
    )))
    const props = { transactions: [{ ...posted, date: '2026-08-01' }], accounts, categories: [] }
    const { rerender } = render(<Analytics {...props} upcomingTransactions={[upcoming('future', '2026-09-20', 5000)]} />)
    expect(screen.getByText('No transactions for september')).toBeInTheDocument()
    const comparison = () => JSON.parse(screen.getByTestId('cash-trend').getAttribute('data-comparison')!)
    expect(comparison().unavailableReason).toBeNull()
    expect(comparison().points[0]).toMatchObject({ selected: 100, previous: 100 })
    expect(screen.getByTestId('cash-trend')).not.toHaveAttribute('data-disabled-reason')
    const points = JSON.parse(screen.getByTestId('cash-trend').getAttribute('data-points')!)
    expect(points[0]).toMatchObject({ date: '2026-09-01', balance: 100 })
    expect(points.at(-1)).toMatchObject({ date: '2026-09-15', balance: 100 })
    expect(points).toHaveLength(15)
    fireEvent.click(screen.getByRole('button', { name: 'Projected (1)' }))
    expect(screen.getByTestId('cash-trend')).toHaveAttribute('data-disabled-reason', 'Switch to Actual to compare previous-month balances.')
    expect(comparison().points[0]).toMatchObject({ selected: 100, previous: 100 })
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))
    expect(comparison()).toMatchObject({ unit: 'year', selectedStart: '2026-01-01', previousStart: '2025-01-01', unavailableReason: 'Not enough cash history to cover the full previous year.' })
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }))
    expect(screen.getByTestId('cash-trend')).not.toHaveAttribute('data-comparison')
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))
    rerender(<Analytics {...props} comparisonReady={false} />)
    expect(screen.getByTestId('cash-trend')).toHaveAttribute('data-disabled-reason', 'Comparison is unavailable until account and transaction history refresh succeeds.')
  })

})
