import type { ComponentProps } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountList } from './AccountList'

const alerts = vi.hoisted(() => ({ confirm: vi.fn(), showAlert: vi.fn() }))
const privacy = vi.hoisted(() => ({ hidden: false }))
vi.mock('../../context/AlertContext', () => ({ useAlert: () => alerts }))
vi.mock('../../context/PrivacyContext', () => ({ usePrivacy: () => ({ privacyMode: privacy.hidden ? 'hidden' : 'visible', shouldHideInvestment: () => privacy.hidden }) }))
const accounts = [
  { id: 'active', name: 'Everyday', type: 'cash' as const, balance: 0, currency: 'HUF' },
  { id: 'archived', name: 'Old account', type: 'cash' as const, balance: 0, currency: 'HUF', archived_at: 1 },
]
const refresh = vi.fn()
const fetchMock = vi.fn<typeof fetch>()
let fail = false
beforeEach(() => {
  alerts.confirm.mockResolvedValue(true)
  alerts.showAlert.mockClear()
  refresh.mockClear()
  privacy.hidden = false
  fail = false
  fetchMock.mockClear()
  fetchMock.mockImplementation(async (input, options) => {
    if (String(input).includes('open.er-api')) return Response.json({ rates: { USD: 1, HUF: 360 } })
    if (options?.method && options.method !== 'GET') return fail ? Response.json({ error: 'Save rejected' }, { status: 409 }) : Response.json({})
    return Response.json([])
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function open() { return render(<AccountList manage accounts={accounts} onAccountAdded={refresh} />) }

describe('dedicated account management', () => {
  it('shows independent active-group shares, withholding incomplete groups and masking private shares', () => {
    const sample: ComponentProps<typeof AccountList>['accounts'] = [
      { id: 'a', name: 'Cash A', type: 'cash', balance: 60, currency: 'USD', is_locked: true },
      { id: 'b', name: 'Cash B', type: 'cash', balance: 40, currency: 'EUR', exclude_from_cash_balance: true, exclude_from_net_worth: true },
      { id: 'i', name: 'Investment', type: 'investment', asset_type: 'manual', balance: 100, currency: 'USD' },
      accounts[1],
    ]
    const { rerender } = render(<AccountList manage accounts={sample} sortValues={{ a: 60, b: 40, i: 100 }} onAccountAdded={refresh} />)
    expect(screen.getByText('60.0%')).toBeInTheDocument()
    expect(screen.getByText('40.0%')).toBeInTheDocument()
    expect(screen.getByText('100.0%')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Archived accounts' })).queryByText(/\d+\.\d+%/)).not.toBeInTheDocument()
    rerender(<AccountList manage accounts={sample} sortValues={{ a: 60, b: null, i: 100 }} onAccountAdded={refresh} />)
    expect(screen.getAllByText('Share unavailable')).toHaveLength(2)
    expect(screen.getByText('100.0%')).toBeInTheDocument()
    privacy.hidden = true
    rerender(<AccountList manage accounts={sample} sortValues={{ a: 60, b: 40, i: 100 }} onAccountAdded={refresh} />)
    expect(screen.queryByText(/\d+\.\d+%/)).not.toBeInTheDocument()
    expect(screen.getAllByText('Share hidden')).toHaveLength(3)
  })

  it('shows active/archived groups and restores through the persisted endpoint', async () => {
    open()
    expect(screen.getByText('1 active · 1 archived')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Archived accounts' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore', exact: true }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(alerts.confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('remain paused') }))
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/accounts/archived/restore'), expect.objectContaining({ method: 'PATCH' }))
  })

  it('explains archive failure without refreshing or hiding actions', async () => {
    fail = true
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Everyday' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive account', exact: true }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(refresh).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Everyday' }))
    expect(await screen.findByRole('menuitem', { name: 'Archive account', exact: true })).toBeEnabled()
  })

  it('preserves the centered account dialog draft and exclusions when a save fails', async () => {
    fail = true
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Renamed account' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Net worth' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Renamed account')
    expect(screen.getByRole('switch', { name: 'Net worth' })).not.toBeChecked()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('tracks semantic changes and reverts all saved fields without writing', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '0,00' } })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Draft' } })
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'EUR' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Cash balance' }))
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(save).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Revert' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Everyday')
    expect(screen.getByLabelText('Currency')).toHaveValue('HUF')
    expect(screen.getByRole('switch', { name: 'Cash balance' })).toBeChecked()
    expect(save).toBeDisabled()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false)
  })

  it('previews signed differences and keeps incomplete balances unsaved', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '-12,50' } })
    expect(screen.getByText('-12.50 HUF')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record as transaction' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '-' } })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.queryByRole('group', { name: 'Balance adjustment method' })).not.toBeInTheDocument()
    expect(screen.getByText('Enter a complete balance to save.')).toBeInTheDocument()
  })

  it('defaults to the existing adjustment confirmation flow and retains the draft on cancel', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '125,50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('dialog', { name: 'Record the difference' })).toHaveTextContent('Balance adjustment · Everyday')
    expect(screen.queryByRole('dialog', { name: 'Edit account' })).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Record the difference' })).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText('Balance')).toHaveValue('125.50')
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false)
  })

  it('records a single-line adjustment through the account update', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '125,50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    const composer = screen.getByRole('dialog', { name: 'Record the difference' })
    fireEvent.change(within(composer).getByLabelText('Description'), { target: { value: 'Cash count' } })
    fireEvent.click(within(composer).getByRole('button', { name: 'Save and update balance' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const writes = fetchMock.mock.calls.filter(([, options]) => options?.method === 'PUT' || options?.method === 'POST')
    expect(writes).toHaveLength(1)
    expect(JSON.parse(String(writes[0][1]?.body))).toMatchObject({ balance: 125.5, adjustWithTransaction: true,
      splitTransactions: [{ amount: 125.5, description: 'Cash count', category_id: '' }] })
  })

  it.each([false, true])('saves a split and the account in one request, including after a retry (%s)', async retry => {
    let rejected = retry
    fetchMock.mockImplementation(async (input, options) => {
      if (String(input).includes('open.er-api')) return Response.json({ rates: { USD: 1, HUF: 360 } })
      if (options?.method && options.method !== 'GET') return rejected ? Response.json({ error: 'Split rejected' }, { status: 409 }) : Response.json({})
      if (String(input).endsWith('/categories')) return Response.json([
        { id: 'salary', name: 'Salary', icon: '💼', type: 'income' }, { id: 'refund', name: 'Refunds', icon: '↩️', type: 'income' }])
      return Response.json([])
    })
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    const composer = screen.getByRole('dialog', { name: 'Record the difference' })
    await waitFor(() => expect(within(composer).getByRole('option', { name: /Salary/ })).toBeInTheDocument())
    fireEvent.click(within(composer).getByRole('button', { name: 'Split into categories' }))
    fireEvent.change(within(composer).getByLabelText('Category for line 1'), { target: { value: 'salary' } })
    fireEvent.change(within(composer).getByLabelText('Category for line 2'), { target: { value: 'refund' } })
    fireEvent.change(within(composer).getByLabelText('Amount for line 2'), { target: { value: '30' } })
    const save = within(composer).getByRole('button', { name: 'Save 2 and update balance' })
    if (retry) {
      fireEvent.click(save)
      await waitFor(() => expect(within(composer).getByRole('alert')).toHaveTextContent('Split rejected'))
      expect(refresh).not.toHaveBeenCalled()
      expect(within(composer).getByLabelText('Amount for line 1')).toHaveValue('70')
      expect(within(composer).getByLabelText('Amount for line 2')).toHaveValue('30')
      expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'PUT')).toHaveLength(1)
      rejected = false
      fetchMock.mockClear()
    }
    fireEvent.click(save)
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const writes = fetchMock.mock.calls.filter(([, options]) => options?.method === 'PUT' || options?.method === 'POST')
    expect(writes).toHaveLength(1)
    expect(String(writes[0][0])).toMatch(/\/accounts\/active$/)
    expect(writes[0][1]?.method).toBe('PUT')
    expect(JSON.parse(String(writes[0][1]?.body))).toMatchObject({
      expected_balance: 0, balance: 100, adjustWithTransaction: 'split',
      adjustment_split: {
        lines: [{ category_id: 'salary', amount: 70 }, { category_id: 'refund', amount: 30 }],
      },
    })
  })

  it('keeps the composer open with the error when the single adjustment is rejected', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    const composer = screen.getByRole('dialog', { name: 'Record the difference' })
    fail = true
    fireEvent.click(within(composer).getByRole('button', { name: 'Save and update balance' }))
    await waitFor(() => expect(within(composer).getByRole('alert')).toHaveTextContent('Save rejected'))
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Record the difference' })).toBeInTheDocument()
  })

  it('overwrites only when selected and persists independent inclusion flags', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '123,45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Overwrite balance' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Net worth' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT')
    expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({ balance: 123.45, adjustWithTransaction: false, exclude_from_net_worth: true, exclude_from_cash_balance: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('preserves investment quantities, holding units, and trading currency', async () => {
    render(<AccountList manage accounts={[{ id: 'stock', name: 'Stock', type: 'investment', asset_type: 'stock', symbol: 'TEST', currency: 'SHARE', quote_currency: 'EUR', balance: 0.12345678 }]} onAccountAdded={refresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Stock' }))
    expect(screen.getByLabelText('Quantity')).toHaveValue('0.12345678')
    expect(screen.getByLabelText('Trading currency')).toHaveValue('EUR')
    expect(screen.queryByRole('switch', { name: 'Cash balance' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Trading currency')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Renamed stock' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT')
    expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({ balance: 0.12345678, currency: 'SHARE', quote_currency: 'EUR', asset_type: 'stock', symbol: 'TEST' })
  })

  it('masks saved balance and difference previews while allowing explicit edits', () => {
    privacy.hidden = true
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    expect(screen.getByText('Saved: •••••• HUF')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '125' } })
    expect(screen.getByText('•••••• HUF')).toBeInTheDocument()
    expect(screen.queryByText('+125.00 HUF')).not.toBeInTheDocument()
    expect(screen.getByText(/adjustment transaction for •••••• HUF/)).toBeInTheDocument()
  })

  it('retains the inline deletion confirmation and draft when deletion fails', async () => {
    fail = true
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
    expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Type Everyday to confirm'), { target: { value: 'Everyday' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Draft')
    expect(screen.getByLabelText('Type Everyday to confirm')).toHaveValue('Everyday')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('blocks repeat saves and immediate actions until the save completes', async () => {
    let finish: (response: Response) => void = () => {}
    const pending = new Promise<Response>(resolve => { finish = resolve })
    fetchMock.mockImplementation(async (input, options) => options?.method === 'PUT' ? pending
      : String(input).includes('open.er-api') ? Response.json({ rates: { USD: 1, HUF: 360 } }) : Response.json([]))
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Net worth' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Lock account', exact: true })).toBeDisabled()
    expect(within(screen.getByRole('dialog', { name: 'Edit account' })).getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!)
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'PUT')).toHaveLength(1)
    finish(Response.json({}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('requires a typed account name before enabling permanent deletion', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Everyday' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete permanently', exact: true }))
    const dialog = screen.getByRole('dialog', { name: 'Delete account permanently?' })
    expect(dialog).toHaveTextContent('Linked transfers block deletion')
    expect(screen.getAllByRole('button', { name: 'Delete permanently', exact: true }).at(-1)).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Type Everyday to confirm'), { target: { value: 'Everyday' } })
    expect(screen.getAllByRole('button', { name: 'Delete permanently', exact: true }).at(-1)).toBeEnabled()
  })

  it('keeps draft values while locking/unlocking from the editor', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kept draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lock account', exact: true }))
    expect(await screen.findByRole('button', { name: 'Unlock account', exact: true })).toBeEnabled()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByLabelText('Name')).toHaveValue('Kept draft')
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/accounts/active/lock'), expect.objectContaining({ method: 'PATCH' }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock account', exact: true }))
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeEnabled())
    expect(screen.getByLabelText('Name')).toHaveValue('Kept draft')
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/accounts/active/unlock'), expect.objectContaining({ method: 'PATCH' }))
  })

  it('archives/restores from the editor and prevents edits until restored', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.click(screen.getByRole('button', { name: 'Archive account', exact: true }))
    expect(await screen.findByRole('button', { name: 'Restore account', exact: true })).toBeEnabled()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Restore account', exact: true }))
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeEnabled())
  })

  it('returns to the edit draft when typed deletion is cancelled', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kept name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }))
    expect(screen.getByRole('dialog', { name: 'Edit account' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel deletion' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Kept name')
  })

  it('preserves editor values on failed status changes', async () => {
    fail = true
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Unsaved draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lock account', exact: true }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Unsaved draft')
    expect(screen.getByLabelText('Name')).toBeEnabled()
  })

  it('disables archive for nonzero saved balances in both menu and editor', async () => {
    render(<AccountList manage accounts={[{ id: 'funded', name: 'Funded account', type: 'cash', currency: 'HUF', balance: 5000 }]} onAccountAdded={refresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Funded account' }))
    expect(await screen.findByRole('menuitem', { name: 'Archive account' })).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Funded account' }))
    expect(screen.getByRole('button', { name: 'Archive account', exact: true })).toBeDisabled()
  })

  it('closes the editor only after a confirmed permanent deletion succeeds', async () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Everyday' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }))
    fireEvent.change(screen.getByLabelText('Type Everyday to confirm'), { target: { value: 'Everyday' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/accounts/active'), expect.objectContaining({ method: 'DELETE' }))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('renders legacy numeric account flags as status, never as stray zero text', () => {
    // Older APIs expose SQLite booleans as 0/1 instead of JSON booleans.
    const legacyAccounts = JSON.parse(JSON.stringify([
      { id: 'legacy', name: 'Legacy cash', type: 'cash', currency: 'HUF', balance: 350,
        is_locked: 0, exclude_from_net_worth: 0, exclude_from_cash_balance: 0 },
      { id: 'locked', name: 'Locked cash', type: 'cash', currency: 'HUF', balance: 350,
        is_locked: 1, exclude_from_net_worth: 1, exclude_from_cash_balance: 0 },
    ])) as ComponentProps<typeof AccountList>['accounts']
    render(<AccountList manage accounts={legacyAccounts} onAccountAdded={refresh} />)
    expect(screen.getByRole('button', { name: 'Edit Legacy cash' })).toHaveTextContent(/^Legacy cashCash \/ bank · HUF350 FtShare unavailable$/)
    const locked = screen.getByRole('button', { name: 'View Locked cash' })
    expect(locked).toBeEnabled()
    expect(locked).toHaveTextContent(/^Locked cashCash \/ bank · HUFExcluded from net worth350 FtShare unavailable$/)
  })

  it('orders management groups by converted value while displaying native balances', async () => {
    fetchMock.mockImplementation(async input => String(input).includes('open.er-api')
      ? Response.json({ rates: { USD: 1, HUF: 360, EUR: 0.9 } }) : Response.json([]))
    render(<AccountList manage accounts={[
      { id: 'huf', name: 'Local cash', type: 'cash', currency: 'HUF', balance: 30000.381 },
      { id: 'eur', name: 'Euro cash', type: 'cash', currency: 'EUR', balance: 100 },
      { id: 'manual-local', name: 'Local asset', type: 'investment', asset_type: 'manual', currency: 'HUF', balance: 30000 },
      { id: 'manual-usd', name: 'Dollar asset', type: 'investment', asset_type: 'manual', currency: 'USD', balance: 100 },
    ]} onAccountAdded={refresh} />)
    const cashGroup = within(screen.getByRole('region', { name: 'Cash accounts' }))
    const investmentGroup = within(screen.getByRole('region', { name: 'Investment accounts' }))
    const editOrder = (group: typeof cashGroup) => group.getAllByRole('button', { name: /^Edit / }).map(button => button.getAttribute('aria-label'))
    await waitFor(() => expect(editOrder(cashGroup)).toEqual(['Edit Euro cash', 'Edit Local cash']))
    expect(editOrder(investmentGroup)).toEqual(['Edit Dollar asset', 'Edit Local asset'])
    expect(cashGroup.getByText('€100')).toBeInTheDocument()
    expect(cashGroup.getByText('30 000,381 Ft')).toBeInTheDocument()
  })

  it('does not require an archived currency rate for active account totals', async () => {
    render(<AccountList manage accounts={[
      { id: 'cash', name: 'Active cash', type: 'cash', currency: 'HUF', balance: 12500 },
      { id: 'archived-eur', name: 'Old euro account', type: 'cash', currency: 'EUR', balance: 0, archived_at: 1 },
    ]} onAccountAdded={refresh} />)
    await waitFor(() => expect(screen.queryByText('Accounts with unavailable converted values are listed last.')).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('masks native values and never makes an archived account editable', () => {
    privacy.hidden = true
    open()
    expect(screen.queryByText('0 Ft')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Old account, archived' }))
    expect(screen.getByRole('dialog', { name: 'Edit account' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByLabelText('Balance')).toHaveValue('••••••')
  })
})

function openCreation() {
  return render(<AccountList manage accounts={[]} addRequest requestKey="create-account" onAccountAdded={refresh} />)
}

function postedAccount() {
  return JSON.parse(String(fetchMock.mock.calls.find(([, options]) => options?.method === 'POST')?.[1]?.body))
}

describe('account creation redesign', () => {
  it('opens with focused name, cash selected, and independent inclusion defaults', () => {
    openCreation()
    expect(screen.getByRole('dialog', { name: 'New account' })).toBeInTheDocument()
    expect(screen.getByText('Untitled account')).toHaveClass('text-muted-foreground')
    expect(screen.getByLabelText('Name')).toHaveFocus()
    expect(screen.getByRole('radio', { name: 'Cash / Bank' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Investment' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Net worth' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Cash balance' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
  })

  it('blocks blank names and incomplete amounts, including direct form submission', () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '   ' } })
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!)
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cash account' } })
    fireEvent.change(screen.getByLabelText('Starting balance'), { target: { value: '-' } })
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
    expect(screen.getByText('Enter a complete balance to create the account.')).toBeInTheDocument()
  })

  it('creates cash with grouped decimal input and independent exclusions', async () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  New cash  ' } })
    fireEvent.change(screen.getByLabelText('Starting balance'), { target: { value: '-12 345,67' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Currency' }), { target: { value: 'EUR' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Net worth' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(postedAccount()).toEqual({ name: 'New cash', type: 'cash', balance: -12345.67, currency: 'EUR', exclude_from_net_worth: true, exclude_from_cash_balance: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'success', message: 'Account created' })
  })

  it('creates a zero-balance account when the starting amount is left empty', async () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Empty account' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(postedAccount().balance).toBe(0)
  })

  it('retains name, balance, currency, and inclusion choices when creation fails', async () => {
    fail = true
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kept creation draft' } })
    fireEvent.change(screen.getByLabelText('Starting balance'), { target: { value: '125,50' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Currency' }), { target: { value: 'USD' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Cash balance' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Kept creation draft')
    expect(screen.getByLabelText('Starting balance')).toHaveValue('125.50')
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveValue('USD')
    expect(screen.getByRole('switch', { name: 'Cash balance' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('requires an investment asset and preserves the draft when search is cancelled', () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Investment draft' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Investment' }))
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
    expect(screen.queryByRole('switch', { name: 'Cash balance' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search for asset…' }))
    expect(screen.getByRole('dialog', { name: 'Select Investment Asset' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Investment draft')
  })

  it('creates a manual investment with an omitted optional symbol', async () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Manual asset' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }))
    fireEvent.change(screen.getByLabelText('Starting balance'), { target: { value: '123,45' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Currency' }), { target: { value: 'EUR' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(postedAccount()).toMatchObject({ type: 'investment', asset_type: 'manual', balance: 123.45, currency: 'EUR' })
    expect(postedAccount()).not.toHaveProperty('symbol')
    expect(postedAccount()).not.toHaveProperty('quote_currency')
  })

  it.each([
    { symbol: 'TEST', quoteType: 'EQUITY', asset_type: 'stock', currency: 'SHARE' },
    { symbol: 'BTC-USD', quoteType: 'CRYPTOCURRENCY', asset_type: 'crypto', currency: 'BTC' },
  ])('creates a $asset_type with precise quantity and separate quote currency', async asset => {
    fetchMock.mockImplementation(async (input, options) => {
      const url = String(input)
      if (url.includes('/market/search')) return Response.json({ quotes: [{ ...asset, shortname: 'Test asset', currency: 'USD' }] })
      if (url.includes('/market/quote')) return Response.json({ currency: 'EUR' })
      if (url.includes('open.er-api')) return Response.json({ rates: { USD: 1, HUF: 360 } })
      return options?.method ? Response.json({}) : Response.json([])
    })
    openCreation()
    fireEvent.click(screen.getByRole('radio', { name: 'Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Search for asset…' }))
    fireEvent.change(screen.getByPlaceholderText('Search symbol (e.g. AAPL, BTC-USD)'), { target: { value: asset.symbol } })
    fireEvent.submit(screen.getByPlaceholderText('Search symbol (e.g. AAPL, BTC-USD)').closest('form')!)
    fireEvent.click(await screen.findByText(asset.symbol))
    await waitFor(() => expect(screen.getByLabelText('Trading currency')).toHaveValue('EUR'))
    fireEvent.change(screen.getByLabelText('Starting quantity'), { target: { value: '0,123456789' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(postedAccount()).toMatchObject({ type: 'investment', asset_type: asset.asset_type, symbol: asset.symbol, balance: 0.123456789, currency: asset.currency, quote_currency: 'EUR' })
  })

  it('shows asset search failures and empty results without discarding the name', async () => {
    let searchFailed = true
    fetchMock.mockImplementation(async input => String(input).includes('/market/search')
      ? searchFailed ? Response.json({ error: 'Unavailable' }, { status: 503 }) : Response.json({ quotes: [] }) : Response.json([]))
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kept draft' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Search for asset…' }))
    const search = screen.getByPlaceholderText('Search symbol (e.g. AAPL, BTC-USD)')
    fireEvent.change(search, { target: { value: 'TEST' } })
    fireEvent.submit(search.closest('form')!)
    expect(await screen.findByText('Unable to search assets. Please try again.')).toBeInTheDocument()
    searchFailed = false
    fireEvent.submit(search.closest('form')!)
    expect(await screen.findByText(/No assets found/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Kept draft')
  })

  it('resets investment units when switching back to cash', () => {
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cash draft' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Investment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }))
    fireEvent.change(screen.getByLabelText('Symbol (optional)'), { target: { value: 'TEST' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Currency' }), { target: { value: 'EUR' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Cash / Bank' }))
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveValue('HUF')
    expect(screen.queryByLabelText('Symbol (optional)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Cash draft')
    expect(screen.getByRole('switch', { name: 'Cash balance' })).toBeChecked()
  })

  it('blocks duplicate creation and cancellation until the request completes', async () => {
    let finish: (response: Response) => void = () => {}
    const pending = new Promise<Response>(resolve => { finish = resolve })
    fetchMock.mockImplementation(async (input, options) => options?.method === 'POST' ? pending
      : String(input).includes('open.er-api') ? Response.json({ rates: { USD: 1, HUF: 360 } }) : Response.json([]))
    openCreation()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New account' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Investment' })).toBeDisabled()
    expect(within(screen.getByRole('dialog', { name: 'New account' })).getByRole('button', { name: 'Cancel' })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!)
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1)
    finish(Response.json({}))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(refresh).toHaveBeenCalledOnce()
  })
})

describe('holding category, pricing and opening setup', () => {
  it('creates a zero-start unit holding without an opening date or fabricated opening payload', async () => {
    render(<AccountList manage accounts={[]} onAccountAdded={refresh} initialInvestment addRequest requestKey="zero-holding" />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Zero start ETF' } })
    fireEvent.change(screen.getByLabelText('Asset category'), { target: { value: 'etf' } })
    fireEvent.change(screen.getByLabelText('Pricing'), { target: { value: 'manual' } })
    expect(screen.queryByLabelText('Starting position as of (end of day)')).not.toBeInTheDocument()
    expect(screen.getByText(/Dates come from your trades/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const request=fetchMock.mock.calls.find(([,options])=>options?.method==='POST')!
    const body=JSON.parse(String(request[1]?.body))
    expect(body.balance).toBe(0);expect(body.opening).toBeUndefined()
  })

  it('creates a manually priced ETF with a dated opening and optional cost, without a market symbol', async () => {
    render(<AccountList manage accounts={[]} onAccountAdded={refresh} initialInvestment addRequest requestKey="new-holding" />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Manually priced ETF' } })
    fireEvent.change(screen.getByLabelText('Asset category'), { target: { value: 'etf' } })
    fireEvent.change(screen.getByLabelText('Pricing'), { target: { value: 'manual' } })
    fireEvent.change(screen.getByLabelText('Trading currency'), { target: { value: 'EUR' } })
    fireEvent.change(screen.getByLabelText('Manual price per unit'), { target: { value: '120,25' } })
    fireEvent.change(screen.getByLabelText('Starting quantity'), { target: { value: '2,123456789012' } })
    fireEvent.change(screen.getByLabelText('Starting position as of (end of day)'), { target: { value: '2026-01-10' } })
    fireEvent.change(screen.getByLabelText('Known remaining cost (optional)'), { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST')!
    expect(JSON.parse(String(request[1]?.body))).toMatchObject({ asset_type: 'etf', pricing_method: 'manual', currency: 'SHARE', quote_currency: 'EUR',
      manual_price: 120.25, balance: 2.123456789012, opening: { balance: 2.123456789012, date: '2026-01-10', cost_amount: 200, cost_currency: 'EUR' } })
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/market/'))).toBe(false)
  })

  it('retains a reconciliation draft after a failed save and does not create a cash adjustment', async () => {
    fail = true
    const a = { id: 'legacy-opening', name: 'Legacy ETF', type: 'investment' as const, asset_type: 'etf' as const, pricing_method: 'manual' as const, balance: 5, currency: 'SHARE', quote_currency: 'EUR', updated_at: 1 }
    render(<AccountList manage accounts={[a]} onAccountAdded={refresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Legacy ETF' }))
    fireEvent.click(screen.getByLabelText('Set a starting position not recorded as trades'))
    fireEvent.change(screen.getByLabelText('Opening quantity'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Starting position as of (end of day)'), { target: { value: '2026-01-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(alerts.showAlert).toHaveBeenCalledWith({ type: 'error', message: 'Save rejected' }))
    expect(screen.getByLabelText('Opening quantity')).toHaveValue('3')
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT')!
    expect(JSON.parse(String(request[1]?.body))).toMatchObject({ expected_balance: 5, expected_updated_at: 1, opening: { balance: 3, date: '2026-01-10' }, adjustWithTransaction: false })
    expect(screen.queryByRole('dialog', { name: /adjustment/i })).not.toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('keeps the saved quantity guard when refreshed account props change under an open editor', async () => {
    const a = { id: 'guarded', name: 'Guarded holding', type: 'investment' as const, asset_type: 'etf' as const, pricing_method: 'manual' as const, balance: 2, currency: 'SHARE', quote_currency: 'EUR', updated_at: 1 }
    const { rerender } = render(<AccountList manage accounts={[a]} onAccountAdded={refresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Guarded holding' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kept name draft' } })
    rerender(<AccountList manage accounts={[{ ...a, balance: 3, updated_at: 2 }]} onAccountAdded={refresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT')!
    expect(JSON.parse(String(request[1]?.body))).toMatchObject({ expected_balance: 2, expected_updated_at: 1, balance: 2 })
  })
})

it('masks saved manual prices in a locked private holding editor', async () => {
  privacy.hidden = true
  render(<AccountList manage accounts={[{ id: 'private-manual', name: 'Private holding', type: 'investment', asset_type: 'etf', pricing_method: 'manual', balance: 2,
    currency: 'SHARE', quote_currency: 'EUR', manual_price: 81882.25, is_locked: true }]} onAccountAdded={refresh} />)
  fireEvent.click(screen.getByRole('button', { name: 'View Private holding' }))
  expect(screen.queryByLabelText('Manual price per unit')).not.toBeInTheDocument()
  expect(screen.getByText(/Use Update value in Investments/)).toBeInTheDocument()
  expect(screen.queryByDisplayValue(/81882/)).not.toBeInTheDocument()
  expect(screen.getByLabelText('Quantity')).toHaveValue('••••••')
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
})

it('prefills a previously confirmed opening rather than replacing its known basis with an unknown current observation', () => {
  const anchor = { id: 'known-opening', kind: 'opening' as const, balance: 3, effective_date: '2026-01-10', cost_amount: 30, cost_currency: 'EUR', trade_rowid_boundary: 0, created_at: 1 }
  render(<AccountList manage accounts={[{ id: 'known', name: 'Known opening', type: 'investment', asset_type: 'etf', pricing_method: 'manual', balance: 5, currency: 'SHARE', quote_currency: 'EUR',
    holding_position: { has_history: true, quantity: 5, activity_quantity: 2, residual: 0, history_status: 'reconciled', coverage_reasons: [], anchor } }]} onAccountAdded={refresh} />)
  fireEvent.click(screen.getByRole('button', { name: 'Edit Known opening' }))
  fireEvent.click(screen.getByLabelText('Set a starting position not recorded as trades'))
  expect(screen.getByLabelText('Opening quantity')).toHaveValue('3')
  expect(screen.getByLabelText('Starting position as of (end of day)')).toHaveValue('2026-01-10')
  expect(screen.getByLabelText('Known remaining cost (optional)')).toHaveValue('30')
})

 it('pins a cash account correction to the original balance/version across refresh',async()=>{
  fail=true
  const original={...accounts[0],balance:1000,updated_at:10}
  const view=render(<AccountList manage accounts={[original]} onAccountAdded={refresh}/>)
  fireEvent.click(screen.getByRole('button',{name:'Edit Everyday'}))
  fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Retained draft'}})
  view.rerender(<AccountList manage accounts={[{...original,balance:900,updated_at:20}]} onAccountAdded={refresh}/>)
  fireEvent.click(screen.getByRole('button',{name:'Overwrite balance'}))
  fireEvent.click(screen.getByRole('button',{name:'Save changes'}))
  await waitFor(()=>expect(fetchMock.mock.calls.some(([,o])=>o?.method==='PUT')).toBe(true))
  const call=fetchMock.mock.calls.find(([,o])=>o?.method==='PUT')!
  expect(JSON.parse(String(call[1]?.body))).toMatchObject({expected_balance:1000,expected_updated_at:10,balance:1000})
  expect(screen.getByLabelText('Name')).toHaveValue('Retained draft');expect(refresh).not.toHaveBeenCalled()
 })
