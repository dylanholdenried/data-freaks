-- ⚠️  DO NOT RUN THIS FILE AGAINST THE LIVE DATABASE. ⚠️
-- This is the original V1 schema (Data Freaks, March 2026). It is out of date and
-- would undo later security fixes. Production has moved on through supabase/migrations
-- and hand-made changes. A fresh schema export will replace this file (see ROADMAP.md,
-- Phase 3: "Project files match the live database").
--
-- Data Freaks Supabase schema (historical reference only)

-- ===========================
-- ENUMS
-- ===========================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'plan_tier') then
    create type plan_tier as enum ('log', 'analyze', 'advise');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'billing_interval') then
    create type billing_interval as enum ('monthly', 'annual');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'billing_status') then
    create type billing_status as enum (
      'none',
      'trialing',
      'active',
      'past_due',
      'canceled'
    );
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'dealer_group_status') then
    create type dealer_group_status as enum (
      'pending',
      'active',
      'suspended',
      'disabled',
      'rejected'
    );
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_status') then
    create type user_status as enum ('invited', 'requested', 'active', 'disabled');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type app_role as enum ('owner_admin', 'platform_admin', 'group_admin', 'store_admin', 'store_viewer');
  end if;
end$$;

-- Ensure store_viewer exists when schema is reapplied on an older enum.
do $$
begin
  alter type public.app_role add value if not exists 'store_viewer';
exception
  when others then null;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'deal_status') then
    create type deal_status as enum ('pending', 'delivered', 'closed', 'dead', 'unwound');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'finance_type') then
    create type finance_type as enum ('prime', 'subprime', 'cash', 'lease');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'trade_status') then
    create type trade_status as enum ('no_trade', 'has_trade');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'trade_exit_strategy') then
    create type trade_exit_strategy as enum ('wholesale', 'retail', 'auction', 'other');
  end if;
end$$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'audit_event_type') then
    create type audit_event_type as enum (
      'deal_created',
      'deal_updated',
      'deal_status_changed',
      'trade_added',
      'trade_updated',
      'note_added',
      'impersonation_started',
      'impersonation_ended'
    );
  end if;
end$$;

-- ===========================
-- HELPERS
-- ===========================

create or replace function public.current_profile_id()
returns uuid
language sql
security definer
set search_path = public
as $$
  select id from public.profiles where user_id = auth.uid() or id = auth.uid() limit 1;
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where (user_id = auth.uid() or id = auth.uid())
      and role in ('platform_admin', 'owner_admin')
      and status = 'active'
  );
$$;

create or replace function public.is_owner_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where (user_id = auth.uid() or id = auth.uid())
      and role = 'owner_admin'
      and status = 'active'
  );
$$;

