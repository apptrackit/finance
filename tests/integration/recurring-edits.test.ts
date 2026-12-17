import { beforeEach, expect, it, vi } from 'vitest'
import { AccountRepository } from '../../api/src/repositories/account.repository'
import { RecurringScheduleRepository } from '../../api/src/repositories/recurring-schedule.repository'
import { TransactionRepository } from '../../api/src/repositories/transaction.repository'
import { RecurringScheduleService } from '../../api/src/services/recurring-schedule.service'
import { useFinanceWorkers } from './harness'

const f = useFinanceWorkers()
beforeEach(() => f.seed())

const transfer = {
  type: 'transfer', frequency: 'daily', account_id: 'cash', to_account_id: 'savings',
  amount: 25.5, amount_to: 30, description: 'Sweep', remaining_occurrences: 1,
}

async function createSchedule(body: object) {
  const response = await f.request('/recurring-schedules', 'POST', body)
  expect(response.status).toBe(201)
  const { id } = await response.json() as { id: string }
  return `/recurring-schedules/${id}`
}

it('preserves omitted fields on pause, then switches limits and clears them for unlimited execution', async () => {
  const path = await createSchedule(transfer)
  const paused = await f.request(path, 'PUT', { is_active: false })
  expect(paused.status).toBe(200)
  expect(await paused.json()).toMatchObject(transfer)

  const dated = await f.request(path, 'PUT', {
    type: 'transfer', remaining_occurrences: null, end_date: '2000-01-01', description: '',
  })
  expect(dated.status).toBe(200)
  expect(await dated.json()).toMatchObject({
    remaining_occurrences: null, end_date: '2000-01-01', amount_to: 30, description: null,
  })

  const unlimited = await f.request(path, 'PUT', {
    is_active: true, end_date: null, remaining_occurrences: null, amount_to: null,
  })
  expect(unlimited.status).toBe(200)
  expect(await (await f.request(path)).json()).toMatchObject({
    type: 'transfer', end_date: null, remaining_occurrences: null, amount_to: null, description: null,
  })
  expect(await f.balances()).toEqual([{ id: 'cash', balance: 1000 }, { id: 'savings', balance: 200 }])

  await f.api.scheduled({ cron: '0 0 * * *' })
  await f.api.scheduled({ cron: '0 0 * * *' })
  expect(await f.balances()).toEqual([{ id: 'cash', balance: 974.5 }, { id: 'savings', balance: 225.5 }])
  expect(await f.db.prepare('SELECT is_active, remaining_occurrences FROM recurring_schedules').first())
    .toEqual({ is_active: 1, remaining_occurrences: null })
})

it('rejects impossible end dates and incomplete frequency switches, while accepting Sunday and leap day', async () => {
  const path = await createSchedule(transfer)
  for (const patch of [
    { frequency: 'weekly' }, { frequency: 'monthly' }, { frequency: 'yearly', day_of_month: 28 },
    { end_date: '2027-02-29' },
  ]) {
    expect((await f.request(path, 'PUT', patch)).status).toBe(400)
  }
  expect(await (await f.request(path)).json()).toMatchObject({ frequency: 'daily', end_date: null })
  const weekly = { frequency: 'weekly', day_of_week: 0, end_date: '2028-02-29' }
  expect((await f.request(path, 'PUT', weekly)).status).toBe(200)
  expect(await (await f.request(path)).json()).toMatchObject(weekly)
})

it('clears descriptions with null and ignores scheduler-owned fields in the request', async () => {
  const path = await createSchedule(transfer)
  const response = await f.request(path, 'PUT', { description: null, last_processed_date: '2099-01-01' })
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ description: null, last_processed_date: null })
})

it('rejects type switches and self-transfers without changing schedule facts or balances', async () => {
  const move = await createSchedule(transfer)
  const bill = await createSchedule({
    type: 'transaction', frequency: 'daily', account_id: 'cash', category_id: 'food', amount: -10,
  })
  const schedules = () => f.db.prepare('SELECT * FROM recurring_schedules ORDER BY id').all()
  const before = (await schedules()).results

  for (const [path, patch, code] of [
    [bill, { type: 'transfer', to_account_id: 'savings', amount: 10 }, 'VALIDATION_ERROR'],
    [move, { type: 'transaction', category_id: 'food', amount: -50 }, 'VALIDATION_ERROR'],
    [move, { account_id: 'savings' }, 'TRANSFER_SAME_ACCOUNT'],
    [move, { to_account_id: 'cash' }, 'TRANSFER_SAME_ACCOUNT'],
    [move, { account_id: 'cash', to_account_id: 'cash', is_active: false }, 'TRANSFER_SAME_ACCOUNT'],
  ] as const) {
    const response = await f.request(path, 'PUT', patch)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code })
  }
  expect((await schedules()).results).toEqual(before)
  expect(await f.balances()).toEqual([{ id: 'cash', balance: 1000 }, { id: 'savings', balance: 200 }])
})

it('requires a received amount for foreign currency transfers, including on partial edits', async () => {
  await f.db.prepare(`INSERT INTO accounts (id, name, type, balance, currency, updated_at)
    VALUES ('eur', 'Test euro', 'checking', 0, 'EUR', 1)`).run()
  const exchange = { ...transfer, to_account_id: 'eur', amount: 400 }
  for (const amount_to of [undefined, 0, -1]) {
    expect((await f.request('/recurring-schedules', 'POST', { ...exchange, amount_to })).status).toBe(400)
  }
  const path = await createSchedule({ ...exchange, amount_to: 1.05 })
  expect((await f.request(path, 'PUT', { amount_to: null })).status).toBe(400)
  expect((await f.request(path, 'PUT', { description: 'Euro savings' })).status).toBe(200)
  expect(await (await f.request(path)).json()).toMatchObject({ amount_to: 1.05, description: 'Euro savings' })
  expect((await f.request(path, 'PUT', { to_account_id: 'savings', amount_to: null })).status).toBe(200)
  expect((await f.request(path, 'PUT', { to_account_id: 'eur' })).status).toBe(400)
})

it('does not combine concurrent partial edits into a self-transfer', async () => {
  const path = await createSchedule(transfer)
  await f.db.prepare(`INSERT INTO accounts (id, name, type, balance, currency, updated_at)
    VALUES ('other', 'Other cash', 'checking', 0, 'HUF', 1)`).run()
  const repo = new RecurringScheduleRepository(f.db)
  const service = new RecurringScheduleService(repo, new TransactionRepository(f.db), new AccountRepository(f.db))
  const id = path.split('/').pop()!
  const original = await repo.findById(id)
  expect((await f.request(path, 'PUT', { account_id: 'other' })).status).toBe(200)
  // The other editor read the original pair just before the first change committed.
  vi.spyOn(repo, 'findById').mockResolvedValueOnce(original)
  await expect(service.updateSchedule(id, { to_account_id: 'other' }))
    .rejects.toMatchObject({ statusCode: 409, code: 'HISTORY_CHANGED' })
  expect(await repo.findById(id)).toMatchObject({ account_id: 'other', to_account_id: 'savings' })
})
