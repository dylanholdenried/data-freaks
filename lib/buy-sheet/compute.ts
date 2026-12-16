/**
 * Buy Sheet math: the cars a store makes money on that it needs more of, next to the
 * cars it has too many of.
 *
 *   line   make + model + model years: by age (0–2, 3–5, 6–9, 10+ years old), cut
 *          again where the model was redesigned
 *   rows   the line split into model years x mileage that never overlap: a year or
 *          mileage band with enough sales gets a row of its own, thin ones share one.
 *          Each row is scored on its own sales only. The best-scoring row is the
 *          sweet spot.
 *   score  Profit Center's score engine on a row's deals, last 12 months (the whole
 *          line's deals when no row has enough to score)
 *   need   sales per day x days of supply, raised when the store kept running out,
 *          then shared out to the rows by each row's own sales pace
 *   have   on the lot now + bought and on the way, by row
 *   buy    each row's need - have, only for rows that score at or above the store's
 *          line, added up for the line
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
  Pocket,
  PocketRange,
  ScoredPocket,
  ScoredSegment,
  ScorePart,
  StoreStatus,
  YearRange,
} from "./types";
import { generationSpan } from "./generations";
import { LAST_MILES_BAND, MILES_BANDS, milesBandIndex } from "./milesBands";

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

/**
 * Age range a model year falls in, counted back from the current year: 0–2, 3–5, 6–9
 * and 10+ years old. In 2026 that is 2024 & newer, 2021–2023, 2017–2020, 2016 & older,
 * and it moves forward on its own each year.
 */
export function ageRange(year: number | null | undefined, currentYear: number): YearRange | null {
  if (!year || !Number.isFinite(year)) return null;
  const age = currentYear - year;
  if (age <= 2) return { from: currentYear - 2, to: null };
  if (age <= 5) return { from: currentYear - 5, to: currentYear - 3 };
  if (age <= 9) return { from: currentYear - 9, to: currentYear - 6 };
  return { from: null, to: currentYear - 10 };
}

const maxOf = (a: number | null, b: number | null) =>
  a == null ? b : b == null ? a : Math.max(a, b);
const minOf = (a: number | null, b: number | null) =>
  a == null ? b : b == null ? a : Math.min(a, b);

/** The line's model years: its age range, cut at the model's redesigns when we know them. */
export function lineYears(
  make: string,
  model: string,
  year: number | null | undefined,
  currentYear: number
): { years: YearRange; redesign: boolean } | null {
  const age = ageRange(year, currentYear);
  if (!age || !year) return null;
  const gen = generationSpan(make, model, year);
  if (!gen) return { years: age, redesign: false };
  const years = { from: maxOf(age.from, gen.from), to: minOf(age.to, gen.to) };
  return { years, redesign: years.from !== age.from || years.to !== age.to };
}

/** Calendar year of a YYYY-MM-DD date. */
export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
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
 * The old body kept on sale next to a redesign, marked by its trim: Ram 1500 Classic
 * (2019–2024), the 2022 Grand Cherokee WK and the 2022 Silverado 1500 LTD. Each gets its
 * own line, so it is not mixed in with the new body of the same model year.
 */
const OLD_BODIES: { model: RegExp; trim: RegExp; fromYear: number; name: string }[] = [
  { model: /^1500$/i, trim: /^classic\b/i, fromYear: 2019, name: "1500 Classic" },
  { model: /^grand cherokee$/i, trim: /^wk\b/i, fromYear: 2022, name: "Grand Cherokee WK" },
  { model: /^silverado 1500$/i, trim: /^ltd\b/i, fromYear: 2022, name: "Silverado 1500 LTD" },
];

/**
 * Uploads and sales do not always split a name into model and trim the same way. Left
 * apart, the store would look short on one spelling and overstocked on the other.
 */
