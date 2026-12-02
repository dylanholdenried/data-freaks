/**
 * Acquire source scorecard: for each acquisition source (type → seller), what
 * we sold in the window next to what we still own today.
 *
 * Pure math so it can be unit tested. Uses the same source → seller grouping
 * as Performance › Sources (`sellerKey`) and the same age buckets as
 * Inventory Command (`AGE_BUCKETS`) so the screens agree.
 */

import { AGE_BUCKETS, ageBucket, type AgeBucket } from "@/lib/inventory-command/midmo";
import { allInCost, currentMmr, daysSince } from "./cost";
import {
  computeReconStats,
  exitOf,
  isSoldPurchase,
  rollupSold,
  sellerKey,
  type AcqKpiRollup,
  type ReconStats,
} from "./performance-analytics";
import {
  ACQ_SOURCE_LABELS,
  ACQ_SOURCE_TYPES,
  type AcqPurchase,
  type AcqPurchaseStage,
  type AcqSourceType,
} from "./types";

export const SCORECARD_WINDOWS = [30, 60, 90, 180, "all"] as const;
export type ScorecardWindow = (typeof SCORECARD_WINDOWS)[number];
export const DEFAULT_SCORECARD_WINDOW: ScorecardWindow = 90;

export function scorecardWindowLabel(w: ScorecardWindow): string {
  return w === "all" ? "All time" : `Last ${w} days`;
}

/** Unsold cars still in the pipeline, grouped the way the scorecard shows them. */
export const NOT_FRONTLINE_STAGES: readonly AcqPurchaseStage[] = [
  "awaiting_bos",
  "need_to_stock_in",
  "sent_to_office",
  "in_transit",
  "recon",
];
export const FRONTLINE_STAGES: readonly AcqPurchaseStage[] = ["frontline", "pending_sale"];
export const PROBLEM_STAGES: readonly AcqPurchaseStage[] = ["wholesale", "arbitration"];
/** Demo is left out: it is not stock we are trying to sell. */
export const ON_HAND_STAGES: readonly AcqPurchaseStage[] = [
  ...NOT_FRONTLINE_STAGES,
  ...FRONTLINE_STAGES,
  ...PROBLEM_STAGES,
];

/** Aged = over 60 days since purchase (the 61–89 and 90+ buckets). */
export const AGED_DAYS = 60;

/**
 * Source score (0–100, 50 = group average). Every measure is compared with the
 * group's own figure across all sources in the selected stores, so it adapts to
 * the market and to each dealer group. Sales carry 75% of the weight; current
 * inventory 25%, plus an alarm that can override the verdict.
 */
export const SCORE_WEIGHTS = {
  gross: 35,
  turn: 20,
  wholesale: 10,
  problems: 10,
  aged: 15,
  water: 10,
} as const;
export type ScorePartKey = keyof typeof SCORE_WEIGHTS;

export const SCORE_PART_LABELS: Record<ScorePartKey, string> = {
  gross: "Avg total gross",
  turn: "Turn",
  wholesale: "Wholesale loss per car sold",
  problems: "Arbitration + unwind rate",
  aged: "% over 60 days",
  water: "Avg MMR water",
};

/** Need this many cars sold in the window to score a source. */
export const SCORE_MIN_SOLD = 5;
export const SCORE_BUY = 60;
export const SCORE_CAUTION = 40;
/** Inventory alarm: more than this share of on-hand units over 60 days… */
export const ALARM_AGED_PCT = 50;
/** …or average MMR water this many dollars worse than the group's. */
export const ALARM_WATER_GAP = 2000;

export type ScorecardVerdict = "buy" | "caution" | "pause" | "small_sample";

export type ScorePart = { key: ScorePartKey; label: string; weight: number; score: number };

/** Purchase plus the page-enriched cost-to-market from the latest inventory upload. */
export type ScorecardPurchase = AcqPurchase & { live_ctm?: number | null };

export function isOnHand(p: Pick<AcqPurchase, "stage">): boolean {
  return ON_HAND_STAGES.includes(p.stage);
}

