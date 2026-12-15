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
        checks.push(check(`${store.brand} Used: avg front`, avg(rows.map((d) => d.front_profit)), 1450, 2100));
        const before = rows.filter((d) => d.sale_date < sim.acqStart);
        const after = rows.filter((d) => daysBetween(sim.acqStart, d.sale_date) >= 90);
        checks.push(check(`${store.brand} Used: avg age before Acquire`, avg(before.map((d) => d.age)), 41, 56));
        checks.push(check(`${store.brand} Used: avg age, 90+ days into Acquire`, avg(after.map((d) => d.age)), 28, 42));
        checks.push(check(`${store.brand} Used: days faster since Acquire`, avg(before.map((d) => d.age)) - avg(after.map((d) => d.age)), 5, 20));
        const csv = lastSnap.get(store.storeId) ?? "";
        const units = csv.split("\n").slice(1).filter((l) => !l.includes(",Wholesale,")).length;
        checks.push(check(`${store.brand} Used: cars in stock today`, units, 122, 158));
      }
    }
  }
  const byFinance = (t: string) => sold.filter((d) => d.finance_type === t).length / sold.length;
  checks.push(check("Prime share %", byFinance("prime") * 100, 45, 65));
  checks.push(check("Subprime share %", byFinance("subprime") * 100, 12, 26));
  checks.push(check("Cash share %", byFinance("cash") * 100, 10, 20));
  checks.push(check("Lease share %", byFinance("lease") * 100, 6, 16));

  const acqMonths = [...new Set(sim.acqPurchases.map((p) => p.purchase_date.slice(0, 7)))].sort().slice(1, -1);
  const acqPerMonth = acqMonths.map((m) => sim.acqPurchases.filter((p) => p.purchase_date.startsWith(m)).length);
  checks.push(check("Acquire purchases per month", avg(acqPerMonth), 24, 31));
  const stages = new Set(sim.acqPurchases.map((p) => p.stage));
  checks.push(check("Acquire stages represented", stages.size, 9, 11));
  return checks;
}
