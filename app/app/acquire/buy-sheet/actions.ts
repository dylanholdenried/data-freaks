"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { assertStoreAccess } from "@/lib/store-access";
import { isAppViewOnly } from "@/lib/view-only";
import {
  validateStoreSettings,
  type StoreScoreSettings,
} from "@/lib/score-settings/settings";

export type SettingsResult = { ok: true } | { ok: false; error: string };

/** Signed in, active, not View Only, and allowed to open this store. RLS checks it again. */
async function authorize(storeId: string) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." } as const;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, dealer_group_id, role")
    .eq("status", "active")
    .or(profileMatchAuthUserId(user.id))
    .maybeSingle();
  if (!profile) return { error: "Profile not found." } as const;
  if (await isAppViewOnly(profile.role)) {
    return { error: "Your access is View Only, so you can't change settings." } as const;
  }
  if (!(await assertStoreAccess(supabase, profile, storeId))) {
    return { error: "You don't have access to this store." } as const;
  }
  return { supabase, userId: user.id } as const;
}

function refreshScoredPages() {
  revalidatePath("/app/acquire/buy-sheet");
  revalidatePath("/app/acquire/performance");
  revalidatePath("/app/profit-center", "layout");
}

export async function saveStoreScoreSettings(
  storeId: string,
  settings: StoreScoreSettings
): Promise<SettingsResult> {
  const problem = validateStoreSettings(settings);
  if (problem) return { ok: false, error: problem };

  const auth = await authorize(storeId);
  if ("error" in auth) return { ok: false, error: auth.error! };

  const { error } = await auth.supabase.from("store_score_settings").upsert(
    {
      store_id: storeId,
      weight_front: settings.weightFront,
      weight_back: settings.weightBack,
      weight_turn: settings.weightTurn,
      weight_trade: settings.weightTrade,
      min_volume: settings.minVolume,
      score_line: settings.scoreLine,
      days_supply: settings.daysSupply,
      updated_by: auth.userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "store_id" }
  );
  if (error) {
    console.error("saveStoreScoreSettings", error.message);
    return { ok: false, error: "Could not save these settings. Please try again." };
  }
  refreshScoredPages();
  return { ok: true };
}

/** Go back to the group default by removing the store's own settings. */
export async function resetStoreScoreSettings(storeId: string): Promise<SettingsResult> {
  const auth = await authorize(storeId);
  if ("error" in auth) return { ok: false, error: auth.error! };

  const { error } = await auth.supabase
    .from("store_score_settings")
    .delete()
    .eq("store_id", storeId);
  if (error) {
    console.error("resetStoreScoreSettings", error.message);
    return { ok: false, error: "Could not reset these settings. Please try again." };
  }
  refreshScoredPages();
  return { ok: true };
}
