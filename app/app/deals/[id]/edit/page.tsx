import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getAccessibleStores } from "@/lib/store-access";
import { isAppViewOnly } from "@/lib/view-only";
import { canReopenDeal, isPlatformStaff } from "@/lib/roles";
import type { DealEventRow } from "@/lib/deals/deal-events";
import UpdatePendingForm from "./UpdatePendingForm";
import SelectAutoGroupEmptyState from "../../../SelectAutoGroupEmptyState";
import {
  flattenAcquisitionSourceDepartmentLinks,
} from "@/lib/acquisition-sources";
import { isPreOwnedDepartment } from "@/lib/buy-box/sale-books";
import {
  manualTagMap,
  normStk,
  preOwnedSourceNames,
  resolveAcqSource,
} from "@/lib/inventory-command/acq-source";
import { safeDealsReturnTo } from "@/lib/deals/registry-url";
import { loadInventorySettings } from "@/lib/inventory-command/settings";

type DealRow = {
  id: string;
  status: string;
  store_id: string;
  department_id: string;
  sale_date: string;
  stock_number: string;
  customer_last_name: string | null;
  vehicle_year: number;
  vehicle_make: string;
  vehicle_model: string;
  vin: string | null;
  trim: string | null;
  color: string | null;
  body_style: string | null;
  drivetrain: string | null;
  odometer: number | null;
  acquisition_source: string | null;
  finance_type: string | null;
  finance_manager_id: string | null;
  front_profit: number | null;
  back_profit: number | null;
  sale_price: number | null;
  list_price: number | null;
  list_price_na: boolean;
  list_price_source: string | null;
  list_price_at: string | null;
  sale_inv_disp: string | null;
  sale_pom: number | null;
  age: number | null;
  sale_mmr: number | null;
  sale_jd: number | null;
  sale_books_at: string | null;
  sale_books_source: string | null;
  sale_books_manual: boolean;
  entered_by: string | null;
  created_at: string;
  closed_on: string | null;
  brake_plus: boolean | null;
};

type DealEventDbRow = {
  id: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  created_at: string;
  actor_profile_id: string | null;
};

type SpRow = {
  salesperson_id: string;
  share_percent: number;
  brake_plus_percent: number | null;
};
type SalespersonOption = { id: string; name: string };
type VehicleMakeRow = { id: string; name: string };
type VehicleModelRow = { id: string; name: string; make_id: string };
type DeptOption = { id: string; name: string; is_active: boolean };

type TradeRow = {
  id: string;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  acv: number | null;
  allowance: number | null;
  exit_strategy: string | null;
};

