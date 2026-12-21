import { expect, it } from 'vitest'
import { migrate, useFinanceWorkers } from './harness'

const f = useFinanceWorkers({ migrateBeforeEach: false })

it('backfills only unambiguous investment cash links, preserving financial data and archived history', async () => {
  await migrate(f.db, 16)
  await f.seed()
  await f.db.batch([
    f.db.prepare("INSERT INTO accounts (id, name, type, balance, currency, asset_type) VALUES ('holding', 'Test holding', 'investment', 2, 'SHARE', 'stock')"),
    f.db.prepare("INSERT INTO accounts (id, name, type, balance, currency, asset_type) VALUES ('closed', 'Closed holding', 'investment', 0, 'SHARE', 'stock')"),
  ])
  for (const [id, accountId, type] of [
    ['purchase', 'holding', 'buy'], ['sale', 'holding', 'sell'], ['standalone', 'holding', 'buy'],
    ['ambiguous', 'holding', 'buy'], ['wrong-sign', 'holding', 'buy'], ['wrong-date', 'holding', 'buy'],
    ['pending-cash', 'holding', 'buy'], ['collision', 'holding', 'buy'], ['archived-buy', 'closed', 'buy'], ['archived-sell', 'closed', 'sell'],
  ]) {
    await f.db.prepare(`INSERT INTO investment_transactions (id, account_id, type, quantity, price, total_amount, date, notes, created_at)
      VALUES (?, ?, ?, 0.125, 400, 50, '2026-01-15', 'Preserve this note', 1)`).bind(id, accountId, type).run()
  }
  for (const [id, link, amount, date, status] of [
    ['cash-buy', 'purchase', -100, '2026-01-15', 'posted'], ['cash-sell', 'sale', 120, '2026-01-15', 'posted'],
    ['cash-ambiguous-a', 'ambiguous', -100, '2026-01-15', 'posted'], ['cash-ambiguous-b', 'ambiguous', -100, '2026-01-15', 'posted'],
    ['cash-wrong-sign', 'wrong-sign', 100, '2026-01-15', 'posted'], ['cash-wrong-date', 'wrong-date', -100, '2026-01-14', 'posted'],
    ['cash-pending', 'pending-cash', -100, '2026-01-15', 'pending'], ['cash-collision', 'collision', -100, '2026-01-15', 'posted'],
    ['collision', null, -1, '2026-01-15', 'posted'],
    ['cash-archived-buy', 'archived-buy', -100, '2026-01-15', 'posted'], ['cash-archived-sell', 'archived-sell', 120, '2026-01-15', 'posted'],
  ]) {
    await f.db.prepare(`INSERT INTO transactions (id, account_id, linked_transaction_id, amount, date, status)
      VALUES (?, 'cash', ?, ?, ?, ?)`).bind(id, link, amount, date, status).run()
  }
  await f.db.prepare("UPDATE accounts SET archived_at = 1, updated_at = 1 WHERE id = 'closed'").run()
  const beforeTrades = (await f.db.prepare('SELECT rowid, * FROM investment_transactions ORDER BY id').all()).results
  const beforeCash = (await f.db.prepare('SELECT rowid, * FROM transactions ORDER BY id').all()).results
  const accounts = (await f.db.prepare('SELECT * FROM accounts ORDER BY id').all()).results
  const revision = await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')
  await migrate(f.db, 17)
  const links: Record<string, string> = { purchase: 'cash-buy', sale: 'cash-sell', 'archived-buy': 'cash-archived-buy', 'archived-sell': 'cash-archived-sell' }
  expect((await f.db.prepare('SELECT rowid, * FROM investment_transactions ORDER BY id').all()).results)
    .toEqual(beforeTrades.map(row => ({ ...row, linked_transaction_id: links[String(row.id)] ?? null })))
  // Both independent 017 migrations now apply: old cash facts are identical,
  // and the split migration adds only an unassigned nullable membership.
  expect((await f.db.prepare('SELECT rowid, * FROM transactions ORDER BY id').all()).results).toEqual(beforeCash.map(row => ({ ...row, split_id: null })))
  expect((await f.db.prepare('SELECT * FROM accounts ORDER BY id').all()).results).toEqual(accounts)
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe(revision)
  await expect(f.db.prepare("UPDATE investment_transactions SET notes = 'Changed' WHERE id = 'archived-buy'").run()).rejects.toThrow('ACCOUNT_ARCHIVED')
  await f.db.prepare("UPDATE investment_transactions SET price = 401 WHERE id = 'purchase'").run()
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe((revision as number) + 1)
  await expect(f.db.prepare("UPDATE investment_transactions SET linked_transaction_id = 'cash-buy' WHERE id = 'standalone'").run()).rejects.toThrow('UNIQUE')
  await expect(f.db.prepare("UPDATE investment_transactions SET linked_transaction_id = 'missing' WHERE id = 'standalone'").run()).rejects.toThrow('FOREIGN KEY')
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
})

