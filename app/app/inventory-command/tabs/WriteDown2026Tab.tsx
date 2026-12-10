"use client";

import { useMemo, useState } from "react";
import { fmtMoney, fmtMoneyCompact, fmtNum } from "@/lib/inventory-command/format";
import { IC } from "@/lib/inventory-command/midmo";
import type { InvUnitDetailRow } from "@/lib/inventory-command/types";
import {
  buildWriteDownRows,
  WRITE_DOWN_STATUS_LABEL,
  WRITE_DOWN_YEAR,
  writeDownTotals,
  type WriteDownDeal,
  type WriteDownListItem,
  type WriteDownRow,
  type WriteDownStatus,
} from "@/lib/inventory-command/write-down";
import { IcEmpty, IcKpi, IcPanel } from "../ui/primitives";
import { IcTable, type IcCol } from "../ui/IcTable";

const STATUS_COLOR: Record<WriteDownStatus, string> = {
  available: IC.blue,
  // Violet: not in the shared palette, and orange already means "Check deal".
  wholesale: "#B48CF2",
  pending: IC.yellow,
  sold: IC.green,
  missing: IC.red,
};

const STATUS_ORDER: Record<WriteDownStatus, number> = {
  available: 0,
  wholesale: 1,
  pending: 2,
  sold: 3,
  missing: 4,
};

type Filter = "all" | WriteDownStatus | "flagged";

function StatusPill({ row }: { row: WriteDownRow }) {
  const color = STATUS_COLOR[row.status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span
        style={{
          display: "inline-block",
          padding: "2px 8px",
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 700,
          color,
          border: `1px solid ${color}`,
        }}
      >
        {WRITE_DOWN_STATUS_LABEL[row.status]}
      </span>
      {row.flagged ? (
        <span
          title={`The registry has a closed deal${row.sale_date ? ` (sold ${row.sale_date})` : ""}, but the car is still on the inventory upload. The deal probably needs fixing.`}
          style={{
            display: "inline-block",
            padding: "2px 8px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            color: IC.darkText,
            background: IC.orange,
          }}
        >
          Check deal
        </span>
      ) : null}
    </span>
  );
}

function plColor(v: number | null): string | undefined {
  if (v == null) return IC.muted;
  return v < 0 ? IC.red : IC.green;
}

const COLS: IcCol<WriteDownRow>[] = [
  {
    key: "status",
    label: "Status",
    render: (r) => (r.stk === "__total" ? "" : <StatusPill row={r} />),
    sortValue: (r) => STATUS_ORDER[r.status] * 2 + (r.flagged ? 0 : 1),
  },
  { key: "age", label: "Age", right: true, render: (r) => r.age ?? "—", sortValue: (r) => r.age },
  { key: "stk", label: "Stock", bold: true, render: (r) => (r.stk === "__total" ? "Totals" : r.stk) },
  { key: "vin", label: "VIN", render: (r) => r.vin ?? "—" },
  { key: "ymm", label: "YMM", render: (r) => r.ymm ?? "—" },
  {
    key: "write_down",
    label: "Write Down",
    right: true,
    color: () => IC.red,
    render: (r) => fmtMoney(r.write_down),
  },
  { key: "pack", label: "Pack", right: true, render: (r) => fmtMoney(r.pack) },
  {
    key: "new_pl",
    label: "New P/L",
    right: true,
    color: (r) => plColor(r.new_pl),
    render: (r) => (r.new_pl == null ? "—" : fmtMoney(r.new_pl)),
  },
  {
    key: "total_pl",
    label: "Total P/L",
    right: true,
    bold: true,
    color: (r) => plColor(r.total_pl),
    render: (r) => (r.total_pl == null ? "—" : fmtMoney(r.total_pl)),
  },
];

