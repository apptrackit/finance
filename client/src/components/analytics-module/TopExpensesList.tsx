import { Card, CardContent, CardHeader, CardTitle } from '../common/card'
import { TrendingDown } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { usePrivacy } from '../../context/PrivacyContext'
import type { ReviewEntry } from './period-review'
import { formatReportAmount } from '../../lib/amount'

export function TopExpensesList({ entries, masterCurrency }: { entries: ReviewEntry[]; masterCurrency: string }) {
  const { privacyMode } = usePrivacy()
  const topExpenses = [...entries].sort((a, b) => a.value - b.value).slice(0, 5)

  return (
    <Card>
      <CardHeader className="pb-2 px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <TrendingDown className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-sm sm:text-base">Top Expenses</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="px-4 sm:px-6">
        <div className="space-y-2 sm:space-y-3">
          {topExpenses.map(({ tx, category, value }) => (
            <div
              key={tx.id}
              className="flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 rounded-xl bg-secondary/30 hover:bg-secondary/50 transition-colors"
            >
              <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-secondary flex items-center justify-center text-sm flex-shrink-0">
                {category?.icon || '📦'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-medium truncate">
                  {tx.split_description || tx.description || category?.name || 'Expense'}
                </p>
                <p className="text-[10px] sm:text-xs text-muted-foreground">
                  {format(parseISO(tx.date), 'MMM d, yyyy')}{tx.split_id && ' · Split'}{tx.status === 'pending' && (tx.occurrence_date ? ' · Upcoming estimate' : ' · Upcoming')}
                </p>
              </div>
              <div className={`text-xs sm:text-sm font-bold text-destructive flex-shrink-0 ${privacyMode === 'hidden' ? 'select-none' : ''}`}>
                {privacyMode === 'hidden' ? '-••••••' : `${formatReportAmount(value)} ${masterCurrency}`}
              </div>
            </div>
          ))}
          {topExpenses.length === 0 && (
            <div className="text-center py-6 text-muted-foreground text-sm">
              No expenses in this period
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
