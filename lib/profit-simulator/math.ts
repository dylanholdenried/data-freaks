/**
 * Profit Simulator (demo site only): what DealerACQ could add to a dealer group, from numbers the
 * dealer types in. Pure math, nothing is read from or saved to the database.
 *
 * Every input is per store, per month. Results are for the whole group (× number of stores).
 * Decisions (Dylan, 12/18):
 * - Every DealerACQ purchase is an extra sale (on top of what the store sells today).
 * - DealerACQ cars gross the same as the store's own Pre-Owned cars (front, back and pack). The
 *   range shows them 25% lower or higher on front and back.
 * - Dealer packs are added back to gross, on today's cars, DealerACQ cars and trade-ins alike.
 * - Optional trade-ins: a share of DealerACQ buyers bring a trade, and only the share of those the
 *   store retails counts: each retailed trade is another car sold at the store's own average gross;
 *   wholesaled trades count as $0 (Dylan, 12/18: keep the trade numbers from looking inflated).
 * - Recon is profit for the store's service department: recon per car × the store's margin on it,
 *   on DealerACQ cars and retailed trade-ins.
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
  /** Dealer pack per car, added back to gross; 0 when left blank. */
  pack: number;
  /** Cars DealerACQ buys for the store each month. */
  acqUnits: number;
  /** Recon spent per car ($); 0 when left blank. */
  reconPerCar: number;
  /** The store's profit margin on recon work, as a percent (50 = 50%). */
  reconMarginPct: number;
  includeTrades: boolean;
  /** Percent of DealerACQ cars that bring a trade-in (50 = 50%). */
  tradePct: number;
  /** Percent of those trades the store retails; the rest are wholesaled at $0. */
  tradeRetailPct: number;
  /**
   * DealerACQ's fee per car bought; ACQUIRE_FEE_PER_CAR ($500) when left out. The Software Value
   * page passes 0: the dealer's own team buys the extra cars, so only the software is paid for.
   */
  acquireFeePerCar?: number;
};

function feePerCar(i: SimInputs): number {
  return Math.max(0, i.acquireFeePerCar ?? ACQUIRE_FEE_PER_CAR);
}

export type SimSide = {
  units: number;
  front: number;
  back: number;
  pack: number;
  /** Front + back + pack. */
  gross: number;
};