export default function WriteDown2026Tab({
  units,
  snapshotDate,
  list,
  deals,
}: {
  units: InvUnitDetailRow[];
  snapshotDate: string | null;
  list: WriteDownListItem[];
  deals: WriteDownDeal[];
}) {
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo(
    () => buildWriteDownRows(list, units, deals, snapshotDate),
    [list, units, deals, snapshotDate]
  );

  const byStatus = useMemo(() => {
    const out = {} as Record<WriteDownStatus, ReturnType<typeof writeDownTotals>>;
    for (const s of Object.keys(STATUS_ORDER) as WriteDownStatus[]) {
      out[s] = writeDownTotals(rows.filter((r) => r.status === s));
    }
    return out;
  }, [rows]);
  const flaggedCount = rows.filter((r) => r.flagged).length;

  const shown = useMemo(
    () =>
      filter === "all"
        ? rows
        : filter === "flagged"
          ? rows.filter((r) => r.flagged)
          : rows.filter((r) => r.status === filter),
    [rows, filter]
  );
  const all = useMemo(() => writeDownTotals(rows), [rows]);
  const shownTotals = useMemo(() => writeDownTotals(shown), [shown]);

  if (list.length === 0) {
    return (
      <IcEmpty>No {WRITE_DOWN_YEAR} write-down list has been loaded for this store.</IcEmpty>
    );
  }

  const footer: WriteDownRow = {
    stk: "__total",
    status: "available",
    flagged: false,
    age: null,
    vin: `${fmtNum(shownTotals.units)} cars`,
    ymm: null,
    write_down: shownTotals.writeDown,
    pack: shownTotals.pack,
    new_pl: shownTotals.withDeal > 0 ? shownTotals.newPl : null,
    total_pl: shownTotals.withDeal > 0 ? shownTotals.totalPl : null,
    on_inventory: false,
    deal_status: null,
    sale_date: null,
  };

  const filters: { id: Filter; label: string; count: number; color: string }[] = [
    { id: "all", label: "All", count: rows.length, color: IC.text },
    ...(Object.keys(STATUS_ORDER) as WriteDownStatus[]).map((s) => ({
      id: s as Filter,
      label: WRITE_DOWN_STATUS_LABEL[s],
      count: byStatus[s].units,
      color: STATUS_COLOR[s],
    })),
    ...(flaggedCount > 0
      ? [{ id: "flagged" as Filter, label: "Check deal", count: flaggedCount, color: IC.orange }]
      : []),
  ];

  return (
    <div>
      <div
        className="mb-4 grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}
      >
        <IcKpi
          label="Cars on list"
          value={fmtNum(all.units)}
          sub={`${byStatus.available.units} available · ${byStatus.wholesale.units} wholesale · ${byStatus.pending.units} pending · ${byStatus.sold.units} sold · ${byStatus.missing.units} missing`}
        />
        <IcKpi label="Total write-down" value={fmtMoneyCompact(all.writeDown)} status="bad" />
        <IcKpi label="Total pack" value={fmtMoneyCompact(all.pack)} />
        <IcKpi
          label="New P/L (sold + pending)"
          value={fmtMoneyCompact(all.newPl)}
          sub={`${all.withDeal} cars with a deal`}
          status={all.newPl < 0 ? "bad" : "ok"}
        />
        <IcKpi
          label="Total P/L (sold + pending)"
          value={fmtMoneyCompact(all.totalPl)}
          sub="New P/L + pack − write-down"
          status={all.totalPl < 0 ? "bad" : "ok"}
        />
        {flaggedCount > 0 ? (
          <IcKpi
            label="Check deal"
            value={fmtNum(flaggedCount)}
            sub="Closed in registry, still on inventory"
            status="warn"
          />
        ) : null}
      </div>

      <IcPanel
        title={`${WRITE_DOWN_YEAR} write-down list`}
        note={`Status from the ${snapshotDate ?? "latest"} inventory upload and the sales registry · New P/L = front + back gross · Total P/L = New P/L + pack − write-down`}
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {filters.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  color: active ? IC.darkText : f.color,
                  background: active ? f.color : "transparent",
                  border: `1px solid ${f.color}`,
                }}
              >
                {f.label} · {f.count}
              </button>
            );
          })}
        </div>
        {shown.length === 0 ? (
          <IcEmpty>No cars in this group.</IcEmpty>
        ) : (
          <IcTable
            cols={COLS}
            rows={shown}
            defaultSort="status"
            defaultDir="asc"
            maxH={640}
            rowKey={(r) => r.stk}
            footer={footer}
          />
        )}
      </IcPanel>
    </div>
  );
}
