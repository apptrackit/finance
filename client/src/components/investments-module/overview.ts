import type {Position,MarketQuote} from './types'
import {sumAvailable} from '../../../../shared/currency'
export type HoldingFilter='all'|'etf'|'stock'|'crypto'|'manual'|'other'
export type OverviewView = {
  filter: HoldingFilter
  pricingCurrency?: string | null
  sort: 'name' | 'day' | 'value' | 'return'
  direction: 'asc' | 'desc'
  allocation: 'holding' | 'type' | 'currency'
}
export const initialOverview:OverviewView={filter:'all',sort:'value',direction:'desc',allocation:'holding'}
export const categories=[['all','All'],['etf','ETF'],['stock','Stock'],['crypto','Crypto'],['manual','Manual'],['other','Other']] as const
export const category=(p:Position):HoldingFilter=>p.account.asset_type??'other'
export const categoryLabel=(p:Position)=>categories.find(([key])=>key===category(p))![1]
export const mask='••••••'
export const amountNumber = (n: number, currency: string) => n.toLocaleString('hu-HU', { maximumFractionDigits: currency === 'HUF' ? 0 : 2 })
export const amount = (n: number | null | undefined, currency: string, hidden = false) =>
  hidden ? mask : n == null || !Number.isFinite(n) ? 'Unavailable' : `${amountNumber(n, currency)} ${currency}`
export const unitPrice=(n:number|null|undefined,currency:string,hidden=false)=>hidden?mask:n==null?'Unavailable':`${n>0&&n<1e-12?'< ':''}${(n>0&&n<1e-12?1e-12:n).toLocaleString('hu-HU',{maximumFractionDigits:12})} ${currency}`
export const costPrice=(n:number|null|undefined,currency:string,hidden=false)=>hidden?mask:n==null?'Unavailable':Math.abs(n)<1?unitPrice(n,currency):`${n.toLocaleString('hu-HU',{maximumFractionDigits:4})} ${currency}`
export const signedAmount=(n:number|null|undefined,currency:string,hidden=false)=>hidden?mask:n==null?'Unavailable':`${n>0?'+':''}${amount(n,currency)}`
export const percentage=(n:number|null|undefined,hidden=false)=>hidden?mask:n==null?'Unavailable':`${n>0?'+':''}${n.toLocaleString('hu-HU',{maximumFractionDigits:2})}%`
export const tone=(n:number|null|undefined,hidden=false)=>hidden||n==null||n===0?'text-muted-foreground':n>0?'text-success':'text-destructive'
export const quoteFor=(p:Position,quotes:Record<string,MarketQuote>)=>quotes[p.account.symbol?.trim().toUpperCase()??'']
export const dailyMove=(p:Position,quotes:Record<string,MarketQuote>)=>{
 const q=quoteFor(p,quotes)
 return p.account.pricing_method!=='manual'&&p.account.asset_type!=='manual'&&q?.status==='ok'&&q.change_percent!=null?q.change_percent:null
}
export function sortHoldings(positions:Position[],quotes:Record<string,MarketQuote>,view:OverviewView) {
 const value=(p:Position)=>view.sort==='value'?p.currentValue:view.sort==='return'?p.metrics.unrealized_gain:dailyMove(p,quotes)
 return positions.filter(p=>view.filter==='all'||category(p)===view.filter).sort((a,b)=>{
  let order:number
  if(view.sort==='name')order=(a.account.symbol||a.account.name).localeCompare(b.account.symbol||b.account.name)
  else {const av=value(a),bv=value(b);if(av==null||bv==null)return av==null&&bv==null?a.account.id.localeCompare(b.account.id):av==null?1:-1;order=av-bv}
  return (view.direction==='asc'?order:-order)||a.account.id.localeCompare(b.account.id)
 })
}
export const pricingCurrency = (position: Position) => position.metrics.native_currency || 'Unknown quote currency'

const palette = [11, 1, 8, 2, 4, 3, 5, 9, 7, 10, 6, 12, 13, 14, 15]

export function allocationRows(positions: Position[], mode: OverviewView['allocation']) {
  const grouped = new Map<string, Position[]>()
  for (const p of positions) {
    const key = mode === 'holding' ? p.account.id : mode === 'type' ? category(p) : pricingCurrency(p)
    grouped.set(key, [...(grouped.get(key) ?? []), p])
  }

  const total = sumAvailable(positions.map(p => p.currentValue))
  const complete = total !== null && Number.isFinite(total) && total > 0 &&
    positions.every(p => p.currentValue !== null && p.currentValue >= 0)
  const rows = [...grouped].map(([key, items], i) => {
    const value = sumAvailable(items.map(p => p.currentValue))
    return {
      key, items, value,
      label: mode === 'holding' ? items[0].account.symbol || items[0].account.name : mode === 'type' ? categoryLabel(items[0]) : key,
      weight: complete && value !== null ? value / total * 100 : null,
      color: `var(--chart-category-${palette[i % palette.length]})`,
    }
  })
  return { complete, total, rows }
}
