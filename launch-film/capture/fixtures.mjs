// An invented June ledger. Prices and exchange rates are story values,
// not observations, forecasts or API exports. Every date is local to this shoot.
import assert from "node:assert/strict";
export const date = "2026-06-17";
export const asOf = date + "T14:30:00Z";
const day = (offset) =>
  new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
const rates = { EUR: 1, USD: 1.1, HUF: 390 };
const round = (n) => Math.round(n * 100) / 100;
const sum = (numbers) => round(numbers.reduce((a, b) => a + b, 0));

const cash = [
  ["Everyday", "EUR", 3240],
  ["Savings", "EUR", 7800],
  ["Travel", "USD", 1980],
].map(([name, currency, balance]) => ({
  id: name,
  name,
  type: "cash",
  currency,
  balance,
}));
const cashValue = sum(cash.map((a) => a.balance / rates[a.currency]));

const categories = [
  ["Salary", "💼"],
  ["Freelance", "💻"],
  ["Housing", "🏠"],
  ["Groceries", "🥑"],
  ["Transport", "🚇"],
  ["Dining", "🍜"],
  ["Shopping", "🛍️"],
  ["Internet", "🌐"],
  ["Utilities", "⚡"],
  ["Fitness", "🏋️"],
].map(([name, icon], i) => ({
  id: name,
  name,
  icon,
  type: i < 2 ? "income" : "expense",
}));
const ledger = [
  [17, "Juniper Market", "Groceries", -68.5],
  [17, "Local rail pass", "Transport", -84],
  [16, "Design project", "Freelance", 600],
  [16, "Sora Kitchen", "Dining", -42.5],
  [15, "Sunday Books", "Shopping", -26],
  [14, "Farmers' market", "Groceries", -87.5],
  [13, "City bikes", "Transport", -18],
  [11, "Dinner with friends", "Dining", -96.5],
  [10, "Train tickets", "Transport", -108],
  [9, "New running shoes", "Shopping", -142],
  [8, "West End Market", "Groceries", -125],
  [5, "Neighbourhood brunch", "Dining", -50],
  [4, "Local grocer", "Groceries", -112],
  [2, "Apartment rent", "Housing", -1200],
  [1, "Monthly salary", "Salary", 4200],
  [18, "Internet", "Internet", -40],
  [21, "Electricity", "Utilities", -96],
  [23, "Gym", "Fitness", -49],
].map(([d, description, category_id, amount], i) => ({
  id: "p" + i,
  description,
  category_id,
  amount,
  account_id: "Everyday",
  date: day(d - 17),
  status: d > 17 ? "pending" : "posted",
  pending_kind: d > 17 ? "upcoming" : null,
}));
const transactions = ledger.filter((t) => t.status === "posted");
// Separate previous-month entries for the Analytics comparison.
const may = transactions.map((tx, i) => ({
  ...tx,
  id: "may-" + i,
  date: tx.date.replace("-06-", "-05-"),
  amount:
    tx.category_id === "Freelance"
      ? 350
      : tx.category_id === "Shopping"
        ? tx.amount - 41
        : tx.amount,
}));
const pending = ledger.filter((t) => t.status === "pending");
assert.equal(
  sum(transactions.filter((t) => t.amount < 0).map((t) => t.amount)),
  -2160,
);
assert.equal(
  sum(transactions.filter((t) => t.amount > 0).map((t) => t.amount)),
  4800,
);
assert.equal(cashValue, 12840);
assert.equal(sum(pending.map((t) => t.amount)) + cashValue, 12655);

