import { AppError } from '../errors/codes'
import { Context } from 'hono'
import { TransactionService } from '../services/transaction.service'
import { TransactionMapper } from '../mappers/transaction.mapper'
import { CreateTransactionDto, UpdateTransactionDto } from '../dtos/transaction.dto'
import { PaginationParams } from '../models/Pagination'
import { AuditRepository } from '../repositories/audit.repository'
import { Bindings } from '../types/environment.types'

export class TransactionController {
  constructor(private transactionService: TransactionService) {}

  private getClientDate(c: Context): string | undefined {
    const clientDate = c.req.header('X-Client-Date')
    return clientDate && /^\d{4}-\d{2}-\d{2}$/.test(clientDate) ? clientDate : undefined
  }

  async getAll(c: Context) {
    const transactions = await this.transactionService.getAllTransactions()
    return c.json(transactions.map(TransactionMapper.toResponseDto))
  }

  async getUpcoming(c: Context) {
    const transactions = await this.transactionService.getUpcomingTransactions()
    return c.json(transactions.map(TransactionMapper.toResponseDto))
  }

  async create(c: Context<{ Bindings: Bindings }>) {
    try {
      const body = await c.req.json<CreateTransactionDto>()
      const result = await this.transactionService.createTransaction(body, this.getClientDate(c))

      if (!result.auditRecorded) await new AuditRepository(c.env.DB).log('CREATE', 'transaction', result.id, { account_id: body.account_id, amount: body.amount })
      return c.json(TransactionMapper.toResponseDto(result), 201)
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      console.error('Transaction creation error:', error)
      
      if (error.message.includes('rate-limiting')) {
        return c.json({ 
          error: error.message,
          details: 'Rate limited by Yahoo Finance API'
        }, 429)
      }
      
      if (error.message.includes('not found')) {
        return c.json({ error: error.message }, 404)
      }

      if (error.message.includes('locked')) {
        return c.json({ error: error.message }, 409)
      }

      if (error.message.includes('Linked transfers cannot be pending')) {
        return c.json({ error: error.message }, 400)
      }
      
      return c.json({ 
        error: error.message || 'Failed to create transaction', 
        details: error.toString() 
      }, 500)
    }
  }

  async update(c: Context<{ Bindings: Bindings }>) {
    try {
      const id = c.req.param('id')
      const body = c.get('validatedBody') as UpdateTransactionDto
      const transaction = await this.transactionService.updateTransaction(id, body, this.getClientDate(c))
      if (!transaction.auditRecorded && !(transaction.linked_transaction_id && transaction.status === 'pending' && transaction.pending_kind === 'mcp_review')) {
        await new AuditRepository(c.env.DB).log('UPDATE', 'transaction', id, { amount: body.amount, category_id: body.category_id })
      }
      return c.json(TransactionMapper.toResponseDto(transaction))
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      const message = error.message || ''
      let status: 400 | 404 | 409 | 500 = 500
      if (message.includes('not found')) status = 404
      else if (message.includes('locked') || message.includes('review changed')) status = 409
      else if (message.includes('cannot be edited') || message.includes('Linked transfers cannot be pending')
        || message.includes('Transfer review') || message.includes('Transfer amounts')
        || message.includes('Same-currency') || message.includes('Cannot transfer to same account')) status = 400
      return c.json({ error: error.message }, status)
    }
  }

  async delete(c: Context<{ Bindings: Bindings }>) {
    try {
      const id = c.req.param('id')
      const auditRecorded = await this.transactionService.deleteTransaction(id,this.getClientDate(c))
      if (!auditRecorded) await new AuditRepository(c.env.DB).log('DELETE', 'transaction', id)
      return c.json({ success: true })
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      const status = error.message.includes('not found') ? 404 : error.message.includes('locked') ? 409
        : error.message.includes('Pending transfer review pairs') ? 400 : 500
      return c.json({ error: error.message }, status)
    }
  }

  async revertActual(c: Context<{ Bindings: Bindings }>) {
    const { expected_updated_at } = c.get('validatedBody') as { expected_updated_at: number }
    const tx = await this.transactionService.revertActual(c.req.param('id'), expected_updated_at, this.getClientDate(c))
    return c.json(TransactionMapper.toResponseDto(tx))
  }

  async confirm(c: Context<{ Bindings: Bindings }>) {
    try {
      const id = c.req.param('id')
      const transaction = await this.transactionService.confirmTransaction(id, this.getClientDate(c),
        c.get('validatedBody') as {amount:number, expected_updated_at:number} | undefined)
      if (!transaction.auditRecorded && !transaction.linked_transaction_id) await new AuditRepository(c.env.DB).log('UPDATE', 'transaction', id, { status: 'posted' })
      return c.json(TransactionMapper.toResponseDto(transaction))
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      const status = error.message.includes('not found') ? 404 : error.message.includes('locked') ? 409 : 400
      return c.json({ error: error.message }, status)
    }
  }

  async decline(c: Context<{ Bindings: Bindings }>) {
    try {
      const id = c.req.param('id')
      const transaction = await this.transactionService.declineTransaction(id)
      if (!transaction.auditRecorded && !transaction.linked_transaction_id) await new AuditRepository(c.env.DB).log('UPDATE', 'transaction', id, { status: 'cancelled' })
      return c.json(TransactionMapper.toResponseDto(transaction))
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      const status = error.message.includes('not found') ? 404 : error.message.includes('locked') ? 409 : 400
      return c.json({ error: error.message }, status)
    }
  }

  async getPaginated(c: Context) {
    const page = parseInt(c.req.query('page') || '1')
    const limit = parseInt(c.req.query('limit') || '20')
    const sortBy = c.req.query('sortBy') || 'date'
    const sortOrder = (c.req.query('sortOrder') || 'desc') as 'asc' | 'desc'

    const params: PaginationParams = { page, limit, sortBy, sortOrder }
    const result = await this.transactionService.getTransactionsPaginated(params)
    
    return c.json({
      data: result.data.map(TransactionMapper.toResponseDto),
      meta: result.meta
    })
  }

  async getByDateRange(c: Context) {
    const startDate = c.req.query('startDate')
    const endDate = c.req.query('endDate')
    const accountId = c.req.query('account_id')
    const categoryId = c.req.query('category_id')

    if (!startDate || !endDate) {
      return c.json({ error: 'startDate and endDate are required' }, 400)
    }

    const transactions = await this.transactionService.getTransactionsByDateRange(
      startDate,
      endDate,
      accountId,
      categoryId
    )

    return c.json(transactions.map(TransactionMapper.toResponseDto))
  }

  async getFromDate(c: Context) {
    const startDate = c.req.query('startDate')
    const accountId = c.req.query('account_id')
    const categoryId = c.req.query('category_id')

    if (!startDate) {
      return c.json({ error: 'startDate is required' }, 400)
    }

    const transactions = await this.transactionService.getTransactionsFromDate(
      startDate,
      accountId,
      categoryId
    )

    return c.json(transactions.map(TransactionMapper.toResponseDto))
  }
}
