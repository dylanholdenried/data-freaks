"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveEntitlements } from "@/lib/entitlements";
import { canAccessInventoryCommand } from "@/lib/plan-access";
import { getAccessibleStores } from "@/lib/store-access";
import { isPlatformStaff, isStoreViewer } from "@/lib/roles";
import { normStk, type SoldDeal } from "@/lib/inventory-command/acq-source";
import {
  INV_UNIT_DETAIL_SELECT,
  isoDaysBefore,
  loadRecentMovements,
  loadSoldDeals,
  loadStoreSourceContext,
  SOLD_LOOKBACK_DAYS,
  toDetailUnits,
} from "@/lib/inventory-command/inventory-tab-data";
import type { InvMovement, InvUnitDetailRow } from "@/lib/inventory-command/types";
import { WRITE_DOWN_YEAR } from "@/lib/inventory-command/write-down";
import { normalizeVin, type SoldDealByVin } from "@/lib/inventory-command/sold-still-listed";

type Fail = { ok: false; error: string };

async function loadViewer() {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Not signed in" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, dealer_group_id, role, status")
    .or(profileMatchAuthUserId(user.id))
    .maybeSingle();
  if (!profile || profile.status !== "active") {
    return { ok: false as const, error: "Profile inactive" };
  }
  return { ok: true as const, supabase, user, profile };
}

/** Viewer who may read Inventory Command for a store. */
async function requireReader(storeId?: string) {
  const ctx = await loadViewer();
  if (!ctx.ok) return ctx;
  if (isStoreViewer(ctx.profile.role)) {
    return { ok: false as const, error: "Inventory Command is not available for view-only users." };
  }
  const entitlements = await getEffectiveEntitlements(ctx.supabase, ctx.profile);
  if (!canAccessInventoryCommand(entitlements.plan)) {
    return { ok: false as const, error: "Inventory Command requires the Analyze plan." };
  }
  const stores = await getAccessibleStores(ctx.supabase, ctx.profile);
  if (storeId && !stores.some((s) => s.id === storeId)) {
    return { ok: false as const, error: "No access to this store." };
  }
  return { ...ctx, stores };
}

export async function setInventoryAcqSourceAction(input: {
  storeId: string;
  stks: string[];
  /** null reverts the units to the stock-number rule. */
  source: string | null;
}): Promise<{ ok: true; updated: number } | Fail> {
  try {
    const ctx = await requireReader(input.storeId);
    if (!ctx.ok) return ctx;
    if (!isPlatformStaff(ctx.profile.role)) {
      return { ok: false, error: "Only platform admins can tag acquisition sources." };
    }

    const stks = [...new Set(input.stks.map(normStk).filter(Boolean))];
    if (stks.length === 0) return { ok: false, error: "No stock numbers selected." };
    if (stks.length > 1000) return { ok: false, error: "Tag at most 1000 units at a time." };

    const { supabase, user } = ctx;

    if (input.source == null) {
      const { error } = await supabase
        .from("inv_acq_tags")
        .delete()
        .eq("store_id", input.storeId)
        .in("stk", stks);
      if (error) return { ok: false, error: error.message };
    } else {
      const contexts = await loadStoreSourceContext(supabase, [input.storeId]);
      const allowed = contexts[input.storeId]?.sourceNames ?? [];
      const source = allowed.find(
        (n) => n.trim().toLowerCase() === input.source!.trim().toLowerCase()
      );
      if (!source) {
        return { ok: false, error: `"${input.source}" is not in this store's acquisition sources.` };
      }
      const now = new Date().toISOString();
      const { error } = await supabase.from("inv_acq_tags").upsert(
        stks.map((stk) => ({
          store_id: input.storeId,
          stk,
          source,
          set_by: user.id,
          set_at: now,
        })),
        { onConflict: "store_id,stk" }
      );
      if (error) return { ok: false, error: error.message };
    }

    revalidatePath("/app/inventory-command");
    return { ok: true, updated: stks.length };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Tagging failed" };
  }
}

