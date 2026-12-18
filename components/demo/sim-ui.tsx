"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { fmt$, fmtN } from "@/app/app/profit-center/format";

/**
 * Shared pieces of the demo site's sales calculators (Profit Simulator, Buyer vs DealerACQ):
 * number formats, the labeled input box, and the Save as PDF button. Styles: `.ps-*` in globals.css.
 */

/** Money with a sign, for changes: +$12,000 / −$400. */
export function delta$(v: number): string {
  const r = Math.round(v);
  if (r === 0) return "$0";
  return `${r > 0 ? "+" : "−"}${fmt$(Math.abs(r))}`;
}

export function deltaN(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${fmtN(Math.abs(r), Number.isInteger(r) ? 0 : 1)}`;
}

/** Car counts: whole numbers stay whole, trade-in fractions show one decimal (6.6). */
export function cars(v: number): string {
  const r = Math.round(v * 10) / 10;
  return fmtN(r, Number.isInteger(r) ? 0 : 1);
}

export function liftPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "";
  return ` (${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%)`;
}

export function multiple(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v.toFixed(1)}×`;
}

export function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function Field({
  label,
  hint,
  value,
  onChange,
  error,
  prefix,
  suffix,
  placeholder,
  inputMode = "decimal",
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  inputMode?: "decimal" | "numeric" | "text";
}) {
  const id = useId();
  return (
    <div className="ps-field">
      <label htmlFor={id} className="ps-label">
        {label}
      </label>
      <div className={cn("ps-input-wrap", error && "has-error")}>
        {prefix ? <span className="ps-affix">{prefix}</span> : null}
        <input
          id={id}
          className="ps-input"
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix ? <span className="ps-affix">{suffix}</span> : null}
      </div>
      {error ? (
        <p id={`${id}-err`} className="ps-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="ps-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A worked-out number shown beside the input boxes (e.g. total gross per car). */
export function TotalBox({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  return (
    <div className="ps-field">
      <p className="ps-label">{label}</p>
      <div className="ps-total" aria-live="polite">
        {value == null ? "—" : fmt$(value)}
      </div>
      {hint ? <p className="ps-hint">{hint}</p> : null}
    </div>
  );
}

export function SavePdfButton() {
  return (
    <div className="ps-actions ps-no-print">
      <button type="button" className="pc-pill" onClick={() => window.print()}>
        Save as PDF
      </button>
      <p className="ps-hint">Opens the print window: choose &quot;Save as PDF&quot; as the printer.</p>
    </div>
  );
}

/** Header that only appears on the printed / PDF copy. */
export function PrintHeader({ title, date }: { title: string; date: string }) {
  return (
    <div className="ps-print-only ps-print-head">
      <p className="ps-print-title">{title}</p>
      <p className="ps-print-sub">Prepared by DealerACQ · {date}</p>
    </div>
  );
}
