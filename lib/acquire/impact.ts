/**
 * "Impact": a store's Pre-Owned results since DealerACQ started buying for it, against a
 * comparison period. Pure, so it is tested without a database (impact.test.ts).
 *
 * - Each store starts on its own DealerACQ start date (stores.acquire_start_date, set by
 *   platform staff). Stores without one are left out, so they don't water down the result.
 * - Since: the store's start date through today.
 * - Compared with, by default, the same days one year earlier ("last_year"), because the
 *   seasons match. Or the same number of days just before the start ("before"). Last year is
 *   only offered when every store has deals back that far.
 * - Several stores: each is split at its own date, then added up. Cars and gross a month add
 *   each store's monthly rate; averages pool the deals.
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

export type ImpactStore = { id: string; name: string; start: string | null };

export type ImpactCompare = "last_year" | "before";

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
  /** Not a whole month: today's month, or a first month the chart starts partway into. */
  partial: boolean;
  /** Month DealerACQ started in (the earliest store). */
  isStart: boolean;
};

export type ImpactWindow = { from: string; to: string; days: number; stats: ImpactStats };

export type Impact = {
  /** Earliest start date among the included stores. */
  start: string;
  /** Every included store started the same day. */
  sameStart: boolean;
  today: string;
  sinceDays: number;
  compare: ImpactCompare;
  lastYearAvailable: boolean;
  included: ImpactStore[];
  /** Selected stores left out: no start date yet, or one in the future. */
  excluded: ImpactStore[];
  before: ImpactWindow;
  since: ImpactWindow;
  /** Since DealerACQ started: its cars vs everything else on the Pre-Owned side. */
  acquire: ImpactStats;
  others: ImpactStats;
  bySource: ImpactSourceRow[];
  months: ImpactMonth[];
};

export const ACQUIRE_SOURCE_LABEL = "DealerACQ";
const DAYS_PER_MONTH = 30.4;
/** Last year counts as available if a store's deals start within this many days of it. */
const LAST_YEAR_GRACE_DAYS = 7;

