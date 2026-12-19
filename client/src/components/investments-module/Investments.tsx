import { investmentReportingCurrencies } from './reporting-currencies'
import { cn } from '../../lib/utils'
import { holdingSourceTime } from './holding-presentation'
import type { OverviewView } from './overview'
import { LegacyTradeDetails } from './LegacyTradeDetails'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router'
import { Plus, RefreshCw } from 'lucide-react'
import type { FinancePageContext } from '../../App'
import { FinanceDataBoundary } from '../common/FinanceDataStatus'
import { Button } from '../common/button'
import { usePrivacy } from '../../context/PrivacyContext'
import { calculatePosition } from './utils'
import { PortfolioHistoryChart } from './PortfolioHistoryChart'
import { PortfolioSummary } from './PortfolioSummary'
import { PortfolioAllocation } from './PortfolioAllocation'
import { InvestmentAttention } from './InvestmentAttention'
import { HoldingsList } from './HoldingsList'
import { API_BASE_URL, apiFetch } from '../../config'
import { TradeEditor } from './TradeEditor'
import type { TradeEdit } from './trade-editor'
import type { Transaction } from './types'
import { InvestmentDetailModal } from './InvestmentDetailModal'
export function Investments() {
  const { investments, finance } = useOutletContext<FinancePageContext>()
  const { data, status, refresh, currencyDisplay, setCurrencyDisplay, overviewView, updateOverview } = investments
  const { privacyMode } = usePrivacy(),
    hidden = privacyMode === 'hidden'
  const [query, setQuery] = useState('')
  const updateAllocation = (patch: Partial<OverviewView>) => {
    updateOverview(patch)
    if (patch.filter) {
      setQuery('')
      const heading = document.getElementById('holdings-title')
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView?.({ block: 'start' })
    }
  }
  const [legacyTradeId, setLegacyTradeId] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ holdingId?: string; type?: 'buy' | 'sell'; edit?: TradeEdit } | null>(null)
  const [editing, setEditing] = useState(false),
    [editError, setEditError] = useState<string | null>(null)
  const editController = useRef<AbortController | null>(null)
  useEffect(() => () => editController.current?.abort(), [])
  const editTrade = async (t: Transaction) => {
    if (!t.linked_transaction_id) {
      setLegacyTradeId(t.id)
      return
    }
    editController.current?.abort()
    const controller = new AbortController()
    editController.current = controller
    setEditing(true)
    setEditError(null)
    try {
      const response = await apiFetch(`${API_BASE_URL}/investment-trades/${encodeURIComponent(t.id)}`, {
        throwOnError: true,
        signal: controller.signal,
      })
      const value = (await response.json()) as TradeEdit
      if (
        value.trade?.id !== t.id ||
        value.trade.trade_version !== t.trade_version ||
        value.source_revision !== data?.sourceRevision ||
        typeof value.cash_account_id !== 'string'
      )
        throw new Error('Investment records changed. Refresh prices, then open the trade again.')
      if (!controller.signal.aborted) setEditor({ edit: value })
    } catch (e) {
      if (!controller.signal.aborted) setEditError(e instanceof Error ? e.message : 'Could not read the linked trade')
    } finally {
      if (!controller.signal.aborted) setEditing(false)
    }
  }
  const saved = async () => {
    investments.detailCache.clear()
    await finance.handleDataChange()
  }
  const closeDetail = () => {
    editController.current?.abort()
    setEditing(false)
    setEditError(null)
    setSelected(null)
  }
  const accounts = data?.accounts ?? [],
    trades = data?.transactions ?? [],
    quotes = data?.quotes ?? {},
    metrics = data?.metrics[currencyDisplay]
  const positions = useMemo(() => {
    if (!data) return []
    const byAccount = new Map<string, Transaction[]>()
    for (const trade of data.transactions) {
      const group = byAccount.get(trade.account_id)
      if (group) group.push(trade)
      else byAccount.set(trade.account_id, [trade])
    }
    const byId = new Map(data.metrics[currencyDisplay].holdings.map((holding) => [holding.account_id, holding]))
    return data.accounts.map((account) =>
      calculatePosition(
        account,
        byAccount.get(account.id) ?? [],
        data.quotes,
        data.exchangeRates,
        byId.get(account.id),
        currencyDisplay,
      ),
    )
  }, [data, currencyDisplay])
  const eligible = finance.accounts.filter((a) => !a.is_locked && a.archived_at == null)
  const canTrade =
    eligible.some((a) => a.type === 'investment') &&
    eligible.some((a) => a.type === 'cash') &&
    finance.dataStatus.accounts.loaded &&
    !finance.dataStatus.accounts.error &&
    finance.dataStatus.categories.loaded &&
    !finance.dataStatus.categories.error
  const opening = accounts.find((a) => a.id === selected) ?? null
  const sourceTime = holdingSourceTime(data?.asOf)
  const hasHoldings = accounts.length > 0
  const archivedOnly =
    !hasHoldings &&
    (!!investments.history.data?.holdings.length ||
      finance.accounts.some((a) => a.type === 'investment' && a.archived_at != null))
  const showHistory = hasHoldings || archivedOnly || investments.history.error || investments.history.loading
  return (
    <FinanceDataBoundary label="Investments" datasets={[{ label: 'Investment portfolio', status }]}>
      <div className="@container space-y-3 sm:space-y-4">
        <header
          className={cn(
            'flex flex-wrap items-center justify-between gap-1 @min-[320px]:gap-2 lg:justify-start lg:gap-3',
            !showHistory && 'hidden lg:flex',
          )}
        >
          <h1 className="mr-auto hidden text-2xl font-semibold tracking-tight lg:block">Investments</h1>
          {showHistory && (
            <>
              <div className="flex items-center gap-2">
                <p className="hidden text-xs text-muted-foreground @min-[570px]:block">
                  {status.stale ? 'Saved snapshot' : 'As of'}{' '}
                  <time dateTime={data?.asOf} title={sourceTime?.full}>
                    {sourceTime?.short}
                  </time>
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={status.loading}
                  onClick={() => {
                    void refresh()
                  }}
                  aria-label="Refresh prices"
                  title={`Refresh prices · ${status.stale ? 'Saved snapshot' : 'As of'} ${sourceTime?.full}`}
                  className="bg-card"
                >
                  <RefreshCw className={cn('size-4', status.loading && 'motion-safe:animate-spin')} />
                </Button>
              </div>
              <div role="group" aria-label="Investment reporting currency" className="flex rounded-lg border bg-card p-0.5">
                {investmentReportingCurrencies.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={currencyDisplay === c}
                    onClick={() => setCurrencyDisplay(c)}
                    className={cn(
                      'min-h-9 rounded-md px-1.5 text-xs font-semibold @min-[320px]:px-2 @min-[350px]:px-3',
                      c === currencyDisplay ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {hasHoldings &&
                (canTrade ? (
                  <Button
                    type="button"
                    onClick={() => setEditor({})}
                    className="gap-1 px-2.5 text-xs shadow-none @min-[350px]:gap-2 @min-[350px]:px-4 @min-[350px]:text-sm"
                  >
                    <Plus className="size-4" />
                    Record trade
                  </Button>
                ) : (
                  <Link
                    to="/accounts"
                    state={{ addAccount: true, investment: false }}
                    className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"
                  >
                    Set up trade accounts
                  </Link>
                ))}
            </>
          )}
        </header>
        <InvestmentAttention
          positions={positions}
          quotes={quotes}
          refreshing={status.loading}
          onRefresh={() => {
            void refresh()
          }}
          onOpen={(a) => setSelected(a.id)}
        />
        {hasHoldings && <PortfolioSummary metrics={metrics} hidden={hidden} currency={currencyDisplay} />}
        {showHistory && (
          <div
            className={cn(
              'grid gap-3 sm:gap-4',
              hasHoldings && '@min-[920px]:grid-cols-[minmax(0,1.9fr)_minmax(350px,1fr)]',
            )}
          >
            <PortfolioHistoryChart
              stale={status.stale}
              history={investments.history}
              hidden={hidden}
              currency={currencyDisplay}
              currentValue={metrics?.total_value}
              accounts={accounts}
              onOpen={(a) => setSelected(a.id)}
            />
            {hasHoldings && (
              <PortfolioAllocation
                positions={positions}
                view={overviewView}
                onChange={updateAllocation}
                onOpen={(a) => setSelected(a.id)}
                hidden={hidden}
                currency={currencyDisplay}
              />
            )}
          </div>
        )}
        <HoldingsList
          positions={positions}
          quotes={quotes}
          trends={data?.trends}
          privacyMode={privacyMode}
          archivedOnly={archivedOnly}
          query={query}
          onQueryChange={setQuery}
          view={overviewView}
          onViewChange={updateOverview}
          refreshing={status.loading}
          onOpenDetail={(a) => setSelected(a.id)}
        />
        {!editor && !legacyTradeId && (
          <InvestmentDetailModal
            key={selected}
            account={opening}
            allTransactions={trades}
            quotes={quotes}
            exchangeRates={data?.exchangeRates ?? {}}
            privacyMode={privacyMode}
            onClose={closeDetail}
            metrics={metrics?.holdings.find((h) => h.account_id === selected)}
            reportingCurrency={currencyDisplay}
            onValuationSaved={() => {
              void saved()
            }}
            canTrade={canTrade}
            onTrade={(type) => setEditor({ holdingId: selected ?? undefined, type })}
            onEdit={(t) => {
              void editTrade(t)
            }}
            chartCache={investments.detailCache}
            revisionKey={`${data?.sourceRevision}:${data?.asOf}`}
            editing={editing}
            editError={editError}
          />
        )}
        {legacyTradeId && (
          <LegacyTradeDetails
            key={legacyTradeId}
            tradeId={legacyTradeId}
            hidden={hidden}
            onClose={() => setLegacyTradeId(null)}
            onSaved={saved}
          />
        )}
        {editor && (
          <TradeEditor
            accounts={[...finance.accounts.filter((a) => a.type === 'cash'), ...accounts]}
            holdingId={editor.holdingId}
            type={editor.type}
            edit={editor.edit}
            quotes={quotes}
            rates={data?.exchangeRates ?? {}}
            hidden={hidden}
            currency={currencyDisplay}
            sourceRevision={data?.sourceRevision}
            onClose={() => setEditor(null)}
            onSaved={saved}
          />
        )}
      </div>
    </FinanceDataBoundary>
  )
}
