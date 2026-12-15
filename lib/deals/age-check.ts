/**
 * A deal's "age" is how many days the car sat in stock before it sold. Anything over a
 * year is almost always a typo (one Centralia deal was saved as 69,601 days), and a single
 * typo skews every average turn in Profit Center. The deal form asks the user to confirm
 * such an age before it will save.
 */
export const AGE_CONFIRM_OVER_DAYS = 365;

/** The age as typed, or null when it is blank or not a whole number. */
export function parseAgeDays(value: string): number | null {
  const s = value.trim();
  if (!/^\d+$/.test(s)) return null;
  return parseInt(s, 10);
}

/** True when the typed age is over a year and needs the user's confirmation. */
export function ageNeedsConfirm(value: string): boolean {
  const n = parseAgeDays(value);
  return n != null && n > AGE_CONFIRM_OVER_DAYS;
}

/** "about 190 years" / "about 1.5 years": how long the typed age really is. */
export function describeAgeYears(days: number): string {
  const years = days / 365;
  const shown = years >= 10 ? Math.round(years).toLocaleString("en-US") : years.toFixed(1);
  return `about ${shown} years`;
}

/** The message shown when the user tries to save without confirming. */
export function ageConfirmError(value: string): string | null {
  const n = parseAgeDays(value);
  if (n == null || n <= AGE_CONFIRM_OVER_DAYS) return null;
  return `Age is ${n.toLocaleString("en-US")} days (${describeAgeYears(n)}). Check it, or tick "This age is correct" under the Age box.`;
}
