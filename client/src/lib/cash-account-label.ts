import { formatStoredCashAmount } from './amount'

const currencyFlags: Record<string, string | undefined> = {
  HUF: '🇭🇺',
  EUR: '🇪🇺',
  USD: '🇺🇸',
  GBP: '🇬🇧',
  CHF: '🇨🇭',
  PLN: '🇵🇱',
  CZK: '🇨🇿',
  RON: '🇷🇴',
  MXN: '🇲🇽',
}

export function cashAccountPickerName({ name, currency }: { name: string; currency: string }): string {
  const flag = currencyFlags[currency.toUpperCase()]
  return flag ? `${flag} ${name}` : name
}

type CashAccount = { name: string; currency: string; balance: number }

export function cashAccountPickerBalance(account: CashAccount, hideBalance: boolean): string {
  const amount = hideBalance ? '••••••' : formatStoredCashAmount(account.balance)
  return `${amount} ${account.currency}`
}

export function cashAccountPickerLabel(account: CashAccount, hideBalance: boolean): string {
  return `${cashAccountPickerName(account)} • ${cashAccountPickerBalance(account, hideBalance)}`
}
