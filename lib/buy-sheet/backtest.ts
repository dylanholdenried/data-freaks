/**
 * Buy Sheet backtest: rebuild a store's Buy Sheet as it would have looked on past
 * dates, using only the sales before each date, then see what the cars in each row
 * actually did over the next days.
 *
 * It checks the scores and the pay-up-to, not the buy counts: those need the exact
 * inventory on each past day. Most cars sold right after a date were bought before
 * it, so this measures whether the rows the sheet liked kept making money.
 */

import type { StoreScoreSettings } from "@/lib/score-settings/settings";
import { buildSegments, dayNumber, rowIndex, scoreSegment, segmentKey, yearOf } from "./compute";
import type { BuySheetDeal, PocketRange } from "./types";

export const HORIZON_DAYS = 60;

const DAY_MS = 86_400_000;
const isoOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The 1st of each of the `count` months whose following `horizon` days are over by `today`. */
export function backtestCutoffs(today: string, count: number, horizon = HORIZON_DAYS): string[] {
  const last = dayNumber(today) - horizon;
  const out: string[] = [];
  let y = yearOf(today);
  let m = Number(today.slice(5, 7));
  while (out.length < count) {
    const iso = `${y}-${String(m).padStart(2, "0")}-01`;
    if (dayNumber(iso) <= last) out.push(iso);
    m--;
    if (m === 0) {
      m = 12;
      y--;
    }
  }
  return out.reverse();
}

export type BacktestRow = PocketRange & {
  cutoff: string;
  lineKey: string;
  name: string;
  score: number;
  pass: boolean;
  sweetSpot: boolean;
  /** What the row's sales looked like before the date. */
  predicted: { count: number; avgTotal: number | null; avgAge: number | null; payUpTo: number | null };
  /** The row's sales in the days after. */
  later: LaterSale[];
};

export type LaterSale = { total: number | null; front: number | null; age: number | null; cost: number | null };

function laterSale(d: BuySheetDeal): LaterSale {
  return {
    total: d.front_profit != null && d.back_profit != null ? d.front_profit + d.back_profit : null,
    front: d.front_profit,
    age: d.age,
    cost:
      d.sale_price != null && d.sale_price > 0 && d.front_profit != null
        ? d.sale_price - d.front_profit
        : null,
  };
}

/** Every scored row of one store's Buy Sheet on each date, with what sold in it next. */
export function backtestStore(
  deals: BuySheetDeal[],
  cutoffs: string[],
  settings: StoreScoreSettings,
  horizon = HORIZON_DAYS
): BacktestRow[] {
  const out: BacktestRow[] = [];
  for (const cutoff of cutoffs) {
    const start = dayNumber(cutoff);
    const dayBefore = isoOf(start - 1);
    const before = deals.filter((d) => dayNumber(d.sale_date) < start);
    const after = deals.filter((d) => {
      const day = dayNumber(d.sale_date);
      return day >= start && day < start + horizon;
    });
    const currentYear = yearOf(dayBefore);

    const lines = new Map(
      buildSegments({ deals: before, units: [], incoming: [], today: dayBefore, snapshotDate: dayBefore })
        .map((seg) => scoreSegment(seg, settings))
        .map((g) => [g.key, g] as const)
    );

    const rowsByLine = new Map<string, BacktestRow[]>();
    for (const g of lines.values()) {
      const rows: BacktestRow[] = [];
      for (const r of g.rows) {
        rows.push({
          yearFrom: r.yearFrom,
          yearTo: r.yearTo,
          milesFrom: r.milesFrom,
          milesTo: r.milesTo,
          cutoff,
          lineKey: g.key,
          name: g.name,
          score: r.score ?? -1,
          pass: r.pass,
          sweetSpot: g.sweetSpot === r,
          predicted: { count: r.count, avgTotal: r.avgTotal, avgAge: r.avgAge, payUpTo: r.payUpTo },
          later: [],
        });
      }
      rowsByLine.set(g.key, rows);
    }

    for (const d of after) {
      const id = segmentKey(d.vehicle_make, d.vehicle_model, d.vehicle_year, d.trim, currentYear);
      const rows = id ? rowsByLine.get(id.key) : undefined;
      if (!rows) continue;
      const i = rowIndex(rows, d.vehicle_year, d.odometer);
      if (i >= 0) rows[i]!.later.push(laterSale(d));
    }

    for (const rows of rowsByLine.values()) {
      // Rows too thin to score are left out: the sheet never judged them.
      out.push(...rows.filter((r) => r.score >= 0));
    }
  }
  return out;
}