it('builds a fresh schema, records every migration, and does not replay applied ALTERs', async () => {
  await migrate(f.db)
  const history = (await f.db.prepare('SELECT migration_name FROM migration_history ORDER BY migration_name').all()).results
  const files = (await readdir('api/migrations')).filter(name => /^\d+-.*\.sql$/.test(name)).sort()
  expect(history).toEqual(files.map(file => ({ migration_name: file.slice(0, -4) })))
  await f.seed()
  const monthColumn = (await f.db.prepare('PRAGMA table_info(recurring_schedules)').all()).results.find(column => column.name === 'month')
  expect(monthColumn).toMatchObject({ type: 'INTEGER', notnull: 0, dflt_value: null })
  await f.db.prepare(`INSERT INTO recurring_schedules
    (id, type, frequency, account_id, amount, created_at, month)
    VALUES ('yearly', 'transaction', 'yearly', 'cash', -25, 1, 0)`).run()
  for (const month of [-1, 12, 1.5]) {
    await expect(f.db.prepare("UPDATE recurring_schedules SET month = ? WHERE id = 'yearly'").bind(month).run())
      .rejects.toThrow('CHECK constraint failed')
  }
  await f.db.prepare("UPDATE recurring_schedules SET month = 11 WHERE id = 'yearly'").run()
  await f.db.prepare("UPDATE recurring_schedules SET month = NULL WHERE id = 'yearly'").run()
  await migrate(f.db)
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
  expect(await f.db.prepare('PRAGMA quick_check').first('quick_check')).toBe('ok')
  expect((await f.db.prepare('SELECT migration_name FROM migration_history ORDER BY migration_name').all()).results).toEqual(history)
  expect((await f.balances())[0].balance).toBe(1000)
})

it.each([12, 14])('upgrades schema %i while preserving legacy yearly schedules and their revision triggers', async through => {
  await migrate(f.db, through)
  await f.seed()
  await f.db.prepare(`INSERT INTO recurring_schedules
    (id, type, frequency, day_of_month, account_id, amount, created_at, remaining_occurrences, end_date, last_processed_date)
    VALUES ('legacy-yearly', 'transaction', 'yearly', 31, 'cash', -25, ?, 3, '2028-12-31', '2026-03-31')`)
    .bind(Date.UTC(2026, 2, 1)).run()
  const before = await f.db.prepare("SELECT * FROM recurring_schedules WHERE id = 'legacy-yearly'").first()
  const revision = await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first<number>('revision')
  await migrate(f.db)
  expect(await f.db.prepare("SELECT * FROM recurring_schedules WHERE id = 'legacy-yearly'").first())
    .toEqual({ ...before, month: null, estimate_method: null })
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe(revision)
  await f.db.prepare("UPDATE recurring_schedules SET month = 6 WHERE id = 'legacy-yearly'").run()
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe(revision! + 1)
  expect(await f.balances()).toEqual([{ id: 'cash', balance: 1000 }, { id: 'savings', balance: 200 }])
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
})

it('upgrades populated legacy data, retires budgets, and preserves immutable forecasts and revision triggers', async () => {
  await migrate(f.db, 6)
  await f.seed()
  await f.db.batch([
    f.db.prepare("INSERT INTO transactions (id, account_id, category_id, amount, date) VALUES ('legacy', 'cash', 'food', -25, '2026-01-01')"),
    f.db.prepare("INSERT INTO budgets VALUES ('budget', 'Old budget', 100, 'monthly', '2026-01-01', '2026-01-31', 'selected', 'selected', 'HUF', 1, 1)"),
    f.db.prepare("INSERT INTO budget_accounts VALUES ('budget', 'cash')"),
    f.db.prepare("INSERT INTO budget_categories VALUES ('budget', 'food')"),
    f.db.prepare('INSERT INTO app_settings VALUES (?, ?, 1)').bind('navigation.visible_menus', JSON.stringify({ budget: true, dashboard: true, analytics: false })),
  ])
  await migrate(f.db, 11)
  expect(await f.db.prepare("SELECT status, pending_kind, review_source, review_flags FROM transactions WHERE id = 'legacy'").first()).toEqual({ status: 'posted', pending_kind: 'upcoming', review_source: 'manual', review_flags: '[]' })
  // Store a derived record before the final upgrade; its content must survive untouched.
  await f.db.prepare(`INSERT INTO financial_outlook_snapshots VALUES
    ('snapshot', 'snapshot-key', 'hash', 1, 'HUF', 0, '2026-01-01T00:00:00Z', 1, 'Test forecast', 80, 'high', '{}', '{}')`).run()
  await migrate(f.db)
  expect((await f.db.prepare("SELECT name FROM sqlite_master WHERE name IN ('budgets', 'budget_accounts', 'budget_categories')").all()).results).toEqual([])
  expect(JSON.parse((await f.db.prepare("SELECT value FROM app_settings WHERE key = 'navigation.visible_menus'").first('value')) as string)).toEqual({ dashboard: true, analytics: false })
  expect((await f.balances())[0].balance).toBe(1000)
  expect(await f.db.prepare("SELECT amount FROM transactions WHERE id = 'legacy'").first('amount')).toBe(-25)
  const snapshot = await f.db.prepare("SELECT * FROM financial_outlook_snapshots WHERE id = 'snapshot'").first()
  await expect(f.db.prepare("UPDATE financial_outlook_snapshots SET headline = 'changed' WHERE id = 'snapshot'").run()).rejects.toThrow('immutable')
  await expect(f.db.prepare("DELETE FROM financial_outlook_snapshots WHERE id = 'snapshot'").run()).rejects.toThrow('immutable')
  expect(await f.db.prepare("SELECT * FROM financial_outlook_snapshots WHERE id = 'snapshot'").first()).toEqual(snapshot)
  const before = await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first<number>('revision')
  await f.db.prepare("UPDATE transactions SET amount = -30 WHERE id = 'legacy'").run()
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe(before! + 1)
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
})

