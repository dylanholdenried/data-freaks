/** Date helpers for the simulator. Dates are plain "YYYY-MM-DD" strings (no time zone). */

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000
  );
}

export function dayOfWeek(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

export function monthOf(iso: string): number {
  return Number(iso.slice(5, 7));
}

export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
}

/** nth weekday (0=Sun) of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const last = new Date(Date.UTC(year, month, 0));
  last.setUTCDate(last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
  return last.toISOString().slice(0, 10);
}

/** Days dealerships close: New Year's, Memorial Day, July 4, Labor Day, Thanksgiving, Christmas. */
export function holidays(year: number): Set<string> {
  return new Set([
    `${year}-01-01`,
    nthWeekday(year, 5, 1, -1),
    `${year}-07-04`,
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4),
    `${year}-12-25`,
  ]);
}

/** Open for sales: not a Sunday and not a holiday. */
export function isWorkingDay(iso: string): boolean {
  return dayOfWeek(iso) !== 0 && !holidays(yearOf(iso)).has(iso);
}

/** Relative sales volume by month (1 = average). Slow January, tax-season spring, strong December. */
export const MONTH_SEASONALITY: Record<number, number> = {
  1: 0.8, 2: 0.95, 3: 1.15, 4: 1.08, 5: 1.05, 6: 1.0, 7: 1.0, 8: 1.02, 9: 0.92, 10: 0.95,
  11: 0.98, 12: 1.12,
};

/** Relative volume by weekday: Saturday is the big day. */
export const WEEKDAY_WEIGHT = [0, 0.85, 0.85, 0.9, 0.95, 1.1, 1.55];
