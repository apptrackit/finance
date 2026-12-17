import type { SkeletonAccount as Account } from './Skeleton'
import { DashboardSkeleton } from '../dashboard-module/DashboardSkeleton'
import { AnalyticsSkeleton } from '../analytics-module/AnalyticsSkeleton'
import { InvestmentsSkeleton } from '../investments-module/InvestmentsSkeleton'
import { Chart, Heading, Panel, Rows } from './WidgetSkeletons'
import { Skeleton } from './Skeleton'

export function FinancePageLoader({ view = 'dashboard', accounts, calendar = false }: { view?: string; accounts?: Account[]; calendar?: boolean }) {
  return <div role="status" aria-label="Loading your finances" aria-busy="true">
    <div aria-hidden="true">
      {view === 'analytics' ? <AnalyticsSkeleton accounts={accounts} />
        : view === 'investments' ? <InvestmentsSkeleton accounts={accounts} />
        : view === 'dashboard' ? <DashboardSkeleton accounts={accounts} calendar={calendar} />
        : view === 'recurring' ? <div className="space-y-5">
          <Heading />
          <div className="grid gap-5 min-[860px]:grid-cols-[minmax(0,1.8fr)_minmax(315px,1fr)]">
            <Chart widget="recurring-balance" />
            <Panel className="p-5">
              <Heading />
              <div className="mt-5 grid grid-cols-7 justify-items-center gap-y-3">
                {Array.from({ length: 35 }, (_, i) => <Skeleton key={i} className="size-6 rounded-full" />)}
              </div>
            </Panel>
            <Panel><Rows count={4} /></Panel>
            <Panel><Rows count={3} /></Panel>
          </div>
        </div>
        : <div className="space-y-4"><Heading /><Skeleton className="h-9 w-full rounded-lg" /><Panel><div className="p-4 sm:p-6"><Heading /></div><Rows /></Panel></div>}
    </div>
  </div>
}
