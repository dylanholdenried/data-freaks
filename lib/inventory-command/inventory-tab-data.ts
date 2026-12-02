/** Server loaders for the Inventory tab (single store on page load, all stores on demand). */

import type { SupabaseClient } from "@supabase/supabase-js";
import { flattenAcquisitionSourceDepartmentLinks } from "@/lib/acquisition-sources";
import { isPreOwnedDepartment } from "@/lib/buy-box/sale-books";
import { preOwnedSourceNames, type SoldDeal } from "./acq-source";
import { normalizeDisp } from "./compute";
import type { InvDisposition, InvMovement, InvUnitDetailRow } from "./types";

export const INV_UNIT_DETAIL_SELECT =
  "stk,veh,body,age,ph,cost,price,pom,dsr,srp,vdp,vr,mmr,jd,pt,disp,d_vdp,d_srp,d_p,d_ph," +
  "vin,year,make,model,trim,odometer,ctm_pct,pt_align,markup,site_srp,site_vdp,bb_retail,bb_avg_wholesale,market_price";

/** Sold-results lookback; the UI toggles 30 / 60 / 90 within this. */
export const SOLD_LOOKBACK_DAYS = 90;

const PAGE = 1000;

/** Reads every row past PostgREST's 1000-row cap. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export function toDetailUnits(rows: Record<string, unknown>[]): InvUnitDetailRow[] {
  return rows.map((u) => ({ ...u, disp: normalizeDisp(u.disp) })) as InvUnitDetailRow[];
}

export function isoDaysBefore(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export type StoreSourceContext = {
  sourceNames: string[];
  preOwnedDeptIds: string[];
  tags: { stk: string; source: string }[];
};

export async function loadStoreSourceContext(
  supabase: SupabaseClient,
  storeIds: string[]
): Promise<Record<string, StoreSourceContext>> {
  const out: Record<string, StoreSourceContext> = {};
  for (const id of storeIds) out[id] = { sourceNames: [], preOwnedDeptIds: [], tags: [] };
  if (storeIds.length === 0) return out;

  const [sources, departments, tags] = await Promise.all([
    fetchAll<{
      id: string;
      name: string;
      active: boolean;
      store_id: string;
      acquisition_source_departments?: { department_id: string }[];
    }>((from, to) =>
      supabase
        .from("acquisition_sources")
        .select("id,name,active,store_id,acquisition_source_departments(department_id)")
        .in("store_id", storeIds)
        .order("name")
        .range(from, to)
    ),
    fetchAll<{ id: string; name: string; store_id: string }>((from, to) =>
      supabase
        .from("departments")
        .select("id,name,store_id")
        .in("store_id", storeIds)
        .range(from, to)
    ),
    fetchAll<{ store_id: string; stk: string; source: string }>((from, to) =>
      supabase
        .from("inv_acq_tags")
        .select("store_id,stk,source")
        .in("store_id", storeIds)
        .order("stk")
        .range(from, to)
    ),
  ]);

  for (const storeId of storeIds) {
    const storeSources = sources.filter((s) => s.store_id === storeId);
    const storeDepts = departments.filter((d) => d.store_id === storeId);
    out[storeId] = {
      sourceNames: preOwnedSourceNames(
        storeSources,
        flattenAcquisitionSourceDepartmentLinks(storeSources),
        storeDepts
      ),
      preOwnedDeptIds: storeDepts.filter((d) => isPreOwnedDepartment(d.name)).map((d) => d.id),
      tags: tags
        .filter((t) => t.store_id === storeId)
        .map((t) => ({ stk: t.stk, source: t.source })),
    };
  }
  return out;
}

export async function loadSoldDeals(
  supabase: SupabaseClient,
  preOwnedDeptIds: string[],
  sinceIso: string
): Promise<SoldDeal[]> {
  if (preOwnedDeptIds.length === 0) return [];
  const rows = await fetchAll<SoldDeal & { sale_inv_disp: string | null }>((from, to) =>
    supabase
      .from("deals")
      .select(
        "store_id,stock_number,sale_date,acquisition_source,front_profit,back_profit,sale_price,age,sale_inv_disp"
      )
      .eq("status", "closed")
      .in("department_id", preOwnedDeptIds)
      .gte("sale_date", sinceIso)
      .order("sale_date", { ascending: false })
      .range(from, to)
  );
  return rows.map((d) => ({ ...d, sale_inv_disp: strictDisp(d.sale_inv_disp) }));
}

/** Disposition or null when unknown (unlike normalizeDisp, which defaults to retail). */
export function strictDisp(raw: unknown): InvDisposition | null {
  return raw == null || String(raw).trim() === "" ? null : normalizeDisp(raw);
}

