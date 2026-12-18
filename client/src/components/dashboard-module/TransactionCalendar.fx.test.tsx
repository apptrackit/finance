import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TransactionCalendar } from './TransactionCalendar'

const props = {
  transactions: [{ id: 'expense', account_id: 'eur', amount: -20, date: '2026-09-01' }],
  currentMonth: new Date(2026, 8, 1), privacyMode: 'visible' as const,
  getCategoryName: () => 'Food', getCategoryIcon: () => '🥕',
  getAccountName: () => 'EUR bank', getAccountCurrency: () => 'EUR',
  masterCurrency: 'HUF',
}
describe('calendar missing FX', () => {
  it('withholds cumulative net flow and daily totals while keeping native transactions', () => {
    render(<TransactionCalendar {...props} convertToMasterCurrency={() => null} />)
    expect(screen.getByText('Cumulative net flow unavailable. Missing exchange rates.')).toBeInTheDocument()
    expect(screen.getByText('Day totals unavailable. Missing exchange rates.')).toBeInTheDocument()
    expect(screen.getByText('−20 EUR')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/)
  })
  it('opens the first matching day when a filter leaves the first of the month empty', () => {
    render(<TransactionCalendar {...props} transactions={[{ ...props.transactions[0], date: '2026-09-11' }]}
      convertToMasterCurrency={amount => amount * 2} />)
    expect(screen.getByText(/Through Sep 11/)).toHaveTextContent('-40 HUF')
    expect(screen.getByText('−20 EUR')).toBeVisible()
  })

  it('masks converted day totals in privacy mode', () => {
    render(<TransactionCalendar {...props} privacyMode="hidden" convertToMasterCurrency={amount => amount * 400} />)
    expect(screen.queryByText('Cumulative net flow')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain('8000')
    expect(screen.getByText('Expenses ••••••')).toBeInTheDocument()
  })
})

it('starts at zero and accumulates the visible posted activity through each selected date', () => {
  render(<TransactionCalendar {...props} transactions={[
    ...props.transactions, { ...props.transactions[0], id: 'pay', date: '2026-09-03', amount: 25 },
    { ...props.transactions[0], id: 'transfer', date: '2026-09-02', amount: 55, linked_transaction_id: 'other' },
  ]} convertToMasterCurrency={amount => amount * 2} />)
  expect(screen.getByText(/Through Sep 1/)).toHaveTextContent('-40 HUF')
  fireEvent.click(screen.getByRole('button', { name: /Wednesday September 2,/ }))
  expect(screen.getByText(/Through Sep 2/)).toHaveTextContent('-40 HUF')
  fireEvent.click(screen.getByRole('button', { name: /Thursday September 3,/ }))
  expect(screen.getByText(/Through Sep 3/)).toHaveTextContent('10 HUF')
  fireEvent.click(screen.getByRole('button', { name: /Friday September 4,/ }))
  expect(screen.getByText(/Through Sep 4/)).toHaveTextContent('10 HUF')
})
