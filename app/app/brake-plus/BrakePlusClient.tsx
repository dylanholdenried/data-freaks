"use client";

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import {
  buildBoard,
  closedIn,
  commissionRate,
  GREEN_AT,
  isEligible,
  payWeekRange,
  payWeeks,
  percentSold,
  percentTone,
  waitingToClose,
  weekDays,
  weekLabel,
  dayAbbrev,
  wholePercent,
  YELLOW_AT,
  type Board,
  type BrakePlusDeal,
  type Range,
  type Tally,
} from "@/lib/brake-plus/compute";
import Percent, { TONE_COLOR } from "@/components/deals/BrakePlusPercent";
import { fmtDate, fmtMoney, fmtRange, fmtUnits } from "@/lib/brake-plus/format";
import { buildPayrollSheets } from "@/lib/brake-plus/payroll-export";
import type { BrakePlusStore } from "@/lib/brake-plus/stores";
import { cn } from "@/lib/utils";
import DrillModal, { type Drill } from "./DrillModal";

type Person = { id: string; name: string; active: boolean };
type Mode = "week" | "month" | "year" | "custom";

const MODES: [Mode, string][] = [
  ["week", "Pay week"],
  ["month", "Month to date"],
  ["year", "Year to date"],
  ["custom", "Custom dates"],
];
const GOAL = Math.round(GREEN_AT * 100);
const CLOSE = Math.round(YELLOW_AT * 100);
const DATE_INPUT =
  "rounded-lg border border-[var(--da-line)] bg-[var(--da-panel)] px-3 py-1.5 text-sm text-[var(--da-text)]";

/** Store percent sold for the chosen period, against the goal. */
function GoalBar({ total }: { total: Tally }) {
  const value = percentSold(total);
  const tone = percentTone(value);
  const shown = value === null ? 0 : wholePercent(value);
  const color = tone ? TONE_COLOR[tone] : "var(--da-muted)";
  return (
    <section className="da-demo-panel px-5 pb-4 pt-4" aria-label="Brake Plus percent sold">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="flex items-baseline gap-3">
          <span className="text-4xl font-bold tabular-nums" style={{ color }}>
            {value === null ? "—" : `${shown}%`}
          </span>
          <span className="text-sm text-[var(--da-text)]">
            {value === null
              ? "No cars closed in this period yet"
              : `${total.carsWithBrakePlus} of ${total.cars} cars closed had Brake Plus`}
          </span>
        </div>
        <span className="text-sm font-semibold text-[var(--da-text)]">Goal: {GOAL}%</span>
      </div>
      <div
        className="bp-bar"
        role="meter"
        aria-label={`Percent sold, goal ${GOAL}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={value === null ? "No cars closed yet" : `${shown}%`}
        style={{ "--bp-tone": color } as CSSProperties}
      >
        <div className="bp-bar-fill" style={{ width: `${shown}%` }} />
        <div className="bp-bar-goal" style={{ left: `${GOAL}%` }} />
      </div>
    </section>
  );
}

/** A number you can click to see the cars behind it. Zero stays plain. */
function Count({ value, label, onClick }: { value: number; label: string; onClick: () => void }) {
  if (value === 0) return <span className="text-[var(--da-muted)]">0</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${fmtUnits(value)}. ${label}`}
      className="rounded px-1 font-semibold text-[var(--da-blue)] underline decoration-dotted underline-offset-4 hover:decoration-solid"
    >
      {fmtUnits(value)}
    </button>
  );
}

