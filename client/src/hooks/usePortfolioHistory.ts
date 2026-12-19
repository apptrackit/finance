import {useCallback,useEffect,useRef,useState} from 'react'
import {API_BASE_URL,apiFetch,ApiRequestError} from '../config'
import type {PortfolioHistoryResponse} from '../../../shared/investment-history-contract'
import type {PortfolioRange} from '../../../shared/investment-history-dates'
import { isoDate, record } from '../../../shared/market-data'
import type {InvestmentSnapshot} from '../components/investments-module/data'

const nullableAmount = (value: unknown) => value === null || Number.isFinite(value)

// A gap can leave the gain known and the daily-linked percentage unavailable.
// Validate the numbers independently, including explicit nulls from the Worker.
function validSummary(summary: unknown) {
  return record(summary) && (summary.status === 'complete' || summary.status === 'partial')
    && [summary.start_value, summary.contribution, summary.withdrawal, summary.gain,
      summary.end_value, summary.estimated_return_percent].every(nullableAmount)
    && Array.isArray(summary.reasons) && summary.reasons.every(reason => typeof reason === 'string')
}

function validHistory(data: PortfolioHistoryResponse) {
  const { from, to, prior_date, points, holdings } = data
  if (typeof data.as_of !== 'string' || !Number.isFinite(Date.parse(data.as_of))
    || !isoDate(from) || !isoDate(to) || !isoDate(prior_date) || prior_date >= from || from > to
    || !Array.isArray(data.coverage_ranges) || !validSummary(data.summary)) return false

  if (!Array.isArray(points) || points[0]?.date !== from || points.at(-1)?.date !== to
    || !points.every((point, index) => record(point) && isoDate(point.date)
      && (index === 0 || point.date > points[index - 1].date) && typeof point.provisional === 'boolean'
      && [point.value, point.net_invested, point.contribution, point.withdrawal].every(nullableAmount))) return false

  return Array.isArray(holdings) && holdings.every(holding => record(holding)
    && typeof holding.account_id === 'string' && typeof holding.name === 'string'
    && typeof holding.archived === 'boolean' && validSummary(holding.summary))
    && new Set(holdings.map(holding => holding.account_id)).size === holdings.length
}

// App-owned, bounded session memory only. A new financial revision never reuses
// history from an older revision, even when the view was hidden during a write.
export function usePortfolioHistory(active:boolean,snapshot:InvestmentSnapshot|null,currency:string,refreshKey:number) {
 const [range,setRange]=useState<PortfolioRange>('1m')
 const [retry,setRetry]=useState(0)
 const cache=useRef(new Map<string,PortfolioHistoryResponse>())
 const [state,setState]=useState<{key:string;data:PortfolioHistoryResponse|null;loading:boolean;error:string|null}|null>(null)
 const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'
 const key=snapshot?`${refreshKey}:${snapshot.sourceRevision}:${snapshot.date}:${currency}:${timezone}:${range}`:''
 const revision=snapshot?.sourceRevision,date=snapshot?.date,asOf=snapshot?.asOf
 const refresh=useCallback(()=>setRetry(n=>n+1),[])
 useEffect(()=>{
  cache.current.clear()
 },[refreshKey])
 useEffect(()=>{
  if(!active||!key||revision===undefined||!date)return
  const controller=new AbortController(),saved=cache.current.get(key)??null
  setState({key,data:saved,loading:true,error:null})
  void (async()=>{
   try {
    const query=new URLSearchParams({range,currency,timezone,to:date,expected_revision:String(revision),max_points:'600'})
    const response=await apiFetch(`${API_BASE_URL}/investment-history?${query}`,{throwOnError:true,signal:controller.signal})
    const data=await response.json() as PortfolioHistoryResponse
    if(data.source_revision!==revision||data.currency!==currency||data.range!==range||data.timezone!==timezone||data.to!==date
      ||!validHistory(data))throw new Error('Invalid portfolio history response')
    if(controller.signal.aborted)return
    cache.current.delete(key);cache.current.set(key,data)
    while(cache.current.size>12)cache.current.delete(cache.current.keys().next().value!)
    setState({key,data,loading:false,error:null})
   } catch (cause) {
    const error=cause instanceof ApiRequestError&&cause.status===422?cause.message:cause instanceof ApiRequestError&&cause.status===409?'Investment records changed. Use Refresh prices to reload the portfolio.':'Try again or choose another range.'
    if(!controller.signal.aborted)setState({key,data:saved,loading:false,error})
   }
  })()
  return ()=>controller.abort()
 },[active,key,revision,date,asOf,range,currency,timezone,retry])
 const current=state?.key===key?state:null
 return {range,setRange,data:current?.data??cache.current.get(key)??null,
  loading:active&&(current?.loading??!!key),error:!!current?.error,errorMessage:current?.error??null,refresh}
}
