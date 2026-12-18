import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
  EMPTY_STORE,
  extraCarBreakdown,
  groupBreakdown,
  simulateGroup,
  type SimForm,
  type StoreInputs,
  SCENARIO_FACTORS,
  breakEvenUnitsPerStore,
  parseAmount,
  readForm,
  simulate,
  softwareFeePerStore,
  type SimInputs,
} from "./math";

const base: SimInputs = {
  stores: 1,
  currentUnits: 100,
  currentFront: 1400,
  currentBack: 1600,
  pack: 0,
  acqUnits: 20,
  reconPerCar: 0,
  reconMarginPct: 0,
  includeTrades: false,
  tradePct: 0,
  // Existing tests treat every trade as retailed; the split has its own test.
  tradeRetailPct: 100,
};

describe("softwareFeePerStore", () => {
  it("follows the group-size tiers", () => {
    expect(softwareFeePerStore(1)).toBe(3000);
    expect(softwareFeePerStore(2)).toBe(2500);
    expect(softwareFeePerStore(3)).toBe(2000);
    expect(softwareFeePerStore(12)).toBe(2000);
  });
});

describe("simulate", () => {
  it("Software Value: no per-car fee, only the software is paid for", () => {
    // 20 extra cars × $3,000 = $60,000 a month against $3,000 of software (one store).
    const r = simulate({ ...base, acquireFeePerCar: 0 });
    expect(r.added.profit).toBe(60_000);
    expect(r.cost).toEqual({ acquireFees: 0, softwareFeePerStore: 3000, software: 3000, total: 3000 });
    expect(r.net).toBe(57_000);
    expect(r.roiMultiple).toBe(20);
    // $3,000 of software ÷ $3,000 a car = 1 car; with the fee it is still 1 ($2,500 a car).
    expect(breakEvenUnitsPerStore({ ...base, acquireFeePerCar: 0 })).toBe(1);
    // A thin $1,000 a car: 3 cars pay for the software; with DealerACQ's $500 fee it takes 6.
    const thin = { ...base, currentFront: 400, currentBack: 600 };
    expect(breakEvenUnitsPerStore({ ...thin, acquireFeePerCar: 0 })).toBe(3);
    expect(breakEvenUnitsPerStore(thin)).toBe(6);
  });

  it("DealerACQ cars gross the same as the store's own and add on top (one store)", () => {
    const r = simulate(base);
    expect(r.today).toEqual({ units: 100, front: 140_000, back: 160_000, pack: 0, gross: 300_000 });
    expect(r.withAcq).toEqual({ units: 120, front: 168_000, back: 192_000, pack: 0, gross: 360_000 });
    expect(r.acqGrossPerCar).toBe(3000);
    expect(r.added.acqGross).toBe(60_000);
    expect(r.added.profit).toBe(60_000);
    // 20 × $500 + $3,000 software
    expect(r.cost).toEqual({ acquireFees: 10_000, softwareFeePerStore: 3000, software: 3000, total: 13_000 });
    expect(r.net).toBe(47_000);
    expect(r.roiMultiple).toBeCloseTo(60_000 / 13_000, 10);
    expect(r.unitsLiftPct).toBeCloseTo(20, 10);
    expect(r.grossLiftPct).toBeCloseTo(20, 10);
  });

  it("adds packs back to gross on today's cars and DealerACQ cars", () => {
    const r = simulate({ ...base, pack: 500 });
    expect(r.today.pack).toBe(50_000);
    expect(r.today.gross).toBe(350_000);
    expect(r.storeGrossPerCar).toBe(3500);
    expect(r.acqGrossPerCar).toBe(3500);
    expect(r.withAcq.pack).toBe(60_000);
    expect(r.added.acqGross).toBe(70_000);
  });

  it("multiplies per-store numbers by the number of stores and uses the group price", () => {
    const r = simulate({ ...base, stores: 3 });
    expect(r.today.units).toBe(300);
    expect(r.withAcq.gross).toBe(360_000 * 3);
    expect(r.added.acqUnits).toBe(60);
    // 60 × $500 + 3 × $2,000
    expect(r.cost.total).toBe(30_000 + 6_000);
    expect(r.cost.softwareFeePerStore).toBe(2000);
  });

  it("two stores pay $2,500 each", () => {
    expect(simulate({ ...base, stores: 2 }).cost.software).toBe(5000);
  });

  it("trade-ins sell at the store's own gross (pack included), only when switched on", () => {
    const off = simulate({ ...base, tradePct: 50 });
    expect(off.added.tradeUnits).toBe(0);
    const on = simulate({ ...base, pack: 500, includeTrades: true, tradePct: 50 });
    expect(on.added.tradeUnits).toBe(10);
    expect(on.added.tradeGross).toBe(10 * 3500);
    expect(on.withAcq.units).toBe(130);
    expect(on.withAcq.front).toBe(140_000 + 30 * 1400);
    expect(on.withAcq.pack).toBe(130 * 500);
    expect(on.added.profit).toBe(70_000 + 35_000);
  });

  it("only retailed trades add a sale; wholesaled trades count as $0 (and get no recon)", () => {
    // 20 DealerACQ cars × 50% with a trade = 10 trades; 50% retailed = 5 retailed trades.
    const r = simulate({
      ...base,
      includeTrades: true,
      tradePct: 50,
      tradeRetailPct: 50,
      reconPerCar: 1200,
      reconMarginPct: 50,
    });
    expect(r.added.tradesTaken).toBe(10);
    expect(r.added.tradeUnits).toBe(5);
    expect(r.added.tradeGross).toBe(5 * 3000);
    expect(r.withAcq.units).toBe(125);
    expect(r.added.reconProfit).toBe(25 * 600);
    // Break-even per purchase: $3,000 + 25% × $3,000 + 1.25 × $600 − $500 = $4,000 → 1 car.
    expect(
      breakEvenUnitsPerStore({ ...base, includeTrades: true, tradePct: 50, tradeRetailPct: 50, reconPerCar: 1200, reconMarginPct: 50 })
    ).toBe(1);
    // 0% retailed: trades add nothing.
    expect(simulate({ ...base, includeTrades: true, tradePct: 50, tradeRetailPct: 0 }).added.tradeGross).toBe(0);
  });

  it("recon profit is recon × margin on every added car, trade-ins included", () => {
    const r = simulate({ ...base, reconPerCar: 1200, reconMarginPct: 50 });
    expect(r.added.reconProfit).toBe(20 * 600);
    const withTrades = simulate({
      ...base,
      reconPerCar: 1200,
      reconMarginPct: 50,
      includeTrades: true,
      tradePct: 50,
    });
    expect(withTrades.added.reconProfit).toBe(30 * 600);
    // Recon is service-department profit, not vehicle gross.
    expect(withTrades.withAcq.gross).toBe(300_000 + 60_000 + 30_000);
    expect(withTrades.added.profit).toBe(60_000 + 30_000 + 18_000);
  });

  it("no purchases: cost is just the software, no division by zero", () => {
    const r = simulate({ ...base, acqUnits: 0 });
    expect(r.cost.total).toBe(3000);
    expect(r.roiMultiple).toBe(0);
    const empty = simulate({ ...base, currentUnits: 0 });
    expect(empty.unitsLiftPct).toBeNull();
    expect(empty.grossLiftPct).toBeNull();
  });
});

