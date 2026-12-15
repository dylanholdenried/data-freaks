/** Runs the calibration on many "today" dates and seeds and counts misses: npx vite-node scripts/demo/sweep.ts [n] */
import { addDays } from "../../lib/demo-sim/calendar";
import { calibrate } from "../../lib/demo-sim/calibrate";
import { simulate } from "../../lib/demo-sim/simulate";

const n = Number(process.argv[2] ?? 20);
const missCount = new Map<string, number>();
let clean = 0;
for (let i = 0; i < n; i++) {
  const today = addDays("2026-12-15", i * 11);
  const misses = calibrate(simulate({ today })).filter((c) => !c.ok);
  if (!misses.length) clean++;
  for (const m of misses) missCount.set(m.name, (missCount.get(m.name) ?? 0) + 1);
  console.log(today, misses.map((m) => `${m.name}=${m.value}`).join("; ") || "all pass");
}
console.log(`\n${clean}/${n} dates pass every check`);
for (const [k, v] of [...missCount].sort((a, b) => b[1] - a[1])) console.log(`${v}x ${k}`);
