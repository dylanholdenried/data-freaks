-- Tighten what signed-in users (the `authenticated` role) may do to tables.
--
-- Signed-in users held TRUNCATE (empty a whole table, skipping row-level security),
-- TRIGGER, REFERENCES and MAINTAIN on every public table, and the default privileges
-- gave the same rights on any table created later. The app never uses them: it only
-- reads and writes rows (SELECT/INSERT/UPDATE/DELETE, still governed by RLS policies).
-- Supabase's API cannot issue these commands today, so this closes an unused door
-- rather than an open hole.

revoke truncate, references, trigger, maintain
  on all tables in schema public
  from authenticated;

alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from authenticated;
