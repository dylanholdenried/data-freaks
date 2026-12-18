"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toggleCalendarDay } from "@/app/app/actions";
import {
  MONTH_NAMES,
  countWorkingDaysForStore,
  getCentralDateString,
  getCentralTimeParts,
  isDayCompleted,
  isWorkingDayForStore,
  msUntilNextSixPmCentral,
  type CalendarDay,
} from "@/lib/dashboard/pace";
import { cn } from "@/lib/utils";
import { storeShortNames } from "@/lib/store-names";
import {
  cardDepartmentId,
  isRolledUpDepartment,
} from "@/lib/departments/rollup";

function dealsHrefForDay(storeId: string, dateStr: string) {
  const [y, m, d] = dateStr.split("-");
  const params = new URLSearchParams({
    store: storeId,
    year: y,
    month: String(Number(m)),
    day: String(Number(d)),
    status: "all",
  });
  return `/app/deals?${params.toString()}`;
}

export type CalendarStore = { id: string; name: string };
export type CalendarDepartment = {
  id: string;
  name: string;
  store_id: string;
  rolls_up_to_department_id: string | null;
};
export type BookedDeal = {
  store_id: string;
  department_id: string;
  sale_date: string;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Props = {
  stores: CalendarStore[];
  departments: CalendarDepartment[];
  calendarDays: CalendarDay[];
  deals: BookedDeal[];
  year: number;
  month: number;
  readOnly?: boolean;
};

function formatYm(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function shiftMonth(year: number, month: number, delta: number) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function overrideKey(storeId: string, date: string) {
  return `${storeId}|${date}`;
}

export default function CalendarClient({
  stores,
  departments,
  calendarDays,
  deals,
  year,
  month,
  readOnly = false,
}: Props) {
  const router = useRouter();
  const [clockTick, setClockTick] = useState(0);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [localOverrides, setLocalOverrides] = useState<Record<string, boolean>>(
    {}
  );
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setLocalOverrides({});
  }, [calendarDays, year, month]);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const ms = msUntilNextSixPmCentral();
      timeoutId = setTimeout(() => {
        setClockTick((t) => t + 1);
        schedule();
      }, Math.max(ms, 1_000));
    };
    schedule();
    return () => clearTimeout(timeoutId);
  }, []);

  const ct = useMemo(() => getCentralTimeParts(), [clockTick]);
  const todayStr = getCentralDateString(ct);

  const effectiveCalendarDays = useMemo(() => {
    const byKey = new Map<string, CalendarDay>();
    for (const day of calendarDays) {
      const date = day.date.slice(0, 10);
      byKey.set(overrideKey(day.store_id, date), {
        ...day,
        date,
      });
    }
    for (const [key, isWorkingDay] of Object.entries(localOverrides)) {
      const [storeId, date] = key.split("|");
      byKey.set(key, {
        store_id: storeId,
        date,
        is_working_day: isWorkingDay,
      });
    }
    return Array.from(byKey.values());
  }, [calendarDays, localOverrides]);

  const overridesByStore = useMemo(() => {
    const map = new Map<string, Map<string, boolean>>();
    for (const store of stores) map.set(store.id, new Map());
    for (const day of effectiveCalendarDays) {
      const m = map.get(day.store_id);
      if (m) m.set(day.date.slice(0, 10), day.is_working_day);
    }
    return map;
  }, [stores, effectiveCalendarDays]);

  const deptsByStore = useMemo(() => {
    const map = new Map<string, CalendarDepartment[]>();
    for (const store of stores) map.set(store.id, []);
    for (const dept of departments) {
      if (isRolledUpDepartment(dept)) continue;
      const list = map.get(dept.store_id);
      if (list) list.push(dept);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [stores, departments]);

  const countsByStoreDateDept = useMemo(() => {
    const cardIdByDept = new Map(
      departments.map((d) => [d.id, cardDepartmentId(d)])
    );
    const map = new Map<string, number>();
    for (const deal of deals) {
      const date = deal.sale_date.slice(0, 10);
      const cardId =
        cardIdByDept.get(deal.department_id) ?? deal.department_id;
      const key = `${deal.store_id}|${date}|${cardId}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [deals, departments]);

  const shortStore = useMemo(() => storeShortNames(stores.map((s) => s.name)), [stores]);

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDow = new Date(year, month - 1, 1).getDay();

  const yearOptions = useMemo(() => {
    const base = ct.year;
    const years: number[] = [];
    for (let y = base - 3; y <= base + 2; y++) years.push(y);
    if (!years.includes(year)) years.push(year);
    return years.sort((a, b) => a - b);
  }, [ct.year, year]);

  function goTo(nextYear: number, nextMonth: number) {
    router.replace(`/app/calendar?ym=${formatYm(nextYear, nextMonth)}`);
  }

  function handleToggle(storeId: string, dateStr: string, currentlyOpen: boolean) {
    if (readOnly) return;
    const key = overrideKey(storeId, dateStr);
    if (pendingKey === key) return;

    const nextOpen = !currentlyOpen;
    setLocalOverrides((prev) => ({ ...prev, [key]: nextOpen }));
    setPendingKey(key);

    startTransition(async () => {
      try {
        await toggleCalendarDay(storeId, dateStr, nextOpen);
        router.refresh();
      } catch {
        setLocalOverrides((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
      } finally {
        setPendingKey((current) => (current === key ? null : current));
      }
    });
  }

  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);

  return (
    <div className="space-y-6">
      <section className="app-panel p-5">
        <p className="app-kicker">Operating days</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
          Calendar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {readOnly
            ? "View operating days for your assigned stores. Open a day to review deals in Sales Registry. Days complete automatically at 6:00 PM Central for pace."
            : "Use the Open/Closed pill to set operating days. Open a day to review that store's deals in Sales Registry. Days complete automatically at 6:00 PM Central for pace."}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(prev.year, prev.month)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-muted"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            value={month}
            onChange={(e) => goTo(year, Number(e.target.value))}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
            aria-label="Month"
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={year}
            onChange={(e) => goTo(Number(e.target.value), month)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
            aria-label="Year"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => goTo(next.year, next.month)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-muted"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {stores.length === 0 && (
        <section className="app-panel p-5">
          <p className="text-sm text-muted-foreground">
            No stores available for your account.
          </p>
        </section>
      )}

      {stores.map((store) => {
        const overrides = overridesByStore.get(store.id) ?? new Map();
        const storeDepts = deptsByStore.get(store.id) ?? [];
        const workingCount = countWorkingDaysForStore(
          year,
          month,
          store.id,
          effectiveCalendarDays
        );

        const days = Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const dow = new Date(year, month - 1, day).getDay();
          const key = overrideKey(store.id, dateStr);
          return {
            day,
            dateStr,
            dow,
            open: isWorkingDayForStore(dow, dateStr, overrides),
            isToday: dateStr === todayStr,
            completed: isDayCompleted(dateStr, ct),
            busy: pendingKey === key && isPending,
            counts: storeDepts.map((dept) => ({
              dept,
              count:
                countsByStoreDateDept.get(`${store.id}|${dateStr}|${dept.id}`) ?? 0,
            })),
          };
        });

        const togglePill = (d: (typeof days)[number], size: "sm" | "lg") => (
          <button
            type="button"
            onClick={() => handleToggle(store.id, d.dateStr, d.open)}
            disabled={d.busy || readOnly}
            aria-pressed={d.open}
            aria-label={
              readOnly
                ? `${d.open ? "Open" : "Closed"}`
                : `Mark ${d.dateStr} ${d.open ? "closed" : "open"}`
            }
            className={cn(
              "shrink-0 rounded-full font-semibold uppercase tracking-wide transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--da-blue)] disabled:opacity-70",
              size === "sm"
                ? "px-1.5 py-0.5 text-[9px]"
                : "inline-flex min-h-10 min-w-[4.75rem] items-center justify-center px-3 text-[11px]",
              d.open
                ? "bg-[color-mix(in_srgb,var(--da-green)_35%,transparent)] text-[var(--da-green)]"
                : "bg-[color-mix(in_srgb,var(--da-red)_35%,transparent)] text-[var(--da-red)]",
              !readOnly && "hover:brightness-110",
              readOnly && "cursor-default"
            )}
          >
            {d.open ? "Open" : "Closed"}
          </button>
        );

        const dayTone = (open: boolean) =>
          open
            ? "border-[color-mix(in_srgb,var(--da-green)_35%,var(--da-line))] bg-[color-mix(in_srgb,var(--da-green)_18%,transparent)]"
            : "border-[color-mix(in_srgb,var(--da-red)_35%,var(--da-line))] bg-[color-mix(in_srgb,var(--da-red)_18%,transparent)]";

        const cells: ReactNode[] = [];
        for (let i = 0; i < firstDow; i++) {
          cells.push(
            <div
              key={`pad-${store.id}-${i}`}
              className="min-h-[6.25rem] rounded-md bg-transparent"
            />
          );
        }

        for (const d of days) {
          cells.push(
            <div
              key={`${store.id}-${d.dateStr}`}
              aria-label={`${d.dateStr}, ${d.open ? "open" : "closed"}${d.completed ? ", past" : ""}`}
              className={cn(
                "flex min-h-[6.25rem] w-full min-w-0 flex-col overflow-hidden rounded-md border p-1.5 text-left transition-opacity",
                dayTone(d.open),
                d.completed && !d.isToday && "opacity-60 hover:opacity-100 focus-within:opacity-100",
                d.isToday && "outline outline-2 outline-offset-1 outline-[var(--da-amber)]"
              )}
            >
              <div className="flex items-start justify-between gap-1">
                <span className="text-xs font-semibold text-foreground">{d.day}</span>
                {togglePill(d, "sm")}
              </div>
              <div className="mt-1 min-h-0 flex-1 space-y-0.5">
                {storeDepts.length === 0 ? (
                  <p className="text-[10px] text-muted-foreground">No depts</p>
                ) : (
                  d.counts.map(({ dept, count }) => (
                    <div
                      key={dept.id}
                      className="flex items-center justify-between gap-1 text-[10px] leading-tight text-foreground"
                    >
                      <span className="min-w-0 truncate text-muted-foreground">{dept.name}</span>
                      <span className="tabular-nums font-medium">{count}</span>
                    </div>
                  ))
                )}
              </div>
              <Link
                href={dealsHrefForDay(store.id, d.dateStr)}
                className="mt-1 self-end rounded px-1 text-[10px] font-semibold text-[var(--da-blue)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--da-blue)]"
                aria-label={`View deals for ${d.dateStr}`}
              >
                Deals →
              </Link>
            </div>
          );
        }

        return (
          <section key={store.id} className="app-panel space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-foreground" title={store.name}>
                  {shortStore.get(store.name.trim()) ?? store.name}
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  This month has {workingCount} working day
                  {workingCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[color-mix(in_srgb,var(--da-green)_55%,transparent)]" />
                  Open
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[color-mix(in_srgb,var(--da-red)_55%,transparent)]" />
                  Closed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[color-mix(in_srgb,var(--da-muted)_55%,transparent)] opacity-60" />
                  Past (dimmed)
                </span>
              </div>
            </div>

            {/* Tablet and up: month grid */}
            <div className="hidden grid-cols-7 gap-1.5 sm:grid">
              {WEEKDAYS.map((label) => (
                <div
                  key={`${store.id}-${label}`}
                  className="px-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {label}
                </div>
              ))}
              {cells}
            </div>

            {/* Phone: one row per day */}
            <ol className="space-y-1.5 sm:hidden" aria-label={`${store.name} days`}>
              {days.map((d) => {
                const total = d.counts.reduce((s, c) => s + c.count, 0);
                const summary =
                  storeDepts.length === 0
                    ? "No depts"
                    : d.counts.map(({ dept, count }) => `${dept.name} ${count}`).join(" · ");
                return (
                  <li
                    key={`${store.id}-${d.dateStr}-row`}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-1.5 transition-opacity",
                      dayTone(d.open),
                      d.completed && !d.isToday && "opacity-60",
                      d.isToday && "outline outline-2 outline-offset-1 outline-[var(--da-amber)]"
                    )}
                  >
                    <div className="w-10 shrink-0 text-center leading-tight">
                      <div className="text-base font-semibold tabular-nums text-foreground">
                        {d.day}
                      </div>
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {WEEKDAYS[d.dow]}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-muted-foreground" title={summary}>
                        {summary}
                      </p>
                      <p className="text-[11px] font-medium text-foreground">
                        {total} deal{total === 1 ? "" : "s"}
                        {d.isToday ? " · today" : ""}
                      </p>
                    </div>
                    {togglePill(d, "lg")}
                    <Link
                      href={dealsHrefForDay(store.id, d.dateStr)}
                      className="inline-flex min-h-10 shrink-0 items-center rounded-md px-2 text-xs font-semibold text-[var(--da-blue)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--da-blue)]"
                      aria-label={`View deals for ${d.dateStr}`}
                    >
                      Deals →
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
