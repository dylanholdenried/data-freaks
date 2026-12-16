import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getEffectiveEntitlements } from "@/lib/entitlements";
import { getAccessibleStores } from "@/lib/store-access";
import { canAccessAcquire } from "@/lib/plan-access";
import { isPlatformStaff } from "@/lib/roles";
import { parseStoreIdsParam } from "@/lib/acquire/store-labels";
import type { AcqPurchase } from "@/lib/acquire/types";
import { parseAcquirePerfTab } from "@/lib/acquire/performance-analytics";
import { impactLoadFrom, type ImpactDeal } from "@/lib/acquire/impact";
import type { ImpactData } from "./tabs/ImpactTab";
import { isPreOwnedDepartment } from "@/lib/buy-box/sale-books";
import { loadProfitCenterDeals } from "@/lib/profit-center/loadDeals";
import { getCentralDateString } from "@/lib/dashboard/pace";
import {
  ACTIVE_DATE_PRESETS,
  type DatePreset,
} from "@/lib/profit-center/dateRange";
import { loadScoreSettings } from "@/lib/score-settings/load";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import SelectAutoGroupEmptyState from "../../SelectAutoGroupEmptyState";
import AcquireNoAccessState from "../../AcquireNoAccessState";
import PerformanceClient from "./PerformanceClient";

function PerformanceLockedState() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 py-12">
      <section className="app-panel p-6">
        <p className="app-kicker">Acquire</p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
          Performance
        </h1>
        <div className="mt-4 space-y-3 text-sm text-muted-foreground">
          <p>This page is not available yet and is locked for non-admin users.</p>
          <p>Platform admins can still open it while it is under construction.</p>
        </div>
        <div className="mt-6">
          <Button asChild variant="outline" size="sm">
            <Link href="/app/acquire/purchases">Back to Purchases</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * The Impact tab's data: each store's DealerACQ start date (stores.acquire_start_date, set by
 * platform staff) and the Pre-Owned closed deals far enough back for both comparisons.
 */
async function loadImpactData(
  supabase: ReturnType<typeof createSupabaseServerClient>,
  storeIds: string[]
): Promise<ImpactData> {
  // Dealer time (Central), not the server's UTC clock: after 6 PM CT UTC is already tomorrow.
  const today = getCentralDateString();
  const { data: storeRows } = await supabase
    .from("stores")
    .select("id,acquire_start_date")
    .in("id", storeIds);
  const starts: Record<string, string | null> = {};
  for (const r of (storeRows ?? []) as { id: string; acquire_start_date: string | null }[]) {
    starts[r.id] = r.acquire_start_date;
  }
  const from = impactLoadFrom(
    Object.values(starts).filter((d): d is string => Boolean(d)),
    today
  );
  if (!from) return { today, starts, deals: [] };
  const [bundle, deptRes] = await Promise.all([
    loadProfitCenterDeals(supabase, storeIds, { from, to: today }),
    supabase.from("departments").select("id,name").in("store_id", storeIds),
  ]);
  const preOwned = new Set(
    ((deptRes.data ?? []) as { id: string; name: string }[])
      .filter((d) => isPreOwnedDepartment(d.name))
      .map((d) => d.id)
  );
  const withTrade = new Set(bundle.trades.map((t) => t.deal_id));
  return {
    today,
    starts,
    deals: bundle.deals
      .filter((d) => d.department_id != null && preOwned.has(d.department_id))
      .map((d) => ({
        id: d.id,
        store_id: d.store_id,
        sale_date: d.sale_date,
        stock_number: d.stock_number,
        acquisition_source: d.acquisition_source,
        front_profit: d.front_profit,
        back_profit: d.back_profit,
        age: d.age,
        hasTrade: withTrade.has(d.id),
      })),
  };
}

function parsePreset(raw: string | undefined): DatePreset {
  if (raw && ACTIVE_DATE_PRESETS.has(raw as DatePreset)) {
    return raw as DatePreset;
  }
  return "mtd";
}

export default async function AcquirePerformancePage({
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

  if (!isPlatformStaff(profile?.role)) {
    return <PerformanceLockedState />;
  }

  const dealerGroupId = await getEffectiveDealerGroupId(profile);

  if (!dealerGroupId || !profile) {
    return <SelectAutoGroupEmptyState />;
  }

  const entitlements = await getEffectiveEntitlements(supabase, profile);
  if (!canAccessAcquire(entitlements.acquire_enabled)) {
    return <AcquireNoAccessState />;
  }

  const stores = await getAccessibleStores(supabase, profile);
  if (stores.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No stores available for your account.
      </p>
    );
  }

  const storeIds = stores.map((s) => s.id);
  const initialStoreIds = parseStoreIdsParam(searchParams, storeIds);
  const preset = parsePreset(
    typeof searchParams.preset === "string" ? searchParams.preset : undefined
  );
  const initialTab = parseAcquirePerfTab(
    typeof searchParams.tab === "string" ? searchParams.tab : undefined
  );

  const [purchasesRes, buyersRes, scoreSettings] = await Promise.all([
    supabase.from("acq_purchases").select("*").in("store_id", storeIds),
    supabase
      .from("acq_buyers")
      .select("id,name")
      .eq("dealer_group_id", dealerGroupId)
      .order("name", { ascending: true }),
    loadScoreSettings(supabase, dealerGroupId, storeIds),
  ]);

  const purchases = (purchasesRes.data ?? []) as AcqPurchase[];
  const impact =
    initialTab === "impact" ? await loadImpactData(supabase, storeIds) : null;

  return (
    <PerformanceClient
      stores={stores.map((s) => ({ id: s.id, name: s.name }))}
      initialStoreIds={initialStoreIds}
      purchases={purchases}
      impact={impact}
      buyers={(buyersRes.data ?? []) as { id: string; name: string }[]}
      scoreSettings={scoreSettings}
      initialPreset={preset}
      initialTab={initialTab}
    />
  );
}
