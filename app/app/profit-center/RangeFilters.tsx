"use client";

import { useId } from "react";
import {
  DATE_PRESET_OPTIONS,
  type DatePreset,
} from "@/lib/profit-center/dateRange";
import { cn } from "@/lib/utils";

/**
 * One compact filter panel: Date range and (optionally) Department.
 * Desktop: two labeled pill groups side by side.
 * Phones (< 640px): two dropdowns, so the numbers show up sooner.
 */
export default function RangeFilters({
  preset,
  onPresetChange,
  loading = false,
  error,
  departments,
  hideDate = false,
  className,
}: {
  preset: DatePreset;
  onPresetChange: (next: DatePreset) => void;
  loading?: boolean;
  error?: string | null;
  departments?: {
    options: string[];
    value: string;
    onChange: (name: string) => void;
  };
  /** Hide the date group (e.g. a tab that ignores dates). */
  hideDate?: boolean;
  className?: string;
}) {
  const id = useId();
  const showDept = Boolean(departments && departments.options.length > 0);
  if (hideDate && !showDept) return null;

  const dateLabel = `Date range${loading ? " · Loading…" : ""}`;

  return (
    <section className={cn("pc-panel", className)} aria-busy={loading}>
      {/* Phones: two dropdowns side by side. */}
      <div className="grid grid-cols-2 gap-3 sm:hidden">
        {!hideDate && (
          <label className="flex min-w-0 flex-col gap-1" htmlFor={`${id}-date`}>
            <span className="pc-panel-label" style={{ margin: 0 }}>
              {dateLabel}
            </span>
            <select
              id={`${id}-date`}
              className="store-filter-select"
              value={preset}
              disabled={loading}
              onChange={(e) => onPresetChange(e.target.value as DatePreset)}
            >
              {DATE_PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {showDept && departments && (
          <label
            className={cn("flex min-w-0 flex-col gap-1", hideDate && "col-span-2")}
            htmlFor={`${id}-dept`}
          >
            <span className="pc-panel-label" style={{ margin: 0 }}>
              Department
            </span>
            <select
              id={`${id}-dept`}
              className="store-filter-select"
              value={departments.value}
              onChange={(e) => departments.onChange(e.target.value)}
            >
              <option value="all">All</option>
              {departments.options.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Tablet and desktop: labeled pill groups side by side. */}
      <div className="hidden flex-wrap items-start gap-x-8 gap-y-4 sm:flex">
        {!hideDate && (
          <div className="min-w-0" role="group" aria-label="Date range">
            <p className="pc-panel-label">{dateLabel}</p>
            <div className={cn("pc-pill-row", loading && "is-loading")}>
              {DATE_PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={loading}
                  aria-pressed={preset === opt.value}
                  onClick={() => onPresetChange(opt.value)}
                  className={cn("pc-pill is-soft", preset === opt.value && "is-active")}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {showDept && departments && (
          <div className="min-w-0" role="group" aria-label="Department">
            <p className="pc-panel-label">Department</p>
            <div className="pc-pill-row">
              <button
                type="button"
                aria-pressed={departments.value === "all"}
                className={cn(
                  "pc-pill is-soft",
                  departments.value === "all" && "is-active"
                )}
                onClick={() => departments.onChange("all")}
              >
                All
              </button>
              {departments.options.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={departments.value === name}
                  className={cn(
                    "pc-pill is-soft",
                    departments.value === name && "is-active"
                  )}
                  onClick={() => departments.onChange(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error ? <p className="pc-muted mt-2">{error}</p> : null}
    </section>
  );
}
