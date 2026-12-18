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

/* ---------------------------------------------------------------------------------------------
 * A group, store by store (Dylan, 12/18): each store can have its own cars, gross, pack, recon and
 * trade numbers, and its own extra cars. The group is the sum of its stores; the software is priced
 * by the group's store count. Typed "for the whole group", every store gets the same numbers, with
 * the group's cars split evenly.
 * ------------------------------------------------------------------------------------------- */

export type StoreInputs = Omit<SimInputs, "stores" | "acquireFeePerCar"> & { name: string };

export type GroupInputs = {
  stores: StoreInputs[];
  /** true: each store was typed on its own; false: one set of numbers for the whole group. */
  byStore: boolean;
  /** $500 when DealerACQ buys the cars; 0 when the dealer's own team does. */
  acquireFeePerCar?: number;
};

export type StoreResult = {
  name: string;
  inputs: StoreInputs;
  result: SimResult;
  /** Extra cars a month this store needs to cover its share of the cost; null when none would. */
  breakEven: number | null;
};

export type GroupResult = SimResult & {
  byStore: StoreResult[];
  /** Sum of the stores' break-evens; null when any store has none. */
  breakEven: number | null;
};

function groupFee(g: GroupInputs): number {
  return Math.max(0, g.acquireFeePerCar ?? ACQUIRE_FEE_PER_CAR);
}

export function simulateGroup(g: GroupInputs, factor: number = 1): GroupResult {
  const n = Math.max(1, g.stores.length);
  const fee = groupFee(g);
  const byStore: StoreResult[] = g.stores.map((s) => ({
    name: s.name,
    inputs: s,
    result: simulate({ ...s, stores: 1, acquireFeePerCar: fee }, factor),
    breakEven: breakEvenUnitsPerStore({ ...s, stores: n, acquireFeePerCar: fee }),
  }));
  const sum = (f: (r: SimResult) => number) => byStore.reduce((a, b) => a + f(b.result), 0);
  const side = (k: "today" | "withAcq"): SimSide => ({
    units: sum((r) => r[k].units),
    front: sum((r) => r[k].front),
    back: sum((r) => r[k].back),
    pack: sum((r) => r[k].pack),
    gross: sum((r) => r[k].gross),
  });
  const today = side("today");
  const withAcq = side("withAcq");
  const added = {
    acqUnits: sum((r) => r.added.acqUnits),
    acqGross: sum((r) => r.added.acqGross),
    tradesTaken: sum((r) => r.added.tradesTaken),
    tradeUnits: sum((r) => r.added.tradeUnits),
    tradeGross: sum((r) => r.added.tradeGross),
    reconProfit: sum((r) => r.added.reconProfit),
    profit: sum((r) => r.added.profit),
  };
  const mean = (f: (r: SimResult) => number) => sum(f) / Math.max(1, byStore.length);
  const ratio = (num: number, den: number, fallback: number) => (den > 0 ? num / den : fallback);

  const perStore = softwareFeePerStore(n);
  const acquireFees = added.acqUnits * fee;
  const software = perStore * n;
  const costTotal = acquireFees + software;
  const breakEvens = byStore.map((b) => b.breakEven);
  return {
    stores: n,
    today,
    withAcq,
    acqGrossPerCar: ratio(added.acqGross, added.acqUnits, mean((r) => r.acqGrossPerCar)),
    storeGrossPerCar: ratio(added.tradeGross, added.tradeUnits, ratio(today.gross, today.units, mean((r) => r.storeGrossPerCar))),
    reconProfitPerCar: ratio(added.reconProfit, added.acqUnits + added.tradeUnits, mean((r) => r.reconProfitPerCar)),
    added,
    cost: { acquireFees, softwareFeePerStore: perStore, software, total: costTotal },
    net: added.profit - costTotal,
    roiMultiple: costTotal > 0 ? added.profit / costTotal : null,
    unitsLiftPct: pct(withAcq.units - today.units, today.units),
    grossLiftPct: pct(withAcq.gross - today.gross, today.gross),
    byStore,
    breakEven: breakEvens.some((b) => b == null) ? null : breakEvens.reduce<number>((a, b) => a + (b ?? 0), 0),
  };
}

/**
 * What one extra car is worth, line by line (shown on the extra cars step):
 * front + back + pack + recon profit on the car + trade profit, where trade profit is the share of
 * cars that add a retailed trade × that trade's gross and recon profit. The total is the same
 * number the break-even and the results use.
 */
