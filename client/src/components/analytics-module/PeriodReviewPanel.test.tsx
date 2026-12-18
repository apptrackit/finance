import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PeriodReviewPanel } from './PeriodReviewPanel'
import { buildReview } from './period-review'
import type { Transaction } from './types'

const privacy = vi.hoisted(() => ({ privacyMode: 'visible' }))
vi.mock('../../context/PrivacyContext', () => ({ usePrivacy: () => privacy }))
beforeEach(() => { privacy.privacyMode = 'visible' })

function show({ projected = false, spending = true, income = true, paycheck = 125 } = {},
  overrides: Partial<Parameters<typeof buildReview>[0]> = {}) {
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
    ...overrides,
  })
  render(<PeriodReviewPanel review={review} summary spending={spending} income={income} currency="HUF" trend={null} />)
}

function openSummary(name: string) {
  const cards = within(screen.getByRole('region', { name: 'Period totals' }))
  fireEvent.click(cards.getByRole('button', { name: new RegExp(name) }))
  return within(screen.getByRole('dialog', { name }))
}

describe('period review details', () => {
  it.each([
    ['Income', '0 HUF', '+50 000 HUF'],
    ['Expenses', '−37 200 HUF', '−8 000 HUF'],
    ['Net flow', '−37 200 HUF', '+42 000 HUF'],
  ])('opens %s with the later period active on the right and compares signed totals', (name, previous, current) => {
    show()
    const dialog = openSummary(name)
    const [left, right] = within(dialog.getByRole('group', { name: 'Period for entries' })).getAllByRole('button')
    expect(left).toHaveTextContent('Nov 1–12, 2026')
    expect(left).toHaveTextContent(previous)
    expect(left).toHaveAttribute('aria-pressed', 'false')
    expect(right).toHaveTextContent('Dec 1–12, 2026')
    expect(right).toHaveTextContent(current)
    expect(right).toHaveAttribute('aria-pressed', 'true')
    const chart = dialog.getByRole('slider')
    expect(chart).toHaveAttribute('aria-valuetext', 'Nov 12, 2026 · ' + previous + ' / Dec 12, 2026 · ' + current)
    expect(chart.querySelector('path[stroke-dasharray]')).toBeInTheDocument()
    fireEvent.click(left)
    expect(left).toHaveAttribute('aria-pressed', 'true')
    expect(dialog.getByText(name === 'Income' ? 'No entries in this period.' : 'Bakery')).toBeVisible()
    fireEvent.click(right)
    expect(dialog.getByText(name === 'Income' ? 'Paycheck' : 'Market')).toBeVisible()
  })

  it('previews only the selected period’s entries and restores them on pointer leave', () => {
    show()
    const dialog = openSummary('Net flow')
    const chart = dialog.getByRole('slider')
    fireEvent.keyDown(chart, { key: 'Home' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Nov 1, 2026 · 0 HUF / Dec 1, 2026 · 0 HUF')
    expect(dialog.getByText('No entries on this day.')).toBeVisible()
    expect(dialog.queryByText('Paycheck')).toBeNull()
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Nov 2, 2026 · −7 200 HUF / Dec 2, 2026 · 0 HUF')
    expect(dialog.getByText('−7 200 HUF')).toBeVisible()
    expect(dialog.queryByText('Bakery')).toBeNull()
    expect(dialog.getByRole('status')).toHaveTextContent('Dec 2, 2026 Change 0 HUF')
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 188))
    fireEvent.pointerDown(chart, { clientX: 318, pointerType: 'touch' })
    fireEvent.pointerLeave(chart, { pointerType: 'touch' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Nov 6, 2026 · −37 200 HUF / Dec 6, 2026 · 0 HUF')
    fireEvent.pointerMove(chart, { clientX: 498, pointerType: 'mouse' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Nov 10, 2026 · −37 200 HUF / Dec 10, 2026 · +42 000 HUF')
    expect(dialog.getByText('7 entries')).toBeVisible()
    fireEvent.pointerMove(chart, { clientX: 543, pointerType: 'mouse' })
    expect(dialog.queryAllByRole('listitem')).toHaveLength(0)
    fireEvent.pointerLeave(chart, { pointerType: 'mouse' })
    expect(chart).toHaveAttribute('aria-valuenow', '12')
    expect(dialog.getByText('Paycheck')).toBeVisible()
    expect(dialog.queryByText('Bakery')).toBeNull()
  })

  it('pins the first day, ignores incidental movement, and lets a click move or clear the pin', () => {
    const tx = { account_id: 'travel', date: '2026-12-01' }
    show({}, { selected: [
      { ...tx, id: 'one', description: 'Wages', amount: 125 },
      { ...tx, id: 'two', description: 'Phone', amount: -5 },
      { ...tx, id: 'three', description: 'Lunch', amount: -4, date: '2026-12-02' },
    ] })
    const dialog = openSummary('Net flow')
    const chart = dialog.getByRole('slider')
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 188))
    fireEvent.pointerMove(chart, { clientX: 93 })
    expect(dialog.getByText('2 entries')).toBeVisible()
    expect(dialog.queryByText('Lunch')).toBeNull()
    fireEvent.click(chart, { clientX: 93 })
    fireEvent.pointerMove(chart, { clientX: 138 })
    fireEvent.pointerLeave(chart)
    fireEvent.blur(chart)
    expect(dialog.getByRole('status')).toHaveTextContent('Change +48 000 HUF')
    expect(dialog.getByText('Wages')).toBeVisible()
    expect(dialog.getByText('Phone')).toBeVisible()
    fireEvent.click(chart, { clientX: 138 })
    expect(dialog.getByRole('status')).toHaveTextContent('Change −1 600 HUF')
    expect(dialog.getByText('1 entry')).toBeVisible()
    expect(dialog.getByText('Lunch')).toBeVisible()
    expect(dialog.queryByText('Wages')).toBeNull()
    expect(chart).toHaveAttribute('aria-valuetext', expect.stringContaining('+46 400 HUF'))
    fireEvent.click(chart, { clientX: 138 })
    expect(dialog.getByText('3 entries')).toBeVisible()
    expect(dialog.queryByRole('status')).toBeNull()
  })

  it('preserves search and split details while pinned, then compares the same day across periods', () => {
    show()
    const dialog = openSummary('Expenses')
    const chart = dialog.getByRole('slider')
    const search = dialog.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'Fruit' } })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.keyDown(chart, { key: ' ' })
    expect(dialog.getByText('No entries on this day.')).toBeVisible()
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(dialog.getByRole('status')).toHaveTextContent('Change −8 000 HUF')
    expect(dialog.getByText('Sunday shop')).toBeVisible()
    expect(dialog.getByText('Matching total 1 600 HUF')).toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: 'Show all' }))
    expect(search).toHaveValue('Fruit')
    expect(chart).toHaveFocus()
    fireEvent.keyDown(chart, { key: 'Home' })
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    fireEvent.keyDown(chart, { key: 'Enter' })
    const previous = dialog.getByRole('button', { name: /Nov 1–12/ })
    fireEvent.click(previous)
    expect(dialog.getByText('Bakery')).toBeVisible()
    expect(dialog.queryByText('Rent')).toBeNull()
    expect(dialog.getByRole('status')).toHaveTextContent('Nov 2, 2026')
    fireEvent.keyDown(previous, { key: 'Escape' })
    expect(dialog.getByText('Rent')).toBeVisible()
    expect(dialog.queryByRole('status')).toBeNull()
    fireEvent.keyDown(chart, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('cancels a scroll gesture and pins a touch drag at release without toggling on the following click', () => {
    show()
    const dialog = openSummary('Income')
    const chart = dialog.getByRole('slider')
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 188))
    fireEvent.pointerDown(chart, { clientX: 93, pointerType: 'touch' })
    fireEvent.pointerCancel(chart, { pointerType: 'touch' })
    expect(dialog.queryByRole('status')).toBeNull()
    fireEvent.pointerDown(chart, { clientX: 93, pointerType: 'touch' })
    fireEvent.pointerMove(chart, { clientX: 498, pointerType: 'touch' })
    fireEvent.pointerUp(chart, { clientX: 498, pointerType: 'touch' })
    fireEvent.click(chart, { clientX: 498 })
    fireEvent.pointerLeave(chart, { pointerType: 'touch' })
    expect(dialog.getByRole('button', { name: 'Show all' })).toBeVisible()
    expect(dialog.getByRole('status')).toHaveTextContent('Dec 10, 2026')
    expect(dialog.getByText('Paycheck')).toBeVisible()
  })

  it('uses the exact year-to-date cutoff and month-end dates for earlier points', () => {
    const pay = { id: 'pay', account_id: 'travel', amount: 10 }
    show({}, {
      period: 'year', today: '2024-02-29', startDate: '2024-01-01', endDate: '2024-12-31',
      selected: [{ ...pay, date: '2024-02-29' }], history: [{ ...pay, date: '2023-01-01' }],
    })
    const dialog = openSummary('Income')
    const chart = dialog.getByRole('slider')
    expect(chart).toHaveAttribute('aria-valuetext', 'Feb 28, 2023 · +4 000 HUF / Feb 29, 2024 · +4 000 HUF')
    fireEvent.keyDown(chart, { key: 'Enter' })
    expect(dialog.getByText('1 entry')).toBeVisible()
    expect(dialog.getByRole('status')).toHaveTextContent('February 2024')
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Jan 31, 2023 · +4 000 HUF / Jan 31, 2024 · 0 HUF')
    expect(dialog.getByText('No entries this month.')).toBeVisible()
    fireEvent.click(dialog.getByRole('button', { name: /2023/ }))
    expect(dialog.getByRole('status')).toHaveTextContent('January 2023')
    expect(dialog.getByText('1 entry')).toBeVisible()
  })

  it('stops the shorter month at its last day instead of inventing a matching value', () => {
    const pay = { id: 'pay', account_id: 'travel', amount: 10 }
    show({}, {
      startDate: '2026-02-01', endDate: '2026-02-28',
      selected: [{ ...pay, date: '2026-02-28' }], history: [{ ...pay, date: '2026-01-01' }],
    })
    const dialog = openSummary('Income')
    const chart = dialog.getByRole('slider')
    fireEvent.keyDown(chart, { key: 'End' })
    expect(chart).toHaveAttribute('aria-valuetext', 'Jan 31, 2026 · +4 000 HUF / No matching day')
    expect(chart.querySelectorAll('circle')).toHaveLength(1)
    expect(dialog.getByText('No matching day in this period.')).toBeVisible()
    expect(dialog.getByRole('status')).not.toHaveTextContent('HUF')
  })

  it('limits a partial year to the inspected month through today and preserves pagination on preview', () => {
    const tx = { account_id: 'travel', date: '2026-01-05', amount: 1 }
    show({}, {
      period: 'year', today: '2026-02-14', startDate: '2026-01-01', endDate: '2026-12-31',
      selected: [
        ...Array.from({ length: 31 }, (_, i) => ({ ...tx, id: String(i) })),
        { ...tx, id: 'now', description: 'Interest', date: '2026-02-14' },
        { ...tx, id: 'future', description: 'Later', date: '2026-02-15' },
      ],
      history: [{ ...tx, id: 'earlier', date: '2025-01-01' }],
    })
    const dialog = openSummary('Income')
    fireEvent.click(dialog.getByRole('button', { name: 'Show more entries' }))
    const chart = dialog.getByRole('slider')
    fireEvent.keyDown(chart, { key: 'End' })
    expect(dialog.getByRole('status')).toHaveTextContent('Feb 1–14, 2026 Change +400 HUF')
    expect(dialog.getAllByRole('listitem')).toHaveLength(1)
    expect(dialog.getByText('Interest')).toBeVisible()
    fireEvent.blur(chart)
    expect(dialog.getAllByRole('listitem')).toHaveLength(32)
    expect(dialog.queryByText('Later')).toBeNull()
  })

  it.each([{ period: 'allTime' as const }, { comparisonReady: false }, { projected: true }])(
    'keeps single-period entries without a comparison for %o', options => {
      show({}, options)
      const dialog = openSummary('Expenses')
      expect(dialog.queryByRole('slider')).toBeNull()
      expect(dialog.getByText('Sunday shop')).toBeVisible()
      expect(dialog.queryByText(/Nov 1/)).toBeNull()
    },
  )

  it('keeps both periods selectable when neither has activity for this metric', () => {
    show({ paycheck: 0 })
    const dialog = openSummary('Income')
    expect(dialog.queryByRole('slider')).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: /Nov 1–12/ }))
    expect(dialog.getByText('No entries in this period.')).toBeVisible()
  })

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
    expect(dialog.queryByRole('slider')).toBeNull()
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
    const dialog = openSummary('Net flow')
    expect(dialog.queryByRole('slider')).toBeNull()
    expect(document.body.textContent).not.toMatch(/\d[\d ]* (HUF|EUR)/)
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Groceries/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('•••••• EUR')
    expect(document.body.textContent).not.toMatch(/\d[\d ]* (HUF|EUR)|[+-]?800|%|No change/)
  })
})
