/**
 * Model years a Buy Sheet line covers. `from` null = and older, `to` null = and newer.
 * Lines follow age (0–2, 3–5, 6–9, 10+ years old) and are split again at redesigns.
 */
export type YearRange = { from: number | null; to: number | null };

export function yearRangeLabel(r: YearRange): string {
  if (r.from == null && r.to == null) return "All years";
  if (r.from == null) return `${r.to} & older`;
  if (r.to == null) return `${r.from} & newer`;
  return r.from === r.to ? String(r.from) : `${r.from}–${r.to}`;
}

/** Model years and mileage bands (indexes into MILES_BANDS), both ends included. */
export type PocketRange = {
  yearFrom: number;
  yearTo: number;
  milesFrom: number;
  milesTo: number;
};

/**
 * One row of a line: model years x mileage. A line's rows never overlap, so every sale
 * and every car on the lot counts in one row only, and the numbers are that row's own.
 */
export type Pocket = PocketRange & {
  /** Sales the row is scored on: this store's, or the group's when pooling. */
  count: number;
  /** Stores those sales came from (more than 1 only when pooling). */
  stores: number;
  avgFront: number | null;
  avgBack: number | null;
  avgTotal: number | null;
  avgAge: number | null;
  tradePct: number | null;
  /** Middle all-in cost of those sales (sale price minus front gross). */
  payUpTo: number | null;
  topTrims: { trim: string; count: number }[];
  topSources: { source: string; count: number }[];
  /** This store's own sales in the row, last 12 months. */
  sold: number;
  /** This store's sales per day in the row: the average of the 30, 90 and 180-day paces. */
  rate: number;
  /** Stock numbers on the lot that fall in the row. */
  stock: string[];
  /** Bought and on the way. */
  incoming: number;
};

/** A closed pre-owned sale, make and model already matched to the catalog. */
export type BuySheetDeal = {
  id: string;
  sale_date: string;
  store_id: string;
  vehicle_year: number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  trim: string | null;
  front_profit: number | null;
  back_profit: number | null;
  sale_price: number | null;
  age: number | null;
  odometer: number | null;
  /** Where the car came from (acquisition source). */
  source: string | null;
  hasTrade: boolean;
};

/** A car on the lot: in the latest upload, not wholesale, not already sold. */
export type BuySheetUnit = {
  store_id: string;
  stk: string;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  age: number | null;
  odometer: number | null;
  price: number | null;
};

/** A car bought through Acquire that has not reached the lot yet. */
export type BuySheetIncoming = {
  store_id: string;
  year: number | null;
  odometer: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
};

export type SegmentUnit = {
  stk: string;
  year: number | null;
  trim: string | null;
  age: number | null;
  odometer: number | null;
  price: number | null;
};

/** One kind of car at one store: make + model + model years. Facts only, no settings. */
export type BuySheetSegment = {
  /** make|model|years. The same at every store, so stores can be compared. */
  key: string;
  name: string;
  make: string;
  model: string;
  /** The model name most sales used, for links into Profit Center. */
  dealModel: string;
  years: YearRange;
  /** The years were cut at a redesign. */
  redesign: boolean;
  /** Sales in the last 365, 180, 90 and 30 days. */
  sold365: number;
  sold180: number;
  sold90: number;
  sold30: number;
  avgFront: number | null;
  avgBack: number | null;
  avgTotal: number | null;
  avgAge: number | null;
  /** Share of sales with a trade, 0 to 100. */
  tradePct: number | null;
  /** Sales per day: the average of the 30, 90 and 180-day paces. */
  rate: number;
  /** Days of the last 180 the store had at least one on the lot. */
  inStockDays: number;
  /** Days looked back for inStockDays: 180, or less for a new store. */
  inStockWindow: number;
  incoming: number;
  priceRange: [number, number] | null;
  milesRange: [number, number] | null;
  topTrims: { trim: string; count: number }[];
  /** Oldest first. */
  units: SegmentUnit[];
  /** The line split into year + mileage rows that do not overlap. */
  pockets: Pocket[];
  /** Sales behind the cells came from every store in the group, not just this one. */
  pooled: boolean;
};

export type StoreStatus =
  | { kind: "ok" }
  /** A few days old: usable, with a caution. */
  | { kind: "aging"; daysOld: number }
  /** Too old to buy or sell from. */
  | { kind: "stale"; daysOld: number }
  | { kind: "no_upload" }
  | { kind: "no_history" };

export type BuySheetStoreData = {
  storeId: string;
  storeName: string;
  snapshotDate: string | null;
  status: StoreStatus;
  /** Cars on the lot, and sales per day over the last 90, for days of supply. */
  lotCount: number;
  dailySales: number;
  /** Name of the store's pre-owned department, for links into Profit Center. */
  dealsDepartment: string | null;
  segments: BuySheetSegment[];
};

export type ScorePart = {
  label: string;
  /** 0 to 1 */
  score: number;
  /** Share of the total, 0 to 1 */
  weight: number;
  kind: "money" | "days" | "pct";
  value: number | null;
};

export type ScoredPocket = Pocket & {
  parts: ScorePart[];
  /** null with fewer sales than the store's minimum volume. */
  score: number | null;
  pass: boolean;
  /** The line's need, shared out by each row's sales pace. */
  need: number;
  have: number;
  /** Short and scoring at or above the line. */
  buy: number;
  /** have - need, when it is 2 or more. */
  over: number;
};

export type ScoredSegment = BuySheetSegment & {
  /** The sweet spot's parts when there is one, otherwise the whole line's. */
  parts: ScorePart[];
  /** The sweet spot's score when there is one, otherwise the whole line's. 0 to 100, or null. */
  score: number | null;
  pass: boolean;
  /** Every sale in the line scored together, as before sweet spots. */
  lineScore: number | null;
  linePass: boolean;
  lineParts: ScorePart[];
  /** Best-scoring row, or null when no row has enough sales to score. */
  sweetSpot: ScoredPocket | null;
  /** Every row, newest years first, then by miles. */
  rows: ScoredPocket[];
  have: number;
  need: number;
  /** Need from sales pace alone, before adjusting for days out of stock. */
  paceNeed: number;
  adjusted: boolean;
  /** need - have, or 0. */
  short: number;
  /** Cars to buy: the short rows that score at or above the line (the whole line when no row can be scored). */
  buy: number;
  over: number;
  slowing: boolean;
  pickingUp: boolean;
};
