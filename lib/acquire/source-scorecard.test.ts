import { describe, expect, it } from "vitest";
import {
  buildSourceScorecard,
  computeOnHand,
  matchesScorecardFilter,
  mmrWaterOf,
  resolveScorecardRange,
  verdictFromScore,
  type ScorecardPurchase,
} from "./source-scorecard";

const NOW = new Date("2026-12-01T12:00:00");

let seq = 0;
function car(over: Partial<ScorecardPurchase>): ScorecardPurchase {
  seq += 1;
  return {
    id: `p${seq}`,
    store_id: "s1",
    dealer_group_id: "g1",
    stage: "frontline",
    on_hold: false,
    transport_scheduled: false,
    is_incoming: false,
    buyer_id: null,
    stock_number: null,
    vin: null,
    vehicle_year: null,
    vehicle_make: null,
    vehicle_model: null,
    vehicle_trim: null,
    color: null,
    body_style: null,
    drivetrain: null,
    odometer: null,
    source_type: "auction",
    auction_house: null,
    seller_name: "OVE",
    cr_grade: null,
    purchase_date: "2026-11-21",
    purchase_price: null,
    auction_fees: null,
    transport_cost: null,
    recon_estimate: null,
    recon_cost: null,
    purchase_mmr: null,
    purchase_jd: null,
    live_matched: false,
    live_cost: null,
    live_mmr: null,
    live_jd: null,
    live_price: null,
    live_pom: null,
    live_photo_count: null,
    live_synced_at: null,
    frozen_mmr: null,
    frozen_jd: null,
    frozen_at: null,
    delivery_date: null,
    recon_description_done: false,
    recon_merchandising_done: false,
    recon_frontline_done: false,
    frontline_date: null,
    website_price: null,
    sold_date: null,
    sold_price: null,
    front_gross: null,
    back_gross: null,
    total_gross: null,
    reported_front_gross: null,
    reported_back_gross: null,
    pack_amount: null,
    buy_fee: null,
    retail_store_id: null,
    retail_sold_date: null,
    next_store_profit: null,
    exit_strategy: null,
    has_trade: false,
    trade_stock_number: null,
    trade_vin: null,
    trade_year: null,
    trade_make: null,
    trade_model: null,
    trade_acv: null,
    trade_allowance: null,
    notes: null,
    created_by: null,
    updated_by: null,
    created_at: "2026-11-21T10:00:00Z",
    updated_at: "2026-11-21T10:00:00Z",
    ...over,
  };
}

describe("MMR water", () => {
  it("is current MMR minus Inventory Command cost", () => {
    expect(mmrWaterOf(car({ live_mmr: 20000, live_cost: 21500 }))).toBe(-1500);
  });
  it("falls back to our all-in cost when not matched to inventory", () => {
    expect(
      mmrWaterOf(car({ live_mmr: 20000, purchase_price: 18000, auction_fees: 500, recon_estimate: 700 }))
    ).toBe(800);
  });
  it("uses the frozen MMR once a car drops off the inventory export", () => {
    expect(mmrWaterOf(car({ frozen_mmr: 15000, live_mmr: 20000, live_cost: 16000 }))).toBe(-1000);
  });
  it("is blank without a book or a cost", () => {
    expect(mmrWaterOf(car({ live_cost: 16000 }))).toBeNull();
    expect(mmrWaterOf(car({ live_mmr: 16000 }))).toBeNull();
  });
});

