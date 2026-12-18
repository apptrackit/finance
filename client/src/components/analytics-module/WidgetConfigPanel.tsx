import { Modal } from '../common/modal'
import { TrendingUp, BarChart3, BrainCircuit, ArrowUpCircle, ArrowDownCircle, LineChart, ChartBar, Receipt, Layers, GitFork } from 'lucide-react'
import { WIDGET_DEFS, type WidgetId } from './widgetConfig'

const WIDGET_ICONS: Record<WidgetId, React.ReactNode> = {
  'summary-cards':        <Layers className="h-4 w-4" />,
  'cash-balance-trend':   <TrendingUp className="h-4 w-4" />,
  'income-chart':         <ArrowUpCircle className="h-4 w-4" />,
  'expenses-chart':       <ArrowDownCircle className="h-4 w-4" />,
  'income-expenses-trend':<BarChart3 className="h-4 w-4" />,
  'account-trends':       <LineChart className="h-4 w-4" />,
  'income-breakdown':     <ChartBar className="h-4 w-4" />,
  'spending-breakdown':   <ChartBar className="h-4 w-4" />,
  'money-map':            <GitFork className="h-4 w-4" />,
  'top-expenses':         <Receipt className="h-4 w-4" />,
  'ai-financial-forecast': <BrainCircuit className="h-4 w-4" />,
}

interface WidgetConfigPanelProps {
  isOpen: boolean
  onClose: () => void
  visibility: Record<WidgetId, boolean>
  onToggle: (id: WidgetId) => void
  widgetHasData: Record<WidgetId, boolean>
  conversionsUnavailable?: boolean
}

function Toggle({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full shadow-lg ring-0 transition-transform duration-200 ${
          checked ? 'translate-x-5 bg-primary-foreground' : 'translate-x-0 bg-foreground'
        }`}
      />
    </span>
  )
}

export function WidgetConfigPanel({
  isOpen,
  onClose,
  visibility,
  onToggle,
  widgetHasData,
  conversionsUnavailable = false,
}: WidgetConfigPanelProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Customize Analytics" placement="drawer"
      className="flex flex-col overflow-hidden sm:m-0 sm:h-dvh sm:max-h-dvh sm:max-w-sm sm:rounded-none"
      contentClassName="flex min-h-0 flex-1 flex-col p-0 sm:p-0"
      headerClassName="px-5 py-4 sm:px-5 sm:py-4">
      {/* Widget list */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {WIDGET_DEFS.map(widget => {
          const isVisible = visibility[widget.id]
          const hasData = widgetHasData[widget.id]

          const missingRates = conversionsUnavailable && widget.id !== 'account-trends' && widget.id !== 'ai-financial-forecast'
          return (
            <button
              key={widget.id}
              type="button" role="switch" aria-checked={isVisible} aria-label={widget.label}
              onClick={() => onToggle(widget.id)}
              className={`w-full text-left rounded-xl border p-3.5 transition-all duration-200 group ${
                isVisible
                  ? 'bg-background border-border/60 hover:border-primary/40 hover:bg-secondary/30'
                  : 'bg-muted/30 border-border/30 hover:border-border/50 hover:bg-muted/50'
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Icon */}
                <div
                  className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                    isVisible
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground/50'
                  }`}
                >
                  {WIDGET_ICONS[widget.id]}
                </div>

                {/* Text */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-sm font-medium transition-colors ${
                        isVisible ? 'text-foreground' : 'text-muted-foreground/60'
                      }`}
                    >
                      {widget.label}
                    </span>
                    {(missingRates || !hasData) && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 leading-none">
                        {missingRates ? 'Missing rates' : 'No data'}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs mt-0.5 transition-colors leading-relaxed ${
                      isVisible ? 'text-muted-foreground' : 'text-muted-foreground/40'
                    }`}
                  >
                    {widget.description}
                  </p>
                  {widget.note && (
                    <p className={`text-[11px] mt-1 italic transition-colors ${
                      isVisible ? 'text-muted-foreground/70' : 'text-muted-foreground/30'
                    }`}>
                      {widget.note}
                    </p>
                  )}
                </div>

                {/* Toggle */}
                <Toggle checked={isVisible} />
              </div>
            </button>
          )
        })}
      </div>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-border/60 shrink-0">
        <p className="text-xs text-muted-foreground/60 text-center mb-3">
          Changes are saved automatically
        </p>
        <button
          onClick={onClose}
          className="w-full h-9 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          Done
        </button>
      </div>
    </Modal>
  )
}
