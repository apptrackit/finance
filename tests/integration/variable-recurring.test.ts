import { beforeEach, expect, it, vi } from 'vitest'
import { AccountRepository } from '../../api/src/repositories/account.repository'
import { RecurringScheduleRepository } from '../../api/src/repositories/recurring-schedule.repository'
import { TransactionRepository } from '../../api/src/repositories/transaction.repository'
import { RecurringScheduleService } from '../../api/src/services/recurring-schedule.service'
import { useFinanceWorkers } from './harness'

const f = useFinanceWorkers()
beforeEach(() => f.seed())
const rule = { type:'transaction', frequency:'daily', account_id:'cash', category_id:'food',
  amount:-100, estimate_method:'median', description:'Subscription' }
const payments = () => f.db.prepare("SELECT * FROM transactions WHERE occurrence_date IS NOT NULL ORDER BY occurrence_date").all<{id:string,date:string,amount:number,updated_at:number}>().then(r=>r.results)
async function create(body: object) {
  const response = await f.request('/recurring-schedules','POST',body)
  const data = await response.json() as {id:string}
  expect(response.status,JSON.stringify(data)).toBe(201)
  return '/recurring-schedules/'+data.id
}
async function run(date:string) {
  vi.useFakeTimers({toFake:['Date']})
  try {
    vi.setSystemTime(new Date(date+'T12:00:00Z'))
    await new RecurringScheduleService(new RecurringScheduleRepository(f.db),new TransactionRepository(f.db),new AccountRepository(f.db)).processRecurringSchedules()
  } finally { vi.useRealTimers() }
}

it('queues once, forecasts once and posts the actual atomically, retaining the estimate',async()=>{
  const path = await create({...rule,remaining_occurrences:2})
  const [first] = await payments()
  expect(first).toMatchObject({amount:-100,status:'pending',pending_kind:'upcoming',estimated_amount:-100})
  const forecast = await f.tool<{summary:object}>('get_recurring_forecast',{start_date:first.date,end_date:first.date,currency:'HUF'})
  expect(forecast.summary).toMatchObject({total_known_expenses:100,recurring_expenses:100,pending_one_time_count:0})
  const later = new Date(first.date)
  later.setUTCDate(later.getUTCDate()+2)
  const day = later.toISOString().slice(0,10)
  const afterEnd = await f.tool<{ summary: object }>('get_recurring_forecast',{start_date:day,end_date:day,currency:'HUF'})
  expect(afterEnd.summary).toMatchObject({total_known_expenses:0})
  const post = (date:string,amount=-105) => f.request('/transactions/'+first.id+'/confirm-amount','POST',{amount,expected_updated_at:first.updated_at},date)
  expect((await post('2000-01-01')).ok).toBe(false)
  await run(first.date)
  await run(first.date)
  expect(await payments()).toHaveLength(2)
  expect((await f.balances())[0].balance).toBe(1000)
  const results = await Promise.all([post(first.date),post(first.date)])
  expect(results.map(r=>r.status)).toEqual([200,200])
  expect((await post(first.date,-106)).status).toBe(409)
  expect((await f.balances())[0].balance).toBe(895)
  expect((await payments())[1].amount).toBe(-105)
  expect(await (await f.request(path+'/history')).json()).toMatchObject({count:1,total:-105,rows:[{estimated_amount:-100,amount:-105}]})
})

it('links only eligible history, excludes outliers with a median, and preserves queued work on pause',async()=>{
  for (const [i,amount] of [-8900,-8950,-100000].entries()) {
    await f.db.prepare("INSERT INTO transactions(id,account_id,date,amount,description,created_at,updated_at) VALUES (?,'cash',?,?,'Subscription',1,1)").bind('old'+i,'2025-01-0'+(i+1),amount).run()
  }
  const history_ids=['old0','old1','old2']
  const path = await create({...rule,history_ids})
  expect((await f.request('/recurring-schedules','POST',{...rule,history_ids})).status).toBe(409)
  const [first] = await payments()
  expect(first.amount).toBe(-8950)
  expect((await f.request(path,'PUT',{is_active:false})).status).toBe(200)
  await run(first.date)
  expect(await payments()).toHaveLength(1)
  expect((await f.request('/transactions/'+first.id+'/decline','POST')).ok).toBe(true)
  expect((await payments())[0]).toMatchObject({status:'cancelled'})
  expect((await f.balances())[0].balance).toBe(1000)
})

