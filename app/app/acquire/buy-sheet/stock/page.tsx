import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getEffectiveEntitlements } from "@/lib/entitlements";
import { getAccessibleStores } from "@/lib/store-access";
import { canAccessAcquire } from "@/lib/plan-access";
import { getCentralDateString } from "@/lib/dashboard/pace";
import { dayNumber } from "@/lib/buy-sheet/compute";
import SelectAutoGroupEmptyState from "../../../SelectAutoGroupEmptyState";
import PlanNoAccessState from "../../../PlanNoAccessState";

type UnitRow = {
  stk: string | null;
  veh: string | null;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  age: number | null;
  odometer: number | null;
  cost: number | string | null;
  price: number | string | null;
  mmr: number | string | null;
  ph: number | null;
  vdp: number | null;
};

const MAX_STOCK = 200;

function num(v: number | string | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function money(v: number | null): string {
  return v == null ? "—" : `$${Math.round(v).toLocaleString("en-US")}`;
}

/** The cars on the lot behind one Buy Sheet row, with the details to judge them. */
export default async function BuySheetStockPage({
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
  if (!dealerGroupId || !profile) return <SelectAutoGroupEmptyState />;

  const entitlements = await getEffectiveEntitlements(supabase, profile);
  if (!canAccessAcquire(entitlements.acquire_enabled)) {
    return (
      <PlanNoAccessState
        title="Buy Sheet"
        description="The cars each store makes money on and needs more of. Available with the Acquire addon."
        requiredPlan="Acquire"
        viewerRole={profile.role}
      />
    );
  }

  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const storeId = one(searchParams.store);
  const title = one(searchParams.title).slice(0, 120);
  const wanted = [
    ...new Set(
      one(searchParams.stk)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ].slice(0, MAX_STOCK);

  // Only a store this user can open, inside their group. Row-level security checks again.
  const accessible = await getAccessibleStores(supabase, profile);
  const store = accessible.find((s) => s.id === storeId);
  const back = `/app/acquire/buy-sheet${store ? `?store=${encodeURIComponent(store.id)}` : ""}`;

  let rows: UnitRow[] = [];
  let snapshotDate: string | null = null;
  if (store && wanted.length) {
    const { data: snaps, error: snapErr } = await supabase
      .from("inv_snapshots")
      .select("id,snapshot_date")
      .eq("store_id", store.id)
      .order("snapshot_date", { ascending: false })
      .limit(1);
    if (snapErr) throw new Error(snapErr.message);
    const snap = snaps?.[0] as { id: string; snapshot_date: string } | undefined;
    if (snap) {
      snapshotDate = snap.snapshot_date;
      const { data, error } = await supabase
        .from("inv_units")
        .select("stk,veh,vin,year,make,model,trim,age,odometer,cost,price,mmr,ph,vdp")
        .eq("snapshot_id", snap.id)
        .in("stk", wanted);
      if (error) throw new Error(error.message);
      rows = ((data ?? []) as UnitRow[]).sort((a, b) => (b.age ?? -1) - (a.age ?? -1));
    }
  }

  const today = getCentralDateString();
  const daysOld = snapshotDate ? dayNumber(today) - dayNumber(snapshotDate) : null;

  return (
    <div className="pc-command bs">
      <header className="pc-head bs-head">
        <div>
          <Link className="bs-link" href={back}>
            ← Buy Sheet
          </Link>
          <h1 className="pc-title">In stock{title ? `: ${title}` : ""}</h1>
          <p className="bs-sub">
            {store ? store.name : "Store not found"}
            {snapshotDate
              ? ` · inventory upload of ${snapshotDate}${
                  daysOld != null && daysOld > 0
                    ? ` (age counted on that day, ${daysOld} ${daysOld === 1 ? "day" : "days"} ago)`
                    : ""
                }`
              : ""}
          </p>
        </div>
      </header>

      {!store ? (
        <p className="bs-empty">You don&apos;t have access to this store.</p>
      ) : rows.length === 0 ? (
        <p className="bs-empty">
          None of these cars are on the latest upload anymore. They may have sold.
        </p>
      ) : (
        <div className="bs-tw">
          <table>
            <thead>
              <tr>
                <th>Stock</th>
                <th>Vehicle</th>
                <th>VIN</th>
                <th className="num">Miles</th>
                <th className="num">Age</th>
                <th className="num">Cost</th>
                <th className="num">Price</th>
                <th className="num">MMR</th>
                <th className="num">Photos</th>
                <th className="num">VDP views</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const vehicle =
                  [r.year, r.make, r.model, r.trim].filter(Boolean).join(" ") || r.veh || "—";
                return (
                  <tr key={`${r.stk}-${i}`}>
                    <td>{r.stk ?? "—"}</td>
                    <td>{vehicle}</td>
                    <td>{r.vin ?? "—"}</td>
                    <td className="num">
                      {r.odometer == null ? "—" : r.odometer.toLocaleString("en-US")}
                    </td>
                    <td className={(r.age ?? 0) > 60 ? "num bs-row-over" : "num"}>
                      {r.age == null ? "—" : `${r.age}d`}
                    </td>
                    <td className="num">{money(num(r.cost))}</td>
                    <td className="num">{money(num(r.price))}</td>
                    <td className="num">{money(num(r.mmr))}</td>
                    <td className="num">{r.ph ?? "—"}</td>
                    <td className="num">{r.vdp ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
