import { LegacyInvestmentDetailsController } from './controllers/legacy-investment-details.controller'
import { LegacyInvestmentDetailsService } from './services/legacy-investment-details.service'
import { LegacyInvestmentDetailsRepository } from './repositories/legacy-investment-details.repository'
import {InvestmentHistoryController} from './controllers/investment-history.controller'
import {createInvestmentHistoryService} from './services/investment-history.service'
import { InvestmentMetricsController } from './controllers/investment-metrics.controller'
import { ManualValuationRepository } from './repositories/manual-valuation.repository'
import { ManualValuationService } from './services/manual-valuation.service'
import { ManualValuationController } from './controllers/manual-valuation.controller'
import { ManualValuationSchema } from './validators/manual-valuation.validator'
import { Hono, Context } from 'hono'
import { Bindings } from './types/environment.types'
import { APP_VERSION } from './config/constants'

// Repositories
import { AccountRepository } from './repositories/account.repository'
import { TransactionRepository } from './repositories/transaction.repository'
import { CategoryRepository } from './repositories/category.repository'
import { InvestmentTransactionRepository } from './repositories/investment-transaction.repository'
import { RecurringScheduleRepository } from './repositories/recurring-schedule.repository'
import { SettingsRepository } from './repositories/settings.repository'
import { FinancialOutlookRepository } from './repositories/financial-outlook.repository'
import { DataExportRepository } from './repositories/data-export.repository'
import { TransactionHistoryRepository } from './repositories/transaction-history.repository'
import { TransactionSplitRepository } from './repositories/transaction-split.repository'

// Services
import { TransactionHistoryService } from './services/transaction-history.service'
import { AccountService } from './services/account.service'
import { CategoryService } from './services/category.service'
import { TransactionService } from './services/transaction.service'
import { TransactionSplitService } from './services/transaction-split.service'
import { InvestmentTransactionService } from './services/investment-transaction.service'
import { TransferService } from './services/transfer.service'
import { DashboardService } from './services/dashboard.service'
import { MarketDataService } from './services/market-data.service'
import { RecurringScheduleService } from './services/recurring-schedule.service'
import { SettingsService } from './services/settings.service'
import { FinancialOutlookService } from './services/financial-outlook.service'
import { DataExportService } from './services/data-export.service'

// Controllers
import { TransactionHistoryController } from './controllers/transaction-history.controller'
import { AccountController } from './controllers/account.controller'
import { CategoryController } from './controllers/category.controller'
import { TransactionController } from './controllers/transaction.controller'
import { TransactionSplitController } from './controllers/transaction-split.controller'
import { InvestmentTransactionController } from './controllers/investment-transaction.controller'
import { TransferController } from './controllers/transfer.controller'
import { DashboardController } from './controllers/dashboard.controller'
import { MarketDataController } from './controllers/market-data.controller'
import { RecurringScheduleController } from './controllers/recurring-schedule.controller'
import { SettingsController } from './controllers/settings.controller'
import { FinancialOutlookController } from './controllers/financial-outlook.controller'
import { DataExportController } from './controllers/data-export.controller'
import { InvestmentTradeController } from './controllers/investment-trade.controller'
import { InvestmentTradeService } from './services/investment-trade.service'
import { InvestmentTradeSchema, LegacyInvestmentDetailsSchema } from './validators/investment-trade.validator'

// Middleware
import { allowedOrigins, corsMiddleware } from './middlewares/cors.middleware'
import { authMiddleware } from './middlewares/auth.middleware'
import { rateLimitMiddleware } from './middlewares/rate-limit.middleware'

// Errors
import { AppError } from './errors/codes'

// Logger
import { logger } from './utils/logger'

