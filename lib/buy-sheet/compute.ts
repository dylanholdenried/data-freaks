/**
 * Buy Sheet math: the cars a store makes money on that it needs more of, next to the
 * cars it has too many of.
 *
 *   score  Profit Center's score engine, on make + model + year band, last 12 months
 *   need   sales per day x days of supply, raised when the store kept running out
 *   have   on the lot now + bought and on the way
 *   buy    need - have, only for cars that score at or above the store's line
 *   over   have - need, when it is 2 or more
 *
 * buildSegments() runs on the server and knows nothing about settings. scoreSegment()
 * is cheap, so the page reruns it as someone moves a slider.
 */

import {
  normalizeWeights,
  scoreBackProfit,
  scoreFrontProfit,
  scoreTradePct,
  scoreTurnBuckets,
} from "@/lib/profit-center/buyBox";
import type { StoreScoreSettings } from "@/lib/score-settings/settings";
import type {
  BuySheetDeal,
  BuySheetIncoming,
  BuySheetSegment,
  BuySheetStoreData,
  BuySheetUnit,
  ScoredSegment,
  ScorePart,
  StoreStatus,
  YearBand,
} from "./types";

export const HISTORY_DAYS = 365;
const STOCK_WINDOW = 180;
/** However rarely a car was in stock, it can at most double the pace. */
const MAX_STOCKOUT_LIFT = 2;
/** One extra car is normal. Only call it overstocked from here. */
const MIN_OVER = 2;
/** Uploads older than this still work but carry a caution. */
export const AGING_UPLOAD_DAYS = 3;
/** Uploads older than this are not safe to buy or sell from. */
export const STALE_UPLOAD_DAYS = 7;
/** A store needs at least this many sales in 90 days for a pace to mean anything. */
const MIN_STORE_SALES_90 = 10;

const DAY_MS = 86_400_000;

/** Whole-day number for a YYYY-MM-DD date. */
export function dayNumber(iso: string): number {
  return Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
}

export function yearBand(year: number | null | undefined): YearBand | null {
  if (!year || !Number.isFinite(year)) return null;
  if (year >= 2024) return 1;
  if (year >= 2021) return 2;
  if (year >= 2017) return 3;
  return 4;
}

/**
 * Long versions of a model that uploads put at the front of the trim: "Grand Cherokee"
 * with trim "L Limited", where the sale was logged as "Grand Cherokee L".
 */
const LONG_VERSIONS: { model: RegExp; trim: RegExp; suffix: string }[] = [
  { model: /^(grand cherokee|grand wagoneer|wagoneer|navigator)$/i, trim: /^l\b/i, suffix: "L" },
  { model: /^yukon$/i, trim: /^xl\b/i, suffix: "XL" },
  { model: /^expedition$/i, trim: /^max\b/i, suffix: "Max" },
  { model: /^escalade$/i, trim: /^esv\b/i, suffix: "ESV" },
];

/**
 * Uploads and sales do not always split a name into model and trim the same way. Left
 * apart, the store would look short on one spelling and overstocked on the other.
 */
export function segmentModelName(model: string, trim?: string | null): string {
  const base = model
    .trim()
    .replace(/^(wrangler)\s+unlimited\b/i, "$1")
    .replace(/^((?:grand )?wagoneer)\s+series\b/i, "$1")
    .replace(/^(envision)\s+avenir$/i, "$1");
  const t = trim?.trim() ?? "";
  const long = LONG_VERSIONS.find((v) => v.model.test(base) && v.trim.test(t));
  return long ? `${base} ${long.suffix}` : base;
}

export function segmentKey(
  make: string | null,
  model: string | null,
  year: number | null,
  trim?: string | null
): { key: string; name: string; band: YearBand } | null {
  const band = yearBand(year);
  const mk = make?.trim();
  const md = model ? segmentModelName(model, trim) : "";
  if (!band || !mk || !md) return null;
  return {
    key: `${mk.toLowerCase()}|${md.toLowerCase()}|${band}`,
    name: `${mk} ${md}`,
    band,
  };
}

