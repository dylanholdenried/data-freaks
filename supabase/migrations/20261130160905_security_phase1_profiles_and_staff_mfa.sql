-- Security Phase 1 (2026-11-30)
--
-- 1. Profiles can only be CREATED by the server (service_role) or directly in the
--    database. Removes the old "insert your own profile" policy (it let any signed-in
--    user create a profile with any role, including platform_admin) and adds an
--    INSERT guard so it can never come back by accident.
-- 2. Admin hierarchy, enforced in the database (the app enforces it too):
--    - owner_admin is the top role. Owner rows' privileged fields (role, status,
--      group, email, ids) can't be changed through the API by anyone, only directly
--      in the database (SQL editor / migrations).
--    - platform_admin rows can only be created or changed by an owner_admin (with MFA).
--      Platform admins can't add, edit or remove other platform admins.
-- 3. MFA (aal2) is required for ALL platform staff (platform_admin and owner_admin)
--    before they get cross-tenant database access through is_platform_admin().
--
-- Also fixes a live bug: the previous guard referenced a profiles.is_impersonating
-- column that does not exist in production, so every API profile update failed.
--
-- Safe to re-run.

-- ── 1. Remove self-insert policy ────────────────────────────────────────────
drop policy if exists "profiles_insert_own" on public.profiles;

-- ── 2. Protect privileged profile columns + admin hierarchy (INSERT and UPDATE) ──
create or replace function public.profiles_protect_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_api_role text := coalesce(auth.role(), '');
begin
  -- Trusted: the app server (service_role key), and direct database sessions
  -- (SQL editor, migrations). API requests always carry a JWT role, and they connect
  -- as "authenticator", so they never match the second branch.
  if v_api_role = 'service_role'
     or (v_api_role = '' and session_user <> 'authenticator') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'Profiles can only be created by the DealerACQ server'
      using errcode = '42501';
  end if;

  -- Non-privileged edits (name, phone, onboarding fields...) are always allowed
  -- (RLS still decides whose row you may update).
  if new.id is not distinct from old.id
     and new.user_id is not distinct from old.user_id
     and new.email is not distinct from old.email
     and new.role is not distinct from old.role
     and new.status is not distinct from old.status
     and new.dealer_group_id is not distinct from old.dealer_group_id
     and new.created_at is not distinct from old.created_at
  then
    return new;
  end if;

  -- Owner admin access: never changeable through the API, by anyone.
  if old.role = 'owner_admin' or new.role = 'owner_admin' then
    raise exception 'Owner admin access can only be changed directly in the database'
      using errcode = '42501';
  end if;

  -- Platform admin accounts: only an owner admin (with MFA) may change them.
  if old.role = 'platform_admin' or new.role = 'platform_admin' then
    if public.is_owner_admin() then
      return new;
    end if;
    raise exception 'Only an owner admin can change platform admin accounts'
      using errcode = '42501';
  end if;

  -- Everyone else: platform staff (with MFA) may manage auto-group users.
  if public.is_platform_admin() then
    return new;
  end if;

  raise exception 'Not allowed to change protected profile fields'
    using errcode = '42501';
end;
$$;

revoke all on function public.profiles_protect_privileged_columns() from public;
revoke all on function public.profiles_protect_privileged_columns() from anon;
revoke all on function public.profiles_protect_privileged_columns() from authenticated;

drop trigger if exists profiles_protect_privileged_columns on public.profiles;
create trigger profiles_protect_privileged_columns
before insert or update on public.profiles
for each row
execute function public.profiles_protect_privileged_columns();

comment on function public.profiles_protect_privileged_columns() is
  'Profiles: inserts only by server/DB; owner_admin rows locked from the API; platform_admin rows changeable only by owner_admin (aal2); other privileged columns only by platform staff (aal2).';

-- ── 3. MFA required for all platform staff ──────────────────────────────────
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where (p.user_id = (select auth.uid()) or p.id = (select auth.uid()))
      and p.status = 'active'
      and p.role in ('platform_admin', 'owner_admin')
      and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
  );
$$;

comment on function public.is_platform_admin() is
  'True for active platform staff (platform_admin or owner_admin) on an MFA (aal2) session.';