// Validators
import { UpdateNavigationSettingsSchema } from './validators/settings.validator'
import { CreateAccountSchema, UpdateAccountSchema } from './validators/account.validator'
import { ConfirmAmountSchema, RevertActualSchema, CreateTransactionSchema, UpdateTransactionSchema } from './validators/transaction.validator'
import { SaveSplitSchema, UpdateSplitSchema } from './validators/transaction-split.validator'
import { CreateCategorySchema, UpdateCategorySchema } from './validators/category.validator'
import { CreateTransferSchema } from './validators/transfer.validator'
import { CreateRecurringScheduleSchema, UpdateRecurringScheduleSchema } from './validators/recurring-schedule.validator'
import { validateBody } from './middlewares/validate.middleware'

// Factory function to create all dependencies per request
function createDependencies(db: D1Database) {
  // Initialize repositories
  const accountRepo = new AccountRepository(db)
  const transactionRepo = new TransactionRepository(db)
  const categoryRepo = new CategoryRepository(db)
  const investmentTransactionRepo = new InvestmentTransactionRepository(db)
  const recurringScheduleRepo = new RecurringScheduleRepository(db)
  const settingsRepo = new SettingsRepository(db)
  const financialOutlookRepo = new FinancialOutlookRepository(db)
  const dataExportRepo = new DataExportRepository(db)
  const transactionHistoryRepo = new TransactionHistoryRepository(db)
  const transactionSplitRepo = new TransactionSplitRepository(db)

  // Initialize services
  const accountService = new AccountService(accountRepo, transactionRepo)
  const categoryService = new CategoryService(categoryRepo)
  const transactionService = new TransactionService(transactionRepo, accountRepo, investmentTransactionRepo)
  const transactionSplitService = new TransactionSplitService(transactionSplitRepo, accountRepo)
  const investmentTransactionService = new InvestmentTransactionService(investmentTransactionRepo, accountRepo)
  const transferService = new TransferService(accountRepo, transactionRepo, investmentTransactionRepo)
  const dashboardService = new DashboardService(accountRepo, transactionRepo, recurringScheduleRepo, categoryRepo)
  const marketDataService = new MarketDataService(db)
  const recurringScheduleService = new RecurringScheduleService(recurringScheduleRepo, transactionRepo, accountRepo)
  const settingsService = new SettingsService(settingsRepo)
  const financialOutlookService = new FinancialOutlookService(financialOutlookRepo)
  const dataExportService = new DataExportService(dataExportRepo)
  const transactionHistoryService = new TransactionHistoryService(transactionHistoryRepo)

  // Initialize controllers
  const accountController = new AccountController(accountService)
  const categoryController = new CategoryController(categoryService)
  const transactionController = new TransactionController(transactionService)
  const transactionSplitController = new TransactionSplitController(transactionSplitService)
  const investmentTransactionController = new InvestmentTransactionController(investmentTransactionService)
  const transferController = new TransferController(transferService)
  const dashboardController = new DashboardController(dashboardService)
  const marketDataController = new MarketDataController(marketDataService)
  const recurringScheduleController = new RecurringScheduleController(recurringScheduleService)
  const settingsController = new SettingsController(settingsService)
  const financialOutlookController = new FinancialOutlookController(financialOutlookService)
  const dataExportController = new DataExportController(dataExportService)
  const transactionHistoryController = new TransactionHistoryController(transactionHistoryService)
  const investmentTrades = new InvestmentTradeService(investmentTransactionRepo.trades)
  const investmentTradeController = new InvestmentTradeController(investmentTrades)
  const investmentMetricsController = new InvestmentMetricsController(db,investmentTrades)

  return {
    accountController,
    categoryController,
    transactionController,
    transactionSplitController,
    investmentTransactionController,
    transferController,
    dashboardController,
    marketDataController,
    recurringScheduleController,
    settingsController,
    financialOutlookController,
    dataExportController,
    transactionHistoryController,
    investmentTradeController,
    legacyInvestmentDetailsController: new LegacyInvestmentDetailsController(new LegacyInvestmentDetailsService(new LegacyInvestmentDetailsRepository(db))),
    investmentMetricsController,
    investmentHistoryController:new InvestmentHistoryController(createInvestmentHistoryService(db)),
    manualValuationController: new ManualValuationController(new ManualValuationService(new ManualValuationRepository(db)))
  }
}

