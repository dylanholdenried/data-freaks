"use client";

import { useState } from "react";
import type { InvTargets } from "@/lib/inventory-command/settings";
import { fmtNum } from "@/lib/inventory-command/format";
import { IC, ttlFailUnits } from "@/lib/inventory-command/midmo";
import type { InvUnitRow } from "@/lib/inventory-command/types";
import {
  colAge,
  colPhotos,
  colPrice,
  colSrp,
  colStock,
  colVdp,
  colVeh,
} from "../ui/columns";
import { IcKpi, IcPanel } from "../ui/primitives";
import { IcTable, type IcCol } from "../ui/IcTable";

type PhotoFilter = "full" | "temp" | "none";

export default function PhotosTab({
  units,
  targets,
}: {
  units: InvUnitRow[];
  targets: InvTargets;
}) {
  const [filter, setFilter] = useState<PhotoFilter | null>(null);

  const FULL_PHOTO_COUNT = targets.fullPhotoCount;
  const full = units.filter((u) => (u.ph ?? 0) >= FULL_PHOTO_COUNT);
  const temp = units.filter((u) => (u.ph ?? 0) > 0 && (u.ph ?? 0) < FULL_PHOTO_COUNT);
  const noPh = units.filter((u) => (u.ph ?? 0) === 0);
  const ttl = ttlFailUnits(units, targets).sort((a, b) => (b.srp ?? 0) - (a.srp ?? 0));
  const pctFull = units.length ? Math.round((full.length / units.length) * 100) : 0;

  const pills: { id: PhotoFilter; label: string; color: string; rows: InvUnitRow[] }[] = [
    { id: "full", label: "Full photos", color: IC.green, rows: full },
    { id: "temp", label: "Temp photos", color: IC.yellow, rows: temp },
    { id: "none", label: "No photos", color: IC.red, rows: noPh },
  ];
  const selected = pills.find((p) => p.id === filter) ?? null;
  const rows = selected ? selected.rows : ttl;

  const cols: IcCol<InvUnitRow>[] = [
    colStock(),
    colVeh(),
    colAge(),
    colPhotos(),
    colSrp(),
    colVdp(),
    {
      key: "spd",
      label: "SRP / Day",
      right: true,
      sortValue: (u) => (u.srp ?? 0) / Math.max(u.age ?? 1, 1),
      render: (u) => fmtNum((u.srp ?? 0) / Math.max(u.age ?? 1, 1), 1),
    },
    colPrice(),
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2.5">
        <IcKpi
          label={`Full photos (${FULL_PHOTO_COUNT}+)`}
          value={full.length}
          sub={`${pctFull}% of lot`}
          status="ok"
        />
        <IcKpi label={`Temp photos (1-${FULL_PHOTO_COUNT - 1})`} value={temp.length} status="warn" />
        <IcKpi label="No photos" value={noPh.length} status={noPh.length ? "bad" : "ok"} />
        <IcKpi
          label={`TTL fails (past day ${targets.ttlDays})`}
          value={ttl.length}
          sub="the accountability number"
          status={ttl.length ? "bad" : "ok"}
        />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {pills.map((p) => {
          const active = filter === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? null : p.id)}
              style={{
                borderRadius: 999,
                padding: "7px 14px",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.6,
                textTransform: "uppercase",
                cursor: "pointer",
                border: `1px solid ${p.color}`,
                background: active ? p.color : "transparent",
                color: active ? IC.darkText : p.color,
              }}
            >
              {p.label} ({fmtNum(p.rows.length)})
            </button>
          );
        })}
        {selected ? (
          <button
            type="button"
            onClick={() => setFilter(null)}
            className="text-[11px] underline"
            style={{ color: IC.muted, cursor: "pointer", background: "none", border: "none" }}
          >
            Clear — back to TTL violations
          </button>
        ) : null}
      </div>

      <IcPanel
        title={
          selected
            ? `${selected.label} — ${fmtNum(selected.rows.length)} units`
            : `TTL violations — past day ${targets.ttlDays} without full photos`
        }
        note={
          selected
            ? "click any column header to sort; click again to flip high/low"
            : "sorted by demand burned (SRP) — shoot the top of this list first"
        }
      >
        <IcTable cols={cols} rows={rows} defaultSort="srp" defaultDir="desc" maxH={520} />
        <p className="mt-2 text-[11px]" style={{ color: IC.muted }}>
          {selected
            ? `${fmtNum(rows.length)} units`
            : `${ttl.length} units · fix photos before price work on these.`}
        </p>
      </IcPanel>
    </div>
  );
}
