"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { fmt$, fmtN } from "@/app/app/profit-center/format";
import {
  Field,
  PrintHeader,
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
  EMPTY_STORE,
  RANGE_PCT,
  SCENARIO_FACTORS,
  activeCards,
  extraCarBreakdown,
  groupBreakdown,
  isByStore,
  parseAmount,
  readCard,
  readForm,
  simulateGroup,
  softwareFeePerStore,
  typedStoreCount,
  type CarBreakdown,
  type CardErrors,
  type FormErrors,
  type GroupInputs,
  type GroupResult,
  type ScenarioKey,
  type SimForm,
  type SimMode,
  type StoreFieldKey,
  type StoreForm,
  type StoreInputs,
  type VolumeScope,
} from "@/lib/profit-simulator/math";

/**
 * Profit Simulator (demo site only), as a step-by-step pop-up (Dylan, 12/18):
 * 1 Get started → 2 Your stores (each store's cars, gross, pack, recon and trades, or one set for
 * the whole group) → 3 How you'll use DealerACQ → 4 Extra cars a month (with what one extra car is
 * worth, line by line) → Results, all inside the pop-up. The results can switch between the two
 * ways of using DealerACQ without going back through the steps:
 * - acquire: DealerACQ buys the cars ($500 each) and the store pays for the software.
 * - software: the store's own team buys more cars with the software; only the software is paid for.
 */

type Copy = {
  modeName: string;
  printTitle: string;
  buyLabel: string;
  buyHint: string;
  buyGross: string;
  withLabel: string;
  /** Who the cost is: "DealerACQ" / "the software". */
  cost: string;
  costPossessive: string;
  extraCars: string;
  grossRow: string;
  disclaimer: string;
  rangeTitle: string;
  summaryBuy: string;
  chartAdded: string;
};

