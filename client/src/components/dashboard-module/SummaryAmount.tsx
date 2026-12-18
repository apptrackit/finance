import { formatAmount, formatReportAmount } from '../../lib/amount'

type SummaryAmountProps = {
  value: number | null
  hidden: boolean
  signed?: boolean
  inButton?: boolean
}

export function SummaryAmount({ value, hidden, signed = false, inButton = false }: SummaryAmountProps) {
  if (value === null) return 'Unavailable'
  if (hidden) return '••••••'

  // Drop fractional units before displaying the sign, including for expenses.
  const whole = formatReportAmount(Math.trunc(value), signed)
  if (Number.isInteger(value)) return whole

  const magnitude = formatAmount(Math.abs(value)).replace('.', ',')
  const exact = (value < 0 ? '−' : signed ? '+' : '') + magnitude
  return (
    <span title={exact} tabIndex={inButton ? undefined : 0} className="cursor-help focus:after:content-[attr(title)] group-focus-visible:after:content-[attr(title)] group/amount">
      <span className="group-focus/amount:hidden group-focus-visible:hidden">{whole}</span>
    </span>
  )
}
