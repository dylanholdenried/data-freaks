import { describe, expect, it } from "vitest";
import { computeWorkingDays } from "@/lib/dashboard/pace";
import { demoPaceSnapshot } from "./pace";
import { DEMO_TODAY, getAcqAutoGroupFixture } from "./acq-auto-group";

describe("demoPaceSnapshot", () => {
  const july = computeWorkingDays(2026, 7, [], ["s"]);

  it("counts working days before the frozen date as completed", () => {
    const p = demoPaceSnapshot(50, 80, july, "2026-07-29");
    expect(p.totalWorkingDays).toBe(27);
    expect(p.completedWorkingDays).toBe(24);
    expect(p.remainingWorkingDays).toBe(3);
    expect(p.monthEndProjection).toBe(Math.round((50 / 24) * 27));
    expect(p.needed).toEqual({ kind: "rate", rate: 10 });
  });

  it("freezes past months and leaves future months empty", () => {
    const june = computeWorkingDays(2026, 6, [], ["s"]);
    expect(demoPaceSnapshot(70, 60, june, "2026-07-29").remainingWorkingDays).toBe(0);
    const aug = computeWorkingDays(2026, 8, [], ["s"]);
    const future = demoPaceSnapshot(0, 60, aug, "2026-07-29");
    expect(future.completedWorkingDays).toBe(0);
    expect(future.monthEndProjection).toBeNull();
  });
});

describe("demo fixture", () => {
  it("has no deals after the frozen demo date", () => {
    const f = getAcqAutoGroupFixture();
    expect(f.deals.length).toBeGreaterThan(1000);
    expect(f.deals.every((d) => d.sale_date <= DEMO_TODAY)).toBe(true);
    expect(f.deals.every((d) => d.status !== "closed" || d.closed_on !== null)).toBe(true);
  });
});
