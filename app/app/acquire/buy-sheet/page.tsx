import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getEffectiveEntitlements } from "@/lib/entitlements";
import { getAccessibleStores } from "@/lib/store-access";
import { canAccessAcquire, canAccessProfitCenter } from "@/lib/plan-access";
import { isPlatformStaff, isStoreViewer } from "@/lib/roles";
import { getCentralDateString } from "@/lib/dashboard/pace";
import { isAppViewOnly } from "@/lib/view-only";
import { loadBuySheetStores } from "@/lib/buy-sheet/load";
import { canRecommend } from "@/lib/buy-sheet/compute";
import { loadScoreSettings } from "@/lib/score-settings/load";
import SelectAutoGroupEmptyState from "../../SelectAutoGroupEmptyState";
import PlanNoAccessState from "../../PlanNoAccessState";
import BuySheetClient from "./BuySheetClient";

export default async function BuySheetPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, dealer_group_id, role")
    .or(profileMatchAuthUserId(user!.id))
    .maybeSingle();

  const dealerGroupId = await getEffectiveDealerGroupId(profile);
  if (!dealerGroupId || !profile) return <SelectAutoGroupEmptyState />;

  const entitlements = await getEffectiveEntitlements(supabase, profile);
  if (!canAccessAcquire(entitlements.acquire_enabled)) {
    return (
      <PlanNoAccessState
        title="Buy Sheet"
        description="The cars each store makes money on and needs more of, next to the cars it has too many of. Available with the Acquire addon."
        requiredPlan="Acquire"
        viewerRole={profile.role}
      />
    );
  }

  const accessible = await getAccessibleStores(supabase, profile);
  // Learn sweet spots from every store in the group: an option, off unless asked for.
  const pooled = searchParams.pool === "1" && accessible.length > 1;
  const [stores, settings, readOnly] = await Promise.all([
    loadBuySheetStores(supabase, accessible, getCentralDateString(), { pool: pooled }),
    loadScoreSettings(
      supabase,
      dealerGroupId,
      accessible.map((s) => s.id)
    ),
    isAppViewOnly(profile.role),
  ]);

  const requested =
    typeof searchParams.store === "string" ? searchParams.store : null;
  const initialStoreId =
    stores.find((s) => s.storeId === requested)?.storeId ??
    stores.find((s) => canRecommend(s.status))?.storeId ??
    stores[0]?.storeId ??
    null;

  return (
    <BuySheetClient
      stores={stores}
      settings={settings}
      initialStoreId={initialStoreId}
      canEditSettings={!readOnly}
      pooled={pooled}
      showBacktest={isPlatformStaff(profile.role)}
      canOpenDeals={
        canAccessProfitCenter(entitlements.plan) && !isStoreViewer(profile.role)
      }
    />
  );
}
