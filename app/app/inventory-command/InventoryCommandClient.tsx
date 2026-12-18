"use client";

import { useMemo, useState } from "react";
import {
  daysUntilFirstOfNextMonth,
  hotAgeThreshold,
  isHotUnit,
  nonWholesaleUnits,
  wholesaleUnits,
} from "@/lib/inventory-command/compute";
import { collectDhUnitsForStore } from "@/lib/inventory-command/dh-purchases";
import type { DhPurchaseOverlay } from "@/lib/inventory-command/dh-purchases";
import { fmtMoneyCompact, fmtNum } from "@/lib/inventory-command/format";
import { formatExportDate, IC } from "@/lib/inventory-command/midmo";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { manualTagMap, resolveAcqSource } from "@/lib/inventory-command/acq-source";
import type { InventoryCommandTab } from "@/lib/inventory-command/types";
import type { InvDailyMetrics, InvUnitDetailRow } from "@/lib/inventory-command/types";
import type { InvMovement, InvPriceAction } from "@/lib/inventory-command/types";
import OverviewTab from "./tabs/OverviewTab";
import InventoryTab, { type InventoryTabData } from "./tabs/InventoryTab";
import DhPurchasesTab from "./tabs/DhPurchasesTab";
import TrendsTab from "./tabs/TrendsTab";
import HotListTab from "./tabs/HotListTab";
import PhotosTab from "./tabs/PhotosTab";
import PricingTab from "./tabs/PricingTab";
import DemandTab from "./tabs/DemandTab";
import MixTab from "./tabs/MixTab";
import SubprimeTab from "./tabs/SubprimeTab";
import WholesaleTab from "./tabs/WholesaleTab";
import WriteDown2026Tab from "./tabs/WriteDown2026Tab";
import { IcEmpty, IcFooterNote, IcRoot } from "./ui/primitives";
import {
  isJimButlerStore,
  type WriteDownDeal,
  type WriteDownListItem,
} from "@/lib/inventory-command/write-down";

export type StoreOption = { id: string; name: string };

export type InventoryCommandClientProps = {
  stores: StoreOption[];
  initialStoreId: string;
  snapshotDate: string | null;
  units: InvUnitDetailRow[];
  metrics: InvDailyMetrics | null;
  metricsHistory: InvDailyMetrics[];
  movements: InvMovement[];
  priceActions: InvPriceAction[];
  latestByStore: Record<string, string | null>;
  dhPurchases?: DhPurchaseOverlay[];
  inventoryTab: InventoryTabData;
  writeDownList?: WriteDownListItem[];
  writeDownDeals?: WriteDownDeal[];
};

/** The purchases tab's name, whatever the store's source tag is called. */
const DH_TAB_LABEL = "DealerACQ Purchases";

const BASE_TABS: { id: InventoryCommandTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "inventory", label: "Inventory" },
  { id: "dh", label: DH_TAB_LABEL },
  { id: "trends", label: "Trends" },
  { id: "hot", label: "Hot List" },
  { id: "merchandising", label: "Photos" },
  { id: "pricing", label: "Pricing" },
  { id: "demand", label: "Demand" },
  { id: "mix", label: "Mix" },
  { id: "subprime", label: "Subprime" },
  { id: "wholesale", label: "Wholesale" },
];

