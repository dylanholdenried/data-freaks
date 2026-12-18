"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { fmt$, fmtN } from "@/app/app/profit-center/format";
import {
  Field,
  PrintHeader,
  SavePdfButton,
  TotalBox,
  cars,
  delta$,
  deltaN,
  liftPct,
  multiple,
  todayLabel,
} from "@/components/demo/sim-ui";
import {
  ACQUIRE_FEE_PER_CAR,
  EMPTY_FORM,
  RANGE_PCT,
  SCENARIO_FACTORS,
  breakEvenUnitsPerStore,
  parseAmount,
  readForm,
  simulate,
  type FieldKey,
  type ScenarioKey,
  type SimForm,
  type SimInputs,
  type SimResult,
} from "@/lib/profit-simulator/math";

/**
 * One page, two pitches (Dylan, 12/18):
 * - acquire: the Profit Simulator. DealerACQ buys the cars ($500 each) and the store pays the software.
 * - software: Software Value, for dealers who buy with their own team. The software lets that team buy
 *   more cars a month; only the software is paid for (no per-car fee).
 * The math and layout are the same; only the wording and the per-car fee change.
 */
export type SimVariant = "acquire" | "software";

type Copy = {
  title: string;
  intro: string;
  printTitle: string;
  packHint: string;
  buySection: string;
  buyLabel: string;
  buyHint?: string;
  buyGross: string;
  tradeLabel: string;
  retailShare: string;
  /** "With DealerACQ" / "With the software". */
  withLabel: string;
  /** Who the cost is: "DealerACQ" / "the software". */
  cost: string;
  costPossessive: string;
  extraCars: string;
  grossRow: string;
  disclaimer: string;
  rangeTitle: string;
  summaryBuy: string;
  summaryTrade: string;
  chartAdded: string;
};

