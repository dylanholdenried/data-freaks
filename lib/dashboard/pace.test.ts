import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeNeeded,
  computePaceSnapshot,
  computeWorkingDays,
  isDayCompleted,
  isFiDepartment,
  type CalendarDay,
} from "./pace";

/** Freeze "now" at a Central Time wall-clock moment (Nov is CST = UTC-6). */
function freezeCentral(isoLocal: string) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${isoLocal}-06:00`));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("working days", () => {
  it("defaults to Mon–Sat open, Sunday closed", () => {
    // November 2026: 30 days, 5 Sundays (1, 8, 15, 22, 29) → 25 working days.
    const days = computeWorkingDays(2026, 11, [], ["s1"]);
    expect(days).toHaveLength(25);
    expect(days).not.toContain("2026-11-01");
    expect(days).toContain("2026-11-02");
  });

  it("honors per-store overrides (closed holiday, open Sunday)", () => {
    const overrides: CalendarDay[] = [
      { store_id: "s1", date: "2026-11-26", is_working_day: false }, // Thanksgiving
      { store_id: "s1", date: "2026-11-29", is_working_day: true }, // open Sunday
    ];
    const days = computeWorkingDays(2026, 11, overrides, ["s1"]);
    expect(days).toHaveLength(25);
    expect(days).not.toContain("2026-11-26");
    expect(days).toContain("2026-11-29");
  });

  it("uses the union across selected stores", () => {
    const overrides: CalendarDay[] = [
      { store_id: "s1", date: "2026-11-26", is_working_day: false },
      // s2 stays open on Thanksgiving, so the combined view counts it.
    ];
    const days = computeWorkingDays(2026, 11, overrides, ["s1", "s2"]);
    expect(days).toContain("2026-11-26");
    // Another store's override doesn't leak in when it isn't selected.
    expect(computeWorkingDays(2026, 11, overrides, ["s2"])).toContain("2026-11-26");
  });
});

describe("day completed (6 PM Central cutoff)", () => {
  const ct = { year: 2026, month: 11, day: 17, hour: 17 };
  it("past days are complete, future days are not", () => {
    expect(isDayCompleted("2026-11-16", ct)).toBe(true);
    expect(isDayCompleted("2026-11-18", ct)).toBe(false);
  });
  it("today only counts from 6 PM", () => {
    expect(isDayCompleted("2026-11-17", ct)).toBe(false);
    expect(isDayCompleted("2026-11-17", { ...ct, hour: 18 })).toBe(true);
  });
});

describe("units needed per day", () => {
  it("no goal → empty", () => {
    expect(computeNeeded(10, null, 5)).toEqual({ kind: "empty" });
  });
  it("goal met → surplus", () => {
    expect(computeNeeded(230, 225, 3)).toEqual({ kind: "surplus", units: 5 });
  });
  it("behind → remaining units spread over remaining days", () => {
    expect(computeNeeded(200, 225, 5)).toEqual({ kind: "rate", rate: 5 });
  });
  it("behind with no days left → empty (no divide by zero)", () => {
    expect(computeNeeded(200, 225, 0)).toEqual({ kind: "empty" });
  });
});

describe("pace snapshot", () => {
  const nov = computeWorkingDays(2026, 11, [], ["s1"]); // 25 working days

  it("mid-month: pace line, projection, vs pace, to go", () => {
    // Tue Nov 17, 2026 at 7 PM CT → working days 2..17 minus Sundays 8, 15 = 14 done.
    freezeCentral("2026-11-17T19:00:00");
    const snap = computePaceSnapshot(140, 225, 2026, 11, nov, true, false);
    expect(snap.totalWorkingDays).toBe(25);
    expect(snap.completedWorkingDays).toBe(14);
    expect(snap.remainingWorkingDays).toBe(11);
    expect(snap.paceLineToday).toBe(126); // round(225 * 14 / 25)
    expect(snap.monthEndProjection).toBe(250); // round(140 / 14 * 25)
    expect(snap.vsPace).toBe(14);
    expect(snap.projectionVsGoal).toBe(25);
    expect(snap.toGo).toBe(85);
    expect(snap.needed).toEqual({ kind: "rate", rate: 85 / 11 });
  });

  it("before 6 PM, today is not yet counted", () => {
    freezeCentral("2026-11-17T12:00:00");
    const snap = computePaceSnapshot(140, 225, 2026, 11, nov, true, false);
    expect(snap.completedWorkingDays).toBe(13);
  });

  it("past months freeze at month end", () => {
    freezeCentral("2026-12-05T12:00:00");
    const snap = computePaceSnapshot(210, 225, 2026, 11, nov, false, false);
    expect(snap.completedWorkingDays).toBe(25);
    expect(snap.remainingWorkingDays).toBe(0);
    expect(snap.paceLineToday).toBe(225);
    expect(snap.monthEndProjection).toBe(210);
    expect(snap.needed).toEqual({ kind: "empty" });
  });

  it("future months have no projection yet", () => {
    freezeCentral("2026-10-15T12:00:00");
    const snap = computePaceSnapshot(0, 225, 2026, 11, nov, false, true);
    expect(snap.completedWorkingDays).toBe(0);
    expect(snap.paceLineToday).toBe(0);
    expect(snap.monthEndProjection).toBeNull();
  });

  it("no goal → goal-based numbers are blank", () => {
    freezeCentral("2026-11-17T19:00:00");
    const snap = computePaceSnapshot(140, null, 2026, 11, nov, true, false);
    expect(snap.paceLineToday).toBeNull();
    expect(snap.vsPace).toBeNull();
    expect(snap.toGo).toBeNull();
    expect(snap.monthEndProjection).toBe(250);
  });
});

describe("F&I department detection", () => {
  it.each(["F&I", "f & i", "FI", "F&I Dept"])("%s is F&I", (name) => {
    expect(isFiDepartment(name)).toBe(true);
  });
  it.each(["Pre-Owned", "Fleet", "Finance"])("%s is not F&I", (name) => {
    expect(isFiDepartment(name)).toBe(false);
  });
});
