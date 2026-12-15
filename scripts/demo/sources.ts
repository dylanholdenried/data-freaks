/** Prints sold averages by source, before and after DealerACQ: npx vite-node scripts/demo/sources.ts [today] [seed] */
import { daysBetween } from "../../lib/demo-sim/calendar";
import { simulate } from "../../lib/demo-sim/simulate";
import { STORES } from "../../lib/demo-sim/stores";

const today = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const seed = process.argv[3] ? Number(process.argv[3]) : undefined;
const sim = simulate({ today, seed });
const used = new Set(STORES.map((s) => s.usedDeptId));
const sold = sim.deals.filter((d) => d.status !== "dead" && used.has(d.department_id));
const tradeIds = new Set(sim.trades.map((t) => t.deal_id));
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
function table(label: string, rows: typeof sold) {
  console.log(`\n${label} (${rows.length} sold)`);
  const bySrc = new Map<string, typeof sold>();
  for (const d of rows) bySrc.set(d.acquisition_source!, [...(bySrc.get(d.acquisition_source!) ?? []), d]);
  for (const [src, r] of [...bySrc].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`${src.padEnd(20)} ${String(Math.round((r.length / rows.length) * 100)).padStart(3)}%  front ${String(avg(r.map((d) => d.front_profit))).padStart(5)}  back ${String(avg(r.map((d) => d.back_profit))).padStart(5)}  days ${String(avg(r.map((d) => d.age))).padStart(3)}  trade ${Math.round((r.filter((d) => tradeIds.has(d.id)).length / r.length) * 100)}%  price ${avg(r.map((d) => d.sale_price))}`);
  }
  console.log(`${"ALL".padEnd(20)}       front ${avg(rows.map((d) => d.front_profit))}  back ${avg(rows.map((d) => d.back_profit))}  days ${avg(rows.map((d) => d.age))}  trade ${Math.round((rows.filter((d) => tradeIds.has(d.id)).length / rows.length) * 100)}%`);
}
table("Whole year", sold);
table("Before DealerACQ", sold.filter((d) => d.sale_date < sim.acqStart));
table("90+ days into DealerACQ", sold.filter((d) => daysBetween(sim.acqStart, d.sale_date) >= 90));
const months = [...new Set(sold.map((d) => d.sale_date.slice(0, 7)))].sort().slice(1, -1);
console.log("\nUsed sold per month (group):", months.map((m) => `${m.slice(5)}:${sold.filter((d) => d.sale_date.startsWith(m)).length}`).join(" "));
const acqM = [...new Set(sim.acqPurchases.map((p) => p.purchase_date.slice(0, 7)))].sort();
console.log("DealerACQ bought per month (group):", acqM.map((m) => `${m.slice(5)}:${sim.acqPurchases.filter((p) => p.purchase_date.startsWith(m)).length}`).join(" "));
