/**
 * Score settings per store.
 *
 * The group default lives in `profit_center_settings` (set by DealerACQ staff). A store
 * may save its own in `store_score_settings`; until it does, it follows the group default.
 * Profit Center and the Buy Sheet both read settings through here, so the same store is
 * always scored the same way.
 */

import {
  normalizeWeights,
  type BuyBoxSettings,
} from "@/lib/profit-center/buyBox";

/** What a store can adjust. Weights are slider positions (0 to 100), not shares. */
export type StoreScoreSettings = {
  weightFront: number;
  weightBack: number;
  weightTurn: number;
  weightTrade: number;
  /** Deals in the last 12 months a car needs before it gets a score. */
  minVolume: number;
  /** A car must score at least this (0 to 100) to be worth buying. */
  scoreLine: number;
  /** How many days of sales to keep on the lot. */
  daysSupply: number;
};

export type StoreScoreSettingsRow = {
  store_id: string;
  weight_front: number | string;
  weight_back: number | string;
  weight_turn: number | string;
  weight_trade: number | string;
  min_volume: number;
  score_line: number;
  days_supply: number;
};

export type ScoreSettingsBundle = {
  /** The group default, as Profit Center uses it. */
  group: BuyBoxSettings;
  /** Only stores that saved their own. */
  byStore: Record<string, StoreScoreSettings>;
};

export const DEFAULT_SCORE_LINE = 70;
export const DEFAULT_DAYS_SUPPLY = 45;

/** Allowed values. The database enforces the same limits. */
export const SCORE_SETTING_LIMITS = {
  weight: { min: 0, max: 100 },
  minVolume: { min: 1, max: 20 },
  scoreLine: { min: 40, max: 95 },
  daysSupply: { min: 30, max: 75 },
} as const;

export function storeSettingsFromRow(row: StoreScoreSettingsRow): StoreScoreSettings {
  return {
    weightFront: Number(row.weight_front),
    weightBack: Number(row.weight_back),
    weightTurn: Number(row.weight_turn),
    weightTrade: Number(row.weight_trade),
    minVolume: row.min_volume,
    scoreLine: row.score_line,
    daysSupply: row.days_supply,
  };
}

/** The group default as slider positions, for a store that has not saved its own. */
export function groupDefaultForStore(group: BuyBoxSettings): StoreScoreSettings {
  const w = normalizeWeights(group);
  const pct = (v: number) => Math.round(v * 1000) / 10;
  const { min, max } = SCORE_SETTING_LIMITS.minVolume;
  return {
    weightFront: pct(w.weightFront),
    weightBack: pct(w.weightBack),
    weightTurn: pct(w.weightTurn),
    weightTrade: pct(w.weightTrade),
    minVolume: Math.min(max, Math.max(min, Math.floor(group.minVolume) || 3)),
    scoreLine: DEFAULT_SCORE_LINE,
    daysSupply: DEFAULT_DAYS_SUPPLY,
  };
}

/** Settings in the shape the score engine takes. List size stays a group setting. */
export function toBuyBoxSettings(
  s: StoreScoreSettings,
  group: BuyBoxSettings
): BuyBoxSettings {
  return normalizeWeights({
    minVolume: s.minVolume,
    weightFront: s.weightFront,
    weightBack: s.weightBack,
    weightTurn: s.weightTurn,
    weightTrade: s.weightTrade,
    listSize: group.listSize,
  });
}

/**
 * Score settings for a page showing one store, several, or all of them.
 * One store uses its own settings. More than one uses the group default, so cars from
 * different stores are measured the same way.
 */
export function settingsForStores(
  bundle: ScoreSettingsBundle,
  storeIds: string[] | "all"
): BuyBoxSettings {
  if (storeIds === "all" || storeIds.length !== 1) return bundle.group;
  const own = bundle.byStore[storeIds[0]!];
  return own ? toBuyBoxSettings(own, bundle.group) : bundle.group;
}

function inRange(v: unknown, r: { min: number; max: number }): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= r.min && v <= r.max;
}

/** Returns a plain-English problem, or null when the settings can be saved. */
export function validateStoreSettings(s: StoreScoreSettings): string | null {
  const L = SCORE_SETTING_LIMITS;
  const weights = [s.weightFront, s.weightBack, s.weightTurn, s.weightTrade];
  if (!weights.every((w) => inRange(w, L.weight))) {
    return "Each weight must be between 0 and 100.";
  }
  if (weights.reduce((a, b) => a + b, 0) <= 0) {
    return "Turn at least one of the four weights above zero.";
  }
  if (!Number.isInteger(s.minVolume) || !inRange(s.minVolume, L.minVolume)) {
    return `Sales needed for a score must be between ${L.minVolume.min} and ${L.minVolume.max}.`;
  }
  if (!Number.isInteger(s.scoreLine) || !inRange(s.scoreLine, L.scoreLine)) {
    return `Score line must be between ${L.scoreLine.min} and ${L.scoreLine.max}.`;
  }
  if (!Number.isInteger(s.daysSupply) || !inRange(s.daysSupply, L.daysSupply)) {
    return `Days of supply must be between ${L.daysSupply.min} and ${L.daysSupply.max}.`;
  }
  return null;
}

/** Starting points: [front, back, turn, trade]. */
export const SCORE_PRESETS: {
  label: string;
  weights: [number, number, number, number];
}[] = [
  { label: "Front gross", weights: [55, 20, 20, 5] },
  { label: "Back end", weights: [15, 60, 20, 5] },
  { label: "Fast turn", weights: [20, 20, 55, 5] },
  { label: "Trade-ins", weights: [20, 20, 20, 40] },
];
