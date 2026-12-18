import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { getEffectiveDealerGroupId } from "@/lib/dealer-group-context";
import { getAccessibleStores } from "@/lib/store-access";
import { isPlatformStaff } from "@/lib/roles";
import { getCentralDateString } from "@/lib/dashboard/pace";
import { storeShortNames } from "@/lib/store-names";
import BacktestStoreFilter from "./BacktestStoreFilter";
import { dayNumber, HISTORY_DAYS } from "@/lib/buy-sheet/compute";
import { loadPreOwnedDeals } from "@/lib/buy-sheet/load";
import {
  backtestCutoffs,
  backtestStore,
  HORIZON_DAYS,
  MIN_LATER_SALES,
  summarize,
  type BacktestRow,
  type BacktestSummary,
  type Outcome,
} from "@/lib/buy-sheet/backtest";
import { loadScoreSettings } from "@/lib/score-settings/load";
import { groupDefaultForStore } from "@/lib/score-settings/settings";
import { milesRangeLabel } from "@/lib/buy-sheet/milesBands";
import SelectAutoGroupEmptyState from "../../../SelectAutoGroupEmptyState";

const MONTHS = 6;

function money(v: number | null): string {
  if (v == null) return "—";
  return `${v < 0 ? "-" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
}
const days = (v: number | null) => (v == null ? "—" : `${Math.round(v)}`);
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);

function addDays(iso: string, n: number): string {
  return new Date((dayNumber(iso) + n) * 86_400_000).toISOString().slice(0, 10);
}

function OutcomeCells({ o }: { o: Outcome }) {
  return (
    <>
      <td className="num">{o.rows}</td>
      <td className="num">{o.sales}</td>
      <td className="num">{o.salesPerRow == null ? "—" : o.salesPerRow.toFixed(1)}</td>
      <td className="num">{money(o.avgTotal)}</td>
      <td className="num">{days(o.avgAge)}</td>
    </>
  );
}

const OUTCOME_HEAD = (
  <>
    <th className="num">Rows</th>
    <th className="num">Sold next {HORIZON_DAYS} days</th>
    <th className="num">Per row</th>
    <th className="num">Avg total gross</th>
    <th className="num">Avg days</th>
  </>
);

function rowLabel(r: BacktestRow): string {
  const y = r.yearFrom === r.yearTo ? String(r.yearFrom) : `${r.yearFrom}–${r.yearTo}`;
  const m = milesRangeLabel(r.milesFrom, r.milesTo);
  return `${y}, ${m === "Any miles" ? "any miles" : `${m} miles`}`;
}

function Summary({ s, scoreLine }: { s: BacktestSummary; scoreLine: number }) {
  return (
    <>
      <h2 className="bs-bt-h">Did higher scores sell better?</h2>
      <div className="bs-tw">
        <table>
          <thead>
            <tr>
              <th>Row score on the date</th>
              {OUTCOME_HEAD}
            </tr>
          </thead>
          <tbody>
            {s.byScore.map((b) => (
              <tr key={b.label}>
                <td>{b.label}</td>
                <OutcomeCells o={b} />
              </tr>
            ))}
            <tr className="is-total">
              <td>Scored {scoreLine}+ (the sheet would buy)</td>
              <OutcomeCells o={s.pass} />
            </tr>
            <tr className="is-total">
              <td>Under {scoreLine} (the sheet would pass)</td>
              <OutcomeCells o={s.fail} />
            </tr>
          </tbody>
        </table>
      </div>

      <h2 className="bs-bt-h">Did the sweet spot beat the rest of its line?</h2>
      <div className="bs-tw">
        <table>
          <thead>
            <tr>
              <th />
              {OUTCOME_HEAD}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Sweet spots</td>
              <OutcomeCells o={s.sweetSpot} />
            </tr>
            <tr>
              <td>Other scored rows of the same lines</td>
              <OutcomeCells o={s.sameLineOthers} />
            </tr>
          </tbody>
        </table>
      </div>

      <h2 className="bs-bt-h">How close were the numbers?</h2>
      <dl className="bs-facts bs-bt-facts">
        <dt>Gross</dt>
        <dd>
          Over {s.gross.rows} rows with {MIN_LATER_SALES}+ later sales, the row&apos;s average
          gross after the date was {money(s.gross.medianMiss)} off from before it (the
          middle row), and within $1,000 for {pct(s.gross.within1000Pct)} of rows.
        </dd>
        <dt>Pay up to</dt>
        <dd>
          Of {s.payUpTo.sales} later sales, {pct(s.payUpTo.underPct)} cost at or under the
          row&apos;s pay up to. Those made {money(s.payUpTo.under.avgFront)} front gross on
          average ({s.payUpTo.under.sales} cars); the ones that cost more made{" "}
          {money(s.payUpTo.over.avgFront)} ({s.payUpTo.over.sales} cars). A car&apos;s cost was
          typically {money(s.payUpTo.medianMiss)} from the line.
        </dd>
      </dl>
    </>
  );
}

/** Staff only: replays the Buy Sheet on past dates and checks what happened next. */
export default async function BuySheetBacktestPage({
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

  if (!profile || !isPlatformStaff(profile.role)) {
    return <p className="bs-empty">This page is for DealerACQ staff only.</p>;
  }
  const dealerGroupId = await getEffectiveDealerGroupId(profile);
  if (!dealerGroupId) return <SelectAutoGroupEmptyState />;

  const stores = await getAccessibleStores(supabase, profile);
  const today = getCentralDateString();
  const cutoffs = backtestCutoffs(today, MONTHS);
  const from = addDays(cutoffs[0]!, -HISTORY_DAYS);
  const [{ deals }, settings] = await Promise.all([
    loadPreOwnedDeals(
      supabase,
      stores.map((s) => s.id),
      from,
      today
    ),
    loadScoreSettings(
      supabase,
      dealerGroupId,
      stores.map((s) => s.id)
    ),
  ]);
  const settingsFor = (id: string) => settings.byStore[id] ?? groupDefaultForStore(settings.group);

  const results = stores
    .map((s) => {
      const own = deals.filter((d) => d.store_id === s.id);
      const rows = backtestStore(own, cutoffs, settingsFor(s.id));
      return { store: s, rows, summary: summarize(rows) };
    })
    .filter((r) => r.rows.length > 0);

  const shortNames = storeShortNames(stores.map((s) => s.name));
  const storeCardLabel = (name: string) => shortNames.get(name.trim()) ?? name;

  const all = results.flatMap((r) => r.rows);
  const requested = typeof searchParams.store === "string" ? searchParams.store : "all";
  const picked = results.find((r) => r.store.id === requested) ?? null;
  const shown = picked ? picked.summary : summarize(all);
  const line = picked ? settingsFor(picked.store.id).scoreLine : 70;

  const topRows = (picked ? picked.rows : all)
    .filter((r) => r.pass && r.later.length >= MIN_LATER_SALES)
    .sort((a, b) => b.score - a.score || b.later.length - a.later.length)
    .slice(0, 25);

  return (
    <div className="pc-command bs">
      <header className="pc-head bs-head">
        <div className="min-w-0">
          <p className="pc-kicker">Acquire</p>
          <h1 className="pc-title">Buy Sheet backtest</h1>
          <p className="pc-meta">
            {picked ? storeCardLabel(picked.store.name) : "All stores"} ·{" "}
            <Link className="bs-link" href="/app/acquire/buy-sheet">
              ← Buy Sheet
            </Link>
          </p>
          <p className="bs-sub">
            The Buy Sheet rebuilt on the 1st of {cutoffs.length} past months (
            {cutoffs[0]} to {cutoffs[cutoffs.length - 1]}) from only the sales before each
            date, then what each row actually sold in the next {HORIZON_DAYS} days. Staff
            only. It checks scores and pay up to, not buy counts.
          </p>
        </div>
        {results.length > 0 ? (
          <BacktestStoreFilter
            stores={results.map((r) => ({ id: r.store.id, name: r.store.name }))}
            value={picked ? picked.store.id : "all"}
          />
        ) : null}
      </header>

      {results.length === 0 ? (
        <p className="bs-empty">Not enough sales history to backtest.</p>
      ) : (
        <>
          {!picked ? (
            <>
              <h2 className="bs-bt-h">By store</h2>
              <div className="bs-tw">
                <table>
                  <thead>
                    <tr>
                      <th>Store</th>
                      <th className="num">Rows scored</th>
                      <th className="num">Buy rows: gross</th>
                      <th className="num">Pass rows: gross</th>
                      <th className="num">Buy rows: days</th>
                      <th className="num">Pass rows: days</th>
                      <th className="num">Buy rows: sold per row</th>
                      <th className="num">Pass rows: sold per row</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r) => (
                      <tr key={r.store.id}>
                        <td>{r.store.name}</td>
                        <td className="num">{r.rows.length}</td>
                        <td className="num">{money(r.summary.pass.avgTotal)}</td>
                        <td className="num">{money(r.summary.fail.avgTotal)}</td>
                        <td className="num">{days(r.summary.pass.avgAge)}</td>
                        <td className="num">{days(r.summary.fail.avgAge)}</td>
                        <td className="num">
                          {r.summary.pass.salesPerRow?.toFixed(1) ?? "—"}
                        </td>
                        <td className="num">
                          {r.summary.fail.salesPerRow?.toFixed(1) ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          <Summary s={shown} scoreLine={line} />

          <h2 className="bs-bt-h">Top-scored rows and what they did next</h2>
          <div className="bs-tw">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  {picked ? null : <th>Store</th>}
                  <th>Car and row</th>
                  <th className="num">Score</th>
                  <th className="num">Gross before</th>
                  <th className="num">Gross after</th>
                  <th className="num">Days before</th>
                  <th className="num">Days after</th>
                  <th className="num">Sold after</th>
                </tr>
              </thead>
              <tbody>
                {topRows.map((r, i) => {
                  const after = r.later;
                  const avg = (xs: (number | null)[]) => {
                    const v = xs.filter((x): x is number => x != null);
                    return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null;
                  };
                  const storeName = picked
                    ? null
                    : results.find((x) => x.rows.includes(r))?.store.name ?? "";
                  return (
                    <tr key={`${r.cutoff}-${r.lineKey}-${i}`}>
                      <td>{r.cutoff}</td>
                      {picked ? null : <td>{storeName ? storeCardLabel(storeName) : ""}</td>}
                      <td>
                        {r.name}, {rowLabel(r)}
                      </td>
                      <td className="num">{r.score}</td>
                      <td className="num">{money(r.predicted.avgTotal)}</td>
                      <td className="num">{money(avg(after.map((s) => s.total)))}</td>
                      <td className="num">{days(r.predicted.avgAge)}</td>
                      <td className="num">{days(avg(after.map((s) => s.age)))}</td>
                      <td className="num">{after.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="bs-foot">
            Each store is scored with its own current score settings. Rows too thin to score
            on a date are left out. Most cars sold right after a date were bought before it,
            so this shows whether the rows the sheet liked kept making money.
          </p>
        </>
      )}
    </div>
  );
}
