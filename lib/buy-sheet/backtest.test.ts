import { describe, expect, it } from "vitest";
import type { StoreScoreSettings } from "@/lib/score-settings/settings";
import { backtestCutoffs, backtestStore, summarize } from "./backtest";
import type { BuySheetDeal } from "./types";

const SETTINGS: StoreScoreSettings = {
  weightFront: 25,
  weightBack: 50,
  weightTurn: 25,
  weightTrade: 0,
  minVolume: 4,
  scoreLine: 70,
  daysSupply: 45,
};

let seq = 0;
function sale(date: string, o: Partial<BuySheetDeal> = {}): BuySheetDeal {
  return {
    id: `d${++seq}`,
    sale_date: date,
    store_id: "s1",
    vehicle_year: 2025,
    vehicle_make: "Jeep",
    vehicle_model: "Compass",
    trim: "Limited",
    front_profit: 3000,
    back_profit: 2500,
    sale_price: 25_000,
    age: 20,
    odometer: 45_000,
    source: null,
    hasTrade: false,
    ...o,
  };
}

const days = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.parse(`${from}T00:00:00Z`) + i * 3 * 86_400_000).toISOString().slice(0, 10)
  );

describe("backtest", () => {
  it("picks month starts whose next 60 days are over", () => {
    expect(backtestCutoffs("2026-12-16", 3)).toEqual(["2026-08-01", "2026-09-01", "2026-10-01"]);
  });

  it("scores rows on sales before the date and follows them after", () => {
    const good = (d: string) => sale(d);
    const bad = (d: string) =>
      sale(d, { vehicle_year: 2024, front_profit: 300, back_profit: 400, age: 90, sale_price: 18_000 });
    const deals = [
      // Before 2026-07-01.
      ...days("2026-04-01", 10).map(good),
      ...days("2026-04-02", 10).map(bad),
      // After: one of each, plus a sale far later that falls outside 60 days.
      ...days("2026-07-03", 4).map(good),
      ...days("2026-07-04", 3).map(bad),
      sale("2026-10-15"),
    ];
    const rows = backtestStore(deals, ["2026-07-01"], SETTINGS);
    const g = rows.find((r) => r.yearFrom === 2025)!;
    const b = rows.find((r) => r.yearFrom === 2024)!;
    expect(g).toMatchObject({ pass: true, sweetSpot: true });
    expect(g.predicted.count).toBe(10);
    expect(g.later).toHaveLength(4);
    expect(b).toMatchObject({ pass: false, sweetSpot: false });
    expect(b.later).toHaveLength(3);

    const s = summarize(rows);
    expect(s.pass.avgTotal).toBe(5500);
    expect(s.fail.avgTotal).toBe(700);
    expect(s.sweetSpot.sales).toBe(4);
    expect(s.sameLineOthers.sales).toBe(3);
    expect(s.gross).toMatchObject({ rows: 2, medianMiss: 0, within1000Pct: 100 });
    // Later cars cost exactly what earlier ones did: all at or under pay up to.
    expect(s.payUpTo).toMatchObject({ sales: 7, underPct: 100 });
    expect(s.byScore.reduce((a, o) => a + o.rows, 0)).toBe(2);
  });

  it("leaves out rows too thin to score", () => {
    const deals = [...days("2026-05-01", 2).map((d) => sale(d)), sale("2026-07-05")];
    expect(backtestStore(deals, ["2026-07-01"], SETTINGS)).toEqual([]);
  });
});
