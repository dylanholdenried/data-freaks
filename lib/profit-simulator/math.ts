/**
 * Profit Simulator (demo site only): what DealerACQ could add to a dealer group, from numbers the
 * dealer types in. Pure math, nothing is read from or saved to the database.
 *
 * Every input is per store, per month. Results are for the whole group (× number of stores).
 * Decisions (Dylan, 12/18):
 * - Every DealerACQ purchase is an extra sale (on top of what the store sells today).
 * - Optional trade-ins: a share of DealerACQ buyers bring a trade, and each trade is another car
 *   sold at the store's own average front and back gross.
 * - Recon is profit for the store's service department: recon per car × the store's margin on it.
 * - DealerACQ's cost: $500 per car bought, plus software at $3,000 a month for a one-store group,
 *   $2,500 a store for two stores and $2,000 a store for three or more.
 */

export const ACQUIRE_FEE_PER_CAR = 500;

/** Monthly software price per store, by how many stores the group has. */
export function softwareFeePerStore(stores: number): number {
  if (stores <= 1) return 3000;
  if (stores === 2) return 2500;
  return 2000;
}

export type SimInputs = {
  stores: number;
  /** Cars the store sells a month today. */
  currentUnits: number;
  currentFront: number;
  currentBack: number;
  /** Cars DealerACQ buys for the store each month. */
  acqUnits: number;
  acqFront: number;
  acqBack: number;
  /** Recon spent per car ($); 0 when left blank. */
  reconPerCar: number;
  /** The store's profit margin on recon work, as a percent (50 = 50%). */
  reconMarginPct: number;
  includeTrades: boolean;
  /** Percent of DealerACQ cars that bring a trade-in (50 = 50%). */
  tradePct: number;
};

export type SimSide = {
  units: number;
  front: number;
  back: number;
  /** Front + back gross. */
  gross: number;
};

export type SimResult = {
  stores: number;
  /** Group totals per month. */
  today: SimSide;
  withAcq: SimSide;
  added: {
    acqUnits: number;
    acqGross: number;
    tradeUnits: number;
    tradeGross: number;
    /** Recon profit on the DealerACQ cars and the trade-ins. */
    reconProfit: number;
    /** All added profit: DealerACQ gross + trade-in gross + recon profit. */
    profit: number;
  };
  cost: {
    acquireFees: number;
    softwareFeePerStore: number;
    software: number;
    total: number;
  };
  /** Added profit minus DealerACQ's cost, per month. */
  net: number;
  /** Added profit ÷ DealerACQ's cost (e.g. 4.2 means $4.20 back for every $1). Null when cost is 0. */
  roiMultiple: number | null;
  /** Percent increases vs today; null when today is 0. */
  unitsLiftPct: number | null;
  grossLiftPct: number | null;
};