describe("simulate with a range factor", () => {
  it("moves only DealerACQ cars' front and back", () => {
    const i = { ...base, pack: 500, includeTrades: true, tradePct: 50, reconPerCar: 1200, reconMarginPct: 50 };
    const low = simulate(i, SCENARIO_FACTORS.low);
    expect(low.today.gross).toBe(350_000);
    // (1,400 + 1,600) × 0.75 + 500 pack
    expect(low.acqGrossPerCar).toBe(2750);
    expect(low.added.acqGross).toBe(20 * 2750);
    expect(low.added.tradeGross).toBe(10 * 3500);
    expect(low.added.reconProfit).toBe(30 * 600);
    expect(low.cost.total).toBe(13_000);
    const high = simulate(i, SCENARIO_FACTORS.high);
    expect(high.acqGrossPerCar).toBe(3750 + 500);
    expect(simulate(i, SCENARIO_FACTORS.expected)).toEqual(simulate(i));
  });

  it("makes a negative front worse in the low case, not better", () => {
    const low = simulate({ ...base, currentFront: -400, currentBack: 2000 }, SCENARIO_FACTORS.low);
    // Front −$400 → −$500; back $2,000 → $1,500.
    expect(low.added.acqGross).toBe(20 * (-500 + 1500));
  });
});

