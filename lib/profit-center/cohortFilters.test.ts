import { describe, expect, it } from "vitest";
import {
  applyCohortInventoryFilters,
  EMPTY_DIAL_IN,
  type CohortFilterUnit,
} from "./cohortFilters";

function car(o: Partial<CohortFilterUnit> & { stk: string }): CohortFilterUnit & { stk: string } {
  return {
    store_id: "s1",
    veh: "2022 GMC Sierra 2500HD Denali",
    year: 2022,
    trim: "Denali",
    odometer: 45_000,
    disp: "retail",
    ...o,
  };
}

const LOT = [
  car({ stk: "A" }),
  car({ stk: "B", year: 2021, veh: "2021 GMC Sierra 2500HD AT4", trim: "AT4", odometer: 70_000 }),
  car({ stk: "C", year: 2024, veh: "2024 GMC Sierra 2500HD SLT", trim: "SLT" }),
  car({ stk: "D", year: 2004, veh: "2004 GMC Sierra 2500HD SLE", trim: "SLE", odometer: 190_000 }),
  car({ stk: "E", store_id: "s2" }),
  car({ stk: "F", year: null, veh: "2023 GMC Sierra 2500HD", trim: null, disp: "subprime" }),
];
const stks = (f: Partial<typeof EMPTY_DIAL_IN>) =>
  applyCohortInventoryFilters(LOT, { ...EMPTY_DIAL_IN, ...f }).map((u) => u.stk);

describe("cars on the lot follow the cohort's dial-in filters", () => {
  it("leaves the lot alone with no filters", () => {
    expect(stks({})).toEqual(["A", "B", "C", "D", "E", "F"]);
  });

  it("keeps only the chosen model years, reading the year from the vehicle when needed", () => {
    expect(stks({ years: [2021, 2022] })).toEqual(["A", "B", "E"]);
    expect(stks({ years: [2023] })).toEqual(["F"]);
  });

  it("matches miles, store and trim", () => {
    expect(stks({ miles: ["60-90k"] })).toEqual(["B"]);
    expect(stks({ storeIds: ["s2"] })).toEqual(["E"]);
    expect(stks({ trims: ["at4"] })).toEqual(["B"]);
    expect(
      applyCohortInventoryFilters([car({ stk: "G", trim: "Denali Ultimate" })], {
        ...EMPTY_DIAL_IN,
        trims: ["Denali"],
      })
    ).toHaveLength(1);
  });

  it("matches finance by the car's lot, and ignores acquisition source", () => {
    expect(stks({ financeTypes: ["subprime"] })).toEqual(["F"]);
    expect(stks({ financeTypes: ["prime"] })).toEqual(["A", "B", "C", "D", "E"]);
    expect(stks({ acquisitions: ["Auction"] })).toHaveLength(6);
  });
});
