export interface RecurringSchedule {
  id: string
  estimate?: number
  type: 'transaction' | 'transfer'
  estimate_method?: 'median' | 'last' | 'fixed' | null
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
  day_of_week?: number // 0-6 for weekly (0 = Sunday)
  day_of_month?: number // 1-31 for monthly and yearly
  month?: number | null // 0-11 for yearly; null/undefined uses the creation month
  account_id: string // For transactions: the account; For transfers: from_account
  to_account_id?: string // Only for transfers
  category_id?: string // Only for transactions
  amount: number
  amount_to?: number | null // Defaults to the sent amount when absent
  description?: string | null
  is_active: boolean
  created_at: number
  last_processed_date?: string // Last date when this was processed (YYYY-MM-DD)
  remaining_occurrences?: number | null // Null means unlimited
  end_date?: string | null // Inclusive YYYY-MM-DD or null for no end date
}
