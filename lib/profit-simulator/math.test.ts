import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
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
  const filled = {
    ...EMPTY_FORM,
    // Trades start filled in (30% / 55%); most tests here leave them out.
    tradePct: "",
    stores: "2",
    currentUnits: "100",
    currentFront: "$1,400",
    currentBack: "1600",
    acqUnits: "20",
  };

  it("starts blank and asks for every required box", () => {
    const { inputs, errors } = readForm(EMPTY_FORM);
    expect(inputs).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(
      ["acqUnits", "currentBack", "currentFront", "currentUnits", "stores"].sort()
    );
  });

  it("accepts a filled form; pack, recon and trades are optional", () => {
    const { inputs, errors } = readForm(filled);
    expect(errors).toEqual({});
    expect(inputs).toMatchObject({ stores: 2, currentFront: 1400, pack: 0, reconPerCar: 0, tradePct: 0 });
    expect(readForm({ ...filled, pack: "$450" }).inputs?.pack).toBe(450);
    expect(readForm({ ...filled, pack: "-5" }).errors.pack).toBeDefined();
  });

  it("starts trades at Jim Butler's 30% with a trade and 55% retailed", () => {
    const on = readForm({ ...filled, tradePct: EMPTY_FORM.tradePct }).inputs;
    expect(on).toMatchObject({ includeTrades: true, tradePct: 30, tradeRetailPct: 55 });
  });

  it("counts trades when the share is above 0, and then needs the retailed share", () => {
    expect(readForm({ ...filled, tradePct: "0" }).inputs?.includeTrades).toBe(false);
    expect(readForm({ ...filled, tradePct: "120" }).errors.tradePct).toBeDefined();
    expect(readForm({ ...filled, tradePct: "50", tradeRetailPct: "" }).errors.tradeRetailPct).toBeDefined();
    expect(readForm({ ...filled, tradePct: "50", tradeRetailPct: "150" }).errors.tradeRetailPct).toBeDefined();
    // No trades: the retailed box doesn't matter.
    expect(readForm({ ...filled, tradePct: "0", tradeRetailPct: "" }).errors).toEqual({});
    const ok = readForm({ ...filled, tradePct: "50", tradeRetailPct: "50" }).inputs;
    expect(ok).toMatchObject({ includeTrades: true, tradePct: 50, tradeRetailPct: 50 });
  });

  it("splits group totals evenly across the stores", () => {
    const g = readForm({ ...filled, currentUnits: "300", unitsScope: "group", acqUnits: "40", acqScope: "group" }).inputs;
    expect(g).toMatchObject({ stores: 2, currentUnits: 150, acqUnits: 20 });
    // Per store (the default) is used as typed.
    expect(readForm(filled).inputs).toMatchObject({ currentUnits: 100, acqUnits: 20 });
  });

  it("charges the $500 fee only when DealerACQ buys the cars", () => {
    expect(readForm({ ...filled, mode: "acquire" }).inputs?.acquireFeePerCar).toBe(500);
    expect(readForm({ ...filled, mode: "software" }).inputs?.acquireFeePerCar).toBe(0);
  });

  it("needs both recon boxes or neither", () => {
    expect(readForm({ ...filled, reconPerCar: "1200" }).errors.reconMarginPct).toBeDefined();
    expect(readForm({ ...filled, reconMarginPct: "50" }).errors.reconPerCar).toBeDefined();
    expect(readForm({ ...filled, reconPerCar: "1200", reconMarginPct: "50" }).inputs?.reconPerCar).toBe(1200);
  });

  it("rejects bad counts but allows a negative front gross", () => {
    expect(readForm({ ...filled, stores: "1.5" }).errors.stores).toBeDefined();
    expect(readForm({ ...filled, stores: "0" }).errors.stores).toBeDefined();
    expect(readForm({ ...filled, acqUnits: "-5" }).errors.acqUnits).toBeDefined();
    expect(readForm({ ...filled, currentFront: "-250" }).inputs?.currentFront).toBe(-250);
  });
});
