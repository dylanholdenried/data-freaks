"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AGE_BUCKETS, AGE_BUCKET_COLORS, IC, type AgeBucket } from "@/lib/inventory-command/midmo";
import { formatMoney } from "@/lib/acquire/cost";
import {
  AGED_DAYS,
  ALARM_AGED_PCT,
  ALARM_WATER_GAP,
  SCORE_BUY,
  SCORE_CAUTION,
  SCORE_MIN_SOLD,
  SCORECARD_WINDOWS,
  buildSourceScorecard,
  scorecardWindowLabel,
  type ScorecardFilter,
  type ScorecardPurchase,
  type ScorecardRow,
  type ScorecardVerdict,
  type ScorecardWindow,
} from "@/lib/acquire/source-scorecard";

type SortKey =
  | "label"
  | "score"
  | "soldCount"
  | "avgTotal"
  | "avgTurn"
  | "units"
  | "dollarsTiedUp"
  | "pctAged"
  | "avgWater"
  | "agedExposure"
  | "daysSupply"
  | "arbPct";

function sortValue(r: ScorecardRow, k: SortKey): number | string | null {
  switch (k) {
    case "label":
      return r.label.toLowerCase();
    case "score":
      return r.score;
    case "soldCount":
      return r.sold.soldCount;
    case "avgTotal":
      return r.sold.avgTotal;
    case "avgTurn":
      return r.sold.avgTurn;
    case "units":
      return r.onHand.units;
    case "dollarsTiedUp":
      return r.onHand.dollarsTiedUp;
    case "pctAged":
      return r.onHand.pctAged;
    case "avgWater":
      return r.onHand.avgWater;
    case "agedExposure":
      return r.onHand.agedExposure;
    case "daysSupply":
      return r.daysSupply;
    case "arbPct":
      return r.arbPct;
  }
}

function sortRows(rows: ScorecardRow[], k: SortKey, dir: "asc" | "desc"): ScorecardRow[] {
  return [...rows].sort((a, b) => {
    const av = sortValue(a, k);
    const bv = sortValue(b, k);
    // Blanks always sink to the bottom.
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    const cmp = typeof av === "string" ? av.localeCompare(String(bv)) : av - (bv as number);
    return dir === "asc" ? cmp : -cmp;
  });
}

function signedMoney(n: number | null): string {
  if (n == null) return "—";
  return n > 0 ? `+${formatMoney(n)}` : formatMoney(n);
}

function pct(n: number | null, digits = 0): string {
  return n == null ? "—" : `${n.toFixed(digits)}%`;
}

function days(n: number | null): string {
  return n == null ? "—" : `${Math.round(n)}d`;
}

const tone = {
  money: (n: number | null) => (n == null || n === 0 ? IC.muted : n > 0 ? IC.green : IC.red),
  /** Recon over estimate is bad. */
  variance: (n: number | null) => (n == null || n === 0 ? IC.muted : n > 0 ? IC.red : IC.green),
  ctm: (n: number | null) => (n == null ? IC.muted : n <= 85 ? IC.green : n <= 90 ? IC.yellow : IC.red),
  aged: (n: number | null) => (n == null || n === 0 ? IC.muted : n > 25 ? IC.red : IC.yellow),
  supply: (n: number | null) => (n == null ? IC.muted : n <= 45 ? IC.green : n <= 60 ? IC.yellow : IC.red),
  rate: (n: number | null) => (n == null || n === 0 ? IC.muted : n >= 10 ? IC.red : IC.yellow),
};

const VERDICT_STYLE: Record<ScorecardVerdict, { label: string; color: string }> = {
  buy: { label: "Buy", color: IC.green },
  caution: { label: "Caution", color: IC.yellow },
  pause: { label: "Pause", color: IC.red },
  small_sample: { label: "Small sample", color: IC.muted },
};

function scoreTone(score: number | null): string {
  if (score == null) return IC.muted;
  if (score >= SCORE_BUY) return IC.green;
  if (score >= SCORE_CAUTION) return IC.yellow;
  return IC.red;
}

function scoreTitle(r: ScorecardRow): string {
  if (r.score == null) return `Not scored: fewer than ${SCORE_MIN_SOLD} cars sold in this window.`;
  const parts = r.scoreParts.map((p) => `${p.label}: ${Math.round(p.score)} (weight ${p.weight})`);
  return [`Score ${Math.round(r.score)} — 50 = group average`, ...parts].join("\n");
}

function VerdictBadge({ row }: { row: ScorecardRow }) {
  const s = VERDICT_STYLE[row.verdict];
  return (
    <span
      title={row.verdictReasons.join("\n")}
      className="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
      style={{ color: s.color, border: `1px solid ${s.color}66`, background: `${s.color}1a` }}
    >
      {s.label}
    </span>
  );
}