/** Days since purchase (falls back to the day it was logged). */
export function ageSincePurchase(
  p: Pick<AcqPurchase, "purchase_date" | "created_at">,
  now = new Date()
): number | null {
  return daysSince(p.purchase_date ?? (p.created_at ? p.created_at.slice(0, 10) : null), now);
}

/** Current cost: Inventory Command cost when matched, else our all-in cost. */
export function scorecardCost(p: AcqPurchase): number | null {
  if (p.live_cost != null) return Number(p.live_cost);
  return allInCost(p);
}

/** MMR water: current MMR minus current cost (negative = upside down). */
export function mmrWaterOf(p: AcqPurchase): number | null {
  const mmr = currentMmr(p);
  const cost = scorecardCost(p);
  if (mmr == null || cost == null) return null;
  return mmr - cost;
}

/** Book drift: MMR now minus MMR on the day we bought it. */
export function bookDriftOf(p: AcqPurchase): number | null {
  const now = currentMmr(p);
  if (now == null || p.purchase_mmr == null) return null;
  return now - Number(p.purchase_mmr);
}

export function wentToArbitration(p: AcqPurchase): boolean {
  return (
    p.stage === "arbitration" ||
    p.stage === "arbitration_complete" ||
    exitOf(p) === "arbitrated"
  );
}

export function wasUnwound(p: AcqPurchase): boolean {
  return p.stage === "seller_unwind";
}

export type OnHandStats = {
  units: number;
  notFrontline: number;
  frontline: number;
  problem: number;
  /** Sum of current cost across on-hand units that have one. */
  dollarsTiedUp: number;
  buckets: Record<AgeBucket, number>;
  avgAge: number | null;
  aged: number;
  /** 0–100 */
  pctAged: number | null;
  avgCtm: number | null;
  avgWater: number | null;
  waterCount: number;
  avgBookDrift: number | null;
  /** Net MMR water on aged units: roughly what they'd lose at auction today. */
  agedExposure: number | null;
  recon: ReconStats;
};

export type ScorecardRow = {
  key: string;
  label: string;
  source_type: AcqSourceType;
  /** null on the source-type row; the seller name on a seller row. */
  seller: string | null;
  sold: AcqKpiRollup;
  onHand: OnHandStats;
  /** On-hand units ÷ sales per day in the window. null = no sales in window. */
  daysSupply: number | null;
  boughtInWindow: number;
  arbCount: number;
  unwindCount: number;
  /** 0–100, of cars bought in the window */
  arbPct: number | null;
  unwindPct: number | null;
  /** Wholesale gross per car sold (spreads wholesale losses over all sales). */
  wholesalePerSold: number | null;
  /** (arbitration + unwinds) ÷ bought in window, 0–100 */
  problemPct: number | null;
  /** 0–100, null when too few sales to judge. */
  score: number | null;
  scoreParts: ScorePart[];
  alarms: string[];
  verdict: ScorecardVerdict;
  verdictReasons: string[];
  sellers: ScorecardRow[];
};

function avg(nums: Array<number | null | undefined>): number | null {
  const vals = nums.filter((n): n is number => n != null && Number.isFinite(n));
  if (!vals.length) return null;
  return vals.reduce((s, n) => s + n, 0) / vals.length;
}

function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export type ScorecardRange = {
  /** First day included (YYYY-MM-DD), null = no lower bound. */
  from: string | null;
  /** Length of the window in days, used for sales pace. */
  days: number;
};

/**
 * Resolve a window to a date range. "All" runs from the earliest sale (or
 * purchase) we have so the sales pace isn't diluted by empty years.
 */