function pct(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/**
 * Low / expected / high: the profit on every added car (DealerACQ cars, trade-ins, recon) 25% lower
 * or higher than entered. Today's numbers, the cars bought and DealerACQ's cost stay as entered.
 */
export const RANGE_PCT = 25;
export const SCENARIO_FACTORS = { low: 1 - RANGE_PCT / 100, expected: 1, high: 1 + RANGE_PCT / 100 } as const;
export type ScenarioKey = keyof typeof SCENARIO_FACTORS;

/** Moves an amount by a factor in the "worse" or "better" direction, also when it is negative. */
function shift(amount: number, factor: number): number {
  return amount + Math.abs(amount) * (factor - 1);
}

/**
 * Cars DealerACQ must buy a month, per store, for the added profit to cover DealerACQ's whole cost
 * (purchase fees + software), rounded up to a whole car. Null when each car earns no more than
 * the purchase fee, so no number of cars covers the software.
 */
export function breakEvenUnitsPerStore(i: SimInputs): number | null {
  const stores = Math.max(1, Math.floor(i.stores));
  const tradeShare = i.includeTrades ? Math.max(0, i.tradePct) / 100 : 0;
  const reconProfitPerCar = Math.max(0, i.reconPerCar) * (Math.max(0, i.reconMarginPct) / 100);
  const profitPerPurchase =
    i.acqFront + i.acqBack + tradeShare * (i.currentFront + i.currentBack) + (1 + tradeShare) * reconProfitPerCar;
  const margin = profitPerPurchase - ACQUIRE_FEE_PER_CAR;
  if (margin <= 0) return null;
  return Math.max(1, Math.ceil(softwareFeePerStore(stores) / margin - 1e-9));
}

export function simulate(i: SimInputs, factor: number = 1): SimResult {
  const stores = Math.max(1, Math.floor(i.stores));
  const tradeShare = i.includeTrades ? Math.max(0, i.tradePct) / 100 : 0;
  const reconProfitPerCar = shift(
    Math.max(0, i.reconPerCar) * (Math.max(0, i.reconMarginPct) / 100),
    factor
  );
  // Gross on each added car (the range factor moves these; today's own gross stays as entered).
  const acqFront = shift(i.acqFront, factor);
  const acqBack = shift(i.acqBack, factor);
  const tradeFront = shift(i.currentFront, factor);
  const tradeBack = shift(i.currentBack, factor);

  // Per store, per month.
  const curUnits = i.currentUnits;
  const acqUnits = i.acqUnits;
  const tradeUnits = acqUnits * tradeShare;

  const today: SimSide = {
    units: curUnits * stores,
    front: curUnits * i.currentFront * stores,
    back: curUnits * i.currentBack * stores,
    gross: 0,
  };
  today.gross = today.front + today.back;

  const addFront = (acqUnits * acqFront + tradeUnits * tradeFront) * stores;
  const addBack = (acqUnits * acqBack + tradeUnits * tradeBack) * stores;
  const withAcq: SimSide = {
    units: today.units + (acqUnits + tradeUnits) * stores,
    front: today.front + addFront,
    back: today.back + addBack,
    gross: 0,
  };
  withAcq.gross = withAcq.front + withAcq.back;

  const acqGross = acqUnits * (acqFront + acqBack) * stores;
  const tradeGross = tradeUnits * (tradeFront + tradeBack) * stores;
  const reconProfit = (acqUnits + tradeUnits) * reconProfitPerCar * stores;
  const profit = acqGross + tradeGross + reconProfit;

  const perStore = softwareFeePerStore(stores);
  const acquireFees = acqUnits * ACQUIRE_FEE_PER_CAR * stores;
  const software = perStore * stores;
  const costTotal = acquireFees + software;

  return {
    stores,
    today,
    withAcq,
    added: {
      acqUnits: acqUnits * stores,
      acqGross,
      tradeUnits: tradeUnits * stores,
      tradeGross,
      reconProfit,
      profit,
    },
    cost: { acquireFees, softwareFeePerStore: perStore, software, total: costTotal },
    net: profit - costTotal,
    roiMultiple: costTotal > 0 ? profit / costTotal : null,
    unitsLiftPct: pct(withAcq.units - today.units, today.units),
    grossLiftPct: pct(withAcq.gross - today.gross, today.gross),
  };
}

/** The form's boxes, as typed (strings, blank allowed). */
export type SimForm = {
  dealership: string;
  stores: string;
  currentUnits: string;
  currentFront: string;
  currentBack: string;
  acqUnits: string;
  acqFront: string;
  acqBack: string;
  reconPerCar: string;
  reconMarginPct: string;
  includeTrades: boolean;
  tradePct: string;
};

export const EMPTY_FORM: SimForm = {
  dealership: "",
  stores: "",
  currentUnits: "",
  currentFront: "",
  currentBack: "",
  acqUnits: "",
  acqFront: "",
  acqBack: "",
  reconPerCar: "",
  reconMarginPct: "",
  includeTrades: false,
  tradePct: "",
};

/** "$1,450", "1450.50", " 1,450 " → 1450.5; blank → null; anything else → NaN. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[$,%\s]/g, "");
  if (s === "") return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return Number.NaN;
  return Number(s);
}

export type FieldKey = Exclude<keyof SimForm, "dealership" | "includeTrades">;

/**
 * Turns the typed boxes into inputs, or lists what still needs fixing (box → message).
 * Front gross may be negative (some stores lose money up front); counts and percents may not.
 */
export function readForm(f: SimForm): { inputs: SimInputs | null; errors: Partial<Record<FieldKey, string>> } {
  const errors: Partial<Record<FieldKey, string>> = {};
  const get = (
    key: FieldKey,
    opts: { required: boolean; min?: number; max?: number; whole?: boolean; label: string }
  ): number => {
    const v = parseAmount(f[key]);
    if (v == null) {
      if (opts.required) errors[key] = `Enter ${opts.label}.`;
      return 0;
    }
    if (!Number.isFinite(v)) {
      errors[key] = "Numbers only.";
      return 0;
    }
    if (opts.whole && !Number.isInteger(v)) {
      errors[key] = "Whole numbers only.";
      return 0;
    }
    if (opts.min != null && v < opts.min) {
      errors[key] = `Must be at least ${opts.min}.`;
      return 0;
    }
    if (opts.max != null && v > opts.max) {
      errors[key] = `Must be ${opts.max.toLocaleString("en-US")} or less.`;
      return 0;
    }
    return v;
  };

  const inputs: SimInputs = {
    stores: get("stores", { required: true, min: 1, max: 500, whole: true, label: "the number of stores" }),
    currentUnits: get("currentUnits", { required: true, min: 0, max: 10000, label: "cars sold a month" }),
    currentFront: get("currentFront", { required: true, min: -100000, max: 100000, label: "average front gross" }),
    currentBack: get("currentBack", { required: true, min: -100000, max: 100000, label: "average back gross" }),
    acqUnits: get("acqUnits", { required: true, min: 0, max: 10000, label: "cars DealerACQ buys a month" }),
    acqFront: get("acqFront", { required: true, min: -100000, max: 100000, label: "front gross on DealerACQ cars" }),
    acqBack: get("acqBack", { required: true, min: -100000, max: 100000, label: "back gross on DealerACQ cars" }),
    reconPerCar: get("reconPerCar", { required: false, min: 0, max: 100000, label: "recon per car" }),
    reconMarginPct: get("reconMarginPct", { required: false, min: 0, max: 100, label: "recon margin" }),
    includeTrades: f.includeTrades,
    tradePct: f.includeTrades
      ? get("tradePct", { required: true, min: 0, max: 100, label: "the share of cars with a trade" })
      : 0,
  };
  // Recon only counts with both boxes filled in.
  if (parseAmount(f.reconPerCar) != null && parseAmount(f.reconMarginPct) == null && !errors.reconPerCar) {
    errors.reconMarginPct = "Enter the margin too, or clear recon per car.";
  }
  if (parseAmount(f.reconMarginPct) != null && parseAmount(f.reconPerCar) == null && !errors.reconMarginPct) {
    errors.reconPerCar = "Enter recon per car too, or clear the margin.";
  }
  return { inputs: Object.keys(errors).length ? null : inputs, errors };
}
