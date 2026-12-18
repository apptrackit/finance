import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { FinanceDataBoundary, type NamedDataStatus } from '../common/FinanceDataStatus'

export function DashboardBalance({ label, icon: Icon, datasets, amount, currency, detail, action }: {
  label: string
  icon: LucideIcon
  datasets: NamedDataStatus[]
  amount: ReactNode
  currency: string
  detail?: ReactNode
  action?: ReactNode
}) {
  const renderBalance = (value: ReactNode, balanceDetail?: ReactNode, labelAction?: ReactNode) => (
    <div className="dashboard-balance-row grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 sm:contents">
      <div className="flex min-h-5 items-center gap-2 text-[13px] font-medium text-muted-foreground">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
        {label}
        {labelAction}
      </div>
      <div className="dashboard-balance-value min-w-0 text-right sm:contents sm:text-left">
        <p className="break-words text-xl font-semibold tracking-tight tabular-nums sm:text-left sm:text-[28px] sm:leading-tight">{value}</p>
        {balanceDetail && <p className="dashboard-balance-detail mt-2 text-xs text-muted-foreground sm:mt-0 sm:text-[13px]">{balanceDetail}</p>}
      </div>
    </div>
  )

  return (
    <div className="dashboard-summary-balance flex flex-col justify-center bg-card p-4 sm:px-6 sm:py-5">
      <FinanceDataBoundary
        label={label}
        datasets={datasets}
        renderFallback={message => renderBalance(<span aria-hidden="true" className="text-muted-foreground">—</span>, <span role="status">{message}</span>)}
      >
        {renderBalance(<>{amount} <span className="text-xs font-medium text-muted-foreground sm:text-sm">{currency}</span></>, detail, action)}
      </FinanceDataBoundary>
    </div>
  )
}