describe("on-hand stats", () => {
  const units = [
    car({ stage: "recon", purchase_date: "2026-11-25", live_mmr: 10000, live_cost: 11000, live_ctm: 90 }), // 6d
    car({ stage: "frontline", purchase_date: "2026-10-01", live_mmr: 10000, live_cost: 13000, live_ctm: 110, purchase_mmr: 11000 }), // 61d
    car({ stage: "wholesale", purchase_date: "2026-08-01", live_mmr: 9000, live_cost: 10000 }), // 122d
    car({ stage: "sold", purchase_date: "2026-08-01", sold_date: "2026-11-01" }),
    car({ stage: "demo" }),
  ];
  const s = computeOnHand(units, NOW);

  it("counts unsold pipeline cars only (not sold, not demo)", () => {
    expect(s.units).toBe(3);
    expect([s.notFrontline, s.frontline, s.problem]).toEqual([1, 1, 1]);
  });
  it("buckets by days since purchase", () => {
    expect(s.buckets).toEqual({ "0-30": 1, "31-45": 0, "46-60": 0, "61-89": 1, "90+": 1 });
    expect(s.aged).toBe(2);
    expect(s.pctAged).toBeCloseTo(66.67, 1);
  });
  it("averages CTM and water, and sums aged exposure", () => {
    expect(s.avgCtm).toBe(100);
    expect(s.avgWater).toBeCloseTo((-1000 - 3000 - 1000) / 3);
    expect(s.agedExposure).toBe(-4000);
    expect(s.avgBookDrift).toBe(-1000);
    expect(s.dollarsTiedUp).toBe(34000);
  });
});

describe("verdict from score and inventory alarms", () => {
  it("needs 5 cars sold in the window", () => {
    expect(verdictFromScore(90, [], 4).verdict).toBe("small_sample");
  });
  it("maps the score: Buy 60+, Caution 40–59, Pause under 40", () => {
    expect(verdictFromScore(60, [], 5).verdict).toBe("buy");
    expect(verdictFromScore(59.9, [], 5).verdict).toBe("caution");
    expect(verdictFromScore(40, [], 5).verdict).toBe("caution");
    expect(verdictFromScore(39.9, [], 5).verdict).toBe("pause");
  });
  it("one alarm caps a Buy at Caution but doesn't soften a Pause", () => {
    expect(verdictFromScore(90, ["aged"], 5).verdict).toBe("caution");
    expect(verdictFromScore(20, ["aged"], 5).verdict).toBe("pause");
  });
  it("two alarms force Pause even with great sales", () => {
    expect(verdictFromScore(95, ["aged", "water"], 5).verdict).toBe("pause");
  });
});

describe("sales-weighted source score", () => {
  const soldCar = (seller: string, gross: number, bought: string) =>
    car({
      seller_name: seller,
      stage: "sold",
      exit_strategy: "prime",
      purchase_date: bought,
      sold_date: "2026-10-31",
      total_gross: gross,
    });
  const list = [
    // Strong: $4,000 gross, 20-day turn, 2 fresh cars on hand.
    ...Array.from({ length: 5 }, () => soldCar("Strong", 4000, "2026-10-11")),
    car({ seller_name: "Strong", purchase_date: "2026-11-25" }),
    car({ seller_name: "Strong", purchase_date: "2026-11-25" }),
    // Weak: $1,000 gross, 60-day turn, nothing on hand.
    ...Array.from({ length: 5 }, () => soldCar("Weak", 1000, "2026-09-01")),
    // Aged: same great sales as Strong, but all 3 on-hand cars are 122 days old.
    ...Array.from({ length: 5 }, () => soldCar("Aged", 4000, "2026-10-11")),
    ...Array.from({ length: 3 }, () => car({ seller_name: "Aged", purchase_date: "2026-08-01" })),
  ];
  const sellers = buildSourceScorecard(list, 90, NOW)[0]!.sellers;
  const get = (label: string) => sellers.find((s) => s.label === label)!;

  it("rewards strong sales", () => {
    // Group gross $3,000, turn 33.3d → gross 83, turn 90, wholesale/problems 50, aged 100.
    expect(get("Strong").score).toBeCloseTo(80.2, 1);
    expect(get("Strong").verdict).toBe("buy");
  });
  it("pauses weak sales", () => {
    expect(get("Weak").score!).toBeLessThan(40);
    expect(get("Weak").verdict).toBe("pause");
  });
  it("keeps sales in charge: great sales still score well despite aged stock…", () => {
    expect(get("Aged").score!).toBeGreaterThanOrEqual(60);
  });
  it("…but an alarming amount of age caps it at Caution", () => {
    expect(get("Aged").alarms).toHaveLength(1);
    expect(get("Aged").verdict).toBe("caution");
  });
  it("sales carry 75% of the weight", () => {
    const sales = get("Strong").scoreParts.filter((p) =>
      ["gross", "turn", "wholesale", "problems"].includes(p.key)
    );
    expect(sales.reduce((s, p) => s + p.weight, 0)).toBe(75);
  });
});

