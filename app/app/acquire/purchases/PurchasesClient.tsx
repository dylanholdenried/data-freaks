"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IcKpi,
  IcPanel,
  IcRoot,
  icDisplay,
  icSans,
} from "@/app/app/inventory-command/ui/primitives";
import { IC } from "@/lib/inventory-command/midmo";
import {
  ACQ_ACTIVE_STAGES,
  ACQ_COMPLETED_STAGES,
  ACQ_STAGE_LABELS,
  ACQ_STAGES,
  isActiveStage,
  type AcqBuyer,
  type AcqPurchase,
  type AcqPurchaseStage,
} from "@/lib/acquire/types";
import {
  allInCost,
  effectiveGross,
  formatMoney,
  headerAgeDays,
  num,
} from "@/lib/acquire/cost";
import { countAcquireActionItems, needsTransportScheduled } from "@/lib/acquire/action-items";
import { storesQueryString } from "@/lib/acquire/store-labels";
import { computeMonthlyPurchaseSalesVolume, type InboundTransferCredit } from "@/lib/acquire/monthly-volume";
import { isMissingFromInventoryExport } from "@/lib/acquire/sync-inventory";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { shortStoreName, storeShortNames } from "@/lib/store-names";
import PurchaseCard, { type CardOriginRect } from "./PurchaseCard";
import PurchaseFlipOverlay from "./PurchaseFlipOverlay";
import AddPurchaseModal from "./AddPurchaseModal";
import BulkUploadModal from "./BulkUploadModal";
import PurchasesVolumeChart from "./PurchasesVolumeChart";
import SourceScorecard from "./SourceScorecard";
import {
  matchesScorecardFilter,
  type ScorecardFilter,
} from "@/lib/acquire/source-scorecard";
import type { VehicleCatalogMake, VehicleCatalogModel } from "./AcquireVehicleFields";
import { Search, X } from "lucide-react";