it('upgrades the preceding schema without changing existing MCP review drafts', async () => {
  await migrate(f.db, 12)
  await f.seed()
  await f.db.prepare(`INSERT INTO transactions
    (id, account_id, category_id, amount, description, date, status, pending_kind, review_source, review_flags, created_at, updated_at)
    VALUES ('existing-review', 'cash', 'food', -30, 'Existing review', '2026-01-15',
      'pending', 'mcp_review', 'chatgpt_mcp', '[]', 1, 1)`).run()
  const before = await f.db.prepare('SELECT * FROM transactions WHERE id = ?').bind('existing-review').first()
  await migrate(f.db)
  expect(await f.db.prepare('SELECT * FROM transactions WHERE id = ?').bind('existing-review').first()).toEqual({ ...before, split_id: null, schedule_id: null, occurrence_date: null, estimated_amount: null, recurring_undo: null })
  const revision = await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')
  await f.db.prepare("UPDATE transactions SET description = 'Corrected review' WHERE id = 'existing-review'").run()
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe(revision)
  await f.db.prepare("UPDATE transactions SET status = 'posted' WHERE id = 'existing-review'").run()
  expect(await f.db.prepare('SELECT revision FROM financial_data_revision WHERE id = 1').first('revision')).toBe((revision as number) + 1)
})

it('upgrades schema 013 with a linked transfer review intact', async () => {
  await migrate(f.db, 13)
  await f.seed()
  await f.db.batch([
    f.db.prepare(`INSERT INTO transactions (id, account_id, amount, date, description, status, pending_kind, review_source, review_batch_id, linked_transaction_id, review_flags, created_at, updated_at)
      VALUES ('transfer-out', 'cash', -20, '2026-01-15', 'Exchange', 'pending', 'mcp_review', 'chatgpt_mcp', 'batch', 'transfer-in', '[]', 1, 1)`),
    f.db.prepare(`INSERT INTO transactions (id, account_id, amount, date, description, status, pending_kind, review_source, review_batch_id, linked_transaction_id, review_flags, created_at, updated_at)
      VALUES ('transfer-in', 'savings', 20, '2026-01-15', 'Exchange', 'pending', 'mcp_review', 'chatgpt_mcp', 'batch', 'transfer-out', '[]', 1, 1)`),
  ])
  const before = (await f.db.prepare("SELECT * FROM transactions ORDER BY id").all()).results
  await migrate(f.db)
  expect((await f.db.prepare("SELECT * FROM transactions ORDER BY id").all()).results).toEqual(before.map(row => ({ ...row, split_id: null, schedule_id: null, occurrence_date: null, estimated_amount: null, recurring_undo: null })))
  expect((await f.db.prepare("SELECT name FROM sqlite_master WHERE name IN ('mcp_transfer_correction_proposals', 'mcp_transfer_correction_runs') ORDER BY name").all()).results)
    .toEqual([{ name: 'mcp_transfer_correction_proposals' }, { name: 'mcp_transfer_correction_runs' }])
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
})
import { readdir } from 'node:fs/promises'

it('upgrades schema 016 to splits without touching ledger rows, and splits survive account deletion cleanup', async () => {
  await migrate(f.db, 16)
  await f.seed()
  await f.db.prepare("INSERT INTO transactions (id, account_id, category_id, amount, date, status) VALUES ('old', 'cash', 'food', -10, '2026-01-01', 'posted')").run()
  await migrate(f.db)
  expect(await f.db.prepare("SELECT split_id FROM transactions WHERE id = 'old'").first('split_id')).toBeNull()
  expect(await f.db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
  await f.db.prepare("INSERT INTO transaction_splits (id, description, created_at) VALUES ('split', 'Shop', 1)").run()
  await f.db.prepare("INSERT INTO transactions (id, account_id, amount, date, status, split_id) VALUES ('line', 'savings', -5, '2026-01-01', 'posted', 'split')").run()
  await f.db.prepare("DELETE FROM transactions WHERE account_id = 'savings'").run()
  expect(await f.db.prepare('SELECT COUNT(*) AS n FROM transaction_splits').first('n')).toBe(0)
})
