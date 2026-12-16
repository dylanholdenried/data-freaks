/**
 * Loads 12 months of simulated data into the DEMO database (Localhost Auto Group).
 *
 *   npx vite-node scripts/demo/load.ts            simulate, check, wipe the old demo data, load
 *   npx vite-node scripts/demo/load.ts --dry-run  simulate and check only; touches nothing
 *   npx vite-node scripts/demo/load.ts --today 2026-12-15
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the DealerACQ Demo project in
 * .env.local. It refuses to run against any other project, and refuses if the database holds any
 * group that isn't a "Localhost" demo group.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { syncAcquireOverlaysForStore } from "../../lib/acquire/sync-inventory";
import { ingestInventoryExport } from "../../lib/inventory-command/ingest";
import { calibrate } from "../../lib/demo-sim/calibrate";
import { simulate } from "../../lib/demo-sim/simulate";
import { ACQ_PREFIX, DEMO_GROUP_ID, STORES } from "../../lib/demo-sim/stores";
import type { SimResult } from "../../lib/demo-sim/types";

export const DEMO_SUPABASE_PROJECT_ID = "bvqlsibpmvaqrwmjslfe";
/** Same as lib/demo.ts (which can't be imported here: it uses the app's "@/" paths). */
const PRODUCTION_SUPABASE_PROJECT_ID = "wcovtrhaynfvufwdcyjm";
const SEED_TRIES = 10;

function readEnv(): Record<string, string> {
  const env: Record<string, string> = { ...(process.env as Record<string, string>) };
  const file = path.resolve(__dirname, "../../.env.local");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

function centralToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
}

/** Simulates with seeds derived from the date until every calibration check passes. */
export function simulateCalibrated(today: string): SimResult {
  const base = Number(today.replace(/-/g, ""));
  for (let i = 0; i < SEED_TRIES; i++) {
    const sim = simulate({ today, seed: base + i * 7919 });
    const misses = calibrate(sim).filter((c) => !c.ok);
    if (!misses.length) return sim;
    console.log(`  seed ${i + 1} missed: ${misses.map((m) => `${m.name} (${m.value})`).join("; ")}`);
  }
  throw new Error(`No seed passed the calibration checks in ${SEED_TRIES} tries.`);
}

/**
 * fetch that retries a dropped connection ("fetch failed") or a 502/503/504, up to 5 tries.
 * GitHub's runners occasionally lose a connection partway through the ~1,500 requests a load makes.
 */
