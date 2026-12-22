import { availableQuarters, type AnalyticsFilters, type FilterChange } from '../../navigation/filters'
import { convertCurrency, sumConversions } from '../../../../shared/currency'
import { MissingExchangeRates } from '../common/MissingExchangeRates'
import { FinancePageLoader } from '../common/FinancePageLoader'
import { FinanceDataBoundary } from '../common/FinanceDataStatus'
import type { useFinancialOutlookData } from '../../hooks/useFinancialOutlookData'
import { useState, useMemo, useEffect, useCallback } from 'react'
import { Card, CardContent } from '../common/card'
import { AccountFilterSelect } from '../common/AccountFilterSelect'
import { Button } from '../common/button'
import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { loadWidgetVisibility, saveWidgetVisibility, type WidgetId } from './widgetConfig'
import { WidgetConfigPanel } from './WidgetConfigPanel'
import { format, parseISO, subMonths, addMonths, startOfMonth, endOfMonth, subYears, addYears, startOfYear, endOfYear, startOfQuarter, endOfQuarter, setQuarter } from 'date-fns'
import { API_BASE_URL, apiFetch } from '../../config'
import { convertToMasterCurrency as convertUtil } from './utils'
import { buildReview } from './period-review'
import { PeriodReviewPanel } from './PeriodReviewPanel'
import { FinancialOutlook } from './FinancialOutlook'
import { NetWorthTrendChart } from './NetWorthTrendChart'
import { AreaChartRanges } from '../common/area-chart-ranges'
import { IncomeChart } from './IncomeChart'
import { ExpensesChart } from './ExpensesChart'
import {
  IncomeExpensesTrendChart,
  type IncomeExpensesTrendResolution,
} from './IncomeExpensesTrendChart'
import { PerAccountTrendChart } from './PerAccountTrendChart'
import { MoneyMapChart } from './MoneyMapChart'
import { TopExpensesList } from './TopExpensesList'
import type { Transaction, Category, Account, TimePeriod, FinancialOutlookSnapshot } from './types'
import { isUpcomingProjectionTransaction } from '../../lib/transaction-review'
import { buildCashBalanceComparison } from './cash-balance-comparison'
import { buildBalanceTrend } from './cash-balance-trend'
import { buildFlowTrends } from './cash-flow-trend'
import { sumAmounts } from '../../lib/amount'

type AnalyticsProps = {
  transactions: Transaction[]
  upcomingTransactions?: Transaction[]
  categories: Category[]
  accounts: Account[]
  masterCurrency?: string
  exchangeRates?: Record<string, number>
  loading?: boolean
  onRetryRates?: () => void
  filters?: AnalyticsFilters
  onFiltersChange?: FilterChange<AnalyticsFilters>
  projectionReady?: boolean
  comparisonReady?: boolean
  outlook?: ReturnType<typeof useFinancialOutlookData>
}

