-- Schema fingerprint: one checksum per kind of database object in the "public" schema.
--
-- Run it against PRODUCTION (Supabase SQL editor or the MCP execute_sql tool), and
-- compare with `npm run db:verify`, which builds a scratch database from
-- supabase/migrations/ and runs this same query. Same numbers = the repo files
-- rebuild production exactly. Read-only: it changes nothing.
--
-- To see the individual items of one kind, replace the summary SELECT at the bottom
-- with:  select name, detail from items where kind = 'policy' order by name;
-- (`npm run db:verify -- --detail policy` does that for the scratch database.)

set search_path = "$user", public, extensions;

with items(kind, name, detail) as (
  -- Enum types and their values, in order
  select 'enum', t.typname::text,
         (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)
  from pg_type t
  where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'

  -- Columns: position, type, default, NOT NULL
  union all
  select 'column', c.relname || '.' || a.attname,
         (row_number() over (partition by c.oid order by a.attnum))::text
         || '|' || format_type(a.atttypid, a.atttypmod)
         || '|' || coalesce(pg_get_expr(d.adbin, d.adrelid), '')
         || '|' || a.attnotnull::text
  from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'

  -- Primary keys, unique, check and foreign-key constraints
  union all
  select 'constraint', c.relname || '.' || k.conname, pg_get_constraintdef(k.oid)
  from pg_constraint k join pg_class c on c.oid = k.conrelid
  where c.relnamespace = 'public'::regnamespace

  -- Indexes
  union all
  select 'index', ic.relname::text, pg_get_indexdef(i.indexrelid)
  from pg_index i
  join pg_class ic on ic.oid = i.indexrelid
  join pg_class t on t.oid = i.indrelid
  where t.relnamespace = 'public'::regnamespace

  -- Functions: full definition checksum
  union all
  select 'function', p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid))
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace

  -- Function EXECUTE grants (owner's own grant ignored)
  union all
  select 'function_grant', p.oid::regprocedure::text,
         coalesce((select string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end
                                     || ':' || a.privilege_type, ',' order by 1)
                   from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee <> p.proowner), '')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace

  -- Triggers
  union all
  select 'trigger', c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || '|' || t.tgenabled::text
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relnamespace = 'public'::regnamespace and not t.tgisinternal

  -- Event triggers that call our own functions
  union all
  select 'event_trigger', e.evtname::text,
         e.evtevent || '|' || e.evtfoid::regprocedure::text || '|' || coalesce(array_to_string(e.evttags, ','), '')
         || '|' || e.evtenabled::text
  from pg_event_trigger e
  where e.evtfoid in (select oid from pg_proc where pronamespace = 'public'::regnamespace)

  -- Row-level security switches
  union all
  select 'rls', c.relname::text, c.relrowsecurity::text || '|' || c.relforcerowsecurity::text
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'

  -- Row-level security policies
  union all
  select 'policy', c.relname || '.' || p.polname,
         p.polcmd::text || '|' || p.polpermissive::text
         || '|' || (select string_agg(case when r = 0 then 'public' else pg_get_userbyid(r) end, ',' order by 1)
                    from unnest(p.polroles) r)
         || '|' || coalesce(pg_get_expr(p.polqual, p.polrelid), '')
         || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
  from pg_policy p join pg_class c on c.oid = p.polrelid
  where c.relnamespace = 'public'::regnamespace

  -- Table grants (owner's own grant ignored)
  union all
  select 'table_grant', c.relname::text,
         coalesce((select string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end
                                     || ':' || a.privilege_type, ',' order by 1)
                   from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                   where a.grantee <> c.relowner), '')
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'

  -- Default privileges the postgres role gives to new objects in "public"
  union all
  select 'default_privilege', d.defaclobjtype::text,
         coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, ',' order by 1)
                   from aclexplode(d.defaclacl) a
                   where a.grantee <> d.defaclrole), '')
  from pg_default_acl d
  where d.defaclnamespace = 'public'::regnamespace and pg_get_userbyid(d.defaclrole) = 'postgres'

  -- Descriptions (comments) on tables, columns, functions and types
  union all
  select 'comment', 'rel:' || c.relname || '.' || coalesce(a.attname::text, ''), md5(d.description)
  from pg_description d
  join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass
  left join pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid and d.objsubid > 0
  where c.relnamespace = 'public'::regnamespace
  union all
  select 'comment', 'fn:' || p.oid::regprocedure::text, md5(d.description)
  from pg_description d join pg_proc p on p.oid = d.objoid and d.classoid = 'pg_proc'::regclass
  where p.pronamespace = 'public'::regnamespace
  union all
  select 'comment', 'type:' || t.typname, md5(d.description)
  from pg_description d join pg_type t on t.oid = d.objoid and d.classoid = 'pg_type'::regclass
  where t.typnamespace = 'public'::regnamespace
)
-- @@SUMMARY@@
select kind,
       count(*)::int as n,
       md5(string_agg(name || E'\t' || detail, E'\n' order by name collate "C")) as hash
from items
group by kind
order by kind;