const COPY: Record<SimMode, Copy> = {
  acquire: {
    modeName: "We buy for you (DealerACQ Acquire)",
    printTitle: "what DealerACQ could add",
    buyLabel: "Cars DealerACQ buys for you a month",
    buyHint: "Every car we buy is an extra sale on top of what you sell today.",
    buyGross: "Gross per DealerACQ car",
    withLabel: "With DealerACQ",
    cost: "DealerACQ",
    costPossessive: "DealerACQ's",
    extraCars: "DealerACQ cars",
    grossRow: "Gross on DealerACQ cars",
    disclaimer: "Every DealerACQ purchase is counted as an extra sale.",
    rangeTitle: "If DealerACQ cars gross less or more than yours",
    summaryBuy: "Cars DealerACQ buys a month",
    chartAdded: "Added by DealerACQ",
  },
  software: {
    modeName: "You buy with our software",
    printTitle: "what the DealerACQ software could add",
    buyLabel: "Extra cars your team can buy a month",
    buyHint: "On top of what your buyers buy today, with the same team.",
    buyGross: "Gross per extra car",
    withLabel: "With the software",
    cost: "the software",
    costPossessive: "the software's",
    extraCars: "the extra cars",
    grossRow: "Gross on the extra cars",
    disclaimer: "Every extra car your team buys is counted as an extra sale.",
    rangeTitle: "If the extra cars gross less or more than yours",
    summaryBuy: "Extra cars your team buys a month",
    chartAdded: "Added by the extra cars",
  },
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const STEPS = ["Get started", "Your stores", "How you'll use it", "Extra cars", "Results"] as const;
const RESULTS = STEPS.length - 1;

/** The boxes each step checks before Next; the extra cars are checked on their own step. */
const STORE_STEP_FIELDS: StoreFieldKey[] = [
  "currentUnits",
  "currentFront",
  "currentBack",
  "pack",
  "reconPerCar",
  "reconMarginPct",
  "tradePct",
  "tradeRetailPct",
];
const EXTRA_STEP_FIELDS: StoreFieldKey[] = ["acqUnits"];

function pickErrors(e: CardErrors, keys: StoreFieldKey[]): CardErrors {
  const out: CardErrors = {};
  for (const k of keys) if (e[k]) out[k] = e[k];
  return out;
}

const NO_ERRORS: FormErrors = { cards: [] };

function countErrors(e: FormErrors): number {
  return (e.stores ? 1 : 0) + e.cards.reduce((a, c) => a + Object.values(c).filter(Boolean).length, 0);
}

/** Gross per car from one card as typed (pack optional); null until front and back are numbers. */
function typedGrossPerCar(card: StoreForm): number | null {
  const f = parseAmount(card.currentFront);
  const b = parseAmount(card.currentBack);
  const p = parseAmount(card.pack) ?? 0;
  if (f == null || b == null || ![f, b, p].every(Number.isFinite)) return null;
  return f + b + Math.max(0, p);
}

/** 30% × 55% → "16.5%" of cars bought add a retail trade. */
function retailTradeLine(card: StoreForm): string {
  const t = parseAmount(card.tradePct);
  const r = parseAmount(card.tradeRetailPct);
  if (t == null || r == null || !Number.isFinite(t) || !Number.isFinite(r)) return "—";
  const share = (t * r) / 100;
  return `${share % 1 === 0 ? share.toFixed(0) : share.toFixed(1)}%`;
}

/** "$7,130 back for every $1,000 spent". */
function perThousand(roi: number | null): string {
  return roi == null || !Number.isFinite(roi) ? "—" : fmt$(roi * 1000);
}

/** The two ways to use DealerACQ. */
const MODE_CARDS: { mode: SimMode; title: string; kicker: string; body: string; price: string }[] = [
  {
    mode: "acquire",
    title: "We buy for you",
    kicker: "DealerACQ Acquire",
    body: "Our buyers find and buy the cars your store sells best, and get them to your lot.",
    price: `${fmt$(ACQUIRE_FEE_PER_CAR)} a car bought, plus the software`,
  },
  {
    mode: "software",
    title: "You buy with our software",
    kicker: "DealerACQ software",
    body: "Your own team buys more cars, with the software showing what to buy and what it's worth.",
    price: "The software only, no per-car fee",
  },
];

function softwarePriceLine(stores: number): string {
  const per = softwareFeePerStore(stores);
  return stores > 1
    ? `Software for your ${stores} stores: ${fmt$(per)} a store, ${fmt$(per * stores)} a month.`
    : `Software for one store: ${fmt$(per)} a month.`;
}

/** Store name for headings: typed name, or "Store 2". */
function cardName(card: StoreForm, i: number): string {
  return card.name.trim() || `Store ${i + 1}`;
}

export default function ProfitSimulatorClient() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<SimForm>(EMPTY_FORM);
  const [step, setStep] = useState(0);
  // The furthest step reached, so the step bar can jump back to any of them.
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [modeError, setModeError] = useState(false);
  const [calc, setCalc] = useState<{ inputs: GroupInputs; date: string } | null>(null);
  const [view, setView] = useState<SimMode>("acquire");

  function openPopup() {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
    setOpen(true);
  }

  function closePopup() {
    dialogRef.current?.close();
  }

  // The pop-up opens as soon as the page loads.
  useEffect(() => {
    openPopup();
  }, []);

  const stores = typedStoreCount(form);
  const byStore = isByStore(form);
  const cards = activeCards(form);
  const mode = form.mode || "acquire";
  const t = COPY[mode];

  function setTop(key: "dealership" | "stores") {
    return (v: string) => {
      setForm((f) => ({ ...f, [key]: v }));
      if (key === "stores" && errors.stores) setErrors((e) => ({ ...e, stores: undefined }));
    };
  }

  function setCard(i: number, key: keyof StoreForm) {
    return (v: string) => {
      setForm((f) => {
        const next = [...f.cards];
        while (next.length <= i) next.push(EMPTY_STORE);
        next[i] = { ...next[i], [key]: v };
        return { ...f, cards: next };
      });
      if (errors.cards[i]?.[key as StoreFieldKey]) {
        setErrors((e) => {
          const c = [...e.cards];
          c[i] = { ...c[i], [key]: undefined };
          return { ...e, cards: c };
        });
      }
    };
  }

  /** Fills a store with the store above's numbers (everything but its name and extra cars). */
  function copyFromAbove(i: number) {
    setForm((f) => {
      const next = [...f.cards];
      while (next.length <= i) next.push(EMPTY_STORE);
      const { name: _n, acqUnits: _a, ...rest } = next[i - 1];
      next[i] = { ...next[i], ...rest };
      return { ...f, cards: next };
    });
    setErrors((e) => {
      const c = [...e.cards];
      c[i] = {};
      return { ...e, cards: c };
    });
  }

  function setScope(v: VolumeScope) {
    setForm((f) => ({ ...f, scope: v }));
    setErrors(NO_ERRORS);
  }

  function go(to: number) {
    setErrors(NO_ERRORS);
    setModeError(false);
    setStep(to);
    setReached((r) => Math.max(r, to));
    bodyRef.current?.scrollTo({ top: 0 });
  }

  /** What still needs fixing on one step (only that step's boxes). */
  function errorsFor(i: number): FormErrors {
    if (i === 0) return { stores: readForm(form).errors.stores, cards: [] };
    if (i === 1) return { cards: cards.map((c) => pickErrors(readCard(c).errors, STORE_STEP_FIELDS)) };
    if (i === 3) return { cards: cards.map((c) => pickErrors(readCard(c).errors, EXTRA_STEP_FIELDS)) };
    return NO_ERRORS;
  }

  function calculate() {
    const { inputs } = readForm(form);
    if (!inputs || !form.mode) {
      // Send them to the first step that still needs something.
      const to = [0, 1, 2, 3].find((i) => (i === 2 ? !form.mode : countErrors(errorsFor(i)) > 0)) ?? 0;
      go(to);
      setErrors(errorsFor(to));
      setModeError(to === 2);
      return;
    }
    setCalc({ inputs, date: todayLabel() });
    setView(form.mode);
    go(RESULTS);
  }

  function next() {
    if (step === 2) {
      if (!form.mode) {
        setModeError(true);
        return;
      }
      go(3);
      return;
    }
    const e = errorsFor(step);
    if (countErrors(e) > 0) {
      setErrors(e);
      return;
    }
    if (step === 3) calculate();
    else go(step + 1);
  }

  function startOver() {
    setForm(EMPTY_FORM);
    setCalc(null);
    setReached(0);
    go(0);
  }

  const errorCount = countErrors(errors);
  const name = form.dealership.trim();
  const viewInputs: GroupInputs | null = calc
    ? { ...calc.inputs, acquireFeePerCar: view === "software" ? 0 : ACQUIRE_FEE_PER_CAR }
    : null;

  return (
    <div className="pc-command ps-root space-y-4">
      <section className="pc-panel ps-launch ps-no-print">
        <p className="pc-kicker">Demo</p>
        <h1 className="pc-title">Profit Simulator</h1>
        <p className="pc-meta">
          A few quick steps about your stores, then see what DealerACQ could add. Nothing you type is saved.
        </p>
        <button type="button" className="pc-pill is-active ps-calc" onClick={openPopup}>
          {calc ? "Open your results" : reached > 0 ? "Pick up where you left off" : "Start your Profit Simulator"}
        </button>
      </section>

      <dialog ref={dialogRef} className="ps-modal" aria-labelledby="ps-modal-title" onClose={() => setOpen(false)}>
        {open ? (
          <div className="ps-modal-frame">
            <div className="ps-modal-head ps-no-print">
              <div className="ps-modal-title-row">
                <p id="ps-modal-title" className="ps-modal-title">
                  Profit Simulator{name ? <span className="ps-modal-name"> · {name}</span> : null}
                </p>
                <button type="button" className="ps-modal-close" aria-label="Close" onClick={closePopup}>
                  ✕
                </button>
              </div>
              <ol className="ps-steps" aria-label="Steps">
                {STEPS.map((label, i) => {
                  const canJump = i !== step && i <= reached && (i !== RESULTS || calc != null);
                  return (
                    <li key={label} className={cn(i === step && "is-current", i < step && "is-done")}>
                      <button
                        type="button"
                        disabled={!canJump}
                        aria-current={i === step ? "step" : undefined}
                        onClick={() => (i === RESULTS ? calculate() : go(i))}
                      >
                        <span className="ps-step-num">{i === RESULTS ? "✓" : i + 1}</span>
                        <span className="ps-step-label">{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="ps-modal-body" ref={bodyRef}>
              {step < RESULTS ? (
                <form
                  id="ps-step-form"
                  className="space-y-4"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    next();
                  }}
                >
                  {step === 0 ? (
                    <section className="ps-step">
                      <h2 className="ps-step-title">Get started on your Profit Simulator</h2>
                      <p className="ps-body">
                        Tell us about your Pre-Owned department, pick how you&apos;d use DealerACQ, and see the
                        profit it could add, with a PDF you can keep.
                      </p>
                      <div className="ps-grid">
                        <Field
                          label="Dealership or group name"
                          hint="Optional. Shown at the top of the PDF."
                          value={form.dealership}
                          onChange={setTop("dealership")}
                          inputMode="text"
                        />
                        <Field
                          label="Number of stores"
                          value={form.stores}
                          onChange={setTop("stores")}
                          error={errors.stores}
                          inputMode="numeric"
                        />
                      </div>
                    </section>
                  ) : null}

                  {step === 1 ? (
                    <section className="ps-step">
                      <h2 className="ps-step-title">
                        {stores > 1 ? "Your stores today" : "Your Pre-Owned department today"}
                      </h2>
                      {stores > 1 ? (
                        <div className="ps-scope" role="radiogroup" aria-label="Enter numbers per store or for the group">
                          {(
                            [
                              ["store", "Each store on its own"],
                              ["group", `One set for all ${stores} stores`],
                            ] as [VolumeScope, string][]
                          ).map(([v, label]) => (
                            <button
                              key={v}
                              type="button"
                              role="radio"
                              aria-checked={form.scope === v}
                              className={cn("pc-pill", form.scope === v && "is-active")}
                              onClick={() => setScope(v)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {stores > 1 && !byStore ? (
                        <p className="ps-body">
                          Type the group&apos;s total cars sold and its averages for everything else. Cars are split
                          evenly across your stores.
                        </p>
                      ) : null}
                      <div className="space-y-4">
                        {cards.map((card, i) => (
                          <StoreCard
                            key={i}
                            index={i}
                            card={card}
                            errors={errors.cards[i] ?? {}}
                            byStore={byStore}
                            groupOf={!byStore && stores > 1 ? stores : 0}
                            set={(k) => setCard(i, k)}
                            onCopy={byStore && i > 0 ? () => copyFromAbove(i) : undefined}
                            aboveName={i > 0 ? cardName(cards[i - 1], i - 1) : ""}
                          />
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {step === 2 ? (
                    <section className="ps-step">
                      <h2 className="ps-step-title">How would you like to use DealerACQ?</h2>
                      <div className="ps-choices" role="radiogroup" aria-label="How you'd use DealerACQ">
                        {MODE_CARDS.map((c) => (
                          <button
                            key={c.mode}
                            type="button"
                            role="radio"
                            aria-checked={form.mode === c.mode}
                            className={cn("ps-choice", form.mode === c.mode && "is-on")}
                            onClick={() => {
                              setForm((f) => ({ ...f, mode: c.mode }));
                              setModeError(false);
                            }}
                          >
                            <span className="ps-choice-kicker">{c.kicker}</span>
                            <span className="ps-choice-title">{c.title}</span>
                            <span className="ps-choice-body">{c.body}</span>
                            <span className="ps-choice-price">{c.price}</span>
                          </button>
                        ))}
                      </div>
                      <p className="ps-hint">{softwarePriceLine(stores)}</p>
                      {modeError ? (
                        <p className="ps-error" role="alert">
                          Pick one to continue.
                        </p>
                      ) : null}
                    </section>
                  ) : null}

                  {step === 3 ? (
                    <ExtraCarsStep
                      form={form}
                      cards={cards}
                      byStore={byStore}
                      stores={stores}
                      errors={errors}
                      t={t}
                      set={(i) => setCard(i, "acqUnits")}
                    />
                  ) : null}
                </form>
              ) : null}

              {step === RESULTS && calc && viewInputs ? (
                <div className="space-y-4">
                  <PrintHeader title={`${name ? `${name}: ` : ""}${COPY[view].printTitle}`} date={calc.date} />
                  <div className="ps-scope ps-no-print" role="radiogroup" aria-label="How you'd use DealerACQ">
                    {MODE_CARDS.map((c) => (
                      <button
                        key={c.mode}
                        type="button"
                        role="radio"
                        aria-checked={view === c.mode}
                        className={cn("pc-pill", view === c.mode && "is-active")}
                        onClick={() => {
                          // Keep the steps in step with the results, so Change numbers shows the same choice.
                          setView(c.mode);
                          setForm((f) => ({ ...f, mode: c.mode }));
                        }}
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                  <Results inputs={viewInputs} t={COPY[view]} />
                  <section className="pc-panel ps-no-print">
                    <p className="pc-panel-label">See it in a real example</p>
                    {view === "software" ? (
                      <p className="ps-body">
                        Buy-Box scores every model your store sells on front, back, turn and trades, so your
                        buyers know which cars to go after.{" "}
                        <Link href="/app/buy-box" className="ps-link">
                          Open Buy-Box
                        </Link>
                      </p>
                    ) : (
                      <p className="ps-body">
                        The Impact tab shows a dealer group&apos;s Pre-Owned results before and since DealerACQ
                        started buying for it.{" "}
                        <Link href="/app/acquire/performance?tab=impact" className="ps-link">
                          Open Acquire Performance → Impact
                        </Link>
                      </p>
                    )}
                  </section>
                </div>
              ) : null}
            </div>

            <div className="ps-modal-foot ps-no-print">
              {step > 0 && step < RESULTS ? (
                <button type="button" className="pc-pill" onClick={() => go(step - 1)}>
                  ← Back
                </button>
              ) : null}
              {step < RESULTS ? (
                <button type="submit" form="ps-step-form" className="pc-pill is-active ps-calc">
                  {step === 3 ? "Calculate impact" : "Next →"}
                </button>
              ) : (
                <>
                  <button type="button" className="pc-pill" onClick={() => go(3)}>
                    ← Change numbers
                  </button>
                  <button type="button" className="pc-pill" onClick={startOver}>
                    Start over
                  </button>
                  <button type="button" className="pc-pill is-active" onClick={() => window.print()}>
                    Save as PDF
                  </button>
                </>
              )}
              {errorCount > 0 ? (
                <p className="ps-error" role="alert">
                  Fill in the {errorCount === 1 ? "box" : `${errorCount} boxes`} marked in red.
                </p>
              ) : null}
              {step < RESULTS ? (
                <span className="ps-step-count">
                  Step {step + 1} of {RESULTS}
                </span>
              ) : (
                <span className="ps-step-count">In the print window, choose &quot;Save as PDF&quot;.</span>
              )}
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}

/** One store's numbers (or the whole group's): cars and gross, then recon and trades. */
function StoreCard({
  index,
  card,
  errors,
  byStore,
  groupOf,
  set,
  onCopy,
  aboveName,
}: {
  index: number;
  card: StoreForm;
  errors: CardErrors;
  byStore: boolean;
  /** Number of stores when one set of numbers covers the whole group; 0 otherwise. */
  groupOf: number;
  set: (key: keyof StoreForm) => (v: string) => void;
  onCopy?: () => void;
  aboveName: string;
}) {
  const perStore = groupOf ? (parseAmount(card.currentUnits) ?? 0) / groupOf : 0;
  return (
    <div className="ps-store">
      {byStore ? (
        <div className="ps-store-head">
          <span className="ps-store-num">{index + 1}</span>
          <div className="ps-store-name">
            <Field
              label="Store name"
              value={card.name}
              onChange={set("name")}
              inputMode="text"
              placeholder={`Store ${index + 1}`}
            />
          </div>
          {onCopy ? (
            <button type="button" className="pc-pill is-soft ps-copy" onClick={onCopy}>
              Copy numbers from {aboveName}
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="ps-group-label">Sales and gross</p>
      <div className="ps-grid">
        <Field
          label={groupOf ? "Used cars sold a month, whole group" : "Used cars sold a month"}
          hint={groupOf && Number.isFinite(perStore) && perStore > 0 ? `${fmtN(perStore, 1)} a store.` : undefined}
          value={card.currentUnits}
          onChange={set("currentUnits")}
          error={errors.currentUnits}
        />
        <Field
          label="Average front gross"
          prefix="$"
          value={card.currentFront}
          onChange={set("currentFront")}
          error={errors.currentFront}
        />
        <Field
          label="Average back gross"
          prefix="$"
          value={card.currentBack}
          onChange={set("currentBack")}
          error={errors.currentBack}
        />
        <Field
          label="Dealer pack per car"
          hint="Optional. Added back to gross."
          prefix="$"
          value={card.pack}
          onChange={set("pack")}
          error={errors.pack}
        />
        <TotalBox label="Total gross per car" value={typedGrossPerCar(card)} hint="Front + back + pack" />
      </div>
      <p className="ps-group-label">Recon and trades</p>
      <div className="ps-grid">
        <Field
          label="Recon per car"
          hint="Optional. What your shop bills."
          prefix="$"
          value={card.reconPerCar}
          onChange={set("reconPerCar")}
          error={errors.reconPerCar}
        />
        <Field
          label="Profit margin on recon"
          hint="Your service department's margin."
          suffix="%"
          value={card.reconMarginPct}
          onChange={set("reconMarginPct")}
          error={errors.reconMarginPct}
        />
        <Field
          label="Trade percentage"
          hint="Cars bought that bring a trade. 0 leaves trades out."
          suffix="%"
          value={card.tradePct}
          onChange={set("tradePct")}
          error={errors.tradePct}
        />
        <Field
          label="Trades you retail"
          hint="The rest are wholesaled and count as $0."
          suffix="%"
          value={card.tradeRetailPct}
          onChange={set("tradeRetailPct")}
          error={errors.tradeRetailPct}
        />
        <div className="ps-field">
          <p className="ps-label">Cars that add a retail trade</p>
          <div className="ps-total" aria-live="polite">
            {retailTradeLine(card)}
          </div>
          <p className="ps-hint">Trade % × retailed %</p>
        </div>
      </div>
    </div>
  );
}

/** A card's numbers for the live breakdown, ignoring boxes that aren't filled in yet. */
function looseStore(card: StoreForm, name: string): StoreInputs | null {
  const n = (raw: string) => {
    const v = parseAmount(raw);
    return v != null && Number.isFinite(v) ? v : 0;
  };
  const front = parseAmount(card.currentFront);
  const back = parseAmount(card.currentBack);
  if (front == null || back == null || !Number.isFinite(front) || !Number.isFinite(back)) return null;
  const tradePct = n(card.tradePct);
  return {
    name,
    currentUnits: n(card.currentUnits),
    currentFront: front,
    currentBack: back,
    pack: n(card.pack),
    acqUnits: n(card.acqUnits),
    reconPerCar: parseAmount(card.reconMarginPct) != null ? n(card.reconPerCar) : 0,
    reconMarginPct: n(card.reconMarginPct),
    includeTrades: tradePct > 0,
    tradePct,
    tradeRetailPct: n(card.tradeRetailPct),
  };
}

/** Step 4: the extra cars a month, what one is worth, and the break-even. */
function ExtraCarsStep({
  form,
  cards,
  byStore,
  stores,
  errors,
  t,
  set,
}: {
  form: SimForm;
  cards: StoreForm[];
  byStore: boolean;
  stores: number;
  errors: FormErrors;
  t: Copy;
  set: (i: number) => (v: string) => void;
}) {
  const loose = cards.map((c, i) => looseStore(c, cardName(c, i)));
  const ready = loose.every((s) => s != null);
  const columns: { name: string; b: CarBreakdown }[] = ready
    ? (loose as StoreInputs[]).map((s) => ({ name: s.name, b: extraCarBreakdown(s) }))
    : [];
  if (ready && columns.length > 1) {
    columns.push({ name: "Group average", b: groupBreakdown(loose as StoreInputs[]) });
  }

  return (
    <section className="ps-step">
      <h2 className="ps-step-title">{t.buyLabel}</h2>
      <p className="ps-body">{t.buyHint}</p>
      {byStore ? (
        <div className="ps-extra-list">
          {cards.map((c, i) => (
            <Field
              key={i}
              label={cardName(c, i)}
              value={c.acqUnits}
              onChange={set(i)}
              error={errors.cards[i]?.acqUnits}
            />
          ))}
        </div>
      ) : (
        <div className="ps-grid">
          <Field
            label={stores > 1 ? "Extra cars a month, whole group" : "Extra cars a month"}
            hint={stores > 1 ? "Split evenly across your stores." : undefined}
            value={cards[0]?.acqUnits ?? ""}
            onChange={set(0)}
            error={errors.cards[0]?.acqUnits}
          />
        </div>
      )}

      {columns.length ? (
        <>
          <p className="ps-compare-note">
            Two ways to show what one extra car is worth. Pick the one you like and the other goes away.
          </p>
          <div className="ps-breakdown-options">
            <div>
              <p className="ps-option-tag">Option A · List</p>
              <BreakdownList columns={columns} t={t} />
            </div>
            <div>
              <p className="ps-option-tag">Option B · Bar</p>
              <BreakdownBars columns={columns} t={t} />
            </div>
          </div>
        </>
      ) : null}
      <BreakEvenHint form={form} />
    </section>
  );
}

type BreakdownLine = { key: keyof CarBreakdown; label: string; sub: (b: CarBreakdown) => string | null };

const LINES: BreakdownLine[] = [
  { key: "front", label: "Front gross", sub: () => null },
  { key: "back", label: "Back gross", sub: () => null },
  { key: "pack", label: "Dealer pack", sub: () => null },
  { key: "recon", label: "Recon profit", sub: () => "Recon per car × your margin" },
  {
    key: "trade",
    label: "Trade profit",
    sub: (b) =>
      b.retailTradePct > 0
        ? `${fmtN(b.retailTradePct, 1)}% add a retail trade × ${fmt$(b.perTrade)} (its gross and recon)`
        : "No trades counted",
  },
];

/** Option A: a receipt-style list, one column per store. */
function BreakdownList({ columns, t }: { columns: { name: string; b: CarBreakdown }[]; t: Copy }) {
  const one = columns.length === 1;
  return (
    <div className="pc-table-wrap">
      <table className="pc-table ps-table ps-receipt">
        <thead>
          <tr>
            <th>{t.buyGross}</th>
            {columns.map((c) => (
              <th key={c.name}>{one ? "Per car" : c.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {LINES.map((l) => (
            <tr key={l.key}>
              <td>
                {l.label}
                {one && l.sub(columns[0].b) ? <span className="ps-sub">{l.sub(columns[0].b)}</span> : null}
              </td>
              {columns.map((c) => (
                <td key={c.name}>{fmt$(c.b[l.key])}</td>
              ))}
            </tr>
          ))}
          <tr className="ps-strong">
            <td>Total per extra car</td>
            {columns.map((c) => (
              <td key={c.name}>{fmt$(c.b.total)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Option B: one bar per store, split into the same parts, with each part labeled. */
function BreakdownBars({ columns, t }: { columns: { name: string; b: CarBreakdown }[]; t: Copy }) {
  const max = Math.max(1, ...columns.map((c) => c.b.total));
  return (
    <div className="ps-bd">
      <div className="ps-bd-legend">
        {LINES.map((l, i) => (
          <span key={l.key}>
            <i className={`ps-bd-swatch ps-bd-s${i + 1}`} /> {l.label}
          </span>
        ))}
      </div>
      {columns.map((c) => (
        <div key={c.name} className="ps-bd-row">
          <div className="ps-bd-top">
            <span className="ps-bd-name">{columns.length === 1 ? t.buyGross : c.name}</span>
            <span className="ps-bd-total">{fmt$(c.b.total)}</span>
          </div>
          <div
            className="ps-bd-track"
            role="img"
            aria-label={`${c.name}: ${LINES.map((l) => `${l.label} ${fmt$(c.b[l.key])}`).join(", ")}`}
          >
            {LINES.map((l, i) =>
              c.b[l.key] > 0 ? (
                <div
                  key={l.key}
                  className={`ps-bd-seg ps-bd-s${i + 1}`}
                  style={{ width: `${(c.b[l.key] / max) * 100}%` }}
                  title={`${l.label}: ${fmt$(c.b[l.key])}`}
                />
              ) : null
            )}
          </div>
          <div className="ps-bd-values">
            {LINES.map((l, i) => (
              <span key={l.key}>
                <i className={`ps-bd-swatch ps-bd-s${i + 1}`} /> {fmt$(c.b[l.key])}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Step 4: how many cars a month cover the cost, before the dealer even calculates. */
function BreakEvenHint({ form }: { form: SimForm }) {
  const filled: SimForm = {
    ...form,
    cards: form.cards.map((c) => ({ ...c, acqUnits: c.acqUnits.trim() ? c.acqUnits : "0" })),
  };
  const { inputs } = readForm(filled);
  if (!inputs) return null;
  const g = simulateGroup(inputs);
  const t = COPY[form.mode || "acquire"];
  if (g.breakEven == null) {
    const bad = g.byStore.filter((b) => b.breakEven == null).map((b) => b.name);
    return (
      <p className="ps-breakeven is-bad">
        <strong>No break-even{inputs.byStore ? ` at ${bad.join(", ")}` : ""}:</strong> at this gross, the cars
        don&apos;t earn enough to cover {t.costPossessive} cost.
      </p>
    );
  }
  return (
    <p className="ps-breakeven">
      <strong>
        Break-even: <BreakEvenCount g={g} />.
      </strong>{" "}
      Every car past that is profit after {t.costPossessive} cost.
    </p>
  );
}

/** "1 car a month", "1 car a month per store (3 for the group)" or "6 cars a month for the group (Linn 1, …)". */
function BreakEvenCount({ g }: { g: GroupResult }) {
  const n = g.breakEven ?? 0;
  const carsWord = (x: number) => `${x} ${x === 1 ? "car" : "cars"}`;
  if (g.stores === 1) return <>{carsWord(n)} a month</>;
  const each = g.byStore.map((b) => b.breakEven ?? 0);
  if (each.every((x) => x === each[0])) {
    return (
      <>
        {carsWord(each[0])} a month per store ({n} for the group)
      </>
    );
  }
  return (
    <>
      {carsWord(n)} a month for the group ({g.byStore.map((b) => `${b.name} ${b.breakEven}`).join(", ")})
    </>
  );
}

function Results({ inputs, t }: { inputs: GroupInputs; t: Copy }) {
  const r = simulateGroup(inputs);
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
  if (r.today.pack > 0 || r.withAcq.pack > 0) {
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
      <section className="pc-panel ps-print-only">
        <p className="pc-panel-label">The numbers used</p>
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
        <BreakEven r={r} t={t} />
      </section>

      {inputs.byStore ? <ByStorePanel r={r} t={t} /> : null}

      <section className="pc-panel">
        <p className="pc-panel-label">Today vs {t.withLabel.toLowerCase()}, a month</p>
        <p className="ps-hint ps-table-note">
          {cap(t.extraCars)} at your own gross: {fmt$(r.acqGrossPerCar)} a car
          {inputs.byStore ? " on average" : ""}.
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
              {r.added.tradesTaken > 0 ? (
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
    </div>
  );
}

/** How many purchases a month pay for DealerACQ; everything past that is profit. */
function BreakEven({ r, t }: { r: GroupResult; t: Copy }) {
  const entered = r.added.acqUnits;
  if (r.breakEven == null) {
    const bad = r.byStore.filter((b) => b.breakEven == null).map((b) => b.name);
    return (
      <p className="ps-breakeven is-bad">
        <strong>No break-even{r.stores > 1 && bad.length < r.stores ? ` at ${bad.join(", ")}` : ""}:</strong>{" "}
        {r.cost.acquireFees > 0
          ? `at this gross, a car earns too little to cover DealerACQ's ${fmt$(ACQUIRE_FEE_PER_CAR)} fee and the software.`
          : "at this gross, the extra cars don't cover the software."}
      </p>
    );
  }
  const n = r.breakEven;
  const covered = entered >= n;
  const extra = entered - n;
  return (
    <p className={cn("ps-breakeven", !covered && "is-bad")}>
      <strong>
        Break-even: <BreakEvenCount g={r} />.
      </strong>{" "}
      {covered
        ? extra > 0
          ? `That covers ${t.costPossessive} full cost; the other ${cars(extra)} ${extra === 1 ? "car is" : "cars are"} profit.`
          : `That covers ${t.costPossessive} full cost.`
        : `At ${cars(entered)} a month, ${t.cost} costs more than ${t.extraCars} add.`}
    </p>
  );
}

/** Each store's share: what it sells, what it adds, and its own break-even. */
function ByStorePanel({ r, t }: { r: GroupResult; t: Copy }) {
  const fee = r.cost.acquireFees / Math.max(1, r.added.acqUnits);
  return (
    <section className="pc-panel">
      <p className="pc-panel-label">Store by store, a month</p>
      <div className="pc-table-wrap">
        <table className="pc-table ps-table">
          <thead>
            <tr>
              <th>Store</th>
              <th>Cars today</th>
              <th>Extra cars</th>
              <th>Profit per extra car</th>
              <th>Added profit</th>
              <th>Net after {t.cost}</th>
              <th>Break-even</th>
            </tr>
          </thead>
          <tbody>
            {r.byStore.map((b, i) => {
              const net = b.result.added.profit - b.result.added.acqUnits * fee - r.cost.softwareFeePerStore;
              return (
                <tr key={i}>
                  <td>{b.name}</td>
                  <td>{cars(b.result.today.units)}</td>
                  <td>{cars(b.result.added.acqUnits)}</td>
                  <td>{fmt$(extraCarBreakdown(b.inputs).total)}</td>
                  <td>{fmt$(b.result.added.profit)}</td>
                  <td className={net >= 0 ? "ps-pos" : "ps-neg"}>{delta$(net)}</td>
                  <td>{b.breakEven == null ? "None" : `${b.breakEven} ${b.breakEven === 1 ? "car" : "cars"}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ps-hint ps-table-note">
        Profit per extra car counts front, back, pack, recon and trade profit. Each store carries its share of the
        software ({fmt$(r.cost.softwareFeePerStore)}).
      </p>
    </section>
  );
}

const SCENARIOS: { key: ScenarioKey; label: string }[] = [
  { key: "low", label: `Low (−${RANGE_PCT}%)` },
  { key: "expected", label: "Expected" },
  { key: "high", label: `High (+${RANGE_PCT}%)` },
];

/** The headline numbers if the extra cars gross 25% less or more than the stores' own cars. */
function RangePanel({ inputs, t }: { inputs: GroupInputs; t: Copy }) {
  const results = SCENARIOS.map((s) => ({ ...s, r: simulateGroup(inputs, SCENARIO_FACTORS[s.key]) }));
  const rows: { label: string; value: (r: GroupResult) => string; tone?: (r: GroupResult) => string | undefined }[] = [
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

/** The numbers typed in, on the PDF: a list for one set, a table for store by store. */
function InputsSummary({ inputs, t }: { inputs: GroupInputs; t: Copy }) {
  const pct = (v: number) => `${fmtN(v, 0)}%`;
  const recon = (s: StoreInputs) => (s.reconPerCar > 0 ? `${fmt$(s.reconPerCar)} at ${pct(s.reconMarginPct)}` : "—");
  const trades = (s: StoreInputs) => (s.includeTrades ? `${pct(s.tradePct)}, ${pct(s.tradeRetailPct)} retailed` : "—");
  if (inputs.byStore) {
    return (
      <div className="space-y-2">
        <p className="ps-hint">How you&apos;d use DealerACQ: {t.modeName}</p>
        <table className="pc-table ps-table">
          <thead>
            <tr>
              <th>Store</th>
              <th>Cars sold</th>
              <th>Front / back</th>
              <th>Pack</th>
              <th>Recon</th>
              <th>Trades</th>
              <th>Extra cars</th>
            </tr>
          </thead>
          <tbody>
            {inputs.stores.map((s, i) => (
              <tr key={i}>
                <td>{s.name}</td>
                <td>{cars(s.currentUnits)}</td>
                <td>
                  {fmt$(s.currentFront)} / {fmt$(s.currentBack)}
                </td>
                <td>{s.pack > 0 ? fmt$(s.pack) : "—"}</td>
                <td>{recon(s)}</td>
                <td>{trades(s)}</td>
                <td>{cars(s.acqUnits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const s = inputs.stores[0];
  const n = inputs.stores.length;
  const items: [string, string][] = [
    ["How you'd use DealerACQ", t.modeName],
    ["Stores", fmtN(n)],
    [n > 1 ? "Cars sold a month, group" : "Cars sold a month", cars(s.currentUnits * n)],
    ["Average front / back gross", `${fmt$(s.currentFront)} / ${fmt$(s.currentBack)}`],
  ];
  if (s.pack > 0) items.push(["Dealer pack per car", fmt$(s.pack)]);
  items.push([n > 1 ? `${t.summaryBuy}, group` : t.summaryBuy, cars(s.acqUnits * n)]);
  if (s.reconPerCar > 0) items.push(["Recon per car / margin", recon(s)]);
  if (s.includeTrades) items.push(["Trade percentage", trades(s)]);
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
