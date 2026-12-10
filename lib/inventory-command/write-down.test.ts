import { describe, expect, it } from "vitest";
import {
  buildWriteDownRows,
  pickWriteDownDeal,
  writeDownTotals,
  type WriteDownDeal,
  type WriteDownListItem,
} from "./write-down";

const SNAP = "2026-12-09";

const item = (over: Partial<WriteDownListItem> = {}): WriteDownListItem => ({
  stk: "A1",
  ymm: "2024 RAM 3500 LIMIT",
  vin: "123456",
  list_age: 60,
  write_down: 5000,
  pack: 1000,
  ...over,
});

const unit = (stk = "A1", age = 70, disp: string | null = "retail") => ({
  stk,
  vin: "1C6SRFHT0RN123456",
  year: 2024,
  make: "RAM",
  model: "3500",
  age,
  disp,
});

const deal = (over: Partial<WriteDownDeal> = {}): WriteDownDeal => ({
  stock_number: "A1",
  status: "closed",
  sale_date: "2026-12-01",
  created_at: "2026-12-01T10:00:00Z",
  front_profit: 2000,
  back_profit: 1500,
  age: 72,
  vin: "1C6SRFHT0RN123456",
  vehicle_year: 2024,
  vehicle_make: "RAM",
  vehicle_model: "3500",
  ...over,
});

const one = (u: ReturnType<typeof unit>[], d: WriteDownDeal[], i = item()) =>
  buildWriteDownRows([i], u, d, SNAP)[0]!;

describe("write-down status", () => {
  it("on inventory with no deal is Available", () => {
    const r = one([unit()], []);
    expect(r.status).toBe("available");
    expect(r.new_pl).toBeNull();
    expect(r.total_pl).toBeNull();
    expect(r.age).toBe(70);
  });

  it("on inventory, marked wholesale, with no deal is Wholesale", () => {
    expect(one([unit("A1", 70, "wholesale")], []).status).toBe("wholesale");
    expect(one([unit("A1", 70, " Wholesale ")], []).status).toBe("wholesale");
    expect(one([unit("A1", 70, "subprime")], []).status).toBe("available");
  });

  it("a live deal beats the wholesale mark", () => {
    expect(one([unit("A1", 70, "wholesale")], [deal({ status: "pending" })]).status).toBe("pending");
    expect(one([unit("A1", 70, "wholesale")], [deal({ status: "dead" })]).status).toBe("wholesale");
    expect(one([unit("A1", 70, "wholesale")], [deal()]).status).toBe("sold");
  });

  it("off inventory with no deal is Missing, aged from the sheet", () => {
    const r = one([], []);
    expect(r.status).toBe("missing");
    expect(r.age).toBe(60);
    expect(r.vin).toBe("123456");
  });

  it("pending deal on inventory is Pending Sale", () => {
    expect(one([unit()], [deal({ status: "pending" })]).status).toBe("pending");
  });

  it("pending deal off inventory is Sold", () => {
    expect(one([], [deal({ status: "pending" })]).status).toBe("sold");
  });

  it("delivered or closed deal off inventory is Sold, aged from the deal", () => {
    const r = one([], [deal({ status: "delivered" })]);
    expect(r.status).toBe("sold");
    expect(r.age).toBe(72);
    expect(one([], [deal()]).status).toBe("sold");
  });

  it("dead deals don't count", () => {
    expect(one([unit()], [deal({ status: "dead" })]).status).toBe("available");
    expect(one([], [deal({ status: "dead" })]).status).toBe("missing");
  });

  it("uses the newest non-dead deal", () => {
    const d = pickWriteDownDeal([
      deal({ status: "dead", created_at: "2026-12-08T00:00:00Z" }),
      deal({ status: "pending", created_at: "2026-11-01T00:00:00Z" }),
      deal({ status: "closed", created_at: "2026-12-05T00:00:00Z" }),
    ]);
    expect(d?.status).toBe("closed");
  });

  it("flags a closed deal on a car still on the upload", () => {
    const r = one([unit()], [deal({ sale_date: "2026-09-19" })]);
    expect(r.status).toBe("sold");
    expect(r.flagged).toBe(true);
  });

  it("does not flag a fresh closed deal (upload lag) or a delivered deal", () => {
    expect(one([unit()], [deal({ sale_date: "2026-12-08" })]).flagged).toBe(false);
    expect(one([unit()], [deal({ status: "delivered", sale_date: "2026-09-19" })]).flagged).toBe(false);
  });

  it("matches stock numbers despite spaces and case", () => {
    const r = buildWriteDownRows([item({ stk: "CP2754A" })], [], [deal({ stock_number: " cp2754a " })], SNAP)[0]!;
    expect(r.status).toBe("sold");
  });
});

describe("write-down P/L", () => {
  it("New P/L is front + back; Total P/L adds pack and subtracts the write-down", () => {
    const r = one([], [deal()]);
    expect(r.new_pl).toBe(3500);
    expect(r.total_pl).toBe(3500 + 1000 - 5000);
  });

  it("treats a missing front or back as zero, but no gross at all as blank", () => {
    expect(one([], [deal({ front_profit: null })]).new_pl).toBe(1500);
    expect(one([], [deal({ front_profit: null, back_profit: null })]).new_pl).toBeNull();
  });

  it("totals P/L only over cars with a deal", () => {
    const rows = buildWriteDownRows(
      [item(), item({ stk: "B2", write_down: 300, pack: 0 })],
      [unit("B2")],
      [deal()],
      SNAP
    );
    const t = writeDownTotals(rows);
    expect(t).toMatchObject({ units: 2, writeDown: 5300, pack: 1000, newPl: 3500, totalPl: -500, withDeal: 1 });
  });
});
