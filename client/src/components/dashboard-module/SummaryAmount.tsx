import { formatReportAmount } from '../../lib/amount'

type SummaryAmountProps = {
  value: number | null
  hidden: boolean
  signed?: boolean
}

export function SummaryAmount({ value, hidden, signed = false }: SummaryAmountProps) {
  if (value === null) return 'Unavailable'
  if (hidden) return '••••••'

  // Drop fractional units before displaying the sign, including for expenses.
  const whole = formatReportAmount(Math.trunc(value), signed)
  if (Number.isInteger(value)) return whole

  return <span title={formatReportAmount(value, signed)}>{whole}</span>
}
