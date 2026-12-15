import { describe, expect, it } from "vitest";
import {
  ALL_PILLS,
  buildSourceHealth,
  filterByDisp,
  financePill,
  type DispPill,
  priceBand,
  type SoldDeal,
  type TaggedMovement,
  type TaggedUnit,
} from "./acq-source";
import { dispOnOrBefore } from "./inventory-tab-data";
import type { InvDisposition } from "./types";

const STORE = "store-1";
const ASOF = "2026-12-01";

function unit(stk: string, disp: InvDisposition, pom: number | null, extra: Partial<TaggedUnit> = {}): TaggedUnit {
  return {
    stk,
    veh: null,
    body: null,
    age: 10,
    ph: 40,
    cost: 10_000,
    price: 12_000,
    pom,
    dsr: 0,
    srp: null,
    vdp: null,
    vr: null,
    mmr: null,
    jd: null,
    pt: null,
    disp,
    d_vdp: null,
    d_srp: null,
    d_p: null,
    d_ph: null,
    storeId: STORE,
    storeName: "Store",
    snapshotDate: ASOF,
    source: "Auction",
    sourceOrigin: null,
    sourceNote: null,
    ...extra,
  } as TaggedUnit;
}

function health(units: TaggedUnit[], movements: TaggedMovement[] = [], sold: SoldDeal[] = []) {
  return buildSourceHealth(units, {
    movements,
    sold,
    soldWindowDays: 30,
    asOfByStore: { [STORE]: ASOF },
    splitByStore: false,
    storeNames: { [STORE]: "Store" },
  });
}

describe("priceBand", () => {
  it("puts 96.0 and 100.0 in the middle band", () => {
    expect(priceBand(95.9)).toBe("lt96");
    expect(priceBand(96)).toBe("96to100");
    expect(priceBand(100)).toBe("96to100");
    expect(priceBand(100.1)).toBe("gt100");
  });
  it("leaves cars with no % of market out", () => {
    expect(priceBand(null)).toBeNull();
    expect(priceBand(undefined)).toBeNull();
    expect(priceBand(Number.NaN)).toBeNull();
  });
});

describe("filterByDisp", () => {
  const items: { d: DispPill | null }[] = [
    { d: "retail" },
    { d: "subprime" },
    { d: "wholesale" },
    { d: null },
  ];
  it("keeps everything (incl. unknown) when every pill is on", () => {
    expect(filterByDisp(items, (i) => i.d, new Set(ALL_PILLS))).toHaveLength(4);
  });
  it("drops unknown once any pill is off (even Cash)", () => {
    expect(filterByDisp(items, (i) => i.d, new Set<DispPill>(["retail", "subprime", "wholesale"]))).toHaveLength(3);
  });
  it("keeps only the selected kinds and drops unknown otherwise", () => {
    const out = filterByDisp(items, (i) => i.d, new Set<DispPill>(["retail", "wholesale"]));
    expect(out.map((i) => i.d)).toEqual(["retail", "wholesale"]);
  });
});

