import { describe, expect, it } from "vitest";
import {
  computeImpact,
  impactGaps,
  impactLoadFrom,
  isAcquireSourceName,
  statsFor,
  statsForParts,
  yearEarlier,
  type ImpactDeal,
  type ImpactPurchase,
  type ImpactStore,
} from "./impact";

let n = 0;
function deal(p: Partial<ImpactDeal> & { sale_date: string }): ImpactDeal {
  n += 1;
  return {
    id: `d${n}`, store_id: "s1", stock_number: `S${n}`, acquisition_source: "Auction",
    front_profit: 1000, back_profit: 1500, age: 40, hasTrade: false, ...p,
  };
}

function purchase(p: Partial<ImpactPurchase> & { purchase_date: string | null }): ImpactPurchase {
  return { store_id: "s1", retail_store_id: "s1", exit_strategy: null, stock_number: null, created_at: "2026-01-01T12:00:00Z", ...p };
}

const S1: ImpactStore = { id: "s1", name: "Linn", start: "2026-04-01" };

describe("impact", () => {
  it("returns null when no selected store has a start date", () => {
    const out = computeImpact({
      deals: [deal({ sale_date: "2026-03-01" })], purchases: [],
      stores: [{ id: "s1", name: "Kia", start: null }], today: "2026-06-01",
    });
    expect(out).toBeNull();
  });

  it("compares with the days just before when there's no history a year back", () => {
    const purchases = [purchase({ purchase_date: "2026-04-03", stock_number: "ACQ1" })];
    const deals = [
      deal({ sale_date: "2026-01-15" }), // before the before-window: ignored
      deal({ sale_date: "2026-03-10", front_profit: 800, back_profit: 1400 }),
      deal({ sale_date: "2026-03-31", front_profit: 1200, back_profit: 1600, age: 70 }),
      deal({ sale_date: "2026-04-20", stock_number: "acq1 ", front_profit: 1500, back_profit: 2000, hasTrade: true }),
      deal({ sale_date: "2026-04-25", front_profit: 900, back_profit: 1500 }),
      deal({ sale_date: "2026-04-28", store_id: "s2" }), // store not selected: ignored
    ];
    const out = computeImpact({ deals, purchases, stores: [S1], today: "2026-04-30" })!;
    expect(out.start).toBe("2026-04-01"); // the store's start date, not its first purchase
    expect(out.lastYearAvailable).toBe(false);
    expect(out.compare).toBe("before");
    expect(out.sinceDays).toBe(30);
    expect(out.before).toMatchObject({ from: "2026-03-02", to: "2026-03-31", days: 30 });
    expect(out.before.stats.sold).toBe(2);
    expect(out.before.stats.avgTotal).toBe(2500);
    expect(out.before.stats.over60Pct).toBe(50);
    expect(out.since.stats.sold).toBe(2);
    expect(out.acquire).toMatchObject({ sold: 1, avgTotal: 3500, tradePct: 100 });
    expect(out.others.sold).toBe(1);
    expect(out.bySource[0]).toMatchObject({ source: "DealerACQ", isAcquire: true });
    expect(out.months.map((m) => m.month)).toEqual(["2026-03", "2026-04"]);
    expect(out.months[0].partial).toBe(true);
    expect(out.months[1]).toMatchObject({ acquire: 1, other: 1, partial: true, isStart: true });
  });

  it("compares with the same days last year when the history reaches back", () => {
    const deals = [
      deal({ sale_date: "2025-03-20" }), // history starts here
      deal({ sale_date: "2025-04-10", front_profit: 500, back_profit: 1000 }),
      deal({ sale_date: "2025-05-10" }), // after last year's window: ignored
      deal({ sale_date: "2026-03-15" }), // just before the start: not used for last year
      deal({ sale_date: "2026-04-10", front_profit: 2000, back_profit: 2000 }),
    ];
    const out = computeImpact({ deals, purchases: [], stores: [S1], today: "2026-04-30" })!;
    expect(out.lastYearAvailable).toBe(true);
    expect(out.compare).toBe("last_year");
    expect(out.before).toMatchObject({ from: "2025-04-01", to: "2025-04-30", days: 30 });
    expect(out.before.stats.avgTotal).toBe(1500);
    expect(out.since.stats.avgTotal).toBe(4000);
    expect(out.months[0].month).toBe("2025-04");
    // The "just before" view is still there on request.
    const before = computeImpact({ deals, purchases: [], stores: [S1], today: "2026-04-30", compare: "before" })!;
    expect(before.compare).toBe("before");
    expect(before.before.stats.sold).toBe(1);
  });

  it("splits each store at its own date and adds up monthly rates", () => {
    const stores: ImpactStore[] = [
      { id: "s1", name: "Linn", start: "2026-04-01" },
      { id: "s2", name: "Centralia", start: "2026-04-16" },
      { id: "s3", name: "Kia", start: null },
    ];
    const deals = [
      deal({ sale_date: "2026-04-05", store_id: "s1" }), // since, s1
      deal({ sale_date: "2026-04-05", store_id: "s2" }), // before, s2
      deal({ sale_date: "2026-04-20", store_id: "s2" }), // since, s2
      deal({ sale_date: "2026-04-20", store_id: "s3" }), // no start date: left out
    ];
    const out = computeImpact({ deals, purchases: [], stores, today: "2026-04-30", compare: "before" })!;
    expect(out.included.map((s) => s.name)).toEqual(["Linn", "Centralia"]);
    expect(out.excluded.map((s) => s.name)).toEqual(["Kia"]);
    expect(out.sameStart).toBe(false);
    expect(out.start).toBe("2026-04-01");
    expect(out.since.stats.sold).toBe(2);
    // 1 car in s1's 30 days + 1 car in s2's 15 days
    expect(out.since.stats.perMonth).toBeCloseTo(30.4 / 30 + 30.4 / 15);
    expect(out.before.stats.sold).toBe(1);
  });

  it("counts a transferred purchase at the store that retails it, and source names as DealerACQ", () => {
    const purchases = [purchase({ purchase_date: "2026-04-01", store_id: "s2", retail_store_id: "s1", exit_strategy: "internal_transfer", stock_number: "T9" })];
    const deals = [
      deal({ sale_date: "2026-04-10", stock_number: "T9" }),
      deal({ sale_date: "2026-04-11", acquisition_source: "DealerACQ Purchase" }),
      deal({ sale_date: "2026-04-12" }),
    ];
    const out = computeImpact({ deals, purchases, stores: [S1], today: "2026-04-30" })!;
    expect(out.acquire.sold).toBe(2);
    expect(out.others.sold).toBe(1);
  });

  it("reads source names", () => {
    expect(isAcquireSourceName("DealerACQ Purchase")).toBe(true);
    expect(isAcquireSourceName("Acquire")).toBe(true);
    expect(isAcquireSourceName("Auction")).toBe(false);
  });

  it("works out per-month figures from days", () => {
    const s = statsFor([deal({ sale_date: "2026-01-01" }), deal({ sale_date: "2026-01-02" })], 30.4);
    expect(s.perMonth).toBeCloseTo(2);
    expect(s.grossPerMonth).toBeCloseTo(5000);
    expect(statsFor([], 0).perMonth).toBeNull();
    expect(statsForParts([]).sold).toBe(0);
  });

  it("finds the same day a year earlier", () => {
    expect(yearEarlier("2026-08-01")).toBe("2025-08-01");
    expect(yearEarlier("2028-02-29")).toBe("2027-02-28");
  });

  it("loads far enough back for both comparisons, at most 800 days", () => {
    expect(impactLoadFrom(["2026-08-01"], "2026-12-16")).toBe("2025-08-01");
    expect(impactLoadFrom(["2026-08-01", "2026-10-01"], "2026-12-16")).toBe("2025-08-01");
    expect(impactLoadFrom(["2024-01-01"], "2026-12-16")).toBe("2024-10-07");
    expect(impactLoadFrom([], "2026-12-16")).toBeNull();
    expect(impactLoadFrom(["2027-01-01"], "2026-12-16")).toBeNull();
  });

  it("lists gaps worth fixing before showing a dealer", () => {
    const stores: ImpactStore[] = [
      { id: "s1", name: "Linn", start: "2026-08-01" },
      { id: "s2", name: "Centralia", start: "2026-08-01" },
    ];
    const purchases = [
      purchase({ purchase_date: "2026-11-18", store_id: "s1", retail_store_id: "s1" }),
      purchase({ purchase_date: null, store_id: "s1", retail_store_id: "s1" }),
      purchase({ purchase_date: "2026-12-08", store_id: "s2", retail_store_id: "s2" }),
      purchase({ purchase_date: null, store_id: "s9", retail_store_id: "s9" }), // other store
    ];
    const gaps = impactGaps({ purchases, stores, today: "2026-12-16" });
    expect(gaps.missingPurchaseDate).toBe(1);
    expect(gaps.quietStores).toEqual([{ name: "Linn", lastPurchase: "2026-11-18" }]);
  });
});
