import { addUtcDays, isoDate, recurringDates } from '../../../shared/recurring-dates'
import { AppError } from '../errors/codes'
import { RecurringScheduleRepository } from '../repositories/recurring-schedule.repository'
import { TransactionRepository } from '../repositories/transaction.repository'
import { AccountRepository } from '../repositories/account.repository'
import { CreateRecurringScheduleDto, UpdateRecurringScheduleDto, RecurringScheduleResponseDto } from '../dtos/recurring-schedule.dto'
import { RecurringSchedule } from '../models/RecurringSchedule'
import { Transaction } from '../models/Transaction'

function validateTiming({ frequency, day_of_week, day_of_month, month }: Pick<CreateRecurringScheduleDto, 'frequency' | 'day_of_week' | 'day_of_month' | 'month'>) {
  if (frequency === 'weekly' && (day_of_week == null || day_of_week < 0 || day_of_week > 6)) {
    throw AppError.validation('Choose a weekday for a weekly schedule.')
  }
  if ((frequency === 'monthly' || frequency === 'yearly') && (day_of_month == null || day_of_month < 1 || day_of_month > 31)) {
    throw AppError.validation('Choose a day of the month from 1 to 31.')
  }
  if (frequency === 'yearly' && (month == null || month < 0 || month > 11)) {
    throw AppError.validation('Choose a month for a yearly schedule.')
  }
}

function nextReview(schedule: RecurringSchedule, first: string) {
  if (!schedule.estimate_method || !schedule.is_active) return
  return recurringDates(schedule, first, addUtcDays(first, 366), 1)[0]
}

export class RecurringScheduleService {
  constructor(
    private recurringRepo: RecurringScheduleRepository,
    private transactionRepo: TransactionRepository,
    private accountRepo: AccountRepository
  ) {}

  history(id: string, offset: number) {
    return this.recurringRepo.history(id, offset)
  }

  candidates(account: string, income: boolean, search: string, today: string) {
    return this.recurringRepo.candidates(account, income, search, today)
  }

  async getAllSchedules(): Promise<RecurringScheduleResponseDto[]> {
    const schedules = await this.recurringRepo.findAll()
    return schedules.map(s => this.toDto(s))
  }

  async getScheduleById(id: string): Promise<RecurringScheduleResponseDto> {
    const schedule = await this.recurringRepo.findById(id)
    if (!schedule) {
      throw new Error('Recurring schedule not found')
    }
    return this.toDto(schedule)
  }

  async createSchedule(dto: CreateRecurringScheduleDto, clientDate?: string): Promise<RecurringScheduleResponseDto> {
    // Validate inputs
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(dto.frequency)) {
      throw new Error('Invalid frequency')
    }

    if (!['transaction', 'transfer'].includes(dto.type)) {
      throw new Error('Invalid type')
    }

    validateTiming(dto)

    // Validate type-specific fields
    if (dto.type === 'transaction' && !dto.category_id) {
      throw new Error('category_id is required for transaction type')
    }

    if (dto.type === 'transfer' && !dto.to_account_id) {
      throw new Error('to_account_id is required for transfer type')
    }

    if (dto.type === 'transfer' && dto.to_account_id === dto.account_id) {
      throw new AppError('TRANSFER_SAME_ACCOUNT', 'Cannot transfer to the same account')
    }

    // Validate accounts exist
    const account = await this.accountRepo.findById(dto.account_id)
    if (!account) {
      throw new Error('Account not found')
    }

    if (account.type === 'investment') throw AppError.validation('Investment trades require confirmed execution and cash amounts; recurring investment posting is unsupported')
    if (account.archived_at != null) throw new AppError('ACCOUNT_ARCHIVED', 'Restore this account before creating schedules.', 409)

    if (dto.to_account_id) {
      const toAccount = await this.accountRepo.findById(dto.to_account_id)
      if (toAccount?.type === 'investment') throw AppError.validation('Recurring investment posting is unsupported; record a linked trade')
      if (toAccount?.archived_at != null) throw new AppError('ACCOUNT_ARCHIVED', 'Restore this account before creating schedules.', 409)
      if (!toAccount) {
        throw new Error('To account not found')
      }
      if (dto.type === 'transfer' && account.currency !== toAccount.currency && dto.amount_to == null) {
        throw AppError.validation('Enter the amount to receive in the destination currency.')
      }
    }

