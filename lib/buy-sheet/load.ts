import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadProfitCenterDeals } from "@/lib/profit-center/loadDeals";
import { loadVehicleCatalog } from "@/lib/sold-vs-stock/load";
import { isPreOwnedDepartment } from "@/lib/buy-box/sale-books";
import { parseVehicleParts } from "@/lib/inventory-command/vehicle";
import {
  normalizeVin,
  SOLD_STILL_LISTED_GRACE_DAYS,
} from "@/lib/inventory-command/sold-still-listed";
import { catalogFieldsForStored } from "@/lib/vehicle-catalog";
import { buildSegments, dayNumber, HISTORY_DAYS, storeStatus } from "./compute";
import type {
  BuySheetDeal,
  BuySheetIncoming,
  BuySheetStoreData,
  BuySheetUnit,
} from "./types";

/**
 * Acquire stages that still mean "this car is coming to the lot". Sold, wholesale,
 * arbitration, unwound and demo cars are not stock the store can count on.
 */
const INCOMING_STAGES = [
  "awaiting_bos",
  "need_to_stock_in",
  "sent_to_office",
  "in_transit",
  "recon",
  "frontline",
];

/** A purchase this old that never reached the upload is a record to fix, not a car coming. */
const INCOMING_MAX_DAYS = 60;

type UnitRow = {
  snapshot_id: string;
  stk: string | null;
  veh: string | null;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  age: number | null;
  odometer: number | null;
  price: number | null;
  disp: string | null;
};

type OpenDealRow = { id: string; store_id: string; stock_number: string | null };

type PurchaseRow = {
  id: string;
  store_id: string | null;
  retail_store_id: string | null;
  exit_strategy: string | null;
  stock_number: string | null;
  vin: string | null;
  vehicle_year: number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_trim: string | null;
  odometer: number | null;
  purchase_date: string | null;
  created_at: string;
};

const normStk = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();

function addDays(iso: string, days: number): string {
  return new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10);
}

