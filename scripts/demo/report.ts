/** Prints the calibration report without touching any database: npx vite-node scripts/demo/report.ts */
import { calibrate } from "../../lib/demo-sim/calibrate";
import { simulate } from "../../lib/demo-sim/simulate";

const today = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const t0 = Date.now();
const sim = simulate({ today });
console.log(`Simulated ${sim.start} to ${sim.today} in ${Date.now() - t0} ms`);
console.log(`deals ${sim.deals.length}, trades ${sim.trades.length}, snapshots ${sim.snapshots.length}, acquire ${sim.acqPurchases.length}`);
let bad = 0;
for (const c of calibrate(sim)) {
  if (!c.ok) bad++;
  console.log(`${c.ok ? "ok  " : "MISS"} ${c.name.padEnd(42)} ${String(c.value).padStart(8)}   (${c.min} to ${c.max})`);
}
console.log(bad ? `${bad} checks missed` : "All checks pass");
