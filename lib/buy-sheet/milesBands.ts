/** Mileage bands the Buy Sheet looks for sweet spots in. Shared with the Profit Center cohort filter. */

export type MilesBand = { id: string; label: string; min: number; max: number | null };

export const MILES_BANDS: MilesBand[] = [
  { id: "0-15k", label: "Under 15k", min: 0, max: 14_999 },
  { id: "15-36k", label: "15k–36k", min: 15_000, max: 35_999 },
  { id: "36-60k", label: "36k–60k", min: 36_000, max: 59_999 },
  { id: "60-90k", label: "60k–90k", min: 60_000, max: 89_999 },
  { id: "90-120k", label: "90k–120k", min: 90_000, max: 119_999 },
  { id: "120k+", label: "120k+", min: 120_000, max: null },
];

export const LAST_MILES_BAND = MILES_BANDS.length - 1;

/** Index into MILES_BANDS, or null with no usable odometer. */
export function milesBandIndex(odometer: number | null | undefined): number | null {
  if (odometer == null || !Number.isFinite(odometer) || odometer < 0) return null;
  const i = MILES_BANDS.findIndex((b) => b.max == null || odometer <= b.max);
  return i < 0 ? null : i;
}

function k(n: number): string {
  return `${Math.round(n / 1000)}k`;
}

/** "36k–60k", "Under 60k", "60k+" or "Any miles", for bands from..to (inclusive). */
export function milesRangeLabel(from: number, to: number): string {
  if (from <= 0 && to >= LAST_MILES_BAND) return "Any miles";
  if (from === to) return MILES_BANDS[from]!.label;
  if (from <= 0) return `Under ${k(MILES_BANDS[to]!.max! + 1)}`;
  if (to >= LAST_MILES_BAND) return `${k(MILES_BANDS[from]!.min)}+`;
  return `${k(MILES_BANDS[from]!.min)}–${k(MILES_BANDS[to]!.max! + 1)}`;
}

/** Band ids from..to, for links into the Profit Center cohort page. */
export function milesBandIds(from: number, to: number): string[] {
  return MILES_BANDS.slice(Math.max(0, from), Math.min(LAST_MILES_BAND, to) + 1).map(
    (b) => b.id
  );
}
