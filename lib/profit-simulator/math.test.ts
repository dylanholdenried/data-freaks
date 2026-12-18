import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
  parseAmount,
  readForm,
  simulate,
  softwareFeePerStore,
  breakEvenUnitsPerStore,
  SCENARIO_FACTORS,
  type SimInputs,
} from "./math";

const base: SimInputs = {
  stores: 1,
  currentUnits: 100,
  currentFront: 1400,
  currentBack: 1600,
  acqUnits: 20,
  acqFront: 1500,
  acqBack: 2000,
  reconPerCar: 0,
  reconMarginPct: 0,
  includeTrades: false,
  tradePct: 0,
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
  it("adds DealerACQ cars on top of today's sales (one store)", () => {
    const r = simulate(base);
    expect(r.today).toEqual({ units: 100, front: 140_000, back: 160_000, gross: 300_000 });
    expect(r.withAcq).toEqual({ units: 120, front: 170_000, back: 200_000, gross: 370_000 });
    expect(r.added.acqGross).toBe(70_000);
    expect(r.added.profit).toBe(70_000);
    // 20 × $500 + $3,000 software
    expect(r.cost).toEqual({ acquireFees: 10_000, softwareFeePerStore: 3000, software: 3000, total: 13_000 });
    expect(r.net).toBe(57_000);
    expect(r.roiMultiple).toBeCloseTo(70_000 / 13_000, 10);
    expect(r.unitsLiftPct).toBeCloseTo(20, 10);
    expect(r.grossLiftPct).toBeCloseTo((70_000 / 300_000) * 100, 10);
  });

  it("multiplies per-store numbers by the number of stores and uses the group price", () => {
    const r = simulate({ ...base, stores: 3 });
    expect(r.today.units).toBe(300);
    expect(r.withAcq.gross).toBe(370_000 * 3);
    expect(r.added.acqUnits).toBe(60);
    // 60 × $500 + 3 × $2,000
    expect(r.cost.total).toBe(30_000 + 6_000);
    expect(r.cost.softwareFeePerStore).toBe(2000);
  });

  it("two stores pay $2,500 each", () => {
    expect(simulate({ ...base, stores: 2 }).cost.software).toBe(5000);
  });

  it("trade-ins sell at the store's own gross, only when switched on", () => {
    const off = simulate({ ...base, tradePct: 50 });
    expect(off.added.tradeUnits).toBe(0);
    const on = simulate({ ...base, includeTrades: true, tradePct: 50 });
    expect(on.added.tradeUnits).toBe(10);
    expect(on.added.tradeGross).toBe(10 * 3000);
    expect(on.withAcq.units).toBe(130);
    expect(on.withAcq.front).toBe(140_000 + 20 * 1500 + 10 * 1400);
    expect(on.added.profit).toBe(70_000 + 30_000);
  });

  it("recon profit is recon × margin on every added car", () => {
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
    expect(withTrades.withAcq.gross).toBe(300_000 + 70_000 + 30_000);
    expect(withTrades.added.profit).toBe(70_000 + 30_000 + 18_000);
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
    stores: "2",
    currentUnits: "100",
    currentFront: "$1,400",
    currentBack: "1600",
    acqUnits: "20",
    acqFront: "1500",
    acqBack: "2000",
  };

  it("starts blank and asks for every required box", () => {
    const { inputs, errors } = readForm(EMPTY_FORM);
    expect(inputs).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(
      ["acqBack", "acqFront", "acqUnits", "currentBack", "currentFront", "currentUnits", "stores"].sort()
    );
  });

  it("accepts a filled form; recon and trades are optional", () => {
    const { inputs, errors } = readForm(filled);
    expect(errors).toEqual({});
    expect(inputs).toMatchObject({ stores: 2, currentFront: 1400, reconPerCar: 0, tradePct: 0 });
  });

  it("needs the trade share once the switch is on", () => {
    expect(readForm({ ...filled, includeTrades: true }).errors.tradePct).toBeDefined();
    expect(readForm({ ...filled, includeTrades: true, tradePct: "120" }).errors.tradePct).toBeDefined();
    expect(readForm({ ...filled, includeTrades: true, tradePct: "50" }).inputs?.tradePct).toBe(50);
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

describe("breakEvenUnitsPerStore", () => {
  it("covers the software with the profit left after the $500 fee", () => {
    // $3,500 a car − $500 fee = $3,000 a car; one store's software is $3,000 → 1 car.
    expect(breakEvenUnitsPerStore(base)).toBe(1);
    // $1,500 − $500 = $1,000 a car → 3 cars for $3,000.
    expect(breakEvenUnitsPerStore({ ...base, acqFront: 700, acqBack: 800 })).toBe(3);
    // Three stores pay $2,000 each → 2 cars a store at $1,000 a car.
    expect(breakEvenUnitsPerStore({ ...base, stores: 3, acqFront: 700, acqBack: 800 })).toBe(2);
  });

  it("rounds up to a whole car", () => {
    // $1,800 − $500 = $1,300; $3,000 / $1,300 = 2.3 → 3 cars.
    expect(breakEvenUnitsPerStore({ ...base, acqFront: 900, acqBack: 900 })).toBe(3);
  });

  it("counts trade-ins and recon in the profit per car", () => {
    // $1,000 + 50% × $3,000 trade + 1.5 × $300 recon − $500 = $2,450 → 2 cars.
    const i = {
      ...base,
      acqFront: 400,
      acqBack: 600,
      includeTrades: true,
      tradePct: 50,
      reconPerCar: 600,
      reconMarginPct: 50,
    };
    expect(breakEvenUnitsPerStore(i)).toBe(2);
  });

  it("is null when a car earns no more than the fee", () => {
    expect(breakEvenUnitsPerStore({ ...base, acqFront: 200, acqBack: 300 })).toBeNull();
    expect(breakEvenUnitsPerStore({ ...base, acqFront: -900, acqBack: 300 })).toBeNull();
  });
});

describe("simulate with a range factor", () => {
  it("moves only the profit on added cars", () => {
    const low = simulate({ ...base, includeTrades: true, tradePct: 50 }, SCENARIO_FACTORS.low);
    expect(low.today.gross).toBe(300_000);
    expect(low.added.acqGross).toBe(70_000 * 0.75);
    expect(low.added.tradeGross).toBe(30_000 * 0.75);
    expect(low.cost.total).toBe(13_000);
    const high = simulate(base, SCENARIO_FACTORS.high);
    expect(high.added.acqGross).toBe(70_000 * 1.25);
    expect(simulate(base, SCENARIO_FACTORS.expected)).toEqual(simulate(base));
  });

  it("makes a negative front worse in the low case, not better", () => {
    const low = simulate({ ...base, acqFront: -400, acqBack: 2000 }, SCENARIO_FACTORS.low);
    // Front −$400 → −$500; back $2,000 → $1,500.
    expect(low.added.acqGross).toBe(20 * (-500 + 1500));
  });
});
