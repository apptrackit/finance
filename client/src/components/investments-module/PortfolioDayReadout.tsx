import type { PortfolioHistoryPoint } from '../../../../shared/investment-history-contract'
import { amount, percentage, signedAmount, tone } from './overview'

export function PortfolioDayReadout({
  point,
  currency,
  hidden = false,
}: {
  point: PortfolioHistoryPoint
  currency: string
  hidden?: boolean
}) {
  const { value, net_invested: invested } = point
  const difference =
    value != null && Number.isFinite(value) && invested != null && Number.isFinite(invested) ? value - invested : null
  const gain = difference != null && Number.isFinite(difference) ? difference : null
  const ratio = gain != null && invested != null && invested > 0 ? (gain / invested) * 100 : null
  const gainPercent = ratio != null && Number.isFinite(ratio) ? ratio : null
  return <>
    <p>Total gain <span className={`font-semibold ${tone(gain, hidden)}`}>{signedAmount(gain, currency, hidden)}</span></p>
    {gainPercent != null && <span className={tone(gain, hidden)} title="Gain on net invested">
      {percentage(gainPercent, hidden)}
    </span>}
    {point.provisional && <span>Provisional</span>}
    {!hidden && point.contribution !== 0 && <p><span>Purchases</span> <span className="font-medium text-foreground">{amount(point.contribution, currency)}</span></p>}
    {!hidden && point.withdrawal !== 0 && <p><span>Sale proceeds</span> <span className="font-medium text-foreground">{amount(point.withdrawal, currency)}</span></p>}
  </>
}
