import { describe, expect, it } from "vitest";
import {
  computeVr,
  daysSinceChange,
  daysUntilFirstOfNextMonth,
  hotAgeThreshold,
  isTtlFail,
  normalizeDisp,
  parseDateOnly,
  pomToPercent,
} from "./compute";
import { parseVautoExport, TEMPLATE_HEADERS } from "./parse";

function csv(rows: Record<string, string>[]): string {
  const header = TEMPLATE_HEADERS.join(",");
  const cell = (v: string) => (v.includes(",") ? `"${v}"` : v);
  const body = rows.map((r) => TEMPLATE_HEADERS.map((h) => cell(r[h] ?? "")).join(","));
  return [header, ...body].join("\n") + "\n";
}

describe("vAuto inventory import (CSV template)", () => {
  const units = parseVautoExport(
    csv([
      {
        stk: "A100",
        veh: "2022 Chevrolet Tahoe LT",
        age: "12",
        ph: "20",
        cost: "$41,250",
        price: "45995",
        pom: "0.943",
        last_price_change: "2026-11-25",
        at_srp: "300",
        at_vdp: "15",
        cars_srp: "200",
        cars_vdp: "10",
        disp: "Wholesale",
      },
      // Duplicate stock number: first one wins.
      { stk: "A100", veh: "dup", price: "1" },
      // No stock number: skipped.
      { stk: "", veh: "no stock" },
      { stk: "B200", veh: "2019 Ford F-150 XLT", disp: "Subprime" },
    ]),
    "2026-11-30",
    "upload.csv"
  );

  it("keeps one row per stock number and skips rows with no stock number", () => {
    expect(units.map((u) => u.stk)).toEqual(["A100", "B200"]);
  });

  it("parses money with $ and commas", () => {
    expect(units[0].cost).toBe(41250);
    expect(units[0].price).toBe(45995);
  });

  it("adds AutoTrader + Cars.com views and computes the view rate", () => {
    expect(units[0].srp).toBe(500);
    expect(units[0].vdp).toBe(25);
    expect(units[0].vr).toBe(5); // 25 / 500 = 5%
  });

  it("converts % of market and days since the last price change", () => {
    expect(units[0].pom).toBe(94.3);
    expect(units[0].dsr).toBe(5);
  });

  it("maps dispositions (blank → retail)", () => {
    expect(units[0].disp).toBe("wholesale");
    expect(units[1].disp).toBe("subprime");
    expect(normalizeDisp("")).toBe("retail");
    expect(normalizeDisp("Prime")).toBe("retail");
  });

  it("rejects an export with no usable rows", () => {
    expect(() => parseVautoExport(csv([{ stk: "" }]), "2026-11-30", "x.csv")).toThrow();
    expect(() => parseVautoExport(TEMPLATE_HEADERS.join(","), "2026-11-30", "x.csv")).toThrow();
  });
});

describe("inventory math", () => {
  it("view rate is blank with no search views", () => {
    expect(computeVr(10, 0)).toBeNull();
    expect(computeVr(null, 100)).toBeNull();
  });

  it("% of market accepts either 0.943 or 94.3", () => {
    expect(pomToPercent(0.943)).toBe(94.3);
    expect(pomToPercent(94.3)).toBe(94.3);
    expect(pomToPercent(null)).toBeNull();
  });

  it("a price change stamped tomorrow counts as today", () => {
    expect(daysSinceChange(parseDateOnly("2026-12-01"), "2026-11-30")).toBe(0);
    expect(daysSinceChange(null, "2026-11-30")).toBeNull();
  });

  it("hot-unit age threshold is 90 minus days until the 1st", () => {
    expect(daysUntilFirstOfNextMonth("2026-11-30")).toBe(1);
    expect(hotAgeThreshold("2026-11-30")).toBe(89);
    expect(daysUntilFirstOfNextMonth("2026-11-01")).toBe(30);
    expect(hotAgeThreshold("2026-11-01")).toBe(60);
  });

  it("TTL fail: older than the target with too few photos", () => {
    expect(isTtlFail({ age: 30, ph: 3 })).toBe(true);
    expect(isTtlFail({ age: 30, ph: 40 })).toBe(false);
    expect(isTtlFail({ age: 0, ph: 0 })).toBe(false);
  });
});
