"use client";

import { useEffect } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { brakePlusShare, commissionRate, type BrakePlusDeal } from "@/lib/brake-plus/compute";
import { fmtDate, fmtMoney } from "@/lib/brake-plus/format";

export type Drill = {
  title: string;
  deals: BrakePlusDeal[];
  /** Whose commission to show; null = whole store. */
  personId: string | null;
};

/** The cars behind a number, split into had / did not have Brake Plus. */
export default function DrillModal({
  drill,
  names,
  onClose,
}: {
  drill: Drill;
  names: Map<string, string>;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const groups = [
    { title: "Had Brake Plus", deals: drill.deals.filter((d) => d.brake_plus === true) },
    { title: "Did not have Brake Plus", deals: drill.deals.filter((d) => d.brake_plus === false) },
    { title: "Not answered", deals: drill.deals.filter((d) => d.brake_plus === null) },
  ].filter((g) => g.deals.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={drill.title}
        className="app-panel flex max-h-[85vh] w-full max-w-4xl flex-col"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold text-foreground">{drill.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            autoFocus
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-5">
          {groups.length === 0 && (
            <p className="text-sm text-muted-foreground">No cars in this period.</p>
          )}
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-sm font-semibold text-foreground">
                {g.title} ({g.deals.length})
              </h3>
              <div className="da-demo-table-scroll">
                <table className="da-demo-table">
                  <thead>
                    <tr>
                      <th>Stock #</th>
                      <th>Customer</th>
                      <th>Vehicle</th>
                      <th>Salesperson</th>
                      <th>Sold</th>
                      <th>Closed</th>
                      <th className="r">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.deals.map((d) => {
                      const mine = drill.personId
                        ? d.splits.filter((s) => s.salesperson_id === drill.personId)
                        : d.splits;
                      const credit = mine.reduce((sum, s) => sum + brakePlusShare(s), 0);
                      const people = d.splits.map((s) => {
                        const name = names.get(s.salesperson_id) ?? "Unknown";
                        return d.brake_plus && d.splits.length > 1
                          ? `${name} ${Math.round(brakePlusShare(s) * 100)}%`
                          : name;
                      });
                      const closedOn = d.status === "closed" ? d.closed_on : null;
                      return (
                        <tr key={d.id}>
                          <td className="strong">
                            <Link
                              href={`/app/deals/${d.id}/edit`}
                              className="text-[var(--da-blue)] hover:underline"
                            >
                              {d.stock_number || "Open deal"}
                            </Link>
                          </td>
                          <td>{d.customer_last_name || "—"}</td>
                          <td>{d.vehicle}</td>
                          <td>{people.join(", ") || "—"}</td>
                          <td>{fmtDate(d.sale_date)}</td>
                          <td>{closedOn ? fmtDate(closedOn) : "Not yet"}</td>
                          <td className="r">
                            {!d.brake_plus
                              ? "—"
                              : closedOn
                                ? fmtMoney(credit * commissionRate(closedOn))
                                : "When closed"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
