import {
  brakePlusShare,
  buildBoard,
  closedIn,
  commissionRate,
  dealShare,
  percentSold,
  type BrakePlusDeal,
  type Range,
} from "./compute";

export type PayrollSheets = {
  pay: (string | number)[][];
  cars: (string | number)[][];
};

const round = (n: number) => Math.round(n * 100) / 100;

/** "2026-12-24" → "12/24/2026" */
const usDate = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;

/** Rows for the payroll workbook: one sheet of totals, one of the cars behind them. */
export function buildPayrollSheets(
  deals: BrakePlusDeal[],
  names: Map<string, string>,
  storeName: string,
  range: Range,
  launch: string
): PayrollSheets {
  const { total, bySalesperson } = buildBoard(deals, range, launch);
  const name = (id: string) => names.get(id) ?? "Unknown";
  const people = [...bySalesperson].sort((a, b) => name(a[0]).localeCompare(name(b[0])));
  const percent = (p: number | null) => (p === null ? "" : `${Math.round(p * 100)}%`);

  const pay: PayrollSheets["pay"] = [
    [`${storeName}: Brake Plus commission`],
    [`Deals closed ${usDate(range.from)} to ${usDate(range.to)}`],
    [],
    ["Salesperson", "Cars closed", "Brake Plus cars to pay", "Brake Plus %", "Commission"],
    ...people.map(([id, t]) => [
      name(id),
      round(t.cars),
      round(t.units),
      percent(percentSold(t)),
      round(t.pay),
    ]),
    ["TOTAL", total.cars, total.units, percent(percentSold(total)), total.pay],
  ];

  const cars: PayrollSheets["cars"] = [
    [
      "Salesperson", "Brake Plus", "Stock #", "Customer", "Vehicle", "Department",
      "Sold", "Closed", "Deal split %", "Brake Plus split %", "Commission",
    ],
  ];
  const lines = closedIn(deals, range, launch).flatMap((d) => d.splits.map((s) => ({ d, s })));
  lines.sort(
    (a, b) =>
      name(a.s.salesperson_id).localeCompare(name(b.s.salesperson_id)) ||
      Number(b.d.brake_plus) - Number(a.d.brake_plus) ||
      a.d.closed_on!.localeCompare(b.d.closed_on!)
  );
  for (const { d, s } of lines) {
    cars.push([
      name(s.salesperson_id),
      d.brake_plus === null ? "Not answered" : d.brake_plus ? "Yes" : "No",
      d.stock_number ?? "",
      d.customer_last_name ?? "",
      d.vehicle,
      d.department,
      usDate(d.sale_date),
      usDate(d.closed_on!),
      round(dealShare(s) * 100),
      d.brake_plus ? round(brakePlusShare(s) * 100) : "",
      d.brake_plus ? round(brakePlusShare(s) * commissionRate(d.closed_on!)) : 0,
    ]);
  }
  return { pay, cars };
}