it('keeps overdue paychecks independent, respects locks and retains the queued item on rule deletion', async () => {
  await f.db.prepare("INSERT INTO categories(id,name,type) VALUES ('pay','Pay','income')").run()
  const path = await create({...rule,category_id:'pay',amount:350000,estimate_method:'last'})
  const [first] = await payments()
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='cash'").run()
  await run(first.date)
  expect(await payments()).toHaveLength(1)
  const confirm = () => f.request('/transactions/'+first.id+'/confirm-amount','POST',{
    amount:356000,expected_updated_at:first.updated_at,
  },first.date)
  expect((await confirm()).ok).toBe(false)
  await f.db.prepare("UPDATE accounts SET is_locked=0 WHERE id='cash'").run()
  await run(first.date)
  const [, second] = await payments()
  await run(second.date)
  expect(await payments()).toHaveLength(3)
  expect((await f.request(path,'DELETE')).ok).toBe(true)
  expect((await confirm()).ok).toBe(true)
  expect((await f.balances())[0].balance).toBe(357000)
  expect((await payments()).slice(1)).toMatchObject([{status:'pending'},{status:'pending'}])
})

it('preserves the original slot across early date edits and keeps fixed estimates stable', async () => {
  await create({...rule,estimate_method:'fixed'})
  const [first] = await payments()
  const path = '/transactions/'+first.id
  expect((await f.request(path,'PUT',{ date:'2025-01-01', amount:-150 })).ok).toBe(true)
  expect((await f.request(path+'/confirm-amount','POST',{amount:-200,expected_updated_at:first.updated_at})).status).toBe(409)
  expect((await f.request(path+'/confirm','POST')).ok).toBe(true)
  await run(first.date)
  await run(first.date)
  expect(await payments()).toMatchObject([
    {status:'posted', amount:-150, estimated_amount:-100, occurrence_date:first.date},
    {status:'pending',amount:-100},
  ])
  expect((await f.balances())[0].balance).toBe(850)
})

it('uses only six latest posted payments and refreshes the next suggestion when history changes', async () => {
  const amounts = [-99, -0.01, -0.02, -0.1, -0.2, -0.3, -0.4]
  const ids = amounts.map((_, i) => 'charge' + i)
  await f.db.batch(amounts.map((amount, i) => f.db.prepare(
    "INSERT INTO transactions(id,account_id,date,amount,created_at,updated_at) VALUES (?,'cash',?,?,1,1)"
  ).bind(ids[i], '2025-03-0' + (i + 1), amount)))
  const path = await create({ ...rule, history_ids: ids })
  expect((await payments())[0].amount).toBe(-0.15)
  expect((await f.request('/transactions/charge3', 'PUT', { amount: -0.5 })).ok).toBe(true)
  expect((await payments())[0].amount).toBe(-0.25)
  expect((await f.request('/transactions/charge4', 'DELETE')).ok).toBe(true)
  expect((await payments())[0].amount).toBe(-0.35)
  expect(await (await f.request(path + '/history')).json()).toMatchObject({ count: 6 })
})

it('opts an automatic schedule into review once without changing an already queued payment', async () => {
  const path = await create({ ...rule, estimate_method: null })
  expect(await payments()).toHaveLength(0)
  expect((await f.request(path, 'PUT', { estimate_method: 'last' })).ok).toBe(true)
  const [first] = await payments()
  expect((await f.request(path, 'PUT', { estimate_method: null })).ok).toBe(true)
  await run(first.date)
  expect(await payments()).toHaveLength(1)
  expect((await f.balances())[0].balance).toBe(1000)
  expect((await f.request(path, 'PUT', { account_id: 'savings' })).ok).toBe(false)
})

