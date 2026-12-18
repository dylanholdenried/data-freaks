import { describe, expect, it } from "vitest";
import { EMPTY_BUYER_FORM, compareBuyer, readBuyerForm, type BuyerInputs } from "./buyer";

const base: BuyerInputs = {
  carsPerMonth: 20,
  salary: 80_000,
  payPerCar: 100,
  payrollTaxPct: 8,
  benefits: 15_000,
  retirementPct: 3,
  travelPerMonth: 1_500,
  toolsPerMonth: 300,
  hiringCost: 9_000,
  yearsInJob: 3,
};

describe("compareBuyer", () => {
  it("adds up the buyer's full cost a year", () => {
    const r = compareBuyer(base);
    // Pay: $80,000 + 240 cars × $100 = $104,000.
    const byKey = Object.fromEntries(r.lines.map((l) => [l.key, l.amount]));
    expect(byKey.salary).toBe(80_000);
    expect(byKey.bonus).toBe(24_000);
    expect(byKey.tax).toBeCloseTo(8_320, 6);
    expect(byKey.benefits).toBe(15_000);
    expect(byKey.retirement).toBeCloseTo(3_120, 6);
    expect(byKey.travel).toBe(18_000);
    expect(byKey.tools).toBe(3_600);
    expect(byKey.hiring).toBe(3_000);
    expect(r.buyerTotal).toBeCloseTo(155_040, 6);
    expect(r.buyerPerCar).toBeCloseTo(155_040 / 240, 6);
  });

  it("compares with DealerACQ's $500 a car only (no software)", () => {
    const r = compareBuyer(base);
    expect(r.acqTotal).toBe(120_000);
    expect(r.acqPerCar).toBe(500);
    expect(r.savings).toBeCloseTo(35_040, 6);
    expect(r.savingsPct).toBeCloseTo((35_040 / 155_040) * 100, 6);
  });

  it("finds the volume where a buyer would cost the same as DealerACQ", () => {
    const r = compareBuyer(base);
    // Each extra car costs the buyer $100 × 1.11 = $111; fixed costs $128,400 a year.
    // $128,400 / ($500 − $111) / 12 ≈ 27.5 cars a month.
    expect(r.crossoverPerMonth).toBeCloseTo(128_400 / 389 / 12, 6);
    const at = compareBuyer({ ...base, carsPerMonth: r.crossoverPerMonth! });
    expect(at.buyerTotal).toBeCloseTo(at.acqTotal, 4);
  });

  it("no crossover when the buyer's pay per car is already $500 or more", () => {
    expect(compareBuyer({ ...base, payPerCar: 500 }).crossoverPerMonth).toBeNull();
  });

  it("leaves out blank lines and does not spread hiring with no years", () => {
    const r = compareBuyer({ ...base, payPerCar: 0, benefits: 0, hiringCost: 9_000, yearsInJob: 0 });
    expect(r.lines.map((l) => l.key)).not.toContain("bonus");
    expect(r.lines.map((l) => l.key)).not.toContain("hiring");
  });
});

describe("readBuyerForm", () => {
  it("needs cars a month and salary; everything else may stay blank", () => {
    const empty = readBuyerForm(EMPTY_BUYER_FORM);
    expect(empty.inputs).toBeNull();
    expect(Object.keys(empty.errors).sort()).toEqual(["carsPerMonth", "salary"]);
    const ok = readBuyerForm({ ...EMPTY_BUYER_FORM, carsPerMonth: "20", salary: "$80,000" });
    expect(ok.errors).toEqual({});
    expect(ok.inputs).toMatchObject({ carsPerMonth: 20, salary: 80_000, benefits: 0 });
  });

  it("rejects negatives, 0 cars, and a hiring cost with no years", () => {
    const f = { ...EMPTY_BUYER_FORM, carsPerMonth: "20", salary: "80000" };
    expect(readBuyerForm({ ...f, travelPerMonth: "-1" }).errors.travelPerMonth).toBeDefined();
    expect(readBuyerForm({ ...f, carsPerMonth: "0" }).errors.carsPerMonth).toBeDefined();
    expect(readBuyerForm({ ...f, hiringCost: "9000" }).errors.yearsInJob).toBeDefined();
    expect(readBuyerForm({ ...f, payrollTaxPct: "120" }).errors.payrollTaxPct).toBeDefined();
  });
});
