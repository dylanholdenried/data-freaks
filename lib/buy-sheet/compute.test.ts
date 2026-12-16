import { describe, expect, it } from "vitest";
import {
  aggregateByDimension,
  buildTradesByDeal,
  type ProfitDeal,
} from "@/lib/profit-center/aggregate";
import { scoreBuyBox } from "@/lib/profit-center/buyBox";
import type { StoreScoreSettings } from "@/lib/score-settings/settings";
import {
  ageRange,
  buildLists,
  buildSegments,
  daysCovered,
  daysOfSupply,
  lineYears,
  middleHalf,
  milesGroups,
  ROW_TARGET,
  rowIndex,
  scoreSegment,
  segmentKey,
  shareOut,
  sisterMatches,
  storeStatus,
  yearSpans,
} from "./compute";
import { generationSpan } from "./generations";
import { LAST_MILES_BAND, milesBandIndex, milesRangeLabel, MILES_BANDS } from "./milesBands";
import { yearRangeLabel, type BuySheetDeal, type BuySheetStoreData, type BuySheetUnit } from "./types";

const TODAY = "2026-12-12";
const YEAR = 2026;
/** Silverado 2500, 2019: age range 2017–2020, cut at the 2020 redesign. */
const KEY = "chevrolet|silverado 2500|2017-2019";
const SETTINGS: StoreScoreSettings = {
  weightFront: 25,
  weightBack: 50,
  weightTurn: 25,
  weightTrade: 0,
  minVolume: 4,
  scoreLine: 70,
  daysSupply: 45,
};