describe("breakEvenUnitsPerStore", () => {
  it("covers the software with the profit left after the $500 fee", () => {
    // $3,000 a car − $500 fee = $2,500 a car; one store's software is $3,000 → 2 cars.
    expect(breakEvenUnitsPerStore(base)).toBe(2);
    // $1,500 − $500 = $1,000 a car → 3 cars for $3,000.
    expect(breakEvenUnitsPerStore({ ...base, currentFront: 700, currentBack: 800 })).toBe(3);
    // Three stores pay $2,000 each → 2 cars a store at $1,000 a car.
    expect(breakEvenUnitsPerStore({ ...base, stores: 3, currentFront: 700, currentBack: 800 })).toBe(2);
    // A $500 pack: $3,500 − $500 = $3,000 → 1 car.
    expect(breakEvenUnitsPerStore({ ...base, pack: 500 })).toBe(1);
  });

  it("rounds up to a whole car", () => {
    // $1,800 − $500 = $1,300; $3,000 / $1,300 = 2.3 → 3 cars.
    expect(breakEvenUnitsPerStore({ ...base, currentFront: 900, currentBack: 900 })).toBe(3);
  });

  it("counts trade-ins and recon in the profit per car", () => {
    // $1,000 + 50% × $1,000 trade + 1.5 × $300 recon − $500 = $1,450 → 3 cars.
    const i = {
      ...base,
      currentFront: 400,
      currentBack: 600,
      includeTrades: true,
      tradePct: 50,
      reconPerCar: 600,
      reconMarginPct: 50,
    };
    expect(breakEvenUnitsPerStore(i)).toBe(3);
  });

  it("is null when a car earns no more than the fee", () => {
    expect(breakEvenUnitsPerStore({ ...base, currentFront: 200, currentBack: 300 })).toBeNull();
    expect(breakEvenUnitsPerStore({ ...base, currentFront: -900, currentBack: 300 })).toBeNull();
  });
});

