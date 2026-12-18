"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, PackageCheck } from "lucide-react";
import { StoreFilter } from "@/components/ui/StoreFilter";
import { storeShortNames } from "@/lib/store-names";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { rollupIdSet } from "@/lib/departments/rollup";
import { dealMatchesRegistrySearch } from "@/lib/deals/registry-search";
import { buildDealsRegistryPath, rememberDealsRegistryPath } from "@/lib/deals/registry-url";

// ── Types ─────────────────────────────────────────────────────────────────────

type Deal = {
  id: string;
  sale_date: string;
  status: string;
  customer_last_name: string | null;
  stock_number: string | null;
  vin: string | null;
  vehicle_year: number;
  vehicle_make: string;
  vehicle_model: string;
  store_id: string;
  department_id: string;
  front_profit: number | null;
  back_profit: number | null;
  finance_type: string | null;
  finance_manager_id: string | null;
  acquisition_source: string | null;
  closed_on: string | null;
};

type Store = { id: string; name: string };
type DeptRow = {
  id: string;
  name: string;
  store_id: string;
  rolls_up_to_department_id: string | null;
};
type PersonRow = { id: string; name: string; store_id: string };
type DealSalesperson = { deal_id: string; salesperson_id: string };

type SortCol =
  | "sale_date"
  | "stock_number"
  | "customer_last_name"
  | "vehicle"
  | "department"
  | "salesperson"
  | "acquisition_source"
  | "status"
  | "front_profit"
  | "back_profit"
  | "total_gross";

type StatusFilter = "all" | "pending" | "delivered" | "closed" | "dead" | "unwound";

interface Props {
  stores: Store[];
  deals: Deal[];
  departments: DeptRow[];
  salespeople: PersonRow[];
  financeManagers: PersonRow[];
  dealSalespeople: DealSalesperson[];
  initialYear: number;
  initialMonth: number;
  initialDay?: number | null;
  initialStatus?: StatusFilter;
  initialStore?: "both" | string;
  initialDepartment?: string;
  initialRollup?: boolean;
  initialAllTime?: boolean;
  initialSalesperson?: string;
  initialFinanceManager?: string;
  initialFinanceType?: string;
  initialSearch?: string;
  viewOnly?: boolean;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATUS_OPTIONS: { value: StatusFilter; label: string; activeClass: string }[] = [
  { value: "all",       label: "All",       activeClass: "bg-slate-700 text-white" },
  { value: "pending",   label: "Pending",   activeClass: "bg-amber-500 text-white" },
  { value: "delivered", label: "Delivered", activeClass: "bg-blue-500 text-white" },
  { value: "closed",    label: "Closed",    activeClass: "bg-emerald-600 text-white" },
  { value: "dead",      label: "Dead",      activeClass: "bg-muted0 text-white" },
  { value: "unwound",   label: "Unwound",   activeClass: "bg-red-500 text-white" },
];

const FINANCE_TYPES = [
  { value: "", label: "All Finance Types" },
  { value: "prime", label: "Prime" },
  { value: "subprime", label: "Subprime" },
  { value: "lease", label: "Lease" },
  { value: "cash", label: "Cash" },
  { value: "bulk_upload", label: "Bulk Upload" },
];

const SEL =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground " +
  "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

// Deal lists already rendered this session. A fresh mount that receives one of
// these again is showing a router-cached payload (browser Back/Forward).
const renderedDealLists = new WeakSet<Deal[]>();

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/** Deals shown per page (desktop table and phone cards). */
const PAGE_SIZE = 50;

/**
 * Customer names are typed in any case ("roth", "STARR HOME"). Show names that
 * are all lower or all upper case in title case; leave mixed case as typed
 * ("McDonald"). Display only: the saved value is unchanged.
 */
function customerDisplayName(name: string | null | undefined): string {
  const s = (name ?? "").trim();
  if (!s) return "";
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s\-'’./&(])([a-zà-ÿ])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

const fmt$ = (v: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(v);

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, string> = {
    pending:
      "bg-[color-mix(in_srgb,var(--da-amber)_18%,transparent)] text-[var(--da-amber)]",
    delivered:
      "bg-[color-mix(in_srgb,var(--da-blue)_18%,transparent)] text-[var(--da-blue)]",
    closed:
      "bg-[color-mix(in_srgb,var(--da-green)_18%,transparent)] text-[var(--da-green)]",
    dead: "bg-muted text-muted-foreground",
    unwound:
      "bg-[color-mix(in_srgb,var(--da-red)_18%,transparent)] text-[var(--da-red)]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${
        cfg[status] ?? "bg-muted text-muted-foreground"
      }`}
    >
      {status}
    </span>
  );
}

function Pill({
  label,
  active,
  onClick,
  activeClass = "bg-[var(--da-blue)] text-white",
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  activeClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
        active ? activeClass : "bg-muted text-muted-foreground hover:bg-[var(--da-line)]"
      }`}
    >
      {label}
    </button>
  );
}

