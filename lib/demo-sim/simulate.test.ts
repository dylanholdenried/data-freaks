import { describe, expect, it } from "vitest";
import { parseVautoExport } from "../inventory-command/parse";
import { addDays, holidays, isWorkingDay } from "./calendar";
import { calibrate } from "./calibrate";
import { Rng } from "./rng";
import { simulate } from "./simulate";
import { STORES } from "./stores";
import { isValidVin, makeVin, vinCheckDigit } from "./vin";

const TODAY = "2026-12-15";
const sim = simulate({ today: TODAY, seed: 1 });

describe("calendar", () => {
  it("knows the dealership holidays", () => {
    const h = holidays(2026);
    expect([...h].sort()).toEqual(["2026-01-01", "2026-05-25", "2026-07-04", "2026-09-07", "2026-11-26", "2026-12-25"]);
    expect(isWorkingDay("2026-12-13")).toBe(false); // Sunday
    expect(isWorkingDay("2026-12-12")).toBe(true); // Saturday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("vin", () => {
  it("computes the check digit of a known VIN", () => {
    expect(vinCheckDigit("1M8GDM9AXKP042788")).toBe("X");
    expect(isValidVin("1M8GDM9AXKP042788")).toBe(true);
  });
  it("makes valid 17-character VINs", () => {
    const rng = new Rng(5);
    for (let i = 0; i < 200; i++) {
      const v = makeVin(rng, "4T1", 2022);
      expect(v).toMatch(/^[A-HJ-NPR-Z0-9]{17}$/);
      expect(isValidVin(v)).toBe(true);
    }
  });
});

describe("simulate", () => {
  it("is deterministic for a seed and date", () => {
    const again = simulate({ today: TODAY, seed: 1 });
    expect(again.deals.length).toBe(sim.deals.length);
    expect(again.deals[100]).toEqual(sim.deals[100]);
  });

  it("covers 12 months ending today", () => {
    const dates = sim.deals.map((d) => d.sale_date).sort();
    expect(dates[0] >= sim.start).toBe(true);
    expect(dates[dates.length - 1] <= TODAY).toBe(true);
    expect(sim.start).toBe("2025-12-16");
  });

  it("gives every deal a valid VIN and a stock number unique within its store", () => {
    const seen = new Set<string>();
    for (const d of sim.deals) {
      expect(isValidVin(d.vin)).toBe(true);
      if (d.status === "dead") continue;
      const key = `${d.store_id}|${d.stock_number.toUpperCase()}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("keeps departments, F&I managers and salespeople inside the deal's store", () => {
    const fiStore = new Map(sim.financeManagers.map((f) => [f.id, f.store_id]));
    const spStore = new Map(sim.salespeople.map((s) => [s.id, s.store_id]));
    const dealStore = new Map(sim.deals.map((d) => [d.id, d.store_id]));
    for (const d of sim.deals) {
      const store = STORES.find((s) => s.storeId === d.store_id)!;
      expect([store.newDeptId, store.usedDeptId]).toContain(d.department_id);
      expect(fiStore.get(d.finance_manager_id)).toBe(d.store_id);
    }
    const shares = new Map<string, number>();
    for (const r of sim.dealSalespeople) {
      expect(spStore.get(r.salesperson_id)).toBe(dealStore.get(r.deal_id));
      shares.set(r.deal_id, (shares.get(r.deal_id) ?? 0) + r.share_percent);
    }
    for (const total of shares.values()) expect(total).toBe(100);
  });

  it("writes inventory files the app's own parser reads", () => {
    const f = sim.snapshots.find((s) => s.date === TODAY)!;
    const units = parseVautoExport(Buffer.from(f.csv, "utf8"), f.date, f.filename);
    expect(units.length).toBeGreaterThan(120);
    expect(units.every((u) => u.stk && u.age !== null && u.cost !== null && u.mmr !== null)).toBe(true);
    const retail = units.filter((u) => u.disp === "retail");
    expect(retail.length).toBeGreaterThan(60);
    expect(retail.every((u) => u.price !== null && u.pom !== null && u.pom > 80 && u.pom < 125)).toBe(true);
    expect(units.some((u) => u.disp === "subprime")).toBe(true);
    expect(units.every((u) => u.dsr === null || u.dsr <= (u.age ?? 0))).toBe(true);
    expect(units.every((u) => u.year && u.make && u.model)).toBe(true);
  });

  it("sells every closed Pre-Owned car from a car that was in that day's inventory file", () => {
    const files = new Map(sim.snapshots.map((s) => [`${s.store_id}|${s.date}`, s.csv]));
    const used = new Set(STORES.map((s) => s.usedDeptId));
    let checked = 0;
    for (const d of sim.deals) {
      if (!used.has(d.department_id) || d.status !== "closed") continue;
      const csv = files.get(`${d.store_id}|${d.sale_date}`);
      if (!csv) continue;
      expect(csv.includes(`\n${d.stock_number},`)).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("has an Acquire purchase in every stage and their events end on that stage", () => {
    const last = new Map<string, string>();
    for (const e of sim.acqStageEvents) last.set(e.purchase_id, e.to_stage);
    for (const p of sim.acqPurchases) expect(last.get(p.id)).toBe(p.stage);
    expect(new Set(sim.acqPurchases.map((p) => p.stage)).size).toBeGreaterThanOrEqual(9);
  });

  it("passes most calibration checks on any seed", () => {
    const misses = calibrate(sim).filter((c) => !c.ok);
    expect(misses.length).toBeLessThanOrEqual(2);
  });
});