    if (dto.type === 'transfer' && dto.estimate_method) throw AppError.validation('Transfers post automatically.')
    if (dto.history_ids?.length && !dto.estimate_method) throw AppError.validation('Select manual confirmation to link payments.')
    const schedule: RecurringSchedule = {
      estimate_method: dto.estimate_method,
      id: crypto.randomUUID(),
      type: dto.type,
      frequency: dto.frequency,
      day_of_week: dto.day_of_week,
      day_of_month: dto.day_of_month,
      month: dto.month,
      account_id: dto.account_id,
      to_account_id: dto.to_account_id,
      category_id: dto.category_id,
      amount: dto.amount,
      amount_to: dto.amount_to,
      description: dto.description,
      is_active: true,
      created_at: Date.now(),
      last_processed_date: undefined,
      remaining_occurrences: dto.remaining_occurrences ?? undefined,
      end_date: dto.end_date ?? undefined
    }

    const first = addUtcDays(isoDate(new Date()), 1)
    await this.recurringRepo.create(schedule, dto.history_ids, nextReview(schedule, first), clientDate)
    return this.getScheduleById(schedule.id)
  }

  async updateSchedule(id: string, dto: UpdateRecurringScheduleDto): Promise<RecurringScheduleResponseDto> {
    const existing = await this.recurringRepo.findById(id)
    if (!existing) {
      throw new Error('Recurring schedule not found')
    }

    const { type, ...updates } = dto
    if (type !== undefined && type !== existing.type) {
      throw AppError.validation('Schedule type cannot be changed. Create a new schedule instead.')
    }

    if (dto.estimate_method && existing.type !== 'transaction') throw AppError.validation('Transfers post automatically.')
    const changesIdentity = (dto.account_id && dto.account_id !== existing.account_id)
      || (dto.amount !== undefined && Math.sign(dto.amount) !== Math.sign(existing.amount))
    if (changesIdentity && existing.type === 'transaction' && (existing.estimate_method || await this.recurringRepo.hasPayments(id))) {
      throw AppError.validation('Create a separate schedule for another account or payment direction.')
    }
    const source = dto.account_id ?? existing.account_id
    const destination = dto.to_account_id ?? existing.to_account_id
    const editsAccounts = dto.account_id !== undefined || dto.to_account_id !== undefined
    // Keep pause available even for a legacy schedule with invalid accounts.
    if (existing.type === 'transfer' && source === destination && (editsAccounts || dto.is_active !== false)) {
      throw new AppError('TRANSFER_SAME_ACCOUNT', 'Cannot transfer to the same account')
    }

    const editsTransfer = existing.type === 'transfer' && (editsAccounts || dto.amount_to !== undefined)
    if (dto.is_active !== false || editsTransfer) {
      const account = await this.accountRepo.findById(source)
      const target = destination ? await this.accountRepo.findById(destination) : null
      if (account?.type === 'investment' || target?.type === 'investment') {
        throw AppError.validation('Pause this legacy investment schedule and record confirmed linked trades instead')
      }
      if (!account || (existing.type === 'transfer' && !target)) throw AppError.validation('Choose valid cash accounts.')
      if (account.archived_at != null || target?.archived_at != null) {
        throw new AppError('ACCOUNT_ARCHIVED', 'Restore the account before changing this schedule.', 409)
      }
      const received = dto.amount_to === undefined ? existing.amount_to : dto.amount_to
      if (existing.type === 'transfer' && target && account.currency !== target.currency && received == null) {
        throw AppError.validation('Enter the amount to receive in the destination currency.')
      }
    }

    if (dto.frequency !== undefined) {
      // A partial edit may reuse saved calendar fields. Older annual rows
      // without a month still run in their creation month.
      validateTiming({
        frequency: dto.frequency,
        day_of_week: dto.day_of_week ?? existing.day_of_week,
        day_of_month: dto.day_of_month ?? existing.day_of_month,
        month: dto.month ?? existing.month ?? (existing.frequency === 'yearly' ? new Date(existing.created_at).getUTCMonth() : undefined),
      })
    }

    // Omitted fields keep their saved values. Explicit nulls clear them in D1.
    const updated = { ...existing, ...updates } as RecurringSchedule
    const today = isoDate(new Date())
    const date = !updated.last_processed_date || updated.last_processed_date <= today
      ? nextReview(updated, addUtcDays(today, 1)) : undefined
    const saved = existing.estimate_method || updated.estimate_method
      ? await this.recurringRepo.update(id, updates, existing, date ? { schedule: updated, date } : undefined)
      : await this.recurringRepo.update(id, updates, editsTransfer || changesIdentity ? existing : undefined)
    if (!saved) {
      throw new AppError('HISTORY_CHANGED', 'Schedule changed. Reload before saving again.', 409)
    }
    return this.getScheduleById(id)
  }

  async deleteSchedule(id: string): Promise<void> {
    const existing = await this.recurringRepo.findById(id)
    if (!existing) {
      throw new Error('Recurring schedule not found')
    }
    await this.recurringRepo.delete(id)
  }

  async processRecurringSchedules(): Promise<void> {
    const activeSchedules = await this.recurringRepo.findActive()
    const today = new Date()
    const todayStr = today.toISOString().split('T')[0] // YYYY-MM-DD

    for (const schedule of activeSchedules) {
      // Check if end_date has passed
      if (schedule.end_date && todayStr > schedule.end_date) {
        // Deactivate the schedule as it has expired
        await this.recurringRepo.update(schedule.id, { is_active: false })
        console.log(`Deactivated expired recurring schedule ${schedule.id} (end_date: ${schedule.end_date})`)
        continue
      }

      // Check if remaining_occurrences is 0 (but not null/undefined which means unlimited)
      if (schedule.remaining_occurrences !== undefined && schedule.remaining_occurrences !== null && schedule.remaining_occurrences <= 0) {
        // Deactivate the schedule as it has no remaining occurrences
        await this.recurringRepo.update(schedule.id, { is_active: false })
        console.log(`Deactivated recurring schedule ${schedule.id} (no remaining occurrences)`)
        continue
      }

      if (schedule.estimate_method) {
        if (schedule.last_processed_date && schedule.last_processed_date > todayStr) continue
        const first = schedule.last_processed_date === todayStr ? addUtcDays(todayStr, 1) : todayStr
        const date = nextReview(schedule, first)
        if (date) await this.recurringRepo.queue(schedule, date)
        continue
      }
      if (schedule.last_processed_date && schedule.last_processed_date >= todayStr) continue
      // Check if we should process this schedule today
      if (!this.shouldProcessToday(schedule, today)) {
        continue
      }

      // Check if already processed today
      if (schedule.last_processed_date === todayStr) {
        continue
      }

      try {
        // Process based on type
        let processed = false
        if (schedule.type === 'transaction') {
          processed = await this.processRecurringTransaction(schedule, todayStr)
        } else if (schedule.type === 'transfer') {
          processed = await this.processRecurringTransfer(schedule, todayStr)
        }

        // A locked or missing account skips execution, not an occurrence.
        if (!processed) continue

        console.log(`Processed recurring schedule ${schedule.id} for ${todayStr}`)
      } catch (error) {
        console.error(`Failed to process recurring schedule ${schedule.id}:`, error)
      }
    }
  }

  private shouldProcessToday(schedule: RecurringSchedule, today: Date): boolean {
    const dayOfWeek = today.getDay() // 0-6
    const dayOfMonth = today.getDate() // 1-31

    switch (schedule.frequency) {
      case 'daily':
        return true
      case 'weekly':
        return dayOfWeek === schedule.day_of_week
      case 'monthly':
        // Handle edge case: if day_of_month is 31 but month has fewer days, process on last day
        const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
        const targetDay = schedule.day_of_month!
        if (targetDay > lastDayOfMonth) {
          return dayOfMonth === lastDayOfMonth
        }
        return dayOfMonth === targetDay
      case 'yearly':
        // Check if today matches the yearly schedule date
        const month = today.getMonth() // 0-11
        const targetMonth = schedule.month ?? new Date(schedule.created_at).getMonth()
        
        if (month !== targetMonth) {
          return false
        }
        
        // Handle edge case: if day_of_month is 31 but month has fewer days, process on last day
        const lastDayOfTargetMonth = new Date(today.getFullYear(), month + 1, 0).getDate()
        const yearlyTargetDay = schedule.day_of_month!
        if (yearlyTargetDay > lastDayOfTargetMonth) {
          return dayOfMonth === lastDayOfTargetMonth
        }
        return dayOfMonth === yearlyTargetDay
      default:
        return false
    }
  }

  private async processRecurringTransaction(schedule: RecurringSchedule, date: string): Promise<boolean> {
    const account = await this.accountRepo.findById(schedule.account_id)
    if (!account) {
      console.error(`Account ${schedule.account_id} not found for recurring schedule ${schedule.id}`)
      return false
    }

    if (account.type === 'investment') return false
    if (account.is_locked || account.archived_at != null) {
      console.warn(`Skipping recurring schedule ${schedule.id}: account ${schedule.account_id} is locked`)
      return false
    }

    const transaction: Transaction = {
      id: crypto.randomUUID(),
      account_id: schedule.account_id,
      category_id: schedule.category_id,
      amount: schedule.amount,
      description: schedule.description,
      date: date,
      linked_transaction_id: undefined
    }

    await this.transactionRepo.cashLedger.commit({ before: [], after: [transaction], accounts: [account], now: Date.now(), schedule })
    return true
  }

  private async processRecurringTransfer(schedule: RecurringSchedule, date: string): Promise<boolean> {
    if (!schedule.to_account_id) {
      console.error(`to_account_id missing for transfer schedule ${schedule.id}`)
      return false
    }

    const fromAccount = await this.accountRepo.findById(schedule.account_id)
    const toAccount = await this.accountRepo.findById(schedule.to_account_id)

    if (!fromAccount || !toAccount) {
      console.error(`Account(s) not found for recurring transfer ${schedule.id}`)
      return false
    }

    if (fromAccount.type === 'investment' || toAccount.type === 'investment') return false
    if (fromAccount.is_locked || toAccount.is_locked || fromAccount.archived_at != null || toAccount.archived_at != null) {
      console.warn(`Skipping recurring transfer ${schedule.id}: one or more accounts are locked`)
      return false
    }

    const outgoingId = crypto.randomUUID()
    const incomingId = crypto.randomUUID()

    // Build description with exchange rate info if currencies differ
    let outgoingDesc = `Transfer to ${toAccount.name}`
    let incomingDesc = `Transfer from ${fromAccount.name}`

    const amountTo = schedule.amount_to ?? schedule.amount

    if (fromAccount.currency !== toAccount.currency && schedule.amount_to) {
      const effectiveRate = schedule.amount_to / schedule.amount
      outgoingDesc += ` (${schedule.amount_to.toFixed(2)} ${toAccount.currency} @ ${effectiveRate.toFixed(4)})`
      incomingDesc += ` (${schedule.amount.toFixed(2)} ${fromAccount.currency} @ ${effectiveRate.toFixed(4)})`
    }

    if (schedule.description) {
      outgoingDesc += ` - ${schedule.description}`
      incomingDesc += ` - ${schedule.description}`
    }

    // Create outgoing transaction
    const outgoing: Transaction = {
      id: outgoingId,
      account_id: schedule.account_id,
      amount: -Math.abs(schedule.amount),
      description: outgoingDesc,
      date: date,
      linked_transaction_id: incomingId
    }

    // Create incoming transaction
    const incoming: Transaction = {
      id: incomingId,
      account_id: schedule.to_account_id,
      amount: Math.abs(amountTo),
      description: incomingDesc,
      date: date,
      linked_transaction_id: outgoingId
    }

    await this.transactionRepo.cashLedger.commit({ before: [], after: [outgoing, incoming], accounts: [fromAccount, toAccount], now: Date.now(), schedule })
    return true
  }

  private toDto(schedule: RecurringSchedule): RecurringScheduleResponseDto {
    return {
      id: schedule.id,
      estimate_method: schedule.estimate_method,
      estimate: schedule.estimate,
      type: schedule.type,
      frequency: schedule.frequency,
      day_of_week: schedule.day_of_week,
      day_of_month: schedule.day_of_month,
      month: schedule.month,
      account_id: schedule.account_id,
      to_account_id: schedule.to_account_id,
      category_id: schedule.category_id,
      amount: schedule.amount,
      amount_to: schedule.amount_to,
      description: schedule.description,
      is_active: schedule.is_active,
      created_at: schedule.created_at,
      last_processed_date: schedule.last_processed_date,
      remaining_occurrences: schedule.remaining_occurrences,
      end_date: schedule.end_date
    }
  }
}
