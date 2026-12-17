import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useOutletContext } from 'react-router'
import type { RouteObject } from 'react-router'
import App from '../App'
import type { FinancePageContext } from '../App'
import { AccountsPage } from '../pages/AccountsPage'
import { DashboardPage } from '../pages/DashboardPage'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { Investments } from '../components/investments-module/Investments'
import { RecurringTransactions } from '../components/dashboard-module/RecurringTransactions'
import Settings from '../components/settings-module/Settings'
import { FinanceDataBoundary } from '../components/common/FinanceDataStatus'
import { UnsavedChangesProvider } from './UnsavedChanges'

const utcDay = 86_400_000
// Allow the midnight UTC job a minute to post before rereading balances and schedules.
const refreshBoundary = (time: number) => Math.floor((time - 60_000) / utcDay) * utcDay + 60_000

function useRecurringRefresh({ accountsReadAt, dataStatus, handleDataChange }: FinancePageContext['finance']) {
  const [boundary, setBoundary] = useState(() => refreshBoundary(Date.now()))
  const attempted = useRef<number | null>(null)
  useEffect(() => {
    let timer: number
    function sync() {
      window.clearTimeout(timer)
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      const latest = refreshBoundary(now)
      setBoundary(latest)
      timer = window.setTimeout(sync, latest + utcDay - now)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [])

  useEffect(() => {
    if (!dataStatus.accounts.loaded || dataStatus.accounts.loading || accountsReadAt >= boundary || attempted.current === boundary) return
    attempted.current = boundary
    void handleDataChange()
  }, [accountsReadAt, boundary, dataStatus.accounts, handleDataChange])
  return boundary
}

function RecurringPage() {
  const { state, key } = useLocation()
  const request = state as { addSchedule?: boolean; editScheduleId?: string } | null
  const { finance } = useOutletContext<FinancePageContext>()
  const refreshAfter = useRecurringRefresh(finance)
  const datasets = [{ label: 'Accounts', status: finance.dataStatus.accounts }, { label: 'Categories', status: finance.dataStatus.categories }, { label: 'Upcoming', status: finance.dataStatus.upcoming }]
  return <FinanceDataBoundary label="Recurring transactions" datasets={datasets}>
    <RecurringTransactions upcoming={finance.upcomingTransactions} onChanged={finance.handleDataChange} accounts={finance.accounts} categories={finance.categories} refreshAfter={refreshAfter}
      addRequest={request?.addSchedule} editScheduleId={request?.editScheduleId} requestKey={key}
      dataLoading={!finance.dataStatus.accounts.loaded && finance.dataStatus.accounts.loading} />
  </FinanceDataBoundary>
}

function InvestmentsPage() {
  return <Investments />
}

function NotFoundPage() {
  return <section className="rounded-xl border border-border bg-card p-6 space-y-3">
    <h2 className="text-xl font-semibold">Page not found</h2>
    <p className="text-muted-foreground">This page does not exist.</p>
    <Link to="/dashboard" className="inline-block text-primary underline">Go to Dashboard</Link>
  </section>
}

// A data router supplies the navigation blocker for unfinished financial forms;
// routes remain client-rendered with the existing finance data loading hook.
export const appRoutes: RouteObject[] = [{
  element: <UnsavedChangesProvider><App /></UnsavedChangesProvider>,
  children: [
    { index: true, element: <Navigate to="/dashboard" replace /> },
    { path: 'dashboard', element: <DashboardPage /> },
    { path: 'accounts', element: <AccountsPage /> },
    { path: 'analytics', element: <AnalyticsPage /> },
    { path: 'investments', element: <InvestmentsPage /> },
    { path: 'recurring', element: <RecurringPage /> },
    { path: 'settings', element: <Settings /> },
    { path: '*', element: <NotFoundPage /> },
  ],
}]
