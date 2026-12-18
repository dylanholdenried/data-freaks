"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { fmt$, fmtN } from "@/app/app/profit-center/format";
import {
  ACQUIRE_FEE_PER_CAR,
  RANGE_PCT,
  SCENARIO_FACTORS,
  breakEvenUnitsPerStore,
  EMPTY_FORM,
  parseAmount,
  readForm,
  simulate,
  type FieldKey,
  type SimForm,
  type SimInputs,
  type ScenarioKey,
  type SimResult,
} from "@/lib/profit-simulator/math";

/** Money with a sign, for changes: +$12,000 / −$400. */
function delta$(v: number): string {
  const r = Math.round(v);
  if (r === 0) return "$0";
  return `${r > 0 ? "+" : "−"}${fmt$(Math.abs(r))}`;
}

function deltaN(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${fmtN(Math.abs(r), Number.isInteger(r) ? 0 : 1)}`;
}

/** Car counts: whole numbers stay whole, trade-in fractions show one decimal (6.6). */
function cars(v: number): string {
  const r = Math.round(v * 10) / 10;
  return fmtN(r, Number.isInteger(r) ? 0 : 1);
}

function liftPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "";
  return ` (${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%)`;
}

function multiple(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v.toFixed(1)}×`;
}

function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

/** Total gross per car from two typed boxes; null until both are numbers. */
function typedTotal(front: string, back: string): number | null {
  const f = parseAmount(front);
  const b = parseAmount(back);
  if (f == null || b == null || !Number.isFinite(f) || !Number.isFinite(b)) return null;
  return f + b;
}

function Field({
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

function TotalBox({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="ps-field">
      <p className="ps-label">{label}</p>
      <div className="ps-total" aria-live="polite">
        {value == null ? "—" : fmt$(value)}
      </div>
      <p className="ps-hint">Front + back</p>
    </div>
  );
}

export default function ProfitSimulatorClient() {
  const [form, setForm] = useState<SimForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [calc, setCalc] = useState<{ form: SimForm; inputs: SimInputs; result: SimResult; date: string } | null>(
    null
  );

  const set = (key: keyof SimForm) => (v: string | boolean) => {
    setForm((f) => ({ ...f, [key]: v }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function calculate() {
    const { inputs, errors: errs } = readForm(form);
    setErrors(errs);
    if (!inputs) {
      setCalc(null);
      return;
    }
    setCalc({ form, inputs, result: simulate(inputs), date: todayLabel() });
  }

  function clearAll() {
    setForm(EMPTY_FORM);
    setErrors({});
    setCalc(null);
  }

  const stale = calc != null && JSON.stringify(calc.form) !== JSON.stringify(form);
  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <div className="pc-command ps-root space-y-4">
      <header className="pc-head">
        <div>
          <p className="pc-kicker">Demo</p>
          <h1 className="pc-title">Profit Simulator</h1>
          <p className="pc-meta ps-no-print">
            Type in your store&apos;s numbers to see what DealerACQ purchases could add each month. Nothing
            you type is saved.
          </p>
        </div>
      </header>

      {/* Printed / PDF header */}
      <div className="ps-print-only ps-print-head">
        <p className="ps-print-title">
          {calc?.form.dealership.trim() ? `${calc.form.dealership.trim()}: ` : ""}what DealerACQ could add
        </p>
        <p className="ps-print-sub">Prepared by DealerACQ · {calc?.date ?? todayLabel()}</p>
      </div>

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
            <TotalBox
              label="Average total gross"
              value={typedTotal(form.currentFront, form.currentBack)}
            />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">DealerACQ purchases (per store)</p>
          <div className="ps-grid">
            <Field
              label="Cars DealerACQ buys a month"
              value={form.acqUnits}
              onChange={set("acqUnits")}
              error={errors.acqUnits}
            />
            <Field
              label="Estimated front gross per car"
              prefix="$"
              value={form.acqFront}
              onChange={set("acqFront")}
              error={errors.acqFront}
            />
            <Field
              label="Estimated back gross per car"
              prefix="$"
              value={form.acqBack}
              onChange={set("acqBack")}
              error={errors.acqBack}
            />
            <TotalBox label="Estimated total gross" value={typedTotal(form.acqFront, form.acqBack)} />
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
              <p className="ps-hint">Each trade is another car sold at your average gross above.</p>
            </div>
            {form.includeTrades ? (
              <Field
                label="DealerACQ cars that bring a trade"
                suffix="%"
                value={form.tradePct}
                onChange={set("tradePct")}
                error={errors.tradePct}
              />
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
          DealerACQ pricing: {fmt$(ACQUIRE_FEE_PER_CAR)} per car bought, plus software at $3,000 a month for one
          store, $2,500 a store for two stores, or $2,000 a store for three or more.
        </p>
      </form>

      {calc ? (
        <Results
          inputs={calc.inputs}
          r={calc.result}
          stale={stale}
          onRecalculate={calculate}
        />
      ) : null}

      <section className="pc-panel ps-no-print">
        <p className="pc-panel-label">See it in a real example</p>
        <p className="ps-body">
          The Impact tab shows a dealer group&apos;s Pre-Owned results before and since DealerACQ started
          buying for it.{" "}
          <Link href="/app/acquire/performance?tab=impact" className="ps-link">
            Open Acquire Performance → Impact
          </Link>
        </p>
      </section>
    </div>
  );
}

function Results({
  inputs,
  r,
  stale,
  onRecalculate,
}: {
  inputs: SimInputs;
  r: SimResult;
  stale: boolean;
  onRecalculate: () => void;
}) {
  const group = r.stores > 1;
  const scope = group ? `all ${r.stores} stores` : "your store";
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
    {
      label: "Total gross a month",
      today: fmt$(r.today.gross),
      withAcq: fmt$(r.withAcq.gross),
      change: delta$(addedGross) + liftPct(r.grossLiftPct),
    },
  ];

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
        <InputsSummary inputs={inputs} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">With DealerACQ: {scope}</p>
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
            <div className="pc-kpi-sub">After DealerACQ&apos;s cost</div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">Return on DealerACQ</div>
            <div className="pc-kpi-value amber">{multiple(r.roiMultiple)}</div>
            <div className="pc-kpi-sub">Profit for every $1 spent</div>
          </div>
        </div>
        <BreakEven inputs={inputs} />
      </section>

      <RangePanel inputs={inputs} />

      <section className="pc-panel">
        <p className="pc-panel-label">Today vs with DealerACQ, a month</p>
        <div className="pc-table-wrap">
          <table className="pc-table ps-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Today</th>
                <th>With DealerACQ</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td>{row.today}</td>
                  <td>{row.withAcq}</td>
                  <td className="ps-pos">{row.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <GrossChart today={r.today.gross} added={addedGross} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">Profit vs what DealerACQ costs</p>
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
                  Gross on DealerACQ cars
                  <span className="ps-sub">
                    {cars(r.added.acqUnits)} cars × {fmt$(inputs.acqFront + inputs.acqBack)}
                  </span>
                </td>
                <td>{fmt$(r.added.acqGross)}</td>
                <td>{fmt$(r.added.acqGross * 12)}</td>
              </tr>
              {inputs.includeTrades ? (
                <tr>
                  <td>
                    Gross on trade-ins
                    <span className="ps-sub">
                      {cars(r.added.tradeUnits)} trades × {fmt$(inputs.currentFront + inputs.currentBack)}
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
                      {cars(r.added.acqUnits + r.added.tradeUnits)} cars ×{" "}
                      {fmt$((inputs.reconPerCar * inputs.reconMarginPct) / 100)}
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
              <tr>
                <td>
                  DealerACQ purchase fees
                  <span className="ps-sub">
                    {cars(r.added.acqUnits)} cars × {fmt$(ACQUIRE_FEE_PER_CAR)}
                  </span>
                </td>
                <td className="ps-neg">−{fmt$(r.cost.acquireFees)}</td>
                <td className="ps-neg">−{fmt$(r.cost.acquireFees * 12)}</td>
              </tr>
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
                <td>Net profit after DealerACQ</td>
                <td className={r.net >= 0 ? "ps-pos" : "ps-neg"}>{delta$(r.net)}</td>
                <td className={r.net >= 0 ? "ps-pos" : "ps-neg"}>{delta$(r.net * 12)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="ps-roi">
          {r.roiMultiple != null && r.roiMultiple > 0 ? (
            <>
              <strong>{multiple(r.roiMultiple)} return:</strong> every $1 spent on DealerACQ brings back{" "}
              <strong>${r.roiMultiple.toFixed(2)}</strong> in profit.
            </>
          ) : (
            <>Enter purchases to see the return on DealerACQ.</>
          )}
        </p>
      </section>

      <p className="ps-hint ps-disclaimer">
        Estimate based on the numbers entered, not a guarantee. Every DealerACQ purchase is counted as an extra
        sale. Results can differ with the market, the cars bought and how they are sold.
      </p>

      <div className="ps-actions ps-no-print">
        <button type="button" className="pc-pill" onClick={() => window.print()}>
          Save as PDF
        </button>
        <p className="ps-hint">Opens the print window: choose &quot;Save as PDF&quot; as the printer.</p>
      </div>
    </div>
  );
}

/** How many purchases a month pay for DealerACQ; everything past that is profit. */
function BreakEven({ inputs }: { inputs: SimInputs }) {
  const n = breakEvenUnitsPerStore(inputs);
  const perStore = inputs.stores > 1 ? " per store" : "";
  const entered = inputs.acqUnits;
  if (n == null) {
    return (
      <p className="ps-breakeven is-bad">
        <strong>No break-even:</strong> at this gross, each car earns less than DealerACQ&apos;s{" "}
        {fmt$(ACQUIRE_FEE_PER_CAR)} fee.
      </p>
    );
  }
  const covered = entered >= n;
  return (
    <p className={cn("ps-breakeven", !covered && "is-bad")}>
      <strong>
        Break-even: {n} {n === 1 ? "car" : "cars"} a month{perStore}.
      </strong>{" "}
      {covered
        ? `That covers DealerACQ's full cost; the other ${cars(entered - n)} ${
            entered - n === 1 ? "car is" : "cars are"
          } profit.`
        : `At ${cars(entered)} a month, DealerACQ costs more than it adds.`}
    </p>
  );
}

const SCENARIOS: { key: ScenarioKey; label: string }[] = [
  { key: "low", label: "Low" },
  { key: "expected", label: "Expected" },
  { key: "high", label: "High" },
];

/** The three headline numbers if added cars gross 25% less or more than entered. */
function RangePanel({ inputs }: { inputs: SimInputs }) {
  const results = SCENARIOS.map((s) => ({ ...s, r: simulate(inputs, SCENARIO_FACTORS[s.key]) }));
  const rows: { label: string; value: (r: SimResult) => string; tone?: (r: SimResult) => string | undefined }[] = [
    { label: "Added gross a month", value: (r) => delta$(r.withAcq.gross - r.today.gross) },
    {
      label: "Net profit a year",
      value: (r) => delta$(r.net * 12),
      tone: (r) => (r.net >= 0 ? "ps-pos" : "ps-neg"),
    },
    { label: "Return on DealerACQ", value: (r) => multiple(r.roiMultiple) },
  ];
  return (
    <section className="pc-panel">
      <p className="pc-panel-label">Range: if DealerACQ cars gross {RANGE_PCT}% less or more</p>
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
        Same cars a month and same DealerACQ cost; only the profit on each added car changes.
      </p>
    </section>
  );
}

function InputsSummary({ inputs }: { inputs: SimInputs }) {
  const items: [string, string][] = [
    ["Stores", fmtN(inputs.stores)],
    ["Cars sold a month", cars(inputs.currentUnits)],
    ["Average front / back gross", `${fmt$(inputs.currentFront)} / ${fmt$(inputs.currentBack)}`],
    ["Cars DealerACQ buys a month", cars(inputs.acqUnits)],
    ["DealerACQ front / back gross", `${fmt$(inputs.acqFront)} / ${fmt$(inputs.acqBack)}`],
  ];
  if (inputs.reconPerCar > 0) {
    items.push(["Recon per car / margin", `${fmt$(inputs.reconPerCar)} / ${fmtN(inputs.reconMarginPct, 0)}%`]);
  }
  if (inputs.includeTrades) items.push(["DealerACQ cars with a trade", `${fmtN(inputs.tradePct, 0)}%`]);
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
function GrossChart({ today, added }: { today: number; added: number }) {
  const [hover, setHover] = useState<"today" | "base" | "added" | null>(null);
  const total = today + Math.max(0, added);
  const max = Math.max(1, total, today);
  const w = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  const tip =
    hover === "today" || hover === "base"
      ? `Today's gross: ${fmt$(today)} a month`
      : hover === "added"
        ? `Added by DealerACQ: ${delta$(added)} a month`
        : null;
  return (
    <div className="ps-chart" onMouseLeave={() => setHover(null)}>
      <div className="impact-legend ps-legend">
        <span>
          <i className="impact-swatch is-other" /> Today&apos;s gross
        </span>
        <span>
          <i className="impact-swatch is-acq" /> Added by DealerACQ
        </span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">Today</span>
        <div className="ps-bar-track">
          <div
            className="ps-bar is-other is-end"
            style={{ width: w(today) }}
            onMouseEnter={() => setHover("today")}
          />
        </div>
        <span className="ps-bar-value">{fmt$(today)}</span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">With DealerACQ</span>
        <div className="ps-bar-track">
          <div className="ps-bar is-other" style={{ width: w(today) }} onMouseEnter={() => setHover("base")} />
          {added > 0 ? (
            <div
              className="ps-bar is-acq is-end"
              style={{ width: w(added) }}
              onMouseEnter={() => setHover("added")}
            />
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
