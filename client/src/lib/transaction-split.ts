import { addDecimal } from '../../../shared/decimal-balance'
import { expandScientificNotation, formatAmount, normalizeAmountDraft, parseAmount } from './amount'

/** One editable line of a split. Amounts are string drafts so grouping and decimal commas survive typing. */
export type SplitLineDraft = {
  id: string
  category_id: string
  note: string
  amount: string
  /** The first line takes whatever the other lines leave until the user edits it. */
  auto: boolean
}

export type SplitResolution = {
  /** Amount of each line, absolute and in the same order as the drafts. */
  amounts: number[]
  /** Fixed total when one was typed, otherwise the sum of the lines. */
  total: number
  fixed: boolean
  /** Part of a fixed total not yet assigned. Always 0 without a fixed total. */
  remainder: number
  valid: boolean
  /** What the primary button should ask for while the split is incomplete. */
  problem: 'amounts' | 'assign' | 'category' | 'precision' | null
}

export const MIN_SPLIT_LINES = 2
export const MAX_SPLIT_LINES = 50
export const SPLIT_PRECISION_ERROR = 'These amounts cannot be recorded exactly. Use fewer digits.'

export function newSplitLine(category_id = '', amount = '', auto = false): SplitLineDraft {
  return { id: crypto.randomUUID(), category_id, note: '', amount, auto }
}

/** Two lines for a fresh split: the first keeps the category already chosen and takes the rest of the total. */
export function startSplit(category_id: string): SplitLineDraft[] {
  return [newSplitLine(category_id, '', true), newSplitLine()]
}

// A Number can silently lose digits before the decimal ledger sees the value.
function readAmount(draft: string) {
  const value = parseAmount(draft, { allowNegative: false })
  if (value === null) return 0
  const raw = normalizeAmountDraft(draft)!.replace(/ /g, '')
  const [whole, fraction = ''] = raw.split('.')
  const digits = fraction.replace(/0+$/, '')
  const canonical = (whole.replace(/^0+/, '') || '0') + (digits ? '.' + digits : '')
  if (expandScientificNotation(value) !== canonical) throw new RangeError('Unsupported split precision')
  return value
}

export function resolveSplit(totalDraft: string, lines: SplitLineDraft[], remainderLine = true): SplitResolution {
  const fixed = totalDraft.trim() !== ''
  const amounts = lines.map(() => 0)
  let total = 0, sum = 0, remainder = 0
  try {
    total = readAmount(totalDraft)
    const auto = remainderLine && fixed && lines[0]?.auto
    for (const [index, line] of lines.entries()) {
      if (!auto || index !== 0) amounts[index] = readAmount(line.amount)
    }
    if (auto) amounts[0] = Math.max(0, addDecimal(total, ...amounts.slice(1).map(value => -value)))
    sum = addDecimal(...amounts)
    if (fixed) remainder = addDecimal(total, -sum)
  } catch {
    return { amounts, total, fixed, remainder: 0, valid: false, problem: 'precision' }
  }
  const problem = (fixed && total <= 0) || (!fixed && sum === 0) ? 'amounts'
    : lines.length < MIN_SPLIT_LINES || amounts.some(value => value <= 0) || remainder !== 0 ? 'assign'
    : lines.some(line => !line.category_id) ? 'category' : null
  return { amounts, total: fixed ? total : sum, fixed, remainder, valid: problem === null, problem }
}

/** Divide in exact decimal units. Give each extra unit to a different line,
 * keeping the usual cent precision unless the total requires more digits. */
export function splitEqually(total: number, lines: SplitLineDraft[]): SplitLineDraft[] {
  if (!lines.length || !Number.isFinite(total) || total <= 0) return lines
  const [whole, fraction = ''] = expandScientificNotation(total).split('.')
  const count = BigInt(lines.length)
  let scale = Math.max(2, fraction.length)
  let units = BigInt(whole + fraction.padEnd(scale, '0'))
  while (units < count) {
    units *= 10n
    scale++
  }
  const share = units / count
  const firstExtra = lines.length - Number(units % count)
  return lines.map((line, index) => {
    const digits = String(share + (index >= firstExtra ? 1n : 0n)).padStart(scale + 1, '0')
    const amount = (digits.slice(0, -scale) + '.' + digits.slice(-scale)).replace(/\.?0+$/, '')
    return { ...line, amount: formatAmount(amount), auto: false }
  })
}

/** Edit one line's amount; editing the first line turns off its automatic rest. */
export function setLineAmount(lines: SplitLineDraft[], id: string, amount: string): SplitLineDraft[] {
  return lines.map(line => line.id === id ? { ...line, amount, auto: false } : line)
}

/** Remove a line. Removing the first automatic line hands the rest to the new first line. */
export function removeLine(lines: SplitLineDraft[], id: string): SplitLineDraft[] {
  const index = lines.findIndex(line => line.id === id)
  if (index === -1) return lines
  const next = lines.filter(line => line.id !== id)
  return index === 0 && lines[0].auto && next[0] ? [{ ...next[0], auto: true }, ...next.slice(1)] : next
}

/** Payload lines for the API: signed by the entry type and with the resolved amounts. */
export function toSplitPayloadLines(lines: SplitLineDraft[], resolution: SplitResolution, type: 'expense' | 'income') {
  const sign = type === 'expense' ? -1 : 1
  return lines.map((line, index) => ({
    category_id: line.category_id || null,
    amount: sign * resolution.amounts[index],
    note: line.note.trim() || null,
  }))
}
