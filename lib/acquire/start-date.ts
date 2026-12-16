/**
 * The DealerACQ start date on a store (stores.acquire_start_date): the day DealerACQ began
 * buying for it. The Impact tab splits the store's results before and after this date.
 */

/** Reads a YYYY-MM-DD date from a form. Blank means "not started" (null). */
export function parseAcquireStartDate(raw: FormDataEntryValue | null): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error("DealerACQ start date must be a date like 2026-08-01");
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
    throw new Error("DealerACQ start date is not a real date");
  }
  if (y < 2020 || y > 2100) throw new Error("DealerACQ start date is out of range");
  return value;
}
