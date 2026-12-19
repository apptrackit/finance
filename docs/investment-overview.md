# Investment overview

The Investments overview includes all active holdings, independently of net-worth exclusions. Select HUF, USD or EUR to change the reporting currency for current values, gains, allocation and portfolio history. Search, category, pricing currency and sort controls affect only the holdings list. The chart, summaries and allocation keep their full scope. Historical portfolio reconstruction also includes sold and archived holdings, as documented in [portfolio history](investment-history.md).

## Reads and native trends

The client requests `GET /investment-metrics?overview=1`. The optional flag accepts `0` or `1`; ordinary metric reads, trade previews and MCP reads retain their existing response shape. Overview reads add `overview.trends`, keyed by account ID, inside the same revision-guarded financial snapshot. D1 reads at most 100 active holdings, 10,000 trades and 20,000 manual observations, failing rather than silently truncating.

Each trend contains 30 calendar dates, a native currency, `unit_price` or `total_value`, `linear` or `step`, a source status, and dated observations with explicit null gaps and source dates. Market trends reuse normalized daily history fetched once per distinct symbol with bounded concurrency and the existing provider cache. Known weekend/session carry follows the market-data contract; missing weekday prices stay gaps. A quote-currency mismatch withholds the trend. Manual trends carry the last dated total/per-unit appraisal forward only after its effective date; zero is a valid appraisal. They do not multiply historical prices by current quantities or interpolate new appraisals. No per-row browser requests are added.

The history chart remains a separate bounded request for the selected calendar range. Source or financial-revision conflicts never publish a partial replacement. The header reports the snapshot read time; rows retain the actual price/appraisal timestamp and distinguish stale prices and last closes.

## Values and coverage

Values, cash invested, gains, Today and allocation weights come from the shared accounting and FX contracts. Native market unit prices retain small-coin precision and the provider's actual quote currency. Missing conversion rates never become rate 1 or raw foreign totals. Incomplete allocation withholds weights and the ring. Currency allocation groups holdings by quote or appraisal currency. It does not measure geographical exposure.

Total gain is the known lifetime realized plus unrealized amount. The summary shows **Gain on net invested** as total gain / net invested × 100 only when both amounts are finite and net invested is positive; otherwise it omits the percentage. This simple ratio does not account for cash-flow timing, and withdrawals can make it less useful. It is distinct from Estimated return; the UI does not attach a selected-range percentage to a lifetime gain. The history chart reports its own covered range gain and daily-linked estimate. Today includes eligible market holdings and shows how many holdings it covers when some are excluded. Examples of exclusions include manual appraisals and stale quotes. See [metrics](investment-metrics.md) and [market inputs](investment-market-data.md).

## Understanding a period

Select **What changed** in Portfolio value to review the selected dates in the current reporting currency. The opening value is the close before the first date. Purchases increase the value invested, sale proceeds reduce it, and range gain accounts for performance. The closing value comes from that history snapshot. Dividends are excluded.

The preview shows the largest known movements. The full breakdown ranks holdings by the size of their gain or loss in money, with losses to the left of zero and gains to the right. Expand any row for its purchases, sale proceeds, opening and closing values, gain and estimated return. Active holdings link to the detail panel. Archived positions remain readable even when the portfolio has no active accounts.

The breakdown uses the Worker’s portfolio and individual holding summaries from the same history response. The Worker calculates those summaries before sampling daily points. Unknown amounts stay unavailable, and a known gain can coexist with an unavailable daily-linked return. The client never adds up just the visible rows or fills in a missing result.

The **Trade days** control marks dates with purchase or sale cash flows on the curve. Inspect a date with touch, pointer or arrow keys to see both flows separately, including sales and purchases on the same day. A missing portfolio value leaves a gap. The chart header updates in place, keeping the plot clear. It shows lifetime gain through that date (`value − net_invested`) when both inputs are known and finite. Its gain percentage requires positive net invested. All chart dates preserve the reporting calendar day.

## Layout and interaction

Total gain leads the summary strip above Net invested and Today on phones. Portfolio history and the allocation ring share a row in wide containers and stack on smaller screens. The loading skeleton follows the same arrangement. The holdings table becomes a list of cards with a sort selector on phones. Unit positions include the stored quantity. A manually valued total asset shows an appraisal instead.

Select a holding in Allocation to open its details. Selecting a type or pricing currency clears the local search, sets the corresponding list filter and moves focus to Holdings. For example, choose EUR under Currency to find euro-priced positions while keeping portfolio values in HUF. Remove the pricing currency filter in Holdings to restore the full set of currencies. Search matches names and tickers within the applied filters. Escape clears the text.

Category, pricing currency, sort, allocation mode and reporting currency survive route changes in App-owned session memory. Search text stays local to the page. Financial snapshots never go into browser storage. Superseded and hidden reads are aborted. Return visits revalidate the last complete snapshot. A failed refresh retains matching data with a retry action.

Privacy hides financial values, quantities, percentages, the ring, trends, chart inspection and the entire period breakdown. The overview lists holdings and allocation alphabetically while masked, then restores the selected sort when values are visible. Themes use the app's color tokens and animations respect reduced motion.

Known quotes marked stale by the API but no more than one hour old display a neutral “Delayed price” with age and original source time in holdings/details. They do not create stale-price Needs attention. Older, future/invalid/undated observations and unavailable prices retain existing warnings. This is presentation only: the server’s strict quote freshness, Today exclusions, daily-move suppression and source gaps are unchanged.

Needs attention collects missing conversion/value, genuinely stale price/appraisal and incomplete opening/cost history. Recovery actions retry the overview, open the saved manual-value editor or open the holding in Accounts. With no investment account, setup links open Accounts rather than an empty trade selector. Record trade opens the [dedicated direct-cash editor](investment-detail.md) with eligible cash/holding accounts selected; it does not invent units, execution prices, fees or settlement amounts. Holding details, native execution markers and version-protected pair editing are documented there. This overview adds no schema migration and no new investment write path.

Reporting selection supports HUF, USD and EUR in session memory. The client requests all three ledgers atomically for overview and trade previews; a missing ledger rejects the new snapshot. Portfolio history is requested and cached separately by the selected currency. Acquisition-date cash FX and current valuation FX remain distinct, and instrument prices keep their native quote currency.

The Unrealized gain column pairs current unrealized gain with `unrealized_gain_percent` (gain / remaining basis). It excludes realized gains and dividends, stays unavailable for missing/zero basis, and sorts by that displayed gain. Portfolio Total gain retains lifetime realized plus unrealized semantics. Trailing detail buttons are keyboard/touch accessible. Native 30-day sparklines compare known range endpoints, with neutral stale/flat/missing-boundary signals and preserved gaps. A closed-market quote may verify the last available source-day endpoint without filling the current-day gap; privacy hides the trend. Price observations use compact local source times with exact timestamps retained in the time element and full-date tooltip.
