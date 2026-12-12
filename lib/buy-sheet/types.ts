/** Year bands: 1 = 2024 & newer, 2 = 2021–2023, 3 = 2017–2020, 4 = 2016 & older. */
export type YearBand = 1 | 2 | 3 | 4;

export const YEAR_BAND_LABELS: Record<YearBand, string> = {
  1: "2024 & newer",
  2: "2021–2023",
  3: "2017–2020",
  4: "2016 & older",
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

/** One kind of car at one store: make + model + year band. Facts only, no settings. */
export type BuySheetSegment = {
  /** make|model|band. The same at every store, so stores can be compared. */
  key: string;
  name: string;
  band: YearBand;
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

export type ScoredSegment = BuySheetSegment & {
  parts: ScorePart[];
  /** 0 to 100, or null with too few sales to judge. */
  score: number | null;
  pass: boolean;
  have: number;
  need: number;
  /** Need from sales pace alone, before adjusting for days out of stock. */
  paceNeed: number;
  adjusted: boolean;
  buy: number;
  over: number;
  slowing: boolean;
  pickingUp: boolean;
};