export function Analytics({
  transactions: allTransactions,
  upcomingTransactions: allUpcomingTransactions = [],
  categories,
  accounts: allAccounts,
  masterCurrency = 'HUF',
  exchangeRates = {},
  loading = false,
  onRetryRates,
  filters,
  onFiltersChange,
  projectionReady = true,
  comparisonReady = true,
  outlook,
}: AnalyticsProps) {
  const [localFilters, setLocalFilters] = useState<AnalyticsFilters>(() => ({
    period: 'month', date: format(startOfMonth(new Date()), 'yyyy-MM-dd'), pinned: false,
    account: 'all', mode: 'actual', expenseCategory: 'all', incomeCategory: 'all', resolution: 'default',
  }))
  const viewFilters = filters ?? localFilters
  const changeFilters = useCallback((patch: Partial<AnalyticsFilters>, replace = false) => {
    if (onFiltersChange) onFiltersChange(patch, replace)
    else setLocalFilters(previous => ({ ...previous, ...patch }))
  }, [onFiltersChange])
  const accountFilter = viewFilters.account
  const accounts = useMemo(() => accountFilter === 'all' ? allAccounts
    : allAccounts.filter(account => account.id === accountFilter), [allAccounts, accountFilter])
  const today = format(new Date(), 'yyyy-MM-dd')
  const transactions = useMemo(() => allTransactions.filter(tx =>
    (!tx.status || tx.status === 'posted') && tx.date <= today && (accountFilter === 'all' || tx.account_id === accountFilter)
  ), [allTransactions, accountFilter, today])
  const upcomingTransactions = useMemo(() => accountFilter === 'all' ? allUpcomingTransactions
    : allUpcomingTransactions.filter(tx => tx.account_id === accountFilter), [allUpcomingTransactions, accountFilter])
  const period = viewFilters.period
  const projectionMode = viewFilters.mode
  const selectedExpenseCategory = viewFilters.expenseCategory
  const selectedIncomeCategory = viewFilters.incomeCategory
  const selectedDate = useMemo(() => parseISO(viewFilters.date), [viewFilters.date])
  const quarterCount = availableQuarters(selectedDate, new Date())
  const quarter = period === 'year' && viewFilters.quarter && viewFilters.quarter <= quarterCount ? viewFilters.quarter : undefined
  const incomeExpensesTrendResolution = viewFilters.resolution
  const setProjectionMode = (mode: AnalyticsFilters['mode']) => changeFilters({ mode })
  const setSelectedExpenseCategory = (expenseCategory: string) => changeFilters({ expenseCategory })
  const setSelectedIncomeCategory = (incomeCategory: string) => changeFilters({ incomeCategory })
  const setIncomeExpensesTrendResolution = (resolution: IncomeExpensesTrendResolution) => changeFilters({ resolution })
  const [isConfigOpen, setIsConfigOpen] = useState(false)
  const [widgetVisibility, setWidgetVisibility] = useState<Record<WidgetId, boolean>>(loadWidgetVisibility)

  const toggleWidget = (id: WidgetId) => {
    setWidgetVisibility(prev => {
      const next = { ...prev, [id]: !prev[id] }
      saveWidgetVisibility(next)
      return next
    })
  }

  const show = (id: WidgetId) => widgetVisibility[id] && (conversionsAvailable || id === 'account-trends' || id === 'ai-financial-forecast')

  const customDateRange = useMemo(() => {
    if (period === 'month') {
      return {
        startDate: format(startOfMonth(selectedDate), 'yyyy-MM-dd'),
        endDate: format(endOfMonth(selectedDate), 'yyyy-MM-dd')
      }
    }
    if (quarter) {
      const date = setQuarter(selectedDate, quarter)
      return {
        startDate: format(startOfQuarter(date), 'yyyy-MM-dd'),
        endDate: format(endOfQuarter(date), 'yyyy-MM-dd')
      }
    }
    if (period === 'year') {
      return {
        startDate: format(startOfYear(selectedDate), 'yyyy-MM-dd'),
        endDate: format(endOfYear(selectedDate), 'yyyy-MM-dd')
      }
    }
    return { startDate: '2000-01-01', endDate: format(new Date(), 'yyyy-MM-dd') }
  }, [period, selectedDate, quarter])

  const projectableUpcomingTransactions = useMemo(() => {
    if (!projectionReady) return []
    const cashIds = new Set(accounts.filter(account => account.type !== 'investment').map(account => account.id))
    const postedIds = new Set(transactions.map(tx => tx.id))
    // All Time uses the same unbounded date range as the analytics totals.
    return upcomingTransactions.filter(transaction =>
      transaction.status === 'pending' &&
      isUpcomingProjectionTransaction(transaction) &&
      cashIds.has(transaction.account_id) && !postedIds.has(transaction.id) &&
      (period === 'allTime' || (transaction.date >= customDateRange.startDate && transaction.date <= customDateRange.endDate))
    )
  }, [upcomingTransactions, transactions, accounts, period, customDateRange, projectionReady])

  const hasProjection = projectableUpcomingTransactions.length > 0
  const isProjected = hasProjection && projectionMode === 'projected'

  useEffect(() => {
    if (projectionReady && !hasProjection && projectionMode === 'projected') changeFilters({ mode: 'actual' }, true)
  }, [hasProjection, projectionMode, projectionReady, changeFilters])

  const transactionsForAnalytics = useMemo(() => {
    return isProjected ? [...transactions, ...projectableUpcomingTransactions] : transactions
  }, [isProjected, transactions, projectableUpcomingTransactions])
  const requiredConversions = sumConversions([
    ...accounts.filter(account => account.type !== 'investment' && (!account.exclude_from_net_worth || !account.exclude_from_cash_balance))
      .map(account => convertCurrency(account.balance, account.currency, masterCurrency, exchangeRates)),
    ...transactionsForAnalytics.filter(transaction => accounts.find(account => account.id === transaction.account_id)?.type !== 'investment')
      .map(transaction => {
        const account = accounts.find(account => account.id === transaction.account_id)
        return convertCurrency(transaction.amount, account?.currency || '', masterCurrency, exchangeRates)
      }),
  ])
  const conversionsAvailable = requiredConversions.value !== null

  const [outlookHistory, setOutlookHistory] = useState<FinancialOutlookSnapshot[]>(outlook?.data?.snapshots ?? [])
  const [selectedOutlookId, setSelectedOutlookId] = useState<string | null>(outlook?.data?.latestId ?? null)
  const [outlookNextCursor, setOutlookNextCursor] = useState<string | null>(outlook?.data?.nextCursor ?? null)
  const [outlookLoading, setOutlookLoading] = useState(true)

  const usesSharedOutlook = outlook !== undefined
  useEffect(() => {
    if (!outlook?.data) return
    const snapshot = outlook.data
    setOutlookHistory(snapshot.snapshots)
    setOutlookNextCursor(snapshot.nextCursor)
    setSelectedOutlookId(previous => snapshot.snapshots.some(item => item.id === previous) ? previous : snapshot.latestId)
  }, [outlook?.data])

  // Standalone Analytics consumers retain their existing fetch contract.
  // Routed pages use the snapshot held by App, including its initial-load gate.
  useEffect(() => {
    if (usesSharedOutlook) return
    const fetchOutlooks = async () => {
      try {
        const [latestRes, historyRes] = await Promise.all([
          apiFetch(`${API_BASE_URL}/financial-outlook/latest`),
          apiFetch(`${API_BASE_URL}/financial-outlook-snapshots?limit=20`),
        ])
        if (!latestRes.ok || !historyRes.ok) return
        const [{ snapshot: latest }, history] = await Promise.all([
          latestRes.json() as Promise<{ snapshot: FinancialOutlookSnapshot | null }>,
          historyRes.json() as Promise<{ snapshots: FinancialOutlookSnapshot[]; next_cursor: string | null }>,
        ])
        const snapshots = latest && !history.snapshots.some(item => item.id === latest.id)
          ? [latest, ...history.snapshots]
          : history.snapshots
        setOutlookHistory(snapshots)
        setSelectedOutlookId(latest?.id || snapshots[0]?.id || null)
        setOutlookNextCursor(history.next_cursor)
      } catch (error) {
        console.error('Failed to fetch financial outlook:', error)
      } finally {
        setOutlookLoading(false)
      }
    }
    fetchOutlooks()
  }, [usesSharedOutlook])

  const loadMoreOutlooks = async () => {
    if (!outlookNextCursor) return
    try {
      const response = await apiFetch(`${API_BASE_URL}/financial-outlook-snapshots?limit=20&cursor=${encodeURIComponent(outlookNextCursor)}`)
      if (!response.ok) return
      const history = await response.json() as { snapshots: FinancialOutlookSnapshot[]; next_cursor: string | null }
      setOutlookHistory(previous => [...previous, ...history.snapshots.filter(item => !previous.some(existing => existing.id === item.id))])
      setOutlookNextCursor(history.next_cursor)
    } catch (error) {
      console.error('Failed to load older financial outlooks:', error)
    }
  }

  const selectedOutlook = outlookHistory.find(item => item.id === selectedOutlookId) || outlookHistory[0] || null

  // Wrapper for convertToMasterCurrency utility
  const convertToMasterCurrency = useCallback(
    (amount: number, accountId: string): number => {
      const value = convertUtil(amount, accountId, accounts, exchangeRates, masterCurrency)
      // Every converted calculation is gated by requiredConversions below.
      if (value === null) throw new Error('Exchange rate unavailable')
      return value
    },
    [accounts, exchangeRates, masterCurrency]
  )

  const convertToHuf = useCallback((amount: number, accountId: string): number | null => {
    const account = allAccounts.find(item => item.id === accountId)
    if (!account) return null
    if (account.currency === 'HUF') return amount
    return convertCurrency(amount, account.currency, 'HUF', exchangeRates, masterCurrency).value
  }, [allAccounts, exchangeRates, masterCurrency])

  // Filter transactions by period (exclude investment accounts only)
  const filteredTransactions = useMemo(() => {
    return transactionsForAnalytics.filter(tx => {
      const account = accounts.find(a => a.id === tx.account_id)
      
      // Exclude investment account transactions
      if (account?.type === 'investment') return false
      
      switch (period) {
        case 'month':
        case 'year':
          return tx.date >= customDateRange.startDate && tx.date <= customDateRange.endDate
        case 'allTime':
        default:
          return true
      }
    })
  }, [transactionsForAnalytics, period, accounts, customDateRange])

  const review = useMemo(() => buildReview({
    accounts, categories, today, period, ...customDateRange, projected: isProjected, comparisonReady,
    selected: conversionsAvailable ? filteredTransactions : [],
    history: conversionsAvailable ? transactions : [],
    convert: convertToMasterCurrency,
  }), [accounts, categories, today, period, customDateRange, isProjected, comparisonReady,
    conversionsAvailable, filteredTransactions, transactions, convertToMasterCurrency])
  const totalIncome = review.income.total.current.value
  const totalExpenses = review.expense.total.current.value
  const categoryData = review.expense.distribution
  const incomeCategoryData = review.income.distribution

  // Cash exclusions are separate from net-worth exclusions, matching AI cash history.
  const displayedCashBalanceData = useMemo(() => {
    if (!conversionsAvailable) return []
    const cashAccounts = accounts.filter(account => account.type !== 'investment' && !account.exclude_from_cash_balance)
    const cashIds = new Set(cashAccounts.map(account => account.id))
    return buildBalanceTrend({
      ...customDateRange, period, today,
      currentBalance: sumAmounts(cashAccounts.map(account => convertToMasterCurrency(account.balance, account.id))),
      transactions: transactionsForAnalytics.filter(tx => cashIds.has(tx.account_id)),
      amountOf: tx => convertToMasterCurrency(tx.amount, tx.account_id),
    })
  }, [conversionsAvailable, transactionsForAnalytics, accounts, period, today, customDateRange, convertToMasterCurrency])

  const cashBalanceComparison = useMemo(() => period === 'allTime' ? undefined : buildCashBalanceComparison({
    accounts, transactions, unit: period, quarter, selectedDate: customDateRange.startDate, today, masterCurrency, exchangeRates,
  }), [period, quarter, accounts, transactions, customDateRange.startDate, today, masterCurrency, exchangeRates])
  const cashComparisonDisabledReason = isProjected ? `Switch to Actual to compare previous-${period === 'year' ? 'year' : 'month'} balances.`
    : !comparisonReady ? 'Comparison is unavailable until account and transaction history refresh succeeds.' : undefined

  // Per-account trends stay in their native currency even when the reporting rate is missing.
  const perAccountTrendData = useMemo(() => {
    const byAccount = new Map<string, Transaction[]>()
    for (const tx of transactionsForAnalytics) {
      const ledger = byAccount.get(tx.account_id) ?? []
      ledger.push(tx)
      byAccount.set(tx.account_id, ledger)
    }
    return accounts.flatMap(account => {
      if (account.type === 'investment') return []
      const ledger = byAccount.get(account.id) ?? []
      if (!ledger.some(tx => period === 'allTime' ||
        (tx.date >= customDateRange.startDate && tx.date <= customDateRange.endDate))) return []
      const data = buildBalanceTrend({
        ...customDateRange, period, today, currentBalance: account.balance, transactions: ledger, amountOf: tx => tx.amount,
      })
      return [{ account, data }]
    })
  }, [accounts, transactionsForAnalytics, period, today, customDateRange])

  const expenseCategories = useMemo(() => categories.filter(c => c.type === 'expense'), [categories])
  const incomeCategories = useMemo(() => categories.filter(c => c.type === 'income'), [categories])

  const { incomeChartData, expensesChartData, incomeExpensesTrendData, incomeExpensesTrendResolutionOptions } =
    useMemo(() => buildFlowTrends({
      ...customDateRange, period, today, resolution: incomeExpensesTrendResolution,
      entries: review.net.current.entries, incomeCategory: selectedIncomeCategory, expenseCategory: selectedExpenseCategory,
    }), [customDateRange, period, today, incomeExpensesTrendResolution, review, selectedIncomeCategory, selectedExpenseCategory])

  const periodLabels: Record<TimePeriod, string> = {
    allTime: 'All Time',
    month: 'Month',
    year: 'Year'
  }

  const selectPeriod = (period: TimePeriod) => {
    changeFilters({ period, quarter: undefined, mode: 'actual', resolution: 'default' })
  }

  const navigateBack = () => {
    changeFilters({ mode: 'actual', pinned: true, date: format(period === 'month' ? subMonths(selectedDate, 1) : subYears(selectedDate, 1), 'yyyy-MM-dd') })
  }

  const navigateForward = () => {
    changeFilters({ mode: 'actual', pinned: true, date: format(period === 'month' ? addMonths(selectedDate, 1) : addYears(selectedDate, 1), 'yyyy-MM-dd') })
  }

  const isSelectedInCurrentYear = selectedDate.getFullYear() === new Date().getFullYear()

  const periodDisplayLabel = period === 'month'
    ? format(selectedDate, isSelectedInCurrentYear ? 'MMMM' : 'MMMM yyyy')
    : period === 'year'
      ? (quarter ? 'Q' + quarter + ' ' : '') + format(selectedDate, 'yyyy')
      : 'All Time'

  const hasData = filteredTransactions.length > 0

  const widgetHasData: Record<WidgetId, boolean> = {
    'summary-cards':          hasData,
    'cash-balance-trend':     displayedCashBalanceData.length > 0,
    'income-chart':           incomeChartData.some(d => d.amount > 0),
    'expenses-chart':         expensesChartData.some(d => d.amount > 0),
    'income-expenses-trend':  incomeExpensesTrendData.some(d => d.income > 0 || d.expenses > 0),
    'account-trends':         perAccountTrendData.length > 0,
    'income-breakdown':       review.income.rows.length > 0,
    'spending-breakdown':     review.expense.rows.length > 0,
    'money-map':              incomeCategoryData.length > 0 || categoryData.length > 0,
    'top-expenses':           review.expense.total.current.entries.length > 0,
    'ai-financial-forecast':  Boolean(selectedOutlook),
  }

  if (loading) return <FinancePageLoader view="analytics" accounts={accounts} />

  const cashTrendChart = show('cash-balance-trend') && accounts.some(account => account.type !== 'investment' && !account.exclude_from_cash_balance) ? (
    <NetWorthTrendChart data={displayedCashBalanceData} masterCurrency={masterCurrency}
      title="Cash Balance Trend" periodLabel={periodDisplayLabel}
      controls={<AreaChartRanges label="Cash balance range" options={[['month', '1M'], ['year', '1Y'], ['allTime', 'All']] as const}
        value={quarter ? 'quarter' : period} onChange={next => { if (next !== 'quarter') selectPeriod(next) }} />}
      comparison={cashBalanceComparison} comparisonDisabledReason={cashComparisonDisabledReason} />
  ) : null

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <WidgetConfigPanel
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        visibility={widgetVisibility}
        onToggle={toggleWidget}
        widgetHasData={widgetHasData}
        conversionsUnavailable={!conversionsAvailable}
      />

      {/*
        Keep the filters sticky for the full feed. The offsets match the app header.
      */}
      <div className="sticky top-[76px] lg:top-0 z-40 w-full border-b border-border/70 bg-canvas py-2.5">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5 min-[740px]:flex min-[740px]:flex-wrap min-[740px]:gap-2">
          <button type="button" onClick={() => setIsConfigOpen(true)} aria-label="Customize"
            className="order-2 ml-auto flex h-10 shrink-0 items-center gap-1.5 rounded-xl border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground min-[740px]:order-last">
            <SlidersHorizontal className="size-4" /><span className="hidden xl:inline">Customize</span>
          </button>
          <AccountFilterSelect accounts={allAccounts} value={accountFilter} onChange={account => changeFilters({ account })}
            label="Analytics account" selectClassName="max-[740px]:pl-2 max-[740px]:pr-7 max-[740px]:text-xs"
            className="order-first min-w-0 flex-1 min-[740px]:max-w-52 min-[740px]:min-w-32" />
          <div className="order-1 flex rounded-xl border border-border/70 bg-background/80 p-1 shadow-inner min-[740px]:gap-1">
            {(Object.keys(periodLabels) as TimePeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => selectPeriod(p)}
                aria-pressed={period === p}
                className={`flex-1 px-0.5 min-[740px]:flex-none min-[740px]:px-2.5 py-1.5 text-[11px] min-[380px]:text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  period === p
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                }`}
              >
                {p === 'allTime' ? <>All <span className="max-[440px]:sr-only">Time</span></> : periodLabels[p]}
              </button>
            ))}
          </div>
          {period !== 'allTime' && (
            <div className="order-3 flex items-center justify-between rounded-xl border border-border/70 bg-background/70 py-1 shadow-sm min-[440px]:gap-1 min-[440px]:px-1">
              <Button
                onClick={navigateBack}
                size="sm"
                variant="ghost"
                className="h-7 w-7 sm:h-8 sm:w-8 p-0 rounded-lg hover:bg-secondary"
                aria-label={`Show previous ${period === 'month' ? 'month' : 'year'}`}
              >
                <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>
              <span className="text-center text-xs font-semibold select-none min-[740px]:min-w-[106px] min-[740px]:px-2 min-[740px]:text-sm">
                <span className="max-[480px]:sr-only">{period === 'year' ? format(selectedDate, 'yyyy') : periodDisplayLabel}</span>
                <span aria-hidden className="min-[480px]:hidden">{format(selectedDate, period === 'month' ? 'MMM yyyy' : 'yyyy')}</span>
              </span>
              <Button
                onClick={navigateForward}
                size="sm"
                variant="ghost"
                className="h-7 w-7 sm:h-8 sm:w-8 p-0 rounded-lg hover:bg-secondary"
                aria-label={`Show next ${period === 'month' ? 'month' : 'year'}`}
              >
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>
            </div>
          )}
          {period === 'year' && quarterCount > 0 && (
            <div role="group" aria-label="Quarter" className="order-4 col-span-2 flex rounded-xl border border-border/70 bg-background/80 p-1 shadow-inner">
              {[undefined, 1, 2, 3, 4].slice(0, quarterCount + 1).map(value => (
                <button key={value ?? 'full'} type="button" aria-pressed={quarter === value}
                  onClick={() => changeFilters({ quarter: value, pinned: true, mode: 'actual', resolution: 'default' })}
                  className={`flex-1 rounded-lg px-1 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors min-[380px]:text-xs min-[740px]:px-2.5 ${
                    quarter === value ? 'bg-primary text-primary-foreground shadow-md'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                  }`}>
                  {value ? 'Q' + value : 'Full year'}
                </button>
              ))}
            </div>
          )}
          {hasProjection && (
            <div className="order-4 col-span-2 flex gap-1 rounded-xl border border-border/70 bg-background/80 p-1 shadow-inner">
              <button
                type="button"
                onClick={() => setProjectionMode('actual')}
                aria-pressed={!isProjected}
                className={`flex-1 px-0.5 min-[740px]:flex-none min-[740px]:px-2.5 py-1.5 text-[11px] min-[380px]:text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  !isProjected
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                }`}
              >
                Actual
              </button>
              <button
                type="button"
                onClick={() => setProjectionMode('projected')}
                aria-pressed={isProjected}
                className={`flex-1 px-0.5 min-[740px]:flex-none min-[740px]:px-2.5 py-1.5 text-[11px] min-[380px]:text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  isProjected
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                }`}
              >
                Projected <span className="max-[360px]:sr-only">({projectableUpcomingTransactions.length})</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {projectionMode === 'projected' && !projectionReady && <p role="status" className="text-sm text-muted-foreground">
        Showing actuals until balances, history and upcoming payments refresh.
      </p>}
      <MissingExchangeRates currencies={requiredConversions.missingCurrencies} targetCurrency={masterCurrency} onRetry={onRetryRates} />
      {!hasData ? (
        <>
          {cashTrendChart && <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{cashTrendChart}</div>}
          <Card>
            <CardContent className="py-12">
              <div className="text-center">
                <div className="h-12 w-12 rounded-full bg-secondary/50 flex items-center justify-center mx-auto mb-3">
                  <Calendar className="h-6 w-6 text-muted-foreground" />
                </div>
                <p className="text-sm text-muted-foreground">No transactions for {period === 'allTime' ? 'all time' : periodDisplayLabel.toLowerCase()}</p>
                {accountFilter === 'all' ? <p className="text-xs text-muted-foreground/70 mt-1">Add some transactions to see analytics</p>
                  : <><p className="mt-1 text-xs text-muted-foreground">This account has no activity in the selected period.</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => changeFilters({ account: 'all' })}>Show all accounts</Button></>}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          {!conversionsAvailable && <p role="status" className="text-sm text-muted-foreground">Summary, converted charts, and projections unavailable until exchange rates recover.</p>}
          {isProjected && <p className="text-xs leading-5 text-muted-foreground">
            Totals include upcoming payments dated in this period. Overdue payments affect projected balances from today.
          </p>}
          {conversionsAvailable && <PeriodReviewPanel key={[accountFilter, period, quarter, customDateRange.startDate, isProjected].join('/')}
            review={review} currency={masterCurrency} summary={show('summary-cards')}
            spending={show('spending-breakdown')} income={show('income-breakdown')} trend={cashTrendChart} />}

          <div className="grid gap-4 sm:gap-6 grid-cols-1 lg:grid-cols-2">
            {show('income-chart') && (
              <IncomeChart
                data={incomeChartData}
                selectedCategory={selectedIncomeCategory}
                onCategoryChange={setSelectedIncomeCategory}
                categories={incomeCategories}
                masterCurrency={masterCurrency}
              />
            )}

            {show('expenses-chart') && (
              <ExpensesChart
                data={expensesChartData}
                selectedCategory={selectedExpenseCategory}
                onCategoryChange={setSelectedExpenseCategory}
                categories={expenseCategories}
                masterCurrency={masterCurrency}
              />
            )}

            {show('income-expenses-trend') && (
              <IncomeExpensesTrendChart
                data={incomeExpensesTrendData}
                masterCurrency={masterCurrency}
                resolution={incomeExpensesTrendResolution}
                resolutionOptions={incomeExpensesTrendResolutionOptions}
                onResolutionChange={setIncomeExpensesTrendResolution}
              />
            )}

            {show('account-trends') && perAccountTrendData.map(({ account, data }, index) => (
              <PerAccountTrendChart
                key={account.id}
                account={account}
                data={data}
                index={index}
                className={perAccountTrendData.length % 2 !== 0 && index === perAccountTrendData.length - 1 ? 'lg:col-span-2' : ''}
              />
            ))}

          </div>

          {show('money-map') && (
            <MoneyMapChart
              incomeData={incomeCategoryData}
              expenseData={categoryData}
              totalIncome={totalIncome}
              totalExpenses={totalExpenses}
              masterCurrency={masterCurrency}
            />
          )}

          {show('top-expenses') && (
            <TopExpensesList entries={review.expense.total.current.entries} masterCurrency={masterCurrency} />
          )}
        </>
      )}

      {show('ai-financial-forecast') && (
        <FinanceDataBoundary label="AI Financial Forecast" datasets={outlook ? [{ label: 'Financial forecasts', status: outlook.status }] : []}>
        {accountFilter !== 'all' && <p className="mb-2 text-sm text-muted-foreground">The saved forecast covers all accounts.</p>}
        <FinancialOutlook
          snapshot={selectedOutlook}
          history={outlookHistory}
          selectedId={selectedOutlookId}
          loading={outlook ? !outlook.status.loaded && outlook.status.loading : outlookLoading}
          onSelect={setSelectedOutlookId}
          onLoadMore={loadMoreOutlooks}
          hasMore={Boolean(outlookNextCursor)}
          transactions={allTransactions}
          accounts={allAccounts}
          convertToHuf={convertToHuf}
          actualDataReady={comparisonReady}
        />
        </FinanceDataBoundary>
      )}
    </div>
  )
}
