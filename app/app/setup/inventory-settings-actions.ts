"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { assertStoreAccess } from "@/lib/store-access";
import { isAppViewOnly } from "@/lib/view-only";
import { isPlatformStaff } from "@/lib/roles";
import {
  settingsFromRow,
  STORE_INVENTORY_SETTINGS_SELECT,
  validateInvSettings,
  type InvSettings,
  type StoreInventorySettingsRow,
} from "@/lib/inventory-command/settings";

export type InvSettingsResult = { ok: true; settings: InvSettings } | { ok: false; error: string };

const int = z.number().int();
const inputSchema = z.object({
  storeId: z.string().uuid(),
  settings: z.object({
    targets: z.object({
      stock: int,
      turnDays: int,
      ttlDays: int,
      fullPhotoCount: int,
      staleDays: int,
    }),
    purchase: z.object({
      sourceName: z.string().transform((s) => s.trim().replace(/\s+/g, " ")),
      stockPrefixes: z.array(z.string().transform((s) => s.trim().toUpperCase())),
    }),
  }),
});

/** DealerACQ staff only (the stock rule decides how cars are tagged), not View Only. RLS checks it again. */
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
  if (!profile || !isPlatformStaff(profile.role)) {
    return { error: "Only DealerACQ staff can change Inventory Command settings." } as const;
  }
  if (await isAppViewOnly(profile.role)) {
    return { error: "Your access is View Only, so you can't change settings." } as const;
  }
  if (!(await assertStoreAccess(supabase, profile, storeId))) {
    return { error: "You don't have access to this store." } as const;
  }
  return { supabase, userId: user.id } as const;
}

function refreshInventoryPages() {
  revalidatePath("/app/inventory-command");
  revalidatePath("/app/setup");
}

export async function saveInventorySettings(input: {
  storeId: string;
  settings: InvSettings;
}): Promise<InvSettingsResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those settings aren't valid." };
  const { storeId, settings } = parsed.data;
  const problem = validateInvSettings(settings);
  if (problem) return { ok: false, error: problem };

  const auth = await authorize(storeId);
  if ("error" in auth) return { ok: false, error: auth.error! };

  const { data, error } = await auth.supabase
    .from("store_inventory_settings")
    .upsert(
      {
        store_id: storeId,
        stock_target: settings.targets.stock,
        turn_days: settings.targets.turnDays,
        ttl_days: settings.targets.ttlDays,
        full_photo_count: settings.targets.fullPhotoCount,
        stale_days: settings.targets.staleDays,
        purchase_source_name: settings.purchase.sourceName,
        purchase_stock_prefixes: settings.purchase.stockPrefixes,
        updated_by: auth.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id" }
    )
    .select(STORE_INVENTORY_SETTINGS_SELECT)
    .single();
  if (error || !data) {
    console.error("saveInventorySettings", error?.message);
    return { ok: false, error: "Could not save these settings. Please try again." };
  }
  refreshInventoryPages();
  return { ok: true, settings: settingsFromRow(data as unknown as StoreInventorySettingsRow) };
}