export type CarBreakdown = {
  front: number;
  back: number;
  pack: number;
  recon: number;
  trade: number;
  total: number;
  /** Percent of extra cars that add a retailed trade (trade % × retail %). */
  retailTradePct: number;
  /** Gross + recon profit on one retailed trade. */
  perTrade: number;
};

export function extraCarBreakdown(s: Omit<SimInputs, "stores">): CarBreakdown {
  const c = perCar({ ...s, stores: 1 }, 1);
  const perTrade = c.storeGross + c.reconProfit;
  const trade = c.tradeShare * perTrade;
  return {
    front: c.acqFront,
    back: c.acqBack,
    pack: c.pack,
    recon: c.reconProfit,
    trade,
    total: c.acqGross + c.reconProfit + trade,
    retailTradePct: c.tradeShare * 100,
    perTrade,
  };
}

/** The group's average extra car, weighted by each store's extra cars (or cars sold, or evenly). */
export function groupBreakdown(stores: StoreInputs[]): CarBreakdown {
  const parts = stores.map((s) => extraCarBreakdown(s));
  const pick = (f: (s: StoreInputs) => number) => stores.map((s) => Math.max(0, f(s)));
  let w = pick((s) => s.acqUnits);
  if (w.every((x) => x === 0)) w = pick((s) => s.currentUnits);
  if (w.every((x) => x === 0)) w = stores.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const avg = (k: keyof CarBreakdown) => parts.reduce((a, p, i) => a + p[k] * w[i], 0) / total;
  return {
    front: avg("front"),
    back: avg("back"),
    pack: avg("pack"),
    recon: avg("recon"),
    trade: avg("trade"),
    total: avg("total"),
    retailTradePct: avg("retailTradePct"),
    perTrade: avg("perTrade"),
  };
}

/* ---------------------------------------------------------------------------------------------
 * The form, as typed (strings, blank allowed).
 * ------------------------------------------------------------------------------------------- */

/** One store's boxes (or the whole group's, typed once). */
export type StoreForm = {
  name: string;
  currentUnits: string;
  currentFront: string;
  currentBack: string;
  pack: string;
  reconPerCar: string;
  reconMarginPct: string;
  tradePct: string;
  tradeRetailPct: string;
  acqUnits: string;
};

export type SimForm = {
  dealership: string;
  stores: string;
  /** Each store on its own, or one set of numbers for the whole group. */
  scope: VolumeScope;
  /** How the dealer would use DealerACQ; "" until picked. */
  mode: SimMode | "";
  /** One card per store (by store), or cards[0] for the whole group. */
  cards: StoreForm[];
};

/** Store by store, or one set of numbers for the group (cars split evenly across the stores). */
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

export const EMPTY_STORE: StoreForm = {
  name: "",
  currentUnits: "",
  currentFront: "",
  currentBack: "",
  pack: "",
  reconPerCar: "",
  reconMarginPct: "",
  tradePct: DEFAULT_TRADE_PCT,
  tradeRetailPct: DEFAULT_TRADE_RETAIL_PCT,
  acqUnits: "",
};

export const EMPTY_FORM: SimForm = {
  dealership: "",
  stores: "",
  scope: "store",
  mode: "",
  cards: [EMPTY_STORE],
};

/** "$1,450", "1450.50", " 1,450 " → 1450.5; blank → null; anything else → NaN. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[$,%\s]/g, "");
  if (s === "") return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return Number.NaN;
  return Number(s);
}

export type StoreFieldKey = Exclude<keyof StoreForm, "name">;
export type CardErrors = Partial<Record<StoreFieldKey, string>>;
export type FormErrors = { stores?: string; cards: CardErrors[] };

type Rule = { required: boolean; min?: number; max?: number; whole?: boolean; label: string };

function readNumber(raw: string, rule: Rule): { value: number; error?: string } {
  const v = parseAmount(raw);
  if (v == null) return rule.required ? { value: 0, error: `Enter ${rule.label}.` } : { value: 0 };
  if (!Number.isFinite(v)) return { value: 0, error: "Numbers only." };
  if (rule.whole && !Number.isInteger(v)) return { value: 0, error: "Whole numbers only." };
  if (rule.min != null && v < rule.min) return { value: 0, error: `Must be at least ${rule.min}.` };
  if (rule.max != null && v > rule.max) {
    return { value: 0, error: `Must be ${rule.max.toLocaleString("en-US")} or less.` };
  }
  return { value: v };
}

/** Number of stores as typed, or 1 while it isn't a whole number from 1 up. */
export function typedStoreCount(f: SimForm): number {
  const n = parseAmount(f.stores);
  return n != null && Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
}

