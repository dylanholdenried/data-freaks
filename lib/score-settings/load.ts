import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_BUY_BOX_SETTINGS,
  settingsFromDbRow,
} from "@/lib/profit-center/buyBox";
import {
  storeSettingsFromRow,
  type ScoreSettingsBundle,
  type StoreScoreSettingsRow,
} from "./settings";

/**
 * Group default plus each store's own settings. A failed read falls back to the group
 * default (or the platform default), so a settings problem never takes a page down.
 */
export async function loadScoreSettings(
  supabase: SupabaseClient,
  dealerGroupId: string,
  storeIds: string[]
): Promise<ScoreSettingsBundle> {
  const [groupRes, storeRes] = await Promise.all([
    supabase
      .from("profit_center_settings")
      .select(
        "min_volume,weight_front,weight_back,weight_turn,weight_trade,list_size"
      )
      .eq("dealer_group_id", dealerGroupId)
      .maybeSingle(),
    supabase
      .from("store_score_settings")
      .select(
        "store_id,weight_front,weight_back,weight_turn,weight_trade,min_volume,score_line,days_supply"
      )
      .in("store_id", storeIds),
  ]);

  if (groupRes.error) console.error("loadScoreSettings: group", groupRes.error.message);
  if (storeRes.error) console.error("loadScoreSettings: stores", storeRes.error.message);

  const byStore: ScoreSettingsBundle["byStore"] = {};
  for (const row of (storeRes.data ?? []) as StoreScoreSettingsRow[]) {
    byStore[row.store_id] = storeSettingsFromRow(row);
  }
  return {
    group: groupRes.error
      ? { ...DEFAULT_BUY_BOX_SETTINGS }
      : settingsFromDbRow(groupRes.data ?? null),
    byStore,
  };
}
