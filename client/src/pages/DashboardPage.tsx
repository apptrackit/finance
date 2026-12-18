import { useCallback, useMemo, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router'
import { startOfMonth, endOfMonth, format, parseISO, differenceInCalendarDays } from 'date-fns'
import { ChartNoAxesCombined, Eye, EyeOff, Layers3, Wallet } from 'lucide-react'
import { convertCurrency, sumAvailable } from '../../../shared/currency'
import { MissingExchangeRates } from '../components/common/MissingExchangeRates'
import { FinanceDataBoundary } from '../components/common/FinanceDataStatus'
import { DashboardActivityBars } from '../components/dashboard-module/DashboardActivityBars'
import { CashProjection } from '../components/dashboard-module/CashProjection'
import { projectCash } from '../components/dashboard-module/cash-projection'
import { DashboardBalance } from '../components/dashboard-module/DashboardBalance'
import { DashboardPeriodPicker } from '../components/dashboard-module/DashboardPeriodPicker'
import { TransactionList } from '../components/dashboard-module/TransactionList'
import { usePrivacy } from '../context/PrivacyContext'
import { sumAmounts } from '../lib/amount'
import { SummaryAmount } from '../components/dashboard-module/SummaryAmount'
import { isUpcomingProjectionTransaction } from '../lib/transaction-review'
import { parseDashboardFilters, dashboardSearch } from '../navigation/filters'
import { useUrlFilters } from '../navigation/useUrlFilters'
import type { FinancePageContext } from '../App'

export function DashboardPage() {
  const location = useLocation()
  const searchRequest = location.state as { transactionSearch?: string } | null
  const { finance, masterCurrency, analyticsVisible } = useOutletContext<FinancePageContext>()
  const categoriesReady = finance.dataStatus.categories.loaded && !finance.dataStatus.categories.loading && !finance.dataStatus.categories.error
  const accountsStatus = finance.dataStatus.accounts
  const accountsReady = accountsStatus.loaded && !accountsStatus.loading && !accountsStatus.error
  const parseFilters = useCallback((params: URLSearchParams) => parseDashboardFilters(params, new Date(), categoriesReady ? finance.categories : undefined,
    accountsReady ? finance.accounts : undefined), [categoriesReady, finance.categories, accountsReady, finance.accounts])
  const [filters, updateFilters] = useUrlFilters(parseFilters, dashboardSearch)
  const requested = useMemo(() => ({ startDate: filters.startDate, endDate: filters.endDate }), [filters.startDate, filters.endDate])
  const dateRange = finance.transactionPeriod ?? requested
  const mismatched = dateRange.startDate !== requested.startDate || dateRange.endDate !== requested.endDate
  const allTime = dateRange.startDate === '1900-01-01' && dateRange.endDate === '2100-12-31'
  const currentMonth = allTime ? new Date() : parseISO(dateRange.startDate)
  const [showNetWorth, setShowNetWorth] = useState(false)
  const { privacyMode, shouldHideNetWorth } = usePrivacy()
  const {
    netWorth,
    investmentValue,
    accounts,
    transactions,
    upcomingTransactions,
    transactionsLoading,
    usableExchangeRates: exchangeRates,
    netWorthMissingCurrencies,
    investmentMissingCurrencies,
    handleDataChange,
    dataStatus,
  } = finance

  const dataset = (key: keyof typeof dataStatus, label: string) => ({ label, status: dataStatus[key] })
  const accountData = [dataset('accounts', 'Accounts')]
  const transactionData = [...accountData, dataset('transactions', 'Period transactions'), dataset('upcoming', 'Upcoming transactions')]
  const summaryData = [...accountData, dataset('transactions', 'Period transactions')]
  const netWorthData = [...accountData, dataset('netWorth', 'Net worth'), dataset('investment', 'Investment value')]
  const visibleData = [...transactionData, dataset('categories', 'Categories'), dataset('netWorth', 'Net worth'),
    dataset('investment', 'Investment value'), dataset('exchangeRates', 'Exchange rates')]
  const missingCurrencies = new Set([...netWorthMissingCurrencies, ...investmentMissingCurrencies])
  const convertToMasterCurrency = (amount: number, accountId: string, absolute = false): number | null => {
    const account = accounts.find(a => a.id === accountId)
    if (!account) return null
    const result = convertCurrency(amount, account.currency, masterCurrency, exchangeRates)
    result.missingCurrencies.forEach(currency => missingCurrencies.add(currency))
    return absolute && result.value !== null ? Math.abs(result.value) : result.value
  }

  const totalIncome = sumAvailable(transactions
    .filter(t => {
      const account = accounts.find(a => a.id === t.account_id)
      const isExcluded = account?.exclude_from_cash_balance && account?.exclude_from_net_worth
      return t.amount > 0 && !t.linked_transaction_id && account?.type !== 'investment' && !isExcluded
    })
    .map(t => convertToMasterCurrency(t.amount, t.account_id)))

  const totalExpenses = sumAvailable(transactions
    .filter(t => {
      const account = accounts.find(a => a.id === t.account_id)
      const isExcluded = account?.exclude_from_cash_balance && account?.exclude_from_net_worth
      return t.amount < 0 && !t.linked_transaction_id && account?.type !== 'investment' && !isExcluded
    })
    .map(t => convertToMasterCurrency(t.amount, t.account_id, true)))

  const postedIds = new Set(transactions.map(tx => tx.id))
  const projectableUpcomingTransactions = upcomingTransactions.filter(tx =>
    !postedIds.has(tx.id) && (!tx.status || tx.status === 'pending') && isUpcomingProjectionTransaction(tx))

  const pendingPeriodTransactions = projectableUpcomingTransactions.filter(t =>
    t.date >= dateRange.startDate && t.date <= dateRange.endDate
  )

  const pendingIncome = sumAvailable(pendingPeriodTransactions
    .filter(t => {
      const account = accounts.find(a => a.id === t.account_id)
      const isExcluded = account?.exclude_from_cash_balance && account?.exclude_from_net_worth
      return t.amount > 0 && !t.linked_transaction_id && account?.type !== 'investment' && !isExcluded
    })
    .map(t => convertToMasterCurrency(t.amount, t.account_id)))

  const pendingExpenses = sumAvailable(pendingPeriodTransactions
    .filter(t => {
      const account = accounts.find(a => a.id === t.account_id)
      const isExcluded = account?.exclude_from_cash_balance && account?.exclude_from_net_worth
      return t.amount < 0 && !t.linked_transaction_id && account?.type !== 'investment' && !isExcluded
    })
    .map(t => convertToMasterCurrency(t.amount, t.account_id, true)))

  const totalNetWorth = netWorth !== null && investmentValue !== null && dataStatus.investment.loaded && !dataStatus.netWorth.error && !dataStatus.investment.error ? sumAmounts([netWorth, investmentValue]) : null
  const hidden = privacyMode === 'hidden'
  const hideNetWorth = hidden || (shouldHideNetWorth() && !showNetWorth)
  const amount = (value: number | null, hide = hidden) => <SummaryAmount value={value} hidden={hide} />
  const today = format(new Date(), 'yyyy-MM-dd')
  const projection = projectCash(accounts, projectableUpcomingTransactions, today, convertToMasterCurrency)
  const upcomingReady = dataStatus.upcoming.loaded && !dataStatus.upcoming.loading && !dataStatus.upcoming.error && !dataStatus.upcoming.stale
  const showProjection = upcomingReady && projection.count > 0 && accountsReady && !dataStatus.accounts.stale
  const wholeMonth = dateRange.startDate === format(startOfMonth(currentMonth), 'yyyy-MM-dd') && dateRange.endDate === format(endOfMonth(currentMonth), 'yyyy-MM-dd')
  const isCurrentPeriod = !mismatched && filters.range === 'current' && wholeMonth && today >= dateRange.startDate && today <= dateRange.endDate
  const periodLabel = allTime ? 'All time' : wholeMonth ? `${format(currentMonth, 'MMMM')}${isCurrentPeriod ? ' so far' : ' activity'}` : 'Period activity'
  const daysLeft = differenceInCalendarDays(parseISO(dateRange.endDate), parseISO(today))

  return (<>
          <div className="mb-3 flex flex-wrap sm:mb-5 items-center justify-between gap-3">
            <h1 className="hidden text-2xl font-semibold tracking-tight lg:block">Dashboard</h1>
            <div className="flex w-full items-center justify-between gap-2 lg:w-auto">
              <DashboardPeriodPicker filters={filters} onChange={updateFilters} />
              {analyticsVisible && !mismatched && (wholeMonth || allTime) &&
                <Link to={allTime ? '/analytics?period=allTime' : '/analytics?month=' + dateRange.startDate.slice(0, 7)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border bg-card px-3 text-sm font-medium hover:bg-secondary"
                  aria-label="Review this period in Analytics">
                  <ChartNoAxesCombined aria-hidden className="size-4 text-primary" /><span className="hidden min-[380px]:inline">Review</span>
                </Link>}
            </div>
          </div>
          {dataStatus.accounts.loaded && !dataStatus.exchangeRates.loading && (
            <div className="mb-4"><MissingExchangeRates compact currencies={[...missingCurrencies].sort()} targetCurrency={masterCurrency}
              onRetry={() => { void handleDataChange() }} retrying={visibleData.some(({ status }) => status.loading)} /></div>
          )}
          {mismatched && <p role="status" className="mb-3 text-sm text-muted-foreground">
            {dataStatus.transactions.error ? 'Couldn’t load the selected period.' : 'Loading the selected period…'} Showing {allTime ? 'all time' : dateRange.startDate + ' – ' + dateRange.endDate}.
          </p>}
          <section aria-label="Dashboard summary" className="mb-3 flex flex-wrap sm:mb-5 gap-px overflow-hidden rounded-[14px] border border-border bg-border">
            <div className={showProjection ? 'dashboard-summary-balances with-projection' : 'dashboard-summary-balances'}>
              <DashboardBalance
                label="Net worth" icon={Layers3} datasets={netWorthData} amount={amount(totalNetWorth, hideNetWorth)} currency={masterCurrency}
                action={shouldHideNetWorth() && !hidden && <button type="button" onClick={() => setShowNetWorth(!showNetWorth)} aria-label={showNetWorth ? 'Hide net worth' : 'Show net worth'} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-secondary">
                  {showNetWorth ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>}
                detail={investmentValue !== 0 && <>Incl. {amount(investmentValue, hideNetWorth || hidden)} {masterCurrency} investments</>}
              />
              <DashboardBalance
                label="Cash" icon={Wallet} datasets={accountData} amount={amount(projection.opening)} currency={masterCurrency}
                detail={!upcomingReady ? 'Upcoming data unavailable' : projection.cash.length > 1 ? projection.cash.length + ' accounts' : hidden ? null : projection.cash[0]?.name}
              />
              {showProjection && <CashProjection projection={projection} today={today} currency={masterCurrency} hidden={hidden} />}
            </div>
            <div className="dashboard-summary-activity bg-card px-4 py-3 sm:px-6 sm:py-5">
              <FinanceDataBoundary label="Period activity" datasets={summaryData}>
                <DashboardActivityBars periodLabel={periodLabel} daysLeft={isCurrentPeriod ? daysLeft : null}
                  income={totalIncome} expenses={totalExpenses} pendingIncome={pendingIncome} pendingExpenses={pendingExpenses}
                  upcomingLoaded={upcomingReady && accountsReady && !dataStatus.transactions.stale && !dataStatus.transactions.loading} currency={masterCurrency} hidden={hidden} />
              </FinanceDataBoundary>
            </div>
          </section>
          <FinanceDataBoundary label="Transactions" datasets={transactionData}>
                <TransactionList
                  searchRequest={searchRequest?.transactionSearch} searchRequestKey={location.key}
                  transactions={transactions}
                  upcomingTransactions={upcomingTransactions}
                  accounts={accounts}
                  availableCategories={finance.categories}
                  onTransactionAdded={handleDataChange}
                  loading={!dataStatus.transactions.loaded && transactionsLoading}
                  dateRange={dateRange}
                  onDateRangeChange={(newRange) => updateFilters({ ...newRange, range: newRange.startDate === '1900-01-01' && newRange.endDate === '2100-12-31' ? 'allTime' : 'custom' })}
                  currentMonth={currentMonth}
                  onMonthChange={(newMonth) => {
                    updateFilters({
                      range: 'custom',
                      startDate: format(startOfMonth(newMonth), 'yyyy-MM-dd'),
                      endDate: format(endOfMonth(newMonth), 'yyyy-MM-dd'),
                    })
                  }}
                  convertToMasterCurrency={convertToMasterCurrency}
                  masterCurrency={masterCurrency}
                  filters={filters}
                  onFiltersChange={updateFilters}
                />
          </FinanceDataBoundary>
  </>)
}
