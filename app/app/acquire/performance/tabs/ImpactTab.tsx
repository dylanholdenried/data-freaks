"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { AcqPurchase } from "@/lib/acquire/types";
import {
  computeImpact,
  impactGaps,
  type ImpactCompare,
  type ImpactDeal,
  type ImpactMonth,
  type ImpactStats,
  type ImpactStore,
} from "@/lib/acquire/impact";

/** What the page loads for this tab. */
export type ImpactData = {
  today: string;
  /** Each store's DealerACQ start date (null = not started). */
  starts: Record<string, string | null>;
  deals: ImpactDeal[];
};
import { fmt$, fmtN, fmtPct } from "@/app/app/profit-center/format";

type Better = "up" | "down";

const ROWS: {
  key: keyof ImpactStats;
  label: string;
  kind: "$" | "n" | "pct" | "days";
  better: Better;
}[] = [
  { key: "perMonth", label: "Cars sold a month", kind: "n", better: "up" },
  { key: "grossPerMonth", label: "Gross a month (front + back)", kind: "$", better: "up" },
  { key: "avgTotal", label: "Gross per car", kind: "$", better: "up" },
  { key: "avgFront", label: "Avg front", kind: "$", better: "up" },
  { key: "avgBack", label: "Avg back", kind: "$", better: "up" },
  { key: "avgDays", label: "Avg days to sell", kind: "days", better: "down" },
  { key: "over60Pct", label: "Sold after 60 days", kind: "pct", better: "down" },
  { key: "tradePct", label: "Deals with a trade", kind: "pct", better: "up" },
];

function show(v: number | null, kind: "$" | "n" | "pct" | "days"): string {
  if (v == null) return "—";
  if (kind === "$") return fmt$(v);
  if (kind === "pct") return fmtPct(v);
  if (kind === "days") return `${fmtN(v, 0)}d`;
  return fmtN(v, 0);
}

function showDelta(v: number | null, kind: "$" | "n" | "pct" | "days"): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (kind === "$") return `${sign}${fmt$(a)}`;
  if (kind === "pct") return `${sign}${a.toFixed(0)} pts`;
  if (kind === "days") return `${sign}${fmtN(a, 0)}d`;
  return `${sign}${fmtN(a, 0)}`;
}