export type Outcome = {
  rows: number;
  /** Sales in those rows over the next days. */
  sales: number;
  /** Sales per row, so busier rows show up. */
  salesPerRow: number | null;
  avgTotal: number | null;
  avgAge: number | null;
};

const meanOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null && Number.isFinite(x));
  return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null;
};

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export function outcome(rows: BacktestRow[]): Outcome {
  const sales = rows.flatMap((r) => r.later);
  return {
    rows: rows.length,
    sales: sales.length,
    salesPerRow: rows.length ? sales.length / rows.length : null,
    avgTotal: meanOf(sales.map((s) => s.total)),
    avgAge: meanOf(sales.map((s) => s.age)),
  };
}

/** 10-point score bands, highest first: 90–100, 80–89, … 0–9. */
export const SCORE_BUCKETS: { label: string; min: number; max: number }[] = Array.from(
  { length: 10 },
  (_, i) => {
    const min = 90 - i * 10;
    const max = i === 0 ? 100 : min + 9;
    return { label: `${min}–${max}`, min, max };
  }
);

/** Rows with at least this many later sales are compared one by one. */
export const MIN_LATER_SALES = 3;

export type BacktestSummary = {
  byScore: (Outcome & { label: string })[];
  pass: Outcome;
  fail: Outcome;
  /** Sweet spots against the other scored rows of the same lines. */
  sweetSpot: Outcome;
  sameLineOthers: Outcome;
  /** Rows with MIN_LATER_SALES or more: how far the row's gross before was from after. */
  gross: { rows: number; medianMiss: number | null; within1000Pct: number | null };
  /** Later sales in rows that had a pay-up-to: cost at or under it vs over it. */
  payUpTo: {
    sales: number;
    underPct: number | null;
    under: { sales: number; avgFront: number | null };
    over: { sales: number; avgFront: number | null };
    medianMiss: number | null;
  };
};

export function summarize(rows: BacktestRow[]): BacktestSummary {
  const sweetLines = new Set(rows.filter((r) => r.sweetSpot).map((r) => `${r.cutoff}|${r.lineKey}`));

  const compared = rows.filter((r) => r.later.length >= MIN_LATER_SALES && r.predicted.avgTotal != null);
  const misses = compared.flatMap((r) => {
    const after = meanOf(r.later.map((s) => s.total));
    return after == null ? [] : [Math.abs(after - r.predicted.avgTotal!)];
  });

  const priced = rows.filter((r) => r.predicted.payUpTo != null);
  const costs = priced.flatMap((r) =>
    r.later.flatMap((s) => (s.cost == null ? [] : [{ ...s, cost: s.cost, line: r.predicted.payUpTo! }]))
  );
  const under = costs.filter((c) => c.cost <= c.line);
  const over = costs.filter((c) => c.cost > c.line);

  return {
    byScore: SCORE_BUCKETS.map((b) => ({
      label: b.label,
      ...outcome(rows.filter((r) => r.score >= b.min && (b.max === 100 || r.score < b.min + 10))),
    })),
    pass: outcome(rows.filter((r) => r.pass)),
    fail: outcome(rows.filter((r) => !r.pass)),
    sweetSpot: outcome(rows.filter((r) => r.sweetSpot)),
    sameLineOthers: outcome(
      rows.filter((r) => !r.sweetSpot && sweetLines.has(`${r.cutoff}|${r.lineKey}`))
    ),
    gross: {
      rows: misses.length,
      medianMiss: median(misses),
      within1000Pct: misses.length
        ? (misses.filter((m) => m <= 1000).length / misses.length) * 100
        : null,
    },
    payUpTo: {
      sales: costs.length,
      underPct: costs.length ? (under.length / costs.length) * 100 : null,
      under: { sales: under.length, avgFront: meanOf(under.map((c) => c.front)) },
      over: { sales: over.length, avgFront: meanOf(over.map((c) => c.front)) },
      medianMiss: median(costs.map((c) => Math.abs(c.cost - c.line))),
    },
  };
}
