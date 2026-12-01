import type { SupabaseClient } from "@supabase/supabase-js";

function normKey(s: string | null | undefined): string {
  return (s ?? "").trim().toUpperCase();
}

/**
 * Cost to market (%) per stock number from each store's latest inventory
 * upload. Read-only, under the caller's RLS. Key: `${storeId}|${STOCK}`.
 */
export async function loadLatestCtmByStock(
  supabase: SupabaseClient,
  storeIds: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const unique = Array.from(new Set(storeIds.filter(Boolean)));

  await Promise.all(
    unique.map(async (storeId) => {
      const { data: snap, error } = await supabase
        .from("inv_snapshots")
        .select("id")
        .eq("store_id", storeId)
        .order("snapshot_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        console.error("Latest CTM: snapshot lookup failed", storeId, error);
        return;
      }
      if (!snap?.id) return;

      const PAGE = 1000;
      for (let from = 0; ; from += PAGE) {
        const { data: units, error: unitsErr } = await supabase
          .from("inv_units")
          .select("stk, ctm_pct")
          .eq("snapshot_id", snap.id)
          .not("ctm_pct", "is", null)
          .order("id")
          .range(from, from + PAGE - 1);
        if (unitsErr) {
          console.error("Latest CTM: inv_units load failed", storeId, unitsErr);
          return;
        }
        for (const u of units ?? []) {
          const key = normKey(u.stk as string | null);
          if (key && u.ctm_pct != null) out.set(`${storeId}|${key}`, Number(u.ctm_pct));
        }
        if (!units || units.length < PAGE) break;
      }
    })
  );
  return out;
}

export function ctmKey(storeId: string | null, stock: string | null): string | null {
  const k = normKey(stock);
  if (!storeId || !k) return null;
  return `${storeId}|${k}`;
}
