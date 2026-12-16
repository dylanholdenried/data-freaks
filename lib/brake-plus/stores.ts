import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccessibleStores, type StoreAccessProfile } from "@/lib/store-access";

export type BrakePlusStore = {
  id: string;
  name: string;
  start: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekStartsOn: number;
};

/** The user's stores that sell Brake Plus (stores.brake_plus_start is set). */
export async function getBrakePlusStores(
  supabase: SupabaseClient,
  profile: StoreAccessProfile | null | undefined
): Promise<BrakePlusStore[]> {
  const accessible = await getAccessibleStores(supabase, profile);
  if (accessible.length === 0) return [];
  const { data, error } = await supabase
    .from("stores")
    .select("id,name,brake_plus_start,brake_plus_week_starts_on")
    .in("id", accessible.map((s) => s.id))
    .not("brake_plus_start", "is", null)
    .order("name");
  if (error) {
    console.error("getBrakePlusStores", error);
    return [];
  }
  return (data ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    start: s.brake_plus_start as string,
    weekStartsOn: Number(s.brake_plus_week_starts_on),
  }));
}