function SortHeader({
  col,
  label,
  right = false,
  sortCol,
  sortDir,
  onSort,
}: {
  col: SortCol;
  label: string;
  right?: boolean;
  sortCol: SortCol;
  sortDir: "asc" | "desc";
  onSort: (col: SortCol) => void;
}) {
  const active = sortCol === col;
  const indicator = active ? (sortDir === "asc" ? " ↑" : " ↓") : "";
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      className={`w-full text-left text-xs font-semibold uppercase leading-tight tracking-wide transition-colors ${
        right ? "text-right" : ""
      } ${
        active ? "text-blue-600" : "text-muted-foreground hover:text-muted-foreground"
      }`}
    >
      {label}{indicator}
    </button>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function DealsClient({
  stores,
  deals,
  departments,
  salespeople,
  financeManagers,
  dealSalespeople,
  initialYear,
  initialMonth,
  initialDay = null,
  initialStatus = "all",
  initialStore,
  initialDepartment = "",
  initialRollup = false,
  initialAllTime = false,
  initialSalesperson = "",
  initialFinanceManager = "",
  initialFinanceType = "",
  initialSearch = "",
  viewOnly = false,
}: Props) {
  // ── Local deals (updated when marking delivered without a full refetch) ──────
  const [localDeals, setLocalDeals] = useState(deals);
  useEffect(() => {
    setLocalDeals(deals);
  }, [deals]);

  const router = useRouter();
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current && renderedDealLists.has(deals)) router.refresh();
    mountedRef.current = true;
    renderedDealLists.add(deals);
  }, [deals, router]);

  // ── Mark Delivered confirm ───────────────────────────────────────────────────
  const [deliverConfirmDeal, setDeliverConfirmDeal] = useState<Deal | null>(null);
  const [markingDelivered, setMarkingDelivered] = useState(false);
  const [deliverError, setDeliverError] = useState<string | null>(null);

  // ── Filter state ─────────────────────────────────────────────────────────────
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);
  const [storeFilter, setStoreFilter] = useState<"both" | string>(
    initialStore ?? (stores.length === 1 ? stores[0].id : "both")
  );
  const [allTime, setAllTime] = useState(initialAllTime);
  const [yearFilter, setYearFilter] = useState(initialYear);
  const [monthFilter, setMonthFilter] = useState(initialMonth);
  const [dayFilter, setDayFilter] = useState<number | null>(initialDay);
  const [departmentFilter, setDepartmentFilter] = useState(initialDepartment);
  const [includeRollup, setIncludeRollup] = useState(initialRollup);
  const [salespersonFilter, setSalespersonFilter] = useState(initialSalesperson);
  const [financeManagerFilter, setFinanceManagerFilter] =
    useState(initialFinanceManager);
  const [financeTypeFilter, setFinanceTypeFilter] = useState(initialFinanceType);
  const [searchText, setSearchText] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchText), 300);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const registryPath = useMemo(
    () =>
      buildDealsRegistryPath({
        status: statusFilter,
        store: storeFilter,
        department: departmentFilter,
        rollup: includeRollup,
        allTime,
        year: yearFilter,
        month: monthFilter,
        day: dayFilter,
        salesperson: salespersonFilter,
        financeManager: financeManagerFilter,
        financeType: financeTypeFilter,
        q: searchText,
      }),
    [
      statusFilter,
      storeFilter,
      departmentFilter,
      includeRollup,
      allTime,
      yearFilter,
      monthFilter,
      dayFilter,
      salespersonFilter,
      financeManagerFilter,
      financeTypeFilter,
      searchText,
    ]
  );

  const registryPathForUrl = useMemo(
    () =>
      buildDealsRegistryPath({
        status: statusFilter,
        store: storeFilter,
        department: departmentFilter,
        rollup: includeRollup,
        allTime,
        year: yearFilter,
        month: monthFilter,
        day: dayFilter,
        salesperson: salespersonFilter,
        financeManager: financeManagerFilter,
        financeType: financeTypeFilter,
        q: debouncedSearch,
      }),
    [
      statusFilter,
      storeFilter,
      departmentFilter,
      includeRollup,
      allTime,
      yearFilter,
      monthFilter,
      dayFilter,
      salespersonFilter,
      financeManagerFilter,
      financeTypeFilter,
      debouncedSearch,
    ]
  );

  // Keep the address bar + session memory in sync so edit return restores filters.
  useEffect(() => {
    rememberDealsRegistryPath(registryPathForUrl);
    if (typeof window === "undefined") return;
    const current = `${window.location.pathname}${window.location.search}`;
    if (current === registryPathForUrl) return;
    window.history.replaceState(
      window.history.state ?? null,
      "",
      registryPathForUrl
    );
  }, [registryPathForUrl]);

  function dealEditHref(dealId: string) {
    return `/app/deals/${dealId}/edit?returnTo=${encodeURIComponent(registryPath)}`;
  }

  // ── Sort state ───────────────────────────────────────────────────────────────
  const [sortCol, setSortCol] = useState<SortCol>("sale_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // ── Paging (client-side, 50 per page) ──────────────────────────────────────
  const [page, setPage] = useState(0);
  const tableTopRef = useRef<HTMLElement>(null);
  // Back to page 1 whenever the filters or the sort change.
  useEffect(() => {
    setPage(0);
  }, [
    statusFilter,
    storeFilter,
    allTime,
    yearFilter,
    monthFilter,
    dayFilter,
    departmentFilter,
    includeRollup,
    salespersonFilter,
    financeManagerFilter,
    financeTypeFilter,
    searchText,
    sortCol,
    sortDir,
  ]);

  async function handleMarkDelivered() {
    if (!deliverConfirmDeal) return;
    setMarkingDelivered(true);
    setDeliverError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("deals")
        .update({ status: "delivered" })
        .eq("id", deliverConfirmDeal.id);
      if (error) throw new Error(error.message);
      setLocalDeals((prev) =>
        prev.map((d) =>
          d.id === deliverConfirmDeal.id ? { ...d, status: "delivered" } : d
        )
      );
      setDeliverConfirmDeal(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not mark deal delivered.";
      setDeliverError(msg);
    } finally {
      setMarkingDelivered(false);
    }
  }

  function handleSort(col: SortCol) {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("desc");
    }
  }

  // ── Available years: deal data + a fixed recent window (so historical months are selectable) ──
  const availableYears = useMemo(() => {
    const ys = new Set<number>();
    ys.add(initialYear);
    for (let i = 1; i <= 5; i++) ys.add(initialYear - i);
    for (const d of deals) {
      if (!d.sale_date || d.sale_date.length < 4) continue;
      const y = parseInt(d.sale_date.slice(0, 4), 10);
      if (Number.isFinite(y)) ys.add(y);
    }
    return Array.from(ys).sort((a, b) => b - a);
  }, [deals, initialYear]);

  // ── Filter + sort (all client-side, no refetch) ──────────────────────────
  const { filteredDeals, storeById, deptById, dealSpNameMap } = useMemo(() => {
    // Lookup maps
    const storeById = new Map(stores.map((s) => [s.id, s.name]));
    const deptById = new Map(departments.map((d) => [d.id, d.name]));
    const spById = new Map(salespeople.map((sp) => [sp.id, sp.name]));

    // deal → salesperson names + IDs
    const dealSpNameMap = new Map<string, string[]>();
    const dealSpIdMap = new Map<string, string[]>();
    for (const ds of dealSalespeople) {
      const names = dealSpNameMap.get(ds.deal_id) ?? [];
      names.push(spById.get(ds.salesperson_id) ?? "Unknown");
      dealSpNameMap.set(ds.deal_id, names);

      const ids = dealSpIdMap.get(ds.deal_id) ?? [];
      ids.push(ds.salesperson_id);
      dealSpIdMap.set(ds.deal_id, ids);
    }

    const search = searchText.toLowerCase().trim();
    const rollupIds =
      departmentFilter && includeRollup
        ? rollupIdSet(departmentFilter, departments)
        : null;

    const filtered = localDeals.filter((deal) => {
      if (statusFilter !== "all" && deal.status !== statusFilter) return false;
      if (storeFilter !== "both" && deal.store_id !== storeFilter) return false;
      if (!allTime) {
        const y = parseInt(deal.sale_date.slice(0, 4), 10);
        const m = parseInt(deal.sale_date.slice(5, 7), 10);
        if (y !== yearFilter || m !== monthFilter) return false;
        if (dayFilter != null) {
          const d = parseInt(deal.sale_date.slice(8, 10), 10);
          if (d !== dayFilter) return false;
        }
      }
      if (departmentFilter) {
        if (rollupIds) {
          if (!rollupIds.has(deal.department_id)) return false;
        } else if (deal.department_id !== departmentFilter) {
          return false;
        }
      }
      if (salespersonFilter && !dealSpIdMap.get(deal.id)?.includes(salespersonFilter))
        return false;
      if (financeManagerFilter && deal.finance_manager_id !== financeManagerFilter)
        return false;
      if (financeTypeFilter && deal.finance_type !== financeTypeFilter) return false;
      if (search && !dealMatchesRegistrySearch(deal, search)) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let val = 0;
      switch (sortCol) {
        case "sale_date":
          val = a.sale_date.localeCompare(b.sale_date);
          break;
        case "stock_number":
          val = (a.stock_number ?? "").localeCompare(b.stock_number ?? "");
          break;
        case "customer_last_name":
          val = (a.customer_last_name ?? "").localeCompare(b.customer_last_name ?? "");
          break;
        case "vehicle": {
          const aV = `${a.vehicle_year} ${a.vehicle_make} ${a.vehicle_model}`;
          const bV = `${b.vehicle_year} ${b.vehicle_make} ${b.vehicle_model}`;
          val = aV.localeCompare(bV, undefined, { sensitivity: "base", numeric: true });
          break;
        }
        case "department":
          val = (deptById.get(a.department_id) ?? "").localeCompare(
            deptById.get(b.department_id) ?? "",
            undefined,
            { sensitivity: "base" }
          );
          break;
        case "salesperson": {
          const aSp = (dealSpNameMap.get(a.id) ?? []).join(", ");
          const bSp = (dealSpNameMap.get(b.id) ?? []).join(", ");
          val = aSp.localeCompare(bSp, undefined, { sensitivity: "base" });
          break;
        }
        case "acquisition_source":
          val = (a.acquisition_source ?? "").localeCompare(b.acquisition_source ?? "", undefined, {
            sensitivity: "base",
          });
          break;
        case "status":
          val = a.status.localeCompare(b.status);
          break;
        case "front_profit":
          val = (a.front_profit ?? -Infinity) - (b.front_profit ?? -Infinity);
          break;
        case "back_profit":
          val = (a.back_profit ?? -Infinity) - (b.back_profit ?? -Infinity);
          break;
        case "total_gross": {
          const aT = (a.front_profit ?? 0) + (a.back_profit ?? 0);
          const bT = (b.front_profit ?? 0) + (b.back_profit ?? 0);
          val = aT - bT;
          break;
        }
      }
      return sortDir === "asc" ? val : -val;
    });

    return { filteredDeals: sorted, storeById, deptById, dealSpNameMap };
  }, [
    localDeals,
    stores,
    departments,
    salespeople,
    dealSalespeople,
    statusFilter,
    storeFilter,
    allTime,
    yearFilter,
    monthFilter,
    dayFilter,
    departmentFilter,
    includeRollup,
    salespersonFilter,
    financeManagerFilter,
    financeTypeFilter,
    searchText,
    sortCol,
    sortDir,
  ]);

  // Departments for the selected store (or all when Both)
  const departmentOptions = useMemo(() => {
    const list =
      storeFilter === "both"
        ? departments
        : departments.filter((d) => d.store_id === storeFilter);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [departments, storeFilter]);

  // Clear department if it no longer belongs to the selected store
  useEffect(() => {
    if (
      departmentFilter &&
      !departmentOptions.some((d) => d.id === departmentFilter)
    ) {
      setDepartmentFilter("");
      setIncludeRollup(false);
    }
  }, [departmentFilter, departmentOptions]);

  const pageCount = Math.max(1, Math.ceil(filteredDeals.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * PAGE_SIZE;
  const pageDeals = filteredDeals.slice(pageStart, pageStart + PAGE_SIZE);
  const pageEnd = pageStart + pageDeals.length;

  function goToPage(next: number) {
    setPage(Math.max(0, Math.min(pageCount - 1, next)));
    tableTopRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  // Short store names ("Jim Butler Centralia" → "Centralia") for cells and labels.
  const shortStore = useMemo(() => storeShortNames(stores.map((s) => s.name)), [stores]);
  const storeLabel = (id: string) => {
    const full = storeById.get(id);
    return full ? shortStore.get(full.trim()) ?? full : "—";
  };

  // Grid template (xl+ table). Vehicle always keeps at least 140px. Narrow
  // screens drop Store first (shown from 2xl / 1536px), then Department (shown
  // from 1440px). Store only exists when every store is shown.
  // Cells: Date, Stock, Customer, Vehicle, [Store], [Dept], Salesperson,
  // Source, Status, Front, Back, Total, Action.
  const showStore = storeFilter === "both";
  const TGRID = showStore
    ? "xl:grid-cols-[52px_72px_84px_minmax(140px,1fr)_92px_84px_78px_64px_64px_72px_32px] min-[1440px]:grid-cols-[52px_72px_96px_minmax(140px,1fr)_92px_100px_96px_78px_64px_64px_72px_32px] 2xl:grid-cols-[52px_72px_96px_minmax(140px,1fr)_84px_92px_100px_96px_78px_64px_64px_72px_32px] xl:gap-1.5"
    : "xl:grid-cols-[52px_72px_84px_minmax(140px,1fr)_92px_84px_78px_64px_64px_72px_32px] min-[1440px]:grid-cols-[52px_72px_96px_minmax(140px,1fr)_92px_100px_96px_78px_64px_64px_72px_32px] xl:gap-1.5";

  function canMarkDelivered(status: string) {
    return status === "pending";
  }

  return (
    <div className="space-y-5">
      {/* Page header */}
      <section className="app-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="app-kicker">Sales Registry</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
              Sales Registry
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {deals.length} total deals · click any row to{" "}
              {viewOnly ? "view details" : "open and update"}
            </p>
          </div>
          {!viewOnly ? (
            <Button asChild>
              <Link href="/app/deals/new">
                + New Deal
              </Link>
            </Button>
          ) : null}
        </div>
      </section>

      {/* Filters */}
      <section className="app-panel space-y-4 p-5">
        {/* Status pills */}
        <div className="flex flex-wrap gap-1.5">
          {STATUS_OPTIONS.map(({ value, label, activeClass }) => (
            <Pill
              key={value}
              label={label}
              active={statusFilter === value}
              activeClass={activeClass}
              onClick={() => setStatusFilter(value)}
            />
          ))}
        </div>

        {/* Store picker: buttons for 3 or fewer stores, a dropdown for 4+ */}
        {stores.length > 1 && (
          <StoreFilter
            stores={stores}
            value={storeFilter === "both" ? "all" : storeFilter}
            onChange={(id) => setStoreFilter(id === "all" ? "both" : id)}
          />
        )}

        {/* Date filters: Month / Day / Year / All time */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(Number(e.target.value));
              setDayFilter(null);
              setAllTime(false);
            }}
            disabled={allTime}
            className={`${SEL} min-w-[7.5rem] w-auto sm:w-[9.5rem]`}
            aria-label="Month"
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={i + 1} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={dayFilter ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              setDayFilter(v ? Number(v) : null);
              setAllTime(false);
            }}
            disabled={allTime}
            className="h-9 w-[72px] shrink-0 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            aria-label="Day"
          >
            <option value="">All days</option>
            {Array.from(
              {
                length: new Date(yearFilter, monthFilter, 0).getDate(),
              },
              (_, i) => i + 1
            ).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(Number(e.target.value));
              setDayFilter(null);
              setAllTime(false);
            }}
            disabled={allTime}
            className="h-9 w-[76px] shrink-0 rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            aria-label="Year"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setAllTime((v) => !v);
              setDayFilter(null);
            }}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
              allTime
                ? "bg-blue-600 text-white"
                : "bg-muted text-muted-foreground hover:bg-[var(--da-line)]"
            }`}
          >
            All time
          </button>
        </div>

        {/* Department / people / finance filters */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setIncludeRollup(false);
            }}
            className={SEL}
          >
            <option value="">All Departments</option>
            {departmentOptions.map((dept) => {
              const storeName = storeById.get(dept.store_id) ? storeLabel(dept.store_id) : undefined;
              const label =
                storeFilter === "both" && storeName
                  ? `${dept.name} (${storeName})`
                  : dept.name;
              return (
                <option key={dept.id} value={dept.id}>
                  {label}
                </option>
              );
            })}
          </select>

          <select
            value={salespersonFilter}
            onChange={(e) => setSalespersonFilter(e.target.value)}
            className={SEL}
          >
            <option value="">All Salespeople</option>
            {salespeople.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>

          <select
            value={financeManagerFilter}
            onChange={(e) => setFinanceManagerFilter(e.target.value)}
            className={SEL}
          >
            <option value="">All Finance Managers</option>
            {financeManagers.map((fm) => (
              <option key={fm.id} value={fm.id}>
                {fm.name}
              </option>
            ))}
          </select>

          <select
            value={financeTypeFilter}
            onChange={(e) => setFinanceTypeFilter(e.target.value)}
            className={SEL}
          >
            {FINANCE_TYPES.map((ft) => (
              <option key={ft.value} value={ft.value}>
                {ft.label}
              </option>
            ))}
          </select>
        </div>

        {/* Search */}
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search stock #, VIN, customer, year, make, or model…"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        />
      </section>

      {/* Table */}
      <section
        ref={tableTopRef}
        className="w-full min-w-0 scroll-mt-4 rounded-2xl border border-border bg-card shadow-[0_10px_30px_rgba(15,23,42,0.06)]"
      >
        {/* Count bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Deals
          </p>
          <p className="text-xs text-muted-foreground">
            {filteredDeals.length === 0
              ? "Showing 0 deals"
              : `Showing ${pageStart + 1}–${pageEnd} of ${filteredDeals.length}`}
          </p>
        </div>

        {/* Column headers — xl+ only */}
        <div
          className={`hidden items-end border-b border-border bg-muted px-5 py-2 xl:grid xl:px-4 ${TGRID}`}
        >
          <SortHeader col="sale_date" label="Date" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="stock_number" label="Stock #" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="customer_last_name" label="Customer" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="vehicle" label="Vehicle" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          {showStore && (
            <span className="hidden text-xs font-semibold uppercase tracking-wide text-muted-foreground 2xl:block">
              Store
            </span>
          )}
          <span className="hidden min-[1440px]:block">
            <SortHeader col="department" label="Dept" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          </span>
          <SortHeader col="salesperson" label="Salesperson" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="acquisition_source" label="Source" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="status" label="Status" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="front_profit" label="Front" right sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="back_profit" label="Back" right sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <SortHeader col="total_gross" label="Total" right sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
          <span className="sr-only">Actions</span>
        </div>

        {/* Rows */}
        <div className="divide-y divide-border">
          {filteredDeals.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">
              No deals match these filters.
            </p>
          ) : (
            pageDeals.map((deal) => {
              const spNames = dealSpNameMap.get(deal.id) ?? [];
              const storeName = storeLabel(deal.store_id);
              const customer = customerDisplayName(deal.customer_last_name);
              const deptName = deptById.get(deal.department_id) ?? "—";
              const hasGross =
                deal.front_profit !== null || deal.back_profit !== null;
              const totalGross = hasGross
                ? (deal.front_profit ?? 0) + (deal.back_profit ?? 0)
                : null;
              const showDeliver = !viewOnly && canMarkDelivered(deal.status);

              return (
                <div
                  key={deal.id}
                  className={`group flex min-w-0 items-center gap-3 px-5 py-3 transition-colors hover:bg-muted xl:grid xl:px-4 ${TGRID}`}
                >
                  <Link
                    href={dealEditHref(deal.id)}
                    onClick={() => rememberDealsRegistryPath(registryPath)}
                    className="flex min-w-0 flex-1 flex-col xl:contents"
                  >
                    {/* Date — always visible, grid cell 1 */}
                    <span className="whitespace-nowrap text-sm text-muted-foreground">
                      {formatDate(deal.sale_date)}
                    </span>

                    {/* Stock # — always visible, grid cell 2 */}
                    <span className="min-w-0 truncate font-mono text-sm font-semibold text-blue-700">
                      {deal.stock_number || "—"}
                    </span>

                    {/* Customer — always visible, grid cell 3 */}
                    <span
                      className="min-w-0 truncate text-sm font-medium text-foreground"
                      title={customer || undefined}
                    >
                      {customer || "—"}
                    </span>

                    {/* Vehicle — always visible, grid cell 4 (1fr) */}
                    <span
                      className="min-w-0 truncate text-sm text-muted-foreground"
                      title={`${deal.vehicle_year} ${deal.vehicle_make} ${deal.vehicle_model}`}
                    >
                      {deal.vehicle_year} {deal.vehicle_make} {deal.vehicle_model}
                    </span>

                    {/* Stacked summary — hidden at xl+, not a grid cell */}
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground xl:hidden">
                      <StatusBadge status={deal.status} />
                      {deal.status === "closed" && deal.closed_on && (
                        <span>Closed {formatDate(deal.closed_on)}</span>
                      )}
                      {showStore && <span>{storeName}</span>}
                      <span>{deptName}</span>
                      {spNames.length > 0 && <span>{spNames.join(", ")}</span>}
                      {deal.acquisition_source?.trim() && (
                        <span>{deal.acquisition_source.trim()}</span>
                      )}
                      {totalGross !== null && (
                        <span className="font-medium text-muted-foreground">
                          {fmt$(totalGross)}
                        </span>
                      )}
                    </div>

                    {/* Store — 2xl+ (1536px), all-stores mode only */}
                    {showStore && (
                      <span className="hidden min-w-0 truncate text-sm text-muted-foreground 2xl:block">
                        {storeName}
                      </span>
                    )}

                    {/* Dept — 1440px+ */}
                    <span
                      className="hidden min-w-0 truncate text-sm text-muted-foreground min-[1440px]:block"
                      title={deptName}
                    >
                      {deptName}
                    </span>

                    {/* Salesperson(s) */}
                    <span
                      className="hidden min-w-0 truncate text-sm text-muted-foreground xl:block"
                      title={spNames.join(", ") || undefined}
                    >
                      {spNames.length > 0 ? spNames.join(", ") : "—"}
                    </span>

                    {/* Acquisition source */}
                    <span
                      className="hidden min-w-0 truncate text-sm text-muted-foreground xl:block"
                      title={deal.acquisition_source?.trim() || undefined}
                    >
                      {deal.acquisition_source?.trim() || "—"}
                    </span>

                    {/* Status badge */}
                    <span className="hidden xl:block">
                      <StatusBadge status={deal.status} />
                      {deal.status === "closed" && deal.closed_on && (
                        <span className="mt-0.5 block whitespace-nowrap text-[11px] text-muted-foreground">
                          {formatDate(deal.closed_on)}
                        </span>
                      )}
                    </span>

                    {/* Front */}
                    <span className="hidden whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground xl:block">
                      {deal.front_profit !== null ? fmt$(deal.front_profit) : "—"}
                    </span>

                    {/* Back */}
                    <span className="hidden whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground xl:block">
                      {deal.back_profit !== null ? fmt$(deal.back_profit) : "—"}
                    </span>

                    {/* Total */}
                    <span className="hidden whitespace-nowrap text-right text-sm tabular-nums font-semibold text-foreground xl:block">
                      {totalGross !== null ? fmt$(totalGross) : "—"}
                    </span>
                  </Link>

                  {/* Actions — outside Link so button does not navigate */}
                  <div className="flex shrink-0 items-center justify-end gap-1">
                    {showDeliver ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDeliverError(null);
                          setDeliverConfirmDeal(deal);
                        }}
                        className="h-7 whitespace-nowrap bg-blue-600 px-2 text-xs hover:bg-blue-700 xl:h-8 xl:w-8 xl:px-0"
                        title="Mark Delivered"
                        aria-label="Mark Delivered"
                      >
                        <span className="xl:hidden">Mark Delivered</span>
                        <PackageCheck className="hidden h-4 w-4 xl:block" aria-hidden />
                      </Button>
                    ) : (
                      <Link
                        href={dealEditHref(deal.id)}
                        onClick={() => rememberDealsRegistryPath(registryPath)}
                        className="hidden xl:block"
                        aria-label="Open deal"
                      >
                        <ChevronRight className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-blue-400" />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Paging */}
        {pageCount > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted px-5 py-3">
            <p className="text-xs text-muted-foreground">
              Showing {pageStart + 1}–{pageEnd} of {filteredDeals.length} · page {safePage + 1} of{" "}
              {pageCount}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 min-w-[6.5rem] sm:h-9"
                disabled={safePage === 0}
                onClick={() => goToPage(safePage - 1)}
              >
                <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 min-w-[6.5rem] sm:h-9"
                disabled={safePage >= pageCount - 1}
                onClick={() => goToPage(safePage + 1)}
              >
                Next
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Mark Delivered confirmation */}
      {deliverConfirmDeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="app-panel w-full max-w-md p-6">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Would you like to mark{" "}
              <span className="font-mono">
                {deliverConfirmDeal.stock_number || "—"}
              </span>{" "}
              Delivered?
            </h2>
            {deliverError && (
              <p className="mt-3 text-sm text-red-600">{deliverError}</p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                disabled={markingDelivered}
                onClick={() => {
                  setDeliverConfirmDeal(null);
                  setDeliverError(null);
                }}
                className="bg-red-600 hover:bg-red-700"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={markingDelivered}
                onClick={handleMarkDelivered}
                className="bg-green-600 hover:bg-green-700"
              >
                {markingDelivered ? "Marking…" : "Yes"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
