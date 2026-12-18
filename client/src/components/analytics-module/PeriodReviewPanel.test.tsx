import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PeriodReviewPanel } from './PeriodReviewPanel'
import { buildReview } from './period-review'
import type { Transaction } from './types'

const privacy = vi.hoisted(() => ({ privacyMode: 'visible' }))
vi.mock('../../context/PrivacyContext', () => ({ usePrivacy: () => privacy }))
beforeEach(() => { privacy.privacyMode = 'visible' })

function show({ projected = false, spending = true, income = true, paycheck = 125 } = {}) {
  const purchase: Transaction = {
    id: 'one', account_id: 'travel', description: 'Market', category_id: 'food',
    date: '2026-12-10', status: 'posted', amount: -12,
  }
  const review = buildReview({
    accounts: [{ id: 'travel', type: 'cash', name: 'Travel', currency: 'EUR', balance: 100 }],
    categories: [
      { id: 'food', name: 'Groceries', icon: '🥑', type: 'expense' },
      { id: 'rent', name: 'Housing', type: 'expense' },
      { id: 'pay', name: 'Salary', type: 'income' },
    ],
    selected: [
      purchase,
      { ...purchase, id: 'two', description: 'Fruit', amount: -4, split_id: 's', split_description: 'Sunday shop' },
      ...[1, 2, 3, 4].map(n => ({ ...purchase, id: 'lunch-' + n, amount: -1, description: 'Lunch' })),
      { ...purchase, id: 'pay', description: 'Paycheck', amount: paycheck, category_id: 'pay' },
      { ...purchase, id: 'bill', status: 'pending', pending_kind: 'upcoming', amount: -3, date: '2026-12-18', occurrence_date: '2026-12-18' },
    ],
    history: [
      { ...purchase, id: 'early', date: '2026-10-10' },
      { ...purchase, id: 'old', date: '2026-11-02', description: 'Bakery', amount: -18 },
      { ...purchase, id: 'rent', date: '2026-11-03', description: 'Rent', category_id: 'rent', amount: -75 },
    ],
    comparisonReady: true, today: '2026-12-12', period: 'month', projected,
    startDate: '2026-12-01', endDate: '2026-12-31', convert: amount => amount * 400,
  })
  render(<PeriodReviewPanel review={review} summary spending={spending} income={income} currency="HUF" trend={null} />)
}

describe('period review details', () => {
  it.each([[125, 'border-success/35'], [10, 'border-destructive/35'], [20, 'border-border']] as const)(
    'colors the net by its current sign with a paycheck of %i', (paycheck, expected) => {
      show({ paycheck })
      const cards = within(screen.getByRole('region', { name: 'Period totals' }))
      expect(cards.getByRole('button', { name: /Income/ })).toHaveClass('border-success/35')
      expect(cards.getByRole('button', { name: /Expenses/ })).toHaveClass('border-destructive/35')
      expect(cards.getByRole('button', { name: /Net flow/ })).toHaveClass(expected)
    },
  )

  it('links chart slices to the same category entries and omits previous-only categories from the ring', () => {
    show()
    const section = screen.getByRole('region', { name: 'Category breakdown' })
    const segments = section.querySelectorAll('circle[stroke-dasharray]')
    expect(segments).toHaveLength(1)
    expect(segments[0]).toHaveAttribute('stroke-dasharray', '100 100')
    const list = within(section)
    fireEvent.focus(list.getByRole('button', { name: /Groceries/ }))
    expect(segments[0]).toHaveAttribute('stroke-width', '18')
    fireEvent.click(segments[0])
    expect(screen.getByRole('dialog', { name: 'Groceries' })).toHaveTextContent('6 entries')
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(list.getByRole('button', { name: 'Income' }))
    expect(list.getByText('Total income')).toBeVisible()
    fireEvent.click(section.querySelector('circle[stroke-dasharray]')!)
    expect(screen.getByRole('dialog', { name: 'Salary' })).toHaveTextContent('Paycheck')
  })

  it('switches periods and includes categories that disappeared when ranking changes', () => {
    show()
    const categories = within(screen.getByRole('region', { name: 'Category breakdown' }))
    const first = () => categories.getAllByRole('listitem')[0]
    expect(first()).toHaveTextContent('Groceries')
    fireEvent.click(categories.getByRole('button', { name: /Sort categories/ }))
    expect(first()).toHaveTextContent('Housing')
    fireEvent.click(within(first()).getByRole('button'))
    const dialog = within(screen.getByRole('dialog', { name: 'Housing' }))
    expect(dialog.getByText('No entries in this period.')).toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: /Nov 1–12/ }))
    expect(dialog.getByText('Rent')).toBeVisible()
    expect(dialog.getByText('−30 000 HUF')).toBeVisible()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('searches matching split lines and shows both native and converted amounts', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /Expenses/ }))
    const dialog = within(screen.getByRole('dialog', { name: 'Expenses' }))
    expect(dialog.getByText('6 entries')).toBeVisible()
    fireEvent.change(dialog.getByRole('searchbox'), { target: { value: 'fruit' } })
    expect(dialog.getByText('Matching total 1 600 HUF')).toBeVisible()
    expect(dialog.getByText('Sunday shop')).toBeVisible()
    expect(within(dialog.getByRole('listitem')).getByText('🥑')).toHaveAttribute('aria-hidden', 'true')
    expect(dialog.getByText(/Split · Fruit/)).toBeVisible()
    expect(dialog.getByText(/4 EUR/)).toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: /Nov 1–12/ }))
    expect(dialog.getByText('Bakery')).toBeVisible()
    expect(dialog.queryByText('Sunday shop')).toBeNull()
  })

  it('identifies estimates, drops the comparison and respects disabled category widgets', () => {
    show({ projected: true, spending: false })
    expect(screen.queryByText('Groceries')).toBeNull()
    expect(screen.getByText('Salary')).toBeVisible()
    expect(screen.queryByText(/Nov 1/)).toBeNull()
    const net = screen.getByRole('button', { name: /Net flow/ })
    expect(net).toHaveTextContent('+40 800 HUF')
    expect(net).toHaveTextContent('Includes 1 upcoming')
    fireEvent.click(net)
    expect(screen.getByText('Upcoming estimate')).toBeVisible()
    expect(screen.getByText('8 entries')).toBeVisible()
  })

  it('masks totals, native values, category changes and chart paths in privacy mode', () => {
    privacy.privacyMode = 'hidden'
    show()
    expect(screen.queryByRole('button', { name: /Sort categories/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Net flow/ })).toHaveClass('border-border')
    expect(document.querySelector('circle[stroke-dasharray]')).toBeNull()
    expect(document.querySelector('svg[viewBox="0 0 90 38"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Groceries/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('•••••• EUR')
    expect(document.body.textContent).not.toMatch(/\d[\d ]* (HUF|EUR)|[+-]?800|%|No change/)
  })
})