/** Store by store only with 2+ stores and "Per store" picked. */
export function isByStore(f: SimForm): boolean {
  return f.scope === "store" && typedStoreCount(f) > 1;
}

/** The cards in use: one per store (by store) or just the first (whole group / one store). */
export function activeCards(f: SimForm): StoreForm[] {
  if (!isByStore(f)) return [f.cards[0] ?? EMPTY_STORE];
  const n = typedStoreCount(f);
  return Array.from({ length: n }, (_, i) => f.cards[i] ?? EMPTY_STORE);
}

/** Reads one card. Front gross may be negative (some stores lose money up front). */
export function readCard(card: StoreForm): { store: Omit<StoreInputs, "name"> | null; errors: CardErrors } {
  const errors: CardErrors = {};
  const get = (key: StoreFieldKey, rule: Rule) => {
    const r = readNumber(card[key], rule);
    if (r.error) errors[key] = r.error;
    return r.value;
  };
  const tradePct = get("tradePct", { required: false, min: 0, max: 100, label: "the trade percentage" });
  // Trades count when the trade percentage is above 0 (0 or blank leaves them out).
  const includeTrades = tradePct > 0;
  const store = {
    currentUnits: get("currentUnits", { required: true, min: 0, max: 100000, label: "cars sold a month" }),
    currentFront: get("currentFront", { required: true, min: -100000, max: 100000, label: "average front gross" }),
    currentBack: get("currentBack", { required: true, min: -100000, max: 100000, label: "average back gross" }),
    pack: get("pack", { required: false, min: 0, max: 100000, label: "pack per car" }),
    acqUnits: get("acqUnits", { required: true, min: 0, max: 100000, label: "the extra cars a month" }),
    reconPerCar: get("reconPerCar", { required: false, min: 0, max: 100000, label: "recon per car" }),
    reconMarginPct: get("reconMarginPct", { required: false, min: 0, max: 100, label: "recon margin" }),
    includeTrades,
    tradePct,
    tradeRetailPct: includeTrades
      ? get("tradeRetailPct", { required: true, min: 0, max: 100, label: "the share of trades you retail" })
      : 0,
  };
  // Recon only counts with both boxes filled in.
  if (parseAmount(card.reconPerCar) != null && parseAmount(card.reconMarginPct) == null && !errors.reconPerCar) {
    errors.reconMarginPct = "Enter the margin too, or clear recon per car.";
  }
  if (parseAmount(card.reconMarginPct) != null && parseAmount(card.reconPerCar) == null && !errors.reconMarginPct) {
    errors.reconPerCar = "Enter recon per car too, or clear the margin.";
  }
  return { store: Object.keys(errors).length ? null : store, errors };
}

/** Turns the typed boxes into the group's inputs, or lists what still needs fixing. */
export function readForm(f: SimForm): { inputs: GroupInputs | null; errors: FormErrors } {
  const errors: FormErrors = { cards: [] };
  const count = readNumber(f.stores, { required: true, min: 1, max: 500, whole: true, label: "the number of stores" });
  if (count.error) errors.stores = count.error;
  const n = count.error ? 1 : count.value;
  const byStore = isByStore(f);
  const cards = activeCards(f);
  const read = cards.map((c) => readCard(c));
  errors.cards = read.map((r) => r.errors);
  const bad = errors.stores != null || read.some((r) => r.store == null);
  if (bad) return { inputs: null, errors };

  const fallbackName = (i: number) => (n === 1 ? f.dealership.trim() || "Your store" : `Store ${i + 1}`);
  const stores: StoreInputs[] = byStore
    ? read.map((r, i) => ({ ...r.store!, name: cards[i].name.trim() || fallbackName(i) }))
    : Array.from({ length: n }, (_, i) => ({
        ...read[0].store!,
        // A group total is split evenly across the stores.
        currentUnits: read[0].store!.currentUnits / n,
        acqUnits: read[0].store!.acqUnits / n,
        name: fallbackName(i),
      }));
  return {
    inputs: {
      stores,
      byStore,
      // Buying with their own team: no DealerACQ purchase fee, only the software.
      acquireFeePerCar: f.mode === "software" ? 0 : ACQUIRE_FEE_PER_CAR,
    },
    errors,
  };
}
