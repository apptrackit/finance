import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { PortfolioHistoryResponse } from '../../../../shared/investment-history-contract'
import { historyFixture } from '../../test/investment-fixture'
import { PortfolioHistoryChart } from './PortfolioHistoryChart'
import type { Account } from './types'

const fund: Account = { id: 'fund', type: 'investment', name: 'Global index', symbol: 'AAA', balance: 3, currency: 'SHARE', updated_at: 1 }

function fixture() {
  const data = historyFixture(new URLSearchParams({ currency: 'EUR' })) as PortfolioHistoryResponse
  const summary = data.summary
  Object.assign(summary, {
    start_value: 600, contribution: 90, withdrawal: 320, gain: -130, end_value: 240,
    status: 'partial', reasons: ['incomplete_daily_values'], estimated_return_percent: null,
  })
  // The range covers a fully sold holding, with a price gap between known endpoints.
  const source = { first_price_as_of: data.prior_date, last_price_as_of: data.to }
  data.holdings = [
    { ...source, account_id: fund.id, name: fund.name, archived: false,
      summary: { ...summary, start_value: 100, withdrawal: 0, gain: 50, status: 'complete', reasons: [], estimated_return_percent: 28 } },
    { ...source, account_id: 'sold', name: 'Former holding', archived: true,
      summary: { ...summary, start_value: 500, contribution: 0, gain: -180, end_value: 0 } },
  ]
  data.points = [
    { ...data.points[0], contribution: 90, withdrawal: 320, value: 250, event: true },
    { ...data.points[0], date: '2026-10-10', value: null },
    { ...data.points[1], value: 240 },
  ]
  return { range: '1m' as const, setRange: vi.fn(), data, error: false, errorMessage: null, loading: false, refresh: vi.fn() }
}

function review() {
  fireEvent.click(screen.getByRole('button', { name: 'What changed' }))
  return within(screen.getByRole('dialog', { name: 'What changed' }))
}

afterEach(cleanup)

it('separates purchases and sale proceeds from performance and ranks archived losses alongside active gains', () => {
  const history = fixture()
  const onOpen = vi.fn()
  render(<PortfolioHistoryChart history={history} hidden={false} currency="EUR" accounts={[fund]} onOpen={onOpen} />)
  const dialog = review()
  expect(dialog.getByText('Opening value').parentElement).toHaveTextContent('600 EUR')
  expect(dialog.getByText('Purchases').parentElement).toHaveTextContent('+90 EUR')
  expect(dialog.getByText('Sale proceeds').parentElement).toHaveTextContent('-320 EUR')
  expect(dialog.getByText('Range gain').parentElement).toHaveTextContent('-130 EUR')
  expect(dialog.getByText('Closing value').parentElement).toHaveTextContent('240 EUR')
  expect(dialog.getByText('Unavailable')).toBeVisible()
  expect(dialog.getByText(/complete daily history/)).toBeVisible()
  const [first, second] = dialog.getAllByRole('listitem')
  expect(first).toHaveTextContent('Archived')
  expect(first).toHaveTextContent('-180 EUR')
  expect(second).toHaveTextContent('+50 EUR')
  fireEvent.click(within(first).getByRole('button'))
  expect(within(first).getByText('Closing value').parentElement).toHaveTextContent('0 EUR')
  expect(dialog.queryByText('Open holding')).not.toBeInTheDocument()
  fireEvent.click(within(second).getByRole('button'))
  expect(second).toHaveTextContent('+28%')
  fireEvent.click(dialog.getByRole('button', { name: 'Open holding' }))
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(fund)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('preserves unknown gain independently of known rows, zeroes and available endpoints', () => {
  const history = fixture()
  history.data.summary.gain = null
  history.data.holdings[1].summary.gain = null
  history.data.holdings[1].summary.reasons = ['unsupported_event']
  history.data.holdings[0].summary.gain = 0
  render(<PortfolioHistoryChart history={history} hidden={false} currency="EUR" />)
  const dialog = review()
  expect(dialog.getByText('Range gain').parentElement).toHaveTextContent('Unavailable')
  const rows = dialog.getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('0 EUR')
  expect(rows[1]).toHaveTextContent('Unavailable')
  fireEvent.click(within(rows[1]).getByRole('button'))
  expect(rows[1]).toHaveTextContent('Historical units could not be verified')
  expect(screen.getByRole('dialog').innerHTML).not.toMatch(/NaN|Infinity|stock split/)
})

it('keeps expansion across same-range revalidation, labels saved history and removes the entire review for privacy', () => {
  const history = fixture()
  const chart = (hidden: boolean) => <PortfolioHistoryChart history={history} hidden={hidden} currency="EUR" />
  const view = render(chart(false))
  fireEvent.click(review().getByRole('button', { name: /Former holding/ }))
  history.data = { ...history.data, as_of: '2026-10-17T17:00:00Z' }
  view.rerender(chart(false))
  expect(screen.getByRole('button', { name: /Former holding/ })).toHaveAttribute('aria-expanded', 'true')
  history.error = true
  view.rerender(chart(false))
  expect(screen.getByRole('dialog')).toHaveTextContent('Showing saved history')
  view.rerender(chart(true))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'What changed' })).not.toBeInTheDocument()
  expect(view.container).not.toHaveTextContent(/EUR|Global index|Former holding|Trade days/)
})

it('marks a trade day once and exposes both gross flows when inspecting the chart by keyboard', () => {
  const history = fixture()
  const { container } = render(<PortfolioHistoryChart history={history} hidden={false} currency="EUR" />)
  const slider = screen.getByRole('slider')
  const markers = () => container.querySelectorAll('[data-series="value"] circle[stroke]')
  expect(markers()).toHaveLength(1)
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.parentElement?.children).toHaveLength(1)
  expect(screen.getByText('Total gain').compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining('Purchases 90 EUR · Sale proceeds 320 EUR'))
  expect(screen.getByText('Purchases').parentElement).toHaveTextContent('90 EUR')
  expect(screen.getByText('Sale proceeds').parentElement).toHaveTextContent('320 EUR')
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining('Unavailable'))
  fireEvent.click(screen.getByRole('button', { name: 'Trade days' }))
  expect(markers()).toHaveLength(0)
  expect(history.refresh).not.toHaveBeenCalled()
})
