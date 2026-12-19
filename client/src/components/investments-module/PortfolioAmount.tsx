import { amountNumber, mask } from './overview'

export function PortfolioAmount({ value, currency, hidden, signed }: {
  value?: number | null
  currency: string
  hidden: boolean
  signed?: boolean
}) {
  if (hidden) return mask
  if (value == null || !Number.isFinite(value)) return 'Unavailable'
  return <>{signed && value > 0 && '+'}{amountNumber(value, currency)}{' '}
    <span className="text-[max(0.75rem,0.56em)] font-medium tracking-normal text-muted-foreground">{currency}</span>
  </>
}