export default async function EditDealPage({
  params,
  searchParams,
}: {
  params: { id: string };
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

  // 1. User's accessible stores — establishes the auth boundary
  const accessibleStores = await getAccessibleStores(supabase, profile);
  const storeById = new Map(accessibleStores.map((s) => [s.id, s.name]));
  const storeIds = accessibleStores.map((s) => s.id);

  // 2. Fetch the deal — no status filter; any deal by ID loads here
  const { data: dealData, error: dealFetchError } = await supabase
    .from("deals")
    .select(
      "id,status,store_id,department_id,sale_date,stock_number,customer_last_name," +
        "vehicle_year,vehicle_make,vehicle_model," +
        "vin,trim,color,body_style,drivetrain,odometer," +
        "acquisition_source,finance_type,finance_manager_id," +
        "front_profit,back_profit,sale_price,list_price,list_price_na,age," +
        "list_price_source,list_price_at,sale_inv_disp,sale_pom," +
        "sale_mmr,sale_jd,sale_books_at,sale_books_source,sale_books_manual," +
        "entered_by,created_at,closed_on,brake_plus"
    )
    .eq("id", params.id)
    .maybeSingle();

  // Auth guard: deal must exist and belong to this user's group.
  // Split into two checks so TypeScript narrows dealData to non-null before
  // the store_id access — avoids the GenericStringError cast overlap error in
  // strict/production builds.
  if (dealFetchError || !dealData) {
    notFound();
  }

  // dealData is non-null here; cast via unknown because Supabase returns an
  // untyped generic when no database type definitions are passed to the client.
  const deal = dealData as unknown as DealRow;

  // Second guard: deal must belong to this user's dealer group
  if (!storeIds.includes(deal.store_id)) {
    notFound();
  }

  const storeName = storeById.get(deal.store_id) ?? "Unknown Store";

  // 3. All parallel data: dropdowns + dept name + salespeople + trades + vehicle lists + audit
  const [
    srcResult,
    fmResult,
    deptResult,
    spResult,
    storeSpResult,
    tradesResult,
    vMakesResult,
    vModelsResult,
    deptMakesResult,
    eventsResult,
    firstSnapshotResult,
    storeResult,
  ] = await Promise.all([
      supabase
        .from("acquisition_sources")
        .select("id,name,active,acquisition_source_departments(department_id)")
        .eq("store_id", deal.store_id)
        .order("name"),
      supabase
        .from("finance_managers")
        .select("id,name")
        .eq("store_id", deal.store_id)
        .eq("active", true)
        .order("name"),
      supabase
        .from("departments")
        .select("id,name,is_active")
        .eq("store_id", deal.store_id)
        .order("name"),
      supabase
        .from("deal_salespeople")
        .select("salesperson_id,share_percent,brake_plus_percent")
        .eq("deal_id", deal.id),
      supabase
        .from("salespeople")
        .select("id,name")
        .eq("store_id", deal.store_id)
        .eq("active", true)
        .order("name"),
      supabase
        .from("trades")
        .select("id,vin,year,make,model,acv,allowance,exit_strategy")
        .eq("deal_id", deal.id),
      supabase
        .from("vehicle_makes")
        .select("id,name")
        .eq("active", true)
        .order("name"),
      supabase
        .from("vehicle_models")
        .select("id,name,make_id")
        .eq("active", true)
        .order("name"),
      supabase.from("department_makes").select("department_id,make"),
      supabase
        .from("deal_events")
        .select(
          "id,event_type,from_status,to_status,created_at,actor_profile_id"
        )
        .eq("deal_id", deal.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("inv_snapshots")
        .select("snapshot_date")
        .eq("store_id", deal.store_id)
        .order("snapshot_date", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("stores")
        .select("brake_plus_start")
        .eq("id", deal.store_id)
        .maybeSingle(),
    ]);

  const inventoryCoverageStart =
    (firstSnapshotResult.data as { snapshot_date: string } | null)?.snapshot_date ?? null;

  const allAcquisitionSources = (srcResult.data ?? []) as {
    id: string;
    name: string;
    active: boolean;
    acquisition_source_departments?: { department_id: string }[];
  }[];
  const acquisitionSourceDepartments = flattenAcquisitionSourceDepartmentLinks(
    allAcquisitionSources
  );
  const departments = (deptResult.data ?? []) as DeptOption[];

  let inventorySuggestedSource: { source: string; origin: "manual" | "auto" } | null = null;
  const dealDeptName = departments.find((d) => d.id === deal.department_id)?.name;
  const stockKey = normStk(deal.stock_number);
  if (stockKey && isPreOwnedDepartment(dealDeptName)) {
    const [{ data: tagRows }, invSettings] = await Promise.all([
      supabase
        .from("inv_acq_tags")
        .select("stk,source")
        .eq("store_id", deal.store_id)
        .eq("stk", stockKey),
      loadInventorySettings(supabase, [deal.store_id]),
    ]);
    const resolved = resolveAcqSource(
      stockKey,
      manualTagMap((tagRows ?? []) as { stk: string; source: string }[]),
      preOwnedSourceNames(allAcquisitionSources, acquisitionSourceDepartments, departments),
      invSettings[deal.store_id]!.purchase
    );
    if (resolved.source && resolved.origin) {
      inventorySuggestedSource = { source: resolved.source, origin: resolved.origin };
    }
  }

  const financeManagers = (fmResult.data ?? []) as { id: string; name: string }[];

  const dealSalespeople = (spResult.data ?? []) as SpRow[];
  let salespeople = (storeSpResult.data ?? []) as SalespersonOption[];

  // Keep inactive salespeople who are already on the deal selectable
  const missingIds = dealSalespeople
    .map((s) => s.salesperson_id)
    .filter((id) => !salespeople.some((sp) => sp.id === id));
  if (missingIds.length > 0) {
    const { data: missingSp } = await supabase
      .from("salespeople")
      .select("id,name")
      .in("id", missingIds);
    salespeople = [
      ...salespeople,
      ...((missingSp ?? []) as SalespersonOption[]),
    ];
  }

  const trades = (tradesResult.data ?? []) as TradeRow[];
  const vehicleMakes = (vMakesResult.data ?? []) as VehicleMakeRow[];
  const vehicleModels = (vModelsResult.data ?? []) as VehicleModelRow[];
  const departmentMakes = (deptMakesResult.data ?? []) as {
    department_id: string;
    make: string;
  }[];

  const rawEvents = (eventsResult.data ?? []) as DealEventDbRow[];
  const actorIds = [
    ...new Set(
      rawEvents
        .map((e) => e.actor_profile_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const actorById = new Map<
    string,
    { first_name: string | null; last_name: string | null; role: string | null }
  >();
  if (actorIds.length > 0) {
    const { data: actors } = await supabase
      .from("profiles")
      .select("id,first_name,last_name,role")
      .in("id", actorIds);
    for (const a of (actors ?? []) as {
      id: string;
      first_name: string | null;
      last_name: string | null;
      role: string | null;
    }[]) {
      actorById.set(a.id, {
        first_name: a.first_name,
        last_name: a.last_name,
        role: a.role,
      });
    }
  }

  let dealEvents: DealEventRow[] = rawEvents.map((e) => {
    const actor = e.actor_profile_id
      ? actorById.get(e.actor_profile_id)
      : undefined;
    return {
      id: e.id,
      event_type: e.event_type,
      from_status: e.from_status,
      to_status: e.to_status,
      created_at: e.created_at,
      actor_first_name: actor?.first_name ?? null,
      actor_last_name: actor?.last_name ?? null,
      actor_role: actor?.role ?? null,
    };
  });

  // Fallback Created line if trigger/backfill missed this deal
  if (
    dealEvents.length === 0 &&
    (deal.entered_by || deal.created_at)
  ) {
    type ActorBits = {
      first_name: string | null;
      last_name: string | null;
      role: string | null;
    };
    let fallbackActor: ActorBits | null = null;
    if (deal.entered_by) {
      const { data: enteredProfile } = await supabase
        .from("profiles")
        .select("first_name,last_name,role")
        .or(profileMatchAuthUserId(deal.entered_by))
        .maybeSingle();
      fallbackActor = (enteredProfile as ActorBits | null) ?? null;
    }
    dealEvents = [
      {
        id: `fallback-created-${deal.id}`,
        event_type: "created",
        from_status: null,
        to_status: deal.status,
        created_at: deal.created_at,
        actor_first_name: fallbackActor?.first_name ?? null,
        actor_last_name: fallbackActor?.last_name ?? null,
        actor_role: fallbackActor?.role ?? null,
      },
    ];
  }

  const viewOnly = await isAppViewOnly(profile.role);
  const canOverrideListPrice = isPlatformStaff(profile.role) && !viewOnly;
  const returnRaw = searchParams.returnTo;
  const returnTo = safeDealsReturnTo(
    typeof returnRaw === "string" ? returnRaw : null
  );

  return (
    <UpdatePendingForm
      dealId={deal.id}
      dealStatus={deal.status}
      canReopen={canReopenDeal(profile.role) && !viewOnly}
      readOnly={viewOnly}
      returnTo={returnTo}
      events={dealEvents}
      stockNumber={deal.stock_number}
      customerLastName={deal.customer_last_name ?? ""}
      vehicleYear={deal.vehicle_year}
      vehicleMake={deal.vehicle_make}
      vehicleModel={deal.vehicle_model}
      storeId={deal.store_id}
      storeName={storeName}
      initialSaleDate={deal.sale_date}
      initialDepartmentId={deal.department_id}
      departments={departments}
      initialVin={deal.vin}
      initialTrim={deal.trim}
      initialColor={deal.color}
      initialBodyStyle={deal.body_style}
      initialDrivetrain={deal.drivetrain}
      initialOdometer={deal.odometer}
      initialAcquisitionSource={deal.acquisition_source}
      inventorySuggestedSource={inventorySuggestedSource}
      initialFinanceType={deal.finance_type}
      initialFinanceManagerId={deal.finance_manager_id}
      initialFrontProfit={deal.front_profit}
      initialBackProfit={deal.back_profit}
      initialSalePrice={deal.sale_price}
      initialListPrice={deal.list_price}
      initialListPriceNa={deal.list_price_na ?? false}
      initialListPriceSource={deal.list_price_source}
      initialListPriceAt={deal.list_price_at}
      initialSaleInvDisp={deal.sale_inv_disp}
      initialSalePom={deal.sale_pom}
      inventoryCoverageStart={inventoryCoverageStart}
      canOverrideListPrice={canOverrideListPrice}
      initialAge={deal.age}
      initialSaleMmr={deal.sale_mmr}
      initialSaleJd={deal.sale_jd}
      initialSaleBooksAt={deal.sale_books_at}
      initialSaleBooksSource={deal.sale_books_source}
      initialSaleBooksManual={deal.sale_books_manual ?? false}
      allAcquisitionSources={allAcquisitionSources.map((s) => ({
        id: s.id,
        name: s.name,
        active: s.active,
      }))}
      acquisitionSourceDepartments={acquisitionSourceDepartments}
      financeManagers={financeManagers}
      vehicleMakes={vehicleMakes}
      vehicleModels={vehicleModels}
      departmentMakes={departmentMakes}
      salespeople={salespeople}
      initialSplits={dealSalespeople}
      brakePlusStart={
        (storeResult.data as { brake_plus_start: string | null } | null)?.brake_plus_start ?? null
      }
      initialBrakePlus={deal.brake_plus}
      closedOn={deal.closed_on}
      trades={trades}
    />
  );
}
