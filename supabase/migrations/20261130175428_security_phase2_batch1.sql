-- Security Phase 2, Batch 1 (2026-11-30)
--
-- 1. Canceled / deactivated groups and stores lose access immediately.
--    A non-staff user only gets a store if:
--      store.is_active and store.billing_status <> 'canceled'
--      group.is_active and group.status not in ('rejected','disabled')
--    ('pending' groups keep access: Jim Butler is 'pending' in production.)
--    Platform staff (with MFA) still see everything, so they can manage and reactivate.
-- 2. View Only users can no longer write manual Black Book values.
-- 3. Acquire buyer list: only group admins manage it (platform staff via their own policy).
-- 4. Records can't point at another store's department, F&I manager or salesperson.
-- 5. Store access grants must stay inside the user's own dealer group.
-- 6. ensure_vehicle_model: only active users who can enter deals (not View Only).
-- 7. Deal "created by": taken from the signed-in session, not the request body.
-- 8. Hygiene: search_path on list_price_enforced_from, drop unused current_group_id(),
--    drop unused pg_graphql, stop granting future tables/functions by default,
--    profiles.user_id NOT NULL and = id (so legacy "OR id = auth.uid()" checks are exact).
--
-- Safe to re-run.

-- ── 1. Canceled / deactivated groups and stores lose access ─────────────────
create or replace function public.accessible_store_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.id
  from public.stores s
  where (select public.is_platform_admin())
     or (
       s.is_active
       and coalesce(s.billing_status::text, 'none') <> 'canceled'
       and exists (
         select 1
         from public.dealer_groups g
         where g.id = s.dealer_group_id
           and g.is_active
           and g.status::text not in ('rejected', 'disabled')
       )
       and exists (
         select 1
         from public.profiles p
         where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
           and p.status = 'active'
           and (
             (p.role = 'group_admin' and p.dealer_group_id = s.dealer_group_id)
             or exists (
               select 1
               from public.user_store_access usa
               where usa.store_id = s.id
                 and (usa.user_id = p.user_id or usa.user_id = p.id)
             )
           )
       )
     );
$$;

comment on function public.accessible_store_ids() is
  'Stores the caller may access. Platform staff (aal2): all. Others: active profile + group_admin of the group or explicit user_store_access, and only while the store and its group are not canceled/deactivated.';

-- ── 2. View Only users can't write manual Black Book values ──────────────────
drop policy if exists "inv_write_down_bb_manual_write" on public.inv_write_down_bb_manual;
create policy "inv_write_down_bb_manual_write"
on public.inv_write_down_bb_manual
for all
using (public.can_mutate_store(store_id))
with check (public.can_mutate_store(store_id));

-- ── 3. Acquire buyer list: group admins only ────────────────────────────────
drop policy if exists "acq_buyers_group_admin_write" on public.acq_buyers;
create policy "acq_buyers_group_admin_write"
on public.acq_buyers
for all
using (
  exists (
    select 1 from public.profiles p
    where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
      and p.status = 'active'
      and p.role = 'group_admin'
      and p.dealer_group_id = acq_buyers.dealer_group_id
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
      and p.status = 'active'
      and p.role = 'group_admin'
      and p.dealer_group_id = acq_buyers.dealer_group_id
  )
);

-- ── 4. No links to another store's department / F&I / salesperson ─────────
create or replace function public.deals_require_same_store_refs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.department_id is not null and not exists (
    select 1 from public.departments d where d.id = new.department_id and d.store_id = new.store_id
  ) then
    raise exception 'Department does not belong to this store' using errcode = '23514';
  end if;
  if new.finance_manager_id is not null and not exists (
    select 1 from public.finance_managers f where f.id = new.finance_manager_id and f.store_id = new.store_id
  ) then
    raise exception 'F&I manager does not belong to this store' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.deals_require_same_store_refs() from public, anon, authenticated;

drop trigger if exists deals_require_same_store_refs on public.deals;
create trigger deals_require_same_store_refs
before insert or update of store_id, department_id, finance_manager_id on public.deals
for each row execute function public.deals_require_same_store_refs();

create or replace function public.deal_salespeople_require_same_store()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.salesperson_id is not null and not exists (
    select 1
    from public.deals d
    join public.salespeople sp on sp.id = new.salesperson_id
    where d.id = new.deal_id and sp.store_id = d.store_id
  ) then
    raise exception 'Salesperson does not belong to this deal''s store' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.deal_salespeople_require_same_store() from public, anon, authenticated;