const app = new Hono<{ Bindings: Bindings }>()

// Global error handler — returns structured error responses
app.onError((err, c) => {
  if (err instanceof AppError) {
    logger.warn('AppError', { code: err.code, message: err.message, path: c.req.path })
    return c.json({ error: err.message, code: err.code }, err.statusCode as 400 | 401 | 403 | 404 | 409 | 429 | 500)
  }
  const accountErrors = {
    ACCOUNT_ARCHIVED: 'Restore the archived account before making changes.',
    ACCOUNT_LOCKED: 'Unlock the account before making changes.',
    HOLDING_HISTORY_METADATA: 'This change would reinterpret holding history. Keep its instrument, units, quote currency and pricing method, or create a separate holding.',
    HOLDING_POSITION_MISMATCH: 'Opening quantity and later activity do not match the current holding. Reconcile the opening or record an explicit correction.',
    HOLDING_OPENING_DATE: 'The trade date must be after the end-of-day opening position. Correct the opening date before backdating this trade.',
    TRADE_CASH_CURRENCY: 'This cash currency is protected by recorded trade settlements. Create a separate cash account for a different currency.',
    MANUAL_ASSET_OWNED: 'Confirm a known unowned opening or record full disposal before archiving this asset; zero value alone does not establish disposal.',
    ACCOUNT_ARCHIVE_NONZERO: 'The balance or holding must be zero before archiving.',
    ACCOUNT_ARCHIVE_PENDING: 'Confirm or decline all pending and review transactions before archiving.',
    ACCOUNT_DELETE_LINKED: 'This account has linked transfers. Archive it to preserve both sides and their history.',
  }
  const accountCode = (Object.keys(accountErrors) as (keyof typeof accountErrors)[]).find(code => err.message.includes(code))
  if (accountCode) return c.json({ error: accountErrors[accountCode], code: accountCode }, 409)
  logger.error('Unhandled error', { message: err.message, stack: err.stack, path: c.req.path })
  return c.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, 500)
})

// Apply CORS middleware globally.
app.use('/*', corsMiddleware)

// Apply identity checks globally (OPTIONS is handled by CORS).
app.use('*', authMiddleware)

// Rate limit: 300 requests per 60 seconds per IP
app.use('*', rateLimitMiddleware(300, 60))

// Cloudflare establishes the API cookie during this top-level navigation.
app.get('/auth/login', (c) => {
  let destination: URL
  try {
    destination = new URL(c.req.query('returnTo') || '')
    if (destination.username || destination.password || !allowedOrigins(c.env).includes(destination.origin)) {
      throw new Error('Invalid return destination')
    }
  } catch {
    return c.json({ error: 'Return URL must belong to an allowed frontend origin' }, 400)
  }
  c.header('Referrer-Policy', 'no-referrer')
  return c.redirect(destination.href, 302)
})

app.get('/auth/session', (c) => c.json({ mode: c.env.API_AUTH_MODE ?? 'private' }))

// Health check
app.get('/', (c) => c.text('Finance API is running!'))

app.get('/version', (c) => {
  return c.json({ 
    version: APP_VERSION,
    name: 'Finance API'
  })
})

// Helper to get controllers for current request
const getControllers = (c: Context<{ Bindings: Bindings }>) => createDependencies(c.env.DB)

// Complete durable app data; ordinary ledger reads remain posted-only.
app.get('/export', (c) => getControllers(c).dataExportController.getJSON(c))

// Categories
app.get('/categories', (c) => getControllers(c).categoryController.getAll(c))
app.post('/categories', validateBody(CreateCategorySchema), (c) => getControllers(c).categoryController.create(c))
app.put('/categories/:id', validateBody(UpdateCategorySchema), (c) => getControllers(c).categoryController.update(c))
app.delete('/categories/:id', (c) => getControllers(c).categoryController.delete(c))
app.post('/categories/reset', (c) => getControllers(c).categoryController.reset(c))

