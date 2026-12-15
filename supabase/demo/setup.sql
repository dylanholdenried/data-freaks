-- DEMO database only (Supabase project bvqlsibpmvaqrwmjslfe). Never run on production.
-- Creates Localhost Auto Group: 3 stores, each with a New and a Pre-Owned department, and links
-- the demo login (demo@dealeracq.com, created by Dylan in the Supabase dashboard) as its group
-- admin. Fixed ids so the nightly reset can rebuild the same group. Safe to re-run.

do $$
declare
  demo_user uuid;
begin
  if exists (select 1 from public.dealer_groups where name not like 'Localhost%') then
    raise exception 'This database has real dealer groups. setup.sql is for the demo database only.';
  end if;

  select id into demo_user from auth.users where email = 'demo@dealeracq.com';
  if demo_user is null then
    raise exception 'Create the demo login (demo@dealeracq.com) in the Supabase dashboard first.';
  end if;

  insert into public.dealer_groups (id, name, plan, status, is_active, acquire_enabled, number_of_stores, is_demo)
  values ('d0000000-0000-4000-8000-000000000001', 'Localhost Auto Group', 'analyze', 'active', true, true, 3, true)
  on conflict (id) do update set name = excluded.name, plan = excluded.plan, status = excluded.status,
    is_active = true, acquire_enabled = true, number_of_stores = 3;

  insert into public.stores (id, dealer_group_id, name, code, plan, acquire_enabled, is_active, is_demo,
                             billing_status, billing_interval, current_period_end)
  values
    ('d0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000001', 'Localhost Ford',    'LHF', 'analyze', true, true, true, 'active', 'annual', now() + interval '1 year'),
    ('d0000000-0000-4000-8000-000000000012', 'd0000000-0000-4000-8000-000000000001', 'Localhost Toyota',  'LHT', 'analyze', true, true, true, 'active', 'annual', now() + interval '1 year'),
    ('d0000000-0000-4000-8000-000000000013', 'd0000000-0000-4000-8000-000000000001', 'Localhost Hyundai', 'LHH', 'analyze', true, true, true, 'active', 'annual', now() + interval '1 year')
  on conflict (id) do update set name = excluded.name, code = excluded.code, plan = excluded.plan,
    acquire_enabled = true, is_active = true, billing_status = 'active', billing_interval = 'annual',
    current_period_end = excluded.current_period_end, brake_plus_start = null;

  insert into public.departments (id, store_id, name, is_active, is_demo)
  values
    ('d0000000-0000-4000-8000-000000000111', 'd0000000-0000-4000-8000-000000000011', 'New Ford',    true, true),
    ('d0000000-0000-4000-8000-000000000112', 'd0000000-0000-4000-8000-000000000011', 'Pre-Owned',   true, true),
    ('d0000000-0000-4000-8000-000000000121', 'd0000000-0000-4000-8000-000000000012', 'New Toyota',  true, true),
    ('d0000000-0000-4000-8000-000000000122', 'd0000000-0000-4000-8000-000000000012', 'Pre-Owned',   true, true),
    ('d0000000-0000-4000-8000-000000000131', 'd0000000-0000-4000-8000-000000000013', 'New Hyundai', true, true),
    ('d0000000-0000-4000-8000-000000000132', 'd0000000-0000-4000-8000-000000000013', 'Pre-Owned',   true, true)
  on conflict (id) do update set name = excluded.name, is_active = true;

  -- Inventory Command targets per store (Pre-Owned): 140 cars, 45-day turn.
  insert into public.store_inventory_settings (store_id, stock_target, turn_days, ttl_days, full_photo_count, stale_days)
  values
    ('d0000000-0000-4000-8000-000000000011', 140, 45, 5, 16, 7),
    ('d0000000-0000-4000-8000-000000000012', 135, 45, 5, 16, 7),
    ('d0000000-0000-4000-8000-000000000013', 130, 45, 5, 16, 7)
  on conflict (store_id) do update set stock_target = excluded.stock_target, turn_days = excluded.turn_days,
    ttl_days = excluded.ttl_days, full_photo_count = excluded.full_photo_count, stale_days = excluded.stale_days;

  insert into public.profiles (id, user_id, email, role, dealer_group_id, status, first_name, last_name,
                               onboarding_welcome_seen_at)
  values (demo_user, demo_user, 'demo@dealeracq.com', 'group_admin', 'd0000000-0000-4000-8000-000000000001',
          'active', 'Demo', 'Manager', now())
  on conflict (id) do update set role = 'group_admin', dealer_group_id = excluded.dealer_group_id,
    status = 'active', onboarding_welcome_seen_at = coalesce(public.profiles.onboarding_welcome_seen_at, now());
end $$;
