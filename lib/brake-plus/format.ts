import type { Range } from "./compute";

export function fmtDate(date: string, withYear = false): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function fmtRange(r: Range): string {
  return r.from === r.to ? fmtDate(r.from, true) : `${fmtDate(r.from)} – ${fmtDate(r.to, true)}`;
}

/** 1, 0.5, 0.25: whole cars stay whole. */
export function fmtUnits(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** Cents only when there are some. */
export function fmtMoney(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Math.abs(n - Math.round(n)) < 0.005 ? 0 : 2,
    maximumFractionDigits: Math.abs(n - Math.round(n)) < 0.005 ? 0 : 2,
  });
}