// Accounts
app.get('/accounts', (c) => getControllers(c).accountController.getAll(c))
app.post('/accounts', validateBody(CreateAccountSchema), (c) => getControllers(c).accountController.create(c))
app.put('/accounts/:id', validateBody(UpdateAccountSchema), (c) => getControllers(c).accountController.update(c))
app.patch('/accounts/:id/lock', (c) => getControllers(c).accountController.lock(c))
app.patch('/accounts/:id/unlock', (c) => getControllers(c).accountController.unlock(c))
app.patch('/accounts/:id/archive', (c) => getControllers(c).accountController.archive(c))
app.patch('/accounts/:id/restore', (c) => getControllers(c).accountController.restore(c))
app.delete('/accounts/:id', (c) => getControllers(c).accountController.delete(c))

// Transactions
app.get('/transactions', (c) => getControllers(c).transactionController.getAll(c))
app.post('/transactions', validateBody(CreateTransactionSchema), (c) => getControllers(c).transactionController.create(c))
app.get('/transactions/upcoming', (c) => getControllers(c).transactionController.getUpcoming(c))
app.post('/transactions/splits', validateBody(SaveSplitSchema), (c) => getControllers(c).transactionSplitController.create(c))
app.put('/transactions/splits/:id', validateBody(UpdateSplitSchema), (c) => getControllers(c).transactionSplitController.update(c))
app.delete('/transactions/splits/:id', (c) => getControllers(c).transactionSplitController.delete(c))
app.post('/transactions/splits/:id/confirm', (c) => getControllers(c).transactionSplitController.confirm(c))
app.post('/transactions/splits/:id/decline', (c) => getControllers(c).transactionSplitController.decline(c))
app.post('/transactions/:id/revert-actual', validateBody(RevertActualSchema), (c) => getControllers(c).transactionController.revertActual(c))
app.post('/transactions/:id/confirm-amount', validateBody(ConfirmAmountSchema), (c) => getControllers(c).transactionController.confirm(c))
app.post('/transactions/:id/confirm', (c) => getControllers(c).transactionController.confirm(c))
app.post('/transactions/:id/decline', (c) => getControllers(c).transactionController.decline(c))
app.put('/transactions/:id', validateBody(UpdateTransactionSchema), (c) => getControllers(c).transactionController.update(c))
app.delete('/transactions/:id', (c) => getControllers(c).transactionController.delete(c))

// Transaction Pagination
app.get('/transactions/paginated', (c) => getControllers(c).transactionController.getPaginated(c))
app.get('/transactions/history', (c) => getControllers(c).transactionHistoryController.getPage(c))
app.get('/transactions/date-range', (c) => getControllers(c).transactionController.getByDateRange(c))
app.get('/transactions/from-date', (c) => getControllers(c).transactionController.getFromDate(c))

// Investment Transactions
app.get('/investment-transactions', (c) => getControllers(c).investmentTransactionController.getAll(c))
app.post('/investment-transactions', (c) => getControllers(c).investmentTransactionController.create(c))
app.delete('/investment-transactions/:id', (c) => getControllers(c).investmentTransactionController.delete(c))

// Transfers
app.get('/accounts/:id/valuations', c => getControllers(c).manualValuationController.history(c))
app.put('/accounts/:id/valuations', validateBody(ManualValuationSchema), c => getControllers(c).manualValuationController.save(c))

app.get('/investment-history', c => getControllers(c).investmentHistoryController.read(c))
app.get('/investment-metrics', c => getControllers(c).investmentMetricsController.read(c))
app.post('/investment-trades/preview', validateBody(InvestmentTradeSchema), c => getControllers(c).investmentMetricsController.preview(c))
app.post('/investment-trades', validateBody(InvestmentTradeSchema), c => getControllers(c).investmentTradeController.save(c))
app.get('/investment-trades/:id/legacy-details', c => getControllers(c).legacyInvestmentDetailsController.read(c))
app.put('/investment-trades/:id/legacy-details', validateBody(LegacyInvestmentDetailsSchema), c => getControllers(c).legacyInvestmentDetailsController.save(c))
app.get('/investment-trades/:id', c => getControllers(c).investmentTradeController.read(c))
app.put('/investment-trades/:id', validateBody(InvestmentTradeSchema), c => getControllers(c).investmentTradeController.save(c))
app.delete('/investment-trades/:id', c => getControllers(c).investmentTradeController.delete(c))
app.get('/transfers/exchange-rate', (c) => getControllers(c).transferController.getExchangeRate(c))
app.post('/transfers', validateBody(CreateTransferSchema), (c) => getControllers(c).transferController.create(c))

