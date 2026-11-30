// Builds a scratch database from supabase/migrations/ and compares its schema
// fingerprint with the recorded production fingerprint (supabase/schema-fingerprint.json).
//
//   npm run db:verify                    compare with the recorded production fingerprint
//   npm run db:verify -- --print         print this build's fingerprint as JSON
//   npm run db:verify -- --detail policy list the items of one kind (to find a difference)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildScratchDb, fingerprint, fingerprintDetail, migrationFiles } from "./scratch-db.mjs";

const args = process.argv.slice(2);
const db = await buildScratchDb();

if (args[0] === "--detail") {
  for (const row of await fingerprintDetail(db, args[1])) console.log(`${row.name}\t${row.detail}`);
  process.exit(0);
}

const built = await fingerprint(db);
if (args[0] === "--print") {
  console.log(JSON.stringify(built, null, 2));
  process.exit(0);
}

const recordedPath = join(import.meta.dirname, "..", "..", "supabase", "schema-fingerprint.json");
const recorded = JSON.parse(readFileSync(recordedPath, "utf8")).fingerprint;

let ok = true;
const kinds = [...new Set([...Object.keys(recorded), ...Object.keys(built)])].sort();
console.log(`Built from ${migrationFiles().length} migration file(s).\n`);
for (const kind of kinds) {
  const a = recorded[kind];
  const b = built[kind];
  const same = a && b && a.n === b.n && a.hash === b.hash;
  if (!same) ok = false;
  console.log(
    `${same ? "MATCH " : "DIFFER"}  ${kind.padEnd(18)} production ${String(a?.n ?? "-").padStart(4)}   repo ${String(b?.n ?? "-").padStart(4)}`
  );
}
console.log(
  ok
    ? "\nThe repo's migration files rebuild the production schema exactly."
    : "\nMismatch. Use --detail <kind> here and the same query on production to find it."
);
process.exit(ok ? 0 : 1);
