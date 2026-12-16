import { describe, expect, it } from "vitest";
import { computeImpact, impactLoadFrom, isAcquireSourceName, statsFor, type ImpactDeal, type ImpactPurchase } from "./impact";

let n = 0;
function deal(p: Partial<ImpactDeal> & { sale_date: string }): ImpactDeal {
  n += 1;
  return {
    id: `d${n}`, store_id: "s1", stock_number: `S${n}`, acquisition_source: "Auction",
    front_profit: 1000, back_profit: 1500, age: 40, hasTrade: false, ...p,
  };
}

function purchase(p: Partial<ImpactPurchase> & { purchase_date: string }): ImpactPurchase {
  return { store_id: "s1", retail_store_id: "s1", exit_strategy: null, stock_number: null, created_at: `${p.purchase_date}T12:00:00Z`, ...p };
}

describe("impact", () => {
  it("returns null before any DealerACQ purchase", () => {
    expect(computeImpact({ deals: [deal({ sale_date: "2026-03-01" })], purchases: [], storeIds: ["s1"], today: "2026-06-01" })).toBeNull();
  });

  it("compares the same number of days before and since the first purchase", () => {
    const purchases = [purchase({ purchase_date: "2026-04-01", stock_number: "ACQ1" })];
    const deals = [
      deal({ sale_date: "2026-01-15" }), // before the before-window: ignored
      deal({ sale_date: "2026-03-10", front_profit: 800, back_profit: 1400 }),
      deal({ sale_date: "2026-03-31", front_profit: 1200, back_profit: 1600, age: 70 }),
      deal({ sale_date: "2026-04-20", stock_number: "acq1 ", acquisition_source: "Auction", front_profit: 1500, back_profit: 2000, hasTrade: true }),
      deal({ sale_date: "2026-04-25", front_profit: 900, back_profit: 1500 }),
      deal({ sale_date: "2026-04-28", store_id: "s2" }), // other store: ignored
    ];
    const out = computeImpact({ deals, purchases, storeIds: ["s1"], today: "2026-04-30" })!;
    expect(out.start).toBe("2026-04-01");
    expect(out.sinceDays).toBe(30);
    expect(out.before.from).toBe("2026-03-02");
    expect(out.before.to).toBe("2026-03-31");
    expect(out.before.stats.sold).toBe(2);
    expect(out.before.stats.avgTotal).toBe(2500);
    expect(out.before.stats.over60Pct).toBe(50);
    expect(out.since.stats.sold).toBe(2);
    expect(out.acquire.sold).toBe(1);
    expect(out.acquire.avgTotal).toBe(3500);
    expect(out.acquire.tradePct).toBe(100);
    expect(out.others.sold).toBe(1);
    expect(out.bySource[0].source).toBe("DealerACQ");
    expect(out.bySource[0].isAcquire).toBe(true);
    expect(out.months.map((m) => m.month)).toEqual(["2026-03", "2026-04"]);
    expect(out.months[0].partial).toBe(true); // window starts Mar 2
    expect(out.months[1]).toMatchObject({ acquire: 1, other: 1, partial: true, isStart: true });
  });

  it("shortens the before window to the history there is", () => {
    const purchases = [purchase({ purchase_date: "2026-04-01" })];
    const deals = [deal({ sale_date: "2026-03-20" }), deal({ sale_date: "2026-05-01" })];
    const out = computeImpact({ deals, purchases, storeIds: ["s1"], today: "2026-06-29" })!;
    expect(out.before.from).toBe("2026-03-20");
    expect(out.before.days).toBe(12);
  });

  it("counts a transferred purchase at the store that retails it, and source names as DealerACQ", () => {
    const purchases = [purchase({ purchase_date: "2026-04-01", store_id: "s2", retail_store_id: "s1", exit_strategy: "internal_transfer", stock_number: "T9" })];
    const deals = [
      deal({ sale_date: "2026-04-10", stock_number: "T9" }),
      deal({ sale_date: "2026-04-11", acquisition_source: "DealerACQ Purchase" }),
      deal({ sale_date: "2026-04-12" }),
    ];
    const out = computeImpact({ deals, purchases, storeIds: ["s1"], today: "2026-04-30" })!;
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
  });

  it("loads far enough back for a full before window, at most two years", () => {
    expect(impactLoadFrom("2026-04-01", "2026-04-30")).toBe("2026-03-02");
    expect(impactLoadFrom("2020-01-01", "2026-04-30")).toBe("2018-01-01");
  });
});
