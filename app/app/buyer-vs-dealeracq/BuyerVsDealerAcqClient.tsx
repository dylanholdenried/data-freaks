"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { fmt$, fmtN } from "@/app/app/profit-center/format";
import { Field, PrintHeader, SavePdfButton, cars, delta$, todayLabel } from "@/components/demo/sim-ui";
import { ACQUIRE_FEE_PER_CAR } from "@/lib/profit-simulator/math";
import {
  EMPTY_BUYER_FORM,
  compareBuyer,
  readBuyerForm,
  type BuyerFieldKey,
  type BuyerForm,
  type BuyerInputs,
} from "@/lib/profit-simulator/buyer";

/** Costs that don't show up on a budget line. */
const HIDDEN_COSTS = [
  "No buying while the buyer is on vacation, out sick or at a family event.",
  "When a buyer quits, you're back to hiring and training, and the cars stop coming in.",
  "A manager's time spent checking the buyer's purchases and keeping them on budget.",
  "One person can only get to so many auctions and cover so many stores.",
  "A new buyer takes months to learn your stores, your market and what sells for you.",
];

export default function BuyerVsDealerAcqClient() {
  const [form, setForm] = useState<BuyerForm>(EMPTY_BUYER_FORM);
  const [errors, setErrors] = useState<Partial<Record<BuyerFieldKey, string>>>({});
  const [calc, setCalc] = useState<{ form: BuyerForm; inputs: BuyerInputs; date: string } | null>(null);

  const set = (key: keyof BuyerForm) => (v: string) => {
    setForm((f) => ({ ...f, [key]: v }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function calculate() {
    const { inputs, errors: errs } = readBuyerForm(form);
    setErrors(errs);
    setCalc(inputs ? { form, inputs, date: todayLabel() } : null);
  }

  function clearAll() {
    setForm(EMPTY_BUYER_FORM);
    setErrors({});
    setCalc(null);
  }

  const stale = calc != null && JSON.stringify(calc.form) !== JSON.stringify(form);
  const errorCount = Object.values(errors).filter(Boolean).length;
  const name = calc?.form.dealership.trim();

  return (
    <div className="pc-command ps-root space-y-4">
      <header className="pc-head">
        <div>
          <p className="pc-kicker">Demo</p>
          <h1 className="pc-title">Buyer vs DealerACQ</h1>
          <p className="pc-meta">
            What hiring your own used-car buyer really costs, next to DealerACQ buying the same cars. Nothing
            you type is saved.
          </p>
        </div>
      </header>

      <PrintHeader
        title={`${name ? `${name}: ` : ""}an in-house buyer vs DealerACQ`}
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
          <p className="pc-panel-label">The cars you need bought</p>
          <div className="ps-grid">
            <Field
              label="Dealership or group name"
              hint="Optional. Shown at the top of the PDF."
              value={form.dealership}
              onChange={set("dealership")}
              inputMode="text"
            />
            <Field
              label="Cars bought a month"
              hint="For the whole group: what the buyer, or DealerACQ, would buy."
              value={form.carsPerMonth}
              onChange={set("carsPerMonth")}
              error={errors.carsPerMonth}
            />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">What the buyer is paid</p>
          <div className="ps-grid">
            <Field
              label="Salary, a year"
              prefix="$"
              placeholder="e.g. 80,000"
              value={form.salary}
              onChange={set("salary")}
              error={errors.salary}
            />
            <Field
              label="Bonus or commission per car"
              prefix="$"
              placeholder="e.g. 100"
              value={form.payPerCar}
              onChange={set("payPerCar")}
              error={errors.payPerCar}
            />
            <Field
              label="Payroll taxes"
              hint="Social Security, Medicare and unemployment: about 8%."
              suffix="%"
              placeholder="e.g. 8"
              value={form.payrollTaxPct}
              onChange={set("payrollTaxPct")}
              error={errors.payrollTaxPct}
            />
            <Field
              label="Health insurance and benefits, a year"
              prefix="$"
              placeholder="e.g. 15,000"
              value={form.benefits}
              onChange={set("benefits")}
              error={errors.benefits}
            />
            <Field
              label="401(k) match"
              suffix="%"
              placeholder="e.g. 3"
              value={form.retirementPct}
              onChange={set("retirementPct")}
              error={errors.retirementPct}
            />
          </div>
        </section>

        <section className="pc-panel">
          <p className="pc-panel-label">What it costs to keep them buying</p>
          <div className="ps-grid">
            <Field
              label="Travel, a month"
              hint="Auction trips, flights, hotels, mileage or a demo car."
              prefix="$"
              placeholder="e.g. 1,500"
              value={form.travelPerMonth}
              onChange={set("travelPerMonth")}
              error={errors.travelPerMonth}
            />
            <Field
              label="Phone, laptop, memberships and tools, a month"
              prefix="$"
              placeholder="e.g. 300"
              value={form.toolsPerMonth}
              onChange={set("toolsPerMonth")}
              error={errors.toolsPerMonth}
            />
            <Field
              label="Hiring and training, one time"
              hint="Recruiting, plus the months before a new buyer buys well."
              prefix="$"
              placeholder="e.g. 10,000"
              value={form.hiringCost}
              onChange={set("hiringCost")}
              error={errors.hiringCost}
            />
            <Field
              label="Years a buyer usually stays"
              hint="The hiring cost is spread over these years."
              placeholder="e.g. 3"
              value={form.yearsInJob}
              onChange={set("yearsInJob")}
              error={errors.yearsInJob}
            />
          </div>
        </section>

        <div className="ps-actions">
          <button type="submit" className="pc-pill is-active ps-calc">
            Compare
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
          Only salary and cars a month are required; any box left blank counts as $0. The grey numbers are
          examples, not your numbers.
        </p>
      </form>

      {calc ? <Results inputs={calc.inputs} stale={stale} onRecalculate={calculate} /> : null}
    </div>
  );
}

function Results({
  inputs,
  stale,
  onRecalculate,
}: {
  inputs: BuyerInputs;
  stale: boolean;
  onRecalculate: () => void;
}) {
  const r = compareBuyer(inputs);
  const cheaper = r.savings >= 0;

  return (
    <div className="space-y-4" aria-live="polite">
      {stale ? (
        <div className="ps-stale ps-no-print">
          <span>You changed some numbers. These results are from your last comparison.</span>
          <button type="button" className="pc-pill is-soft" onClick={onRecalculate}>
            Recalculate
          </button>
        </div>
      ) : null}

      <section className="pc-panel">
        <p className="pc-panel-label">
          Buying {cars(inputs.carsPerMonth)} cars a month ({fmtN(r.carsPerYear)} a year)
        </p>
        <div className="ps-kpis">
          <div className="pc-kpi">
            <div className="pc-kpi-label">Your own buyer, a year</div>
            <div className="pc-kpi-value">{fmt$(r.buyerTotal)}</div>
            <div className="pc-kpi-sub">{r.buyerPerCar == null ? "—" : fmt$(r.buyerPerCar)} a car</div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">DealerACQ, a year</div>
            <div className="pc-kpi-value amber">{fmt$(r.acqTotal)}</div>
            <div className="pc-kpi-sub">{fmt$(r.acqPerCar)} a car</div>
          </div>
          <div className="pc-kpi">
            <div className="pc-kpi-label">{cheaper ? "You save a year" : "DealerACQ costs more"}</div>
            <div className={cn("pc-kpi-value", cheaper ? "green" : "red")}>{fmt$(Math.abs(r.savings))}</div>
            <div className="pc-kpi-sub">
              {r.savingsPct == null
                ? "—"
                : cheaper
                  ? `${Math.round(r.savingsPct)}% less than a buyer`
                  : "than your own buyer"}
            </div>
          </div>
        </div>
        <Crossover inputs={inputs} crossover={r.crossoverPerMonth} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">Side by side, a year</p>
        <div className="pc-table-wrap">
          <table className="pc-table ps-table">
            <thead>
              <tr>
                <th>Cost</th>
                <th>Your own buyer</th>
                <th>DealerACQ</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={l.key}>
                  <td>{l.label}</td>
                  <td>{fmt$(l.amount)}</td>
                  <td className="ps-muted-cell">—</td>
                </tr>
              ))}
              <tr>
                <td>
                  DealerACQ purchase fee
                  <span className="ps-sub">
                    {fmtN(r.carsPerYear)} cars × {fmt$(ACQUIRE_FEE_PER_CAR)}
                  </span>
                </td>
                <td className="ps-muted-cell">—</td>
                <td>{fmt$(r.acqTotal)}</td>
              </tr>
              <tr className="ps-strong">
                <td>Total a year</td>
                <td>{fmt$(r.buyerTotal)}</td>
                <td>{fmt$(r.acqTotal)}</td>
              </tr>
              <tr className="ps-strong">
                <td>Cost per car bought</td>
                <td>{r.buyerPerCar == null ? "—" : fmt$(r.buyerPerCar)}</td>
                <td>{fmt$(r.acqPerCar)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PerCarChart buyer={r.buyerPerCar ?? 0} acq={r.acqPerCar} />
      </section>

      <section className="pc-panel">
        <p className="pc-panel-label">Costs that don&apos;t show up on the budget</p>
        <ul className="ps-checklist">
          {HIDDEN_COSTS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="ps-roi">
          <strong>With DealerACQ:</strong> no salary, benefits, travel or hiring. You pay{" "}
          {fmt$(ACQUIRE_FEE_PER_CAR)} for each car bought, and nothing when no car is bought.
        </p>
      </section>

      <p className="ps-hint ps-disclaimer">
        Estimate based on the numbers entered. DealerACQ&apos;s side is the {fmt$(ACQUIRE_FEE_PER_CAR)} purchase
        fee only. The price of the cars themselves isn&apos;t included on either side.
      </p>

      <SavePdfButton />
    </div>
  );
}

/** The volume where a buyer would start to cost less per car than DealerACQ. */
function Crossover({ inputs, crossover }: { inputs: BuyerInputs; crossover: number | null }) {
  if (crossover == null) {
    return (
      <p className="ps-breakeven">
        <strong>DealerACQ costs less at any volume:</strong> this buyer&apos;s pay per car alone is{" "}
        {fmt$(ACQUIRE_FEE_PER_CAR)} or more.
      </p>
    );
  }
  const n = Math.ceil(crossover - 1e-9);
  const below = inputs.carsPerMonth < crossover;
  return (
    <p className={cn("ps-breakeven", !below && "is-bad")}>
      <strong>
        A buyer only costs less than DealerACQ above {fmtN(n)} cars a month.
      </strong>{" "}
      {below
        ? `At ${cars(inputs.carsPerMonth)} a month, DealerACQ is the cheaper way to buy.`
        : `At ${cars(inputs.carsPerMonth)} a month, a buyer costs less on paper; weigh the costs below too.`}
    </p>
  );
}

/** Cost per car bought: the buyer vs DealerACQ. */
function PerCarChart({ buyer, acq }: { buyer: number; acq: number }) {
  const max = Math.max(1, buyer, acq);
  const w = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  return (
    <div className="ps-chart">
      <div className="impact-legend ps-legend">
        <span>
          <i className="impact-swatch is-other" /> Your own buyer
        </span>
        <span>
          <i className="impact-swatch is-acq" /> DealerACQ
        </span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">Your own buyer</span>
        <div className="ps-bar-track">
          <div className="ps-bar is-other is-end" style={{ width: w(buyer) }} title={`${fmt$(buyer)} a car`} />
        </div>
        <span className="ps-bar-value">{fmt$(buyer)} a car</span>
      </div>
      <div className="ps-bar-row">
        <span className="ps-bar-label">DealerACQ</span>
        <div className="ps-bar-track">
          <div className="ps-bar is-acq is-end" style={{ width: w(acq) }} title={`${fmt$(acq)} a car`} />
        </div>
        <span className="ps-bar-value">{fmt$(acq)} a car</span>
      </div>
      <p className="ps-hint">
        Difference: {delta$(buyer - acq)} a car{buyer > acq ? " in DealerACQ's favor" : ""}.
      </p>
    </div>
  );
}
