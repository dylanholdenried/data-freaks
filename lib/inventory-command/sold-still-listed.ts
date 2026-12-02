/**
 * "Sold, still in vAuto": a car in today's upload whose VIN matches a closed deal,
 * and which has been in stock since before that sale (age >= days since the sale).
 * Usually an unwound deal never updated in DealerACQ, or a car not marked sold in vAuto.
 * A car re-bought after the sale has a younger age, so it is not flagged. Sales from the
 * last few days are skipped: the upload often lags a sale by a day or two.
 */

/** Days after a sale before a car still in the upload gets flagged. */
export const SOLD_STILL_LISTED_GRACE_DAYS = 3;

export type SoldDealByVin = {
  vin: string;
  store_id: string;
  store_name: string | null;
  stock_number: string | null;
  sale_date: string;
};

export type SoldStillListed = {
  saleDate: string;
  dealStoreId: string;
  dealStoreName: string | null;
  dealStock: string | null;
  daysSinceSale: number;
};

export function normalizeVin(vin: string | null | undefined): string | null {
  const v = (vin ?? "").trim().toUpperCase();
  return v.length === 17 ? v : null;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** Map of stock number → the sale it still shows after (latest qualifying sale wins). */
export function findSoldStillListed(
  units: { stk: string; vin?: string | null; age: number | null }[],
  deals: SoldDealByVin[],
  snapshotDate: string
): Map<string, SoldStillListed> {
  const byVin = new Map<string, SoldDealByVin[]>();
  for (const d of deals) {
    const v = normalizeVin(d.vin);
    if (!v || !d.sale_date) continue;
    const list = byVin.get(v);
    if (list) list.push(d);
    else byVin.set(v, [d]);
  }

  const out = new Map<string, SoldStillListed>();
  for (const u of units) {
    const v = normalizeVin(u.vin);
    if (!v || u.age == null) continue;
    let best: SoldStillListed | null = null;
    for (const d of byVin.get(v) ?? []) {
      const since = daysBetween(d.sale_date, snapshotDate);
      if (since < SOLD_STILL_LISTED_GRACE_DAYS || u.age < since) continue;
      if (!best || d.sale_date > best.saleDate) {
        best = {
          saleDate: d.sale_date,
          dealStoreId: d.store_id,
          dealStoreName: d.store_name,
          dealStock: d.stock_number,
          daysSinceSale: since,
        };
      }
    }
    if (best) out.set(u.stk, best);
  }
  return out;
}

/** Hover / label text, e.g. "Sold Nov 13 at Jim Butler Linn as 4046 (19 days ago)". */
export function soldStillListedText(s: SoldStillListed, thisStoreId: string): string {
  const d = new Date(`${s.saleDate.slice(0, 10)}T00:00:00Z`);
  const when = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const where =
    s.dealStoreId !== thisStoreId && s.dealStoreName ? ` at ${s.dealStoreName}` : "";
  const as = s.dealStock ? ` as ${s.dealStock}` : "";
  const ago = s.daysSinceSale === 1 ? "1 day ago" : `${s.daysSinceSale} days ago`;
  return `Sold ${when}${where}${as} (${ago}) but still in the inventory upload`;
}