/** Full export row for the unit drawer (kept out of the page payload). */
export async function getInventoryUnitRawAction(input: {
  storeId: string;
  snapshotDate: string;
  stk: string;
}): Promise<{ ok: true; raw: Record<string, string | number | boolean> | null } | Fail> {
  try {
    const ctx = await requireReader(input.storeId);
    if (!ctx.ok) return ctx;
    const { data: snap } = await ctx.supabase
      .from("inv_snapshots")
      .select("id")
      .eq("store_id", input.storeId)
      .eq("snapshot_date", input.snapshotDate)
      .maybeSingle();
    if (!snap) return { ok: true, raw: null };
    const { data, error } = await ctx.supabase
      .from("inv_units")
      .select("raw")
      .eq("snapshot_id", snap.id)
      .eq("stk", input.stk)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    return { ok: true, raw: (data?.raw as Record<string, string | number | boolean> | null) ?? null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not load unit" };
  }
}

export type AllStoresHealthPayload = {
  stores: {
    id: string;
    name: string;
    snapshotDate: string;
    sourceNames: string[];
    tags: { stk: string; source: string }[];
    units: InvUnitDetailRow[];
  }[];
  movements: InvMovement[];
  sold: SoldDeal[];
};

/** Manual Black Book Average Wholesale for a write-down unit (keeps Missing/Manual flag + entered_on). */
export async function setWriteDownBbManualAction(input: {
  storeId: string;
  stk: string;
  bbAvgWholesale: number;
  enteredOn?: string;
}): Promise<{ ok: true } | Fail> {
  try {
    const ctx = await requireReader(input.storeId);
    if (!ctx.ok) return ctx;

    const stk = normStk(input.stk);
    if (!stk) return { ok: false, error: "Stock number required." };
    if (!Number.isFinite(input.bbAvgWholesale) || input.bbAvgWholesale < 0) {
      return { ok: false, error: "Enter a valid Black Book Average Wholesale amount." };
    }

    const enteredOn =
      input.enteredOn && /^\d{4}-\d{2}-\d{2}$/.test(input.enteredOn)
        ? input.enteredOn
        : new Date().toISOString().slice(0, 10);

    const { error } = await ctx.supabase.from("inv_write_down_bb_manual").upsert(
      {
        store_id: input.storeId,
        write_down_year: WRITE_DOWN_YEAR,
        stk,
        bb_avg_wholesale: Math.round(input.bbAvgWholesale * 100) / 100,
        entered_on: enteredOn,
        set_by: ctx.user.id,
        set_at: new Date().toISOString(),
      },
      { onConflict: "store_id,write_down_year,stk" }
    );
    if (error) return { ok: false, error: error.message };

    revalidatePath("/app/inventory-command");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save BB value" };
  }
}

export async function getAllStoresSourceHealthAction(): Promise<
  { ok: true; data: AllStoresHealthPayload } | Fail
> {
  try {
    const ctx = await requireReader();
    if (!ctx.ok) return ctx;
    const { supabase, stores } = ctx;
    const storeIds = stores.map((s) => s.id);
    if (storeIds.length === 0) return { ok: true, data: { stores: [], movements: [], sold: [] } };

    const { data: snaps } = await supabase
      .from("inv_snapshots")
      .select("id, store_id, snapshot_date")
      .in("store_id", storeIds)
      .order("snapshot_date", { ascending: false });

    const latest = new Map<string, { id: string; snapshot_date: string }>();
    for (const s of snaps ?? []) {
      if (!latest.has(s.store_id)) latest.set(s.store_id, { id: s.id, snapshot_date: s.snapshot_date });
    }
    const withSnap = stores.filter((s) => latest.has(s.id));
    if (withSnap.length === 0) return { ok: true, data: { stores: [], movements: [], sold: [] } };

    const contexts = await loadStoreSourceContext(
      supabase,
      withSnap.map((s) => s.id)
    );

    const unitsByStore = await Promise.all(
      withSnap.map(async (s) => {
        const { data } = await supabase
          .from("inv_units")
          .select(INV_UNIT_DETAIL_SELECT)
          .eq("snapshot_id", latest.get(s.id)!.id);
        return toDetailUnits((data ?? []) as unknown as Record<string, unknown>[]);
      })
    );

    const earliest = withSnap
      .map((s) => latest.get(s.id)!.snapshot_date)
      .sort()[0]!;

    const [movements, sold] = await Promise.all([
      loadRecentMovements(
        supabase,
        withSnap.map((s) => s.id),
        isoDaysBefore(earliest, 30)
      ),
      loadSoldDeals(
        supabase,
        withSnap.flatMap((s) => contexts[s.id]?.preOwnedDeptIds ?? []),
        isoDaysBefore(earliest, SOLD_LOOKBACK_DAYS)
      ),
    ]);

    return {
      ok: true,
      data: {
        stores: withSnap.map((s, i) => ({
          id: s.id,
          name: s.name,
          snapshotDate: latest.get(s.id)!.snapshot_date,
          sourceNames: contexts[s.id]?.sourceNames ?? [],
          tags: contexts[s.id]?.tags ?? [],
          units: unitsByStore[i] ?? [],
        })),
        movements,
        sold,
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not load all stores" };
  }
}

/**
 * Closed deals (at stores this viewer can access) whose VIN is in the given list.
 * Feeds the "Sold, still in vAuto" flag on the Inventory tab.
 */
export async function getSoldDealsByVinAction(input: {
  storeId: string;
  vins: string[];
}): Promise<{ ok: true; deals: SoldDealByVin[] } | Fail> {
  try {
    const ctx = await requireReader(input.storeId);
    if (!ctx.ok) return ctx;
    const vins = [
      ...new Set(
        (Array.isArray(input.vins) ? input.vins : [])
          .map((v) => normalizeVin(typeof v === "string" ? v : null))
          .filter((v): v is string => v != null)
      ),
    ].slice(0, 3000);
    const storeIds = ctx.stores.map((s) => s.id);
    if (vins.length === 0 || storeIds.length === 0) return { ok: true, deals: [] };
    const storeName = new Map(ctx.stores.map((s) => [s.id, s.name]));

    const deals: SoldDealByVin[] = [];
    // Deal VINs are stored upper- or lower-case; match both.
    for (let i = 0; i < vins.length; i += 150) {
      const chunk = vins.slice(i, i + 150);
      const { data, error } = await ctx.supabase
        .from("deals")
        .select("vin, store_id, stock_number, sale_date")
        .eq("status", "closed")
        .in("store_id", storeIds)
        .in("vin", [...chunk, ...chunk.map((v) => v.toLowerCase())])
        .not("sale_date", "is", null)
        .limit(1000);
      if (error) throw new Error(error.message);
      for (const d of data ?? []) {
        deals.push({
          vin: d.vin,
          store_id: d.store_id,
          store_name: storeName.get(d.store_id) ?? null,
          stock_number: d.stock_number,
          sale_date: d.sale_date,
        });
      }
    }
    return { ok: true, deals };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not check sold cars" };
  }
}