export default function BrakePlusClient({
  stores,
  store,
  deals,
  salespeople,
  today,
}: {
  stores: BrakePlusStore[];
  store: BrakePlusStore;
  deals: BrakePlusDeal[];
  salespeople: Person[];
  today: string;
}) {
  const router = useRouter();
  const launch = store.start;
  const startsOn = store.weekStartsOn;
  const weeks = useMemo(() => payWeeks(launch, today, startsOn), [launch, today, startsOn]);
  const [mode, setMode] = useState<Mode>("week");
  const [weekStart, setWeekStart] = useState(weeks[0]);
  const [custom, setCustom] = useState<Range>({
    from: launch,
    to: today < launch ? launch : today,
  });
  const [drill, setDrill] = useState<Drill | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const monthRange = useMemo<Range>(
    () => ({ from: `${today.slice(0, 7)}-01`, to: today }),
    [today]
  );
  const yearRange = useMemo<Range>(
    () => ({ from: `${today.slice(0, 4)}-01-01`, to: today }),
    [today]
  );
  const range = useMemo<Range>(() => {
    if (mode === "week") return payWeekRange(weekStart, launch);
    if (mode === "month") return monthRange;
    if (mode === "year") return yearRange;
    return custom;
  }, [mode, weekStart, launch, monthRange, yearRange, custom]);

  const names = useMemo(() => new Map(salespeople.map((p) => [p.id, p.name])), [salespeople]);
  const board = useMemo(() => buildBoard(deals, range, launch), [deals, range, launch]);
  const month = useMemo(() => buildBoard(deals, monthRange, launch), [deals, monthRange, launch]);
  const year = useMemo(() => buildBoard(deals, yearRange, launch), [deals, yearRange, launch]);
  const waiting = useMemo(() => waitingToClose(deals, launch), [deals, launch]);
  const waitingYes = useMemo(() => waiting.filter((d) => d.brake_plus === true), [waiting]);
  const unanswered = useMemo(
    () => deals.filter((d) => d.brake_plus === null && isEligible(d, launch)),
    [deals, launch]
  );

  const unansweredClosed = unanswered.filter((d) => d.status === "closed");
  const unansweredOpen = unanswered.filter((d) => d.status !== "closed");

  // Everyone active, plus anyone who left but still has cars in the period or this year.
  const rows = useMemo(
    () =>
      salespeople
        .filter((p) => p.active || [board, year].some((b) => b.bySalesperson.has(p.id)))
        .map((p) => ({ ...p, tally: board.bySalesperson.get(p.id) }))
        .sort(
          (a, b) =>
            (b.tally?.units ?? 0) - (a.tally?.units ?? 0) ||
            (b.tally?.cars ?? 0) - (a.tally?.cars ?? 0) ||
            a.name.localeCompare(b.name)
        ),
    [salespeople, board, year]
  );

  // The running columns. The first follows the pay week (or the custom dates) being viewed.
  const firstRange = useMemo(
    () => (mode === "week" || mode === "custom" ? range : payWeekRange(weeks[0], launch)),
    [mode, range, weeks, launch]
  );
  const first = useMemo(() => buildBoard(deals, firstRange, launch), [deals, firstRange, launch]);
  const isPastWeek = mode === "week" && weekStart !== weeks[0];
  const columns = [
    {
      title: mode === "custom" ? "Selected dates" : isPastWeek ? "Full week" : "WTD",
      range: firstRange,
      board: first,
    },
    { title: "MTD", range: monthRange, board: month },
    { title: "YTD", range: yearRange, board: year },
  ];

  const history = useMemo(
    () =>
      weeks.map((start) => {
        const weekRange = payWeekRange(start, launch);
        return { start, range: weekRange, total: buildBoard(deals, weekRange, launch).total };
      }),
    [weeks, deals, launch]
  );

  function openDrill(title: string, r: Range, personId: string | null, onlyBrakePlus = false) {
    const list = closedIn(deals, r, launch).filter(
      (d) =>
        (!personId || d.splits.some((s) => s.salesperson_id === personId)) &&
        (!onlyBrakePlus || d.brake_plus === true)
    );
    setDrill({ title, deals: list, personId });
  }

  function openWaiting() {
    setDrill({ title: `${store.name}: booked, not closed yet`, deals: waiting, personId: null });
  }

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const XLSX = await import("xlsx");
      const { pay, cars } = buildPayrollSheets(deals, names, store.name, range, launch);
      const book = XLSX.utils.book_new();
      const paySheet = XLSX.utils.aoa_to_sheet(pay);
      paySheet["!cols"] = [24, 12, 22, 14, 14].map((wch) => ({ wch }));
      const carSheet = XLSX.utils.aoa_to_sheet(cars);
      carSheet["!cols"] = [24, 12, 12, 18, 30, 18, 12, 12, 13, 18, 12].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(book, paySheet, "Pay");
      XLSX.utils.book_append_sheet(book, carSheet, "Cars");
      XLSX.writeFile(book, `Brake Plus - ${store.name} - ${range.from} to ${range.to}.xlsx`);
    } catch {
      setDownloadError("The download didn't work. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  const weekIdx = weeks.indexOf(weekStart);
  const days = mode === "week" ? weekDays(weekStart) : [];
  const rate = commissionRate(range.to);
  const rateChanges =
    commissionRate(range.from < launch ? launch : range.from) !== rate;

  function tallyCells(person: Person | null) {
    const who = person?.name ?? store.name;
    const id = person?.id ?? null;
    const tallyOf = (b: Board) => (person ? b.bySalesperson.get(person.id) : b.total);
    return (
      <>
        {days.map((day) => (
          <td key={day} className="r">
            {day < launch || day > today ? (
              <span className="text-[var(--da-muted)]">·</span>
            ) : (
              <Count
                value={tallyOf(first)?.unitsByDay[day] ?? 0}
                label={`${who}, ${fmtDate(day)}: show cars`}
                onClick={() =>
                  openDrill(`${who}: ${fmtDate(day)}`, { from: day, to: day }, id, true)
                }
              />
            )}
          </td>
        ))}
        {columns.map((col, i) => {
          const t = tallyOf(col.board);
          const tint = i % 2 === 0 && "bp-total";
          const title = `${who}: ${col.title}, ${fmtRange(col.range)}`;
          return (
            <Fragment key={col.title}>
              <td className={cn("r strong bp-start", tint)}>
                <Count
                  value={t?.units ?? 0}
                  label={`${title}. Show cars with and without Brake Plus`}
                  onClick={() => openDrill(title, col.range, id)}
                />
              </td>
              <td className={cn("r", tint)}>
                <Count
                  value={t?.cars ?? 0}
                  label={`${title}. Show all cars closed`}
                  onClick={() => openDrill(title, col.range, id)}
                />
              </td>
              <td className={cn("r", tint)}>
                <Percent value={percentSold(t)} />
              </td>
            </Fragment>
          );
        })}
      </>
    );
  }

  const tiles = [
    {
      label: "Brake Plus sold",
      value: fmtUnits(board.total.units),
      sub: `of ${board.total.cars} cars closed`,
    },
    {
      label: "Commission",
      value: fmtMoney(board.total.pay),
      sub: rateChanges ? "Rate changes in this period" : `${fmtMoney(rate)} per car`,
    },
    {
      label: "Waiting to close",
      value: (
        <Count
          value={waitingYes.length}
          label="Show cars booked but not closed"
          onClick={openWaiting}
        />
      ),
      sub: "Booked, not payable yet",
    },
    {
      label: "Month to date",
      value: <Percent value={percentSold(month.total)} />,
      sub: `${month.total.units} of ${month.total.cars} cars`,
    },
    {
      label: "Year to date",
      value: <Percent value={percentSold(year.total)} />,
      sub: `${year.total.units} of ${year.total.cars} cars`,
    },
  ];

  return (
    <div className="pc-command space-y-5">
      <header className="pc-head dash-tv-head">
        <div>
          <p className="pc-kicker">Brake Plus</p>
          <h1 className="pc-title">{store.name}</h1>
          <p className="pc-meta">
            {mode === "week" ? "Pay week " : ""}
            {fmtRange(range)} · by the date each deal closed
          </p>
        </div>
        <div className="dash-tv-controls">
          {stores.length > 1 && (
            <div className="pc-pill-row" role="group" aria-label="Store">
              {stores.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === store.id}
                  className={cn("pc-pill", s.id === store.id && "is-active")}
                  onClick={() => router.push(`/app/brake-plus?store=${s.id}`)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <div className="pc-pill-row" role="group" aria-label="Time period">
            {MODES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                className={cn("pc-pill is-soft", mode === value && "is-active")}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {mode === "week" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="pc-pill bp-week-arrow"
              aria-label="Previous pay week"
              title={
                weekIdx >= weeks.length - 1
                  ? `This is the first pay week. Brake Plus started ${fmtDate(launch, true)}.`
                  : "Previous pay week"
              }
              disabled={weekIdx >= weeks.length - 1}
              onClick={() => setWeekStart(weeks[weekIdx + 1])}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[11rem] text-center text-sm font-semibold text-[var(--da-text)]">
              {fmtRange(range)}
              {weekIdx === 0 && (
                <span className="block text-xs font-normal text-[var(--da-muted)]">
                  Current pay week
                </span>
              )}
            </span>
            <button
              type="button"
              className="pc-pill bp-week-arrow"
              aria-label="Next pay week"
              title={weekIdx <= 0 ? "This is the current pay week." : "Next pay week"}
              disabled={weekIdx <= 0}
              onClick={() => setWeekStart(weeks[weekIdx - 1])}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
        {mode === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--da-muted)]">
            <label className="flex items-center gap-2">
              From
              <input
                type="date"
                className={DATE_INPUT}
                value={custom.from}
                min={launch}
                max={custom.to}
                onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2">
              to
              <input
                type="date"
                className={DATE_INPUT}
                value={custom.to}
                min={custom.from}
                onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })}
              />
            </label>
          </div>
        )}
        <button
          type="button"
          className="pc-pill ml-auto inline-flex items-center gap-2"
          onClick={download}
          disabled={downloading}
        >
          <Download className="h-4 w-4" />
          {downloading ? "Preparing…" : "Download for payroll"}
        </button>
      </div>
      {downloadError && (
        <p role="alert" className="text-sm text-[var(--da-red)]">
          {downloadError}
        </p>
      )}

      {unansweredClosed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_srgb,var(--da-amber)_35%,transparent)] bg-[color-mix(in_srgb,var(--da-amber)_12%,transparent)] px-4 py-3">
          <p className="text-sm text-[var(--da-text)]">
            <span className="font-semibold">
              {unansweredClosed.length} closed {unansweredClosed.length === 1 ? "deal has" : "deals have"} no
              Brake Plus answer.
            </span>{" "}
            Reopen {unansweredClosed.length === 1 ? "it" : "each one"}, choose Yes or No, then close
            it again. Until then it counts as not sold.
          </p>
          <button
            type="button"
            className="pc-pill is-soft"
            onClick={() =>
              setDrill({ title: "Closed with no Brake Plus answer", deals: unansweredClosed, personId: null })
            }
          >
            Show deals
          </button>
        </div>
      )}
      {unansweredOpen.length > 0 && (
        <p className="text-sm text-[var(--da-muted)]">
          {unansweredOpen.length} open {unansweredOpen.length === 1 ? "deal needs" : "deals need"} a
          Brake Plus Yes or No before closing.{" "}
          <button
            type="button"
            className="font-semibold text-[var(--da-blue)] hover:underline"
            onClick={() =>
              setDrill({ title: "Open deals that need a Brake Plus answer", deals: unansweredOpen, personId: null })
            }
          >
            Show deals
          </button>
        </p>
      )}

      <GoalBar total={board.total} />

      <section className="da-demo-kpi-grid" aria-label="Store totals">
        {tiles.map((tile) => (
          <div key={tile.label} className="da-demo-kpi">
            <div className="da-demo-kpi-label">{tile.label}</div>
            <div className="da-demo-kpi-value">{tile.value}</div>
            <div className="da-demo-kpi-sub">{tile.sub}</div>
          </div>
        ))}
      </section>

      <section className="da-demo-panel">
        <div className="da-demo-panel-head wrap">
          <h3>By salesperson</h3>
          <span>Click a number to see the cars</span>
        </div>
        <div className="da-demo-table-scroll">
          <table className="da-demo-table bp-table">
            <thead>
              <tr className="bp-groups">
                <td />
                {days.length > 0 && (
                  <th scope="colgroup" colSpan={days.length}>
                    Brake Plus sold each day
                  </th>
                )}
                {columns.map((col, i) => (
                  <th
                    key={col.title}
                    scope="colgroup"
                    colSpan={3}
                    className={cn("bp-start", i % 2 === 0 && "bp-total")}
                  >
                    {col.title}
                  </th>
                ))}
              </tr>
              <tr>
                <th>Salesperson</th>
                {days.map((day) => (
                  <th key={day} className="r">
                    {dayAbbrev(day)} {Number(day.slice(5, 7))}/{Number(day.slice(8, 10))}
                  </th>
                ))}
                {columns.map((col, i) => {
                  const tint = i % 2 === 0 && "bp-total";
                  return (
                    <Fragment key={col.title}>
                      <th className={cn("r bp-start", tint)}>Sold</th>
                      <th className={cn("r", tint)}>Closed</th>
                      <th className={cn("r", tint)}>%</th>
                    </Fragment>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              <tr className="is-hot">
                <td className="strong">Store total</td>
                {tallyCells(null)}
              </tr>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="strong">
                    {p.name}
                    {!p.active && (
                      <span className="ml-2 text-xs font-normal text-[var(--da-muted)]">
                        inactive
                      </span>
                    )}
                  </td>
                  {tallyCells(p)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-3 text-xs text-[var(--da-muted)]">
          Sold is Brake Plus, Closed is all cars closed. MTD and YTD run through today. Green is {GOAL}% or more, yellow is {CLOSE}% to {GOAL - 1}%, red is under {CLOSE}%. On split deals, Sold
          follows the Brake Plus split and the percentage follows the deal split. Every
          deal closed since {fmtDate(launch, true)} counts, whenever the car was sold.
        </p>
      </section>

      <section className="da-demo-panel">
        <div className="da-demo-panel-head wrap">
          <h3>Weekly history</h3>
          <span>{weekLabel(startsOn)}</span>
        </div>
        <div className="da-demo-table-scroll">
          <table className="da-demo-table">
            <thead>
              <tr>
                <th>Pay week</th>
                <th className="r">Cars closed</th>
                <th className="r">Brake Plus</th>
                <th className="r">%</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr
                  key={h.start}
                  className={mode === "week" && h.start === weekStart ? "is-hot" : undefined}
                >
                  <td className="strong">
                    <button
                      type="button"
                      className="text-[var(--da-blue)] hover:underline"
                      onClick={() => {
                        setMode("week");
                        setWeekStart(h.start);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      {fmtRange(h.range)}
                    </button>
                  </td>
                  <td className="r">{h.total.cars}</td>
                  <td className="r">{h.total.units}</td>
                  <td className="r">
                    <Percent value={percentSold(h.total)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {drill && <DrillModal drill={drill} names={names} onClose={() => setDrill(null)} />}
    </div>
  );
}
