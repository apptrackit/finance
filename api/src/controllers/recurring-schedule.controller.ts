import { AppError } from '../errors/codes'
import { Context } from 'hono'
import { RecurringScheduleService } from '../services/recurring-schedule.service'
import { CreateRecurringScheduleDto, UpdateRecurringScheduleDto } from '../dtos/recurring-schedule.dto'

export class RecurringScheduleController {
  constructor(private service: RecurringScheduleService) {}

  private today(c: Context) {
    const date = c.req.header('X-Client-Date')
    return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0,10)
  }

  async history(c: Context) {
    const offset = Number(c.req.query('offset') || 0)
    if (!Number.isSafeInteger(offset) || offset < 0) throw AppError.validation('Invalid offset.')
    return c.json(await this.service.history(c.req.param('id'), offset))
  }

  async candidates(c: Context) {
    const { account_id, direction, search = '' } = c.req.query()
    if (!account_id || !['income','expense'].includes(direction) || search.length > 500) {
      throw AppError.validation('Choose an account and payment direction.')
    }
    return c.json(await this.service.candidates(account_id, direction === 'income', search, this.today(c)))
  }

  async getAll(c: Context) {
    try {
      const schedules = await this.service.getAllSchedules()
      return c.json(schedules)
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      return c.json({ error: error.message }, 500)
    }
  }

  async getById(c: Context) {
    try {
      const id = c.req.param('id')
      const schedule = await this.service.getScheduleById(id)
      return c.json(schedule)
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      if (error.message === 'Recurring schedule not found') {
        return c.json({ error: error.message }, 404)
      }
      return c.json({ error: error.message }, 500)
    }
  }

  async create(c: Context) {
    try {
      const dto = c.get('validatedBody') as CreateRecurringScheduleDto
      const schedule = await this.service.createSchedule(dto, this.today(c))
      return c.json(schedule, 201)
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      return c.json({ error: error.message }, 400)
    }
  }

  async update(c: Context) {
    try {
      const id = c.req.param('id')
      const dto = c.get('validatedBody') as UpdateRecurringScheduleDto
      const schedule = await this.service.updateSchedule(id, dto)
      return c.json(schedule)
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      if (error.message === 'Recurring schedule not found') {
        return c.json({ error: error.message }, 404)
      }
      return c.json({ error: error.message }, 400)
    }
  }

  async delete(c: Context) {
    try {
      const id = c.req.param('id')
      await this.service.deleteSchedule(id)
      return c.json({ message: 'Recurring schedule deleted successfully' })
    } catch (error: any) {
      if (error instanceof AppError || error.message?.includes('ACCOUNT_')) throw error
      if (error.message === 'Recurring schedule not found') {
        return c.json({ error: error.message }, 404)
      }
      return c.json({ error: error.message }, 500)
    }
  }
}