function tone(delta: number | null, better: Better, kind: "$" | "n" | "pct" | "days"): string | undefined {
  if (delta == null) return undefined;
  const tiny = kind === "$" ? 25 : kind === "pct" ? 1 : 0.5;
  if (Math.abs(delta) < tiny) return undefined;
  return (delta > 0) === (better === "up") ? "green" : "red";
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export default function ImpactTab({
  data,
  purchases,
  stores,
}: {
  data: ImpactData | null;
  purchases: AcqPurchase[];
  /** The selected stores. */
  stores: { id: string; name: string }[];
}) {
  const [compare, setCompare] = useState<ImpactCompare>("last_year");
  const impactStores: ImpactStore[] = useMemo(
    () => stores.map((s) => ({ id: s.id, name: s.name, start: data?.starts[s.id] ?? null })),
    [stores, data]
  );
  const impact = useMemo(
    () =>
      data
        ? computeImpact({ deals: data.deals, purchases, stores: impactStores, today: data.today, compare })
        : null,
    [data, purchases, impactStores, compare]
  );
  const gaps = useMemo(
    () => (data ? impactGaps({ purchases, stores: impactStores, today: data.today }) : null),
    [data, purchases, impactStores]
  );

  if (!data) {
    return <p className="pc-muted">Loading Pre-Owned history…</p>;
  }
  if (!impact) {
    return (
      <section className="pc-panel">
        <p className="pc-panel-label">Impact</p>
        <p className="pc-muted">
          DealerACQ hasn&apos;t started at {stores.length === 1 ? "this store" : "these stores"} yet. Once
          DealerACQ has a start date here, this tab compares the Pre-Owned department before and since.
        </p>
      </section>
    );
  }
  const beforeLabel = impact.compare === "last_year" ? "Last year" : "Before";
  const storeNames = listNames(impact.included.map((s) => s.name));

  const b = impact.before.stats;
  const s = impact.since.stats;
  // Changes are taken between the numbers as shown, so 36% → 36% never reads "+1 pts".
  const delta = (k: keyof ImpactStats) => {
    const x = s[k];
    const y = b[k];
    if (x == null || y == null) return null;
    return Math.round(x) - Math.round(y);
  };
  const monthsSince = impact.sinceDays / 30.4;
  const grossLift = delta("grossPerMonth");
  const carLift = delta("perMonth");
  const acq = impact.acquire;
  const auction = impact.bySource.find((r) => /auction/i.test(r.source));

  return (
    <div className="space-y-4">
      <section className="pc-panel">
        <p className="pc-panel-label">Since DealerACQ started</p>
        <p className="impact-lede">
          {impact.sameStart ? (
            <>
              DealerACQ started at {storeNames} on <strong>{fmtDate(impact.start)}</strong>,{" "}
              {monthsSince >= 1.5 ? `about ${Math.round(monthsSince)} months ago` : `${impact.sinceDays} days ago`}.
            </>
          ) : (
            <>
              DealerACQ started at {storeNames} on different days, the first on{" "}
              <strong>{fmtDate(impact.start)}</strong>. Each store is measured from its own start date.
            </>
          )}{" "}
          {impact.compare === "last_year"
            ? `Pre-Owned results since then, against the same months a year earlier (${fmtDate(impact.before.from)} – ${fmtDate(impact.before.to)}), so the seasons match.`
            : `Pre-Owned results since then, against the ${fmtN(impact.before.days, 0)} days just before (${fmtDate(impact.before.from)} – ${fmtDate(impact.before.to)}).`}
        </p>
        <div className="impact-compare" role="group" aria-label="Compare with">
          <span className="pc-muted">Compare with:</span>
          <button
            type="button"
            className={cn("pc-pill", impact.compare === "last_year" && "is-active")}
            aria-pressed={impact.compare === "last_year"}
            disabled={!impact.lastYearAvailable}
            onClick={() => setCompare("last_year")}
            title={impact.lastYearAvailable ? undefined : "Not enough deal history a year back"}
          >
            Same months last year
          </button>
          <button
            type="button"
            className={cn("pc-pill", impact.compare === "before" && "is-active")}
            aria-pressed={impact.compare === "before"}
            onClick={() => setCompare("before")}
          >
            Months just before
          </button>
          {!impact.lastYearAvailable ? (
            <span className="pc-muted">Last year isn&apos;t available: the deal history doesn&apos;t reach back that far.</span>
          ) : null}
        </div>
        <div className="pc-kpi-grid impact-hero">
          <div className="pc-kpi">
            <div className="pc-kpi-label">Gross a month</div>
            <div className={cn("pc-kpi-value", tone(grossLift, "up", "$"))}>{showDelta(grossLift, "$")}</div>
            <div className="pc-kpi-sub">
              {show(b.grossPerMonth, "$")} → {show(s.grossPerMonth, "$")}
            </div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">Cars sold a month</div>
            <div className={cn("pc-kpi-value", tone(carLift, "up", "n"))}>{showDelta(carLift, "n")}</div>
            <div className="pc-kpi-sub">
              {show(b.perMonth, "n")} → {show(s.perMonth, "n")}
            </div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">DealerACQ cars sold</div>
            <div className="pc-kpi-value">{fmtN(acq.sold)}</div>
            <div className="pc-kpi-sub">{show(acq.perMonth, "n")} a month</div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">DealerACQ gross per car</div>
            <div className="pc-kpi-value amber">{show(acq.avgTotal, "$")}</div>
            <div className="pc-kpi-sub">
              {auction?.avgTotal != null && acq.avgTotal != null
                ? `${showDelta(acq.avgTotal - auction.avgTotal, "$")} vs auction cars`
                : `${show(acq.avgFront, "$")} front · ${show(acq.avgBack, "$")} back`}
            </div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">DealerACQ trade %</div>
            <div className="pc-kpi-value">{show(acq.tradePct, "pct")}</div>
            <div className="pc-kpi-sub">vs {show(impact.others.tradePct, "pct")} on other cars</div>
          </div>
        </div>
        {impact.excluded.length ? (
          <p className="pc-muted impact-note">
            Not included: {listNames(impact.excluded.map((s) => s.name))} (no DealerACQ start date yet).
          </p>
        ) : null}
        {impact.sinceDays < 60 ? (
          <p className="pc-muted impact-note">
            Early days: under two months of DealerACQ cars, so these numbers will move.
          </p>
        ) : null}
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">Pre-Owned department: before vs since</p>
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>
                  {beforeLabel}
                  <span className="impact-th-sub">
                    {fmtDate(impact.before.from)} – {fmtDate(impact.before.to)}
                  </span>
                </th>
                <th>
                  Since
                  <span className="impact-th-sub">
                    {fmtDate(impact.since.from)} – {fmtDate(impact.since.to)}
                  </span>
                </th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const d = delta(r.key);
                return (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{show(b[r.key], r.kind)}</td>
                    <td>{show(s[r.key], r.kind)}</td>
                    <td className={cn("impact-delta", tone(d, r.better, r.kind))}>{showDelta(d, r.kind)}</td>
                  </tr>
                );
              })}
              <tr className="impact-muted-row">
                <td>Cars sold</td>
                <td>{fmtN(b.sold)}</td>
                <td>{fmtN(s.sold)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="pc-muted impact-note">
          Every Pre-Owned sale at {storeNames}, whatever its source. DealerACQ cars count their days from the
          day they were bought, shipping included.
        </p>
      </section>

      {gaps && (gaps.missingPurchaseDate > 0 || gaps.quietStores.length > 0) ? (
        <section className="pc-panel impact-gaps">
          <p className="pc-panel-label">Worth fixing first</p>
          <ul className="pc-muted">
            {gaps.missingPurchaseDate > 0 ? (
              <li>
                {gaps.missingPurchaseDate} DealerACQ purchase{gaps.missingPurchaseDate === 1 ? " has" : "s have"} no
                purchase date (Acquire → Purchases).
              </li>
            ) : null}
            {gaps.quietStores.map((s) => (
              <li key={s.name}>
                {s.name}:{" "}
                {s.lastPurchase
                  ? `no DealerACQ purchase entered since ${fmtDate(s.lastPurchase)}.`
                  : "no DealerACQ purchases entered yet."}{" "}
                Cars bought but not entered don&apos;t count as DealerACQ cars here.
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <MonthlyChart months={impact.months} />

      <section className="pc-panel">
        <p className="pc-panel-label">Since DealerACQ started: by where the car came from</p>
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Sold</th>
                <th>Front</th>
                <th>Back</th>
                <th>Total</th>
                <th>Total gross</th>
                <th>Days</th>
                <th>After 60d</th>
                <th>Trade %</th>
              </tr>
            </thead>
            <tbody>
              {impact.bySource.map((r) => (
                <tr key={r.source} className={cn(r.isAcquire && "impact-acq-row")}>
                  <td>{r.source}</td>
                  <td>{fmtN(r.sold)}</td>
                  <td>{show(r.avgFront, "$")}</td>
                  <td>{show(r.avgBack, "$")}</td>
                  <td>{show(r.avgTotal, "$")}</td>
                  {/* Average total gross × cars sold. */}
                  <td>{show(r.avgTotal == null ? null : r.avgTotal * r.sold, "$")}</td>
                  <td>{show(r.avgDays, "days")}</td>
                  <td>{show(r.over60Pct, "pct")}</td>
                  <td>{show(r.tradePct, "pct")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MonthlyChart({ months }: { months: ImpactMonth[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...months.map((m) => m.acquire + m.other));
  const h = 180;
  const hovered = hover == null ? null : months[hover];

  return (
    <section className="pc-panel">
      <div className="impact-chart-head">
        <p className="pc-panel-label">Pre-Owned cars sold each month</p>
        <div className="impact-legend">
          <span>
            <i className="impact-swatch is-other" /> Other sources
          </span>
          <span>
            <i className="impact-swatch is-acq" /> DealerACQ
          </span>
          <button type="button" className="pc-pill is-soft" onClick={() => setAsTable((v) => !v)}>
            {asTable ? "Show chart" : "Show table"}
          </button>
        </div>
      </div>
      {asTable ? (
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Other sources</th>
                <th>DealerACQ</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td>
                    {monthLabel(m.month)} {m.month.slice(0, 4)}
                    {m.partial ? " (part of the month)" : ""}
                    {m.isStart ? " · DealerACQ starts" : ""}
                  </td>
                  <td>{fmtN(m.other)}</td>
                  <td>{fmtN(m.acquire)}</td>
                  <td>{fmtN(m.other + m.acquire)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="impact-chart" onMouseLeave={() => setHover(null)}>
          <div className="impact-bars" style={{ height: h }}>
            {months.map((m, i) => {
              const total = m.acquire + m.other;
              return (
                <div
                  key={m.month}
                  className={cn("impact-col", m.partial && "is-partial", hover === i && "is-hover")}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  tabIndex={0}
                  aria-label={`${monthLabel(m.month)} ${m.month.slice(0, 4)}: ${total} sold, ${m.acquire} DealerACQ`}
                >
                  {m.isStart ? <span className="impact-start">DealerACQ starts</span> : null}
                  <div className="impact-stack" style={{ height: `${(total / max) * 100}%` }}>
                    {m.acquire > 0 ? (
                      <div className="impact-seg is-acq" style={{ flexGrow: m.acquire }} />
                    ) : null}
                    {m.other > 0 ? <div className="impact-seg is-other" style={{ flexGrow: m.other }} /> : null}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="impact-axis">
            {months.map((m) => (
              <span key={m.month}>{m.partial ? `${monthLabel(m.month)}*` : monthLabel(m.month)}</span>
            ))}
          </div>
          <p className="pc-muted impact-note">
            {hovered
              ? `${monthLabel(hovered.month)} ${hovered.month.slice(0, 4)}${hovered.partial ? " (part of the month)" : ""}: ${fmtN(
                  hovered.acquire + hovered.other
                )} sold · ${fmtN(hovered.acquire)} DealerACQ · ${fmtN(hovered.other)} other sources`
              : "* Part of a month only (the window starts or ends partway in). Hover a month for its numbers."}
          </p>
        </div>
      )}
    </section>
  );
}
