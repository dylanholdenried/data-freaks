/**
 * Brake Plus math: pay weeks, commission, and percent sold.
 *
 * Rules (Dylan, 12/14/2026):
 * - A car lands in the pay week its deal was CLOSED. Each store has its own pay week:
 *   Thursday to Wednesday by default; Linn runs Wednesday to Tuesday (12/16).
 * - Commission is $50 a car, and $100 for cars closed in December 2026 and January 2027.
 * - The Brake Plus commission can be split differently than the deal itself.
 * - Every department counts equally in the percentages.
 *
 * Dates are plain YYYY-MM-DD strings (Central calendar days), compared as text.
 */

export const GREEN_AT = 0.75; // the goal
export const YELLOW_AT = 0.55;

const NORMAL_RATE = 50;
const PROMO_RATES: { from: string; to: string; rate: number }[] = [
  { from: "2026-12-01", to: "2027-01-31", rate: 100 },
];

export type BrakePlusSplit = {
  salesperson_id: string;
  share_percent: number | null;
  /** Share of the Brake Plus commission; null = same as share_percent. */
  brake_plus_percent: number | null;
};

export type BrakePlusDeal = {
  id: string;
  status: string;
  sale_date: string;
  closed_on: string | null;
  brake_plus: boolean | null;
  stock_number: string | null;
  customer_last_name: string | null;
  vehicle: string;
  department: string;
  splits: BrakePlusSplit[];
};

/** The parts of a deal the math needs. */
export type CountedDeal = Pick<
  BrakePlusDeal,
  "status" | "sale_date" | "closed_on" | "brake_plus" | "splits"
>;

export type Range = { from: string; to: string };

// ── Dates ─────────────────────────────────────────────────────────────────────

function toUtc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, as stores.brake_plus_week_starts_on. */
export const THURSDAY = 4;

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Thursday to Wednesday" */
export function weekLabel(startsOn: number): string {
  return `${DAY_NAMES[startsOn]} to ${DAY_NAMES[(startsOn + 6) % 7]}`;
}

/** "Thu" */
export function dayAbbrev(date: string): string {
  return DAY_NAMES[toUtc(date).getUTCDay()].slice(0, 3);
}

/** The first day of the pay week containing `date`. */
export function payWeekStart(date: string, startsOn: number = THURSDAY): string {
  const daysIn = (toUtc(date).getUTCDay() - startsOn + 7) % 7;
  return addDays(date, -daysIn);
}

/** Seven days from the week's first day, cut short if the store started Brake Plus mid-week. */
export function payWeekRange(weekStart: string, launch: string): Range {
  return { from: weekStart < launch ? launch : weekStart, to: addDays(weekStart, 6) };
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Every pay week from launch through today, newest first. */
export function payWeeks(launch: string, today: string, startsOn: number = THURSDAY): string[] {
  const first = payWeekStart(launch, startsOn);
  const weeks: string[] = [];
  for (let w = payWeekStart(today < launch ? launch : today, startsOn); w >= first; w = addDays(w, -7)) {
    weeks.push(w);
  }
  return weeks;
}

// ── Commission ────────────────────────────────────────────────────────────────

export function commissionRate(closedOn: string): number {
  return PROMO_RATES.find((p) => closedOn >= p.from && closedOn <= p.to)?.rate ?? NORMAL_RATE;
}

/** A person's part of the deal, 0 to 1. Used for car counts and percent sold. */
export function dealShare(split: BrakePlusSplit): number {
  return Number(split.share_percent ?? 0) / 100;
}

/** A person's part of the Brake Plus commission, 0 to 1. */
export function brakePlusShare(split: BrakePlusSplit): number {
  return Number(split.brake_plus_percent ?? split.share_percent ?? 0) / 100;
}

// ── Which deals count ─────────────────────────────────────────────────────────

/**
 * Every deal closed since the store started Brake Plus counts, whenever the car was sold:
 * an open deal can still be sold Brake Plus. Deals first closed before that never could.
 */
export function isEligible(deal: CountedDeal, launch: string): boolean {
  return deal.closed_on === null || deal.closed_on >= launch || deal.brake_plus === true;
}

export function closedIn<T extends CountedDeal>(deals: T[], range: Range, launch: string): T[] {
  return deals.filter(
    (d) =>
      d.status === "closed" &&
      d.closed_on !== null &&
      d.closed_on >= range.from &&
      d.closed_on <= range.to &&
      isEligible(d, launch)
  );
}

/** Booked but not closed yet: not payable, shown so nobody wonders where a car went. */
export function waitingToClose(deals: BrakePlusDeal[], launch: string): BrakePlusDeal[] {
  return deals.filter(
    (d) => (d.status === "pending" || d.status === "delivered") && isEligible(d, launch)
  );
}

// ── Totals ────────────────────────────────────────────────────────────────────

export type Tally = {
  /** Cars closed, by deal split. */
  cars: number;
  /** Of those cars, how many had Brake Plus, by deal split. Only used for the percent. */
  carsWithBrakePlus: number;
  /** Brake Plus cars credited for pay, by Brake Plus split. */
  units: number;
  pay: number;
  unitsByDay: Record<string, number>;
};

export type Board = { total: Tally; bySalesperson: Map<string, Tally> };

const emptyTally = (): Tally => ({
  cars: 0,
  carsWithBrakePlus: 0,
  units: 0,
  pay: 0,
  unitsByDay: {},
});

export function buildBoard(deals: CountedDeal[], range: Range, launch: string): Board {
  const total = emptyTally();
  const bySalesperson = new Map<string, Tally>();

  for (const deal of closedIn(deals, range, launch)) {
    const day = deal.closed_on!;
    const rate = commissionRate(day);
    total.cars += 1;
    if (deal.brake_plus) {
      total.carsWithBrakePlus += 1;
      total.units += 1;
      total.pay += rate;
      total.unitsByDay[day] = (total.unitsByDay[day] ?? 0) + 1;
    }

    for (const split of deal.splits) {
      let t = bySalesperson.get(split.salesperson_id);
      if (!t) bySalesperson.set(split.salesperson_id, (t = emptyTally()));
      t.cars += dealShare(split);
      if (!deal.brake_plus) continue;
      const credit = brakePlusShare(split);
      t.carsWithBrakePlus += dealShare(split);
      t.units += credit;
      t.pay += credit * rate;
      t.unitsByDay[day] = (t.unitsByDay[day] ?? 0) + credit;
    }
  }
  return { total, bySalesperson };
}

/** Null when no cars were closed (a blank, not 0%). */
export function percentSold(t: Pick<Tally, "cars" | "carsWithBrakePlus"> | undefined): number | null {
  return t && t.cars > 0 ? t.carsWithBrakePlus / t.cars : null;
}

export type Tone = "green" | "yellow" | "red";

export function percentTone(percent: number | null): Tone | null {
  if (percent === null) return null;
  if (percent >= GREEN_AT) return "green";
  return percent >= YELLOW_AT ? "yellow" : "red";
}

/** Whole percent to show. Never rounds up into the next color: 74.6% reads 74%, not a yellow 75%. */
export function wholePercent(percent: number): number {
  const rounded = Math.round(percent * 100);
  return percentTone(rounded / 100) === percentTone(percent) ? rounded : rounded - 1;
}
