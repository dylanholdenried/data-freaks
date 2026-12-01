// Builds a throwaway Postgres 17 database (PGlite, runs inside Node; nothing to
// install, nothing touches production) from the files in supabase/migrations/.
// Used by `npm run db:verify` and by the automated test supabase/tests/migrations.test.ts.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";

const ROOT = join(import.meta.dirname, "..", "..");
export const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
export const FINGERPRINT_SQL = join(ROOT, "supabase", "tests", "schema-fingerprint.sql");

// The small part of Supabase that our schema depends on but does not create itself:
// its API roles, the extensions schema, and auth.users / auth.uid() / auth.role() / auth.jwt().
const SUPABASE_STUB = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create role authenticator login noinherit;
  grant anon, authenticated, service_role to authenticator;
  grant usage on schema public to anon, authenticated, service_role;

  create schema if not exists extensions;
  create schema auth;
  create table auth.users (id uuid primary key, email text);

  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;
  create function auth.role() returns text language sql stable as $$
    select nullif(auth.jwt() ->> 'role', '')
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
`;

export function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** Fresh scratch database with every migration applied, in order. */
export async function buildScratchDb() {
  const db = await PGlite.create({ extensions: { pgcrypto, uuid_ossp } });
  await db.exec(SUPABASE_STUB);
  for (const file of migrationFiles()) {
    // Normalize line endings so a Windows checkout builds the same function bodies as production.
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(/\r\n/g, "\n");
    try {
      await db.exec(sql);
    } catch (err) {
      throw new Error(`Migration ${file} failed on a fresh database: ${err.message}`);
    }
    // Each migration starts from a clean session, like it would on Supabase.
    await db.exec(`reset all; set search_path = "$user", public, extensions;`);
  }
  return db;
}

function fingerprintSql() {
  return readFileSync(FINGERPRINT_SQL, "utf8");
}

/** Per-kind { n, hash } summary, same shape as running the SQL on production. */
export async function fingerprint(db) {
  const results = await db.exec(fingerprintSql());
  const rows = results[results.length - 1].rows;
  return Object.fromEntries(rows.map((r) => [r.kind, { n: r.n, hash: r.hash }]));
}

/** Individual items of one kind, for tracking down a difference. */
export async function fingerprintDetail(db, kind) {
  const [head] = fingerprintSql().split("-- @@SUMMARY@@");
  const results = await db.exec(
    `${head}\nselect name, detail from items where kind = '${kind.replace(/'/g, "''")}' order by name collate "C";`
  );
  return results[results.length - 1].rows;
}