describe("buildSourceHealth price bands", () => {
  it("counts cars per band and the base with a % of market", () => {
    const { rows, total } = health([
      unit("A", "retail", 94),
      unit("B", "retail", 96),
      unit("C", "subprime", 100),
      unit("D", "wholesale", 105),
      unit("E", "retail", null, { price: null }),
    ]);
    expect(rows).toHaveLength(1);
    expect(total.bandLt96).toBe(1);
    expect(total.band96to100).toBe(2);
    expect(total.bandGt100).toBe(1);
    expect(total.bandBase).toBe(4);
    expect(total.units).toBe(5);
  });

  it("No Price and Stale count every selected car, not just prime", () => {
    const { total } = health([
      unit("A", "retail", null, { price: null, dsr: 9 }),
      unit("B", "subprime", null, { price: null, dsr: 9 }),
      unit("C", "wholesale", null, { price: null }),
    ]);
    expect(total.noPrice).toBe(3);
    expect(total.stale).toBe(2);
  });

  it("follows the pills for cars, movements and sold deals", () => {
    const units = [unit("A", "retail", 95), unit("B", "subprime", 101), unit("C", "wholesale", 90)];
    const moves: TaggedMovement[] = [
      { store_id: STORE, movement_date: "2026-11-20", type: "arrive", stk: "A", veh: null, age: 0, cost: 1, disp: "retail", source: "Auction" },
      { store_id: STORE, movement_date: "2026-11-21", type: "exit", stk: "Z", veh: null, age: 30, cost: 1, disp: "subprime", source: "Auction" },
      { store_id: STORE, movement_date: "2026-11-22", type: "exit", stk: "Y", veh: null, age: 30, cost: 1, disp: null, source: "Auction" },
    ];
    const sold: SoldDeal[] = [
      { store_id: STORE, stock_number: "S1", sale_date: "2026-11-25", acquisition_source: "Auction", front_profit: 0, back_profit: 0, sale_price: 0, age: 20, finance_type: "subprime" },
      { store_id: STORE, stock_number: "S2", sale_date: "2026-11-25", acquisition_source: "Auction", front_profit: 0, back_profit: 0, sale_price: 0, age: 20, finance_type: "cash" },
      { store_id: STORE, stock_number: "S3", sale_date: "2026-11-25", acquisition_source: "Auction", front_profit: 0, back_profit: 0, sale_price: 0, age: 20, finance_type: null },
    ];
    const sel = new Set<DispPill>(["subprime"]);
    const { total } = health(
      filterByDisp(units, (u) => u.disp, sel),
      filterByDisp(moves, (m) => m.disp, sel),
      filterByDisp(sold, (d) => financePill(d.finance_type), sel)
    );
    expect(total.units).toBe(1);
    expect(total.bandGt100).toBe(1);
    expect(total.arrivals30).toBe(0);
    expect(total.exits30).toBe(1);
    expect(total.sold).toBe(1);

    const all = health(units, moves, sold).total;
    expect(all.units).toBe(3);
    expect(all.exits30).toBe(2);
    expect(all.sold).toBe(3);

    const cashOnly = filterByDisp(sold, (d) => financePill(d.finance_type), new Set<DispPill>(["cash"]));
    expect(cashOnly.map((d) => d.stock_number)).toEqual(["S2"]);
  });
});

describe("sold-only sources", () => {
  it("gives a source with sales but no selected cars its own row", () => {
    const sold: SoldDeal[] = [
      { store_id: STORE, stock_number: "S9", sale_date: "2026-11-25", acquisition_source: "Street Purchase", front_profit: 0, back_profit: 0, sale_price: 0, age: 20, finance_type: "cash" },
    ];
    const { rows, total } = health([], [], sold);
    expect(rows.map((r) => [r.label, r.units, r.sold, r.daysSupply])).toEqual([["Street Purchase", 0, 1, 0]]);
    expect(total.sold).toBe(1);
  });
});

describe("movement disposition lookup", () => {
  const history = [
    { date: "2026-11-18", disp: "retail" as const },
    { date: "2026-11-20", disp: "wholesale" as const },
  ];
  it("uses the latest upload on or before the movement date", () => {
    expect(dispOnOrBefore(history, "2026-11-21")).toBe("wholesale"); // exit: last upload before it left
    expect(dispOnOrBefore(history, "2026-11-20")).toBe("wholesale");
    expect(dispOnOrBefore(history, "2026-11-19")).toBe("retail");
  });
  it("is null when no upload has the car", () => {
    expect(dispOnOrBefore(history, "2026-11-17")).toBeNull();
    expect(dispOnOrBefore(undefined, "2026-11-21")).toBeNull();
  });
  it("financePill maps the deal finance type to a pill", () => {
    expect(financePill("prime")).toBe("retail");
    expect(financePill("Subprime")).toBe("subprime");
    expect(financePill("cash")).toBe("cash");
    expect(financePill("lease")).toBe("lease");
    expect(financePill("bulk_upload")).toBeNull();
    expect(financePill(null)).toBeNull();
  });
});
