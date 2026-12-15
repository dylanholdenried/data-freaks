"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2 } from "lucide-react";
import {
  DEFAULT_INV_SETTINGS,
  INV_SETTING_LIMITS,
  MAX_STOCK_PREFIXES,
  parseStockPrefixes,
  PURCHASE_SOURCE_MAX,
  validateInvSettings,
  type InvSettings,
  type InvTargets,
} from "@/lib/inventory-command/settings";
import { saveInventorySettings } from "./inventory-settings-actions";

const LBL = "text-xs font-medium text-muted-foreground";

type Banner = { kind: "ok" | "err"; msg: string } | null;

const FIELDS: { key: keyof InvTargets; label: string; help: string }[] = [
  { key: "stock", label: "Stock target (cars)", help: "The \"build to\" number on Overview." },
  { key: "turnDays", label: "Turn target (days)", help: "Average age should stay at or under this." },
  { key: "ttlDays", label: "Time to line (days)", help: "Days a car has to get its full photo set." },
  { key: "fullPhotoCount", label: "Full photo set", help: "Photos that count as fully merchandised." },
  { key: "staleDays", label: "Stale price (days)", help: "Days without a price change before it's stale." },
];

type Draft = { targets: Record<keyof InvTargets, string>; sourceName: string; prefixes: string };

function toDraft(s: InvSettings): Draft {
  return {
    targets: Object.fromEntries(
      FIELDS.map((f) => [f.key, String(s.targets[f.key])])
    ) as Draft["targets"],
    sourceName: s.purchase.sourceName,
    prefixes: s.purchase.stockPrefixes.join(", "),
  };
}

function fromDraft(d: Draft): InvSettings {
  const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
  return {
    targets: {
      stock: num(d.targets.stock),
      turnDays: num(d.targets.turnDays),
      ttlDays: num(d.targets.ttlDays),
      fullPhotoCount: num(d.targets.fullPhotoCount),
      staleDays: num(d.targets.staleDays),
    },
    purchase: {
      sourceName: d.sourceName.trim().replace(/\s+/g, " "),
      stockPrefixes: parseStockPrefixes(d.prefixes),
    },
  };
}

interface Props {
  selectedStoreId: string;
  /** Every store's settings; a store missing here uses the defaults. */
  initialSettings: Record<string, InvSettings>;
  canManage: boolean;
}

/** Inventory Command targets and the purchase stock rule for the selected store. */
export default function InventorySettingsSection({
  selectedStoreId,
  initialSettings,
  canManage,
}: Props) {
  const [saved, setSaved] = useState(initialSettings);
  const current = saved[selectedStoreId] ?? DEFAULT_INV_SETTINGS;
  const [draft, setDraft] = useState<Draft>(() => toDraft(current));
  const [banner, setBanner] = useState<Banner>(null);
  const [saving, setSaving] = useState(false);

  // A different store: show its settings. (After a save, handleSave sets the draft itself,
  // so the "saved" banner stays up.)
  useEffect(() => {
    setDraft(toDraft(saved[selectedStoreId] ?? DEFAULT_INV_SETTINGS));
    setBanner(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStoreId]);

  async function handleSave() {
    if (!canManage) return;
    const next = fromDraft(draft);
    const problem = validateInvSettings(next);
    if (problem) {
      setBanner({ kind: "err", msg: problem });
      return;
    }
    setSaving(true);
    setBanner(null);
    const res = await saveInventorySettings({ storeId: selectedStoreId, settings: next });
    setSaving(false);
    if (!res.ok) {
      setBanner({ kind: "err", msg: res.error });
      return;
    }
    setSaved((prev) => ({ ...prev, [selectedStoreId]: res.settings }));
    setDraft(toDraft(res.settings));
    setBanner({ kind: "ok", msg: "Inventory Command settings saved." });
  }

  const dirty = JSON.stringify(fromDraft(draft)) !== JSON.stringify(current);

  return (
    <Card className="app-panel border-border shadow-none">
      <CardHeader className="border-border">
        <CardTitle className="text-lg">Inventory Command</CardTitle>
        <p className="text-sm text-muted-foreground">
          The targets this store&apos;s Pre-Owned inventory is graded against, and how the cars
          DealerACQ buys are recognized by stock number.
          {canManage ? "" : " Only DealerACQ staff can change these."}
        </p>
      </CardHeader>
      <CardContent className="space-y-5 pt-4">
        {banner && (
          <div
            className={`flex items-start gap-3 rounded-xl border p-3 ${
              banner.kind === "ok"
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-[color-mix(in_srgb,var(--da-red)_35%,transparent)] bg-[color-mix(in_srgb,var(--da-red)_12%,transparent)] text-[var(--da-red)]"
            }`}
          >
            {banner.kind === "ok" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />}
            <p className="text-sm">{banner.msg}</p>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="ml-auto shrink-0 text-xs underline opacity-60 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {FIELDS.map((f) => {
            const [min, max] = INV_SETTING_LIMITS[f.key];
            return (
              <div key={f.key} className="space-y-1">
                <label className={LBL} htmlFor={`inv-${f.key}`}>
                  {f.label}
                </label>
                <Input
                  id={`inv-${f.key}`}
                  type="number"
                  inputMode="numeric"
                  min={min}
                  max={max}
                  step={1}
                  value={draft.targets[f.key]}
                  disabled={!canManage}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, targets: { ...d.targets, [f.key]: e.target.value } }))
                  }
                />
                <p className="text-[11px] text-muted-foreground">{f.help}</p>
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className={LBL} htmlFor="inv-source-name">
              Purchase source name
            </label>
            <Input
              id="inv-source-name"
              value={draft.sourceName}
              maxLength={PURCHASE_SOURCE_MAX}
              disabled={!canManage}
              onChange={(e) => setDraft((d) => ({ ...d, sourceName: e.target.value }))}
            />
            <p className="text-[11px] text-muted-foreground">
              The acquisition source DealerACQ&apos;s cars get. It must also be in this store&apos;s
              acquisition sources below.
            </p>
          </div>
          <div className="space-y-1">
            <label className={LBL} htmlFor="inv-prefixes">
              Purchase stock prefixes
            </label>
            <Input
              id="inv-prefixes"
              value={draft.prefixes}
              placeholder="e.g. DHL, DHC"
              disabled={!canManage}
              onChange={(e) => setDraft((d) => ({ ...d, prefixes: e.target.value }))}
            />
            <p className="text-[11px] text-muted-foreground">
              Up to {MAX_STOCK_PREFIXES}, separated by commas. A stock number that is a prefix and
              then digits (DHL1042) is a purchase; the same ending in a letter (DHL1042A) is a used
              car trade. Leave blank if DealerACQ doesn&apos;t buy for this store.
            </p>
          </div>
        </div>

        {canManage ? (
          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
