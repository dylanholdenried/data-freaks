import { describe, expect, it } from "vitest";
import {
  aggregateByDimension,
  aggregateFinanceDepartments,
  buildTradesByDeal,
  filterDeals,
  type AggregateContext,
  type ProfitDeal,
  type ProfitFilters,
  type ProfitTrade,
} from "./aggregate";
import { dealTradeHold, lostGross } from "./metrics";
import { priceBandForSalePrice } from "./priceBands";

function deal(overrides: Partial<ProfitDeal> & { id: string }): ProfitDeal {
  return {
    sale_date: "2026-11-10",
    store_id: "s1",
    department_id: "used",
    vehicle_year: 2022,
    vehicle_make: "Chevrolet",
    vehicle_model: "Tahoe",
    trim: "LT",
    stock_number: null,
    body_style: "SUV",
    acquisition_source: "Trade",
    finance_type: "prime",
    front_profit: 0,
    back_profit: 0,
    sale_price: 45000,
    list_price: 46000,
    list_price_na: false,
    age: 30,
    odometer: 40000,
    ...overrides,
  };
}

const deals: ProfitDeal[] = [
  deal({ id: "d1", front_profit: 2000, back_profit: 1000, finance_type: "prime", age: 20 }),
  deal({ id: "d2", front_profit: -500, back_profit: 1500, finance_type: "subprime", age: 40 }),
  // Back gross missing: counts as 0 in totals, excluded from the average-total.
  deal({
    id: "d3",
    vehicle_make: "Ford",
    vehicle_model: "F-150",
    front_profit: 3000,
    back_profit: null,
    finance_type: "cash",
    sale_price: 30000,
    list_price: null,
    age: null,
  }),
  deal({ id: "d4", vehicle_make: "FORD", vehicle_model: "F-150", front_profit: 1000, back_profit: 500, finance_type: "lease" }),
];

const trades: ProfitTrade[] = [
  { deal_id: "d1", acv: 10000, allowance: 11000 },
  { deal_id: "d1", acv: 5000, allowance: 5000 },
  { deal_id: "d2", acv: null, allowance: 3000 },
];

const ctx: AggregateContext = {
  deals,
  tradesByDeal: buildTradesByDeal(trades),
  dealSalespeople: [
    { deal_id: "d1", salesperson_id: "sp1", share_percent: 50 },
    { deal_id: "d1", salesperson_id: "sp2", share_percent: 50 },
    { deal_id: "d2", salesperson_id: "sp1", share_percent: 100 },
  ],
  salespersonNames: new Map([
    ["sp1", "Alice"],
    ["sp2", "Bob"],
  ]),
  departmentNames: new Map([["used", "Pre-Owned"]]),
};

describe("per-deal metrics", () => {
  it("lost gross = sale price − list price, blank when list price is N/A or missing", () => {
    expect(lostGross({ sale_price: 45000, list_price: 46000, list_price_na: false })).toBe(-1000);
    expect(lostGross({ sale_price: 45000, list_price: 46000, list_price_na: true })).toBeNull();
    expect(lostGross({ sale_price: 45000, list_price: null, list_price_na: false })).toBeNull();
  });

  it("trade hold averages ACV − allowance over usable trades", () => {
    expect(
      dealTradeHold([
        { acv: 10000, allowance: 11000 },
        { acv: 5000, allowance: 5000 },
        { acv: null, allowance: 1 },
      ])
    ).toBe(-500);
    expect(dealTradeHold([{ acv: null, allowance: 3000 }])).toBeNull();
  });
});

describe("Profit Center roll-up totals", () => {
  const { rows, total } = aggregateByDimension("make", ctx);

  it("total row sums front, back and gross across every deal", () => {
    expect(total.volume).toBe(4);
    expect(total.front).toBe(5500);
    expect(total.back).toBe(3000);
    expect(total.total).toBe(8500);
  });

  it("averages skip blanks instead of treating them as $0", () => {
    expect(total.avgFront).toBe(5500 / 4);
    expect(total.avgBack).toBe(3000 / 3); // d3 has no back gross
    expect(total.avgTotal).toBe((3000 + 1000 + 1500) / 3); // only deals with both
    expect(total.avgAge).toBe((20 + 40 + 30) / 3);
  });

  it("trade %, finance mix % and lost gross", () => {
    expect(total.trades).toBe(2);
    expect(total.tradePct).toBe(50);
    expect(total.primePct).toBe(25);
    expect(total.subprimePct).toBe(25);
    expect(total.cashPct).toBe(25);
    // d3 has no list price → excluded; d1, d2, d4 each lost $1,000.
    expect(total.avgLostGross).toBe(-1000);
    // d1 hold is −500; d2 has no usable trade.
    expect(total.avgTradeHold).toBe(-500);
  });

  it("make rows merge casing differences and add up to the total", () => {
    const ford = rows.find((r) => r.key === "ford");
    expect(ford?.volume).toBe(2);
    expect(ford?.label).toBe("Ford"); // prefers mixed case over ALL CAPS
    expect(rows.reduce((s, r) => s + r.volume, 0)).toBe(total.volume);
    expect(rows.reduce((s, r) => s + r.total, 0)).toBe(total.total);
  });

  it("split deals count once per salesperson", () => {
    const { rows: sp } = aggregateByDimension("salesperson", ctx);
    const alice = sp.find((r) => r.key === "sp1");
    const bob = sp.find((r) => r.key === "sp2");
    const unassigned = sp.find((r) => r.key === "(unassigned)");
    expect(alice?.volume).toBe(2);
    expect(bob?.volume).toBe(1);
    expect(unassigned?.volume).toBe(2);
  });

  it("price bands keep their fixed order and include empty bands", () => {
    const { rows: bands } = aggregateByDimension("price", ctx);
    expect(bands[0].key).toBe("0-5000");
    expect(bands.find((r) => r.key === "25001-30000")?.volume).toBe(1);
    expect(bands.find((r) => r.key === "40001-45000")?.volume).toBe(3);
  });
});