-- Store access: platform_admin, group_admin (all stores in group), or user_store_access row.
create or replace function public.has_store_access(p_store_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.is_platform_admin()
    or exists (
      select 1
      from public.stores s
      join public.profiles p
        on (p.user_id = auth.uid() or p.id = auth.uid())
      where s.id = p_store_id
        and p.status = 'active'
        and (
          (p.role = 'group_admin' and p.dealer_group_id = s.dealer_group_id)
          or exists (
            select 1
            from public.user_store_access usa
            where usa.store_id = p_store_id
              and (usa.user_id = p.user_id or usa.user_id = p.id)
          )
        )
    );
$$;

-- True when the caller may mutate data for a store (excludes store_viewer).
create or replace function public.can_mutate_store(p_store_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    public.has_store_access(p_store_id)
    and not exists (
      select 1
      from public.profiles p
      where (p.user_id = auth.uid() or p.id = auth.uid())
        and p.status = 'active'
        and p.role = 'store_viewer'
    );
$$;

create or replace function public.accessible_store_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select s.id
  from public.stores s
  where public.has_store_access(s.id);
$$;

-- ===========================
-- PROFILES / USERS
-- ===========================

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  first_name text,
  last_name text,
  phone text,
  role app_role not null default 'store_admin',
  dealer_group_id uuid references public.dealer_groups(id),
  status user_status not null default 'active',
  is_impersonating boolean not null default false,
  onboarding_welcome_seen_at timestamptz,
  onboarding_checklist jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_user_id_idx on public.profiles(user_id);
create index profiles_dealer_group_id_idx on public.profiles(dealer_group_id);

-- ===========================
-- DEALER GROUPS / REQUESTS
-- ===========================

create table public.dealer_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text,
  plan plan_tier not null default 'log',
  status dealer_group_status not null default 'pending',
  number_of_stores integer,
  is_demo boolean not null default false,
  is_active boolean not null default true,
  acquire_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index dealer_groups_plan_idx on public.dealer_groups(plan);
create index dealer_groups_status_idx on public.dealer_groups(status);

create table public.dealer_group_requests (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text,
  dealer_group_name text not null,
  title text,
  number_of_stores integer,
  website text,
  requested_user_id uuid references auth.users(id),
  dealer_group_id uuid references public.dealer_groups(id),
  request_mode text not null default 'new' check (request_mode in ('new', 'existing')),
  status dealer_group_status not null default 'pending',
  notes text,
  provisioned_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index dealer_group_requests_status_idx on public.dealer_group_requests(status);
create index dealer_group_requests_email_idx on public.dealer_group_requests(email);
create index dealer_group_requests_requested_user_id_idx on public.dealer_group_requests(requested_user_id);
create index dealer_group_requests_dealer_group_id_idx on public.dealer_group_requests(dealer_group_id);

-- ===========================
-- STORES / DEPARTMENTS / ACCESS
-- ===========================

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  dealer_group_id uuid not null references public.dealer_groups(id) on delete cascade,
  name text not null,
  code text,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  plan plan_tier not null default 'log',
  acquire_enabled boolean not null default false,
  billing_interval billing_interval,
  billing_status billing_status not null default 'none',
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  bulk_import_window_ends_at timestamptz,
  activation_fee_paid_at timestamptz,
  monthly_price_cents integer not null default 250000 check (monthly_price_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index stores_dealer_group_id_idx on public.stores(dealer_group_id);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  rolls_up_to_department_id uuid references public.departments(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index departments_store_id_idx on public.departments(store_id);
create index departments_rolls_up_to_department_id_idx
  on public.departments(rolls_up_to_department_id);

-- Live shape: id, user_id (auth user), store_id
create table public.user_store_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade
);

create unique index user_store_access_unique
  on public.user_store_access(user_id, store_id);

-- ===========================
-- SALESPEOPLE / SOURCES
-- ===========================

create table public.salespeople (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index salespeople_store_id_idx on public.salespeople(store_id);

create table public.acquisition_sources (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index acquisition_sources_store_id_idx on public.acquisition_sources(store_id);

-- ===========================
-- CONFIGURATION
-- ===========================

create table public.tracked_field_settings (
  id uuid primary key default gen_random_uuid(),
  dealer_group_id uuid not null references public.dealer_groups(id) on delete cascade,
  field_key text not null,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index tracked_field_settings_unique
  on public.tracked_field_settings(dealer_group_id, field_key);

create table public.price_bands (
  id uuid primary key default gen_random_uuid(),
  dealer_group_id uuid not null references public.dealer_groups(id) on delete cascade,
  name text not null,
  min_price integer,
  max_price integer,
  created_at timestamptz not null default now()
);

create index price_bands_dealer_group_id_idx on public.price_bands(dealer_group_id);

create table public.store_calendar_days (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  calendar_date date not null,
  is_working_day boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index store_calendar_days_unique
  on public.store_calendar_days(store_id, calendar_date);

-- ===========================
-- DEALS / TRADES / NOTES
-- ===========================

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  dealer_group_id uuid not null references public.dealer_groups(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  department_id uuid not null references public.departments(id),

  status deal_status not null default 'pending',
  trade_status trade_status not null default 'no_trade',
  finance finance_type,

  customer_last_name text,
  sale_date date not null,
  stock_number text not null,
  vehicle_year integer not null,
  vehicle_make text not null,
  vehicle_model text not null,
  vin text,
  trim text,
  color text,
  acquisition_source_id uuid references public.acquisition_sources(id),
  front_profit numeric(12,2),
  back_profit numeric(12,2),
  sale_price numeric(12,2),
  list_price numeric(12,2),
  list_price_na boolean not null default false,
  msrp numeric(12,2),
  sale_mmr numeric(12,2),
  sale_jd numeric(12,2),
  sale_pom numeric(8,2),
  sale_books_at timestamptz,
  sale_books_source text,
  sale_books_manual boolean not null default false,
  odometer integer,
  age integer,
  drivetrain text,
  body_style text,

  is_demo boolean not null default false,
  is_active boolean not null default true,

  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index deals_store_id_idx on public.deals(store_id);
create index deals_dealer_group_id_idx on public.deals(dealer_group_id);
create index deals_status_idx on public.deals(status);
-- Unique among active deals only; dead/unwound stock numbers may be reused.
create unique index deals_store_stock_active_unique
  on public.deals (store_id, lower(trim(stock_number)))
  where status in ('pending', 'delivered', 'closed');

create table public.deal_salespeople (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  salesperson_id uuid not null references public.salespeople(id),
  share_percent numeric(5,2) not null default 50
);

create index deal_salespeople_deal_id_idx on public.deal_salespeople(deal_id);
create index deal_salespeople_salesperson_id_idx on public.deal_salespeople(salesperson_id);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  trade_stock_number text not null,
  trade_year integer not null,
  trade_make text not null,
  trade_model text not null,
  trade_acv numeric(12,2) not null,
  trade_allowance numeric(12,2) not null,
  exit_strategy trade_exit_strategy,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trades_deal_id_idx on public.trades(deal_id);

create table public.deal_notes (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

create index deal_notes_deal_id_idx on public.deal_notes(deal_id);

-- ===========================
-- AUDIT LOGS
-- ===========================

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id),
  actor_profile_id uuid references public.profiles(id),
  dealer_group_id uuid references public.dealer_groups(id),
  store_id uuid references public.stores(id),
  entity_type text not null,
  entity_id uuid not null,
  event_type audit_event_type not null,
  old_values jsonb,
  new_values jsonb,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index audit_logs_dealer_group_id_idx on public.audit_logs(dealer_group_id);

-- ===========================
-- RLS POLICIES
-- ===========================

alter table public.profiles enable row level security;
alter table public.dealer_groups enable row level security;
alter table public.dealer_group_requests enable row level security;
alter table public.stores enable row level security;
alter table public.departments enable row level security;
alter table public.user_store_access enable row level security;
alter table public.salespeople enable row level security;
alter table public.acquisition_sources enable row level security;
alter table public.tracked_field_settings enable row level security;
alter table public.price_bands enable row level security;
alter table public.store_calendar_days enable row level security;
alter table public.deals enable row level security;
alter table public.deal_salespeople enable row level security;
alter table public.trades enable row level security;
alter table public.deal_notes enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: users see only their profile; platform admins see all.
-- Legacy: profiles.id may equal auth.users.id when user_id was not yet set.

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
on public.profiles
for select
using (
  is_platform_admin()
  or user_id = auth.uid()
  or id = auth.uid()
);

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
on public.profiles
for update
using (user_id = auth.uid() or id = auth.uid())
with check (user_id = auth.uid() or id = auth.uid());

-- Non-admins cannot change privileged columns (role/status/email/group/etc).
-- service_role and is_platform_admin() bypass. See migration 20260801200000.
create or replace function public.profiles_protect_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if public.is_platform_admin() then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.dealer_group_id is distinct from old.dealer_group_id
     or new.is_impersonating is distinct from old.is_impersonating
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Not allowed to change protected profile fields'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_privileged_columns on public.profiles;
create trigger profiles_protect_privileged_columns
before update on public.profiles
for each row
execute function public.profiles_protect_privileged_columns();

-- profiles_insert_own removed (2026-11-30): it let any signed-in user create a profile
-- with any role. Profiles are created only by the server (service_role).
drop policy if exists "profiles_insert_own" on public.profiles;

drop policy if exists "profiles_platform_admin_all" on public.profiles;
create policy "profiles_platform_admin_all"
on public.profiles
for all
using (is_platform_admin())
with check (is_platform_admin());

-- Dealer groups: platform admins see all; members see their group.

create policy "dealer_groups_platform_admin_all"
on public.dealer_groups
for all
using (is_platform_admin())
with check (is_platform_admin());

create policy "dealer_groups_group_members_select"
on public.dealer_groups
for select
using (
  exists (
    select 1 from public.profiles p
    where p.dealer_group_id = dealer_groups.id
      and (p.user_id = auth.uid() or p.id = auth.uid())
      and p.status = 'active'
  )
);

-- Dealer group requests:
--  - public (anon) can insert requests
--  - platform admins can see/manage all
--  - authenticated requesters can see their own

create policy "dealer_group_requests_public_insert"
on public.dealer_group_requests
for insert
with check (true);

create policy "dealer_group_requests_platform_admin_all"
on public.dealer_group_requests
for all
using (is_platform_admin());

create policy "dealer_group_requests_requester_select"
on public.dealer_group_requests
for select
using (
  requested_user_id = auth.uid()
  or email = auth.email()
);

-- Stores, departments, salespeople, acquisition sources, config, calendar:
-- platform admins: full; group/store members: limited; anon: demo only.

create policy "stores_platform_admin_all"
on public.stores
for all
using (is_platform_admin());

create policy "stores_group_members_select"
on public.stores
for select
using (public.has_store_access(id));

drop policy if exists "user_store_access_platform_admin_all" on public.user_store_access;
create policy "user_store_access_platform_admin_all"
on public.user_store_access
for all
using (public.is_platform_admin())
with check (public.is_platform_admin());

drop policy if exists "user_store_access_select_own" on public.user_store_access;
create policy "user_store_access_select_own"
on public.user_store_access
for select
using (
  user_id = auth.uid()
  or user_id = public.current_profile_id()
);

create policy "stores_demo_public_select"
on public.stores
for select
using (is_demo = true and auth.role() = 'anon');

create policy "departments_platform_admin_all"
on public.departments
for all
using (is_platform_admin());

create policy "departments_group_members_select"
on public.departments
for select
using (public.has_store_access(store_id));

drop policy if exists "departments_members_insert" on public.departments;
create policy "departments_members_insert"
on public.departments
for insert
with check (public.can_mutate_store(store_id));

drop policy if exists "departments_members_update" on public.departments;
create policy "departments_members_update"
on public.departments
for update
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

create policy "departments_demo_public_select"
on public.departments
for select
using (is_demo = true and auth.role() = 'anon');

create policy "salespeople_platform_admin_all"
on public.salespeople
for all
using (is_platform_admin());

create policy "salespeople_group_members_select"
on public.salespeople
for select
using (public.has_store_access(store_id));

drop policy if exists "salespeople_members_insert" on public.salespeople;
create policy "salespeople_members_insert"
on public.salespeople
for insert
with check (public.can_mutate_store(store_id));

drop policy if exists "salespeople_members_update" on public.salespeople;
create policy "salespeople_members_update"
on public.salespeople
for update
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

create policy "salespeople_demo_public_select"
on public.salespeople
for select
using (is_demo = true and auth.role() = 'anon');

create policy "acquisition_sources_platform_admin_all"
on public.acquisition_sources
for all
using (is_platform_admin());

create policy "acquisition_sources_group_members_select"
on public.acquisition_sources
for select
using (public.has_store_access(store_id));

drop policy if exists "acquisition_sources_members_insert" on public.acquisition_sources;
create policy "acquisition_sources_members_insert"
on public.acquisition_sources
for insert
with check (public.can_mutate_store(store_id));

drop policy if exists "acquisition_sources_members_update" on public.acquisition_sources;
create policy "acquisition_sources_members_update"
on public.acquisition_sources
for update
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

create policy "acquisition_sources_demo_public_select"
on public.acquisition_sources
for select
using (is_demo = true and auth.role() = 'anon');

create policy "config_platform_admin_all"
on public.tracked_field_settings
for all
using (is_platform_admin());

create policy "config_group_members_select"
on public.tracked_field_settings
for select
using (
  exists (
    select 1 from public.profiles p
    where p.dealer_group_id = tracked_field_settings.dealer_group_id
      and p.user_id = auth.uid()
      and p.status = 'active'
  )
);

create policy "price_bands_platform_admin_all"
on public.price_bands
for all
using (is_platform_admin());

create policy "price_bands_group_members_select"
on public.price_bands
for select
using (
  exists (
    select 1 from public.profiles p
    where p.dealer_group_id = price_bands.dealer_group_id
      and p.user_id = auth.uid()
      and p.status = 'active'
  )
);

create policy "store_calendar_platform_admin_all"
on public.store_calendar_days
for all
using (is_platform_admin());

create policy "store_calendar_group_members_select"
on public.store_calendar_days
for select
using (public.has_store_access(store_id));

drop policy if exists "store_calendar_members_insert" on public.store_calendar_days;
create policy "store_calendar_members_insert"
on public.store_calendar_days
for insert
with check (public.can_mutate_store(store_id));

drop policy if exists "store_calendar_members_update" on public.store_calendar_days;
create policy "store_calendar_members_update"
on public.store_calendar_days
for update
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

create policy "store_calendar_demo_public_select"
on public.store_calendar_days
for select
using (is_demo = true and auth.role() = 'anon');

-- Deals and related: platform admins full; group/store members limited; anon demo only.

create policy "deals_platform_admin_all"
on public.deals
for all
using (is_platform_admin());

create policy "deals_group_members_select"
on public.deals
for select
using (public.has_store_access(store_id));

drop policy if exists "deals_group_members_modify" on public.deals;
drop policy if exists "deals_group_members_insert" on public.deals;
drop policy if exists "deals_group_members_update" on public.deals;

create policy "deals_group_members_insert"
on public.deals
for insert
with check (public.can_mutate_store(store_id));

create policy "deals_group_members_update"
on public.deals
for update
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

create policy "deals_demo_public_select"
on public.deals
for select
using (is_demo = true and auth.role() = 'anon');

create policy "deal_salespeople_platform_admin_all"
on public.deal_salespeople
for all
using (is_platform_admin());

create policy "deal_salespeople_group_members_select"
on public.deal_salespeople
for select
using (
  exists (
    select 1 from public.deals d
    where deal_salespeople.deal_id = d.id
      and public.has_store_access(d.store_id)
  )
);

drop policy if exists "deal_salespeople_group_members_modify" on public.deal_salespeople;
drop policy if exists "deal_salespeople_group_members_insert" on public.deal_salespeople;
drop policy if exists "deal_salespeople_group_members_update" on public.deal_salespeople;
drop policy if exists "deal_salespeople_group_members_delete" on public.deal_salespeople;

create policy "deal_salespeople_group_members_insert"
on public.deal_salespeople
for insert
with check (
  exists (
    select 1 from public.deals d
    where deal_salespeople.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "deal_salespeople_group_members_update"
on public.deal_salespeople
for update
using (
  exists (
    select 1 from public.deals d
    where deal_salespeople.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
)
with check (
  exists (
    select 1 from public.deals d
    where deal_salespeople.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "deal_salespeople_group_members_delete"
on public.deal_salespeople
for delete
using (
  exists (
    select 1 from public.deals d
    where deal_salespeople.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "deal_salespeople_demo_public_select"
on public.deal_salespeople
for select
using (
  exists (
    select 1 from public.deals d
    where d.id = deal_salespeople.deal_id
      and d.is_demo = true
  )
  and auth.role() = 'anon'
);

create policy "trades_platform_admin_all"
on public.trades
for all
using (is_platform_admin());

create policy "trades_group_members_select"
on public.trades
for select
using (
  exists (
    select 1 from public.deals d
    where trades.deal_id = d.id
      and public.has_store_access(d.store_id)
  )
);

drop policy if exists "trades_group_members_modify" on public.trades;
drop policy if exists "trades_group_members_insert" on public.trades;
drop policy if exists "trades_group_members_update" on public.trades;
drop policy if exists "trades_group_members_delete" on public.trades;

create policy "trades_group_members_insert"
on public.trades
for insert
with check (
  exists (
    select 1 from public.deals d
    where trades.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "trades_group_members_update"
on public.trades
for update
using (
  exists (
    select 1 from public.deals d
    where trades.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
)
with check (
  exists (
    select 1 from public.deals d
    where trades.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "trades_group_members_delete"
on public.trades
for delete
using (
  exists (
    select 1 from public.deals d
    where trades.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "trades_demo_public_select"
on public.trades
for select
using (
  exists (
    select 1 from public.deals d
    where d.id = trades.deal_id
      and d.is_demo = true
  )
  and auth.role() = 'anon'
);

create policy "deal_notes_platform_admin_all"
on public.deal_notes
for all
using (is_platform_admin());

create policy "deal_notes_group_members_select"
on public.deal_notes
for select
using (
  exists (
    select 1 from public.deals d
    where deal_notes.deal_id = d.id
      and public.has_store_access(d.store_id)
  )
);

create policy "deal_notes_group_members_insert"
on public.deal_notes
for insert
with check (
  exists (
    select 1 from public.deals d
    where deal_notes.deal_id = d.id
      and public.can_mutate_store(d.store_id)
  )
);

create policy "deal_notes_demo_public_select"
on public.deal_notes
for select
using (
  exists (
    select 1 from public.deals d
    where d.id = deal_notes.deal_id
      and d.is_demo = true
  )
  and auth.role() = 'anon'
);

create policy "audit_logs_platform_admin_all"
on public.audit_logs
for all
using (is_platform_admin());

-- ===========================
-- DEMO SEED PLACEHOLDERS
-- ===========================
-- Add concrete demo seed data in demo_seed.sql.

-- ===========================
-- BULK DEAL IMPORT (see migrations)
-- ===========================
-- Staging tables + commit_deal_import_batch RPC live in:
--   supabase/migrations/20260725140000_deal_import_batches.sql
-- Apply that migration in the Supabase SQL editor (or CLI) before using
-- /admin/bulk-upload.