async function latestSnapshot(supabase: SupabaseClient, storeId: string) {
  const { data, error } = await supabase
    .from("inv_snapshots")
    .select("id,snapshot_date")
    .eq("store_id", storeId)
    .order("snapshot_date", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const row = data?.[0] as { id: string; snapshot_date: string } | undefined;
  return row ? { storeId, id: row.id, date: row.snapshot_date } : null;
}

/** Pre-owned department ids, and each store's pre-owned department name. */
async function loadPreOwnedDepartments(supabase: SupabaseClient, storeIds: string[]) {
  const { data, error } = await supabase
    .from("departments")
    .select("id,name,store_id")
    .in("store_id", storeIds);
  if (error) throw new Error(error.message);
  const ids = new Set<string>();
  const nameByStore = new Map<string, string>();
  for (const d of (data ?? []) as { id: string; name: string; store_id: string }[]) {
    if (!isPreOwnedDepartment(d.name)) continue;
    ids.add(d.id);
    if (!nameByStore.has(d.store_id)) nameByStore.set(d.store_id, d.name);
  }
  return { ids, nameByStore };
}

/** Closed pre-owned sales for these stores between two dates (inclusive), as the Buy Sheet reads them. */
export async function loadPreOwnedDeals(
  supabase: SupabaseClient,
  storeIds: string[],
  from: string,
  to: string
): Promise<{ deals: BuySheetDeal[]; departmentByStore: Map<string, string> }> {
  const [preOwnedDepts, bundle] = await Promise.all([
    loadPreOwnedDepartments(supabase, storeIds),
    loadProfitCenterDeals(supabase, storeIds, { from, to }),
  ]);
  return {
    deals: toBuySheetDeals(bundle, preOwnedDepts.ids),
    departmentByStore: preOwnedDepts.nameByStore,
  };
}

function toBuySheetDeals(
  bundle: Awaited<ReturnType<typeof loadProfitCenterDeals>>,
  preOwnedIds: Set<string>
): BuySheetDeal[] {
  const withTrade = new Set(bundle.trades.map((t) => t.deal_id));
  return bundle.deals
    .filter((d) => d.department_id != null && preOwnedIds.has(d.department_id))
    .map((d) => ({
      id: d.id,
      sale_date: d.sale_date,
      store_id: d.store_id,
      vehicle_year: d.vehicle_year,
      vehicle_make: d.vehicle_make,
      vehicle_model: d.vehicle_model,
      trim: d.trim ?? null,
      front_profit: d.front_profit,
      back_profit: d.back_profit,
      sale_price: d.sale_price,
      age: d.age,
      odometer: d.odometer ?? null,
      source: d.acquisition_source ?? null,
      hasTrade: withTrade.has(d.id),
    }));
}

/**
 * Buy Sheet facts for each store. `stores` must already be limited to the ones the user
 * can open (getAccessibleStores), which keeps them inside one dealer group. Row-level
 * security enforces the same limit again.
 *
 * `pool`: sweet spots learn from the sales of every store passed in, not just their own.
 */
export async function loadBuySheetStores(
  supabase: SupabaseClient,
  stores: { id: string; name: string }[],
  today: string,
  opts: { pool?: boolean } = {}
): Promise<BuySheetStoreData[]> {
  const storeIds = stores.map((s) => s.id);
  if (storeIds.length === 0) return [];

  const [catalog, preOwnedDepts, snapshots, bundle, openDeals, purchases] =
    await Promise.all([
      loadVehicleCatalog(supabase),
      loadPreOwnedDepartments(supabase, storeIds),
      Promise.all(storeIds.map((id) => latestSnapshot(supabase, id))),
      loadProfitCenterDeals(supabase, storeIds, {
        from: addDays(today, -(HISTORY_DAYS - 1)),
        to: today,
      }),
      fetchAllRows<OpenDealRow>((from, to) =>
        supabase
          .from("deals")
          .select("id,store_id,stock_number")
          .in("store_id", storeIds)
          .in("status", ["pending", "delivered"])
          .order("id")
          .range(from, to)
      ),
      fetchAllRows<PurchaseRow>((from, to) =>
        supabase
          .from("acq_purchases")
          .select(
            "id,store_id,retail_store_id,exit_strategy,stock_number,vin,vehicle_year," +
              "vehicle_make,vehicle_model,vehicle_trim,odometer,purchase_date,created_at"
          )
          .in("store_id", storeIds)
          .in("stage", INCOMING_STAGES)
          .order("id")
          .range(from, to)
      ),
    ]);
  if (openDeals.error) throw new Error(openDeals.error.message);
  if (purchases.error) throw new Error(purchases.error.message);

  const latest = new Map(
    snapshots.flatMap((s) => (s ? [[s.storeId, s] as const] : []))
  );
  const storeBySnapshot = new Map([...latest.values()].map((s) => [s.id, s.storeId]));

  const unitRes =
    latest.size === 0
      ? { data: [] as UnitRow[], error: null }
      : await fetchAllRows<UnitRow>((from, to) =>
          supabase
            .from("inv_units")
            .select(
              "id,snapshot_id,stk,veh,vin,year,make,model,trim,age,odometer,price,disp"
            )
            .in("snapshot_id", [...storeBySnapshot.keys()])
            .order("id")
            .range(from, to)
        );
  if (unitRes.error) throw new Error(unitRes.error.message);

  const canonical = (
    make: string | null,
    model: string | null,
    trim: string | null
  ) => {
    if (!catalog.makes.length || (!make && !model)) return { make, model };
    const f = catalogFieldsForStored(
      make ?? "",
      model ?? "",
      catalog.makes,
      catalog.models,
      trim ?? ""
    );
    return { make: f.makeName || make, model: f.modelName || model };
  };

  // Cars that are sold but still on the upload: open deals, plus closed ones the upload
  // has not caught up with yet.
  const soldStk = new Set<string>();
  const everSoldStk = new Set<string>();
  for (const d of openDeals.data) {
    const stk = normStk(d.stock_number);
    if (!stk) continue;
    soldStk.add(`${d.store_id}|${stk}`);
    everSoldStk.add(`${d.store_id}|${stk}`);
  }
  for (const d of bundle.deals) {
    const stk = normStk(d.stock_number);
    if (!stk) continue;
    everSoldStk.add(`${d.store_id}|${stk}`);
    const snap = latest.get(d.store_id);
    if (
      snap &&
      dayNumber(snap.date) - dayNumber(d.sale_date) < SOLD_STILL_LISTED_GRACE_DAYS
    ) {
      soldStk.add(`${d.store_id}|${stk}`);
    }
  }

  const units: BuySheetUnit[] = [];
  const uploadedStk = new Set<string>();
  const uploadedVin = new Set<string>();
  for (const row of unitRes.data) {
    const storeId = storeBySnapshot.get(row.snapshot_id);
    if (!storeId) continue;
    const stk = normStk(row.stk);
    const vin = normalizeVin(row.vin);
    if (stk) uploadedStk.add(`${storeId}|${stk}`);
    if (vin) uploadedVin.add(vin);
    if (row.disp === "wholesale" || soldStk.has(`${storeId}|${stk}`)) continue;

    const parsed = parseVehicleParts(row.veh);
    const trim = row.trim?.trim() || parsed.trim;
    units.push({
      store_id: storeId,
      stk: row.stk ?? "",
      year: row.year ?? parsed.year,
      ...canonical(
        row.make?.trim() || parsed.make,
        row.model?.trim() || parsed.model,
        trim
      ),
      trim,
      age: row.age,
      odometer: row.odometer,
      price: row.price == null ? null : Number(row.price),
    });
  }

  const incoming: BuySheetIncoming[] = [];
  for (const p of purchases.data) {
    // A car headed to another store counts there, not at the store that bought it.
    const dest =
      p.exit_strategy === "internal_transfer" && p.retail_store_id
        ? p.retail_store_id
        : p.store_id;
    if (!dest || !storeIds.includes(dest)) continue;
    const bought = (p.purchase_date ?? p.created_at).slice(0, 10);
    if (dayNumber(today) - dayNumber(bought) > INCOMING_MAX_DAYS) continue;
    const stk = normStk(p.stock_number);
    const vin = normalizeVin(p.vin);
    if (vin && uploadedVin.has(vin)) continue;
    if (
      stk &&
      [dest, p.store_id].some(
        (s) => uploadedStk.has(`${s}|${stk}`) || everSoldStk.has(`${s}|${stk}`)
      )
    ) {
      continue;
    }
    incoming.push({
      store_id: dest,
      year: p.vehicle_year,
      odometer: p.odometer,
      ...canonical(p.vehicle_make, p.vehicle_model, p.vehicle_trim),
      trim: p.vehicle_trim,
    });
  }

  const deals = toBuySheetDeals(bundle, preOwnedDepts.ids);

  // Pooling only means something with a second store.
  const pool = opts.pool && stores.length > 1;

  return stores.map((s) => {
    const own = <T extends { store_id: string }>(rows: T[]) =>
      rows.filter((r) => r.store_id === s.id);
    const storeDeals = own(deals);
    const storeUnits = own(units);
    const snapshotDate = latest.get(s.id)?.date ?? null;
    const sold90 = storeDeals.filter(
      (d) => dayNumber(today) - dayNumber(d.sale_date) < 90
    ).length;
    return {
      storeId: s.id,
      storeName: s.name,
      snapshotDate,
      status: storeStatus(snapshotDate, sold90, today),
      lotCount: storeUnits.length,
      dailySales: sold90 / 90,
      dealsDepartment: preOwnedDepts.nameByStore.get(s.id) ?? null,
      segments: buildSegments({
        deals: storeDeals,
        units: storeUnits,
        incoming: own(incoming),
        today,
        snapshotDate,
        poolDeals: pool ? deals : undefined,
      }),
    };
  });
}