function mean(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Middle half of the values (25th to 75th percentile, interpolated). */
export function middleHalf(values: (number | null)[]): [number, number] | null {
  const v = values
    .filter((x): x is number => x != null && Number.isFinite(x) && x > 0)
    .sort((a, b) => a - b);
  if (v.length === 0) return null;
  const at = (p: number) => {
    const i = (v.length - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return v[lo]! + (v[hi]! - v[lo]!) * (i - lo);
  };
  return [at(0.25), at(0.75)];
}

/** Days covered by at least one [from, to] stretch, within the `window` days ending at `end`. */
export function daysCovered(
  stretches: [number, number][],
  end: number,
  window: number
): number {
  const start = end - window + 1;
  const clipped = stretches
    .map(([a, b]): [number, number] => [Math.max(a, start), Math.min(b, end)])
    .filter(([a, b]) => a <= b)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let countedTo = start - 1;
  for (const [a, b] of clipped) {
    const from = Math.max(a, countedTo + 1);
    if (b >= from) {
      total += b - from + 1;
      countedTo = b;
    }
  }
  return total;
}

function topTrims(deals: BuySheetDeal[]): { trim: string; count: number }[] {
  const counts = new Map<string, { trim: string; count: number }>();
  for (const d of deals) {
    const trim = d.trim?.trim();
    if (!trim) continue;
    const k = trim.toLowerCase();
    const hit = counts.get(k);
    if (hit) hit.count++;
    else counts.set(k, { trim, count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.trim.localeCompare(b.trim))
    .slice(0, 3);
}

type SegmentInput = {
  deals: BuySheetDeal[];
  units: BuySheetUnit[];
  incoming: BuySheetIncoming[];
  today: string;
  snapshotDate: string | null;
};

type Group = {
  key: string;
  name: string;
  band: YearBand;
  deals: BuySheetDeal[];
  units: BuySheetUnit[];
  incoming: number;
};

/** Everything known about each kind of car at one store. Pass that store's rows only. */
export function buildSegments(input: SegmentInput): BuySheetSegment[] {
  const now = dayNumber(input.today);
  const snapDay = input.snapshotDate ? dayNumber(input.snapshotDate) : now;

  const deals = input.deals.filter((d) => {
    const ago = now - dayNumber(d.sale_date);
    return ago >= 0 && ago < HISTORY_DAYS;
  });

  // A store with 60 days of history should not have its sales divided by 180.
  const firstSale = deals.reduce((m, d) => Math.min(m, dayNumber(d.sale_date)), now);
  const history = now - firstSale + 1;
  const span = (days: number) => Math.min(days, history);
  const inStockWindow = span(STOCK_WINDOW);

  const groups = new Map<string, Group>();
  const groupFor = (
    make: string | null,
    model: string | null,
    year: number | null,
    trim: string | null
  ) => {
    const id = segmentKey(make, model, year, trim);
    if (!id) return null;
    let g = groups.get(id.key);
    if (!g) {
      g = { ...id, deals: [], units: [], incoming: 0 };
      groups.set(id.key, g);
    }
    return g;
  };
  for (const d of deals) {
    groupFor(d.vehicle_make, d.vehicle_model, d.vehicle_year, d.trim)?.deals.push(d);
  }
  for (const u of input.units) groupFor(u.make, u.model, u.year, u.trim)?.units.push(u);
  for (const p of input.incoming) {
    const g = groupFor(p.make, p.model, p.year, p.trim);
    if (g) g.incoming++;
  }

  return [...groups.values()].map((g) => {
    const soldWithin = (days: number) =>
      g.deals.filter((d) => now - dayNumber(d.sale_date) < days).length;
    const sold30 = soldWithin(30);
    const sold90 = soldWithin(90);
    const sold180 = soldWithin(180);

    const onLot: [number, number][] = g.units.map((u) => [
      snapDay - Math.max(0, u.age ?? 0),
      now,
    ]);
    for (const d of g.deals) {
      if (d.age == null) continue;
      const sold = dayNumber(d.sale_date);
      onLot.push([sold - Math.max(0, d.age), sold]);
    }

    return {
      key: g.key,
      name: g.name,
      band: g.band,
      sold365: g.deals.length,
      sold180,
      sold90,
      sold30,
      avgFront: mean(g.deals.map((d) => d.front_profit)),
      avgBack: mean(g.deals.map((d) => d.back_profit)),
      avgTotal: mean(
        g.deals.map((d) =>
          d.front_profit != null && d.back_profit != null
            ? d.front_profit + d.back_profit
            : null
        )
      ),
      avgAge: mean(g.deals.map((d) => d.age)),
      tradePct: g.deals.length
        ? (g.deals.filter((d) => d.hasTrade).length / g.deals.length) * 100
        : null,
      rate: (sold30 / span(30) + sold90 / span(90) + sold180 / span(180)) / 3,
      inStockDays: daysCovered(onLot, now, inStockWindow),
      inStockWindow,
      incoming: g.incoming,
      priceRange: middleHalf(g.deals.map((d) => d.sale_price)),
      milesRange: middleHalf(g.deals.map((d) => d.odometer)),
      topTrims: topTrims(g.deals),
      units: g.units
        .map(({ stk, year, trim, age, odometer, price }) => ({
          stk,
          year,
          trim,
          age,
          odometer,
          price,
        }))
        .sort((a, b) => (b.age ?? -1) - (a.age ?? -1)),
    };
  });
}

/** Whether a store's data is good enough to recommend from. */
export function storeStatus(
  snapshotDate: string | null,
  sold90: number,
  today: string
): StoreStatus {
  if (!snapshotDate) return { kind: "no_upload" };
  const daysOld = dayNumber(today) - dayNumber(snapshotDate);
  if (daysOld > STALE_UPLOAD_DAYS) return { kind: "stale", daysOld };
  if (sold90 < MIN_STORE_SALES_90) return { kind: "no_history" };
  if (daysOld > AGING_UPLOAD_DAYS) return { kind: "aging", daysOld };
  return { kind: "ok" };
}

export function canRecommend(status: StoreStatus): boolean {
  return status.kind === "ok" || status.kind === "aging";
}

/** Half rounds up, ignoring floating-point dust just below it. */
function roundCars(n: number): number {
  return Math.round(n + 1e-9);
}

export function scoreSegment(
  g: BuySheetSegment,
  settings: StoreScoreSettings
): ScoredSegment {
  const w = normalizeWeights({ ...settings, listSize: 1 });
  // Same stand-ins for missing numbers as scoreBuyBox(), so both pages agree.
  const parts: ScorePart[] = [
    {
      label: "Front gross",
      score: scoreFrontProfit(g.avgFront ?? 0),
      weight: w.weightFront,
      kind: "money",
      value: g.avgFront,
    },
    {
      label: "Back gross",
      score: scoreBackProfit(g.avgBack ?? 0),
      weight: w.weightBack,
      kind: "money",
      value: g.avgBack,
    },
    {
      label: "Turn",
      score: scoreTurnBuckets(g.avgAge ?? 60),
      weight: w.weightTurn,
      kind: "days",
      value: g.avgAge,
    },
    {
      label: "Trade-ins",
      score: scoreTradePct(g.tradePct ?? 0),
      weight: w.weightTrade,
      kind: "pct",
      value: g.tradePct,
    },
  ];
  const score =
    g.sold365 >= Math.max(1, settings.minVolume)
      ? roundCars(100 * parts.reduce((a, p) => a + p.score * p.weight, 0))
      : null;

  // Sales pace understates demand for a car the store kept running out of. One sale
  // proves nothing, so this takes two.
  const lift =
    g.sold180 >= 2 && g.inStockDays > 0
      ? Math.min(MAX_STOCKOUT_LIFT, Math.max(1, g.inStockWindow / g.inStockDays))
      : 1;
  const paceNeed = roundCars(g.rate * settings.daysSupply);
  const need = roundCars(g.rate * lift * settings.daysSupply);
  const have = g.units.length + g.incoming;
  const over = have - need;

  const pace30 = g.sold30 / 30;
  const pace90 = g.sold90 / 90;

  return {
    ...g,
    parts,
    score,
    pass: score != null && score >= settings.scoreLine,
    have,
    need,
    paceNeed,
    adjusted: lift > 1.05,
    buy: Math.max(0, need - have),
    over: over >= MIN_OVER ? over : 0,
    slowing: g.sold90 >= 6 && pace30 < 0.6 * pace90,
    pickingUp: g.sold30 >= 3 && pace30 >= 1.5 * pace90 - 1e-9,
  };
}

export type BuySort = "score" | "gross";

export type BuySheetLists = {
  buy: ScoredSegment[];
  /** Good cars the store already has enough of. */
  covered: ScoredSegment[];
  /** Short, but under the store's score line. */
  belowLine: ScoredSegment[];
  sell: ScoredSegment[];
  carsToBuy: number;
  carsToSell: number;
};

export function buildLists(
  scored: ScoredSegment[],
  sort: BuySort = "score"
): BuySheetLists {
  const gross = (g: ScoredSegment) => g.buy * (g.avgTotal ?? 0);
  const byScore = (a: ScoredSegment, b: ScoredSegment) =>
    (b.score ?? -1) - (a.score ?? -1) ||
    b.buy - a.buy ||
    b.sold365 - a.sold365 ||
    a.key.localeCompare(b.key);

  const buy = scored
    .filter((g) => g.pass && g.buy > 0)
    .sort((a, b) =>
      sort === "gross" ? gross(b) - gross(a) || byScore(a, b) : byScore(a, b)
    );
  const sell = scored
    .filter((g) => g.over > 0)
    .sort(
      (a, b) =>
        b.over - a.over ||
        (a.score ?? 0) - (b.score ?? 0) ||
        a.key.localeCompare(b.key)
    );
  return {
    buy,
    covered: scored.filter((g) => g.pass && g.buy === 0 && g.need >= 1).sort(byScore),
    belowLine: scored
      .filter((g) => !g.pass && g.score != null && g.buy > 0)
      .sort(byScore),
    sell,
    carsToBuy: buy.reduce((a, g) => a + g.buy, 0),
    carsToSell: sell.reduce((a, g) => a + g.over, 0),
  };
}

/** Another store that could send this car (extra) or take it (needs). */
export type SisterMatch = {
  storeId: string;
  storeName: string;
  count: number;
  score: number | null;
};

export type SisterMatches = {
  extra: Map<string, SisterMatch[]>;
  needs: Map<string, SisterMatch[]>;
};

/** Only pass stores the user can open. Stores without usable data are skipped. */
export function sisterMatches(
  stores: BuySheetStoreData[],
  currentStoreId: string,
  settingsFor: (storeId: string) => StoreScoreSettings
): SisterMatches {
  const out: SisterMatches = { extra: new Map(), needs: new Map() };
  const add = (m: Map<string, SisterMatch[]>, key: string, v: SisterMatch) => {
    const list = m.get(key);
    if (list) list.push(v);
    else m.set(key, [v]);
  };
  for (const s of stores) {
    if (s.storeId === currentStoreId || !canRecommend(s.status)) continue;
    const settings = settingsFor(s.storeId);
    for (const raw of s.segments) {
      const g = scoreSegment(raw, settings);
      const base = { storeId: s.storeId, storeName: s.storeName, score: g.score };
      if (g.over > 0) add(out.extra, g.key, { ...base, count: g.over });
      if (g.pass && g.buy > 0) add(out.needs, g.key, { ...base, count: g.buy });
    }
  }
  for (const m of [out.extra, out.needs]) {
    for (const list of m.values()) list.sort((a, b) => b.count - a.count);
  }
  return out;
}

export function daysOfSupply(lotCount: number, dailySales: number): number | null {
  return dailySales > 0 ? Math.round(lotCount / dailySales) : null;
}
