"use client";

/**
 * Demo copy of the live Profit Center (app/app/profit-center/ProfitCenterClient.tsx)
 * on the ACQ Auto Group sample data. It reuses the live page's own panels: the
 * RangeFilters panel and every tab component, so the tabs look and work the same.
 *
 * Differences from the live page:
 * - The date range filters the sample deals in the browser (the live page loads
 *   each range from the database). "Today" is the frozen demo date.
 * - Score settings use the group default; changing and saving them needs an account.
 * - Drill-down links (cohorts, model pages, store compare, Buy-Box page) open pages
 *   that need an account, so a click shows a note instead of leaving the demo.
 */

import { useMemo, useState, type MouseEvent } from "react";
import {
  aggregateByDimension,
  aggregateFinanceDepartments,
  buildTradesByDeal,
  filterDeals,
  type Dimension,
  type ProfitDeal,
  type ProfitDealSalesperson,
  type ProfitFilters,
  type ProfitTrade,
  type RollupRow,
} from "@/lib/profit-center/aggregate";
import { resolveDateRange, type DatePreset } from "@/lib/profit-center/dateRange";
import { DEFAULT_BUY_BOX_SETTINGS, scoreBuyBox } from "@/lib/profit-center/buyBox";
import {
  compareHref,
  modelCohortHref,
  PROFIT_CENTER_TABS,
  splitMakeModel,
  type ProfitCenterTabId,
} from "@/lib/profit-center/cohort";
import { sameMake, uniquePreservingPreferredCasing } from "@/lib/profit-center/vehicleIdentity";
import { cn } from "@/lib/utils";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { shortStoreName } from "@/lib/store-names";
import { demoNow, type DemoFixture } from "@/lib/demo/acq-auto-group";
import { fmt$ } from "@/app/app/profit-center/format";
import RangeFilters from "@/app/app/profit-center/RangeFilters";
import OverviewTab from "@/app/app/profit-center/tabs/OverviewTab";
import BuyBoxTab from "@/app/app/profit-center/tabs/BuyBoxTab";
import AcquisitionTab from "@/app/app/profit-center/tabs/AcquisitionTab";
import DepartmentPerformanceTab from "@/app/app/profit-center/tabs/DepartmentPerformanceTab";
import StockingTab from "@/app/app/profit-center/tabs/StockingTab";
import DealTableTab from "@/app/app/profit-center/tabs/DealTableTab";

type SortKey = keyof RollupRow;

const EMPTY_FILTERS: ProfitFilters = {
  storeId: "all",
  departmentName: "all",
  make: "all",
  model: "all",
  year: "all",
  priceBandId: "all",
  acquisition: "all",
  bodyStyle: "all",
  truckClass: "all",
  salespersonId: "all",
  financeType: "all",
};

/** The live page's default range. */
const DEFAULT_PRESET: DatePreset = "mtd";