export default function PurchasesClient({
  stores,
  buyers,
  vehicleMakes,
  vehicleModels,
  initialStoreIds,
  initialView = "cards",
  purchases,
  inboundTransferCredits,
  canEdit,
  canViewReported,
}: {
  stores: { id: string; name: string }[];
  buyers: AcqBuyer[];
  vehicleMakes: VehicleCatalogMake[];
  vehicleModels: VehicleCatalogModel[];
  initialStoreIds: string[];
  initialView?: "cards" | "sources";
  purchases: AcqPurchase[];
  inboundTransferCredits: InboundTransferCredit[];
  canEdit: boolean;
  canViewReported: boolean;
}) {
  const router = useRouter();
  const allIds = stores.map((s) => s.id);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>(
    initialStoreIds.length ? initialStoreIds : allIds
  );
  const [pill, setPill] = useState<
    | AcqPurchaseStage
    | "on_hold"
    | "needs_transport"
    | "action_items"
    | "missing_inventory"
    | "source_filter"
  >("frontline");
  const [view, setView] = useState<"cards" | "sources">(initialView);
  /** Set when a Source scorecard row or age bucket is clicked. */
  const [sourceFilter, setSourceFilter] = useState<ScorecardFilter | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flipOrigin, setFlipOrigin] = useState<CardOriginRect | null>(null);
  const [adding, setAdding] = useState(false);
  /** Existing purchase opened from the duplicate-VIN prompt; Log purchase modal stays mounted underneath. */
  const [viewingFromAdd, setViewingFromAdd] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  /** Optimistic + post-save list until server props catch up. */
  const [localPurchases, setLocalPurchases] = useState(purchases);
  const refreshAfterCloseRef = useRef(false);
  const pendingBucketRef = useRef<AcqPurchaseStage | null>(null);

  useEffect(() => {
    setLocalPurchases(purchases);
  }, [purchases]);

  const storeNameById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of stores) m[s.id] = s.name;
    return m;
  }, [stores]);
  // Short store names for cards ("Jim Butler Centralia" → "Centralia").
  const storeLabelById = useMemo(() => {
    const short = storeShortNames(stores.map((s) => s.name));
    const m: Record<string, string> = {};
    for (const s of stores) m[s.id] = short.get(s.name.trim()) ?? s.name;
    return m;
  }, [stores]);

  const storePurchases = useMemo(() => {
    const allowed = new Set(selectedStoreIds);
    // Unassigned cars stay visible until a destination store is set.
    return localPurchases.filter((p) => p.store_id == null || allowed.has(p.store_id));
  }, [localPurchases, selectedStoreIds]);

  const monthlyVolume = useMemo(
    () =>
      computeMonthlyPurchaseSalesVolume(
        localPurchases,
        selectedStoreIds,
        inboundTransferCredits
      ),
    [localPurchases, selectedStoreIds, inboundTransferCredits]
  );

  function applyPurchaseUpdate(updated: AcqPurchase, opts?: { switchBucketNow?: boolean }) {
    setLocalPurchases((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
    );
    if (opts?.switchBucketNow !== false) {
      setPill(updated.stage);
    }
  }

  function handleDetailSaved(updated: AcqPurchase) {
    // Keep current bucket until flip closes, then jump to the new stage.
    applyPurchaseUpdate(updated, { switchBucketNow: false });
    pendingBucketRef.current = updated.stage;
    refreshAfterCloseRef.current = true;
  }

  function handleOverlayClose() {
    setSelectedId(null);
    setFlipOrigin(null);
    setViewingFromAdd(false);
    if (pendingBucketRef.current) {
      setPill(pendingBucketRef.current);
      pendingBucketRef.current = null;
    }
    if (refreshAfterCloseRef.current) {
      refreshAfterCloseRef.current = false;
      router.refresh();
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = storePurchases.filter((p) => {
      // Active search spans all stages / On Hold — pill filter only applies when empty.
      if (!q) {
        if (pill === "action_items") {
          return countAcquireActionItems(p) > 0;
        }
        if (pill === "missing_inventory") {
          return isMissingFromInventoryExport(p);
        }
        if (pill === "source_filter") {
          return sourceFilter ? matchesScorecardFilter(p, sourceFilter) : false;
        }
        if (pill === "on_hold") {
          if (!p.on_hold) return false;
        } else if (pill === "needs_transport") {
          if (!needsTransportScheduled(p)) return false;
        } else if (p.stage !== pill) {
          return false;
        }
        return true;
      }

      const hay = [
        p.stock_number,
        p.vin,
        p.vehicle_year,
        p.vehicle_make,
        p.vehicle_model,
        p.vehicle_trim,
      ]
        .filter((v) => v != null && String(v).trim() !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    if (
      (pill === "action_items" ||
        pill === "frontline" ||
        pill === "missing_inventory" ||
        pill === "source_filter") &&
      !q
    ) {
      // Action items / Frontline / Missing inventory: oldest inventory age first
      return list.sort((a, b) => {
        const ageA = headerAgeDays(a) ?? -1;
        const ageB = headerAgeDays(b) ?? -1;
        return ageB - ageA;
      });
    }

    if (pill === "sold" && !q) {
      // Sold: newest sale date first
      return list.sort((a, b) =>
        String(b.sold_date ?? "").localeCompare(String(a.sold_date ?? ""))
      );
    }

    // Default: longest time in current step first
    return list.sort((a, b) => (b.days_in_step ?? -1) - (a.days_in_step ?? -1));
  }, [storePurchases, pill, query, sourceFilter]);

  const actionItemVehicleCount = useMemo(
    () => storePurchases.filter((p) => countAcquireActionItems(p) > 0).length,
    [storePurchases]
  );

  // Look up across all loaded purchases so a duplicate-VIN match outside the store filter can still open.
  const selected = selectedId
    ? localPurchases.find((p) => p.id === selectedId) ?? null
    : null;

  function viewExistingFromAdd(purchaseId: string) {
    const width = 240;
    const height = 320;
    setFlipOrigin({
      width,
      height,
      left: (window.innerWidth - width) / 2,
      top: (window.innerHeight - height) / 2,
    });
    setSelectedId(purchaseId);
    setViewingFromAdd(true);
  }

  const stageCounts = ACQ_STAGES.map((stage) => ({
    stage,
    count: storePurchases.filter((p) => p.stage === stage).length,
  }));
  const onHoldCount = storePurchases.filter((p) => p.on_hold).length;
  const needsTransportCount = storePurchases.filter((p) => needsTransportScheduled(p)).length;
  const missingFromInventoryCount = storePurchases.filter(isMissingFromInventoryExport).length;

  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const activePurchases = storePurchases.filter((p) => isActiveStage(p.stage));

  function capitalOf(p: AcqPurchase): number | null {
    const allIn = allInCost(p);
    if (allIn != null) return allIn;
    if (p.purchase_price == null) return null;
    return num(p.purchase_price);
  }

  const activeCapital = activePurchases.reduce((sum, p) => sum + (capitalOf(p) ?? 0), 0);
  const hasActiveCapital = activePurchases.some((p) => capitalOf(p) != null);

  const AGING_DAYS = 45;
  const agingCars = activePurchases.filter((p) => {
    const age = headerAgeDays(p, now);
    return age != null && age >= AGING_DAYS;
  });
  const agingCapital = agingCars.reduce((sum, p) => sum + (capitalOf(p) ?? 0), 0);

  const soldMonth = storePurchases.filter(
    (p) => p.stage === "sold" && (p.sold_date ?? "").startsWith(monthPrefix)
  );
  const monthTotalGross = soldMonth.reduce((sum, p) => {
    const g = effectiveGross(p);
    return g != null ? sum + g : sum;
  }, 0);
  const hasMonthGross = soldMonth.some((p) => effectiveGross(p) != null);

  const openActionItems = activePurchases.reduce(
    (sum, p) => sum + countAcquireActionItems(p),
    0
  );

  const onHoldCars = storePurchases.filter((p) => p.on_hold);
  const onHoldCapital = onHoldCars.reduce((sum, p) => sum + (capitalOf(p) ?? 0), 0);
  const hasOnHoldCapital = onHoldCars.some((p) => capitalOf(p) != null);

  function onStoresChange(next: string[]) {
    setSelectedStoreIds(next);
    setSelectedId(null);
    const params = new URLSearchParams(storesQueryString(next, allIds));
    if (view === "sources") params.set("view", "sources");
    const qs = params.toString();
    router.replace(qs ? `/app/acquire/purchases?${qs}` : "/app/acquire/purchases");
  }

  const defaultCreateStoreId = selectedStoreIds[0] ?? allIds[0] ?? "";

  const allStoresSelected =
    selectedStoreIds.length === allIds.length && allIds.length > 0;
  const storeContext = allStoresSelected
    ? stores.length > 1
      ? "All stores"
      : (stores[0]?.name ?? "")
    : selectedStoreIds.length === 1
      ? shortStoreName(
          storeNameById[selectedStoreIds[0]!] ?? "",
          stores.map((s) => s.name)
        )
      : `${selectedStoreIds.length} stores`;

  function changeView(next: "cards" | "sources") {
    setView(next);
    const params = new URLSearchParams(storesQueryString(selectedStoreIds, allIds));
    if (next === "sources") params.set("view", "sources");
    const qs = params.toString();
    // Update the address bar only (keeps the view on refresh / when shared);
    // switching views is client-side, so don't re-run the server page.
    window.history.replaceState(
      null,
      "",
      qs ? `/app/acquire/purchases?${qs}` : "/app/acquire/purchases"
    );
  }

  function drillIntoSource(filter: ScorecardFilter) {
    setSourceFilter(filter);
    setQuery("");
    setPill("source_filter");
    changeView("cards");
    requestAnimationFrame(() =>
      document.getElementById("acq-collection")?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  const viewToggle = (
    <div className="mb-4 inline-flex rounded-lg border p-0.5" style={{ borderColor: IC.border, background: IC.rowAlt }}>
      {(
        [
          ["cards", "Cards"],
          ["sources", "By Source"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => changeView(id)}
          className="rounded-md px-3 py-1.5 text-xs font-semibold"
          style={{
            background: view === id ? IC.blue : "transparent",
            color: view === id ? "#fff" : IC.muted,
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <IcRoot className={`${icSans.variable} ${icDisplay.variable}`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p
            className="text-[10px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: IC.muted }}
          >
            Acquire
          </p>
          <h1
            className="text-3xl font-bold tracking-tight"
            style={{
              fontFamily: "var(--ic-font-display), Barlow Condensed, sans-serif",
              color: IC.text,
            }}
          >
            Purchases
          </h1>
          {storeContext ? (
            <p className="mt-1 text-sm font-semibold" style={{ color: IC.text }}>
              {storeContext}
            </p>
          ) : null}
          <p className="mt-1 text-sm" style={{ color: IC.muted }}>
            External purchase cars — collection pipeline, separate from trades and DealerACQ Purchases.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
        {stores.length > 0 ? (
          <StoreFilter
            mode="multi"
            ariaLabel="Stores"
            stores={stores}
            selectedIds={allStoresSelected ? [] : selectedStoreIds}
            onChangeIds={(ids) => onStoresChange(ids.length ? ids : allIds)}
          />
        ) : null}
        {canEdit ? (
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="rounded-md px-3 py-2 text-xs font-semibold text-white"
              style={{ background: IC.blue }}
            >
              + Log purchase
            </button>
            <button
              type="button"
              onClick={() => setBulkUploading(true)}
              className="rounded-md border px-3 py-2 text-xs font-semibold"
              style={{ borderColor: IC.border, color: IC.text, background: IC.rowAlt }}
            >
              Bulk Upload
            </button>
          </div>
        ) : null}
        </div>
      </div>

      <IcPanel
        title="Purchases vs sales"
        note="Months with activity · unit volume + total gross by sold date"
      >
        <PurchasesVolumeChart data={monthlyVolume} />
      </IcPanel>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <IcKpi
          label="Active capital"
          value={hasActiveCapital ? formatMoney(activeCapital) : "—"}
          sub={`${activePurchases.length} active`}
        />
        <IcKpi
          label={`Aging ${AGING_DAYS}+d`}
          value={agingCars.length}
          sub={agingCars.length ? formatMoney(agingCapital) : "No aged units"}
          status={agingCars.length > 0 ? "bad" : "ok"}
        />
        <IcKpi
          label="Month total gross"
          value={hasMonthGross ? formatMoney(monthTotalGross) : "—"}
          sub={`${soldMonth.length} sold`}
          status="ok"
        />
        <div
          style={{
            background: IC.panel,
            border: `1px solid ${IC.border}`,
            borderRadius: 10,
            padding: "12px 16px",
            flex: 1,
            minWidth: 130,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                style={{
                  color: IC.muted,
                  fontSize: 11,
                  textTransform: "uppercase",
                  letterSpacing: 1,
                }}
              >
                Open action items
              </div>
              <div
                style={{
                  fontFamily: "var(--ic-font-display), 'Barlow Condensed', sans-serif",
                  fontSize: 34,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  color: openActionItems > 0 ? IC.yellow : IC.green,
                }}
              >
                {openActionItems}
              </div>
              <div style={{ color: IC.muted, fontSize: 12, marginTop: 2 }}>
                {actionItemVehicleCount} vehicle{actionItemVehicleCount === 1 ? "" : "s"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setPill("action_items");
                document.getElementById("acq-collection")?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              }}
              className="shrink-0 rounded border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide"
              style={{
                borderColor: pill === "action_items" ? IC.orange : IC.border,
                background: pill === "action_items" ? `${IC.orange}33` : IC.rowAlt,
                color: pill === "action_items" ? IC.orange : IC.text,
              }}
            >
              View all
            </button>
          </div>
        </div>
        <IcKpi
          label="On Hold $"
          value={hasOnHoldCapital || onHoldCount > 0 ? formatMoney(onHoldCapital) : "—"}
          sub={`${onHoldCount} unit${onHoldCount === 1 ? "" : "s"}`}
          status={onHoldCount > 0 ? "warn" : undefined}
        />
      </div>

      {view === "sources" ? (
        <IcPanel title="By source" note="Sold performance and current inventory per acquisition source">
          {viewToggle}
          <SourceScorecard purchases={storePurchases} onDrillDown={drillIntoSource} />
        </IcPanel>
      ) : (
      <IcPanel
        title="Collection"
        note={
          pill === "source_filter" && sourceFilter && !query.trim()
            ? `${filtered.length} on hand from ${sourceFilter.label} · oldest first`
            : pill === "action_items" && !query.trim()
            ? `${filtered.length} with open action items · oldest first`
            : pill === "missing_inventory" && !query.trim()
              ? `${filtered.length} missing from inventory · oldest first`
              : `${filtered.length} cards`
        }
      >
        {viewToggle}
        {pill === "source_filter" && sourceFilter ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{ background: `${IC.blue}26`, color: IC.blue, border: `1px solid ${IC.blue}66` }}
            >
              Source: {sourceFilter.label}
              <button
                type="button"
                onClick={() => {
                  setSourceFilter(null);
                  setPill("frontline");
                }}
                aria-label="Clear source filter"
                className="rounded-full hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
            <button
              type="button"
              onClick={() => changeView("sources")}
              className="text-[11px] font-semibold hover:underline"
              style={{ color: IC.muted }}
            >
              ← Back to By Source
            </button>
          </div>
        ) : null}
        <div id="acq-collection" className="mb-4 space-y-3">
          <div>
            <p
              className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: IC.muted }}
            >
              Active inventory
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ACQ_ACTIVE_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setPill(stage)}
                  className="rounded-full px-3 py-1 text-[11px] font-semibold"
                  style={{
                    background: pill === stage ? IC.blue : IC.rowAlt,
                    color: pill === stage ? "#fff" : IC.muted,
                  }}
                >
                  {ACQ_STAGE_LABELS[stage]}
                  {stageCounts.find((c) => c.stage === stage)?.count
                    ? ` (${stageCounts.find((c) => c.stage === stage)!.count})`
                    : ""}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p
              className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: IC.muted }}
            >
              Needs attention
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPill("on_hold")}
                className="rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{
                  background: pill === "on_hold" ? IC.orange : IC.rowAlt,
                  color: pill === "on_hold" ? "#fff" : IC.muted,
                  border: `1px solid ${pill === "on_hold" ? IC.orange : IC.border}`,
                }}
              >
                On Hold{onHoldCount ? ` (${onHoldCount})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setPill("needs_transport")}
                className="rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{
                  background: pill === "needs_transport" ? IC.orange : IC.rowAlt,
                  color: pill === "needs_transport" ? "#fff" : IC.muted,
                  border: `1px solid ${pill === "needs_transport" ? IC.orange : IC.border}`,
                }}
              >
                Needs transport{needsTransportCount ? ` (${needsTransportCount})` : ""}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setPill("action_items");
                }}
                className="rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{
                  background: pill === "action_items" ? IC.orange : IC.rowAlt,
                  color: pill === "action_items" ? "#fff" : IC.muted,
                  border: `1px solid ${pill === "action_items" ? IC.orange : IC.border}`,
                }}
              >
                Action items{actionItemVehicleCount ? ` (${actionItemVehicleCount})` : ""}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setPill("missing_inventory");
                }}
                className="rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{
                  background: pill === "missing_inventory" ? IC.orange : IC.rowAlt,
                  color: pill === "missing_inventory" ? "#fff" : IC.muted,
                  border: `1px solid ${pill === "missing_inventory" ? IC.orange : IC.border}`,
                }}
              >
                Missing Inventory
                {missingFromInventoryCount ? ` (${missingFromInventoryCount})` : ""}
              </button>
            </div>
          </div>

          <div>
            <p
              className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: IC.muted }}
            >
              Exited inventory
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ACQ_COMPLETED_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setPill(stage)}
                  className="rounded-full px-3 py-1 text-[11px] font-semibold"
                  style={{
                    background: pill === stage ? IC.blue : IC.rowAlt,
                    color: pill === stage ? "#fff" : IC.muted,
                    border: `1px solid ${IC.border}`,
                  }}
                >
                  {ACQ_STAGE_LABELS[stage]}
                  {stageCounts.find((c) => c.stage === stage)?.count
                    ? ` (${stageCounts.find((c) => c.stage === stage)!.count})`
                    : ""}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mb-4">
          <label className="relative block">
            <span className="sr-only">Search purchases</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: IC.muted }}
              aria-hidden
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all stages — stock, VIN, year, make, model…"
              autoComplete="off"
              className="w-full rounded-lg border py-2.5 pl-10 pr-10 text-sm"
              style={{ background: "#0f141c", borderColor: IC.border, color: IC.text }}
            />
            {query.trim() ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-white/5"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" style={{ color: IC.muted }} />
              </button>
            ) : null}
          </label>
          {query.trim() ? (
            <p className="mt-1.5 text-[11px]" style={{ color: IC.muted }}>
              {filtered.length} match{filtered.length === 1 ? "" : "es"}
            </p>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: IC.muted }}>
            {query.trim()
              ? "No cars match that search."
              : pill === "action_items"
                ? "No vehicles with open action items — you're caught up."
                : pill === "needs_transport"
                  ? "All Need to Stock In+ cars have transport scheduled."
                  : pill === "missing_inventory"
                    ? "All expected cars are on the latest inventory export."
                : canEdit
                  ? "No purchase cars in this view. Log a purchase to start the collection."
                  : "No purchase cars in this view."}
          </p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((p) => (
              <PurchaseCard
                key={p.id}
                purchase={p}
                storeName={p.store_id ? storeLabelById[p.store_id] ?? "Store" : "Unassigned"}
                canEdit={canEdit}
                hidden={selectedId === p.id}
                onOpen={(origin) => {
                  setFlipOrigin(origin);
                  setSelectedId(p.id);
                }}
                onPurchaseUpdated={(updated) => {
                  applyPurchaseUpdate(updated);
                  router.refresh();
                }}
              />
            ))}
          </div>
        )}
      </IcPanel>
      )}

      {selected && flipOrigin ? (
        <PurchaseFlipOverlay
          key={selected.id}
          purchase={selected}
          storeName={
            selected.store_id
              ? storeLabelById[selected.store_id] ?? "Store"
              : "Unassigned"
          }
          stores={stores}
          buyers={buyers}
          vehicleMakes={vehicleMakes}
          vehicleModels={vehicleModels}
          canEdit={canEdit}
          canViewReported={canViewReported}
          origin={flipOrigin}
          onClose={handleOverlayClose}
          onSaved={handleDetailSaved}
        />
      ) : null}

      {adding ? (
        <AddPurchaseModal
          stores={stores}
          buyers={buyers}
          vehicleMakes={vehicleMakes}
          vehicleModels={vehicleModels}
          defaultStoreId={defaultCreateStoreId}
          hidden={viewingFromAdd}
          canViewPurchase={(id) => localPurchases.some((p) => p.id === id)}
          onViewExisting={viewExistingFromAdd}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {bulkUploading ? (
        <BulkUploadModal
          storeNames={stores.map((s) => s.name)}
          onClose={() => setBulkUploading(false)}
        />
      ) : null}
    </IcRoot>
  );
}
