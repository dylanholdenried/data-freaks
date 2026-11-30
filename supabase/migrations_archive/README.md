# Archived migrations (history only: do not run)

These are the database changes made before 2026-11-30, kept for the record.
**Do not run them.** They don't line up with production:

- Some changes were made by hand and never saved here.
- Some files have different version numbers from the ones production recorded.
- `schema_v1_2026-03.sql` is the original March 2026 schema. Running it would undo later security fixes.

Everything they did is now captured, verified, in one file:
[`supabase/migrations/20261130175428_baseline_production_schema.sql`](../migrations/20261130175428_baseline_production_schema.sql).

That file was exported from production on 2026-11-30. `npm test` checks on every change that it rebuilds production exactly (see `supabase/schema-fingerprint.json`).