export async function loadRecentMovements(
  supabase: SupabaseClient,
  storeIds: string[],
  sinceIso: string
): Promise<InvMovement[]> {
  if (storeIds.length === 0) return [];
  const movements = await fetchAll<InvMovement>((from, to) =>
    supabase
      .from("inv_movements")
      .select("store_id,movement_date,type,stk,veh,age,cost")
      .in("store_id", storeIds)
      .gte("movement_date", sinceIso)
      .order("movement_date", { ascending: false })
      .range(from, to)
  );
  return attachMovementDisp(supabase, movements);
}

const STK_CHUNK = 150;
/** How far before the earliest movement to look for the car's last upload. */
const DISP_LOOKBACK_DAYS = 14;

/**
 * Fills each arrival / exit with the car's disposition from its latest upload
 * on or before the movement date (an exiting car's last upload is the day before
 * it left). Stays null when no upload has the car.
 */
async function attachMovementDisp(
  supabase: SupabaseClient,
  movements: InvMovement[]
): Promise<InvMovement[]> {
  if (movements.length === 0) return movements;
  const byStore = new Map<string, InvMovement[]>();
  for (const m of movements) {
    const list = byStore.get(m.store_id) ?? [];
    list.push(m);
    byStore.set(m.store_id, list);
  }

  // store → stk → [{ date, disp }] (any order)
  const seen = new Map<string, Map<string, { date: string; disp: InvDisposition }[]>>();

  await Promise.all(
    [...byStore].map(async ([storeId, list]) => {
      const dates = list.map((m) => m.movement_date).sort();
      const { data: snaps, error } = await supabase
        .from("inv_snapshots")
        .select("id,snapshot_date")
        .eq("store_id", storeId)
        .gte("snapshot_date", isoDaysBefore(dates[0]!, DISP_LOOKBACK_DAYS))
        .lte("snapshot_date", dates[dates.length - 1]!);
      if (error) throw new Error(error.message);
      const dateById = new Map((snaps ?? []).map((s) => [s.id as string, s.snapshot_date as string]));
      if (dateById.size === 0) return;

      const stks = [...new Set(list.map((m) => m.stk))];
      const perStk = new Map<string, { date: string; disp: InvDisposition }[]>();
      for (let i = 0; i < stks.length; i += STK_CHUNK) {
        const chunk = stks.slice(i, i + STK_CHUNK);
        const rows = await fetchAll<{ snapshot_id: string; stk: string; disp: string | null }>(
          (from, to) =>
            supabase
              .from("inv_units")
              .select("snapshot_id,stk,disp")
              .in("snapshot_id", [...dateById.keys()])
              .in("stk", chunk)
              .order("id")
              .range(from, to)
        );
        for (const r of rows) {
          const date = dateById.get(r.snapshot_id);
          if (!date) continue;
          const arr = perStk.get(r.stk) ?? [];
          arr.push({ date, disp: normalizeDisp(r.disp) });
          perStk.set(r.stk, arr);
        }
      }
      seen.set(storeId, perStk);
    })
  );

  return movements.map((m) => ({
    ...m,
    disp: dispOnOrBefore(seen.get(m.store_id)?.get(m.stk), m.movement_date),
  }));
}

/** Disposition from the latest upload dated on or before `date`. */
export function dispOnOrBefore(
  history: { date: string; disp: InvDisposition }[] | undefined,
  date: string
): InvDisposition | null {
  let best: { date: string; disp: InvDisposition } | null = null;
  for (const h of history ?? []) {
    if (h.date <= date && (!best || h.date > best.date)) best = h;
  }
  return best?.disp ?? null;
}
