import { describe, expect, it } from "vitest";
import {
  buildBoard,
  commissionRate,
  payWeekRange,
  payWeeks,
  payWeekStart,
  weekLabel,
  percentSold,
  percentTone,
  wholePercent,
  waitingToClose,
  type BrakePlusDeal,
} from "./compute";
import {
  brakePlusErrors,
  brakePlusPercentToDb,
  brakePlusSplitErrors,
  isBrakePlusRequired,
} from "./form";
import { buildPayrollSheets } from "./payroll-export";

const LAUNCH = "2026-12-14"; // a Monday

let n = 0;
function deal(p: Partial<BrakePlusDeal>): BrakePlusDeal {
  return {
    id: `d${++n}`,
    status: "closed",
    sale_date: "2026-12-14",
    closed_on: "2026-12-15",
    brake_plus: true,
    stock_number: `S${n}`,
    customer_last_name: "Smith",
    vehicle: "2024 Ram 1500",
    department: "Pre-Owned",
    splits: [{ salesperson_id: "amy", share_percent: 100, brake_plus_percent: null }],
    ...p,
  };
}

describe("pay weeks", () => {
  it("run Thursday to Wednesday", () => {
    expect(payWeekStart("2026-12-17")).toBe("2026-12-17"); // Thursday
    expect(payWeekStart("2026-12-23")).toBe("2026-12-17"); // Wednesday
    expect(payWeekStart("2026-12-24")).toBe("2026-12-24"); // next Thursday
    expect(payWeekStart("2027-01-01")).toBe("2026-12-31"); // across New Year
  });

  it("the first week is today (Monday 12/14) through Wednesday 12/16", () => {
    expect(payWeekRange(payWeekStart(LAUNCH), LAUNCH)).toEqual({ from: "2026-12-14", to: "2026-12-16" });
  });

  it("lists every week since launch, newest first", () => {
    expect(payWeeks(LAUNCH, "2026-12-25")).toEqual(["2026-12-24", "2026-12-17", "2026-12-10"]);
    expect(payWeeks(LAUNCH, "2026-12-01")).toEqual(["2026-12-10"]);
  });

  it("can start on another day: Linn runs Wednesday to Tuesday", () => {
    const WED = 3;
    expect(weekLabel(WED)).toBe("Wednesday to Tuesday");
    expect(payWeekStart("2026-12-16", WED)).toBe("2026-12-16"); // Wednesday
    expect(payWeekStart("2026-12-22", WED)).toBe("2026-12-16"); // Tuesday
    expect(payWeekRange(payWeekStart(LAUNCH, WED), LAUNCH)).toEqual({ from: "2026-12-14", to: "2026-12-15" });
    expect(payWeeks(LAUNCH, "2026-12-16", WED)).toEqual(["2026-12-16", "2026-12-09"]);
    expect(payWeekStart("2027-01-01", 0)).toBe("2026-12-27"); // Sunday start, across New Year
  });
});

it("commission is $100 in December and January, $50 otherwise", () => {
  expect(commissionRate("2026-12-14")).toBe(100);
  expect(commissionRate("2027-01-31")).toBe(100);
  expect(commissionRate("2027-02-01")).toBe(50);
  expect(commissionRate("2027-12-15")).toBe(50);
});

it("the rate goes by the closed date, not the sale date", () => {
  const pay = (sale_date: string, closed_on: string) =>
    buildBoard([deal({ sale_date, closed_on })], { from: LAUNCH, to: "2027-12-31" }, LAUNCH).total.pay;
  expect(pay("2027-01-30", "2027-02-03")).toBe(50);
  expect(pay("2027-01-30", "2027-01-31")).toBe(100);
});

it("counts a car sold before launch but closed after it, answered or not", () => {
  const all = { from: "2026-12-01", to: "2026-12-31" };
  const tally = (brake_plus: boolean | null, closed_on: string) =>
    buildBoard([deal({ sale_date: "2026-12-12", brake_plus, closed_on })], all, LAUNCH).total;
  expect(tally(false, "2026-12-14")).toMatchObject({ cars: 1, units: 0 });
  expect(tally(null, "2026-12-14")).toMatchObject({ cars: 1, units: 0 });
  expect(tally(true, "2026-12-14")).toMatchObject({ cars: 1, units: 1 });
  expect(tally(null, "2026-12-13").cars).toBe(0);
});

