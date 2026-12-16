import { milesBandIds } from "./milesBands";
import type { BuySheetSegment, CellCohort } from "./types";

type LinkContext = {
  /** The store to show, or null for every store (when pooling). */
  storeId: string | null;
  /** The pre-owned department name, so new-car deals stay out. */
  department: string | null;
};

function years(from: number, to: number): string {
  const out: number[] = [];
  for (let y = from; y <= to; y++) out.push(y);
  return out.join(",");
}

function base(g: BuySheetSegment, ctx: LinkContext): URLSearchParams {
  const q = new URLSearchParams();
  q.set("focus", "model");
  q.set("make", g.make);
  q.set("model", g.dealModel);
  q.set("preset", "last_12_months");
  if (ctx.storeId) q.set("store", ctx.storeId);
  if (ctx.department) q.set("department", ctx.department);
  return q;
}

/** Profit Center deals behind one sweet-spot score, with its years and miles already chosen. */
export function cohortDealsHref(
  g: BuySheetSegment,
  cohort: CellCohort,
  ctx: LinkContext
): string {
  const q = base(g, ctx);
  q.set("years", years(cohort.yearFrom, cohort.yearTo));
  q.set("miles", milesBandIds(cohort.milesFrom, cohort.milesTo).join(","));
  return `/app/profit-center/cohort?${q.toString()}`;
}

/** Profit Center deals for the whole line (all miles). */
export function lineDealsHref(
  g: BuySheetSegment,
  ctx: LinkContext,
  currentYear: number
): string {
  const q = base(g, ctx);
  const to = g.years.to ?? currentYear + 1;
  const from = g.years.from ?? to - 20;
  q.set("years", years(from, to));
  return `/app/profit-center/cohort?${q.toString()}`;
}
