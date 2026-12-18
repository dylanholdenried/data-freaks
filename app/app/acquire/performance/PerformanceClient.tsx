"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { AcqPurchase } from "@/lib/acquire/types";
import Link from "next/link";
import { storesQueryString } from "@/lib/acquire/store-labels";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { shortStoreName } from "@/lib/store-names";
import RangeFilters from "@/app/app/profit-center/RangeFilters";
import {
  ACQUIRE_PERF_TABS,
  acquireModelCohortHref,
  buildOverview,
  filterSoldInRange,
  makeModelFromBuyBoxRow,
  parseAcquirePerfTab,
  rollupByModel,
  rollupBySourceTree,
  toBuyBoxRollupRow,
  type AcquirePerfTabId,
} from "@/lib/acquire/performance-analytics";
import {
  resolveDateRange,
  type DatePreset,
  type DateRange,
} from "@/lib/profit-center/dateRange";
import { scoreBuyBox } from "@/lib/profit-center/buyBox";
import {
  settingsForStores,
  type ScoreSettingsBundle,
} from "@/lib/score-settings/settings";
import { fmt$ } from "@/app/app/profit-center/format";
import OverviewTab from "./tabs/OverviewTab";
import BuyBoxTab from "./tabs/BuyBoxTab";
import SourcesTab from "./tabs/SourcesTab";
import PurchasesTab from "./tabs/PurchasesTab";
import ImpactTab from "./tabs/ImpactTab";
import type { ImpactData } from "./tabs/ImpactTab";

function buildHref(opts: {
  storeIds: string[];
  allIds: string[];
  preset: DatePreset;
  tab: AcquirePerfTabId;
}): string {
  const parts: string[] = [];
  const storesQs = storesQueryString(opts.storeIds, opts.allIds);
  if (storesQs) parts.push(storesQs);
  if (opts.preset !== "mtd") parts.push(`preset=${opts.preset}`);
  if (opts.tab !== "overview") parts.push(`tab=${opts.tab}`);
  return parts.length
    ? `/app/acquire/performance?${parts.join("&")}`
    : "/app/acquire/performance";
}

