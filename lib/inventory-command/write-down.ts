import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { normalizeDisp, parseDateOnly } from "./compute";
import { SOLD_STILL_LISTED_GRACE_DAYS } from "./sold-still-listed";
import type { InvUnitDetailRow } from "./types";

/**
 * Year-end write-down list (Jim Butler stores).
 *
 * The dealer gives us a fixed list per store: each car's stock number, its write-down
 * and the pack added back on top (table inv_write_down_list). Each car's status is
 * worked out live from the latest inventory upload and the sales registry:
 *
 * - Dead deals are ignored. The car's deal is its newest non-dead deal.
 * - Pending deal: Pending Sale if the car is on the upload, otherwise Sold.
 * - Delivered or closed deal: Sold. A closed deal on a car still on the upload (past the
 *   usual upload lag) is flagged: the registry deal probably needs fixing.
 * - No deal: Available if the car is on the upload (Wholesale if the upload marks it
 *   wholesale), otherwise Missing.
 *
 * New P/L = the deal's front + back gross. Total P/L = New P/L + pack − write-down.
 */

export const WRITE_DOWN_YEAR = 2026;

export function isJimButlerStore(name: string | null | undefined): boolean {
  return /^jim\s+butler\b/i.test(String(name ?? "").trim());
}

export function normalizeStk(stk: string | number | null | undefined): string {
  return String(stk ?? "").trim().toUpperCase();
}

export type WriteDownListItem = {
  stk: string;
  ymm: string | null;
  vin: string | null;
  list_age: number | null;
  write_down: number;
  pack: number;
};

export type WriteDownDealStatus = "pending" | "delivered" | "closed" | "dead";

export type WriteDownDeal = {
  stock_number: string;
  status: WriteDownDealStatus;
  sale_date: string | null;
  created_at: string;
  front_profit: number | null;
  back_profit: number | null;
  age: number | null;
  vin: string | null;
  vehicle_year: number | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
};

export type WriteDownStatus = "available" | "wholesale" | "pending" | "sold" | "missing";

export const WRITE_DOWN_STATUS_LABEL: Record<WriteDownStatus, string> = {
  available: "Available",
  wholesale: "Wholesale",
  pending: "Pending Sale",
  sold: "Sold",
  missing: "Missing",
};

export type WriteDownRow = {
  stk: string;
  status: WriteDownStatus;
  /** Closed deal in the registry, but the car is still on the inventory upload. */
  flagged: boolean;
  age: number | null;
  vin: string | null;
  ymm: string | null;
  write_down: number;
  pack: number;
  /** Front + back gross of the car's deal; null when there is no deal. */
  new_pl: number | null;
  /** New P/L + pack − write-down; null when there is no deal. */
  total_pl: number | null;
  on_inventory: boolean;
  deal_status: WriteDownDealStatus | null;
  sale_date: string | null;
};

type UnitLite = Pick<InvUnitDetailRow, "stk" | "vin" | "year" | "make" | "model" | "age"> & {
  disp?: string | null;
};

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseDateOnly(toIso).getTime() - parseDateOnly(fromIso).getTime()) / 86_400_000);
}

/** The deal that counts for a car: its newest deal that isn't dead. */
export function pickWriteDownDeal(deals: WriteDownDeal[]): WriteDownDeal | null {
  let best: WriteDownDeal | null = null;
  for (const d of deals) {
    if (d.status === "dead") continue;
    if (
      !best ||
      d.created_at > best.created_at ||
      (d.created_at === best.created_at && (d.sale_date ?? "") > (best.sale_date ?? ""))
    ) {
      best = d;
    }
  }
  return best;
}

export function writeDownNewPl(deal: WriteDownDeal | null): number | null {
  if (!deal) return null;
  const front = num(deal.front_profit);
  const back = num(deal.back_profit);
  if (front == null && back == null) return null;
  return Math.round(((front ?? 0) + (back ?? 0)) * 100) / 100;
}

export function writeDownTotalPl(
  newPl: number | null,
  pack: number,
  writeDown: number
): number | null {
  if (newPl == null) return null;
  return Math.round((newPl + pack - writeDown) * 100) / 100;
}

function isWholesale(u: UnitLite): boolean {
  return normalizeDisp(u.disp) === "wholesale";
}

function unitYmm(u: UnitLite): string | null {
  const s = [u.year, u.make, u.model].filter((x) => x != null && String(x).trim() !== "").join(" ");
  return s || null;
}

function dealYmm(d: WriteDownDeal): string | null {
  const s = [d.vehicle_year, d.vehicle_make, d.vehicle_model]
    .filter((x) => x != null && String(x).trim() !== "")
    .join(" ");
  return s || null;
}