describe("Department Performance finance books", () => {
  it("always shows Prime/Subprime/Cash/Lease and counts the rest separately", () => {
    const { rows, overall, outsideCount, typedVolume } = aggregateFinanceDepartments(ctx);
    expect(rows.map((r) => r.key)).toEqual(["prime", "subprime", "cash", "lease"]);
    expect(rows.find((r) => r.key === "lease")?.volume).toBe(1);
    expect(typedVolume).toBe(4);
    expect(outsideCount).toBe(0);
    expect(typedVolume + outsideCount).toBe(overall.volume);
  });

  it("counts bulk-upload and blank deals outside the four books", () => {
    const extra: AggregateContext = {
      ...ctx,
      deals: [
        ...deals,
        deal({ id: "d5", finance_type: "bulk_upload" }),
        deal({ id: "d6", finance_type: null }),
      ],
    };
    const { overall, outsideCount, typedVolume } = aggregateFinanceDepartments(extra);
    expect(outsideCount).toBe(2);
    expect(typedVolume + outsideCount).toBe(overall.volume);
  });
});

describe("price bands", () => {
  it.each([
    [0, "0-5000"],
    [5000, "0-5000"],
    [5001, "5001-10000"],
    [74999, "60001-75000"],
    [75000, "75000-100000"],
    [100000, "75000-100000"],
    [100001, "100000+"],
  ])("$%d → %s", (price, band) => {
    expect(priceBandForSalePrice(price)?.id).toBe(band);
  });

  it.each([
    [5000.5, "0-5000"],
    [5000.99, "0-5000"],
    [10000.01, "5001-10000"],
    [60000.75, "50001-60000"],
    [74999.995, "60001-75000"],
    [99999.99, "75000-100000"],
    [100000.005, "75000-100000"],
    [100000.01, "100000+"],
  ])("cents never fall between bands: $%d → %s", (price, band) => {
    expect(priceBandForSalePrice(price)?.id).toBe(band);
  });

  it("every whole-dollar price from $0 to $120,000 lands in the band its label says", () => {
    for (let price = 0; price <= 120000; price += 1) {
      const band = priceBandForSalePrice(price);
      expect(band, `$${price}`).not.toBeNull();
      expect(price >= band!.min && (band!.max == null || price <= band!.max), `$${price}`).toBe(true);
    }
  });

  it("negative prices have no band", () => {
    expect(priceBandForSalePrice(-1)).toBeNull();
  });

  it("no sale price → no band", () => {
    expect(priceBandForSalePrice(null)).toBeNull();
  });
});

describe("filters", () => {
  const all: ProfitFilters = {
    storeId: "all",
    departmentName: "all",
    make: "all",
    model: "all",
    year: "all",
    priceBandId: "all",
    acquisition: "all",
    bodyStyle: "all",
    truckClass: "all",
    salespersonId: "all",
    financeType: "all",
  };
  const extras = {
    tradesByDeal: ctx.tradesByDeal,
    dealSalespeople: ctx.dealSalespeople,
    departmentNames: ctx.departmentNames,
  };

  it("no filters → every deal", () => {
    expect(filterDeals(deals, all, extras)).toHaveLength(4);
  });
  it("make filter ignores casing", () => {
    expect(filterDeals(deals, { ...all, make: "Ford" }, extras).map((d) => d.id)).toEqual(["d3", "d4"]);
  });
  it("salesperson filter matches split deals", () => {
    expect(filterDeals(deals, { ...all, salespersonId: "sp2" }, extras).map((d) => d.id)).toEqual(["d1"]);
  });
  it("store filter", () => {
    expect(filterDeals(deals, { ...all, storeId: "other" }, extras)).toHaveLength(0);
  });
});