export default function PerformanceClient({
  stores,
  initialStoreIds,
  purchases,
  impact,
  buyers,
  scoreSettings,
  initialPreset,
  initialTab,
}: {
  stores: { id: string; name: string }[];
  initialStoreIds: string[];
  purchases: AcqPurchase[];
  /** Pre-Owned deals for the Impact tab; loaded only when that tab is open. */
  impact: ImpactData | null;
  buyers: { id: string; name: string }[];
  scoreSettings: ScoreSettingsBundle;
  initialPreset: DatePreset;
  initialTab: AcquirePerfTabId;
}) {
  const router = useRouter();
  const allIds = stores.map((s) => s.id);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>(
    initialStoreIds.length ? initialStoreIds : allIds
  );
  const [preset, setPreset] = useState<DatePreset>(initialPreset);
  const [tab, setTab] = useState<AcquirePerfTabId>(
    parseAcquirePerfTab(initialTab)
  );
  const buyBoxSettings = useMemo(
    () => settingsForStores(scoreSettings, selectedStoreIds),
    [scoreSettings, selectedStoreIds]
  );
  // Set by hand on the Buy-Box tab. Until then it follows the settings for the stores shown.
  const [minVolumeOverride, setMinVolume] = useState<number | null>(null);
  const minVolume = minVolumeOverride ?? buyBoxSettings.minVolume;

  const range: DateRange = useMemo(() => resolveDateRange(preset), [preset]);

  const storeScoped = useMemo(() => {
    const allowed = new Set(selectedStoreIds);
    return purchases.filter(
      (p) => p.store_id == null || allowed.has(p.store_id)
    );
  }, [purchases, selectedStoreIds]);

  const soldInRange = useMemo(
    () => filterSoldInRange(storeScoped, range),
    [storeScoped, range]
  );

  const overview = useMemo(() => buildOverview(soldInRange), [soldInRange]);
  const modelRows = useMemo(() => rollupByModel(soldInRange), [soldInRange]);
  const sourceRows = useMemo(
    () => rollupBySourceTree(soldInRange),
    [soldInRange]
  );

  const buyBox = useMemo(() => {
    const rollups = modelRows.map(toBuyBoxRollupRow);
    return scoreBuyBox(rollups, { ...buyBoxSettings, minVolume });
  }, [modelRows, buyBoxSettings, minVolume]);

  function modelHrefFromRow(row: { key: string; label: string }) {
    const { make, model } = makeModelFromBuyBoxRow(row, modelRows);
    return acquireModelCohortHref(make, model, {
      preset,
      storeIds: selectedStoreIds,
      allStoreIds: allIds,
    });
  }

  const retailTotal = overview.retail.total;

  function navigate(next: {
    storeIds?: string[];
    preset?: DatePreset;
    tab?: AcquirePerfTabId;
  }) {
    const href = buildHref({
      storeIds: next.storeIds ?? selectedStoreIds,
      allIds,
      preset: next.preset ?? preset,
      tab: next.tab ?? tab,
    });
    const nextTab = next.tab ?? tab;
    if (nextTab === "impact" && impact == null) {
      // Impact data is loaded on the server only when that tab is asked for.
      router.replace(href);
      return;
    }
    // Everything else is already on the page: update the shareable URL without
    // a server round trip (which flashes the loading screen and hides the tabs).
    window.history.replaceState(window.history.state, "", href);
  }

  function onStoresChange(next: string[]) {
    setSelectedStoreIds(next);
    navigate({ storeIds: next });
  }


  function onPresetChange(next: DatePreset) {
    setPreset(next);
    navigate({ preset: next });
  }

  function onTabChange(next: AcquirePerfTabId) {
    setTab(next);
    navigate({ tab: next });
  }

  const allStoresSelected =
    selectedStoreIds.length === allIds.length && allIds.length > 0;
  const storeContext = allStoresSelected
    ? stores.length > 1
      ? "All stores"
      : (stores[0]?.name ?? "")
    : selectedStoreIds.length === 1
      ? shortStoreName(
          stores.find((s) => s.id === selectedStoreIds[0])?.name ?? "",
          stores.map((s) => s.name)
        )
      : `${selectedStoreIds.length} stores`;

  return (
    <div className={cn("pc-command space-y-4")}>
      <header className="pc-head">
        <div className="min-w-0">
          <p className="pc-kicker">Acquire</p>
          <h1 className="pc-title">Performance</h1>
          <p className="pc-meta">
            {storeContext ? `${storeContext} · ` : ""}
            {tab === "impact"
              ? "Pre-Owned department, before vs since the first DealerACQ purchase · date preset ignored"
              : tab === "purchases"
              ? "All-time purchase rows · date preset ignored"
              : range.from === "2000-01-01"
                ? "All time"
                : `${range.from} → ${range.to}`}
            {tab === "impact" ? null : tab !== "purchases" ? (
              <>
                {" · "}
                {soldInRange.length.toLocaleString()} sold
                {" · "}
                <span className="whitespace-nowrap">
                  {fmt$(retailTotal)} retail total gross
                </span>
              </>
            ) : (
              <>
                {" · "}
                {storeScoped.length.toLocaleString()} purchase
                {storeScoped.length === 1 ? "" : "s"}
              </>
            )}
          </p>
          <p className="pc-meta" hidden={tab === "impact"}>
            Purchase-card economics only. Retail averages exclude wholesale;
            wholesale is broken out separately.
          </p>
          <p className="pc-meta flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/app/buy-box" className="pc-link">
              Open Buy-Box →
            </Link>
            <Link href="/app/acquire/purchases" className="pc-link">
              Open Purchases →
            </Link>
          </p>
        </div>
        {stores.length > 0 ? (
          <StoreFilter
            mode="multi"
            ariaLabel="Stores"
            stores={stores}
            selectedIds={allStoresSelected ? [] : selectedStoreIds}
            onChangeIds={(ids) => onStoresChange(ids.length ? ids : allIds)}
          />
        ) : null}
      </header>

      <RangeFilters
        preset={preset}
        onPresetChange={onPresetChange}
        hideDate={tab === "impact"}
      />

      <div className="pc-tabs" role="tablist">
        {ACQUIRE_PERF_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTabChange(t.id)}
            className={cn("pc-tab", tab === t.id && "is-active")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <OverviewTab
          overview={overview}
          buyBox={buyBox}
          minVolume={minVolume}
          purchases={storeScoped}
          onOpenBuyBox={() => onTabChange("buy-box")}
          onOpenSources={() => onTabChange("sources")}
        />
      ) : null}
      {tab === "buy-box" ? (
        <BuyBoxTab
          buyBox={buyBox}
          groupDefaultMin={buyBoxSettings.minVolume}
          minVolume={minVolume}
          onMinVolumeChange={setMinVolume}
          settings={{ ...buyBoxSettings, minVolume }}
          modelHrefFromRow={modelHrefFromRow}
        />
      ) : null}
      {tab === "sources" ? <SourcesTab rows={sourceRows} /> : null}
      {tab === "impact" ? (
        <ImpactTab
          data={impact}
          purchases={storeScoped}
          stores={stores.filter((s) => selectedStoreIds.includes(s.id))}
        />
      ) : null}
      {tab === "purchases" ? (
        <PurchasesTab
          purchases={storeScoped}
          stores={stores}
          buyers={buyers}
        />
      ) : null}
    </div>
  );
}
