import { Skeleton, type SkeletonAccount as Account } from '../common/Skeleton'
import { Panel, Heading, Rows } from '../common/WidgetSkeletons'

export function InvestmentsSkeleton({ accounts }: { accounts?: Account[] }) {
  const count = accounts?.filter(account => account.type === 'investment' && account.archived_at == null).length
  return <div className="@container space-y-3 sm:space-y-4">
    <div className="flex justify-end gap-2">
      <Skeleton className="size-10 rounded-lg" /><Skeleton className="h-10 w-36 rounded-lg" /><Skeleton className="h-10 w-32 rounded-lg" />
    </div>
    <Panel widget="summary-cards" className="grid grid-cols-2 gap-4 rounded-2xl p-4 @min-[640px]:grid-cols-3">
      {[0, 1, 2].map(i => <div key={i} className="min-w-0 space-y-2 first:col-span-2 @min-[640px]:first:col-span-1">
        <Skeleton className="h-3 w-24" /><Skeleton className="h-8 w-40 max-w-full" /><Skeleton className="h-3 w-32 max-w-full" />
      </div>)}
    </Panel>
    <div className="grid gap-3 sm:gap-4 @min-[920px]:grid-cols-[minmax(0,1.9fr)_minmax(350px,1fr)]">
      <Panel widget="portfolio-history" className="space-y-3 rounded-2xl p-5">
        <Heading /><Skeleton className="h-9 w-48" /><Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-[240px] w-full rounded-lg @min-[560px]:h-[300px]" /><Skeleton className="h-12 w-full" />
      </Panel>
      <Panel widget="allocation" className="space-y-5 rounded-2xl p-5">
        <Heading /><Skeleton className="mx-auto size-40 rounded-full" />
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-6 w-full" />)}
      </Panel>
    </div>
    <Panel widget="holdings" className="overflow-hidden rounded-2xl">
      <div className="border-b border-border/50 p-4"><Heading /></div>
      <Rows count={Math.min(8, Math.max(1, count ?? 3))} holdings />
    </Panel>
  </div>
}
