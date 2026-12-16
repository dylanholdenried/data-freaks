/**
 * "Impact": Pre-Owned results since a dealer started buying with DealerACQ (Acquire), against the
 * same number of days just before. Pure, so it is tested without a database (impact.test.ts).
 *
 * - Start: the first Acquire purchase at the stores in view.
 * - Since: start through today. Before: the same number of days ending the day before start
 *   (shorter if the store's deal history doesn't reach back that far).
 * - A sold car counts as a DealerACQ car when its stock number matches one of the store's
 *   Acquire purchases, or its acquisition source names DealerACQ / Acquire.
 */

export type ImpactDeal = {
  id: string;
  store_id: string;
  sale_date: string;
  stock_number: string | null;
  acquisition_source: string | null;
  front_profit: number | null;
  back_profit: number | null;
  age: number | null;
  hasTrade: boolean;
};

export type ImpactPurchase = {
  store_id: string | null;
  retail_store_id: string | null;
  exit_strategy: string | null;
  stock_number: string | null;
  purchase_date: string | null;
  created_at: string;
};

export type ImpactStats = {
  sold: number;
  /** Cars sold per 30.4-day month. */
  perMonth: number | null;
  avgFront: number | null;
  avgBack: number | null;
  avgTotal: number | null;
  /** Front + back per 30.4-day month. */
  grossPerMonth: number | null;
  avgDays: number | null;
  /** Share of cars that took more than 60 days to sell. */
  over60Pct: number | null;
  tradePct: number | null;
};

export type ImpactSourceRow = ImpactStats & { source: string; isAcquire: boolean };

export type ImpactMonth = {
  /** YYYY-MM */
  month: string;
  acquire: number;
  other: number;
  /** Not a whole month: today's month, or a first month the window starts partway into. */
  partial: boolean;
  /** Month DealerACQ started in. */
  isStart: boolean;
};

export type Impact = {
  start: string;
  today: string;
  sinceDays: number;
  before: { from: string; to: string; days: number; stats: ImpactStats };
  since: { from: string; to: string; days: number; stats: ImpactStats };
  /** Since DealerACQ started: its cars vs everything else on the Pre-Owned side. */
  acquire: ImpactStats;
  others: ImpactStats;
  bySource: ImpactSourceRow[];
  months: ImpactMonth[];
};

export const ACQUIRE_SOURCE_LABEL = "DealerACQ";
const DAYS_PER_MONTH = 30.4;