function daysAgo(n: number): string {
  return new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

let seq = 0;
function sale(ago: number, o: Partial<BuySheetDeal> = {}): BuySheetDeal {
  return {
    id: `d${++seq}`,
    sale_date: daysAgo(ago),
    store_id: "s1",
    vehicle_year: 2019,
    vehicle_make: "Chevrolet",
    vehicle_model: "Silverado 2500",
    trim: "LTZ",
    front_profit: 2500,
    back_profit: 2500,
    sale_price: 45000,
    age: 20,
    odometer: 80000,
    source: null,
    hasTrade: false,
    ...o,
  };
}

function unit(age: number, o: Partial<BuySheetUnit> = {}): BuySheetUnit {
  return {
    store_id: "s1",
    stk: `U${++seq}`,
    year: 2019,
    make: "Chevrolet",
    model: "Silverado 2500",
    trim: "LT",
    age,
    odometer: 70000,
    price: 44000,
    ...o,
  };
}

/** A sale of some other car a year back, so the store has a full history. */
const OLD_SALE = sale(360, { vehicle_make: "Kia", vehicle_model: "Soul" });

function segment(
  deals: BuySheetDeal[],
  units: BuySheetUnit[] = [],
  incoming = 0,
  settings = SETTINGS
) {
  const segs = buildSegments({
    deals: [...deals, OLD_SALE],
    units,
    incoming: Array.from({ length: incoming }, () => ({
      store_id: "s1",
      year: 2019,
      odometer: 70000,
      make: "Chevrolet",
      model: "Silverado 2500",
      trim: null,
    })),
    today: TODAY,
    snapshotDate: TODAY,
  });
  return scoreSegment(segs.find((s) => s.key === KEY)!, settings);
}

describe("grouping", () => {
  it("puts years in four age ranges that move forward each year", () => {
    const label = (y: number | null, now = YEAR) => {
      const r = ageRange(y, now);
      return r ? yearRangeLabel(r) : null;
    };
    expect([2027, 2024, 2023, 2021, 2020, 2017, 2016, 1999].map((y) => label(y))).toEqual([
      "2024 & newer",
      "2024 & newer",
      "2021–2023",
      "2021–2023",
      "2017–2020",
      "2017–2020",
      "2016 & older",
      "2016 & older",
    ]);
    expect(label(null)).toBeNull();
    // Two years on, a 2024 is no longer lumped with brand-new cars.
    expect(label(2024, 2028)).toBe("2023–2025");
    expect(label(2026, 2028)).toBe("2026 & newer");
  });

  it("cuts a line where the model was redesigned", () => {
    expect(lineYears("Chevrolet", "Silverado 1500", 2018, YEAR)).toEqual({
      years: { from: 2017, to: 2018 },
      redesign: true,
    });
    expect(lineYears("Chevrolet", "Silverado 1500", 2019, YEAR)).toEqual({
      years: { from: 2019, to: 2020 },
      redesign: true,
    });
    // Compass: the 2017 redesign lines up with the age range, so nothing to cut.
    expect(lineYears("Jeep", "Compass", 2025, YEAR)).toEqual({
      years: { from: 2024, to: null },
      redesign: false,
    });
    // A model we have no redesign years for keeps the plain age range.
    expect(lineYears("Lotus", "Evora", 2019, YEAR)).toEqual({
      years: { from: 2017, to: 2020 },
      redesign: false,
    });
  });

  it("knows each body's first and last year", () => {
    expect(generationSpan("Chevrolet", "Silverado 1500", 2016)).toEqual({ from: 2014, to: 2018 });
    expect(generationSpan("chevrolet", "silverado 1500", 2026)).toEqual({ from: 2019, to: null });
    expect(generationSpan("Chevrolet", "Silverado 1500", 2003)).toEqual({ from: null, to: 2006 });
    expect(generationSpan("Lotus", "Evora", 2019)).toBeNull();
  });

  it("treats Wrangler Unlimited as Wrangler and ignores case", () => {
    expect(segmentKey("Jeep", "Wrangler Unlimited", 2022, null, YEAR)?.key).toBe(
      segmentKey("JEEP", "wrangler", 2021, null, YEAR)?.key
    );
    expect(segmentKey("Jeep", "Wrangler", 2022, null, YEAR)?.key).not.toBe(
      segmentKey("Jeep", "Wrangler", 2019, null, YEAR)?.key
    );
  });

  it("matches an upload that put part of the model in the trim", () => {
    const key = (make: string, model: string, trim?: string) =>
      segmentKey(make, model, 2024, trim, YEAR)?.key;
    expect(key("Jeep", "Grand Cherokee", "L Limited")).toBe(
      key("Jeep", "Grand Cherokee L", "Limited")
    );
    expect(key("Jeep", "Grand Cherokee", "Laredo X")).not.toBe(
      key("Jeep", "Grand Cherokee L")
    );
    expect(key("GMC", "Yukon", "XL SLT")).toBe(key("GMC", "Yukon XL", "SLT"));
    expect(key("GMC", "Yukon", "SLT")).not.toBe(key("GMC", "Yukon XL", "SLT"));
    expect(key("Ford", "Expedition", "Max XLT")).toBe(key("Ford", "Expedition Max"));
    expect(key("Jeep", "Wagoneer Series", "II")).toBe(key("Jeep", "Wagoneer", "Series II"));
    expect(key("Buick", "Envision Avenir")).toBe(key("Buick", "Envision", "Avenir"));
  });

  it("keeps an old body sold next to a redesign on its own line", () => {
    const seg = (make: string, model: string, year: number, trim: string) =>
      segmentKey(make, model, year, trim, YEAR);
    // Ram 1500 Classic is the 2009 body, sold through 2024.
    expect(seg("Ram", "1500", 2022, "Classic SLT")?.model).toBe("1500 Classic");
    expect(seg("Ram", "1500", 2022, "Classic SLT")?.key).not.toBe(
      seg("Ram", "1500", 2022, "Big Horn")?.key
    );
    expect(seg("Ram", "1500", 2022, "Big Horn")?.model).toBe("1500");
    expect(seg("Jeep", "Grand Cherokee", 2022, "WK Laredo X")?.model).toBe("Grand Cherokee WK");
    expect(seg("Chevrolet", "Silverado 1500", 2022, "LTD RST")?.model).toBe("Silverado 1500 LTD");
    // Before the redesign the trim word means nothing special.
    expect(seg("Ram", "1500", 2017, "Classic")?.model).toBe("1500");
  });

  it("skips cars it cannot identify", () => {
    expect(segmentKey("Jeep", null, 2022, null, YEAR)).toBeNull();
    expect(segmentKey("Jeep", "Compass", null, null, YEAR)).toBeNull();
  });
});

describe("mileage bands", () => {
  it("uses Dylan's bands, 120k+ at the top", () => {
    expect([0, 14_999, 15_000, 35_999, 36_000, 59_999, 60_000, 89_999, 90_000, 119_999, 120_000, 300_000].map(
      milesBandIndex
    )).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(milesBandIndex(null)).toBeNull();
    expect(milesBandIndex(-5)).toBeNull();
    expect(MILES_BANDS.map((b) => b.label)).toEqual([
      "Under 15k",
      "15k–36k",
      "36k–60k",
      "60k–90k",
      "90k–120k",
      "120k+",
    ]);
  });

  it("names a range of bands", () => {
    expect(milesRangeLabel(2, 2)).toBe("36k–60k");
    expect(milesRangeLabel(1, 3)).toBe("15k–90k");
    expect(milesRangeLabel(0, 2)).toBe("Under 60k");
    expect(milesRangeLabel(4, 5)).toBe("90k+");
    expect(milesRangeLabel(0, 5)).toBe("Any miles");
  });
});

describe("rows", () => {
  const compass = (n: number, o: Partial<BuySheetDeal>) =>
    Array.from({ length: n }, (_, i) =>
      sale(10 + i, { vehicle_make: "Jeep", vehicle_model: "Compass", trim: "Latitude", ...o })
    );
  const scored = (deals: BuySheetDeal[], units: BuySheetUnit[] = [], pool?: BuySheetDeal[]) =>
    scoreSegment(
      buildSegments({
        deals: [...deals, OLD_SALE],
        units,
        incoming: [],
        today: TODAY,
        snapshotDate: TODAY,
        poolDeals: pool,
      }).find((s) => s.model === "Compass" && s.years.from === 2024)!,
      SETTINGS
    );
  const label = (r: { yearFrom: number; yearTo: number; milesFrom: number; milesTo: number }) =>
    `${r.yearFrom}-${r.yearTo} ${milesRangeLabel(r.milesFrom, r.milesTo)}`;

  it("gives a busy year its own row and keeps thin years together", () => {
    const counts = new Map([
      [2020, 2],
      [2021, 3],
      [2022, ROW_TARGET],
      [2023, 1],
    ]);
    expect(yearSpans(counts, 2020, 2024)).toEqual([
      [2020, 2021],
      [2022, 2022],
      [2023, 2024],
    ]);
  });

  it("splits a year by miles only where a band is busy, folding tiny runs in", () => {
    expect(milesGroups([1, 2, 3, 1, 0, 0])).toEqual([[0, LAST_MILES_BAND]]);
    // Under 36k has 2 sales: too few for a row, so it joins 36k–60k.
    expect(milesGroups([1, 1, 20, 9, 3, 1])).toEqual([
      [0, 2],
      [3, 3],
      [4, 5],
    ]);
  });

  it("shares out whole cars that add back up", () => {
    expect(shareOut(5, [1, 1, 1])).toEqual([2, 2, 1]);
    expect(shareOut(3, [0, 0])).toEqual([0, 0]);
    expect(shareOut(4, [3, 1, 0]).reduce((a, n) => a + n, 0)).toBe(4);
  });

  it("puts every sale and car in exactly one row, scored on its own sales", () => {
    const deals = [
      ...compass(12, { vehicle_year: 2025, odometer: 45_000 }),
      ...compass(9, { vehicle_year: 2025, odometer: 70_000 }),
      ...compass(3, { vehicle_year: 2024, odometer: 30_000 }),
      ...compass(2, { vehicle_year: 2026, odometer: 5_000 }),
    ];
    const units = [
      unit(10, { make: "Jeep", model: "Compass", year: 2025, odometer: 65_000 }),
      unit(70, { make: "Jeep", model: "Compass", year: 2024, odometer: 20_000 }),
    ];
    const g = scored(deals, units);
    expect(g.rows.map(label)).toEqual([
      "2026-2026 Any miles",
      "2025-2025 Under 60k",
      "2025-2025 60k+",
      "2024-2024 Any miles",
    ]);
    expect(g.rows.reduce((a, r) => a + r.sold, 0)).toBe(26);
    expect(g.rows.reduce((a, r) => a + r.stock.length, 0)).toBe(2);
    const r60 = g.rows.find((r) => label(r) === "2025-2025 60k+")!;
    expect(r60).toMatchObject({ count: 9, sold: 9 });
    expect(r60.stock).toEqual([units[0]!.stk]);
    // The rows' needs add up to the line's.
    expect(g.rows.reduce((a, r) => a + r.need, 0)).toBe(g.need);
  });

  it("buys only in rows that score at or above the line", () => {
    const deals = [
      // 2025: big gross, quick turn.
      ...compass(10, { vehicle_year: 2025, odometer: 45_000, front_profit: 3000, back_profit: 2500, age: 20 }),
      // 2024: thin gross, slow.
      ...compass(10, { vehicle_year: 2024, odometer: 45_000, front_profit: 300, back_profit: 500, age: 80 }),
    ];
    const g = scored(deals);
    const good = g.rows.find((r) => r.yearFrom === 2025)!;
    const bad = g.rows.find((r) => r.yearFrom === 2024)!;
    expect(g.sweetSpot).toBe(good);
    expect(good.pass).toBe(true);
    expect(bad.pass).toBe(false);
    expect(bad.need).toBeGreaterThan(0);
    expect(bad.buy).toBe(0);
    expect(g.buy).toBe(good.buy);
    expect(g.buy).toBeLessThan(g.short);
    expect(g.lineScore).toBeLessThan(g.score!);
  });

  it("sets pay up to from what the row's cars cost", () => {
    const deals = [
      ...compass(9, { vehicle_year: 2025, odometer: 45_000, sale_price: 25_000, front_profit: 2_000 }),
      ...compass(1, { vehicle_year: 2025, odometer: 45_000, sale_price: 40_000, front_profit: 1_000 }),
    ];
    expect(scored(deals).rows[0]!.payUpTo).toBe(23_000);
  });

  it("shows what the row's sales mostly were", () => {
    const deals = [
      ...compass(6, { vehicle_year: 2025, odometer: 45_000, trim: "Limited", source: "Auction" }),
      ...compass(3, { vehicle_year: 2025, odometer: 45_000, trim: "Sport", source: "Trade" }),
    ];
    const r = scored(deals).rows[0]!;
    expect(r.topTrims[0]).toEqual({ trim: "Limited", count: 6 });
    expect(r.topSources.map((s) => s.source)).toEqual(["Auction", "Trade"]);
  });

  it("finds the row a car belongs in, and keeps cars with no miles to any-miles rows", () => {
    const rows = [
      { yearFrom: 2025, yearTo: 2025, milesFrom: 0, milesTo: 2 },
      { yearFrom: 2025, yearTo: 2025, milesFrom: 3, milesTo: LAST_MILES_BAND },
      { yearFrom: 2024, yearTo: 2024, milesFrom: 0, milesTo: LAST_MILES_BAND },
    ];
    expect(rowIndex(rows, 2025, 70_000)).toBe(1);
    expect(rowIndex(rows, 2025, null)).toBe(-1);
    expect(rowIndex(rows, 2024, null)).toBe(2);
    expect(rowIndex(rows, 2023, 10_000)).toBe(-1);
  });

  it("learns from the whole group only when pooling, and keeps need its own", () => {
    const own = compass(3, { vehicle_year: 2025, odometer: 45_000 });
    const sister = compass(9, { vehicle_year: 2025, odometer: 45_000, store_id: "s2" });
    const alone = scored(own);
    const pooled = scored(own, [], [...own, ...sister, OLD_SALE]);
    expect(alone.sweetSpot).toBeNull(); // 3 sales, below the store's minimum of 4
    expect(alone.pooled).toBe(false);
    expect(pooled.sweetSpot).toMatchObject({ count: 12, stores: 2, sold: 3 });
    expect(pooled.pooled).toBe(true);
    expect(pooled.sold365).toBe(3);
    expect(pooled.need).toBe(alone.need);
  });
});

describe("daysCovered", () => {
  it("counts overlapping stretches once and clips to the window", () => {
    expect(daysCovered([[1, 10], [5, 12], [20, 21]], 100, 100)).toBe(14);
    expect(daysCovered([[-50, 5], [95, 200]], 100, 100)).toBe(5 + 6);
    expect(daysCovered([[0, 1000]], 180, 180)).toBe(180);
    expect(daysCovered([], 180, 180)).toBe(0);
  });
});

describe("middleHalf", () => {
  it("returns the 25th to 75th percentile and ignores blanks and zeros", () => {
    expect(middleHalf([1, 2, 3, 4, 5, null, 0])).toEqual([2, 4]);
    expect(middleHalf([null])).toBeNull();
  });
});

describe("score", () => {
  it("matches Profit Center's engine on the same deals", () => {
    const deals = [
      sale(10, { front_profit: 1200, back_profit: 900, age: 41, hasTrade: true }),
      sale(50, { front_profit: -300, back_profit: 2100, age: 12 }),
      sale(100, { front_profit: 800, back_profit: null, age: 70 }),
      sale(200, { front_profit: null, back_profit: 1500, age: null }),
      sale(300, { front_profit: 2000, back_profit: 400, age: 33, hasTrade: true }),
    ];
    const weights = { ...SETTINGS, weightTrade: 20 };
    const rows = aggregateByDimension("model", {
      deals: deals.map((d) => ({
        ...d,
        department_id: "used",
        stock_number: null,
        body_style: null,
        acquisition_source: null,
        finance_type: "prime",
        list_price: null,
        list_price_na: true,
      })) as unknown as ProfitDeal[],
      tradesByDeal: buildTradesByDeal(
        deals.filter((d) => d.hasTrade).map((d) => ({ deal_id: d.id, acv: 1, allowance: 1 }))
      ),
      dealSalespeople: [],
      salespersonNames: new Map(),
      departmentNames: new Map(),
    }).rows;
    const engine = scoreBuyBox(rows, { ...weights, listSize: 5 }).scored[0]!;
    expect(segment(deals, [], 0, weights).score).toBe(Math.round(engine.score * 100));
  });

  it("gives no score, and no buy, with too few sales", () => {
    const g = segment([sale(5), sale(15), sale(25)]);
    expect(g.score).toBeNull();
    expect(g.pass).toBe(false);
    const lists = buildLists([g]);
    expect(lists.buy).toEqual([]);
    expect(lists.belowLine).toEqual([]);
  });

  it("passes exactly at the score line", () => {
    const g = segment([sale(5), sale(40), sale(70), sale(100)]);
    expect(g.score).toBe(100);
    expect(segment([sale(5), sale(40), sale(70), sale(100)], [], 0, {
      ...SETTINGS,
      scoreLine: 100,
    }).pass).toBe(true);
  });
});

describe("need, have, buy and over", () => {
  it("raises need when the store kept running out (Dylan's Silverado 2500)", () => {
    // 4 sold in 180 days, each on the lot about 20 days: in stock under half the time.
    // (21 days each counting both ends, less one day that falls outside the 180.)
    const g = segment([sale(20), sale(60), sale(110), sale(160)]);
    expect(g.inStockDays).toBe(83);
    expect(g.paceNeed).toBe(1);
    expect(g.adjusted).toBe(true);
    expect(g.need).toBe(2);
    expect(g.buy).toBe(2);
  });

  it("never more than doubles the pace", () => {
    const deals = [1, 2, 3, 4, 5, 6].map((d) => sale(d, { age: 1 }));
    const g = segment(deals);
    expect(g.need).toBeLessThanOrEqual(Math.round(g.rate * 2 * 45 + 1e-9));
    expect(g.inStockDays).toBe(7);
  });

  it("does not adjust a car that was always in stock, or on a single sale", () => {
    expect(segment([sale(20), sale(60)], [unit(200)]).adjusted).toBe(false);
    expect(segment([sale(20, { age: 5 })]).adjusted).toBe(false);
  });

  it("keeps a good car off the buy list once there are enough", () => {
    const deals = [sale(20), sale(60), sale(110), sale(160)];
    const enough = segment(deals, [unit(10), unit(5)]);
    expect(enough.pass).toBe(true);
    expect(enough.buy).toBe(0);
    const lists = buildLists([enough]);
    expect(lists.buy).toEqual([]);
    expect(lists.covered).toHaveLength(1);
  });

  it("counts cars on the way", () => {
    const deals = [sale(20), sale(60), sale(110), sale(160)];
    expect(segment(deals, [], 1)).toMatchObject({ have: 1, buy: 1 });
    expect(segment(deals, [], 2)).toMatchObject({ have: 2, buy: 0 });
  });

  it("calls it overstocked at two extra, not one", () => {
    expect(segment([], [unit(10)]).over).toBe(0);
    const g = segment([], [unit(10), unit(90), unit(40)]);
    expect(g.over).toBe(3);
    expect(g.units.map((u) => u.age)).toEqual([90, 40, 10]);
  });

  it("always adds up: buy and over are never both set", () => {
    for (let lot = 0; lot < 8; lot++) {
      const g = segment(
        [sale(3), sale(9), sale(33), sale(80), sale(170)],
        Array.from({ length: lot }, (_, i) => unit(i * 20))
      );
      expect(g.buy === 0 || g.over === 0).toBe(true);
      if (g.buy) expect(g.have + g.buy).toBe(g.need);
      if (g.over) expect(g.have - g.over).toBe(g.need);
    }
  });

  it("does not understate pace for a store with a short history", () => {
    const segs = buildSegments({
      deals: [sale(0), sale(10), sale(20), sale(29)],
      units: [],
      incoming: [],
      today: TODAY,
      snapshotDate: TODAY,
    });
    expect(segs[0]!.rate).toBeCloseTo(4 / 30, 6);
  });

  it("ignores sales over a year old or dated in the future", () => {
    expect(segment([sale(365), sale(-2), sale(5)]).sold365).toBe(1);
  });
});

describe("trend flags", () => {
  it("flags cars slowing down and picking up", () => {
    const steadyThenNone = [40, 50, 60, 70, 80, 85].map((d) => sale(d));
    expect(segment(steadyThenNone).slowing).toBe(true);
    const burst = [2, 6, 12].map((d) => sale(d));
    expect(segment(burst).pickingUp).toBe(true);
  });
});

describe("lists", () => {
  it("sorts by score or by total gross", () => {
    const best = segment([sale(20), sale(60), sale(110), sale(160)]);
    const more = {
      ...segment([5, 12, 19, 26, 40, 60].map((d) => sale(d, { front_profit: 1500 }))),
      key: "x",
    };
    expect(buildLists([more, best]).buy[0]!.key).toBe(best.key);
    expect(buildLists([best, more], "gross").buy[0]!.key).toBe("x");
  });
});

describe("storeStatus", () => {
  it("will not recommend from a missing or old upload, or thin history", () => {
    expect(storeStatus(null, 100, TODAY).kind).toBe("no_upload");
    expect(storeStatus(daysAgo(29), 100, TODAY)).toEqual({ kind: "stale", daysOld: 29 });
    expect(storeStatus(daysAgo(5), 100, TODAY)).toEqual({ kind: "aging", daysOld: 5 });
    expect(storeStatus(daysAgo(1), 100, TODAY).kind).toBe("ok");
    expect(storeStatus(daysAgo(1), 3, TODAY).kind).toBe("no_history");
  });
});

describe("sisterMatches", () => {
  const store = (
    storeId: string,
    deals: BuySheetDeal[],
    units: BuySheetUnit[],
    status: BuySheetStoreData["status"] = { kind: "ok" }
  ): BuySheetStoreData => ({
    storeId,
    storeName: storeId,
    snapshotDate: TODAY,
    status,
    lotCount: units.length,
    dailySales: 1,
    dealsDepartment: "Pre-Owned",
    segments: buildSegments({
      deals: [...deals, OLD_SALE],
      units,
      incoming: [],
      today: TODAY,
      snapshotDate: TODAY,
    }),
  });
  const extra = store("extra", [], [unit(1), unit(2), unit(3)]);
  const needs = store("needs", [sale(20), sale(60), sale(110), sale(160)], []);

  it("finds extras and needs at the other stores only", () => {
    const m = sisterMatches([extra, needs], "needs", () => SETTINGS);
    expect(m.extra.get(KEY)).toMatchObject([{ storeId: "extra", count: 3 }]);
    expect(m.needs.size).toBe(0);
  });

  it("scores the other store with its own settings", () => {
    const strict = sisterMatches([extra, needs], "extra", () => ({
      ...SETTINGS,
      minVolume: 10,
    }));
    expect(strict.needs.size).toBe(0);
    const own = sisterMatches([extra, needs], "extra", () => SETTINGS);
    expect(own.needs.get(KEY)).toMatchObject([{ storeId: "needs", count: 2 }]);
  });

  it("skips a store with an old upload", () => {
    const old = { ...extra, status: { kind: "stale", daysOld: 30 } as const };
    expect(sisterMatches([old, needs], "needs", () => SETTINGS).extra.size).toBe(0);
  });
});

describe("daysOfSupply", () => {
  it("divides the lot by daily sales", () => {
    expect(daysOfSupply(207, 217 / 90)).toBe(86);
    expect(daysOfSupply(10, 0)).toBeNull();
  });
});
