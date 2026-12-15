/** The demo group's fixed ids (supabase/demo/setup.sql) and how each store behaves. */

export const DEMO_GROUP_ID = "d0000000-0000-4000-8000-000000000001";

export type Brand = "Ford" | "Toyota" | "Hyundai";

export type StoreConfig = {
  brand: Brand;
  storeId: string;
  newDeptId: string;
  usedDeptId: string;
  /** New-car sales per month at average seasonality. */
  newPerMonth: number;
  /** Pre-Owned cars kept in stock (the buying target). */
  usedStock: number;
  /** Average days a new car sits before it sells. */
  newAge: number;
  /** Extra subprime share (Hyundai sells more subprime). */
  subprimeBoost: number;
  /** How promptly managers mark down aging cars: 1 = on schedule, 0 = rarely. */
  pricingDiscipline: number;
  /** First 6-digit new-car stock number. */
  newStockStart: number;
};

export const STORES: StoreConfig[] = [
  {
    brand: "Ford",
    storeId: "d0000000-0000-4000-8000-000000000011",
    newDeptId: "d0000000-0000-4000-8000-000000000111",
    usedDeptId: "d0000000-0000-4000-8000-000000000112",
    newPerMonth: 104,
    usedStock: 152,
    newAge: 58,
    subprimeBoost: 0,
    pricingDiscipline: 0.7,
    newStockStart: 241000,
  },
  {
    brand: "Toyota",
    storeId: "d0000000-0000-4000-8000-000000000012",
    newDeptId: "d0000000-0000-4000-8000-000000000121",
    usedDeptId: "d0000000-0000-4000-8000-000000000122",
    newPerMonth: 112,
    usedStock: 148,
    newAge: 24,
    subprimeBoost: 0,
    pricingDiscipline: 0.9,
    newStockStart: 352000,
  },
  {
    brand: "Hyundai",
    storeId: "d0000000-0000-4000-8000-000000000013",
    newDeptId: "d0000000-0000-4000-8000-000000000131",
    usedDeptId: "d0000000-0000-4000-8000-000000000132",
    newPerMonth: 96,
    usedStock: 147,
    newAge: 47,
    subprimeBoost: 0.08,
    pricingDiscipline: 0.45,
    newStockStart: 463000,
  },
];

/** Acquisition sources each Pre-Owned department uses (names drive the source pills). */
export const USED_SOURCES = [
  "New Car Trade",
  "Used Car Trade",
  "DealerACQ Purchase",
  "Auction",
  "Street Purchase",
  "Lease Return",
  "Internal Transfer",
] as const;
export type UsedSource = (typeof USED_SOURCES)[number];

/** Stock prefix for DealerACQ purchases (store_inventory_settings.purchase_stock_prefixes). */
export const ACQ_PREFIX = "ACQ";
