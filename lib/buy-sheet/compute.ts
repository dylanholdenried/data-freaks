/**
 * Buy Sheet math: the cars a store makes money on that it needs more of, next to the
 * cars it has too many of.
 *
 *   line   make + model + model years: by age (0–2, 3–5, 6–9, 10+ years old), cut
 *          again where the model was redesigned
 *   sweet  inside a line, each exact model year + mileage band with its own sales is
 *   spot   scored on its own deals, widened to nearby years and miles (never across a
 *          redesign) until there are enough. The best-scoring one is the sweet spot.
 *   score  Profit Center's score engine on the sweet spot's deals, last 12 months
 *          (the whole line's deals when no sweet spot has enough data)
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
  CellCohort,
  ScoredCell,
  ScoredSegment,
  ScorePart,
  StoreStatus,
  SweetSpotCell,
  YearRange,
} from "./types";
import { generationSpan } from "./generations";
import { LAST_MILES_BAND, milesBandIndex } from "./milesBands";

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

/** A sweet spot's score is based on at least this many sales when the model has them. */
export const COHORT_TARGET = 8;
/** A year + mileage pocket needs this many sales of its own to be ranked at all. */
export const MIN_EXACT_SALES = 2;
/**
 * How a pocket widens until it has COHORT_TARGET sales: [years either side, mileage
 * bands either side]. Mileage first, then years. It stops at 2 years either side: past
 * that, two different pockets end up scored on the same deals and stop saying anything
 * specific, so a pocket that is still thin is scored on what it has (or not at all).
 */
const WIDEN: [number, number][] = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 2],
  [2, 2],
  [2, LAST_MILES_BAND],
];

function cohortStats(
  deals: BuySheetDeal[],
  window: { yearFrom: number; yearTo: number; milesFrom: number; milesTo: number }
): CellCohort {
  const years = deals.map((d) => d.vehicle_year!);
  const bands = deals.map((d) => milesBandIndex(d.odometer)).filter((b): b is number => b != null);
  return {
    // What the deals actually cover, which can be narrower than the window searched.
    yearFrom: years.length ? Math.min(...years) : window.yearFrom,
    yearTo: years.length ? Math.max(...years) : window.yearTo,
    milesFrom: bands.length ? Math.min(...bands) : window.milesFrom,
    milesTo: bands.length ? Math.max(...bands) : window.milesTo,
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
  };
}

/**
 * Year + mileage pockets inside one line. Each starts with its own sales and borrows
 * from neighbors only until it has COHORT_TARGET, never across a redesign. A model we
 * have no redesign years for borrows only inside the line.
 */
export function buildCells(
  modelDeals: BuySheetDeal[],
  line: { make: string; model: string; years: YearRange }
): SweetSpotCell[] {
  const dated = modelDeals.filter((d) => d.vehicle_year != null && d.vehicle_year > 0);
  const inLine = (y: number) =>
    (line.years.from == null || y >= line.years.from) &&
    (line.years.to == null || y <= line.years.to);

  const exact = new Map<string, number>();
  for (const d of dated) {
    const b = milesBandIndex(d.odometer);
    if (b == null || !inLine(d.vehicle_year!)) continue;
    const k = `${d.vehicle_year}|${b}`;
    exact.set(k, (exact.get(k) ?? 0) + 1);
  }

  const cells: SweetSpotCell[] = [];
  for (const [k, n] of exact) {
    if (n < MIN_EXACT_SALES) continue;
    const [year, miles] = k.split("|").map(Number) as [number, number];
    const limit = generationSpan(line.make, line.model, year) ?? line.years;
    const lo = limit.from ?? -Infinity;
    const hi = limit.to ?? Infinity;

    let found: BuySheetDeal[] = [];
    let window = { yearFrom: year, yearTo: year, milesFrom: miles, milesTo: miles };
    for (const [dy, dm] of WIDEN) {
      window = {
        yearFrom: Math.max(lo, year - dy),
        yearTo: Math.min(hi, year + dy),
        milesFrom: Math.max(0, miles - dm),
        milesTo: Math.min(LAST_MILES_BAND, miles + dm),
      };
      const anyMiles = window.milesFrom === 0 && window.milesTo === LAST_MILES_BAND;
      found = dated.filter((d) => {
        const y = d.vehicle_year!;
        if (y < window.yearFrom || y > window.yearTo) return false;
        const b = milesBandIndex(d.odometer);
        return b == null ? anyMiles : b >= window.milesFrom && b <= window.milesTo;
      });
      if (found.length >= COHORT_TARGET) break;
    }
    cells.push({ year, miles, exact: n, cohort: cohortStats(found, window) });
  }
  return cells.sort((a, b) => b.exact - a.exact || b.year - a.year || a.miles - b.miles);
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
  incoming: number;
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
      cells: buildCells(modelDeals, g),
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

/** Pockets with enough sales to score, best first: score, then more data, then newer. */
export function rankCells(
  cells: SweetSpotCell[],
  settings: StoreScoreSettings
): ScoredCell[] {
  const out: ScoredCell[] = [];
  for (const c of cells) {
    const { parts, score } = scoreStats(c.cohort, c.cohort.count, settings);
    if (score != null) out.push({ ...c, parts, score });
  }
  return out.sort(
    (a, b) =>
      b.score - a.score ||
      b.cohort.count - a.cohort.count ||
      b.exact - a.exact ||
      b.year - a.year ||
      a.miles - b.miles
  );
}

export function scoreSegment(
  g: BuySheetSegment,
  settings: StoreScoreSettings
): ScoredSegment {
  const line = scoreStats(g, g.sold365, settings);
  const rankedCells = rankCells(g.cells, settings);
  const sweetSpot = rankedCells[0] ?? null;
  const score = sweetSpot ? sweetSpot.score : line.score;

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
    parts: sweetSpot ? sweetSpot.parts : line.parts,
    score,
    pass: score != null && score >= settings.scoreLine,
    lineScore: line.score,
    linePass: line.score != null && line.score >= settings.scoreLine,
    lineParts: line.parts,
    sweetSpot,
    rankedCells,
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