function dayNum(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function isoOf(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

function normStk(stk: string | null | undefined): string {
  return (stk ?? "").trim().toUpperCase();
}

function avg(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function isAcquireSourceName(name: string | null | undefined): boolean {
  return /dealer\s*acq|acquire/i.test(name ?? "");
}

export function statsFor(deals: ImpactDeal[], days: number): ImpactStats {
  const months = days > 0 ? days / DAYS_PER_MONTH : 0;
  const front = deals.map((d) => d.front_profit ?? 0);
  const back = deals.map((d) => d.back_profit ?? 0);
  const ages = deals.map((d) => d.age).filter((a): a is number => a != null && Number.isFinite(a));
  const gross = front.reduce((a, b) => a + b, 0) + back.reduce((a, b) => a + b, 0);
  const n = deals.length;
  return {
    sold: n,
    perMonth: months > 0 ? n / months : null,
    avgFront: avg(front),
    avgBack: avg(back),
    avgTotal: n ? gross / n : null,
    grossPerMonth: months > 0 ? gross / months : null,
    avgDays: avg(ages),
    over60Pct: ages.length ? (ages.filter((a) => a > 60).length / ages.length) * 100 : null,
    tradePct: n ? (deals.filter((d) => d.hasTrade).length / n) * 100 : null,
  };
}

/** Where a purchase retails: the receiving store for an internal transfer, else the buying store. */
function retailStore(p: ImpactPurchase): string | null {
  return p.exit_strategy === "internal_transfer" && p.retail_store_id ? p.retail_store_id : p.store_id;
}

export function computeImpact(opts: {
  deals: ImpactDeal[];
  purchases: ImpactPurchase[];
  storeIds: string[];
  today: string;
}): Impact | null {
  const stores = new Set(opts.storeIds);
  const purchases = opts.purchases.filter((p) => {
    const s = retailStore(p);
    return (s != null && stores.has(s)) || (p.store_id != null && stores.has(p.store_id));
  });
  const starts = purchases
    .map((p) => (p.purchase_date ?? p.created_at).slice(0, 10))
    .filter((d) => d <= opts.today)
    .sort();
  if (!starts.length) return null;
  const start = starts[0];
  const todayN = dayNum(opts.today);
  const startN = dayNum(start);
  const sinceDays = todayN - startN + 1;

  const acqStock = new Set<string>();
  for (const p of purchases) {
    const stk = normStk(p.stock_number);
    if (!stk) continue;
    for (const s of [p.store_id, retailStore(p)]) if (s) acqStock.add(`${s}|${stk}`);
  }
  const isAcq = (d: ImpactDeal) =>
    acqStock.has(`${d.store_id}|${normStk(d.stock_number)}`) || isAcquireSourceName(d.acquisition_source);

  const deals = opts.deals.filter((d) => stores.has(d.store_id) && d.sale_date.slice(0, 10) <= opts.today);
  const earliest = deals.reduce<number | null>((m, d) => {
    const n = dayNum(d.sale_date);
    return m == null || n < m ? n : m;
  }, null);
  const beforeFromN = Math.max(startN - sinceDays, earliest ?? startN);
  const beforeDays = Math.max(0, startN - beforeFromN);

  const before = deals.filter((d) => {
    const n = dayNum(d.sale_date);
    return n >= beforeFromN && n < startN;
  });
  const since = deals.filter((d) => dayNum(d.sale_date) >= startN);
  const acqSince = since.filter(isAcq);
  const otherSince = since.filter((d) => !isAcq(d));

  const groups = new Map<string, ImpactDeal[]>();
  for (const d of since) {
    const key = isAcq(d) ? ACQUIRE_SOURCE_LABEL : d.acquisition_source?.trim() || "No source";
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const bySource: ImpactSourceRow[] = [...groups]
    .map(([source, rows]) => ({ source, isAcquire: source === ACQUIRE_SOURCE_LABEL, ...statsFor(rows, sinceDays) }))
    .sort((a, b) => (b.avgTotal ?? -Infinity) - (a.avgTotal ?? -Infinity));

  const months: ImpactMonth[] = [];
  const firstMonth = isoOf(beforeFromN).slice(0, 7);
  const lastMonth = opts.today.slice(0, 7);
  for (let m = firstMonth; m <= lastMonth; m = nextMonth(m)) {
    const inMonth = deals.filter((d) => d.sale_date.startsWith(m) && dayNum(d.sale_date) >= beforeFromN);
    const acquire = inMonth.filter(isAcq).length;
    months.push({
      month: m,
      acquire,
      other: inMonth.length - acquire,
      partial: m === lastMonth || (m === firstMonth && !isoOf(beforeFromN).endsWith("-01")),
      isStart: m === start.slice(0, 7),
    });
  }

  return {
    start,
    today: opts.today,
    sinceDays,
    before: { from: isoOf(beforeFromN), to: isoOf(startN - 1), days: beforeDays, stats: statsFor(before, beforeDays) },
    since: { from: start, to: opts.today, days: sinceDays, stats: statsFor(since, sinceDays) },
    acquire: statsFor(acqSince, sinceDays),
    others: statsFor(otherSince, sinceDays),
    bySource,
    months,
  };
}

function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

/** How far back the page loads deals: enough for a "before" as long as the "since". */
export function impactLoadFrom(firstPurchase: string, today: string): string {
  const span = dayNum(today) - dayNum(firstPurchase) + 1;
  return isoOf(dayNum(firstPurchase) - Math.min(span, 730));
}