// The 33 portfolio marks run May 16 (the opening close) through June 17.
// All holdings predate the range, so value changes here are gains.
const prices = [
  ["VWCE.DE", "Vanguard FTSE All-World", "etf", 120, "EUR", 142, 15240, 0.9],
  ["NVDA", "NVIDIA", "stock", 40, "USD", 165, 5200, 1.65],
  ["BTC-USD", "Bitcoin", "crypto", 0.05, "USD", 101200, 4000, 440],
  ["AAPL", "Apple", "stock", 10, "USD", 220, 1960, -0.88],
];
const assets = prices.map(
  ([symbol, name, asset_type, balance, quote_currency]) => ({
    id: symbol,
    name,
    symbol,
    asset_type,
    balance,
    quote_currency,
    type: "investment",
    currency: asset_type === "crypto" ? "BTC" : "SHARE",
    pricing_method: "market",
    provider: "yahoo",
    holding_position: { quantity: balance, history_status: "reconciled" },
  }),
);
const quotes = Object.fromEntries(
  prices.map(([symbol, , , , currency, price, , change]) => [
    symbol,
    {
      symbol,
      currency,
      price,
      regularMarketPrice: price,
      status: "ok",
      as_of: asOf,
      change,
      change_percent: (change / (price - change)) * 100,
    },
  ]),
);
const holdingsEUR = prices.map(([, , , n, c, p]) => round((n * p) / rates[c]));
const total = sum(holdingsEUR);
const netInvested = sum(prices.map(([, , , , , , basis]) => basis));
const today = sum(
  prices.map(([, , , n, c, , , change]) => (n * change) / rates[c]),
);
assert.equal(total, 29640);
assert.equal(netInvested, 26400);
assert.equal(cashValue + total, 42480);
const marks = [
  27770,
  27815,
  28148,
  28023,
  28210,
  28030,
  27722,
  27770,
  27703,
  27673,
  28142,
  28406,
  28240,
  28560,
  28642,
  28604,
  28861,
  28740,
  28454,
  28613,
  28410,
  28488,
  28431,
  28885,
  29160,
  28980,
  28874,
  29242,
  29285,
  29220,
  29564,
  total - today,
  total,
];
const trends = Object.fromEntries(
  prices.map(([symbol, , , , currency, price, , change], i) => [
    symbol,
    {
      currency,
      kind: "unit_price",
      method: "linear",
      status: "ok",
      points: marks.slice(-30).map((mark, j) => ({
        date: day(j - 29),
        as_of: day(j - 29),
        provisional: j === 29,
        value:
          j === 29
            ? price
            : j === 28
              ? price - change
              : round(
                  price * (mark / total + Math.sin(2 * i + 0.69 * j) * 0.012),
                ),
      })),
    },
  ]),
);
function metrics(currency) {
  const scale = rates[currency];
  const holdings = prices.map(
    ([account_id, , , quantity, native_currency, price, basis], i) => {
      const ledger = (multiplier) => ({
        remaining_basis: round(basis * multiplier),
        net_invested: round(basis * multiplier),
        unrealized_gain: round((holdingsEUR[i] - basis) * multiplier),
        realized_gain: 0,
        total_gain: round((holdingsEUR[i] - basis) * multiplier),
        average_cost: (basis * multiplier) / quantity,
      });
      return {
        account_id,
        currency,
        native_currency,
        quantity,
        native_value: price * quantity,
        value: round(holdingsEUR[i] * scale),
        ...ledger(scale),
        native: ledger(rates[native_currency]),
        unrealized_gain_percent: (holdingsEUR[i] / basis - 1) * 100,
        allocation_percent: (holdingsEUR[i] / total) * 100,
        coverage: { value: [], cost: [], native_cost: [] },
      };
    },
  );
  return {
    currency,
    holdings,
    total_value: round(total * scale),
    total_invested: round(netInvested * scale),
    total_gain: round((total - netInvested) * scale),
    market_today: {
      gain: round(today * scale),
      estimated_return_percent: (today / (total - today)) * 100,
    },
    valuation_status: "complete",
  };
}
const snapshot = {
  source_revision: 1,
  date,
  as_of: asOf,
  accounts: assets,
  trades: [],
  quotes,
  by_currency: Object.fromEntries(
    Object.keys(rates).map((c) => [c, metrics(c)]),
  ),
  current_fx: { base: "EUR", rates },
  overview: { trends },
};
function history(query) {
  const { currency, timezone, range } = Object.fromEntries(query);
  assert.equal(range, "1m");
  const scale = (n) => round(n * rates[currency]);
  const points = marks.map((v, i) => ({
    date: day(i - 32),
    value: scale(v),
    net_invested: scale(netInvested),
    withdrawal: 0,
    contribution: 0,
    provisional: i === 32,
    coverage: "complete",
    event: false,
  }));
  return {
    source_revision: 1,
    as_of: asOf,
    currency,
    timezone,
    range,
    to: date,
    from: day(-31),
    prior_date: day(-32),
    opening: points[0],
    points: points.slice(1),
    coverage_ranges: [],
    holdings: [],
    summary: {
      status: "complete",
      reasons: [],
      start_value: scale(marks[0]),
      end_value: scale(total),
      contribution: 0,
      withdrawal: 0,
      gain: scale(total - marks[0]),
      estimated_return_percent: (total / marks[0] - 1) * 100,
    },
  };
}

export function responseFor(url) {
  switch (url.pathname) {
    case "/settings/navigation":
      return { visible_menus: {}, updated_at: 1 };
    case "/accounts":
      return [...cash, ...assets];
    case "/categories":
      return categories;
    case "/dashboard/net-worth":
      return { net_worth: cashValue, missing_currencies: [] };
    case "/transactions/history":
      return {
        transactions: url.searchParams.has("startDate")
          ? transactions
          : [...transactions, ...may],
        investments: [],
        revision: 1,
        nextCursor: null,
      };
    case "/transactions/upcoming":
      return pending;
    case "/v6/latest/EUR":
      return { rates };
    case "/market/quote":
      return quotes[url.searchParams.get("symbol")];
    case "/investment-metrics":
      return snapshot;
    case "/investment-history":
      return history(url.searchParams);
    case "/financial-outlook/latest":
      return { snapshot: null };
    case "/financial-outlook-snapshots":
      return { snapshots: [], next_cursor: null };
    default:
      throw new Error("Unrecognised capture request: " + url.pathname);
  }
}