export function segmentModelName(
  model: string,
  trim?: string | null,
  year?: number | null
): string {
  const base = model
    .trim()
    .replace(/^(wrangler)\s+unlimited\b/i, "$1")
    .replace(/^((?:grand )?wagoneer)\s+series\b/i, "$1")
    .replace(/^(envision)\s+avenir$/i, "$1");
  const t = trim?.trim() ?? "";
  const old = OLD_BODIES.find(
    (o) => o.model.test(base) && o.trim.test(t) && year != null && year >= o.fromYear
  );
  if (old) return old.name;
  const long = LONG_VERSIONS.find((v) => v.model.test(base) && v.trim.test(t));
  return long ? `${base} ${long.suffix}` : base;
}

/** make|model in lower case, the way the redesign table and model lookups key it. */
export function modelKey(
  make: string | null,
  model: string | null,
  trim?: string | null,
  year?: number | null
) {
  const mk = make?.trim();
  const md = model ? segmentModelName(model, trim, year) : "";
  return mk && md ? `${mk.toLowerCase()}|${md.toLowerCase()}` : null;
}

export function segmentKey(
  make: string | null,
  model: string | null,
  year: number | null,
  trim: string | null | undefined,
  currentYear: number
): {
  key: string;
  name: string;
  make: string;
  model: string;
  years: YearRange;
  redesign: boolean;
} | null {
  const mk = make?.trim();
  const md = model ? segmentModelName(model, trim, year) : "";
  if (!mk || !md) return null;
  const line = lineYears(mk, md, year, currentYear);
  if (!line) return null;
  const { from, to } = line.years;
  return {
    key: `${mk.toLowerCase()}|${md.toLowerCase()}|${from ?? ""}-${to ?? ""}`,
    name: `${mk} ${md}`,
    make: mk,
    model: md,
    ...line,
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

/** A model year or mileage band with this many sales gets a row of its own. */
export const ROW_TARGET = 8;
/** A thinner run of mileage bands than this folds into the next band over in the same years. */
export const MIN_ROW_SALES = 3;

/**
 * Model-year spans for a line. A year with ROW_TARGET sales stands alone; the thin years
 * between them are kept together as one span, so a busy year is never blurred with its
 * neighbours.
 */
export function yearSpans(
  counts: Map<number, number>,
  from: number,
  to: number
): [number, number][] {
  const spans: [number, number][] = [];
  let runStart: number | null = null;
  for (let y = from; y <= to; y++) {
    if ((counts.get(y) ?? 0) >= ROW_TARGET) {
      if (runStart != null) spans.push([runStart, y - 1]);
      runStart = null;
      spans.push([y, y]);
    } else if (runStart == null) {
      runStart = y;
    }
  }
  if (runStart != null) spans.push([runStart, to]);
  return spans;
}

/**
 * Mileage groups inside one year span. Each band with ROW_TARGET sales stands alone, the
 * thin bands between them form one group, and a group thinner than MIN_ROW_SALES joins
 * the smaller group next to it. With no band that busy, the span is one "any miles" row.
 */
export function milesGroups(bandCounts: number[]): [number, number][] {
  if (!bandCounts.some((c) => c >= ROW_TARGET)) return [[0, LAST_MILES_BAND]];
  const groups: { from: number; to: number; count: number; solid: boolean }[] = [];
  for (let b = 0; b <= LAST_MILES_BAND; b++) {
    const c = bandCounts[b] ?? 0;
    const solid = c >= ROW_TARGET;
    const last = groups[groups.length - 1];
    if (!solid && last && !last.solid) {
      last.to = b;
      last.count += c;
    } else {
      groups.push({ from: b, to: b, count: c, solid });
    }
  }
  for (let i = 0; i < groups.length; ) {
    const g = groups[i]!;
    if (g.solid || g.count >= MIN_ROW_SALES) {
      i++;
      continue;
    }
    const prev = groups[i - 1];
    const next = groups[i + 1];
    const into = !prev ? next! : !next ? prev : prev.count <= next.count ? prev : next;
    into.from = Math.min(into.from, g.from);
    into.to = Math.max(into.to, g.to);
    into.count += g.count;
    groups.splice(i, 1);
    if (into === prev) i--;
    i = Math.max(0, i);
  }
  return groups.map((g) => [g.from, g.to]);
}

const anyMiles = (r: PocketRange) => r.milesFrom <= 0 && r.milesTo >= LAST_MILES_BAND;

/**
 * The row a car belongs in: its model year and mileage band. A car with no odometer
 * only fits a row that covers every mileage.
 */
export function rowIndex(rows: PocketRange[], year: number | null, odometer: number | null): number {
  if (year == null) return -1;
  const band = milesBandIndex(odometer);
  return rows.findIndex(
    (r) =>
      year >= r.yearFrom &&
      year <= r.yearTo &&
      (band == null ? anyMiles(r) : band >= r.milesFrom && band <= r.milesTo)
  );
}

/** A line's rows: year spans, each split by mileage where there are enough sales to. */
export function lineRows(
  deals: { vehicle_year: number | null; odometer: number | null }[],
  otherYears: (number | null)[]
): PocketRange[] {
  const years = [...deals.map((d) => d.vehicle_year), ...otherYears].filter(
    (y): y is number => y != null && y > 0
  );
  if (!years.length) return [];
  const yearCount = new Map<number, number>();
  for (const d of deals) {
    if (d.vehicle_year) yearCount.set(d.vehicle_year, (yearCount.get(d.vehicle_year) ?? 0) + 1);
  }
  const rows: PocketRange[] = [];
  for (const [yearFrom, yearTo] of yearSpans(
    yearCount,
    Math.min(...years),
    Math.max(...years)
  )) {
    const bandCounts = MILES_BANDS.map(() => 0);
    for (const d of deals) {
      const y = d.vehicle_year;
      const b = milesBandIndex(d.odometer);
      if (y != null && y >= yearFrom && y <= yearTo && b != null) bandCounts[b]!++;
    }
    for (const [milesFrom, milesTo] of milesGroups(bandCounts)) {
      rows.push({ yearFrom, yearTo, milesFrom, milesTo });
    }
  }
  return rows;
}

function topBy(values: (string | null | undefined)[], limit: number) {
  const counts = new Map<string, { label: string; count: number }>();
  for (const raw of values) {
    const v = raw?.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    const hit = counts.get(k);
    if (hit) hit.count++;
    else counts.set(k, { label: v, count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/** Score-side numbers for the sales in one row. */
function rowStats(deals: BuySheetDeal[]) {
  return {
    count: deals.length,
    stores: new Set(deals.map((d) => d.store_id)).size,
    avgFront: mean(deals.map((d) => d.front_profit)),
    avgBack: mean(deals.map((d) => d.back_profit)),
    avgTotal: mean(
      deals.map((d) =>
        d.front_profit != null && d.back_profit != null ? d.front_profit + d.back_profit : null
      )
    ),
    avgAge: mean(deals.map((d) => d.age)),
    tradePct: deals.length
      ? (deals.filter((d) => d.hasTrade).length / deals.length) * 100
      : null,
    payUpTo: median(
      deals.flatMap((d) =>
        d.sale_price != null && d.sale_price > 0 && d.front_profit != null
          ? [d.sale_price - d.front_profit]
          : []
      )
    ),
    topTrims: topBy(deals.map((d) => d.trim), 3).map((t) => ({ trim: t.label, count: t.count })),
    topSources: topBy(deals.map((d) => d.source), 3).map((t) => ({
      source: t.label,
      count: t.count,
    })),
  };
}

/**
 * Splits a line into rows and fills each in. `scoreDeals` are the sales rows are scored
 * on (the group's when pooling); `ownDeals`, `units` and `incoming` are this store's.
 */
export function buildPockets(input: {
  scoreDeals: BuySheetDeal[];
  ownDeals: BuySheetDeal[];
  units: { stk: string; year: number | null; odometer: number | null }[];
  incoming: { year: number | null; odometer: number | null }[];
  now: number;
  span: (days: number) => number;
}): Pocket[] {
  const rows = lineRows(input.scoreDeals, [
    ...input.ownDeals.map((d) => d.vehicle_year),
    ...input.units.map((u) => u.year),
    ...input.incoming.map((p) => p.year),
  ]);
  const bucket = <T>(items: T[], at: (x: T) => [number | null, number | null]) => {
    const out = rows.map((): T[] => []);
    for (const x of items) {
      const i = rowIndex(rows, ...at(x));
      if (i >= 0) out[i]!.push(x);
    }
    return out;
  };
  const scored = bucket(input.scoreDeals, (d) => [d.vehicle_year, d.odometer]);
  const own = bucket(input.ownDeals, (d) => [d.vehicle_year, d.odometer]);
  const lot = bucket(input.units, (u) => [u.year, u.odometer]);
  const coming = bucket(input.incoming, (p) => [p.year, p.odometer]);

  return rows.map((r, i) => {
    const mine = own[i]!;
    const within = (days: number) =>
      mine.filter((d) => input.now - dayNumber(d.sale_date) < days).length;
    return {
      ...r,
      ...rowStats(scored[i]!),
      sold: mine.length,
      rate:
        (within(30) / input.span(30) +
          within(90) / input.span(90) +
          within(180) / input.span(180)) /
        3,
      stock: lot[i]!.map((u) => u.stk),
      incoming: coming[i]!.length,
    };
  });
}

/** Shares `total` out by weight, in whole cars that add back up to `total`. */
export function shareOut(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, n) => a + n, 0);
  const order = exact
    .map((e, i) => ({ i, rest: e - Math.floor(e) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]!++;
    left--;
  }
  return out;
}

type SegmentInput = {
  deals: BuySheetDeal[];
  units: BuySheetUnit[];
  incoming: BuySheetIncoming[];
  today: string;
  snapshotDate: string | null;
  /**
   * Sales the sweet spots learn from: every store in the group when pooling is on.
   * Leave out to use this store's own `deals`. Pace and need always use `deals`.
   */
  poolDeals?: BuySheetDeal[];
};

type Group = {
  key: string;
  name: string;
  make: string;
  model: string;
  years: YearRange;
  redesign: boolean;
  deals: BuySheetDeal[];
  units: BuySheetUnit[];
  incoming: BuySheetIncoming[];
};

function mostCommon(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  for (const [v, n] of counts) if (best == null || n > counts.get(best)!) best = v;
  return best;
}

/** Everything known about each kind of car at one store. Pass that store's rows only. */
export function buildSegments(input: SegmentInput): BuySheetSegment[] {
  const now = dayNumber(input.today);
  const snapDay = input.snapshotDate ? dayNumber(input.snapshotDate) : now;

  const currentYear = yearOf(input.today);
  const recent = (d: BuySheetDeal) => {
    const ago = now - dayNumber(d.sale_date);
    return ago >= 0 && ago < HISTORY_DAYS;
  };
  const deals = input.deals.filter(recent);

  // Sales by model, for the sweet spots.
  const byModel = new Map<string, BuySheetDeal[]>();
  for (const d of (input.poolDeals ?? input.deals).filter(recent)) {
    const k = modelKey(d.vehicle_make, d.vehicle_model, d.trim, d.vehicle_year);
    if (!k) continue;
    const list = byModel.get(k);
    if (list) list.push(d);
    else byModel.set(k, [d]);
  }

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
    const id = segmentKey(make, model, year, trim, currentYear);
    if (!id) return null;
    let g = groups.get(id.key);
    if (!g) {
      g = { ...id, deals: [], units: [], incoming: [] };
      groups.set(id.key, g);
    }
    return g;
  };
  for (const d of deals) {
    groupFor(d.vehicle_make, d.vehicle_model, d.vehicle_year, d.trim)?.deals.push(d);
  }
  for (const u of input.units) groupFor(u.make, u.model, u.year, u.trim)?.units.push(u);
  for (const p of input.incoming) {
    groupFor(p.make, p.model, p.year, p.trim)?.incoming.push(p);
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

    const modelDeals = byModel.get(`${g.make.toLowerCase()}|${g.model.toLowerCase()}`) ?? [];

    return {
      key: g.key,
      name: g.name,
      make: g.make,
      model: g.model,
      dealModel:
        mostCommon(
          (g.deals.length ? g.deals : modelDeals)
            .map((d) => d.vehicle_model?.trim() ?? "")
            .filter(Boolean)
        ) ?? g.model,
      years: g.years,
      redesign: g.redesign,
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
      incoming: g.incoming.length,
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
      pockets: buildPockets({
        scoreDeals: modelDeals.filter((d) => {
          const y = d.vehicle_year;
          return (
            y != null &&
            (g.years.from == null || y >= g.years.from) &&
            (g.years.to == null || y <= g.years.to)
          );
        }),
        ownDeals: g.deals,
        units: g.units,
        incoming: g.incoming,
        now,
        span,
      }),
      pooled: input.poolDeals != null,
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

type GrossStats = {
  avgFront: number | null;
  avgBack: number | null;
  avgAge: number | null;
  tradePct: number | null;
};

/** Profit Center's score for a set of sales: null below the store's minimum volume. */
function scoreStats(
  g: GrossStats,
  count: number,
  settings: StoreScoreSettings
): { parts: ScorePart[]; score: number | null } {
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
    count >= Math.max(1, settings.minVolume)
      ? roundCars(100 * parts.reduce((a, p) => a + p.score * p.weight, 0))
      : null;
  return { parts, score };
}

/** Best row first: score, then more sales, then newer, then fewer miles. */
function byRowScore(a: ScoredPocket, b: ScoredPocket): number {
  return (
    (b.score ?? -1) - (a.score ?? -1) ||
    b.count - a.count ||
    b.yearTo - a.yearTo ||
    a.milesFrom - b.milesFrom
  );
}

export function scoreSegment(
  g: BuySheetSegment,
  settings: StoreScoreSettings
): ScoredSegment {
  const line = scoreStats(g, g.sold365, settings);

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
  const short = Math.max(0, need - have);

  const needs = shareOut(
    need,
    g.pockets.map((p) => p.rate)
  );
  const rows: ScoredPocket[] = g.pockets.map((p, i) => {
    const { parts, score } = scoreStats(p, p.count, settings);
    const pass = score != null && score >= settings.scoreLine;
    const rowNeed = needs[i] ?? 0;
    const rowHave = p.stock.length + p.incoming;
    return {
      ...p,
      parts,
      score,
      pass,
      need: rowNeed,
      have: rowHave,
      buy: pass ? Math.max(0, rowNeed - rowHave) : 0,
      over: rowHave - rowNeed >= MIN_OVER ? rowHave - rowNeed : 0,
    };
  });
  const sweetSpot =
    rows.filter((r) => r.score != null).sort(byRowScore)[0] ?? null;
  const score = sweetSpot ? sweetSpot.score : line.score;
  const linePass = line.score != null && line.score >= settings.scoreLine;
  // With rows to go on, buy only the rows that earn it. Otherwise judge the whole line.
  const pass = sweetSpot ? rows.some((r) => r.pass) : linePass;
  const buy = sweetSpot
    ? rows.reduce((a, r) => a + r.buy, 0)
    : linePass
      ? short
      : 0;

  const pace30 = g.sold30 / 30;
  const pace90 = g.sold90 / 90;

  return {
    ...g,
    parts: sweetSpot ? sweetSpot.parts : line.parts,
    score,
    pass,
    lineScore: line.score,
    linePass,
    lineParts: line.parts,
    sweetSpot,
    rows: [...rows].sort(
      (a, b) => b.yearTo - a.yearTo || a.milesFrom - b.milesFrom
    ),
    have,
    need,
    paceNeed,
    adjusted: lift > 1.05,
    short,
    buy,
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
      .filter((g) => !g.pass && g.score != null && g.short > 0)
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