describe("scorecard rows", () => {
  const list = [
    // OVE: 2 sold in last 90, 1 sold long ago, 2 on hand, 1 arbitration
    car({ seller_name: "OVE", stage: "sold", purchase_date: "2026-10-01", sold_date: "2026-11-01", exit_strategy: "prime", front_gross: 1000, back_gross: 500 }),
    car({ seller_name: "ove", stage: "sold", purchase_date: "2026-09-15", sold_date: "2026-10-15", exit_strategy: "prime", front_gross: 2000, back_gross: 500 }),
    car({ seller_name: "OVE", stage: "sold", purchase_date: "2025-01-01", sold_date: "2025-02-01", exit_strategy: "prime" }),
    car({ seller_name: "OVE", stage: "frontline", purchase_date: "2026-11-01" }),
    car({ seller_name: "OVE", stage: "arbitration", purchase_date: "2026-11-10" }),
    // Rental / Hertz: unwound
    car({ source_type: "rental", seller_name: "Hertz", stage: "seller_unwind", purchase_date: "2026-11-20" }),
  ];
  const rows = buildSourceScorecard(list, 90, NOW);

  it("groups by source type then seller, case-insensitively", () => {
    expect(rows.map((r) => r.label)).toEqual(["Auction", "Rental"]);
    expect(rows[0]!.sellers.map((s) => s.label)).toEqual(["OVE"]);
  });
  it("counts sales inside the window only", () => {
    expect(rows[0]!.sold.soldCount).toBe(2);
    expect(rows[0]!.sold.avgTotal).toBe(2000);
  });
  it("computes days supply from the window's sales pace", () => {
    // 2 on hand ÷ (2 sold / 90 days) = 90 days
    expect(rows[0]!.daysSupply).toBeCloseTo(90);
  });
  it("rates arbitration and unwinds on cars bought in the window", () => {
    expect(rows[0]!.boughtInWindow).toBe(4);
    expect(rows[0]!.arbPct).toBe(25);
    expect(rows[1]!.unwindPct).toBe(100);
  });
  it("has no days supply when nothing sold", () => {
    expect(rows[1]!.daysSupply).toBeNull();
  });
  it("'All' runs the pace from the earliest sale", () => {
    const r = resolveScorecardRange("all", list, NOW);
    expect(r.from).toBeNull();
    expect(r.days).toBeGreaterThan(600);
    expect(buildSourceScorecard(list, "all", NOW)[0]!.sold.soldCount).toBe(3);
  });
});

describe("drill-down filter", () => {
  it("matches on-hand cars by source, seller and age bucket", () => {
    const f = { source_type: "auction" as const, seller: "OVE", bucket: "0-30" as const, label: "" };
    expect(matchesScorecardFilter(car({ seller_name: "ove", purchase_date: "2026-11-20" }), f, NOW)).toBe(true);
    expect(matchesScorecardFilter(car({ purchase_date: "2026-09-01" }), f, NOW)).toBe(false);
    expect(matchesScorecardFilter(car({ stage: "sold" }), f, NOW)).toBe(false);
    expect(matchesScorecardFilter(car({ seller_name: "Manheim" }), f, NOW)).toBe(false);
  });
});