async function retryingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(input, init);
      if (attempt < 5 && [502, 503, 504].includes(res.status)) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      if (attempt >= 5) throw err;
      console.log(`  retrying after a network error (${(err as Error).message}), try ${attempt + 1} of 5`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

async function must<T>(label: string, p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

async function insertChunks(sb: SupabaseClient, table: string, rows: object[], size = 500) {
  for (let i = 0; i < rows.length; i += size) {
    await must(`insert ${table}`, sb.from(table).insert(rows.slice(i, i + size)));
  }
}

async function safetyChecks(sb: SupabaseClient, url: string) {
  const ref = new URL(url).hostname.split(".")[0];
  if (ref === PRODUCTION_SUPABASE_PROJECT_ID) throw new Error("This is the PRODUCTION database. Refusing.");
  if (ref !== DEMO_SUPABASE_PROJECT_ID) throw new Error(`Unknown Supabase project ${ref}. Refusing.`);
  const groups = await must("read groups", sb.from("dealer_groups").select("id,name"));
  const strangers = (groups as { id: string; name: string }[]).filter((g) => !g.name.startsWith("Localhost"));
  if (strangers.length) throw new Error(`Found ${strangers.length} non-demo group(s). Refusing.`);
  if (!(groups as { id: string }[]).some((g) => g.id === DEMO_GROUP_ID)) {
    throw new Error("Localhost Auto Group is missing: run supabase/demo/setup.sql first.");
  }
}

async function wipe(sb: SupabaseClient) {
  const storeIds = STORES.map((s) => s.storeId);
  for (const id of storeIds) {
    await must("wipe deals", sb.from("deals").delete().eq("store_id", id));
  }
  await must("wipe purchases", sb.from("acq_purchases").delete().in("store_id", storeIds));
  await must("wipe buyers", sb.from("acq_buyers").delete().eq("dealer_group_id", DEMO_GROUP_ID));
  for (const t of ["inv_snapshots", "inv_daily_metrics", "inv_movements", "inv_price_actions", "inv_acq_tags", "store_calendar_days", "salespeople", "finance_managers", "acquisition_sources"]) {
    await must(`wipe ${t}`, sb.from(t).delete().in("store_id", storeIds));
  }
  const deptIds = STORES.flatMap((s) => [s.newDeptId, s.usedDeptId]);
  await must("wipe goals", sb.from("department_goals").delete().in("department_id", deptIds));
  await must("wipe makes", sb.from("department_makes").delete().in("department_id", deptIds));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const ti = args.indexOf("--today");
  const today = ti >= 0 ? args[ti + 1] : centralToday();

  console.log(`Simulating 12 months ending ${today}...`);
  const sim = simulateCalibrated(today);
  for (const c of calibrate(sim)) console.log(`  ok  ${c.name}: ${c.value}`);
  console.log(`  ${sim.deals.length} deals, ${sim.trades.length} trades, ${sim.snapshots.length} inventory files, ${sim.acqPurchases.length} Acquire purchases`);
  if (dryRun) return console.log("Dry run: nothing written.");

  const env = readEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Add SUPABASE_SERVICE_ROLE_KEY (DealerACQ Demo project) to .env.local first.");
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: retryingFetch },
  });
  await safetyChecks(sb, url);

  const t0 = Date.now();
  const step = (msg: string) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${msg}`);
  step("Wiping old demo data");
  await wipe(sb);

  step("People, sources, goals, calendar");
  await insertChunks(sb, "salespeople", sim.salespeople);
  await insertChunks(sb, "finance_managers", sim.financeManagers);
  await insertChunks(sb, "acquisition_sources", sim.sources);
  await insertChunks(sb, "acquisition_source_departments", sim.sourceDepartments);
  await insertChunks(sb, "department_makes", sim.departmentMakes);
  await insertChunks(sb, "department_goals", sim.goals);
  await insertChunks(sb, "store_calendar_days", sim.calendar);
  for (const s of STORES) {
    await must("inventory settings", sb.from("store_inventory_settings")
      .update({ purchase_source_name: "DealerACQ Purchase", purchase_stock_prefixes: [ACQ_PREFIX] })
      .eq("store_id", s.storeId));
  }

  step("Acquire buyers and purchases");
  await insertChunks(sb, "acq_buyers", sim.acqBuyers);
  await insertChunks(sb, "acq_purchases", sim.acqPurchases.map((p) => ({ ...p, retail_sold_date: p.sold_date })));
  await insertChunks(sb, "acq_stage_events", sim.acqStageEvents);

  step(`Importing ${sim.snapshots.length} daily inventory files through the app's own import`);
  await Promise.all(
    STORES.map(async (store) => {
      const files = sim.snapshots.filter((f) => f.store_id === store.storeId).sort((a, b) => a.date.localeCompare(b.date));
      let last = "";
      for (const f of files) {
        const r = await ingestInventoryExport({
          supabase: sb, storeId: store.storeId, snapshotDate: f.date,
          fileBuffer: Buffer.from(f.csv, "utf8"), filename: f.filename, uploadedBy: null,
        });
        last = r.snapshotId;
      }
      await syncAcquireOverlaysForStore(sb, store.storeId, last);
      step(`  ${store.brand}: ${files.length} files`);
    })
  );

  await insertChunks(sb, "inv_acq_tags", sim.invTags);

  step("Deals, trades and salespeople");
  const deals = sim.deals.map((d) => ({ ...d, closed_on: d.status === "closed" ? d.sale_date : null }));
  await insertChunks(sb, "deals", deals, 400);
  await insertChunks(sb, "trades", sim.trades);
  await insertChunks(sb, "deal_salespeople", sim.dealSalespeople);

  step("Done");
}

main().catch((e) => {
  console.error(`FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
