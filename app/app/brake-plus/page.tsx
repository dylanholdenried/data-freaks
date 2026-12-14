import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getBrakePlusStores } from "@/lib/brake-plus/stores";
import type { BrakePlusDeal, BrakePlusSplit } from "@/lib/brake-plus/compute";
import { getCentralDateString } from "@/lib/dashboard/pace";
import SelectAutoGroupEmptyState from "../SelectAutoGroupEmptyState";
import BrakePlusClient from "./BrakePlusClient";

type DealRow = Omit<BrakePlusDeal, "vehicle" | "department" | "splits"> & {
  vehicle_year: number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  department_id: string | null;
  deal_salespeople: BrakePlusSplit[] | null;
};

export default async function BrakePlusPage({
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
  if (!dealerGroupId || !profile) {
    return <SelectAutoGroupEmptyState />;
  }

  // Only stores this user can open. One store's board is loaded at a time, never combined.
  const stores = await getBrakePlusStores(supabase, profile);
  const store = stores.find((s) => s.id === searchParams.store) ?? stores[0];
  if (!store) {
    return (
      <div className="app-panel p-8 text-center">
        <h1 className="text-lg font-semibold text-foreground">Brake Plus</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Brake Plus isn&apos;t turned on for your stores.
        </p>
      </div>
    );
  }

  const [dealsRes, peopleRes, deptRes] = await Promise.all([
    fetchAllRows<DealRow>((from, to) =>
      supabase
        .from("deals")
        .select(
          "id,status,sale_date,closed_on,brake_plus,stock_number,customer_last_name," +
            "vehicle_year,vehicle_make,vehicle_model,department_id," +
            "deal_salespeople(salesperson_id,share_percent,brake_plus_percent)"
        )
        .eq("store_id", store.id)
        .in("status", ["pending", "delivered", "closed"])
        // Every open deal, and everything closed since the store started Brake Plus.
        .or(`status.in.(pending,delivered),closed_on.gte.${store.start}`)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    supabase.from("salespeople").select("id,name,active").eq("store_id", store.id).order("name"),
    supabase.from("departments").select("id,name").eq("store_id", store.id),
  ]);

  // A pay sheet with missing cars is worse than an error page.
  const failed = dealsRes.error ?? peopleRes.error ?? deptRes.error;
  if (failed) throw new Error(`brake_plus_load_failed: ${failed.message}`);

  const deptName = new Map((deptRes.data ?? []).map((d) => [d.id as string, d.name as string]));
  const deals: BrakePlusDeal[] = dealsRes.data.map((d) => ({
    id: d.id,
    status: d.status,
    sale_date: d.sale_date,
    closed_on: d.closed_on,
    brake_plus: d.brake_plus,
    stock_number: d.stock_number,
    customer_last_name: d.customer_last_name,
    vehicle: [d.vehicle_year, d.vehicle_make, d.vehicle_model].filter(Boolean).join(" "),
    department: (d.department_id && deptName.get(d.department_id)) || "",
    splits: d.deal_salespeople ?? [],
  }));

  return (
    <BrakePlusClient
      key={store.id}
      stores={stores}
      store={store}
      deals={deals}
      salespeople={(peopleRes.data ?? []) as { id: string; name: string; active: boolean }[]}
      today={getCentralDateString()}
    />
  );
}
