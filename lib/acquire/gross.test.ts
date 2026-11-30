import { describe, expect, it } from "vitest";
import { allInCost, effectiveGross, reconVariance } from "./cost";
import type { AcqPurchase } from "./types";
import {
  ACQUIRE_COMMISSION_RATE,
  redactReportedEconomics,
  reportedCommission,
  totalPayableGross,
} from "./reported";

describe("Acquire gross", () => {
  it("uses total gross when it is recorded", () => {
    expect(effectiveGross({ total_gross: 2500, front_gross: 1000, back_gross: 1000 })).toBe(2500);
  });
  it("otherwise front + back, treating a blank side as $0", () => {
    expect(effectiveGross({ total_gross: null, front_gross: 1800, back_gross: 700 })).toBe(2500);
    expect(effectiveGross({ total_gross: null, front_gross: -300, back_gross: null })).toBe(-300);
  });
  it("is blank when nothing is recorded", () => {
    expect(effectiveGross({ total_gross: null, front_gross: null, back_gross: null })).toBeNull();
  });
});

describe("Acquire all-in cost", () => {
  const base = { purchase_price: null, auction_fees: null, transport_cost: null, recon_cost: null, recon_estimate: null };
  it("adds purchase, fees, transport and recon", () => {
    expect(
      allInCost({ ...base, purchase_price: 20000, auction_fees: 400, transport_cost: 250, recon_cost: 1200 })
    ).toBe(21850);
  });
  it("uses the recon estimate until actual recon is known", () => {
    expect(allInCost({ ...base, purchase_price: 20000, recon_estimate: 800 })).toBe(20800);
    expect(allInCost({ ...base, purchase_price: 20000, recon_cost: 1000, recon_estimate: 800 })).toBe(21000);
  });
  it("is blank when every input is blank", () => {
    expect(allInCost(base)).toBeNull();
  });
  it("recon variance = actual − estimate", () => {
    expect(reconVariance({ recon_cost: 1200, recon_estimate: 800 } as AcqPurchase)).toBe(400);
    expect(reconVariance({ recon_cost: 1200, recon_estimate: null } as AcqPurchase)).toBeNull();
  });
});

describe("Acquire commission", () => {
  const blank = { reported_front_gross: null, reported_back_gross: null, pack_amount: null, buy_fee: null };

  it("payable gross = reported front + back + pack + buy fee", () => {
    expect(
      totalPayableGross({ reported_front_gross: 1500, reported_back_gross: 900, pack_amount: 500, buy_fee: 300 })
    ).toBe(3200);
    expect(totalPayableGross({ ...blank, reported_front_gross: 1000 })).toBe(1000);
    expect(totalPayableGross(blank)).toBeNull();
  });

  it("commission is 10% of payable gross, rounded to cents", () => {
    expect(ACQUIRE_COMMISSION_RATE).toBe(0.1);
    expect(reportedCommission(3200)).toBe(320);
    expect(reportedCommission(1234.56)).toBe(123.46);
    expect(reportedCommission(-500)).toBe(-50);
    expect(reportedCommission(null)).toBeNull();
  });

  it("redaction blanks every commission input before it reaches a dealer", () => {
    const redacted = redactReportedEconomics({
      id: "p1",
      reported_front_gross: 1500,
      reported_back_gross: 900,
      pack_amount: 500,
      buy_fee: 300,
    });
    expect(redacted).toEqual({ id: "p1", ...blank });
  });
});