export function dayNum(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function isoOf(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

/** The same calendar day one year earlier (Feb 29 becomes Feb 28). */
export function yearEarlier(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const last = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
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

/** Stats over several stores' windows: monthly rates add up, averages pool the deals. */
export function statsForParts(parts: { deals: ImpactDeal[]; days: number }[]): ImpactStats {
  const all = parts.flatMap((p) => p.deals);
  let perMonth: number | null = null;
  let grossPerMonth: number | null = null;
  for (const p of parts) {
    if (p.days <= 0) continue;
    const months = p.days / DAYS_PER_MONTH;
    const gross = p.deals.reduce((a, d) => a + (d.front_profit ?? 0) + (d.back_profit ?? 0), 0);
    perMonth = (perMonth ?? 0) + p.deals.length / months;
    grossPerMonth = (grossPerMonth ?? 0) + gross / months;
  }
  const front = all.map((d) => d.front_profit ?? 0);
  const back = all.map((d) => d.back_profit ?? 0);
  const ages = all.map((d) => d.age).filter((a): a is number => a != null && Number.isFinite(a));
  const n = all.length;
  const gross = front.reduce((a, b) => a + b, 0) + back.reduce((a, b) => a + b, 0);
  return {
    sold: n,
    perMonth,
    avgFront: avg(front),
    avgBack: avg(back),
    avgTotal: n ? gross / n : null,
    grossPerMonth,
    avgDays: avg(ages),
    over60Pct: ages.length ? (ages.filter((a) => a > 60).length / ages.length) * 100 : null,
    tradePct: n ? (all.filter((d) => d.hasTrade).length / n) * 100 : null,
  };
}

export function statsFor(deals: ImpactDeal[], days: number): ImpactStats {
  return statsForParts([{ deals, days }]);
}

/** Where a purchase retails: the receiving store for an internal transfer, else the buying store. */
function retailStore(p: ImpactPurchase): string | null {
  return p.exit_strategy === "internal_transfer" && p.retail_store_id ? p.retail_store_id : p.store_id;
}

type StoreWindows = {
  store: ImpactStore;
  startN: number;
  sinceDays: number;
  lastYear: { fromN: number; toN: number };
  before: { fromN: number; toN: number };
  lastYearOk: boolean;
};

export function computeImpact(opts: {
  deals: ImpactDeal[];
  purchases: ImpactPurchase[];
  /** The selected stores, each with its DealerACQ start date (or null). */
  stores: ImpactStore[];
  today: string;
  /** Preferred comparison; falls back to "before" when last year isn't available. */
  compare?: ImpactCompare;
}): Impact | null {
  const todayN = dayNum(opts.today);
  const included = opts.stores.filter((s) => s.start && dayNum(s.start) <= todayN);
  const excluded = opts.stores.filter((s) => !included.includes(s));
  if (!included.length) return null;

  const ids = new Set(included.map((s) => s.id));
  const deals = opts.deals.filter((d) => ids.has(d.store_id) && dayNum(d.sale_date) <= todayN);
  const earliestByStore = new Map<string, number>();
  for (const d of deals) {
    const n = dayNum(d.sale_date);
    const cur = earliestByStore.get(d.store_id);
    if (cur == null || n < cur) earliestByStore.set(d.store_id, n);
  }

  const windows: StoreWindows[] = included.map((store) => {
    const startN = dayNum(store.start!);
    const sinceDays = todayN - startN + 1;
    const earliest = earliestByStore.get(store.id) ?? startN;
    const lyFrom = dayNum(yearEarlier(store.start!));
    const lyTo = dayNum(yearEarlier(opts.today));
    return {
      store,
      startN,
      sinceDays,
      lastYear: { fromN: lyFrom, toN: lyTo },
      before: { fromN: Math.max(startN - sinceDays, earliest), toN: startN - 1 },
      lastYearOk: earliest <= lyFrom + LAST_YEAR_GRACE_DAYS,
    };
  });

  const lastYearAvailable = windows.every((w) => w.lastYearOk);
  const compare: ImpactCompare =
    (opts.compare ?? "last_year") === "last_year" && lastYearAvailable ? "last_year" : "before";

  const acqStock = new Set<string>();
  for (const p of opts.purchases) {
    const stk = normStk(p.stock_number);
    if (!stk) continue;
    for (const s of [p.store_id, retailStore(p)]) if (s && ids.has(s)) acqStock.add(`${s}|${stk}`);
  }
  const isAcq = (d: ImpactDeal) =>
    acqStock.has(`${d.store_id}|${normStk(d.stock_number)}`) || isAcquireSourceName(d.acquisition_source);

  const byStore = new Map<string, ImpactDeal[]>();
  for (const d of deals) byStore.set(d.store_id, [...(byStore.get(d.store_id) ?? []), d]);
  const inRange = (rows: ImpactDeal[], fromN: number, toN: number) =>
    rows.filter((d) => {
      const n = dayNum(d.sale_date);
      return n >= fromN && n <= toN;
    });

  const sinceParts = windows.map((w) => ({
    deals: inRange(byStore.get(w.store.id) ?? [], w.startN, todayN),
    days: w.sinceDays,
  }));
  const beforeParts = windows.map((w) => {
    const r = compare === "last_year" ? w.lastYear : w.before;
    return { deals: inRange(byStore.get(w.store.id) ?? [], r.fromN, r.toN), days: Math.max(0, r.toN - r.fromN + 1) };
  });
  const sinceAll = sinceParts.flatMap((p) => p.deals);
  const split = (keep: (d: ImpactDeal) => boolean) =>
    sinceParts.map((p) => ({ deals: p.deals.filter(keep), days: p.days }));

  const groups = new Map<string, (d: ImpactDeal) => boolean>();
  for (const d of sinceAll) {
    const key = isAcq(d) ? ACQUIRE_SOURCE_LABEL : d.acquisition_source?.trim() || "No source";
    if (!groups.has(key)) {
      groups.set(key, (x) =>
        key === ACQUIRE_SOURCE_LABEL ? isAcq(x) : !isAcq(x) && (x.acquisition_source?.trim() || "No source") === key
      );
    }
  }
  const bySource: ImpactSourceRow[] = [...groups]
    .map(([source, keep]) => ({ source, isAcquire: source === ACQUIRE_SOURCE_LABEL, ...statsForParts(split(keep)) }))
    .sort((a, b) => (b.avgTotal ?? -Infinity) - (a.avgTotal ?? -Infinity));

  const start = isoOf(Math.min(...windows.map((w) => w.startN)));
  const ranges = windows.map((w) => (compare === "last_year" ? w.lastYear : w.before));
  const beforeFromN = Math.min(...ranges.map((r) => r.fromN));
  const beforeToN = Math.max(...ranges.map((r) => r.toN));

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

  const sinceDays = todayN - dayNum(start) + 1;
  return {
    start,
    sameStart: windows.every((w) => w.startN === windows[0].startN),
    today: opts.today,
    sinceDays,
    compare,
    lastYearAvailable,
    included,
    excluded,
    before: {
      from: isoOf(beforeFromN),
      to: isoOf(beforeToN),
      days: Math.max(...beforeParts.map((p) => p.days)),
      stats: statsForParts(beforeParts),
    },
    since: { from: start, to: opts.today, days: sinceDays, stats: statsForParts(sinceParts) },
    acquire: statsForParts(split(isAcq)),
    others: statsForParts(split((d) => !isAcq(d))),
    bySource,
    months,
  };
}

function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

/**
 * How far back the page loads deals: far enough for both comparisons (a year before the
 * earliest start, or as many days before it as it has been running), at most 800 days.
 */
export function impactLoadFrom(starts: string[], today: string): string | null {
  const todayN = dayNum(today);
  const ns = starts.map(dayNum).filter((n) => n <= todayN);
  if (!ns.length) return null;
  const first = Math.min(...ns);
  const span = todayN - first + 1;
  const from = Math.min(dayNum(yearEarlier(isoOf(first))), first - span);
  return isoOf(Math.max(from, todayN - 800));
}

export type ImpactGaps = {
  /** DealerACQ purchases at the included stores with no purchase date. */
  missingPurchaseDate: number;
  /** Included stores with no purchase entered in the last 21 days. */
  quietStores: { name: string; lastPurchase: string | null }[];
};

/** Things that make the Impact numbers less trustworthy, to fix before showing a dealer. */
export function impactGaps(opts: {
  purchases: ImpactPurchase[];
  stores: ImpactStore[];
  today: string;
  quietDays?: number;
}): ImpactGaps {
  const todayN = dayNum(opts.today);
  const included = opts.stores.filter((s) => s.start && dayNum(s.start) <= todayN);
  const ids = new Set(included.map((s) => s.id));
  const atStore = (p: ImpactPurchase, id: string) => p.store_id === id || retailStore(p) === id;
  const mine = opts.purchases.filter((p) => [...ids].some((id) => atStore(p, id)));
  const quiet = opts.quietDays ?? 21;
  return {
    missingPurchaseDate: mine.filter((p) => !p.purchase_date).length,
    quietStores: included
      .map((s) => {
        const dates = mine
          .filter((p) => atStore(p, s.id) && p.purchase_date)
          .map((p) => p.purchase_date!.slice(0, 10))
          .sort();
        return { name: s.name, lastPurchase: dates.at(-1) ?? null };
      })
      .filter((s) => !s.lastPurchase || todayN - dayNum(s.lastPurchase) > quiet),
  };
}