export function DemoProfitCenter({ fixture }: { fixture: DemoFixture }) {
  const { stores, departments, salespeople, groupName } = fixture;

  // Every closed deal in the shape Profit Center loads (closed deals only, as live).
  const allDeals = useMemo<ProfitDeal[]>(
    () =>
      fixture.deals
        .filter((d) => d.status === "closed")
        .map((d) => ({
          id: d.id,
          sale_date: d.sale_date,
          store_id: d.store_id,
          department_id: d.department_id,
          vehicle_year: d.vehicle_year,
          vehicle_make: d.vehicle_make,
          vehicle_model: d.vehicle_model,
          trim: null,
          stock_number: d.stock_number,
          body_style: d.body_style,
          acquisition_source: d.acquisition_source,
          // Stored lower case in the live app.
          finance_type: d.finance_type.toLowerCase(),
          front_profit: d.front_profit,
          back_profit: d.back_profit,
          sale_price: d.sale_price,
          list_price: d.list_price,
          list_price_na: d.list_price_na,
          age: d.age,
          odometer: d.odometer,
        })),
    [fixture.deals]
  );
  const allTrades = useMemo<ProfitTrade[]>(
    () =>
      fixture.deals
        .filter((d) => d.status === "closed" && d.has_trade)
        .map((d) => ({ deal_id: d.id, acv: d.trade_acv, allowance: d.trade_allowance })),
    [fixture.deals]
  );

  const [tab, setTab] = useState<ProfitCenterTabId>("overview");
  const [dimension, setDimension] = useState<Dimension>("make");
  const [sortKey, setSortKey] = useState<SortKey>("volume");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [filters, setFilters] = useState<ProfitFilters>(EMPTY_FILTERS);
  const [preset, setPreset] = useState<DatePreset>(DEFAULT_PRESET);
  const [drillNote, setDrillNote] = useState<string | null>(null);

  const buyBoxSettings = DEFAULT_BUY_BOX_SETTINGS;
  // Set by hand on the Buy-Box tab. Until then it follows the settings.
  const [minVolumeOverride, setBuyBoxMinVolume] = useState<number | null>(null);
  const buyBoxMinVolume = minVolumeOverride ?? buyBoxSettings.minVolume;

  // The date range really filters the deals, the way the live page's loads do.
  const range = useMemo(() => resolveDateRange(preset, { now: demoNow() }), [preset]);
  const { deals, trades, dealSalespeople } = useMemo(() => {
    const inRange = allDeals.filter((d) => d.sale_date >= range.from && d.sale_date <= range.to);
    const ids = new Set(inRange.map((d) => d.id));
    return {
      deals: inRange,
      trades: allTrades.filter((t) => ids.has(t.deal_id)),
      dealSalespeople: fixture.dealSalespeople.filter((a) =>
        ids.has(a.deal_id)
      ) as ProfitDealSalesperson[],
    };
  }, [allDeals, allTrades, fixture.dealSalespeople, range]);

  const tradesByDeal = useMemo(() => buildTradesByDeal(trades), [trades]);
  const salespersonNames = useMemo(
    () => new Map(salespeople.map((s) => [s.id, s.name])),
    [salespeople]
  );
  const departmentNames = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments]
  );

  const filtered = useMemo(
    () => filterDeals(deals, filters, { tradesByDeal, dealSalespeople, departmentNames }),
    [deals, filters, tradesByDeal, dealSalespeople, departmentNames]
  );

  /** Finance scoreboard ignores financeType filter so all books stay visible. */
  const filteredForFinance = useMemo(
    () =>
      filterDeals(
        deals,
        { ...filters, financeType: "all" },
        { tradesByDeal, dealSalespeople, departmentNames }
      ),
    [deals, filters, tradesByDeal, dealSalespeople, departmentNames]
  );

  const ctx = useMemo(
    () => ({ deals: filtered, tradesByDeal, dealSalespeople, salespersonNames, departmentNames }),
    [filtered, tradesByDeal, dealSalespeople, salespersonNames, departmentNames]
  );
  const financeCtx = useMemo(
    () => ({
      deals: filteredForFinance,
      tradesByDeal,
      dealSalespeople,
      salespersonNames,
      departmentNames,
    }),
    [filteredForFinance, tradesByDeal, dealSalespeople, salespersonNames, departmentNames]
  );

  const { rows, total } = useMemo(() => aggregateByDimension(dimension, ctx), [dimension, ctx]);

  const modelRows = useMemo(() => {
    if (dimension === "model") return rows;
    return aggregateByDimension("model", ctx).rows;
  }, [dimension, rows, ctx]);

  const overviewBuyBox = useMemo(
    () => scoreBuyBox(modelRows, buyBoxSettings),
    [modelRows, buyBoxSettings]
  );
  const tabBuyBoxSettings = useMemo(
    () => ({ ...buyBoxSettings, minVolume: buyBoxMinVolume }),
    [buyBoxSettings, buyBoxMinVolume]
  );
  const tabBuyBox = useMemo(
    () => scoreBuyBox(modelRows, tabBuyBoxSettings),
    [modelRows, tabBuyBoxSettings]
  );

  const acquisitionRows = useMemo(() => aggregateByDimension("acquisition", ctx).rows, [ctx]);
  const priceRows = useMemo(() => aggregateByDimension("price", ctx).rows, [ctx]);
  const odometerRows = useMemo(() => aggregateByDimension("odometer", ctx).rows, [ctx]);
  const yearRows = useMemo(() => aggregateByDimension("year", ctx).rows, [ctx]);
  const priceBox = useMemo(() => scoreBuyBox(priceRows, buyBoxSettings), [priceRows, buyBoxSettings]);
  const odometerBox = useMemo(
    () => scoreBuyBox(odometerRows, buyBoxSettings),
    [odometerRows, buyBoxSettings]
  );
  const yearBox = useMemo(() => scoreBuyBox(yearRows, buyBoxSettings), [yearRows, buyBoxSettings]);

  const financeDept = useMemo(() => aggregateFinanceDepartments(financeCtx), [financeCtx]);

  const cohortCtx = useMemo(
    () => ({ preset, storeId: filters.storeId, departmentName: filters.departmentName }),
    [preset, filters.storeId, filters.departmentName]
  );

  function modelHrefFromLabel(label: string) {
    const { make, model } = splitMakeModel(label, deals);
    return modelCohortHref(make, model, cohortCtx);
  }

  const makeRows = useMemo(() => {
    if (dimension === "make") return rows;
    return aggregateByDimension("make", ctx).rows;
  }, [dimension, rows, ctx]);

  const sortedRows = useMemo(() => {
    if ((dimension === "price" || dimension === "odometer") && sortKey === "label") {
      return sortDir === "asc" ? [...rows] : [...rows].reverse();
    }
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "string" && typeof bv === "string") {
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const an = typeof av === "number" ? av : av == null ? -Infinity : Number(av);
      const bn = typeof bv === "number" ? bv : bv == null ? -Infinity : Number(bv);
      return sortDir === "asc" ? an - bn : bn - an;
    });
    return copy;
  }, [rows, sortKey, sortDir, dimension]);

  const deptOptions = useMemo(() => {
    const scoped =
      filters.storeId === "all"
        ? departments
        : departments.filter((d) => d.store_id === filters.storeId);
    return [...new Set(scoped.map((d) => d.name))].sort((a, b) => a.localeCompare(b));
  }, [departments, filters.storeId]);

  const filterOptions = useMemo(() => {
    const makes = uniquePreservingPreferredCasing(deals.map((d) => d.vehicle_make));
    const models = uniquePreservingPreferredCasing(
      deals
        .filter((d) => filters.make === "all" || sameMake(d.vehicle_make, filters.make))
        .map((d) => d.vehicle_model)
    );
    const years = [...new Set(deals.map((d) => String(d.vehicle_year)))].sort(
      (a, b) => Number(b) - Number(a)
    );
    const acquisitions = [
      ...new Set(deals.map((d) => d.acquisition_source?.trim() || "(Unknown)")),
    ].sort();
    const bodyStyles = [...new Set(deals.map((d) => d.body_style?.trim() || "(Unknown)"))].sort();
    return { makes, models, years, acquisitions, bodyStyles };
  }, [deals, filters.make]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "label" ? "asc" : "desc");
    }
  }

  function onDimensionChange(d: Dimension) {
    setDimension(d);
    if (d === "odometer" || d === "price") {
      setSortKey("label");
      setSortDir("asc");
    } else {
      setSortKey("volume");
      setSortDir("desc");
    }
  }

  /** Links into signed-in pages: show a note instead of leaving the demo. */
  function onClickCapture(e: MouseEvent<HTMLDivElement>) {
    const link = (e.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href") ?? "";
    if (!link || !href.startsWith("/app")) return;
    e.preventDefault();
    setDrillNote(link.textContent?.trim() || "That view");
  }

  const selectedStore =
    filters.storeId === "all" ? null : stores.find((s) => s.id === filters.storeId) ?? null;
  const storeContext = selectedStore
    ? shortStoreName(
        selectedStore.name,
        stores.map((s) => s.name)
      )
    : stores.length > 1
      ? "All stores"
      : (stores[0]?.name ?? groupName);

  const ages = filtered
    .map((d) => d.age)
    .filter((a): a is number => a != null && Number.isFinite(a));
  const avgTurn = ages.length === 0 ? null : ages.reduce((s, a) => s + a, 0) / ages.length;
  const tradeDealCount = filtered.filter((d) => (tradesByDeal.get(d.id) ?? []).length > 0).length;
  const tradePct = filtered.length === 0 ? null : (tradeDealCount / filtered.length) * 100;

  return (
    <div className={cn("pc-command space-y-4")} onClickCapture={onClickCapture}>
      <header className="pc-head">
        <div className="min-w-0">
          <p className="pc-kicker">Analyze</p>
          <h1 className="pc-title">Profit Center</h1>
          <p className="pc-meta">
            {storeContext ? `${storeContext} · ` : ""}
            {range.from === "2000-01-01" ? "All time" : `${range.from} → ${range.to}`}
            {" · "}
            {filtered.length.toLocaleString()} closed deal
            {filtered.length === 1 ? "" : "s"}
            {" · "}
            <span className="whitespace-nowrap">{fmt$(total.total)} total gross</span>
            {filtered.length !== deals.length
              ? ` · filtered from ${deals.length.toLocaleString()}`
              : ""}
          </p>
          <p className="pc-meta flex flex-wrap gap-x-4 gap-y-1">
            {stores.length > 1 && (
              <a
                href={compareHref({
                  type: "store",
                  a: stores[0]!.id,
                  b: stores[1]!.id,
                  preset,
                  departmentName: filters.departmentName,
                })}
                className="pc-link"
              >
                Compare stores side-by-side
              </a>
            )}
            <a href="/app/buy-box" className="pc-link">
              Open Buy-Box →
            </a>
          </p>
        </div>
        {stores.length > 0 && (
          <StoreFilter
            stores={stores}
            value={filters.storeId}
            onChange={(id) => setFilters((f) => ({ ...f, storeId: id, departmentName: "all" }))}
          />
        )}
      </header>

      {drillNote ? (
        <div
          role="status"
          className="pc-panel flex flex-wrap items-center justify-between gap-3 border-[color-mix(in_srgb,var(--da-amber)_45%,transparent)]"
        >
          <p className="min-w-0 text-[13px] text-[var(--da-text)]">
            <b>{drillNote}</b> opens a drill-down page in the full app. Start free to explore
            your own deals that way.
          </p>
          <div className="flex items-center gap-2">
            <a href="/signup" className="pc-pill is-active">
              Start for Free
            </a>
            <button type="button" className="pc-pill" onClick={() => setDrillNote(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      <RangeFilters
        preset={preset}
        onPresetChange={(p) => setPreset(p)}
        departments={{
          options: deptOptions,
          value: filters.departmentName,
          onChange: (name) => setFilters((f) => ({ ...f, departmentName: name })),
        }}
      />

      <div className="pc-tabs" role="tablist" aria-label="Profit Center views">
        {PROFIT_CENTER_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn("pc-tab", tab === t.id && "is-active")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="min-w-0">
        {tab === "overview" ? (
          <OverviewTab
            total={total}
            filteredCount={filtered.length}
            avgTurn={avgTurn}
            tradePct={tradePct}
            buyBox={overviewBuyBox}
            minVolume={buyBoxSettings.minVolume}
            makeRows={makeRows}
            onOpenTab={setTab}
          />
        ) : null}

        {tab === "buy-box" ? (
          <BuyBoxTab
            buyBox={tabBuyBox}
            groupDefaultMin={buyBoxSettings.minVolume}
            minVolume={buyBoxMinVolume}
            onMinVolumeChange={setBuyBoxMinVolume}
            settings={tabBuyBoxSettings}
            settingsButton={
              <span className="pc-muted" style={{ fontSize: 12 }}>
                Score settings: group default. Each store can tune its own in the full app.
              </span>
            }
            settingsPanel={null}
            modelHrefFromLabel={modelHrefFromLabel}
            cohortCtx={cohortCtx}
          />
        ) : null}

        {tab === "acquisition" ? (
          <AcquisitionTab rows={acquisitionRows} cohortCtx={cohortCtx} />
        ) : null}

        {tab === "department" ? (
          <DepartmentPerformanceTab
            rows={financeDept.rows}
            overall={financeDept.overall}
            outsideCount={financeDept.outsideCount}
            typedVolume={financeDept.typedVolume}
            cohortCtx={cohortCtx}
          />
        ) : null}

        {tab === "stocking" ? (
          <StockingTab
            priceBox={priceBox}
            odometerBox={odometerBox}
            yearBox={yearBox}
            cohortCtx={cohortCtx}
          />
        ) : null}

        {tab === "deals" ? (
          <DealTableTab
            filters={filters}
            setFilters={setFilters}
            emptyFilters={{
              ...EMPTY_FILTERS,
              storeId: filters.storeId,
              departmentName: filters.departmentName,
            }}
            filterOptions={filterOptions}
            salespeople={salespeople}
            dimension={dimension}
            sortKey={sortKey}
            sortDir={sortDir}
            toggleSort={toggleSort}
            onDimensionChange={onDimensionChange}
            sortedRows={sortedRows}
            total={total}
            filteredCount={filtered.length}
            dealsCount={deals.length}
          />
        ) : null}
      </div>
    </div>
  );
}
