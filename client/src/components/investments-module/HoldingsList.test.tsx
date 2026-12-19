import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { HoldingsList } from './HoldingsList'
import type { Account } from './types'
import { calculatePosition } from './utils'

const accounts: Account[] = [
  { id: 'fund', type: 'investment', name: 'Global index', symbol: 'ZET', balance: 3.125, currency: 'SHARE',
    asset_type: 'etf', quote_currency: 'USD', updated_at: 1 },
  { id: 'coin', type: 'investment', name: 'Silver token', symbol: 'AGX', balance: 0.000000001837, currency: 'COIN',
    asset_type: 'crypto', quote_currency: 'USD', updated_at: 1 },
  { id: 'item', type: 'investment', name: 'Vintage watch', balance: 120, currency: 'USD',
    asset_type: 'manual', pricing_method: 'manual', updated_at: 1 },
]
const quotes = {
  ZET: { symbol: 'ZET', regularMarketPrice: 80, currency: 'USD', status: 'ok' as const, change_percent: 5 },
  AGX: { symbol: 'AGX', regularMarketPrice: 10, currency: 'USD', status: 'ok' as const, change_percent: -2 },
}
const positions = accounts.map(account => calculatePosition(account, [], quotes, { USD: 1 }))
const props = { positions, quotes, privacyMode: 'visible', onOpenDetail: vi.fn() }
const search = () => screen.getByRole('searchbox', { name: 'Search holdings' })
const order = () => within(screen.getByRole('table', { name: 'Investment holdings' }))
  .getAllByRole('row').slice(1).map(row => row.dataset.holdingId)

afterEach(cleanup)

it('combines name and ticker searches with the category and clears only the query on Escape', () => {
  render(<MemoryRouter><HoldingsList {...props} /></MemoryRouter>)
  fireEvent.change(search(), { target: { value: '  InDeX ' } })
  expect(order()).toEqual(['fund'])
  fireEvent.change(search(), { target: { value: 'gx' } })
  expect(order()).toEqual(['coin'])
  fireEvent.click(screen.getByRole('button', { name: 'ETF 1' }))
  expect(screen.getByText('No matching holdings')).toBeVisible()
  fireEvent.keyDown(search(), { key: 'Escape' })
  expect(search()).toHaveValue('')
  expect(order()).toEqual(['fund'])
  fireEvent.change(search(), { target: { value: 'watch' } })
  fireEvent.click(screen.getByRole('button', { name: 'Show all holdings' }))
  expect(search()).toHaveFocus()
  expect(search()).toHaveValue('')
  expect(screen.getByRole('button', { name: 'All 3' })).toHaveAttribute('aria-pressed', 'true')
  expect(order()).toEqual(['fund', 'item', 'coin'])
})

it('allows the parent to reset the query after an allocation selection', () => {
  const change = vi.fn()
  const list = (query: string) => <MemoryRouter><HoldingsList {...props} query={query} onQueryChange={change} /></MemoryRouter>
  const view = render(list('watch'))
  expect(order()).toEqual(['item'])
  fireEvent.click(screen.getByRole('button', { name: 'Clear holding search' }))
  expect(change).toHaveBeenCalledWith('')
  expect(search()).toHaveFocus()
  view.rerender(list(''))
  expect(order()).toHaveLength(3)
  fireEvent.change(search(), { target: { value: 'ZET' } })
  expect(change).toHaveBeenLastCalledWith('ZET')
})

it('uses only alphabetical order in privacy mode and restores the chosen financial sort', () => {
  const list = (privacyMode: string) => <MemoryRouter><HoldingsList {...props} privacyMode={privacyMode} /></MemoryRouter>
  const view = render(list('visible'))
  fireEvent.click(screen.getByRole('button', { name: 'Price · today' }))
  expect(order()).toEqual(['fund', 'coin', 'item'])
  view.rerender(list('hidden'))
  expect(order()).toEqual(['coin', 'item', 'fund'])
  expect(screen.getByRole('columnheader', { name: 'Holding' })).toHaveAttribute('aria-sort', 'ascending')
  expect(screen.queryByRole('combobox', { name: 'Sort holdings' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Value' })).not.toBeInTheDocument()
  expect(screen.getByRole('table')).not.toHaveTextContent(/3,125|1837|USD|%/)
  view.rerender(list('visible'))
  expect(screen.getByRole('combobox', { name: 'Sort holdings' })).toHaveValue('day:desc')
  expect(order()).toEqual(['fund', 'coin', 'item'])
})

it('shows stored fractional holdings without treating a manual total as a quantity', () => {
  render(<MemoryRouter><HoldingsList {...props} /></MemoryRouter>)
  expect(screen.getByText('3,125 shares')).toBeVisible()
  expect(screen.getByText('0,000000001837 COIN')).toBeVisible()
  const manual = screen.getByRole('button', { name: 'Open Vintage watch details' }).closest('tr')!
  expect(within(manual).getByText('Manual value')).toBeVisible()
  expect(within(manual).getAllByText('120 USD')).toHaveLength(1)
  expect(manual.querySelector('th')).not.toHaveTextContent(/120|USD/)
})