describe("parseAmount", () => {
  it("reads money the way people type it", () => {
    expect(parseAmount("$1,450")).toBe(1450);
    expect(parseAmount(" 1450.50 ")).toBe(1450.5);
    expect(parseAmount("50%")).toBe(50);
    expect(parseAmount("-300")).toBe(-300);
    expect(parseAmount(".5")).toBe(0.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNaN();
    expect(parseAmount("1.2.3")).toBeNaN();
  });
});

describe("readForm", () => {
  // Trades start filled in (30% / 55%); most tests here leave them out.
  const card = {
    ...EMPTY_STORE,
    tradePct: "",
    currentUnits: "100",
    currentFront: "$1,400",
    currentBack: "1600",
    acqUnits: "20",
  };
  const one: SimForm = { ...EMPTY_FORM, stores: "1", cards: [card] };

  it("starts blank and asks for every required box", () => {
    const { inputs, errors } = readForm(EMPTY_FORM);
    expect(inputs).toBeNull();
    expect(errors.stores).toBeDefined();
    expect(Object.keys(errors.cards[0]).sort()).toEqual(
      ["acqUnits", "currentBack", "currentFront", "currentUnits"].sort()
    );
  });

  it("accepts a filled form; pack, recon and trades are optional", () => {
    const { inputs, errors } = readForm(one);
    expect(errors.stores).toBeUndefined();
    expect(errors.cards).toEqual([{}]);
    expect(inputs?.stores).toHaveLength(1);
    expect(inputs?.stores[0]).toMatchObject({ currentFront: 1400, pack: 0, reconPerCar: 0, tradePct: 0 });
    expect(readForm({ ...one, cards: [{ ...card, pack: "-5" }] }).errors.cards[0].pack).toBeDefined();
  });

  it("starts trades at Jim Butler's 30% with a trade and 55% retailed", () => {
    const on = readForm({ ...one, cards: [{ ...card, tradePct: EMPTY_STORE.tradePct }] }).inputs;
    expect(on?.stores[0]).toMatchObject({ includeTrades: true, tradePct: 30, tradeRetailPct: 55 });
  });

  it("counts trades when the percentage is above 0, and then needs the retailed share", () => {
    const with_ = (c: Partial<typeof card>) => readForm({ ...one, cards: [{ ...card, ...c }] });
    expect(with_({ tradePct: "0" }).inputs?.stores[0].includeTrades).toBe(false);
    expect(with_({ tradePct: "120" }).errors.cards[0].tradePct).toBeDefined();
    expect(with_({ tradePct: "50", tradeRetailPct: "" }).errors.cards[0].tradeRetailPct).toBeDefined();
    expect(with_({ tradePct: "0", tradeRetailPct: "" }).inputs).not.toBeNull();
  });

  it("needs both recon boxes or neither", () => {
    const with_ = (c: Partial<typeof card>) => readForm({ ...one, cards: [{ ...card, ...c }] });
    expect(with_({ reconPerCar: "1200" }).errors.cards[0].reconMarginPct).toBeDefined();
    expect(with_({ reconMarginPct: "50" }).errors.cards[0].reconPerCar).toBeDefined();
    expect(with_({ reconPerCar: "1200", reconMarginPct: "50" }).inputs?.stores[0].reconPerCar).toBe(1200);
  });

  it("rejects bad counts but allows a negative front gross", () => {
    expect(readForm({ ...one, stores: "1.5" }).errors.stores).toBeDefined();
    expect(readForm({ ...one, stores: "0" }).errors.stores).toBeDefined();
    expect(readForm({ ...one, cards: [{ ...card, acqUnits: "-5" }] }).errors.cards[0].acqUnits).toBeDefined();
    expect(readForm({ ...one, cards: [{ ...card, currentFront: "-250" }] }).inputs?.stores[0].currentFront).toBe(-250);
  });

  it("splits whole-group numbers evenly across the stores", () => {
    const g = readForm({ ...one, stores: "3", scope: "group", cards: [{ ...card, currentUnits: "300", acqUnits: "30" }] });
    expect(g.inputs?.byStore).toBe(false);
    expect(g.inputs?.stores.map((s) => [s.currentUnits, s.acqUnits])).toEqual([[100, 10], [100, 10], [100, 10]]);
  });

  it("reads each store's own card, by name", () => {
    const f: SimForm = {
      ...one,
      stores: "2",
      scope: "store",
      cards: [
        { ...card, name: " Linn " },
        { ...card, name: "", currentFront: "900" },
      ],
    };
    const r = readForm(f);
    expect(r.inputs?.byStore).toBe(true);
    expect(r.inputs?.stores.map((s) => [s.name, s.currentFront])).toEqual([["Linn", 1400], ["Store 2", 900]]);
    // A store left blank is flagged on its own card.
    const missing = readForm({ ...f, cards: [f.cards[0], EMPTY_STORE] });
    expect(missing.inputs).toBeNull();
    expect(missing.errors.cards[0]).toEqual({});
    expect(missing.errors.cards[1].currentUnits).toBeDefined();
  });

  it("charges the $500 fee only when DealerACQ buys the cars", () => {
    expect(readForm({ ...one, mode: "acquire" }).inputs?.acquireFeePerCar).toBe(500);
    expect(readForm({ ...one, mode: "software" }).inputs?.acquireFeePerCar).toBe(0);
  });
});

describe("simulateGroup", () => {
  const store = (over: Partial<StoreInputs> = {}): StoreInputs => ({ ...base, name: "S", ...over });

  it("matches simulate when every store is the same", () => {
    const i: SimInputs = { ...base, stores: 3, pack: 500, includeTrades: true, tradePct: 30, tradeRetailPct: 55, reconPerCar: 1200, reconMarginPct: 50 };
    const { stores: _n, ...one } = i;
    const g = simulateGroup({ stores: [0, 1, 2].map(() => ({ ...one, name: "S" })), byStore: false });
    const s = simulate(i);
    for (const k of ["net", "roiMultiple", "acqGrossPerCar", "storeGrossPerCar", "reconProfitPerCar"] as const) {
      expect(g[k]).toBeCloseTo(s[k] as number, 6);
    }
    expect(g.added.profit).toBeCloseTo(s.added.profit, 6);
    expect(g.cost).toEqual(s.cost);
    expect(g.breakEven).toBe(3 * (breakEvenUnitsPerStore(i) ?? 0));
  });

  it("adds up stores with different numbers, and prices the software by store count", () => {
    const g = simulateGroup({
      stores: [store({ acqUnits: 10 }), store({ currentFront: 400, currentBack: 600, acqUnits: 5 })],
      byStore: true,
    });
    // 10 × $3,000 + 5 × $1,000 = $35,000; 15 cars × $500 + 2 × $2,500 software.
    expect(g.added.acqGross).toBe(35000);
    expect(g.cost).toEqual({ acquireFees: 7500, softwareFeePerStore: 2500, software: 5000, total: 12500 });
    expect(g.net).toBe(22500);
    expect(g.acqGrossPerCar).toBeCloseTo(35000 / 15, 6);
    expect(g.byStore.map((b) => b.breakEven)).toEqual([1, 5]);
    expect(g.breakEven).toBe(6);
  });

  it("has no group break-even when a store can't cover its cost", () => {
    const g = simulateGroup({ stores: [store(), store({ currentFront: 100, currentBack: 100 })], byStore: true });
    expect(g.byStore[1].breakEven).toBeNull();
    expect(g.breakEven).toBeNull();
  });
});

describe("extraCarBreakdown", () => {
  it("lists each part of one extra car, adding up to what the break-even uses", () => {
    const i = { ...base, pack: 500, includeTrades: true, tradePct: 30, tradeRetailPct: 55, reconPerCar: 1200, reconMarginPct: 50 };
    const b = extraCarBreakdown(i);
    expect(b).toMatchObject({ front: 1400, back: 1600, pack: 500, recon: 600, perTrade: 4100 });
    expect(b.retailTradePct).toBeCloseTo(16.5, 6);
    expect(b.trade).toBeCloseTo(676.5, 6);
    expect(b.total).toBeCloseTo(1400 + 1600 + 500 + 600 + 676.5, 6);
    // The same total, as a group's profit per extra car.
    const g = simulateGroup({ stores: [{ ...i, name: "S" }], byStore: false, acquireFeePerCar: 0 });
    expect(g.added.profit / i.acqUnits).toBeCloseTo(b.total, 6);
  });

  it("averages a group by each store's extra cars", () => {
    const a = { ...base, name: "A", acqUnits: 30 };
    const b = { ...base, name: "B", currentFront: 400, currentBack: 600, acqUnits: 10 };
    expect(groupBreakdown([a, b]).total).toBeCloseTo((30 * 3000 + 10 * 1000) / 40, 6);
  });
});
