-- Admin activity log: a permanent, append-only record of DealerACQ staff access and changes.
--
-- Promised in the draft Data Protection Addendum (Section 3, item 5: "logging of
-- administrative access and changes"). Decided 12/17: build it before the first dealer signs.
--
-- What lands here:
--   1. Every change to the access-control tables (dealer_groups, stores, profiles,
--      user_store_access, dealer_group_requests), whoever makes it: one row per changed row,
--      with the old and new values of each changed column.
--   2. Every change to dealer data tables (deals, trades, inventory, Acquire, setup...) made
--      by DealerACQ staff, from the admin panel, or directly in the database (Supabase
--      dashboard, SQL, migrations). One row per statement, with the row count. Dealers'
--      own everyday edits are NOT logged here (they are their own records).
--   3. Things the app writes itself (lib/admin-activity.ts): staff opening a dealer group's
--      data, password resets and invites sent, and other admin actions that don't touch
--      these tables.
--
-- Who did it ("source"):
--   admin_panel  the admin panel's server code (service role) names the signed-in staff
--                member in the x-dealeracq-actor request header. The header is trusted only
--                on service-role requests, which only our server can make.
--   app          a signed-in user through the app (actor = their profile).
--   system       our server code with no staff member named (sign-ups, background work).
--   auth         Supabase Auth itself.
--   database     a direct database session (dashboard, SQL editor, migrations, Claude).
--
-- Nobody can change or delete log rows: no API role has UPDATE/DELETE, and a trigger blocks
-- UPDATE, DELETE and TRUNCATE for everyone, the database owner included. Only the server
-- (service role) can read it, behind the platform-staff gate in /admin/activity.
--
-- New tables: add them to one of the two lists at the bottom (or say why not).

create table public.admin_activity_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  source text not null
    check (source in ('admin_panel', 'app', 'system', 'auth', 'database')),
  actor_profile_id uuid,
  actor_is_staff boolean not null default false,
  action text not null,
  table_name text,
  record_id text,
  dealer_group_id uuid,
  store_id uuid,
  row_count integer,
  changes jsonb not null default '{}'::jsonb,
  detail text
);

comment on table public.admin_activity_log is
  'Append-only log of DealerACQ staff access and changes (DPA Section 3 item 5). Never updated or deleted.';

create index admin_activity_log_occurred_at_idx on public.admin_activity_log (occurred_at desc);
create index admin_activity_log_actor_idx on public.admin_activity_log (actor_profile_id, occurred_at desc);
create index admin_activity_log_group_idx on public.admin_activity_log (dealer_group_id, occurred_at desc);

alter table public.admin_activity_log enable row level security;
revoke all on table public.admin_activity_log from public, anon, authenticated, service_role;
grant select, insert on table public.admin_activity_log to service_role;

-- Append-only, for everyone.
create function public.admin_activity_log_block_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'admin_activity_log is append-only: rows cannot be changed or deleted';
end
$$;
revoke all on function public.admin_activity_log_block_changes() from public, anon, authenticated;

create trigger admin_activity_log_no_update_delete
  before update or delete on public.admin_activity_log
  for each row execute function public.admin_activity_log_block_changes();
create trigger admin_activity_log_no_truncate
  before truncate on public.admin_activity_log
  for each statement execute function public.admin_activity_log_block_changes();

-- Who is making the current change. Returns one row.
create function public.admin_activity_actor(
  out source text,
  out actor_profile_id uuid,
  out actor_is_staff boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_claims jsonb;
  v_role text;
  v_sub text;
  v_header text;
  v_actor_role text;
begin
  actor_is_staff := false;
  begin
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    v_claims := null;
  end;
  v_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), v_claims ->> 'role');
  v_sub := coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), v_claims ->> 'sub');

  if v_role = 'service_role' then
    begin
      v_header := nullif(current_setting('request.headers', true), '')::json ->> 'x-dealeracq-actor';
    exception when others then
      v_header := null;
    end;
    if v_header ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      source := 'admin_panel';
      actor_profile_id := v_header::uuid;
    else
      source := 'system';
    end if;
  elsif v_role in ('authenticated', 'anon') then
    source := 'app';
    if v_sub ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      actor_profile_id := v_sub::uuid;
    end if;
  elsif session_user::text = 'supabase_auth_admin' then
    source := 'auth';
  else
    source := 'database';
  end if;

  if actor_profile_id is not null then
    select p.role into v_actor_role from public.profiles p where p.id = actor_profile_id;
    actor_is_staff := coalesce(v_actor_role in ('owner_admin', 'platform_admin'), false);
  end if;
  return;
end
$$;
revoke all on function public.admin_activity_actor() from public, anon, authenticated;

-- Row-level logging for the access-control tables: every change, by anyone.
create function public.admin_activity_log_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a record;
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_changes jsonb := '{}'::jsonb;
  k text;
  v_group uuid;
  v_store uuid;
begin
  select * into a from public.admin_activity_actor();

  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  v_row := coalesce(v_new, v_old);

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k) then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_array(v_old -> k, v_new -> k));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return null; -- nothing really changed
    end if;
  else
    v_changes := v_row;
  end if;

  if tg_table_name = 'dealer_groups' then
    v_group := (v_row ->> 'id')::uuid;
  elsif tg_table_name = 'stores' then
    v_store := (v_row ->> 'id')::uuid;
    v_group := (v_row ->> 'dealer_group_id')::uuid;
  else
    v_store := (v_row ->> 'store_id')::uuid;
    v_group := (v_row ->> 'dealer_group_id')::uuid;
    if v_group is null and v_store is not null then
      select s.dealer_group_id into v_group from public.stores s where s.id = v_store;
    end if;
  end if;

  insert into public.admin_activity_log
    (source, actor_profile_id, actor_is_staff, action, table_name, record_id,
     dealer_group_id, store_id, row_count, changes)
  values
    (a.source, a.actor_profile_id, a.actor_is_staff, lower(tg_op), tg_table_name,
     coalesce(v_row ->> 'id', v_row ->> 'user_id'), v_group, v_store, 1, v_changes);
  return null;
