import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { DataLoadStatus } from '../../hooks/useLoadableData'
import { Button } from './button'

export type NamedDataStatus = { label: string; status: DataLoadStatus }

export function FinanceDataStatus({ datasets, onRetry, compact = false }: { datasets: NamedDataStatus[]; onRetry: () => void; compact?: boolean }) {
  const failures = datasets.filter(({ status }) => status.error)
  if (failures.length === 0) return datasets.some(({ status }) => status.loaded && (status.loading || status.stale))
    ? (
      <div role="status" className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-2 text-xs text-muted-foreground shadow-sm lg:bottom-5 lg:right-6">
        <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
        <span aria-hidden="true">Refreshing</span>
        <span className="sr-only">Refreshing financial data…</span>
      </div>
    ) : null
  const retrying = failures.some(({ status }) => status.loading)

  return (
    <div role="alert" className={`mb-4 rounded-xl border bg-card text-sm ${compact ? 'border-amber-500/25 px-4 py-3' : 'border-destructive/40 p-4'}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium text-foreground">{compact && failures.every(({ status }) => status.loaded) ? 'Some financial data did not refresh.' : 'Some financial data could not be loaded.'}</p>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {failures.map(({ label, status }) => (
              <li key={label}>{label}: {status.stale ? 'Showing previously loaded data. It may be out of date or from a different period.' : 'Unavailable.'}</li>
            ))}
          </ul>
        </div>
        <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
          {retrying ? 'Retrying…' : 'Retry'}
        </Button>
      </div>
    </div>
  )
}

// A failed first load must never reach a child's normal empty state or totals.
// A refresh keeps mounted views and form drafts intact.
export function FinanceDataBoundary({ label, datasets, children, renderFallback }: {
  label: string
  datasets: NamedDataStatus[]
  children: ReactNode
  renderFallback?: (message: string) => ReactNode
}) {
  const missing = datasets.filter(({ status }) => !status.loaded)
  if (missing.length === 0) return children
  const message = missing.some(({ status }) => status.error) ? 'Data unavailable.' : 'Loading…'
  if (renderFallback) return renderFallback(message)
  return (
    <div role="status" className="rounded-xl border border-border/50 bg-card p-4 text-sm text-muted-foreground">
      <p className="font-medium text-foreground">{label}</p>
      <p className="mt-1">{message}</p>
    </div>
  )
}
