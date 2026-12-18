/**
 * Buyer vs DealerACQ (demo site only): what an in-house used-car buyer really costs a year,
 * against DealerACQ's purchase fee for the same cars. Pure math on typed numbers; nothing saved.
 *
 * Decisions (Dylan, 12/18): compare the $500-a-car purchase fee only. The software fee is a
 * separate conversation and is left out.
 */
import { ACQUIRE_FEE_PER_CAR, parseAmount } from "./math";

export type BuyerInputs = {
  /** Cars bought a month (the buyer, or DealerACQ, for the whole group). */
  carsPerMonth: number;
  salary: number;
  /** Bonus or commission per car bought. */
  payPerCar: number;
  /** Employer payroll taxes, % of pay. */
  payrollTaxPct: number;
  /** Health insurance and other benefits, a year. */
  benefits: number;
  /** Retirement match, % of pay. */
  retirementPct: number;
  /** Auction trips, flights, hotels, mileage: a month. */
  travelPerMonth: number;
  /** Phone, laptop, auction memberships and tools: a month. */
  toolsPerMonth: number;
  /** Recruiting and training a new buyer, one time. */
  hiringCost: number;
  /** How long a buyer usually stays; the hiring cost is spread over it. */
  yearsInJob: number;
};

export type BuyerLine = { key: string; label: string; amount: number };

export type BuyerResult = {
  carsPerYear: number;
  /** The buyer's costs a year, line by line (only lines above 0). */
  lines: BuyerLine[];
  buyerTotal: number;
  buyerPerCar: number | null;
  acqTotal: number;
  acqPerCar: number;
  /** Buyer total − DealerACQ total, a year (positive = DealerACQ costs less). */
  savings: number;
  savingsPct: number | null;
  /**
   * Cars a month above which the buyer would cost less per car than DealerACQ; null when the
   * buyer's own cost per car is already $500 or more (DealerACQ is always cheaper).
   */
  crossoverPerMonth: number | null;
};

export function compareBuyer(i: BuyerInputs): BuyerResult {
  const carsPerYear = Math.max(0, i.carsPerMonth) * 12;
  const taxRate = Math.max(0, i.payrollTaxPct) / 100;
  const retireRate = Math.max(0, i.retirementPct) / 100;
  const perCarPay = Math.max(0, i.payPerCar);
  const bonus = perCarPay * carsPerYear;
  const pay = Math.max(0, i.salary) + bonus;
  const hiringPerYear = i.yearsInJob > 0 ? Math.max(0, i.hiringCost) / i.yearsInJob : 0;

  const all: BuyerLine[] = [
    { key: "salary", label: "Salary", amount: Math.max(0, i.salary) },
    { key: "bonus", label: "Bonus or commission per car", amount: bonus },
    { key: "tax", label: "Payroll taxes", amount: pay * taxRate },
    { key: "benefits", label: "Health insurance and benefits", amount: Math.max(0, i.benefits) },
    { key: "retirement", label: "401(k) match", amount: pay * retireRate },
    { key: "travel", label: "Travel: auctions, flights, hotels, mileage", amount: Math.max(0, i.travelPerMonth) * 12 },
    { key: "tools", label: "Phone, laptop, memberships and tools", amount: Math.max(0, i.toolsPerMonth) * 12 },
    { key: "hiring", label: "Hiring and training (spread over the job)", amount: hiringPerYear },
  ];
  const lines = all.filter((l) => l.amount > 0);
  const buyerTotal = lines.reduce((s, l) => s + l.amount, 0);
  const acqTotal = carsPerYear * ACQUIRE_FEE_PER_CAR;

  // Buyer cost = fixed + variable × cars; DealerACQ = $500 × cars.
  const variablePerCar = perCarPay * (1 + taxRate + retireRate);
  const fixed = buyerTotal - bonus * (1 + taxRate + retireRate);
  const room = ACQUIRE_FEE_PER_CAR - variablePerCar;
  const crossoverPerMonth = room > 0 ? fixed / room / 12 : null;

  return {
    carsPerYear,
    lines,
    buyerTotal,
    buyerPerCar: carsPerYear > 0 ? buyerTotal / carsPerYear : null,
    acqTotal,
    acqPerCar: ACQUIRE_FEE_PER_CAR,
    savings: buyerTotal - acqTotal,
    savingsPct: buyerTotal > 0 ? ((buyerTotal - acqTotal) / buyerTotal) * 100 : null,
    crossoverPerMonth,
  };
}

export type BuyerForm = {
  dealership: string;
  carsPerMonth: string;
  salary: string;
  payPerCar: string;
  payrollTaxPct: string;
  benefits: string;
  retirementPct: string;
  travelPerMonth: string;
  toolsPerMonth: string;
  hiringCost: string;
  yearsInJob: string;
};

export const EMPTY_BUYER_FORM: BuyerForm = {
  dealership: "",
  carsPerMonth: "",
  salary: "",
  payPerCar: "",
  payrollTaxPct: "",
  benefits: "",
  retirementPct: "",
  travelPerMonth: "",
  toolsPerMonth: "",
  hiringCost: "",
  yearsInJob: "",
};

export type BuyerFieldKey = Exclude<keyof BuyerForm, "dealership">;

/** Cars a month and salary are required; every other box counts as $0 when blank. */
export function readBuyerForm(f: BuyerForm): {
  inputs: BuyerInputs | null;
  errors: Partial<Record<BuyerFieldKey, string>>;
} {
  const errors: Partial<Record<BuyerFieldKey, string>> = {};
  const get = (key: BuyerFieldKey, opts: { required?: boolean; max: number; label: string }): number => {
    const v = parseAmount(f[key]);
    if (v == null) {
      if (opts.required) errors[key] = `Enter ${opts.label}.`;
      return 0;
    }
    if (!Number.isFinite(v)) {
      errors[key] = "Numbers only.";
      return 0;
    }
    if (v < 0) {
      errors[key] = "Must be 0 or more.";
      return 0;
    }
    if (v > opts.max) {
      errors[key] = `Must be ${opts.max.toLocaleString("en-US")} or less.`;
      return 0;
    }
    return v;
  };
  const inputs: BuyerInputs = {
    carsPerMonth: get("carsPerMonth", { required: true, max: 10000, label: "cars bought a month" }),
    salary: get("salary", { required: true, max: 10_000_000, label: "the buyer's salary" }),
    payPerCar: get("payPerCar", { max: 100000, label: "pay per car" }),
    payrollTaxPct: get("payrollTaxPct", { max: 100, label: "payroll taxes" }),
    benefits: get("benefits", { max: 10_000_000, label: "benefits" }),
    retirementPct: get("retirementPct", { max: 100, label: "the 401(k) match" }),
    travelPerMonth: get("travelPerMonth", { max: 10_000_000, label: "travel" }),
    toolsPerMonth: get("toolsPerMonth", { max: 10_000_000, label: "tools" }),
    hiringCost: get("hiringCost", { max: 10_000_000, label: "hiring cost" }),
    yearsInJob: get("yearsInJob", { max: 50, label: "years in the job" }),
  };
  if (inputs.carsPerMonth === 0 && !errors.carsPerMonth) errors.carsPerMonth = "Enter at least 1 car.";
  if (inputs.hiringCost > 0 && inputs.yearsInJob <= 0 && !errors.yearsInJob) {
    errors.yearsInJob = "Enter how many years a buyer stays, to spread the hiring cost.";
  }
  return { inputs: Object.keys(errors).length ? null : inputs, errors };
}
