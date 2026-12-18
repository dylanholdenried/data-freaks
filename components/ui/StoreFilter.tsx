"use client";

/**
 * One store picker for every page.
 *
 * Groups with STORE_PILL_MAX (3) stores or fewer see buttons ("pills");
 * groups with 4+ see a dropdown. Names are shortened by dropping the shared
 * group prefix ("Jim Butler Centralia" → "Centralia").
 *
 * Single mode: one store or "All" (value "all").
 * Multi mode: any set of stores; an empty set or every store means "All".
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { STORE_PILL_MAX, storeShortNames } from "@/lib/store-names";
import { cn } from "@/lib/utils";

export type StoreOption = { id: string; name: string };

type Common = {
  stores: StoreOption[];
  /** Hide the "All" choice (pages that always show one store). */
  hideAll?: boolean;
  /** Text for the "All" choice. Default "All stores" (dropdown) / "All" (pills). */
  allLabel?: string;
  /** Accessible label. Default "Store". */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
};

type SingleProps = Common & {
  mode?: "single";
  value: string;
  onChange: (storeId: string) => void;
};

type MultiProps = Common & {
  mode: "multi";
  selectedIds: string[];
  /** Called with the new selection. [] means all stores. */
  onChangeIds: (ids: string[]) => void;
};

export type StoreFilterProps = SingleProps | MultiProps;

export function StoreFilter(props: StoreFilterProps) {
  const { stores, hideAll, disabled, className } = props;
  const ariaLabel = props.ariaLabel ?? "Store";
  const short = useMemo(
    () => storeShortNames(stores.map((s) => s.name)),
    [stores]
  );
  const label = (s: StoreOption) => short.get(s.name.trim()) ?? s.name;

  if (stores.length === 0) return null;
  const usePills = stores.length <= STORE_PILL_MAX;

  if (props.mode === "multi") {
    const ids = props.selectedIds.filter((id) => stores.some((s) => s.id === id));
    const all = ids.length === 0 || ids.length === stores.length;
    const toggle = (id: string) => {
      const base = all ? [] : ids;
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      props.onChangeIds(next.length === stores.length ? [] : next);
    };

    if (usePills) {
      return (
        <div className={cn("pc-store-pills", className)} role="group" aria-label={ariaLabel}>
          {!hideAll && (
            <button
              type="button"
              className={cn("pc-pill", all && "is-active")}
              aria-pressed={all}
              disabled={disabled}
              onClick={() => props.onChangeIds([])}
            >
              {props.allLabel ?? "All"}
            </button>
          )}
          {stores.map((s) => {
            const on = !all && ids.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={cn("pc-pill", on && "is-active")}
                aria-pressed={on}
                title={s.name}
                disabled={disabled}
                onClick={() => toggle(s.id)}
              >
                {label(s)}
              </button>
            );
          })}
        </div>
      );
    }

    const summary = all
      ? props.allLabel ?? "All stores"
      : ids.length === 1
        ? label(stores.find((s) => s.id === ids[0])!)
        : `${ids.length} stores`;
    return (
      <MultiDropdown
        className={className}
        ariaLabel={ariaLabel}
        summary={summary}
        disabled={disabled}
      >
        {!hideAll && (
          <label className="store-filter-option">
            <input
              type="checkbox"
              checked={all}
              onChange={() => props.onChangeIds([])}
            />
            <span>{props.allLabel ?? "All stores"}</span>
          </label>
        )}
        {stores.map((s) => (
          <label key={s.id} className="store-filter-option" title={s.name}>
            <input
              type="checkbox"
              checked={!all && ids.includes(s.id)}
              onChange={() => toggle(s.id)}
            />
            <span>{label(s)}</span>
          </label>
        ))}
      </MultiDropdown>
    );
  }

  const value = props.value;
  if (usePills) {
    return (
      <div className={cn("pc-store-pills", className)} role="group" aria-label={ariaLabel}>
        {!hideAll && (
          <button
            type="button"
            className={cn("pc-pill", value === "all" && "is-active")}
            aria-pressed={value === "all"}
            disabled={disabled}
            onClick={() => props.onChange("all")}
          >
            {props.allLabel ?? "All"}
          </button>
        )}
        {stores.map((s) => (
          <button
            key={s.id}
            type="button"
            className={cn("pc-pill", value === s.id && "is-active")}
            aria-pressed={value === s.id}
            title={s.name}
            disabled={disabled}
            onClick={() => props.onChange(s.id)}
          >
            {label(s)}
          </button>
        ))}
      </div>
    );
  }

  return (
    <label className={cn("store-filter", className)}>
      <span className="store-filter-label">{ariaLabel}</span>
      <select
        className="store-filter-select"
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {!hideAll && <option value="all">{props.allLabel ?? "All stores"}</option>}
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {label(s)}
          </option>
        ))}
      </select>
    </label>
  );
}

function MultiDropdown({
  summary,
  ariaLabel,
  disabled,
  className,
  children,
}: {
  summary: string;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("store-filter", className)}>
      <span className="store-filter-label">{ariaLabel}</span>
      <button
        type="button"
        className="store-filter-select store-filter-button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        {summary}
      </button>
      {open && (
        <div id={menuId} className="store-filter-menu" role="group" aria-label={ariaLabel}>
          {children}
        </div>
      )}
    </div>
  );
}