function AgeBuckets({
  row,
  onPick,
}: {
  row: ScorecardRow;
  onPick: (bucket: AgeBucket | null) => void;
}) {
  const total = row.onHand.units;
  return (
    <div className="min-w-[180px]">
      <div className="mb-1 flex h-1.5 overflow-hidden rounded-full" style={{ background: IC.line }}>
        {total > 0
          ? AGE_BUCKETS.map((b) =>
              row.onHand.buckets[b] > 0 ? (
                <div
                  key={b}
                  style={{
                    width: `${(row.onHand.buckets[b] / total) * 100}%`,
                    background: AGE_BUCKET_COLORS[b],
                  }}
                />
              ) : null
            )
          : null}
      </div>
      <div className="flex justify-between gap-1">
        {AGE_BUCKETS.map((b) => {
          const n = row.onHand.buckets[b];
          return (
            <button
              key={b}
              type="button"
              disabled={n === 0}
              onClick={(e) => {
                e.stopPropagation();
                onPick(b);
              }}
              title={`${n} car${n === 1 ? "" : "s"} ${b} days since purchase. Click to view.`}
              className="rounded px-1 text-[11px] tabular-nums enabled:hover:bg-white/10"
              style={{ color: n > 0 ? AGE_BUCKET_COLORS[b] : IC.muted, fontWeight: n > 0 ? 700 : 400 }}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SourceScorecard({
  purchases,
  onDrillDown,
}: {
  purchases: ScorecardPurchase[];
  onDrillDown: (filter: ScorecardFilter) => void;
}) {
  const [win, setWin] = useState<ScorecardWindow>(90);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const rows = useMemo(() => buildSourceScorecard(purchases, win), [purchases, win]);
  const sorted = useMemo(() => sortRows(rows, sortKey, sortDir), [rows, sortKey, sortDir]);

  function toggleSort(k: SortKey) {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "label" ? "asc" : "desc");
    }
  }

  function toggleExpand(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function drill(row: ScorecardRow, bucket: AgeBucket | null) {
    const base = row.seller ? labelFor(row) : row.label;
    onDrillDown({
      source_type: row.source_type,
      seller: row.seller,
      bucket,
      label: bucket ? `${base} · ${bucket} days` : base,
    });
  }

  const sortTh = (k: SortKey, label: string, title?: string) => (
    <th className="px-2 py-2 text-right font-semibold" title={title}>
      <button type="button" onClick={() => toggleSort(k)} className="whitespace-nowrap hover:underline">
        {label}
        {sortKey === k ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  const th = (label: string, title?: string) => (
    <th className="whitespace-nowrap px-2 py-2 text-right font-semibold" title={title}>
      {label}
    </th>
  );

  const soldCols = 7;
  const onHandCols = 11;
  const qualityCols = 2;

  function renderRow(r: ScorecardRow, isSeller: boolean) {
    const isOpen = expanded.has(r.key);
    const small = r.verdict === "small_sample";
    const td = "px-2 py-2 text-right tabular-nums whitespace-nowrap";
    const unitsTitle = `${r.onHand.notFrontline} not yet frontline · ${r.onHand.frontline} frontline / pending sale · ${r.onHand.problem} wholesale / arbitration`;
    return (
      <tr
        key={r.key}
        className="border-t"
        style={{
          borderColor: IC.line,
          background: isSeller ? IC.rowAlt : undefined,
          opacity: small ? 0.7 : 1,
        }}
      >
        <td className="sticky left-0 z-10 px-2 py-2 text-left" style={{ background: isSeller ? IC.rowAlt : IC.panel }}>
          <div className="flex items-center gap-1" style={{ paddingLeft: isSeller ? 20 : 0 }}>
            {!isSeller && r.sellers.length ? (
              <button
                type="button"
                onClick={() => toggleExpand(r.key)}
                aria-label={isOpen ? "Hide sellers" : "Show sellers"}
                className="rounded p-0.5 hover:bg-white/10"
              >
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            ) : (
              <span className="inline-block w-5" />
            )}
            <span className={isSeller ? "" : "font-semibold"} style={{ color: IC.text }}>
              {r.label}
            </span>
          </div>
        </td>
        <td className="px-2 py-2 text-left">
          <VerdictBadge row={r} />
        </td>
        <td
          className={`${td} font-semibold`}
          style={{ color: scoreTone(r.score) }}
          title={scoreTitle(r)}
        >
          {r.score == null ? "—" : Math.round(r.score)}
        </td>

        {/* Sold */}
        <td className={`${td} border-l`} style={{ borderColor: IC.border, color: IC.text }}>
          {r.sold.soldCount}
        </td>
        <td className={td} style={{ color: tone.money(r.sold.avgFront) }}>{formatMoney(r.sold.avgFront)}</td>
        <td className={td} style={{ color: tone.money(r.sold.avgBack) }}>{formatMoney(r.sold.avgBack)}</td>
        <td className={`${td} font-semibold`} style={{ color: tone.money(r.sold.avgTotal) }}>
          {formatMoney(r.sold.avgTotal)}
        </td>
        <td className={td} style={{ color: IC.text }}>{days(r.sold.avgTurn)}</td>
        <td className={td} style={{ color: IC.text }}>
          {pct(r.sold.wholesalePct)}
          {r.sold.wholesaleCount ? (
            <span style={{ color: tone.money(r.sold.avgWholesaleGross) }}>
              {" "}({formatMoney(r.sold.avgWholesaleGross)})
            </span>
          ) : null}
        </td>
        <td className={td} style={{ color: tone.variance(r.sold.recon.avgVariance) }}>
          {signedMoney(r.sold.recon.avgVariance)}
        </td>

        {/* On hand */}
        <td className={`${td} border-l font-semibold`} style={{ borderColor: IC.border, color: IC.text }} title={unitsTitle}>
          {r.onHand.units ? (
            <button type="button" onClick={() => drill(r, null)} className="hover:underline">
              {r.onHand.units}
            </button>
          ) : (
            0
          )}
        </td>
        <td className={td} style={{ color: IC.text }}>
          {r.onHand.units ? formatMoney(r.onHand.dollarsTiedUp) : "—"}
        </td>
        <td className={td} style={{ color: IC.text }}>{days(r.onHand.avgAge)}</td>
        <td className="px-2 py-2">
          {r.onHand.units ? <AgeBuckets row={r} onPick={(b) => drill(r, b)} /> : null}
        </td>
        <td className={td} style={{ color: tone.aged(r.onHand.pctAged) }}>{pct(r.onHand.pctAged)}</td>
        <td className={td} style={{ color: tone.ctm(r.onHand.avgCtm) }}>{pct(r.onHand.avgCtm, 1)}</td>
        <td className={`${td} font-semibold`} style={{ color: tone.money(r.onHand.avgWater) }}>
          {signedMoney(r.onHand.avgWater)}
        </td>
        <td className={td} style={{ color: tone.money(r.onHand.avgBookDrift) }}>
          {signedMoney(r.onHand.avgBookDrift)}
        </td>
        <td className={td} style={{ color: tone.money(r.onHand.agedExposure) }}>
          {signedMoney(r.onHand.agedExposure)}
        </td>
        <td className={td} style={{ color: tone.variance(r.onHand.recon.avgVariance) }}>
          {signedMoney(r.onHand.recon.avgVariance)}
        </td>
        <td className={td} style={{ color: tone.supply(r.daysSupply) }}>
          {r.daysSupply == null ? (r.onHand.units ? "No sales" : "—") : days(r.daysSupply)}
        </td>

        {/* Quality */}
        <td
          className={`${td} border-l`}
          style={{ borderColor: IC.border, color: tone.rate(r.arbPct) }}
          title={`${r.arbCount} of ${r.boughtInWindow} bought in this window went to arbitration`}
        >
          {pct(r.arbPct)}
        </td>
        <td
          className={td}
          style={{ color: tone.rate(r.unwindPct) }}
          title={`${r.unwindCount} of ${r.boughtInWindow} bought in this window were unwound`}
        >
          {pct(r.unwindPct)}
        </td>
      </tr>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: IC.muted }}>
          Sold results for the window next to what we still own today. Age counts from purchase date.
          Click a unit count or age bucket to see those cars.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SCORECARD_WINDOWS.map((w) => (
            <button
              key={String(w)}
              type="button"
              onClick={() => setWin(w)}
              className="rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{
                background: win === w ? IC.blue : IC.rowAlt,
                color: win === w ? "#fff" : IC.muted,
                border: `1px solid ${win === w ? IC.blue : IC.border}`,
              }}
            >
              {w === "all" ? "All" : `${w}d`}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm" style={{ color: IC.muted }}>
          No purchases sold in this window or on hand for the selected stores.
        </p>
      ) : (
        <>
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              onClick={() => setExpanded(new Set(rows.map((r) => r.key)))}
              className="rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{ background: IC.rowAlt, color: IC.muted, border: `1px solid ${IC.border}` }}
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={() => setExpanded(new Set())}
              className="rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{ background: IC.rowAlt, color: IC.muted, border: `1px solid ${IC.border}` }}
            >
              Collapse all
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border" style={{ borderColor: IC.border }}>
            <table className="w-full text-xs" style={{ color: IC.text }}>
              <thead style={{ background: IC.rowAlt, color: IC.muted }}>
                <tr className="text-[10px] uppercase tracking-[0.14em]">
                  <th colSpan={3} className="sticky left-0 z-10 px-2 pt-2 text-left" style={{ background: IC.rowAlt }} />
                  <th colSpan={soldCols} className="border-l px-2 pt-2 text-left" style={{ borderColor: IC.border, color: IC.green }}>
                    Sold · {scorecardWindowLabel(win).toLowerCase()}
                  </th>
                  <th colSpan={onHandCols} className="border-l px-2 pt-2 text-left" style={{ borderColor: IC.border, color: IC.orange }}>
                    On hand today
                  </th>
                  <th colSpan={qualityCols} className="border-l px-2 pt-2 text-left" style={{ borderColor: IC.border }}>
                    Problems
                  </th>
                </tr>
                <tr>
                  <th className="sticky left-0 z-10 px-2 py-2 text-left font-semibold" style={{ background: IC.rowAlt }}>
                    <button type="button" onClick={() => toggleSort("label")} className="hover:underline">
                      Source{sortKey === "label" ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                  <th
                    className="px-2 py-2 text-left font-semibold"
                    title={`From the score: Buy ${SCORE_BUY}+, Caution ${SCORE_CAUTION}–${SCORE_BUY - 1}, Pause under ${SCORE_CAUTION}. Inventory alarms override it: more than ${ALARM_AGED_PCT}% of on-hand over 60 days, or average MMR water more than $${ALARM_WATER_GAP.toLocaleString()} worse than the group. One alarm caps a Buy at Caution; both mean Pause. Needs ${SCORE_MIN_SOLD}+ cars sold in the window. Hover a badge for the reason.`}
                  >
                    Verdict
                  </th>
                  {sortTh(
                    "score",
                    "Score",
                    "0–100, where 50 = your group's average. 75% sales (gross 35, turn 20, wholesale loss 10, arbitration + unwinds 10), 25% current inventory (% over 60 days 15, MMR water 10). Hover a score for its breakdown."
                  )}
                  {sortTh("soldCount", "Sold")}
                  {th("Avg Front")}
                  {th("Avg Back")}
                  {sortTh("avgTotal", "Avg Total")}
                  {sortTh("avgTurn", "Avg Turn", "Days from purchase to sale")}
                  {th("Whsl %", "Share of sales that were wholesaled (average wholesale gross in brackets)")}
                  {th("Recon vs Est", "Average actual recon minus estimate on sold cars (+ = over estimate)")}
                  {sortTh("units", "Units", "Unsold cars still in the pipeline (excludes Demo)")}
                  {sortTh("dollarsTiedUp", "$ Tied Up", "Current cost of on-hand units")}
                  {th("Avg Age")}
                  <th className="whitespace-nowrap px-2 py-2 text-left font-semibold">
                    <div className="flex justify-between gap-1 text-[10px]">
                      {AGE_BUCKETS.map((b) => (
                        <span key={b}>{b}</span>
                      ))}
                    </div>
                  </th>
                  {sortTh("pctAged", `% ${AGED_DAYS}+`, `Share of on-hand units over ${AGED_DAYS} days since purchase`)}
                  {th("Avg CTM", "Average cost to market from the latest inventory upload")}
                  {sortTh("avgWater", "Avg MMR Water", "Average current MMR minus current cost (negative = upside down)")}
                  {th("Book Drift", "Average MMR now minus MMR on the day we bought it")}
                  {sortTh("agedExposure", "Aged Water", `Total MMR water on units over ${AGED_DAYS} days: roughly the hit if they went to auction today`)}
                  {th("Recon vs Est", "Average actual recon minus estimate on on-hand cars (+ = over estimate)")}
                  {sortTh("daysSupply", "Days Supply", "On-hand units ÷ daily sales pace in the window")}
                  {sortTh("arbPct", "Arb %", "Share of cars bought in the window that went to arbitration")}
                  {th("Unwind %", "Share of cars bought in the window that were unwound")}
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <Fragment key={r.key}>
                    {renderRow(r, false)}
                    {expanded.has(r.key)
                      ? sortRows(r.sellers, sortKey, sortDir).map((s) => renderRow(s, true))
                      : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );

  function labelFor(row: ScorecardRow): string {
    const parent = rows.find((r) => r.source_type === row.source_type);
    return parent ? `${parent.label} › ${row.label}` : row.label;
  }
}