const COPY: Record<SimVariant, Copy> = {
  acquire: {
    title: "Profit Simulator",
    intro: "Type in your store's numbers to see what DealerACQ purchases could add each month.",
    printTitle: "what DealerACQ could add",
    packHint: "Optional. Added back to gross on every car, DealerACQ cars too.",
    buySection: "DealerACQ purchases (per store)",
    buyLabel: "Cars DealerACQ buys a month",
    buyGross: "Gross per DealerACQ car",
    tradeLabel: "DealerACQ cars that bring a trade",
    retailShare: "DealerACQ cars that add a retail trade",
    withLabel: "With DealerACQ",
    cost: "DealerACQ",
    costPossessive: "DealerACQ's",
    extraCars: "DealerACQ cars",
    grossRow: "Gross on DealerACQ cars",
    disclaimer: "Every DealerACQ purchase is counted as an extra sale.",
    rangeTitle: "If DealerACQ cars gross less or more than yours",
    summaryBuy: "Cars DealerACQ buys a month",
    summaryTrade: "DealerACQ cars with a trade",
    chartAdded: "Added by DealerACQ",
  },
  software: {
    title: "Software Value",
    intro:
      "For stores that buy with their own team. Type in how many more cars a month the DealerACQ software lets your buyers find and buy, and see what they add against the software's cost.",
    printTitle: "what the DealerACQ software could add",
    packHint: "Optional. Added back to gross on every car, the extra cars too.",
    buySection: "Extra cars your team buys (per store)",
    buyLabel: "Extra cars a month with the software",
    buyHint: "On top of what your buyers buy today, with the same team.",
    buyGross: "Gross per extra car",
    tradeLabel: "Extra cars that bring a trade",
    retailShare: "Extra cars that add a retail trade",
    withLabel: "With the software",
    cost: "the software",
    costPossessive: "the software's",
    extraCars: "the extra cars",
    grossRow: "Gross on the extra cars",
    disclaimer: "Every extra car your team buys is counted as an extra sale.",
    rangeTitle: "If the extra cars gross less or more than yours",
    summaryBuy: "Extra cars your team buys a month",
    summaryTrade: "Extra cars with a trade",
    chartAdded: "Added by the extra cars",
  },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Gross per car from the typed boxes (pack optional); null until front and back are numbers. */
function typedGrossPerCar(form: SimForm): number | null {
  const f = parseAmount(form.currentFront);
  const b = parseAmount(form.currentBack);
  const p = parseAmount(form.pack) ?? 0;
  if (f == null || b == null || ![f, b, p].every(Number.isFinite)) return null;
  return f + b + Math.max(0, p);
}

/** Live helper: 50% with a trade × 50% retailed = 25% of DealerACQ cars add a retail trade. */
function RetailTradeShare({ form, t: copy }: { form: SimForm; t: Copy }) {
  const t = parseAmount(form.tradePct);
  const r = parseAmount(form.tradeRetailPct);
  const ok = t != null && r != null && Number.isFinite(t) && Number.isFinite(r);
  const share = ok ? (t * r) / 100 : null;
  return (
    <div className="ps-field">
      <p className="ps-label">{copy.retailShare}</p>
      <div className="ps-total" aria-live="polite">
        {share == null ? "—" : `${share % 1 === 0 ? share.toFixed(0) : share.toFixed(1)}%`}
      </div>
      <p className="ps-hint">Cars with a trade × trades you retail.</p>
    </div>
  );
}

/** "$7,130 back for every $1,000 spent". */
function perThousand(roi: number | null): string {
  return roi == null || !Number.isFinite(roi) ? "—" : fmt$(roi * 1000);
}

export default function ProfitSimulatorClient({ variant = "acquire" }: { variant?: SimVariant }) {
  const t = COPY[variant];
  const fee = variant === "software" ? 0 : ACQUIRE_FEE_PER_CAR;
  const [form, setForm] = useState<SimForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [calc, setCalc] = useState<{ form: SimForm; inputs: SimInputs; date: string } | null>(null);

  const set = (key: keyof SimForm) => (v: string | boolean) => {
    setForm((f) => ({ ...f, [key]: v }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function calculate() {
    const { inputs, errors: errs } = readForm(form);
    setErrors(errs);
    setCalc(inputs ? { form, inputs: { ...inputs, acquireFeePerCar: fee }, date: todayLabel() } : null);
  }

  function clearAll() {
    setForm(EMPTY_FORM);
    setErrors({});
    setCalc(null);
  }

  const stale = calc != null && JSON.stringify(calc.form) !== JSON.stringify(form);
  const errorCount = Object.values(errors).filter(Boolean).length;
  const grossPerCar = typedGrossPerCar(form);
  const name = calc?.form.dealership.trim();

  return (
    <div className="pc-command ps-root space-y-4">
      <header className="pc-head">
        <div>
          <p className="pc-kicker">Demo</p>
          <h1 className="pc-title">{t.title}</h1>
          <p className="pc-meta">{t.intro} Nothing you type is saved.</p>
        </div>
      </header>

      <PrintHeader
        title={`${name ? `${name}: ` : ""}${t.printTitle}`}
        date={calc?.date ?? todayLabel()}
      />

      <form
        className="space-y-4 ps-no-print"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          calculate();
        }}
      >
        <section className="pc-panel">
          <p className="pc-panel-label">Your dealership</p>
          <div className="ps-grid">
            <Field
              label="Dealership or group name"
              hint="Optional. Shown at the top of the PDF."
              value={form.dealership}
              onChange={set("dealership")}
              inputMode="text"
            />
            <Field
              label="Number of stores"
              hint="Every number below is per store; results are for the whole group."
              value={form.stores}
              onChange={set("stores")}
              error={errors.stores}
              inputMode="numeric"
            />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">Your Pre-Owned department today (per store)</p>
          <div className="ps-grid">
            <Field
              label="Cars sold a month"
              value={form.currentUnits}
              onChange={set("currentUnits")}
              error={errors.currentUnits}
            />
            <Field
              label="Average front gross"
              prefix="$"
              value={form.currentFront}
              onChange={set("currentFront")}
              error={errors.currentFront}
            />
            <Field
              label="Average back gross"
              prefix="$"
              value={form.currentBack}
              onChange={set("currentBack")}
              error={errors.currentBack}
            />
            <Field
              label="Dealer pack per car"
              hint={t.packHint}
              prefix="$"
              value={form.pack}
              onChange={set("pack")}
              error={errors.pack}
            />
            <TotalBox label="Total gross per car" value={grossPerCar} hint="Front + back + pack" />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">{t.buySection}</p>
          <div className="ps-grid">
            <Field
              label={t.buyLabel}
              hint={t.buyHint}
              value={form.acqUnits}
              onChange={set("acqUnits")}
              error={errors.acqUnits}
            />
            <TotalBox
              label={t.buyGross}
              value={grossPerCar}
              hint={`Assumed the same as your own cars. The results show ${RANGE_PCT}% lower and higher too.`}
            />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">More profit from each car (optional)</p>
          <div className="ps-grid">
            <Field
              label="Recon per car"
              hint="What your shop bills to recondition a car."
              prefix="$"
              value={form.reconPerCar}
              onChange={set("reconPerCar")}
              error={errors.reconPerCar}
            />
            <Field
              label="Profit margin on recon"
              hint="Your service department's margin on that work."
              suffix="%"
              value={form.reconMarginPct}
              onChange={set("reconMarginPct")}
              error={errors.reconMarginPct}
            />
            <div className="ps-field">
              <p className="ps-label">Trade-ins</p>
              <button
                type="button"
                role="switch"
                aria-checked={form.includeTrades}
                className={cn("ps-switch", form.includeTrades && "is-on")}
                onClick={() => set("includeTrades")(!form.includeTrades)}
              >
                <span className="ps-switch-knob" aria-hidden />
                <span>{form.includeTrades ? "Include trade-ins" : "Trade-ins not included"}</span>
              </button>
              <p className="ps-hint">Each retailed trade is another car sold at your gross per car.</p>
            </div>
            {form.includeTrades ? (
              <>
                <Field
                  label={t.tradeLabel}
                  suffix="%"
                  value={form.tradePct}
                  onChange={set("tradePct")}
                  error={errors.tradePct}
                />
                <Field
                  label="Trades you retail"
                  hint="The rest are wholesaled and count as $0."
                  suffix="%"
                  value={form.tradeRetailPct}
                  onChange={set("tradeRetailPct")}
                  error={errors.tradeRetailPct}
                />
                <RetailTradeShare form={form} t={t} />
              </>
            ) : null}
          </div>
        </section>

        <div className="ps-actions">
          <button type="submit" className="pc-pill is-active ps-calc">
            Calculate impact
          </button>
          <button type="button" className="pc-pill" onClick={clearAll}>
            Clear
          </button>
          {errorCount > 0 ? (
            <p className="ps-error" role="alert">
              Fill in the {errorCount === 1 ? "box" : `${errorCount} boxes`} marked in red.
            </p>
          ) : null}
        </div>
        <p className="ps-hint">
          {variant === "software" ? (
            <>
              DealerACQ software: $3,000 a month for one store, $2,500 a store for two stores, or $2,000 a store
              for three or more. No per-car fee: your own team buys the cars.
            </>
          ) : (
            <>
              DealerACQ pricing: {fmt$(ACQUIRE_FEE_PER_CAR)} per car bought, plus software at $3,000 a month for
              one store, $2,500 a store for two stores, or $2,000 a store for three or more.
            </>
          )}
        </p>
      </form>

      {calc ? <Results inputs={calc.inputs} stale={stale} onRecalculate={calculate} t={t} /> : null}

      <section className="pc-panel ps-no-print">
        <p className="pc-panel-label">See it in a real example</p>
        {variant === "software" ? (
          <p className="ps-body">
            Buy-Box scores every model your store sells on front, back, turn and trades, so your buyers know
            which cars to go after.{" "}
            <Link href="/app/buy-box" className="ps-link">
              Open Buy-Box
            </Link>
          </p>
        ) : (
          <p className="ps-body">
            The Impact tab shows a dealer group&apos;s Pre-Owned results before and since DealerACQ started
            buying for it.{" "}
            <Link href="/app/acquire/performance?tab=impact" className="ps-link">
              Open Acquire Performance → Impact
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}

function Results({
  inputs,
  stale,
  onRecalculate,
  t,
}: {
  inputs: SimInputs;
  stale: boolean;
  onRecalculate: () => void;
  t: Copy;
}) {
  const r = simulate(inputs);
  const scope = r.stores > 1 ? `all ${r.stores} stores` : "your store";
  const addedUnits = r.withAcq.units - r.today.units;
  const addedGross = r.withAcq.gross - r.today.gross;

  const rows: { label: string; today: string; withAcq: string; change: string }[] = [
    {
      label: "Cars sold a month",
      today: cars(r.today.units),
      withAcq: cars(r.withAcq.units),
      change: deltaN(addedUnits) + liftPct(r.unitsLiftPct),
    },
    {
      label: "Front gross a month",
      today: fmt$(r.today.front),
      withAcq: fmt$(r.withAcq.front),
      change: delta$(r.withAcq.front - r.today.front),
    },
    {
      label: "Back gross a month",
      today: fmt$(r.today.back),
      withAcq: fmt$(r.withAcq.back),
      change: delta$(r.withAcq.back - r.today.back),
    },
  ];
  if (inputs.pack > 0) {
    rows.push({
      label: "Packs added back a month",
      today: fmt$(r.today.pack),
      withAcq: fmt$(r.withAcq.pack),
      change: delta$(r.withAcq.pack - r.today.pack),
    });
  }
  rows.push({
    label: "Total gross a month",
    today: fmt$(r.today.gross),
    withAcq: fmt$(r.withAcq.gross),
    change: delta$(addedGross) + liftPct(r.grossLiftPct),
  });

  return (
    <div className="space-y-4" aria-live="polite">
      {stale ? (
        <div className="ps-stale ps-no-print">
          <span>You changed some numbers. These results are from your last calculation.</span>
          <button type="button" className="pc-pill is-soft" onClick={onRecalculate}>
            Recalculate
          </button>
        </div>
      ) : null}

      <section className="pc-panel ps-print-only">
        <p className="pc-panel-label">The numbers used (per store)</p>
        <InputsSummary inputs={inputs} t={t} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">
          {t.withLabel}: {scope}
        </p>
        <div className="ps-kpis">
          <div className="pc-kpi">
            <div className="pc-kpi-label">Added cars a month</div>
            <div className="pc-kpi-value">{deltaN(addedUnits)}</div>
            <div className="pc-kpi-sub">
              {cars(r.today.units)} → {cars(r.withAcq.units)}
            </div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">Added gross a month</div>
            <div className="pc-kpi-value green">{delta$(addedGross)}</div>
            <div className="pc-kpi-sub">
              {fmt$(r.today.gross)} → {fmt$(r.withAcq.gross)}
            </div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">Net profit a year</div>
            <div className={cn("pc-kpi-value", r.net >= 0 ? "green" : "red")}>{delta$(r.net * 12)}</div>
            <div className="pc-kpi-sub">After {t.costPossessive} cost</div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">Return on {t.cost}</div>
            <div className="pc-kpi-value amber">{multiple(r.roiMultiple)}</div>
            <div className="pc-kpi-sub">{perThousand(r.roiMultiple)} back per $1,000 spent</div>
          </div>
        </div>
        <BreakEven inputs={inputs} t={t} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">Today vs {t.withLabel.toLowerCase()}, a month</p>
        <p className="ps-hint ps-table-note">
          {cap(t.extraCars)} at your own gross: {fmt$(r.acqGrossPerCar)} a car.
        </p>
        <div className="pc-table-wrap">
          <table className="pc-table ps-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Today</th>
                <th>{t.withLabel}</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className={cn(row.label.startsWith("Total") && "ps-strong")}>
                  <td>{row.label}</td>
                  <td>{row.today}</td>
                  <td>{row.withAcq}</td>
                  <td className="ps-pos">{row.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <GrossChart today={r.today.gross} added={addedGross} t={t} />
      </section>

      <RangePanel inputs={inputs} t={t} />

      <section className="pc-panel">
        <p className="pc-panel-label">Profit vs what {t.cost} costs</p>
        <div className="pc-table-wrap">
          <table className="pc-table ps-table">
            <thead>
              <tr>
                <th />
                <th>A month</th>
                <th>A year</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  {t.grossRow}
                  <span className="ps-sub">
                    {cars(r.added.acqUnits)} cars × {fmt$(r.acqGrossPerCar)}
                  </span>
                </td>
                <td>{fmt$(r.added.acqGross)}</td>
                <td>{fmt$(r.added.acqGross * 12)}</td>
              </tr>
              {inputs.includeTrades ? (
                <tr>
                  <td>
                    Gross on retailed trade-ins
                    <span className="ps-sub">
                      {cars(r.added.tradesTaken)} trades taken, {cars(r.added.tradeUnits)} retailed ×{" "}
                      {fmt$(r.storeGrossPerCar)}; wholesaled trades count as $0
                    </span>
                  </td>
                  <td>{fmt$(r.added.tradeGross)}</td>
                  <td>{fmt$(r.added.tradeGross * 12)}</td>
                </tr>
              ) : null}
              {r.added.reconProfit > 0 ? (
                <tr>
                  <td>
                    Recon profit (service department)
                    <span className="ps-sub">
                      {cars(r.added.acqUnits + r.added.tradeUnits)} cars × {fmt$(r.reconProfitPerCar)}
                    </span>
                  </td>
                  <td>{fmt$(r.added.reconProfit)}</td>
                  <td>{fmt$(r.added.reconProfit * 12)}</td>
                </tr>
              ) : null}
              <tr className="ps-strong">
                <td>Total added profit</td>
                <td>{fmt$(r.added.profit)}</td>
                <td>{fmt$(r.added.profit * 12)}</td>
              </tr>
              {r.cost.acquireFees > 0 ? (
                <tr>
                  <td>
                    DealerACQ purchase fees
                    <span className="ps-sub">
                      {cars(r.added.acqUnits)} cars × {fmt$(r.cost.acquireFees / Math.max(1, r.added.acqUnits))}
                    </span>
                  </td>
                  <td className="ps-neg">−{fmt$(r.cost.acquireFees)}</td>
                  <td className="ps-neg">−{fmt$(r.cost.acquireFees * 12)}</td>
                </tr>
              ) : null}
              <tr>
                <td>
                  DealerACQ software
                  <span className="ps-sub">
                    {r.stores} {r.stores === 1 ? "store" : "stores"} × {fmt$(r.cost.softwareFeePerStore)}
                  </span>
                </td>
                <td className="ps-neg">−{fmt$(r.cost.software)}</td>
                <td className="ps-neg">−{fmt$(r.cost.software * 12)}</td>
              </tr>
              <tr className="ps-strong">
                <td>Net profit after {t.cost}</td>
                <td className={r.net >= 0 ? "ps-pos" : "ps-neg"}>{delta$(r.net)}</td>
                <td className={r.net >= 0 ? "ps-pos" : "ps-neg"}>{delta$(r.net * 12)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="ps-roi">
          {r.roiMultiple != null && r.roiMultiple > 0 ? (
            <>
              <strong>{multiple(r.roiMultiple)} return:</strong> every $1,000 spent on {t.cost} brings back{" "}
              <strong>{perThousand(r.roiMultiple)}</strong> in profit.
            </>
          ) : (
            <>Enter cars bought to see the return on {t.cost}.</>
          )}
        </p>
      </section>

      <p className="ps-hint ps-disclaimer">
        Estimate based on the numbers entered, not a guarantee. {t.disclaimer} Results can differ with the
        market, the cars bought and how they are sold.
      </p>

      <SavePdfButton />
    </div>
  );
}

/** How many purchases a month pay for DealerACQ; everything past that is profit. */
function BreakEven({ inputs, t }: { inputs: SimInputs; t: Copy }) {
  const n = breakEvenUnitsPerStore(inputs);
  const perStore = inputs.stores > 1 ? " per store" : "";
  const entered = inputs.acqUnits;
  if (n == null) {
    return (
      <p className="ps-breakeven is-bad">
        <strong>No break-even:</strong>{" "}
        {(inputs.acquireFeePerCar ?? ACQUIRE_FEE_PER_CAR) > 0
          ? `at this gross, each car earns less than DealerACQ's ${fmt$(inputs.acquireFeePerCar ?? ACQUIRE_FEE_PER_CAR)} fee.`
          : "at this gross, the extra cars don't make money."}
      </p>
    );
  }
  const covered = entered >= n;
  const extra = entered - n;
  return (
    <p className={cn("ps-breakeven", !covered && "is-bad")}>
      <strong>
        Break-even: {n} {n === 1 ? "car" : "cars"} a month{perStore}.
      </strong>{" "}
      {covered
        ? extra > 0
          ? `That covers ${t.costPossessive} full cost; the other ${cars(extra)} ${extra === 1 ? "car is" : "cars are"} profit.`
          : `That covers ${t.costPossessive} full cost.`
        : `At ${cars(entered)} a month, ${t.cost} costs more than ${t.extraCars} add.`}
    </p>
  );
}

const SCENARIOS: { key: ScenarioKey; label: string }[] = [
  { key: "low", label: `Low (−${RANGE_PCT}%)` },
  { key: "expected", label: "Expected" },
  { key: "high", label: `High (+${RANGE_PCT}%)` },
];

/** The headline numbers if DealerACQ cars gross 25% less or more than the store's own cars. */
function RangePanel({ inputs, t }: { inputs: SimInputs; t: Copy }) {
  const results = SCENARIOS.map((s) => ({ ...s, r: simulate(inputs, SCENARIO_FACTORS[s.key]) }));
  const rows: { label: string; value: (r: SimResult) => string; tone?: (r: SimResult) => string | undefined }[] = [
    { label: t.buyGross, value: (r) => fmt$(r.acqGrossPerCar) },
    { label: "Added gross a month", value: (r) => delta$(r.withAcq.gross - r.today.gross) },
    {
      label: "Net profit a year",
      value: (r) => delta$(r.net * 12),
      tone: (r) => (r.net >= 0 ? "ps-pos" : "ps-neg"),
    },
    { label: `Return on ${t.cost}`, value: (r) => multiple(r.roiMultiple) },
  ];
  return (
    <section className="pc-panel">
      <p className="pc-panel-label">{t.rangeTitle}</p>
      <div className="pc-table-wrap">
        <table className="pc-table ps-table ps-range">
          <thead>
            <tr>
              <th />
              {results.map((s) => (
                <th key={s.key} className={cn(s.key === "expected" && "is-expected")}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                {results.map((s) => (
                  <td key={s.key} className={cn(row.tone?.(s.r), s.key === "expected" && "is-expected")}>
                    {row.value(s.r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ps-hint ps-range-note">
        Expected is the projection in the table above: {t.extraCars} gross the same as yours. Low is {RANGE_PCT}%
        lower and High is {RANGE_PCT}% higher on front and back gross. Packs, trade-ins, recon, cars bought and{" "}
        {t.costPossessive} cost stay the same.
      </p>
    </section>
  );
}

function InputsSummary({ inputs, t }: { inputs: SimInputs; t: Copy }) {
  const items: [string, string][] = [
    ["Stores", fmtN(inputs.stores)],
    ["Cars sold a month", cars(inputs.currentUnits)],
    ["Average front / back gross", `${fmt$(inputs.currentFront)} / ${fmt$(inputs.currentBack)}`],
  ];
  if (inputs.pack > 0) items.push(["Dealer pack per car", fmt$(inputs.pack)]);
  items.push([t.summaryBuy, cars(inputs.acqUnits)]);
  if (inputs.reconPerCar > 0) {
    items.push(["Recon per car / margin", `${fmt$(inputs.reconPerCar)} / ${fmtN(inputs.reconMarginPct, 0)}%`]);
  }
  if (inputs.includeTrades) {
    items.push([t.summaryTrade, `${fmtN(inputs.tradePct, 0)}%`]);
    items.push(["Trades retailed", `${fmtN(inputs.tradeRetailPct, 0)}%`]);
  }
  return (
    <dl className="ps-summary">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two stacked bars: gross a month today, and with DealerACQ (today's gross + what it adds). */
function GrossChart({ today, added, t }: { today: number; added: number; t: Copy }) {
  const [hover, setHover] = useState<"today" | "added" | null>(null);
  const total = today + Math.max(0, added);
  const max = Math.max(1, total, today);
  const w = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  const tip =
    hover === "today"
      ? `Today's gross: ${fmt$(today)} a month`
      : hover === "added"
        ? `${t.chartAdded}: ${delta$(added)} a month`
        : null;
  return (
    <div className="ps-chart" onMouseLeave={() => setHover(null)}>
      <div className="impact-legend ps-legend">
        <span>
          <i className="impact-swatch is-other" /> Today&apos;s gross
        </span>
        <span>
          <i className="impact-swatch is-acq" /> {t.chartAdded}
        </span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">Today</span>
        <div className="ps-bar-track">
          <div className="ps-bar is-other is-end" style={{ width: w(today) }} onMouseEnter={() => setHover("today")} />
        </div>
        <span className="ps-bar-value">{fmt$(today)}</span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">{t.withLabel}</span>
        <div className="ps-bar-track">
          <div className="ps-bar is-other" style={{ width: w(today) }} onMouseEnter={() => setHover("today")} />
          {added > 0 ? (
            <div className="ps-bar is-acq is-end" style={{ width: w(added) }} onMouseEnter={() => setHover("added")} />
          ) : null}
        </div>
        <span className="ps-bar-value">{fmt$(total)}</span>
      </div>
      <p className="ps-hint ps-chart-tip" aria-hidden>
        {tip ?? "\u00a0"}
      </p>
    </div>
  );
}
