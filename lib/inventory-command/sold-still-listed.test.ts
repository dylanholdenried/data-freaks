import { describe, expect, it } from "vitest";
import { findSoldStillListed, normalizeVin, soldStillListedText } from "./sold-still-listed";

const VIN = "1HGCM82633A004352";
const deal = (over: Partial<Parameters<typeof findSoldStillListed>[1][number]> = {}) => ({
  vin: VIN,
  store_id: "s1",
  store_name: "Linn",
  stock_number: "4046",
  sale_date: "2026-11-13",
  ...over,
});

describe("findSoldStillListed", () => {
  it("flags a car in stock since before its sale", () => {
    const m = findSoldStillListed([{ stk: "A1", vin: VIN, age: 40 }], [deal()], "2026-12-02");
    expect(m.get("A1")).toMatchObject({ saleDate: "2026-11-13", daysSinceSale: 19, dealStock: "4046" });
  });

  it("does not flag a car re-bought after the sale (younger than the sale)", () => {
    const m = findSoldStillListed([{ stk: "A1", vin: VIN, age: 5 }], [deal()], "2026-12-02");
    expect(m.size).toBe(0);
  });

  it("flags on the boundary (age equals days since sale)", () => {
    const m = findSoldStillListed([{ stk: "A1", vin: VIN, age: 19 }], [deal()], "2026-12-02");
    expect(m.has("A1")).toBe(true);
  });

  it("skips sales from the last couple of days (upload lag)", () => {
    const units = [{ stk: "A1", vin: VIN, age: 50 }];
    expect(findSoldStillListed(units, [deal({ sale_date: "2026-11-30" })], "2026-12-02").size).toBe(0);
    expect(findSoldStillListed(units, [deal({ sale_date: "2026-11-29" })], "2026-12-02").size).toBe(1);
  });

  it("ignores sales after the upload date, missing VINs and missing ages", () => {
    const m = findSoldStillListed(
      [
        { stk: "A1", vin: VIN, age: 99 },
        { stk: "A2", vin: null, age: 99 },
        { stk: "A3", vin: VIN, age: null },
      ],
      [deal({ sale_date: "2026-12-05" })],
      "2026-12-02"
    );
    expect(m.size).toBe(0);
  });

  it("matches lower-case deal VINs and picks the latest qualifying sale", () => {
    const m = findSoldStillListed(
      [{ stk: "A1", vin: VIN, age: 200 }],
      [deal({ vin: VIN.toLowerCase(), sale_date: "2026-08-01" }), deal({ sale_date: "2026-11-20" })],
      "2026-12-02"
    );
    expect(m.get("A1")?.saleDate).toBe("2026-11-20");
  });
});

describe("normalizeVin / soldStillListedText", () => {
  it("normalizes VINs", () => {
    expect(normalizeVin(` ${VIN.toLowerCase()} `)).toBe(VIN);
    expect(normalizeVin("SHORT")).toBeNull();
  });

  it("names the other store only when the sale was elsewhere", () => {
    const s = { saleDate: "2026-11-13", dealStoreId: "s1", dealStoreName: "Linn", dealStock: "4046", daysSinceSale: 19 };
    expect(soldStillListedText(s, "s2")).toBe(
      "Sold Nov 13 at Linn as 4046 (19 days ago) but still in the inventory upload"
    );
    expect(soldStillListedText(s, "s1")).toBe(
      "Sold Nov 13 as 4046 (19 days ago) but still in the inventory upload"
    );
  });
});
