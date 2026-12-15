/**
 * A store's own Inventory Command settings (store_inventory_settings). A store with no
 * row uses the defaults, which are the numbers every store used before this table existed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { FULL_PHOTO_COUNT, INV_TARGETS, STALE_DAYS } from "./config";

/** The numbers Inventory Command grades a store against. */
export type InvTargets = {
  /** Cars the store wants in stock ("build to"). */
  stock: number;
  /** Average age (days) a healthy lot stays under. */
  turnDays: number;
  /** Days a car has to get its full photo set (time to line). */
  ttlDays: number;
  /** Photos that count as a full set. */
  fullPhotoCount: number;
  /** Days without a price change before a price counts as stale. */
  staleDays: number;
};

/** How the store's DealerACQ-bought cars are recognized. */
export type PurchaseRule = {
  /** The acquisition source these cars get, e.g. "DealerACQ Purchase". */
  sourceName: string;
  /** Stock numbers that start with one of these, then digits, are purchases (e.g. DHL1042). */
  stockPrefixes: string[];
};

export type InvSettings = { targets: InvTargets; purchase: PurchaseRule };

export const DEFAULT_PURCHASE_SOURCE = "DealerACQ Purchase";

export const DEFAULT_INV_TARGETS: InvTargets = {
  stock: INV_TARGETS.stock,
  turnDays: INV_TARGETS.turnDays,
  ttlDays: INV_TARGETS.ttlDays,
  fullPhotoCount: FULL_PHOTO_COUNT,
  staleDays: STALE_DAYS,
};

export const DEFAULT_INV_SETTINGS: InvSettings = {
  targets: DEFAULT_INV_TARGETS,
  purchase: { sourceName: DEFAULT_PURCHASE_SOURCE, stockPrefixes: [] },
};

/** Same limits as the table's check constraints. */
export const INV_SETTING_LIMITS = {
  stock: [1, 2000],
  turnDays: [10, 180],
  ttlDays: [1, 30],
  fullPhotoCount: [1, 100],
  staleDays: [1, 60],
} as const satisfies Record<keyof InvTargets, readonly [number, number]>;

export const PURCHASE_SOURCE_MAX = 80;
export const MAX_STOCK_PREFIXES = 5;
const PREFIX_RE = /^[A-Z][A-Z0-9]{0,7}$/;

export type StoreInventorySettingsRow = {
  store_id: string;
  stock_target: number;
  turn_days: number;
  ttl_days: number;
  full_photo_count: number;
  stale_days: number;
  purchase_source_name: string;
  purchase_stock_prefixes: string[] | null;
};

export const STORE_INVENTORY_SETTINGS_SELECT =
  "store_id,stock_target,turn_days,ttl_days,full_photo_count,stale_days," +
  "purchase_source_name,purchase_stock_prefixes";

export function settingsFromRow(row: StoreInventorySettingsRow | null | undefined): InvSettings {
  if (!row) return DEFAULT_INV_SETTINGS;
  return {
    targets: {
      stock: row.stock_target,
      turnDays: row.turn_days,
      ttlDays: row.ttl_days,
      fullPhotoCount: row.full_photo_count,
      staleDays: row.stale_days,
    },
    purchase: {
      sourceName: row.purchase_source_name,
      stockPrefixes: row.purchase_stock_prefixes ?? [],
    },
  };
}

/** "dhl, DHC  dhl" → ["DHL", "DHC"]. */
export function parseStockPrefixes(text: string): string[] {
  const out: string[] = [];
  for (const p of text.split(/[\s,]+/)) {
    const v = p.trim().toUpperCase();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Null when valid, otherwise a message for the person editing. */
export function validateInvSettings(s: InvSettings): string | null {
  const labels: Record<keyof InvTargets, string> = {
    stock: "Stock target",
    turnDays: "Turn target",
    ttlDays: "Time to line",
    fullPhotoCount: "Full photo set",
    staleDays: "Stale price",
  };
  for (const key of Object.keys(INV_SETTING_LIMITS) as (keyof InvTargets)[]) {
    const [min, max] = INV_SETTING_LIMITS[key];
    const v = s.targets[key];
    if (!Number.isInteger(v) || v < min || v > max) {
      return `${labels[key]} must be a whole number from ${min} to ${max}.`;
    }
  }
  const name = s.purchase.sourceName.trim();
  if (!name) return "Enter the purchase source name.";
  if (name.length > PURCHASE_SOURCE_MAX) {
    return `Keep the purchase source name under ${PURCHASE_SOURCE_MAX} characters.`;
  }
  if (s.purchase.stockPrefixes.length > MAX_STOCK_PREFIXES) {
    return `Use at most ${MAX_STOCK_PREFIXES} stock prefixes.`;
  }
  for (const p of s.purchase.stockPrefixes) {
    if (!PREFIX_RE.test(p)) {
      return `"${p}" can't be a stock prefix: use 1 to 8 letters or digits, starting with a letter.`;
    }
  }
  return null;
}

/**
 * Each store's settings (defaults when it has none). A failed read falls back to the
 * defaults, so a settings problem never takes a page down.
 */
export async function loadInventorySettings(
  supabase: SupabaseClient,
  storeIds: string[]
): Promise<Record<string, InvSettings>> {
  const out: Record<string, InvSettings> = {};
  for (const id of storeIds) out[id] = DEFAULT_INV_SETTINGS;
  if (storeIds.length === 0) return out;
  const { data, error } = await supabase
    .from("store_inventory_settings")
    .select(STORE_INVENTORY_SETTINGS_SELECT)
    .in("store_id", storeIds);
  if (error) {
    console.error("loadInventorySettings", error.message);
    return out;
  }
  for (const row of (data ?? []) as unknown as StoreInventorySettingsRow[]) {
    out[row.store_id] = settingsFromRow(row);
  }
  return out;
}