describe("board", () => {
  const week1 = { from: "2026-12-14", to: "2026-12-16" };
  const week3 = { from: "2026-12-24", to: "2026-12-30" };

  it("pays in the week the deal closes, not the week it was booked", () => {
    const d = deal({ sale_date: "2026-12-14", closed_on: "2026-12-24" });
    expect(buildBoard([d], week1, LAUNCH).total.units).toBe(0);
    const b = buildBoard([d], week3, LAUNCH);
    expect(b.total.pay).toBe(100);
    expect(b.bySalesperson.get("amy")?.unitsByDay).toEqual({ "2026-12-24": 1 });
  });

  it("leaves out open, lost and unwound deals", () => {
    const deals = ["pending", "delivered", "dead", "unwound"].map((status) => deal({ status }));
    expect(buildBoard(deals, week1, LAUNCH).total.cars).toBe(0);
    expect(waitingToClose(deals, LAUNCH)).toHaveLength(2);
  });

  it("splits the commission on its own percentages, and the car count on the deal's", () => {
    const d = deal({
      splits: [
        { salesperson_id: "amy", share_percent: 50, brake_plus_percent: 100 },
        { salesperson_id: "bo", share_percent: 50, brake_plus_percent: 0 },
      ],
    });
    const { total, bySalesperson } = buildBoard([d], week1, LAUNCH);
    const amy = bySalesperson.get("amy")!;
    const bo = bySalesperson.get("bo")!;
    expect([amy.units, amy.pay, amy.cars]).toEqual([1, 100, 0.5]);
    expect([bo.units, bo.pay, bo.cars]).toEqual([0, 0, 0.5]);
    // Never above 100%, and the store total counts the car once.
    expect(percentSold(amy)).toBe(1);
    expect([total.cars, total.units, total.pay]).toEqual([1, 1, 100]);
  });

  it("follows the deal split when no Brake Plus split was entered", () => {
    const d = deal({
      splits: [
        { salesperson_id: "amy", share_percent: 70, brake_plus_percent: null },
        { salesperson_id: "bo", share_percent: 30, brake_plus_percent: null },
      ],
    });
    const { bySalesperson } = buildBoard([d], week1, LAUNCH);
    expect(bySalesperson.get("amy")!.pay).toBeCloseTo(70);
    expect(bySalesperson.get("bo")!.pay).toBeCloseTo(30);
  });

  it("percent sold counts every answered car, and skips cars sold before launch", () => {
    const deals = [
      deal({}),
      deal({ brake_plus: false }),
      deal({ brake_plus: false, department: "Chevrolet Fleet" }),
      deal({ brake_plus: null, closed_on: "2026-12-10" }), // closed before launch, never asked
      deal({ brake_plus: true, sale_date: "2026-12-10" }), // sold before launch, closed after
    ];
    const { total } = buildBoard(deals, week1, LAUNCH);
    expect([total.cars, total.units]).toEqual([4, 2]);
    expect(percentSold(total)).toBe(0.5);
  });

  it("no cars closed is a blank percent, not 0%", () => {
    expect(percentSold(buildBoard([], week1, LAUNCH).total)).toBeNull();
  });
});

it("is green at the 75% goal, yellow from 55%, red below", () => {
  expect([1, 0.75, 0.7499, 0.55, 0.5499, 0, null].map(percentTone)).toEqual([
    "green", "green", "yellow", "yellow", "red", "red", null,
  ]);
});

it("the percent shown never disagrees with its color", () => {
  expect([0.746, 0.7449, 0.75, 0.546, 0.55, 2 / 3, 0, 1].map(wholePercent)).toEqual([
    74, 74, 75, 54, 55, 67, 0, 100,
  ]);
});

describe("deal form", () => {
  const one = [{ salesperson_id: "amy", share: "100", brakePlusShare: null }];
  const two = (a: string | null, b: string | null) => [
    { salesperson_id: "amy", share: "50", brakePlusShare: a },
    { salesperson_id: "bo", share: "50", brakePlusShare: b },
  ];

  it("needs an answer from launch day on, only at Brake Plus stores", () => {
    expect(isBrakePlusRequired(LAUNCH, "2026-12-14")).toBe(true);
    expect(isBrakePlusRequired(LAUNCH, "2026-12-13")).toBe(false); // reopened, first closed before launch
    expect(isBrakePlusRequired(LAUNCH, null)).toBe(true);
    expect(isBrakePlusRequired(null, "2026-12-14")).toBe(false);
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "", one)).toHaveLength(1);
    expect(brakePlusSplitErrors("", one)).toEqual([]); // a new deal may be saved unanswered
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "no", one)).toEqual([]);
    expect(brakePlusErrors(null, "2026-12-14", "", one)).toEqual([]);
  });

  it("a Brake Plus split must total 100%", () => {
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "yes", two("80", "20"))).toEqual([]);
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "yes", two("80", "30"))).toHaveLength(1);
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "yes", two("", "100"))).toHaveLength(1);
    expect(brakePlusErrors(LAUNCH, "2026-12-14", "no", two("80", "30"))).toEqual([]);
  });

  it("saves a split only when it differs from following the deal", () => {
    const custom = two("80", "20");
    expect(brakePlusPercentToDb(custom[0], "yes", custom)).toBe(80);
    expect(brakePlusPercentToDb(custom[0], "no", custom)).toBeNull();
    const follow = two(null, null);
    expect(brakePlusPercentToDb(follow[0], "yes", follow)).toBeNull();
  });
});

it("payroll download lists totals and the cars behind them", () => {
  const names = new Map([["amy", "Amy"], ["bo", "Bo"]]);
  const deals = [
    deal({ splits: [
      { salesperson_id: "amy", share_percent: 50, brake_plus_percent: 75 },
      { salesperson_id: "bo", share_percent: 50, brake_plus_percent: 25 },
    ] }),
    deal({ brake_plus: false }),
  ];
  const { pay, cars } = buildPayrollSheets(deals, names, "Linn", { from: "2026-12-14", to: "2026-12-16" }, LAUNCH);
  expect(pay.slice(4)).toEqual([
    ["Amy", 1.5, 0.75, "33%", 75],
    ["Bo", 0.5, 0.25, "100%", 25],
    ["TOTAL", 2, 1, "50%", 100],
  ]);
  expect(cars).toHaveLength(4);
  expect(cars.slice(1).map((c) => [c[0], c[1], c[10]])).toEqual([
    ["Amy", "Yes", 75], ["Amy", "No", 0], ["Bo", "Yes", 25],
  ]);
});