export function buildWriteDownRows(
  list: WriteDownListItem[],
  units: UnitLite[],
  deals: WriteDownDeal[],
  snapshotDate: string | null
): WriteDownRow[] {
  const unitByStk = new Map<string, UnitLite>();
  for (const u of units) unitByStk.set(normalizeStk(u.stk), u);
  const dealsByStk = new Map<string, WriteDownDeal[]>();
  for (const d of deals) {
    const k = normalizeStk(d.stock_number);
    const arr = dealsByStk.get(k) ?? [];
    arr.push(d);
    dealsByStk.set(k, arr);
  }

  return list.map((item) => {
    const key = normalizeStk(item.stk);
    const unit = unitByStk.get(key) ?? null;
    const deal = pickWriteDownDeal(dealsByStk.get(key) ?? []);
    const onInv = unit != null;

    let status: WriteDownStatus;
    if (!deal) status = onInv ? (isWholesale(unit) ? "wholesale" : "available") : "missing";
    else if (deal.status === "pending") status = onInv ? "pending" : "sold";
    else status = "sold";

    const flagged =
      onInv &&
      deal?.status === "closed" &&
      (deal.sale_date == null ||
        snapshotDate == null ||
        daysBetween(deal.sale_date, snapshotDate) >= SOLD_STILL_LISTED_GRACE_DAYS);

    const age = onInv
      ? (num(unit.age) ?? item.list_age)
      : (num(deal?.age) ?? item.list_age);

    const newPl = writeDownNewPl(deal);
    return {
      stk: item.stk,
      status,
      flagged,
      age,
      vin: unit?.vin || deal?.vin || item.vin || null,
      ymm: (unit && unitYmm(unit)) || (deal && dealYmm(deal)) || item.ymm || null,
      write_down: item.write_down,
      pack: item.pack,
      new_pl: newPl,
      total_pl: writeDownTotalPl(newPl, item.pack, item.write_down),
      on_inventory: onInv,
      deal_status: deal?.status ?? null,
      sale_date: deal?.sale_date ?? null,
    };
  });
}

export type WriteDownTotals = {
  units: number;
  writeDown: number;
  pack: number;
  newPl: number;
  totalPl: number;
  /** Cars with a deal (the ones New P/L and Total P/L cover). */
  withDeal: number;
};

export function writeDownTotals(rows: WriteDownRow[]): WriteDownTotals {
  const t: WriteDownTotals = { units: 0, writeDown: 0, pack: 0, newPl: 0, totalPl: 0, withDeal: 0 };
  for (const r of rows) {
    t.units += 1;
    t.writeDown += r.write_down;
    t.pack += r.pack;
    if (r.new_pl != null) {
      t.withDeal += 1;
      t.newPl += r.new_pl;
      t.totalPl += r.total_pl ?? 0;
    }
  }
  return t;
}

export async function loadWriteDownList(
  supabase: SupabaseClient,
  storeId: string,
  year = WRITE_DOWN_YEAR
): Promise<WriteDownListItem[]> {
  const { data, error } = await supabase
    .from("inv_write_down_list")
    .select("stk, ymm, vin, list_age, write_down, pack")
    .eq("store_id", storeId)
    .eq("write_down_year", year)
    .order("stk");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    stk: String(r.stk),
    ymm: (r.ymm as string | null) ?? null,
    vin: (r.vin as string | null) ?? null,
    list_age: num(r.list_age),
    write_down: num(r.write_down) ?? 0,
    pack: num(r.pack) ?? 0,
  }));
}

/**
 * Every registry deal at the store whose stock number is on the list. Loads the store's
 * deals and matches in code, because some stock numbers were typed with stray spaces
 * or lowercase letters.
 */
export async function loadWriteDownDeals(
  supabase: SupabaseClient,
  storeId: string,
  list: WriteDownListItem[]
): Promise<WriteDownDeal[]> {
  if (list.length === 0) return [];
  const wanted = new Set(list.map((l) => normalizeStk(l.stk)));
  const { data, error } = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase
      .from("deals")
      .select(
        "id, stock_number, status, sale_date, created_at, front_profit, back_profit, age, vin, vehicle_year, vehicle_make, vehicle_model"
      )
      .eq("store_id", storeId)
      .order("id")
      .range(from, to)
  );
  if (error) throw new Error(error.message);
  return data
    .filter((d) => wanted.has(normalizeStk(d.stock_number as string)))
    .map((d) => ({
      stock_number: String(d.stock_number),
      status: d.status as WriteDownDealStatus,
      sale_date: (d.sale_date as string | null) ?? null,
      created_at: String(d.created_at),
      front_profit: num(d.front_profit),
      back_profit: num(d.back_profit),
      age: num(d.age),
      vin: (d.vin as string | null) ?? null,
      vehicle_year: num(d.vehicle_year),
      vehicle_make: (d.vehicle_make as string | null) ?? null,
      vehicle_model: (d.vehicle_model as string | null) ?? null,
    }));
}