drop trigger if exists deal_salespeople_require_same_store on public.deal_salespeople;
create trigger deal_salespeople_require_same_store
before insert or update on public.deal_salespeople
for each row execute function public.deal_salespeople_require_same_store();

-- ── 5. Store grants stay inside the user's own group ────────────────────────
create or replace function public.user_store_access_same_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    join public.stores s on s.id = new.store_id
    where (p.id = new.user_id or p.user_id = new.user_id)
      and p.dealer_group_id = s.dealer_group_id
  ) then
    raise exception 'Store access must be within the user''s own dealer group' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.user_store_access_same_group() from public, anon, authenticated;

drop trigger if exists user_store_access_same_group on public.user_store_access;
create trigger user_store_access_same_group
before insert or update on public.user_store_access
for each row execute function public.user_store_access_same_group();

-- ── 6. Vehicle catalog: only users who can enter deals ──────────────────────
create or replace function public.ensure_vehicle_model(p_make_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_id uuid;
  v_existing text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if not public.is_platform_admin() and not exists (
    select 1 from public.profiles p
    where (p.user_id = auth.uid() or p.id = auth.uid())
      and p.status = 'active'
      and p.role in ('group_admin', 'store_admin')
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.vehicle_makes
    where id = p_make_id and active
  ) then
    raise exception 'unknown make';
  end if;

  v_name := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if char_length(v_name) < 1 or char_length(v_name) > 48 then
    raise exception 'invalid model name';
  end if;
  if v_name ~ '[^[:alnum:][:space:]\-\.\&/]' then
    raise exception 'invalid model name';
  end if;

  if exists (
    select 1
    from public.vehicle_models mo
    where mo.make_id <> p_make_id
      and lower(mo.name) = lower(v_name)
      and mo.active
  ) then
    raise exception 'model belongs to another make';
  end if;

  select mo.id, mo.name
    into v_id, v_existing
  from public.vehicle_models mo
  where mo.make_id = p_make_id
    and lower(mo.name) = lower(v_name)
  limit 1;

  if v_id is not null then
    return jsonb_build_object('id', v_id, 'name', v_existing);
  end if;

  begin
    insert into public.vehicle_models (make_id, name, active)
    values (p_make_id, v_name, true)
    returning id, name into v_id, v_existing;
  exception
    when unique_violation then
      select mo.id, mo.name
        into v_id, v_existing
      from public.vehicle_models mo
      where mo.make_id = p_make_id
        and lower(mo.name) = lower(v_name)
      limit 1;
  end;

  return jsonb_build_object('id', v_id, 'name', v_existing);
end;
$$;

-- ── 7. Deal "created by" comes from the session ─────────────────────────────
create or replace function public.deals_set_entered_by()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Signed-in API users: always the session user. Server/imports keep what they set.
  if coalesce(auth.role(), '') = 'authenticated' and auth.uid() is not null then
    new.entered_by := auth.uid();
  end if;
  return new;
end;
$$;
revoke all on function public.deals_set_entered_by() from public, anon, authenticated;

drop trigger if exists deals_set_entered_by on public.deals;
create trigger deals_set_entered_by
before insert on public.deals
for each row execute function public.deals_set_entered_by();

create or replace function public.log_deal_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_user uuid;
  v_profile_id uuid;
begin
  v_actor_user := coalesce(auth.uid(), NEW.entered_by);
  v_profile_id := public.current_profile_id();
  if v_profile_id is null and v_actor_user is not null then
    select p.id
      into v_profile_id
    from public.profiles p
    where p.user_id = v_actor_user
       or p.id = v_actor_user
    limit 1;
  end if;

  insert into public.deal_events (
    deal_id, actor_user_id, actor_profile_id, event_type,
    from_status, to_status, metadata, created_at
  ) values (
    NEW.id, v_actor_user, v_profile_id, 'created',
    null, NEW.status, '{}'::jsonb, coalesce(NEW.created_at, now())
  );

  return NEW;
end;
$$;

-- ── 8. Hygiene ──────────────────────────────────────────────────────────────
alter function public.list_price_enforced_from() set search_path = public;

drop function if exists public.current_group_id();

drop extension if exists pg_graphql;

-- Future tables/functions get no access by default; each migration grants explicitly.
alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;

-- Profiles: user_id always set and equal to id (all rows already are).
alter table public.profiles alter column user_id set not null;
alter table public.profiles drop constraint if exists profiles_user_id_matches_id;
alter table public.profiles add constraint profiles_user_id_matches_id check (user_id = id);
