import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { StoreAccessProfile } from "@/lib/store-access";
import { buildBoard, type CountedDeal, type Range } from "./compute";
import { getBrakePlusStores } from "./stores";

/** One salesperson's Brake Plus numbers at one store. */
export type BrakePlusScore = {
  store_id: string;
  salesperson_id: string;
  units: number;
  cars: number;
  carsWithBrakePlus: number;
};

export type BrakePlusScores = { storeIds: string[]; scores: BrakePlusScore[] };

type Row = Omit<CountedDeal, "splits"> & {
  store_id: string;
  deal_salespeople: CountedDeal["splits"] | null;
};

/**
 * Brake Plus for the sales leaderboard: cars CLOSED in the range, the same rule and math
 * as the Brake Plus page, so the two always show the same numbers.
 * Null = none of the user's stores sell it, or it couldn't load (the columns are hidden).
 */
export async function getBrakePlusScores(
  supabase: SupabaseClient,
  profile: StoreAccessProfile,
  range: Range
): Promise<BrakePlusScores | null> {
  const stores = await getBrakePlusStores(supabase, profile);
  if (stores.length === 0) return null;
  const storeIds = stores.map((s) => s.id);

  const { data, error } = await fetchAllRows<Row>((from, to) =>
    supabase
      .from("deals")
      .select(
        "id,store_id,status,sale_date,closed_on,brake_plus," +
          "deal_salespeople(salesperson_id,share_percent,brake_plus_percent)"
      )
      .in("store_id", storeIds)
      .eq("status", "closed")
      .gte("closed_on", range.from)
      .lte("closed_on", range.to)
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (error) {
    console.error("getBrakePlusScores", error);
    return null;
  }

  const scores = stores.flatMap((store) => {
    const deals = data
      .filter((d) => d.store_id === store.id)
      .map((d) => ({ ...d, splits: d.deal_salespeople ?? [] }));
    return Array.from(buildBoard(deals, range, store.start).bySalesperson, ([id, t]) => ({
      store_id: store.id,
      salesperson_id: id,
      units: t.units,
      cars: t.cars,
      carsWithBrakePlus: t.carsWithBrakePlus,
    }));
  });
  return { storeIds, scores };
}