it('reconciles one due occurrence through MCP and only posts it once in the app', async () => {
  await create(rule)
  const [future] = await payments()
  await expect(f.tool('prepare_mcp_review_draft_corrections', {
    operations: [{ draft_id: future.id, action: 'set_actual', changes: { amount: 105 } }],
  })).rejects.toThrow('draft_unavailable')
  await f.db.prepare("UPDATE transactions SET date='2025-01-01', occurrence_date='2025-01-01' WHERE id=?").bind(future.id).run()
  const [first] = await payments()
  const date = '2025-01-02'
  const list = () => f.tool<{drafts: object[]}>('list_mcp_review_drafts', { include_recurring: true })
  expect(await f.tool('list_mcp_review_drafts', {})).toMatchObject({ drafts: [] })
  expect((await list()).drafts).toMatchObject([{ id: first.id, estimated_amount: -100, occurrence_date: first.date }])
  const prepare = (changes: object, action = 'set_actual') =>
    f.tool<{proposal_id: string}>('prepare_mcp_review_draft_corrections', { operations: [{ draft_id: first.id, action, changes }] })
  const apply = (proposal_id: string) => f.tool('apply_mcp_review_draft_corrections', { proposal_id })
  await expect(prepare({ amount: 105 }, 'edit')).rejects.toThrow('draft_unavailable')
  await expect(prepare({ amount: 105, account_id: 'cash' })).rejects.toThrow('only amount')
  await expect(prepare({ amount: 105, date: '2099-01-01' })).rejects.toThrow('non-future')
  const stale = await prepare({ amount: 109 })
  const preview = await prepare({ amount: 105, date })
  expect((await payments())[0].amount).toBe(-100)
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='cash'").run()
  await expect(apply(preview.proposal_id)).rejects.toThrow('stale_draft')
  await f.db.prepare("UPDATE accounts SET is_locked=0 WHERE id='cash'").run()
  await apply(preview.proposal_id)
  expect(await apply(preview.proposal_id)).toMatchObject({ idempotent_replay: true })
  await expect(apply(stale.proposal_id)).rejects.toThrow('stale_draft')
  expect(await payments()).toMatchObject([{ id: first.id, date, amount: -105, estimated_amount: -100,
    occurrence_date: first.date, status: 'pending', pending_kind: 'upcoming', review_source: 'chatgpt_mcp' }])
  expect((await f.balances())[0].balance).toBe(1000)
  expect(await f.tool('get_recurring_forecast', { start_date: date, end_date: date, currency: 'HUF' }))
    .toMatchObject({ occurrences: [{ estimated: false, pending: true, native_amount: -105 }], summary: { recurring_expenses: 105, pending_one_time_count: 0 } })
  const post = (expected_updated_at: number) => f.request('/transactions/'+first.id+'/confirm-amount','POST',{amount:-105,expected_updated_at},date)
  expect((await post(first.updated_at)).status).toBe(409)
  const [edited] = await payments()
  expect((await post(edited.updated_at)).ok).toBe(true)
  expect((await post(edited.updated_at)).ok).toBe(true)
  expect((await f.balances())[0].balance).toBe(895)
  expect((await list()).drafts).toHaveLength(0)
  await expect(prepare({ amount: 107 })).rejects.toThrow('draft_unavailable')
})

it('reverts saved manual and MCP actuals in order, preserving the original occurrence and balance', async () => {
  await create(rule)
  const [tx] = await payments()
  await f.db.prepare("UPDATE transactions SET date='2025-01-01', occurrence_date='2025-01-01' WHERE id=?").bind(tx.id).run()
  const path = '/transactions/' + tx.id
  const revert = (expected_updated_at: number) => f.request(path + '/revert-actual', 'POST', { expected_updated_at })
  const proposal = await f.tool<{proposal_id: string}>('prepare_mcp_review_draft_corrections', {
    operations: [{ draft_id: tx.id, action: 'set_actual', changes: { amount: 105, date: '2025-01-02' } }],
  })
  await f.tool('apply_mcp_review_draft_corrections', { proposal_id: proposal.proposal_id })
  expect((await f.request(path, 'PUT', { amount: -110, date: '2025-01-03' })).ok).toBe(true)
  const [manual] = await payments()
  expect(manual).toMatchObject({ amount: -110, review_source: 'manual' })
  const pending = await (await f.request('/transactions/upcoming')).json() as { revert_preview: unknown }[]
  expect(pending[0].revert_preview).toEqual({ amount: -105, date: '2025-01-02', review_source: 'chatgpt_mcp' })
  expect(pending[0]).not.toHaveProperty('recurring_undo')
  await f.db.prepare("UPDATE accounts SET is_locked=1 WHERE id='cash'").run()
  expect((await revert(manual.updated_at)).status).toBe(409)
  await f.db.prepare("UPDATE accounts SET is_locked=0 WHERE id='cash'").run()
  const mcp = await (await revert(manual.updated_at)).json() as { updated_at: number }
  expect(mcp).toMatchObject({ amount: -105, date: '2025-01-02', review_source: 'chatgpt_mcp', can_revert_actual: true })
  expect(mcp).toMatchObject({ revert_preview: { amount: -100, date: '2025-01-01', review_source: 'manual' } })
  expect((await revert(manual.updated_at)).status).toBe(409)
  const original = await (await revert(mcp.updated_at)).json() as { updated_at: number }
  expect(original).toMatchObject({ amount: -100, date: '2025-01-01', occurrence_date: '2025-01-01',
    status: 'pending', review_source: 'manual', can_revert_actual: false })
  expect((await revert(original.updated_at)).ok).toBe(false)
  expect((await f.balances())[0].balance).toBe(1000)
  expect(await payments()).toHaveLength(1)
})