export function resolveScorecardRange(
  window: ScorecardWindow,
  purchases: AcqPurchase[],
  now = new Date()
): ScorecardRange {
  if (window !== "all") {
    const start = new Date(now);
    start.setDate(start.getDate() - (window - 1));
    return { from: isoDay(start), days: window };
  }
  let earliest: string | null = null;
  for (const p of purchases) {
    const d = isSoldPurchase(p) ? p.sold_date : null;
    if (d && (!earliest || d < earliest)) earliest = d;
  }
  const days = earliest ? (daysSince(earliest, now) ?? 0) + 1 : 1;
  return { from: null, days: Math.max(1, days) };
}

function inRange(date: string | null | undefined, range: ScorecardRange, now: Date): boolean {
  if (!date) return false;
  const d = date.slice(0, 10);
  if (d > isoDay(now)) return false;
  return range.from == null || d >= range.from;
}

export function computeOnHand(list: ScorecardPurchase[], now = new Date()): OnHandStats {
  const units = list.filter(isOnHand);
  const buckets = Object.fromEntries(AGE_BUCKETS.map((b) => [b, 0])) as Record<AgeBucket, number>;
  const ages: number[] = [];
  let aged = 0;
  let dollarsTiedUp = 0;
  const waters: number[] = [];
  let agedExposure: number | null = null;

  for (const p of units) {
    const age = ageSincePurchase(p, now);
    if (age != null) {
      ages.push(age);
      buckets[ageBucket(age)] += 1;
    }
    const isAged = age != null && age > AGED_DAYS;
    if (isAged) aged += 1;

    const cost = scorecardCost(p);
    if (cost != null) dollarsTiedUp += cost;

    const water = mmrWaterOf(p);
    if (water != null) {
      waters.push(water);
      if (isAged) agedExposure = (agedExposure ?? 0) + water;
    }
  }

  return {
    units: units.length,
    notFrontline: units.filter((p) => NOT_FRONTLINE_STAGES.includes(p.stage)).length,
    frontline: units.filter((p) => FRONTLINE_STAGES.includes(p.stage)).length,
    problem: units.filter((p) => PROBLEM_STAGES.includes(p.stage)).length,
    dollarsTiedUp,
    buckets,
    avgAge: avg(ages),
    aged,
    pctAged: units.length ? (aged / units.length) * 100 : null,
    avgCtm: avg(units.map((p) => (p.live_ctm != null ? Number(p.live_ctm) : null))),
    avgWater: avg(waters),
    waterCount: waters.length,
    avgBookDrift: avg(units.map(bookDriftOf)),
    agedExposure,
    recon: computeReconStats(units),
  };
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

function money(n: number): string {
  return Math.round(n).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

/**
 * Score each measure against the group (50 = same as the group).
 * - Gross: 50% above the group's gross → 100.
 * - Turn: 50% faster than the group → 100.
 * - Wholesale loss per car sold: $500 better → 100.
 * - Arbitration + unwind: 10 points worse → 0.
 * - % over 60 days: 20 points worse → 0.
 * - MMR water: $2,000 worse → 0.
 * A measure with no data on either side is left out and its weight is
 * spread over the rest.
 */
export function scoreParts(row: ScorecardRow, group: ScorecardRow): ScorePart[] {
  const r = row;
  const g = group;
  const raw: Record<ScorePartKey, number | null> = {
    gross:
      r.sold.avgTotal != null && g.sold.avgTotal != null
        ? 50 + (100 * (r.sold.avgTotal - g.sold.avgTotal)) / Math.max(Math.abs(g.sold.avgTotal), 1000)
        : null,
    turn:
      r.sold.avgTurn != null && g.sold.avgTurn != null
        ? 50 + (100 * (g.sold.avgTurn - r.sold.avgTurn)) / Math.max(g.sold.avgTurn, 10)
        : null,
    wholesale:
      r.wholesalePerSold != null && g.wholesalePerSold != null
        ? 50 + (r.wholesalePerSold - g.wholesalePerSold) / 10
        : null,
    problems:
      r.problemPct != null && g.problemPct != null ? 50 + 5 * (g.problemPct - r.problemPct) : null,
    aged:
      r.onHand.pctAged != null && g.onHand.pctAged != null
        ? 50 + 2.5 * (g.onHand.pctAged - r.onHand.pctAged)
        : null,
    water:
      r.onHand.avgWater != null && g.onHand.avgWater != null
        ? 50 + (50 * (r.onHand.avgWater - g.onHand.avgWater)) / ALARM_WATER_GAP
        : null,
  };
  return (Object.keys(SCORE_WEIGHTS) as ScorePartKey[]).flatMap((key) => {
    const v = raw[key];
    if (v == null || !Number.isFinite(v)) return [];
    return [{ key, label: SCORE_PART_LABELS[key], weight: SCORE_WEIGHTS[key], score: clamp(v) }];
  });
}

export function weightedScore(parts: ScorePart[]): number | null {
  const w = parts.reduce((s, p) => s + p.weight, 0);
  if (w <= 0) return null;
  return parts.reduce((s, p) => s + p.score * p.weight, 0) / w;
}

export function inventoryAlarms(row: ScorecardRow, group: ScorecardRow): string[] {
  const out: string[] = [];
  const { pctAged, avgWater, units } = row.onHand;
  if (units > 0 && pctAged != null && pctAged > ALARM_AGED_PCT) {
    out.push(`${Math.round(pctAged)}% of on-hand is over ${AGED_DAYS} days (alarm above ${ALARM_AGED_PCT}%).`);
  }
  const gw = group.onHand.avgWater;
  if (units > 0 && avgWater != null && gw != null && avgWater < gw - ALARM_WATER_GAP) {
    out.push(
      `Avg MMR water ${money(avgWater)} is more than ${money(ALARM_WATER_GAP)} worse than the group's ${money(gw)}.`
    );
  }
  return out;
}

/** Score + alarms → verdict. One alarm caps at Caution; two force Pause. */
export function verdictFromScore(
  score: number | null,
  alarms: string[],
  soldCount: number
): { verdict: ScorecardVerdict; reasons: string[] } {
  if (soldCount < SCORE_MIN_SOLD || score == null) {
    return {
      verdict: "small_sample",
      reasons: [`Fewer than ${SCORE_MIN_SOLD} cars sold in this window — too few to score.`, ...alarms],
    };
  }
  const base: ScorecardVerdict =
    score >= SCORE_BUY ? "buy" : score >= SCORE_CAUTION ? "caution" : "pause";
  const scoreLine = `Score ${Math.round(score)} (Buy ${SCORE_BUY}+, Caution ${SCORE_CAUTION}–${SCORE_BUY - 1}, Pause under ${SCORE_CAUTION}).`;
  if (alarms.length >= 2) {
    return { verdict: "pause", reasons: [scoreLine, "Paused by two inventory alarms:", ...alarms] };
  }
  if (alarms.length === 1 && base === "buy") {
    return {
      verdict: "caution",
      reasons: [scoreLine, "Capped at Caution by an inventory alarm:", ...alarms],
    };
  }
  return {
    verdict: base,
    reasons: alarms.length ? [scoreLine, "Inventory alarm:", ...alarms] : [scoreLine],
  };
}

function applyScore(row: ScorecardRow, group: ScorecardRow): void {
  row.scoreParts = scoreParts(row, group);
  row.score = row.sold.soldCount >= SCORE_MIN_SOLD ? weightedScore(row.scoreParts) : null;
  row.alarms = inventoryAlarms(row, group);
  const v = verdictFromScore(row.score, row.alarms, row.sold.soldCount);
  row.verdict = v.verdict;
  row.verdictReasons = v.reasons;
}

function buildRow(
  key: string,
  label: string,
  source_type: AcqSourceType,
  seller: string | null,
  list: ScorecardPurchase[],
  range: ScorecardRange,
  now: Date
): ScorecardRow {
  const soldList = list.filter((p) => isSoldPurchase(p) && inRange(p.sold_date, range, now));
  const sold = rollupSold(key, label, soldList);
  const onHand = computeOnHand(list, now);

  const perDay = sold.soldCount / range.days;
  const daysSupply = perDay > 0 ? onHand.units / perDay : null;

  const bought = list.filter((p) =>
    inRange(p.purchase_date ?? p.created_at?.slice(0, 10), range, now)
  );
  const arbCount = bought.filter(wentToArbitration).length;
  const unwindCount = bought.filter(wasUnwound).length;
  return {
    key,
    label,
    source_type,
    seller,
    sold,
    onHand,
    daysSupply,
    boughtInWindow: bought.length,
    arbCount,
    unwindCount,
    arbPct: bought.length ? (arbCount / bought.length) * 100 : null,
    unwindPct: bought.length ? (unwindCount / bought.length) * 100 : null,
    wholesalePerSold: sold.soldCount ? sold.wholesaleTotalGross / sold.soldCount : null,
    problemPct: bought.length ? ((arbCount + unwindCount) / bought.length) * 100 : null,
    score: null,
    scoreParts: [],
    alarms: [],
    verdict: "small_sample",
    verdictReasons: [],
    sellers: [],
  };
}

/** Every source together: the yardstick each source is scored against. */
export function buildGroupRow(
  purchases: ScorecardPurchase[],
  range: ScorecardRange,
  now = new Date()
): ScorecardRow {
  return buildRow("__group", "Group average", "auction", null, purchases, range, now);
}

/** True when the row has anything to show (sold in window, on hand, or bought in window). */
function hasActivity(r: ScorecardRow): boolean {
  return r.sold.soldCount > 0 || r.onHand.units > 0 || r.boughtInWindow > 0;
}

export function buildSourceScorecard(
  purchases: ScorecardPurchase[],
  window: ScorecardWindow,
  now = new Date()
): ScorecardRow[] {
  const range = resolveScorecardRange(window, purchases, now);
  const group = buildGroupRow(purchases, range, now);

  const byType = new Map<AcqSourceType, ScorecardPurchase[]>();
  for (const p of purchases) {
    const list = byType.get(p.source_type) ?? [];
    list.push(p);
    byType.set(p.source_type, list);
  }
  const types = ACQ_SOURCE_TYPES.filter((t) => byType.has(t));
  for (const t of byType.keys()) if (!types.includes(t)) types.push(t);

  const rows: ScorecardRow[] = [];
  for (const t of types) {
    const list = byType.get(t) ?? [];
    const row = buildRow(t, ACQ_SOURCE_LABELS[t] ?? t, t, null, list, range, now);

    const bySeller = new Map<string, ScorecardPurchase[]>();
    for (const p of list) {
      const sk = sellerKey(p);
      const k = sk.toLowerCase();
      const sl = bySeller.get(k) ?? [];
      sl.push(p);
      bySeller.set(k, sl);
    }
    row.sellers = Array.from(bySeller.entries())
      .map(([k, sl]) => buildRow(`${t}::${k}`, sellerKey(sl[0]!), t, sellerKey(sl[0]!), sl, range, now))
      .filter(hasActivity)
      .sort(
        (a, b) =>
          b.onHand.units + b.sold.soldCount - (a.onHand.units + a.sold.soldCount) ||
          a.label.localeCompare(b.label)
      );

    applyScore(row, group);
    for (const sr of row.sellers) applyScore(sr, group);
    if (hasActivity(row)) rows.push(row);
  }
  return rows;
}

/** Filter used when a scorecard row (or one of its age buckets) is clicked. */
export type ScorecardFilter = {
  source_type: AcqSourceType;
  seller: string | null;
  bucket: AgeBucket | null;
  label: string;
};

export function matchesScorecardFilter(
  p: AcqPurchase,
  f: ScorecardFilter,
  now = new Date()
): boolean {
  if (!isOnHand(p)) return false;
  if (p.source_type !== f.source_type) return false;
  if (f.seller != null && sellerKey(p).toLowerCase() !== f.seller.toLowerCase()) return false;
  if (f.bucket != null) {
    const age = ageSincePurchase(p, now);
    if (age == null || ageBucket(age) !== f.bucket) return false;
  }
  return true;
}