export type SimResult = {
  stores: number;
  /** Group totals per month. */
  today: SimSide;
  withAcq: SimSide;
  /** Gross on one DealerACQ car (front + back + pack) in this scenario. */
  acqGrossPerCar: number;
  /** Gross on one of the store's own cars (front + back + pack). */
  storeGrossPerCar: number;
  /** Recon profit on one added car. */
  reconProfitPerCar: number;
  added: {
    acqUnits: number;
    acqGross: number;
    /** Trades taken in on DealerACQ cars (retailed or wholesaled). */
    tradesTaken: number;
    /** Trades retailed: the only ones that add a sale and gross. */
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
  /** Added profit ÷ DealerACQ's cost (e.g. 4.2 means $4,200 back for every $1,000). Null when cost is 0. */
  roiMultiple: number | null;
  /** Percent increases vs today; null when today is 0. */
  unitsLiftPct: number | null;
  grossLiftPct: number | null;
};

function pct(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/**
 * Low / expected / high: DealerACQ cars' front and back gross 25% lower or higher than the store's
 * own average. Packs, trade-ins, recon, the cars bought and DealerACQ's cost stay as entered.
 */
export const RANGE_PCT = 25;
export const SCENARIO_FACTORS = { low: 1 - RANGE_PCT / 100, expected: 1, high: 1 + RANGE_PCT / 100 } as const;
export type ScenarioKey = keyof typeof SCENARIO_FACTORS;

/** Moves an amount by a factor in the "worse" or "better" direction, also when it is negative. */
function shift(amount: number, factor: number): number {
  return amount + Math.abs(amount) * (factor - 1);
}

function perCar(i: SimInputs, factor: number) {
  const takenShare = i.includeTrades ? Math.max(0, i.tradePct) / 100 : 0;
  // Only retailed trades add a sale; wholesaled ones count as $0.
  const tradeShare = takenShare * (Math.max(0, i.tradeRetailPct) / 100);
  const pack = Math.max(0, i.pack);
  const reconProfit = Math.max(0, i.reconPerCar) * (Math.max(0, i.reconMarginPct) / 100);
  const acqFront = shift(i.currentFront, factor);
  const acqBack = shift(i.currentBack, factor);
  return {
    takenShare,
    tradeShare,
    pack,
    reconProfit,
    acqFront,
    acqBack,
    acqGross: acqFront + acqBack + pack,
    storeGross: i.currentFront + i.currentBack + pack,
  };
}

/**
 * Cars DealerACQ must buy a month, per store, for the added profit to cover DealerACQ's whole cost
 * (purchase fees + software), rounded up to a whole car. Null when each car earns no more than
 * the purchase fee, so no number of cars covers the software.
 */
export function breakEvenUnitsPerStore(i: SimInputs): number | null {
  const stores = Math.max(1, Math.floor(i.stores));
  const c = perCar(i, 1);
  const profitPerPurchase = c.acqGross + c.tradeShare * c.storeGross + (1 + c.tradeShare) * c.reconProfit;
  const margin = profitPerPurchase - feePerCar(i);
  if (margin <= 0) return null;
  return Math.max(1, Math.ceil(softwareFeePerStore(stores) / margin - 1e-9));
}

export function simulate(i: SimInputs, factor: number = 1): SimResult {
  const stores = Math.max(1, Math.floor(i.stores));
  const c = perCar(i, factor);

  // Per store, per month.
  const curUnits = i.currentUnits;
  const acqUnits = i.acqUnits;
  const tradeUnits = acqUnits * c.tradeShare;

  const side = (units: number, front: number, back: number, pack: number): SimSide => ({
    units,
    front,
    back,
    pack,
    gross: front + back + pack,
  });

  const today = side(
    curUnits * stores,
    curUnits * i.currentFront * stores,
    curUnits * i.currentBack * stores,
    curUnits * c.pack * stores
  );
  const withAcq = side(
    today.units + (acqUnits + tradeUnits) * stores,
    today.front + (acqUnits * c.acqFront + tradeUnits * i.currentFront) * stores,
    today.back + (acqUnits * c.acqBack + tradeUnits * i.currentBack) * stores,
    today.pack + (acqUnits + tradeUnits) * c.pack * stores
  );

  const acqGross = acqUnits * c.acqGross * stores;
  const tradeGross = tradeUnits * c.storeGross * stores;
  const reconProfit = (acqUnits + tradeUnits) * c.reconProfit * stores;
  const profit = acqGross + tradeGross + reconProfit;

  const perStore = softwareFeePerStore(stores);
  const acquireFees = acqUnits * feePerCar(i) * stores;
  const software = perStore * stores;
  const costTotal = acquireFees + software;

  return {
    stores,
    today,
    withAcq,
    acqGrossPerCar: c.acqGross,
    storeGrossPerCar: c.storeGross,
    reconProfitPerCar: c.reconProfit,
    added: {
      acqUnits: acqUnits * stores,
      acqGross,
      tradesTaken: acqUnits * c.takenShare * stores,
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
  pack: string;
  acqUnits: string;
  reconPerCar: string;
  reconMarginPct: string;
  tradePct: string;
  tradeRetailPct: string;
  /** Whether cars sold today was typed per store or for the whole group. */
  unitsScope: VolumeScope;
  /** Whether the extra cars a month were typed per store or for the whole group. */
  acqScope: VolumeScope;
  /** How the dealer would use DealerACQ; "" until picked. */
  mode: SimMode | "";
};

/** Volume typed per store, or as a group total that is split evenly across the stores. */
export type VolumeScope = "store" | "group";

/**
 * acquire: DealerACQ buys the cars ($500 each) and the store pays for the software.
 * software: the dealer's own team buys more cars with the software; only the software is paid for.
 */
export type SimMode = "acquire" | "software";

/**
 * Starting trade numbers (Dylan, 12/18), from Jim Butler's history: DealerACQ cars brought a trade
 * 30% of the time (134 of 443 since Jan 2025), and about 55% of settled trades were retailed
 * (Aug-Oct 2026, followed by VIN). Editable for each demo.
 */
export const DEFAULT_TRADE_PCT = "30";
export const DEFAULT_TRADE_RETAIL_PCT = "55";

export const EMPTY_FORM: SimForm = {
  dealership: "",
  stores: "",
  currentUnits: "",
  currentFront: "",
  currentBack: "",
  pack: "",
  acqUnits: "",
  reconPerCar: "",
  reconMarginPct: "",
  tradePct: DEFAULT_TRADE_PCT,
  tradeRetailPct: DEFAULT_TRADE_RETAIL_PCT,
  unitsScope: "store",
  acqScope: "store",
  mode: "",
};

/** "$1,450", "1450.50", " 1,450 " → 1450.5; blank → null; anything else → NaN. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[$,%\s]/g, "");
  if (s === "") return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return Number.NaN;
  return Number(s);
}

export type FieldKey = Exclude<keyof SimForm, "dealership" | "unitsScope" | "acqScope" | "mode">;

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

  const stores = get("stores", { required: true, min: 1, max: 500, whole: true, label: "the number of stores" });
  // A group total is split evenly across the stores; everything below is per store.
  const perStore = (v: number, scope: VolumeScope) => (scope === "group" && stores >= 1 ? v / stores : v);
  const tradePct = get("tradePct", { required: false, min: 0, max: 100, label: "the share of cars with a trade" });
  // Trades count when the share is above 0 (0 or blank leaves them out).
  const includeTrades = tradePct > 0;
  const inputs: SimInputs = {
    stores,
    currentUnits: perStore(
      get("currentUnits", { required: true, min: 0, max: 100000, label: "cars sold a month" }),
      f.unitsScope
    ),
    currentFront: get("currentFront", { required: true, min: -100000, max: 100000, label: "average front gross" }),
    currentBack: get("currentBack", { required: true, min: -100000, max: 100000, label: "average back gross" }),
    pack: get("pack", { required: false, min: 0, max: 100000, label: "pack per car" }),
    acqUnits: perStore(
      get("acqUnits", { required: true, min: 0, max: 100000, label: "the extra cars a month" }),
      f.acqScope
    ),
    reconPerCar: get("reconPerCar", { required: false, min: 0, max: 100000, label: "recon per car" }),
    reconMarginPct: get("reconMarginPct", { required: false, min: 0, max: 100, label: "recon margin" }),
    includeTrades,
    tradePct,
    tradeRetailPct: includeTrades
      ? get("tradeRetailPct", { required: true, min: 0, max: 100, label: "the share of trades you retail" })
      : 0,
    // Buying with their own team: no DealerACQ purchase fee, only the software.
    acquireFeePerCar: f.mode === "software" ? 0 : ACQUIRE_FEE_PER_CAR,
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