// Dashboard
app.get('/dashboard/net-worth', (c) => getControllers(c).dashboardController.getNetWorth(c))
app.get('/dashboard/spending-estimate', (c) => getControllers(c).dashboardController.getSpendingEstimate(c))

// AI Financial Forecast (read-only; MCP is the only publisher)
app.get('/financial-outlook/latest', (c) => getControllers(c).financialOutlookController.getLatest(c))
app.get('/financial-outlook-snapshots', (c) => getControllers(c).financialOutlookController.getHistory(c))

// Market Data
app.get('/market/search', (c) => getControllers(c).marketDataController.search(c))
app.get('/market/quotes', (c) => getControllers(c).marketDataController.quotes(c))
app.get('/market/history', (c) => getControllers(c).marketDataController.history(c))
app.get('/market/fx-history', (c) => getControllers(c).marketDataController.fx(c))
app.get('/market/quote', (c) => getControllers(c).marketDataController.quote(c))
app.get('/market/chart', (c) => getControllers(c).marketDataController.chart(c))

// Recurring Schedules
app.get('/recurring-schedules', (c) => getControllers(c).recurringScheduleController.getAll(c))
app.get('/recurring-schedules/candidates', (c) => getControllers(c).recurringScheduleController.candidates(c))
app.get('/recurring-schedules/:id/history', (c) => getControllers(c).recurringScheduleController.history(c))
app.get('/recurring-schedules/:id', (c) => getControllers(c).recurringScheduleController.getById(c))
app.post('/recurring-schedules', validateBody(CreateRecurringScheduleSchema), (c) => getControllers(c).recurringScheduleController.create(c))
app.put('/recurring-schedules/:id', validateBody(UpdateRecurringScheduleSchema), (c) => getControllers(c).recurringScheduleController.update(c))
app.delete('/recurring-schedules/:id', (c) => getControllers(c).recurringScheduleController.delete(c))


// Settings
app.get('/settings/navigation', (c) => getControllers(c).settingsController.getNavigation(c))
app.put('/settings/navigation', validateBody(UpdateNavigationSettingsSchema), (c) => getControllers(c).settingsController.updateNavigation(c))

// Manual trigger for scheduled task (for testing)
app.post('/test-scheduled-task', async (c) => {
  logger.info('Manually triggering scheduled task: Processing recurring schedules')
  
  const transactionRepo = new TransactionRepository(c.env.DB)
  const accountRepo = new AccountRepository(c.env.DB)
  const recurringScheduleRepo = new RecurringScheduleRepository(c.env.DB)
  
  const recurringScheduleService = new RecurringScheduleService(recurringScheduleRepo, transactionRepo, accountRepo)
  await recurringScheduleService.processRecurringSchedules()
  
  return c.json({ message: 'Scheduled task executed successfully' })
})

export default {
  fetch: app.fetch,
  scheduled: async (event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) => {
    logger.info('Running scheduled task: Processing recurring schedules')

    // Initialize dependencies for scheduled task
    const transactionRepo = new TransactionRepository(env.DB)
    const accountRepo = new AccountRepository(env.DB)
    const recurringScheduleRepo = new RecurringScheduleRepository(env.DB)
    
    // Process recurring schedules
    const recurringScheduleService = new RecurringScheduleService(recurringScheduleRepo, transactionRepo, accountRepo)
    await recurringScheduleService.processRecurringSchedules()
  }
}
