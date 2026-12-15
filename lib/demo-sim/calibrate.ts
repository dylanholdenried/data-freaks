/**
 * Checks the simulated data against the demo targets (docs/demo/BUILD-PLAN.md). Each check gives
 * the number found and whether it is inside the target range; the loader refuses to load data
 * that misses.
 */
import { daysBetween } from "./calendar";
import { STORES } from "./stores";
import type { SimResult } from "./types";

export type Check = { name: string; value: number; min: number; max: number; ok: boolean };

function avg(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function check(name: string, value: number, min: number, max: number): Check {
  return { name, value: Math.round(value * 10) / 10, min, max, ok: value >= min && value <= max };
}

export function calibrate(sim: SimResult): Check[] {
  const checks: Check[] = [];
  const sold = sim.deals.filter((d) => d.status !== "dead");
  // Whole months only: skip the first (partial) month and the current one.
  const months = [...new Set(sold.map((d) => d.sale_date.slice(0, 7)))].sort().slice(1, -1);
  const lastSnap = new Map<string, string>();
  for (const s of sim.snapshots) if (s.date === sim.today) lastSnap.set(s.store_id, s.csv);

  for (const store of STORES) {
    for (const [label, dept] of [["New", store.newDeptId], ["Used", store.usedDeptId]] as const) {
      const rows = sold.filter((d) => d.department_id === dept);
      const perMonth = months.map((m) => rows.filter((d) => d.sale_date.startsWith(m)).length);
      checks.push(check(`${store.brand} ${label}: sales per month`, avg(perMonth), 85, 125));
      checks.push(check(`${store.brand} ${label}: avg back`, avg(rows.map((d) => d.back_profit)), 1450, 2100));
      if (label === "New") {
        checks.push(check(`${store.brand} New: avg front`, avg(rows.map((d) => d.front_profit)), 0, 500));
      } else {
        checks.push(check(`${store.brand} Used: avg front`, avg(rows.map((d) => d.front_profit)), 1150, 1700));
        const before = rows.filter((d) => d.sale_date < sim.acqStart);
        const after = rows.filter((d) => daysBetween(sim.acqStart, d.sale_date) >= 90);
        checks.push(check(`${store.brand} Used: avg age before Acquire`, avg(before.map((d) => d.age)), 38, 52));
        checks.push(check(`${store.brand} Used: avg age, 90+ days into Acquire`, avg(after.map((d) => d.age)), 34, 48));
        checks.push(check(`${store.brand} Used: days faster since Acquire`, avg(before.map((d) => d.age)) - avg(after.map((d) => d.age)), -2, 12));
        const csv = lastSnap.get(store.storeId) ?? "";
        const units = csv.split("\n").slice(1).filter((l) => !l.includes(",Wholesale,")).length;
        checks.push(check(`${store.brand} Used: cars in stock today`, units, 122, 162));
      }
    }
  }
  const byFinance = (t: string) => sold.filter((d) => d.finance_type === t).length / sold.length;
  checks.push(check("Prime share %", byFinance("prime") * 100, 45, 65));
  checks.push(check("Subprime share %", byFinance("subprime") * 100, 12, 26));
  checks.push(check("Cash share %", byFinance("cash") * 100, 10, 20));
  checks.push(check("Lease share %", byFinance("lease") * 100, 6, 16));

  // Used cars by source, whole group, whole year: Dylan's ranking (12/15).
  const usedDepts = new Set(STORES.map((s) => s.usedDeptId));
  const used = sold.filter((d) => usedDepts.has(d.department_id));
  const tradeIds = new Set(sim.trades.map((t) => t.deal_id));
  const src = (name: string) => used.filter((d) => d.acquisition_source === name);
  const front = (name: string) => avg(src(name).map((d) => d.front_profit));
  const back = (name: string) => avg(src(name).map((d) => d.back_profit));
  const acq = src("DealerACQ Purchase");
  checks.push(check("New Car Trade: avg front", front("New Car Trade"), 1750, 2250));
  checks.push(check("New Car Trade: avg back", back("New Car Trade"), 1500, 1900));
  checks.push(check("DealerACQ: avg front", front("DealerACQ Purchase"), 1300, 1650));
  checks.push(check("DealerACQ: avg back", back("DealerACQ Purchase"), 1900, 2300));
  checks.push(check("DealerACQ: avg days from purchase", avg(acq.map((d) => d.age)), 40, 50));
  checks.push(check("DealerACQ: trade %", (acq.filter((d) => tradeIds.has(d.id)).length / Math.max(1, acq.length)) * 100, 38, 60));
  checks.push(check("Used Car Trade: avg front", front("Used Car Trade"), 1050, 1550));
  checks.push(check("Used Car Trade: avg back", back("Used Car Trade"), 1150, 1550));
  checks.push(check("Auction: avg front", front("Auction"), 600, 1000));
  checks.push(check("Auction: avg back", back("Auction"), 1400, 1800));
  const ranked =
    front("New Car Trade") > front("DealerACQ Purchase") &&
    front("DealerACQ Purchase") > front("Used Car Trade") &&
    front("Used Car Trade") > front("Auction");
  checks.push(check("Front ranking: NCT > DealerACQ > UCT > Auction", ranked ? 1 : 0, 1, 1));
  // More cars in means more out: used sales per month, from month 3 of DealerACQ vs before it.
  const volume = (keep: (m: string) => boolean) =>
    avg(months.filter(keep).map((m) => used.filter((d) => d.sale_date.startsWith(m)).length));
  const beforeVol = volume((m) => `${m}-31` < sim.acqStart);
  const afterVol = volume((m) => daysBetween(sim.acqStart, `${m}-01`) >= 60);
  checks.push(check("Used volume lift since DealerACQ %", (afterVol / Math.max(1, beforeVol) - 1) * 100, 3, 25));

  const acqMonths = [...new Set(sim.acqPurchases.map((p) => p.purchase_date.slice(0, 7)))].sort().slice(1, -1);
  const acqPerMonth = acqMonths.map((m) => sim.acqPurchases.filter((p) => p.purchase_date.startsWith(m)).length);
  checks.push(check("Acquire purchases per month", avg(acqPerMonth), 45, 62));
  const stages = new Set(sim.acqPurchases.map((p) => p.stage));
  checks.push(check("Acquire stages represented", stages.size, 9, 11));
  return checks;
}