export default function InventoryCommandClient({
  stores,
  initialStoreId,
  snapshotDate,
  units,
  metricsHistory,
  movements,
  priceActions,
  latestByStore,
  dhPurchases = [],
  inventoryTab,
  writeDownList = [],
  writeDownDeals = [],
}: InventoryCommandClientProps) {
  const [storeId, setStoreId] = useState(initialStoreId);
  const [tab, setTab] = useState<InventoryCommandTab>("overview");

  function onStoreChange(nextId: string) {
    setStoreId(nextId);
    const url = new URL(window.location.href);
    url.searchParams.set("store", nextId);
    window.location.assign(url.toString());
  }

  const storeName = stores.find((s) => s.id === storeId)?.name ?? "Store";
  const showWriteDown = isJimButlerStore(storeName);
  const tabs = useMemo(
    () =>
      showWriteDown
        ? [...BASE_TABS, { id: "write_down_2026" as const, label: "2026 Write Down" }]
        : BASE_TABS,
    [showWriteDown]
  );
  const asOf = snapshotDate ?? latestByStore[storeId] ?? null;

  /** Prime + subprime only — wholesale never mixes into command tabs. */
  const operatingUnits = useMemo(() => nonWholesaleUnits(units), [units]);
  const wholesaleOnly = useMemo(() => wholesaleUnits(units), [units]);

  const hotCount = useMemo(() => {
    if (!snapshotDate) return 0;
    return operatingUnits.filter((u) => isHotUnit(u.age, snapshotDate)).length;
  }, [operatingUnits, snapshotDate]);

  const { targets, purchase } = inventoryTab.settings;
  const dhCount = useMemo(
    () =>
      collectDhUnitsForStore(operatingUnits, storeId, storeName, purchase.stockPrefixes, dhPurchases)
        .length,
    [operatingUnits, storeId, storeName, purchase.stockPrefixes, dhPurchases]
  );

  const untaggedCount = useMemo(() => {
    const manual = manualTagMap(inventoryTab.tags);
    return operatingUnits.filter(
      (u) =>
        !resolveAcqSource(u.stk, manual, inventoryTab.sourceNames, inventoryTab.settings.purchase)
          .source
    ).length;
  }, [operatingUnits, inventoryTab.tags, inventoryTab.sourceNames, inventoryTab.settings]);

  const totalCost = useMemo(
    () => operatingUnits.reduce((s, u) => s + (u.cost || 0), 0),
    [operatingUnits]
  );

  const threshold = snapshotDate ? hotAgeThreshold(snapshotDate) : null;
  const daysToFirst = snapshotDate ? daysUntilFirstOfNextMonth(snapshotDate) : null;

  return (
    <IcRoot>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div
            style={{
              color: IC.yellow,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 1.4,
              textTransform: "uppercase",
            }}
          >
            Analyze
          </div>
          <h1 className="pc-title">
            Inventory Command
          </h1>
          <p className="mt-1 text-sm" style={{ color: IC.muted }}>
            <span style={{ color: IC.text, fontWeight: 600 }}>{storeName}</span>
            {" · "}
            {asOf
              ? `vAuto export ${formatExportDate(asOf)} · ${fmtNum(operatingUnits.length)} units · ${fmtMoneyCompact(totalCost)} at cost${
                  wholesaleOnly.length > 0
                    ? ` · ${fmtNum(wholesaleOnly.length)} wholesale`
                    : ""
                }`
              : "No snapshot yet"}
          </p>
        </div>

        <StoreFilter hideAll stores={stores} value={storeId} onChange={onStoreChange} />
      </div>

      <div
        aria-label="Inventory Command sections"
        className="-mx-5 mb-5 flex flex-nowrap gap-1.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          const label =
            t.id === "hot"
              ? `Hot List (${hotCount})`
              : t.id === "dh"
                ? `${DH_TAB_LABEL} (${dhCount})`
                : t.id === "inventory" && untaggedCount > 0
                  ? `Inventory (${untaggedCount} untagged)`
                  : t.id === "wholesale" && wholesaleOnly.length > 0
                    ? `Wholesale (${wholesaleOnly.length})`
                    : t.label;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(t.id)}
              className="shrink-0 whitespace-nowrap"
              style={{
                borderRadius: 999,
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.6,
                textTransform: "uppercase",
                cursor: "pointer",
                border: active ? "1px solid #fff" : `1px solid ${IC.border}`,
                background: active ? "#fff" : IC.panel,
                color: active ? IC.darkText : IC.text,
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="min-w-0">
        {!snapshotDate && units.length === 0 ? (
          <IcEmpty>
            No inventory snapshot for this store yet. A platform admin can upload the daily
            vAuto Merchandising export from Inventory upload.
          </IcEmpty>
        ) : (
          <>
            {tab === "overview" ? (
              <OverviewTab units={operatingUnits} snapshotDate={snapshotDate} targets={targets} />
            ) : null}
            {tab === "inventory" && snapshotDate ? (
              <InventoryTab
                units={units}
                storeId={storeId}
                storeName={storeName}
                storeCount={stores.length}
                snapshotDate={snapshotDate}
                data={inventoryTab}
              />
            ) : null}
            {tab === "dh" ? (
              <DhPurchasesTab
                units={operatingUnits}
                storeId={storeId}
                storeName={storeName}
                purchase={purchase}
                targets={targets}
                purchases={dhPurchases}
              />
            ) : null}
            {tab === "trends" ? (
              <TrendsTab
                history={metricsHistory}
                units={operatingUnits}
                movements={movements}
                priceActions={priceActions}
                snapshotDate={snapshotDate}
                targets={targets}
              />
            ) : null}
            {tab === "hot" ? (
              <HotListTab units={operatingUnits} snapshotDate={snapshotDate} targets={targets} />
            ) : null}
            {tab === "merchandising" ? (
              <PhotosTab units={operatingUnits} targets={targets} />
            ) : null}
            {tab === "pricing" ? <PricingTab units={operatingUnits} targets={targets} /> : null}
            {tab === "demand" ? <DemandTab units={operatingUnits} /> : null}
            {tab === "mix" ? <MixTab units={operatingUnits} targets={targets} /> : null}
            {tab === "subprime" ? <SubprimeTab units={operatingUnits} /> : null}
            {tab === "wholesale" ? <WholesaleTab units={units} /> : null}
            {tab === "write_down_2026" && showWriteDown ? (
              <WriteDown2026Tab
                units={units}
                snapshotDate={snapshotDate}
                list={writeDownList}
                deals={writeDownDeals}
              />
            ) : null}
          </>
        )}
      </div>

      <IcFooterNote threshold={threshold} daysToFirst={daysToFirst} />
    </IcRoot>
  );
}