end
$$;
revoke all on function public.admin_activity_log_row() from public, anon, authenticated;

-- Statement-level logging for dealer data tables: only staff, the admin panel and direct
-- database sessions (dealers' own edits are skipped). One row per statement.
create function public.admin_activity_log_statement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a record;
  v_count integer;
  v_ids text[];
  v_stores uuid[];
  v_groups uuid[];
begin
  select * into a from public.admin_activity_actor();

  if not (a.source in ('admin_panel', 'database') or a.actor_is_staff) then
    return null;
  end if;

  if tg_op = 'DELETE' then
    select count(*), (array_agg(to_jsonb(t) ->> 'id'))[1:20],
           array_agg(distinct (to_jsonb(t) ->> 'store_id')::uuid) filter (where to_jsonb(t) ? 'store_id'),
           array_agg(distinct (to_jsonb(t) ->> 'dealer_group_id')::uuid) filter (where to_jsonb(t) ? 'dealer_group_id')
      into v_count, v_ids, v_stores, v_groups
      from old_rows t;
  else
    select count(*), (array_agg(to_jsonb(t) ->> 'id'))[1:20],
           array_agg(distinct (to_jsonb(t) ->> 'store_id')::uuid) filter (where to_jsonb(t) ? 'store_id'),
           array_agg(distinct (to_jsonb(t) ->> 'dealer_group_id')::uuid) filter (where to_jsonb(t) ? 'dealer_group_id')
      into v_count, v_ids, v_stores, v_groups
      from new_rows t;
  end if;

  if coalesce(v_count, 0) = 0 then
    return null;
  end if;

  v_stores := array_remove(v_stores, null);
  v_groups := array_remove(v_groups, null);
  if coalesce(cardinality(v_groups), 0) = 0 and coalesce(cardinality(v_stores), 0) > 0 then
    select array_agg(distinct s.dealer_group_id) into v_groups
      from public.stores s where s.id = any (v_stores);
  end if;

  insert into public.admin_activity_log
    (source, actor_profile_id, actor_is_staff, action, table_name, record_id,
     dealer_group_id, store_id, row_count, changes)
  values
    (a.source, a.actor_profile_id, a.actor_is_staff, lower(tg_op), tg_table_name,
     case when v_count = 1 then v_ids[1] end,
     case when cardinality(v_groups) = 1 then v_groups[1] end,
     case when cardinality(v_stores) = 1 then v_stores[1] end,
     v_count,
     jsonb_strip_nulls(jsonb_build_object(
       'record_ids', case when v_count > 1 then to_jsonb(v_ids) end,
       'store_ids', case when cardinality(v_stores) > 1 then to_jsonb(v_stores) end,
       'dealer_group_ids', case when cardinality(v_groups) > 1 then to_jsonb(v_groups) end)));
  return null;
end
$$;
revoke all on function public.admin_activity_log_statement() from public, anon, authenticated;

-- Attach the triggers.
do $attach$
declare
  t text;
begin
  -- Access-control tables: every row change, by anyone.
  foreach t in array array[
    'dealer_groups', 'stores', 'profiles', 'user_store_access', 'dealer_group_requests'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I '
      'for each row execute function public.admin_activity_log_row()',
      t || '_admin_activity', t);
  end loop;

  -- Dealer data tables: staff, admin panel and direct-database changes, one row per statement.
  -- Left out on purpose: admin_activity_log itself; audit_logs (old, unused); deal_events and
  -- acq_stage_events (history rows written by other triggers); deal_import_rows (staging rows
  -- for a bulk upload; the batch in deal_import_batches is logged).
  foreach t in array array[
    'acq_buyers', 'acq_purchase_reported', 'acq_purchases', 'acquisition_source_departments',
    'acquisition_sources', 'deal_flags', 'deal_import_batches', 'deal_notes', 'deal_salespeople',
    'deals', 'department_goals', 'department_makes', 'departments', 'finance_managers',
    'inv_acq_tags', 'inv_daily_metrics', 'inv_movements', 'inv_price_actions', 'inv_snapshots',
    'inv_units', 'inv_write_down_list', 'price_bands', 'profit_center_settings', 'salespeople',
    'store_calendar_days', 'store_inventory_settings', 'store_score_settings', 'trades',
    'vehicle_makes', 'vehicle_models'
  ] loop
    execute format(
      'create trigger %I after insert on public.%I referencing new table as new_rows '
      'for each statement execute function public.admin_activity_log_statement()',
      t || '_admin_activity_ins', t);
    execute format(
      'create trigger %I after update on public.%I referencing new table as new_rows '
      'for each statement execute function public.admin_activity_log_statement()',
      t || '_admin_activity_upd', t);
    execute format(
      'create trigger %I after delete on public.%I referencing old table as old_rows '
      'for each statement execute function public.admin_activity_log_statement()',
      t || '_admin_activity_del', t);
  end loop;
end
$attach$;
