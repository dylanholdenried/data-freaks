-- DealerACQ permission test suite
-- ==================================
-- Proves who can see and change what, for every role, against the REAL database.
--
-- How it works: everything runs inside one DO block. It creates throwaway test groups,
-- stores, users and deals, runs each check as a simulated signed-in user (or anonymous
-- visitor), then ends with RAISE EXCEPTION. That rolls back EVERYTHING, so nothing is
-- ever saved. The results are in the error message ("PERMISSION TEST RESULTS ...").
--
-- Run it (Supabase SQL editor, or the Supabase MCP execute_sql tool) after any change
-- to RLS policies, roles or security functions. Every line should say PASS.
--
-- To test a migration BEFORE applying it, replace the line "-- @@MIGRATION@@" with
--   execute $mig$ <migration SQL> $mig$;
-- (the migration is applied inside the same rolled-back transaction).
--
-- Fixtures:
--   Group A (active):   store A1 (active), store A2 (billing CANCELED)
--   Group B (active):   store B1           (another tenant)
--   Group C (DISABLED): store C1
--   Users: owner_admin, platform_admin, group_admin A, store_admin A1, View Only A1,
--          group_admin B, group_admin C, a DISABLED store_admin A1.

do $suite$
declare
  r text := '';
  pass int := 0;
  fail int := 0;
  n int;
  b boolean;
  m int;
  v uuid;
  -- fixture ids
  g_a uuid := gen_random_uuid(); g_b uuid := gen_random_uuid(); g_c uuid := gen_random_uuid();
  s_a1 uuid := gen_random_uuid(); s_a2 uuid := gen_random_uuid();
  s_b1 uuid := gen_random_uuid(); s_c1 uuid := gen_random_uuid();
  d_a1 uuid := gen_random_uuid(); d_a2 uuid := gen_random_uuid();
  d_b1 uuid := gen_random_uuid(); d_c1 uuid := gen_random_uuid();
  sp_a1 uuid := gen_random_uuid(); sp_b1 uuid := gen_random_uuid();
  fm_a1 uuid := gen_random_uuid(); fm_b1 uuid := gen_random_uuid();
  u_owner uuid := gen_random_uuid(); u_plat uuid := gen_random_uuid();
  u_ga uuid := gen_random_uuid(); u_sa1 uuid := gen_random_uuid(); u_va1 uuid := gen_random_uuid();
  u_gb uuid := gen_random_uuid(); u_gc uuid := gen_random_uuid(); u_dis uuid := gen_random_uuid();
  deal_a1 uuid; deal_b1 uuid;
  fixture_stores uuid[];
  a_make uuid;
begin
  -- @@MIGRATION@@

  -- ── Fixtures (direct DB session: trusted, no JWT) ───────────────────────────
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);

  insert into public.dealer_groups (id, name, status, is_active) values
    (g_a, 'ZZ TEST Group A', 'active', true),
    (g_b, 'ZZ TEST Group B', 'active', true),
    (g_c, 'ZZ TEST Group C (disabled)', 'disabled', true);
  insert into public.stores (id, dealer_group_id, name, is_active, billing_status) values
    (s_a1, g_a, 'ZZ TEST A1', true, 'active'),
    (s_a2, g_a, 'ZZ TEST A2 (canceled)', true, 'canceled'),
    (s_b1, g_b, 'ZZ TEST B1', true, 'active'),
    (s_c1, g_c, 'ZZ TEST C1', true, 'active');
  fixture_stores := array[s_a1, s_a2, s_b1, s_c1];
  insert into public.departments (id, store_id, name, is_active) values
    (d_a1, s_a1, 'Pre-Owned', true), (d_a2, s_a2, 'Pre-Owned', true),
    (d_b1, s_b1, 'Pre-Owned', true), (d_c1, s_c1, 'Pre-Owned', true);
  insert into public.salespeople (id, store_id, name) values
    (sp_a1, s_a1, 'ZZ Rep A1'), (sp_b1, s_b1, 'ZZ Rep B1');
  insert into public.finance_managers (id, store_id, name) values
    (fm_a1, s_a1, 'ZZ FI A1'), (fm_b1, s_b1, 'ZZ FI B1');

  insert into auth.users (id, email, aud, role) values
    (u_owner, 'zz-owner@test.invalid', 'authenticated', 'authenticated'),
    (u_plat,  'zz-plat@test.invalid',  'authenticated', 'authenticated'),
    (u_ga,    'zz-ga@test.invalid',    'authenticated', 'authenticated'),
    (u_sa1,   'zz-sa1@test.invalid',   'authenticated', 'authenticated'),
    (u_va1,   'zz-va1@test.invalid',   'authenticated', 'authenticated'),
    (u_gb,    'zz-gb@test.invalid',    'authenticated', 'authenticated'),
    (u_gc,    'zz-gc@test.invalid',    'authenticated', 'authenticated'),
    (u_dis,   'zz-dis@test.invalid',   'authenticated', 'authenticated');
  insert into public.profiles (id, user_id, email, role, status, dealer_group_id) values
    (u_owner, u_owner, 'zz-owner@test.invalid', 'owner_admin',    'active',   null),
    (u_plat,  u_plat,  'zz-plat@test.invalid',  'platform_admin', 'active',   null),
    (u_ga,    u_ga,    'zz-ga@test.invalid',    'group_admin',    'active',   g_a),
    (u_sa1,   u_sa1,   'zz-sa1@test.invalid',   'store_admin',    'active',   g_a),
    (u_va1,   u_va1,   'zz-va1@test.invalid',   'store_viewer',   'active',   g_a),
    (u_gb,    u_gb,    'zz-gb@test.invalid',    'group_admin',    'active',   g_b),
    (u_gc,    u_gc,    'zz-gc@test.invalid',    'group_admin',    'active',   g_c),
    (u_dis,   u_dis,   'zz-dis@test.invalid',   'store_admin',    'disabled', g_a);
  insert into public.user_store_access (user_id, store_id) values
    (u_sa1, s_a1), (u_va1, s_a1), (u_dis, s_a1);

  insert into public.deals (store_id, department_id, stock_number, status, sale_date)
    values (s_a1, d_a1, 'ZZTST-A1', 'pending', current_date) returning id into deal_a1;
  insert into public.deals (store_id, department_id, stock_number, status, sale_date)
    values (s_a2, d_a2, 'ZZTST-A2', 'pending', current_date);
  insert into public.deals (store_id, department_id, stock_number, status, sale_date)
    values (s_b1, d_b1, 'ZZTST-B1', 'pending', current_date) returning id into deal_b1;
  insert into public.deals (store_id, department_id, stock_number, status, sale_date)
    values (s_c1, d_c1, 'ZZTST-C1', 'pending', current_date);
  insert into public.acq_buyers (dealer_group_id, name) values (g_a, 'ZZ Buyer A'), (g_b, 'ZZ Buyer B');
  select id into a_make from public.vehicle_makes where active limit 1;

  -- Helpers: become a user (JWT claims + role) / back to the trusted session.
  execute $f$
    create function pg_temp.become(p_uid uuid, p_aal text default 'aal1') returns void
    language plpgsql as $b$
    begin
      if p_uid is null then
        perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
        perform set_config('request.jwt.claim.sub', '', true);
        perform set_config('request.jwt.claim.role', 'anon', true);
        perform set_config('role', 'anon', true);
      else
        perform set_config('request.jwt.claims',
          json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
        perform set_config('request.jwt.claim.sub', p_uid::text, true);
        perform set_config('request.jwt.claim.role', 'authenticated', true);
        perform set_config('role', 'authenticated', true);
      end if;
    end $b$;
  $f$;
  execute $f$
    create function pg_temp.trusted() returns void language plpgsql as $b$
    begin
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claims', '', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', '', true);
    end $b$;
  $f$;
  execute 'grant execute on function pg_temp.become(uuid, text) to anon, authenticated';
  execute 'grant execute on function pg_temp.trusted() to anon, authenticated';

  -- Each check: a sub-block whose changes roll back. "expect_block" means the action
  -- must fail (error) or affect 0 rows.

  -- ── VISIBILITY ──────────────────────────────────────────────────────────────
  -- V01 anonymous visitor cannot read deals
  begin
    perform pg_temp.become(null);
    select count(*) into n from public.deals;
    fail := fail + 1; r := r || E'\nFAIL V01 anon read deals: ' || n;
  exception when others then
    pass := pass + 1; r := r || E'\nPASS V01 anon cannot read deals (' || sqlerrm || ')';
  end;
  perform pg_temp.trusted();

  -- Visibility table: user, aal, expected fixture deals visible
  declare
    t record;
  begin
    for t in
      select * from (values
        ('V02 View Only A1 sees only A1',            u_va1,   'aal1', 1, s_a1),
        ('V03 Store admin A1 sees only A1',          u_sa1,   'aal1', 1, s_a1),
        ('V04 Group admin A sees A1, not canceled A2', u_ga,  'aal1', 1, s_a1),
        ('V05 Group admin B sees only B1',           u_gb,    'aal1', 1, s_b1),
        ('V06 Group admin of DISABLED group sees 0', u_gc,    'aal1', 0, null::uuid),
        ('V07 DISABLED user sees 0',                 u_dis,   'aal1', 0, null::uuid),
        ('V08 Platform admin WITHOUT MFA sees 0',    u_plat,  'aal1', 0, null::uuid),
        ('V09 Platform admin WITH MFA sees all 4',   u_plat,  'aal2', 4, null::uuid),
        ('V10 Owner WITHOUT MFA sees 0',             u_owner, 'aal1', 0, null::uuid),
        ('V11 Owner WITH MFA sees all 4',            u_owner, 'aal2', 4, null::uuid)
      ) x(label, uid, aal, expected, only_store)
    loop
      begin
        perform pg_temp.become(t.uid, t.aal);
        select count(*) into n from public.deals where store_id = any(fixture_stores);
        if n = t.expected and (t.only_store is null or not exists (
             select 1 from public.deals where store_id = any(fixture_stores) and store_id <> t.only_store)) then
          pass := pass + 1; r := r || E'\nPASS ' || t.label || ' (' || n || ')';
        else
          fail := fail + 1; r := r || E'\nFAIL ' || t.label || ' (saw ' || n || ', expected ' || t.expected || ')';
        end if;
        perform pg_temp.trusted();
      exception when others then
        perform pg_temp.trusted();
        fail := fail + 1; r := r || E'\nFAIL ' || t.label || ' error: ' || sqlerrm;
      end;
    end loop;
  end;

  -- V12 group admin A sees only their own profile among fixtures
  perform pg_temp.become(u_ga);
  select count(*) into n from public.profiles where id in (u_owner,u_plat,u_ga,u_sa1,u_va1,u_gb,u_gc,u_dis);
  perform pg_temp.trusted();
  if n = 1 then pass := pass + 1; r := r || E'\nPASS V12 group admin sees only own profile';
  else fail := fail + 1; r := r || E'\nFAIL V12 group admin sees ' || n || ' profiles'; end if;

  -- V13 group admin A cannot see group B's row, salespeople, or buyers
  perform pg_temp.become(u_ga);
  select (select count(*) from public.dealer_groups where id = g_b)
       + (select count(*) from public.salespeople where id = sp_b1)
       + (select count(*) from public.acq_buyers where dealer_group_id = g_b) into n;
  perform pg_temp.trusted();
  if n = 0 then pass := pass + 1; r := r || E'\nPASS V13 group A cannot see group B data';
  else fail := fail + 1; r := r || E'\nFAIL V13 group A saw ' || n || ' group B rows'; end if;

  -- ── WRITES ──────────────────────────────────────────────────────────────────
  -- Template: block → expect error or 0 rows.
  -- W01 View Only cannot add a deal
  begin
    perform pg_temp.become(u_va1);
    insert into public.deals (store_id, department_id, stock_number, status) values (s_a1, d_a1, 'ZZTST-W01', 'pending');
    fail := fail + 1; r := r || E'\nFAIL W01 View Only added a deal';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W01 View Only cannot add a deal'; end if;
  end;
  perform pg_temp.trusted();

  -- W02 store admin A1 cannot add a deal to another tenant's store
  begin
    perform pg_temp.become(u_sa1);
    insert into public.deals (store_id, department_id, stock_number, status) values (s_b1, d_b1, 'ZZTST-W02', 'pending');
    fail := fail + 1; r := r || E'\nFAIL W02 store admin added a deal to group B';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W02 cannot add a deal to another group''s store'; end if;
  end;
  perform pg_temp.trusted();

  -- W03 cannot link own deal to another store's department
  begin
    perform pg_temp.become(u_sa1);
    insert into public.deals (store_id, department_id, stock_number, status) values (s_a1, d_b1, 'ZZTST-W03', 'pending');
    fail := fail + 1; r := r || E'\nFAIL W03 linked a deal to group B department';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W03 cannot link another store''s department (' || sqlerrm || ')'; end if;
  end;
  perform pg_temp.trusted();

  -- W04 cannot link own deal to another store's F&I manager
  begin
    perform pg_temp.become(u_sa1);
    insert into public.deals (store_id, department_id, finance_manager_id, stock_number, status)
      values (s_a1, d_a1, fm_b1, 'ZZTST-W04', 'pending');
    fail := fail + 1; r := r || E'\nFAIL W04 linked a deal to group B F&I manager';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W04 cannot link another store''s F&I manager (' || sqlerrm || ')'; end if;
  end;
  perform pg_temp.trusted();

  -- W05 valid deal works, and "created by" is forced to the real user
  begin
    perform pg_temp.become(u_sa1);
    insert into public.deals (store_id, department_id, finance_manager_id, stock_number, status, entered_by)
      values (s_a1, d_a1, fm_a1, 'ZZTST-W05', 'pending', u_ga) returning id into v;
    perform pg_temp.trusted();
    select count(*) into n from public.deals where id = v and entered_by = u_sa1;
    select count(*) + n into n from public.deal_events where deal_id = v and actor_user_id = u_sa1 and event_type = 'created';
    if n = 2 then pass := pass + 1; r := r || E'\nPASS W05 store admin adds a valid deal; forged "created by" replaced with real user';
    else fail := fail + 1; r := r || E'\nFAIL W05 created-by not enforced (' || n || '/2)'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W05 valid deal blocked: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- W06 cannot put another store's salesperson on a deal; own salesperson works
  begin
    perform pg_temp.become(u_sa1);
    begin
      insert into public.deal_salespeople (deal_id, salesperson_id, share_percent) values (deal_a1, sp_b1, 100);
      fail := fail + 1; r := r || E'\nFAIL W06a added group B salesperson';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W06a cannot add another store''s salesperson';
    end;
    begin
      insert into public.deal_salespeople (deal_id, salesperson_id, share_percent) values (deal_a1, sp_a1, 100);
      pass := pass + 1; r := r || E'\nPASS W06b can add own store''s salesperson';
    exception when others then
      fail := fail + 1; r := r || E'\nFAIL W06b own salesperson blocked: ' || sqlerrm;
    end;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W06 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- W07 Write-down list: read-only from the app, and only for stores you can see
  begin
    insert into public.inv_write_down_list (store_id, write_down_year, stk, write_down, pack)
      values (s_a1, 2026, 'ZZTST', 1000, 100), (s_b1, 2026, 'ZZTSTB', 2000, 0);
    perform pg_temp.become(u_va1);
    begin
      insert into public.inv_write_down_list (store_id, write_down_year, stk, write_down)
        values (s_a1, 2026, 'ZZTST2', 1000);
      fail := fail + 1; r := r || E'\nFAIL W07a View Only added a write-down car';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W07a View Only cannot add write-down cars';
    end;
    perform pg_temp.become(u_sa1);
    begin
      insert into public.inv_write_down_list (store_id, write_down_year, stk, write_down)
        values (s_a1, 2026, 'ZZTST3', 1000);
      fail := fail + 1; r := r || E'\nFAIL W07b store admin added a write-down car';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W07b store admin cannot add write-down cars';
    end;
    begin
      update public.inv_write_down_list set write_down = 0 where stk = 'ZZTST';
      get diagnostics m = row_count;
      if m = 0 then
        pass := pass + 1; r := r || E'\nPASS W07c store admin cannot change write-down amounts';
      else
        fail := fail + 1; r := r || E'\nFAIL W07c store admin changed ' || m || ' write-down rows';
      end if;
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W07c store admin cannot change write-down amounts';
    end;
    select count(*) into n from public.inv_write_down_list where stk in ('ZZTST', 'ZZTSTB');
    if n = 1 and exists (select 1 from public.inv_write_down_list where stk = 'ZZTST') then
      pass := pass + 1; r := r || E'\nPASS W07d store admin A1 sees only A1''s write-down list';
    else
      fail := fail + 1; r := r || E'\nFAIL W07d store admin A1 saw ' || n || ' write-down rows (expected 1, own store)';
    end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W07 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- W08 Acquire buyers: store admin no; group admin yes for own group, no for other group
  begin
    perform pg_temp.become(u_sa1);
    begin
      insert into public.acq_buyers (dealer_group_id, name) values (g_a, 'ZZ x');
      fail := fail + 1; r := r || E'\nFAIL W08a store admin added a buyer';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W08a store admin cannot manage buyers';
    end;
    perform pg_temp.become(u_ga);
    begin
      insert into public.acq_buyers (dealer_group_id, name) values (g_a, 'ZZ y');
      pass := pass + 1; r := r || E'\nPASS W08b group admin can add a buyer to own group';
    exception when others then
      fail := fail + 1; r := r || E'\nFAIL W08b group admin blocked: ' || sqlerrm;
    end;
    begin
      insert into public.acq_buyers (dealer_group_id, name) values (g_b, 'ZZ z');
      fail := fail + 1; r := r || E'\nFAIL W08c group admin A added a buyer to group B';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W08c group admin cannot add buyers to another group';
    end;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W08 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- W09 group admin cannot grant store access (platform only)
  begin
    perform pg_temp.become(u_ga);
    insert into public.user_store_access (user_id, store_id) values (u_ga, s_a1);
    fail := fail + 1; r := r || E'\nFAIL W09 group admin granted store access';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W09 group admin cannot grant store access'; end if;
  end;
  perform pg_temp.trusted();

  -- W10 even the server cannot grant a user a store outside their group
  begin
    insert into public.user_store_access (user_id, store_id) values (u_sa1, s_b1);
    fail := fail + 1; r := r || E'\nFAIL W10 cross-group store grant allowed';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W10 store grants must stay inside the user''s group'; end if;
  end;

  -- W11 vehicle catalog: View Only cannot add models; store admin can
  if a_make is not null then
    begin
      perform pg_temp.become(u_va1);
      begin
        perform public.ensure_vehicle_model(a_make, 'Zztest Model One');
        fail := fail + 1; r := r || E'\nFAIL W11a View Only added a catalog model';
      exception when others then
        pass := pass + 1; r := r || E'\nPASS W11a View Only cannot add catalog models';
      end;
      perform pg_temp.become(u_sa1);
      begin
        perform public.ensure_vehicle_model(a_make, 'Zztest Model Two');
        pass := pass + 1; r := r || E'\nPASS W11b store admin can add catalog models (deal entry)';
      exception when others then
        fail := fail + 1; r := r || E'\nFAIL W11b store admin blocked: ' || sqlerrm;
      end;
      raise exception 'rollback_ok';
    exception when others then
      if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W11 error: ' || sqlerrm; end if;
    end;
    perform pg_temp.trusted();
  end if;

  -- W12 signed-in users cannot submit or read access requests directly
  begin
    perform pg_temp.become(u_sa1);
    insert into public.dealer_group_requests (first_name, last_name, email, dealer_group_name, dealer_group_id)
      values ('ZZ', 'Test', 'zz@test.invalid', 'x', g_b);
    fail := fail + 1; r := r || E'\nFAIL W12 user inserted an access request';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W12 users cannot insert access requests directly'; end if;
  end;
  perform pg_temp.trusted();

  -- W13 group admin A cannot edit or delete a group B deal (0 rows)
  begin
    perform pg_temp.become(u_ga);
    update public.deals set stock_number = 'HACKED' where id = deal_b1;
    get diagnostics n = row_count;
    delete from public.deals where id = deal_b1;
    get diagnostics m = row_count;
    if n = 0 and m = 0 then pass := pass + 1; r := r || E'\nPASS W13 cannot edit/delete another group''s deal';
    else fail := fail + 1; r := r || E'\nFAIL W13 changed group B deal (updated ' || n || ', deleted ' || m || ')'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then pass := pass + 1; r := r || E'\nPASS W13 cannot edit/delete another group''s deal (' || sqlerrm || ')'; end if;
  end;
  perform pg_temp.trusted();

  -- W14 store admin cannot move their deal into another group's store
  begin
    perform pg_temp.become(u_sa1);
    update public.deals set store_id = s_b1 where id = deal_a1;
    get diagnostics n = row_count;
    if n = 0 then pass := pass + 1; r := r || E'\nPASS W14 cannot move a deal to another group';
    else fail := fail + 1; r := r || E'\nFAIL W14 moved a deal to group B'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then pass := pass + 1; r := r || E'\nPASS W14 cannot move a deal to another group'; end if;
  end;
  perform pg_temp.trusted();

  -- W15 a user in a DISABLED group cannot add deals to their own store
  begin
    perform pg_temp.become(u_gc);
    insert into public.deals (store_id, department_id, stock_number, status) values (s_c1, d_c1, 'ZZTST-W15', 'pending');
    fail := fail + 1; r := r || E'\nFAIL W15 disabled group added a deal';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS W15 disabled group cannot add deals'; end if;
  end;
  perform pg_temp.trusted();

  -- W16 signed-in users hold no table-level rights beyond reading and writing rows
  --     (no TRUNCATE, which would skip RLS; no TRIGGER, REFERENCES or MAINTAIN)
  select count(*) into n
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
   where ns.nspname = 'public'
     and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN');
  select count(*) into m
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole
     and d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype = 'r'
     and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES', 'MAINTAIN');
  if n = 0 and m = 0 then pass := pass + 1; r := r || E'\nPASS W16 signed-in users cannot empty tables or add triggers';
  else fail := fail + 1; r := r || E'\nFAIL W16 signed-in users hold ' || n || ' extra table rights (+' || m || ' for future tables)'; end if;

  -- W17 store score settings: store admin and group admin set their own stores only;
  --     View Only reads but cannot change; nobody can sign a change as someone else
  begin
    insert into public.store_score_settings (store_id, weight_front, weight_back, weight_turn, weight_trade, updated_by)
      values (s_b1, 25, 25, 25, 25, u_gb);
    perform pg_temp.become(u_sa1);
    begin
      insert into public.store_score_settings (store_id, weight_front, weight_back, weight_turn, weight_trade)
        values (s_a1, 20, 20, 55, 5);
      update public.store_score_settings set score_line = 65 where store_id = s_a1;
      get diagnostics m = row_count;
      if m = 1 then pass := pass + 1; r := r || E'\nPASS W17a store admin saves and changes own store''s score settings';
      else fail := fail + 1; r := r || E'\nFAIL W17a store admin updated ' || m || ' rows (expected 1)'; end if;
    exception when others then
      fail := fail + 1; r := r || E'\nFAIL W17a store admin blocked: ' || sqlerrm;
    end;
    begin
      update public.store_score_settings set updated_by = u_ga where store_id = s_a1;
      fail := fail + 1; r := r || E'\nFAIL W17b change signed as another user';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W17b cannot sign a settings change as another user';
    end;
    update public.store_score_settings set score_line = 40, updated_by = u_sa1 where store_id = s_b1;
    get diagnostics n = row_count;
    delete from public.store_score_settings where store_id = s_b1;
    get diagnostics m = row_count;
    if n = 0 and m = 0 then pass := pass + 1; r := r || E'\nPASS W17c cannot change or delete another group''s score settings';
    else fail := fail + 1; r := r || E'\nFAIL W17c changed group B score settings'; end if;
    begin
      update public.store_score_settings set store_id = s_a2 where store_id = s_a1;
      get diagnostics m = row_count;
      if m = 0 then pass := pass + 1; r := r || E'\nPASS W17d cannot move score settings to a store without access';
      else fail := fail + 1; r := r || E'\nFAIL W17d moved score settings to another store'; end if;
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W17d cannot move score settings to a store without access';
    end;
    perform pg_temp.become(u_va1);
    select count(*) into n from public.store_score_settings where store_id in (s_a1, s_b1);
    update public.store_score_settings set score_line = 40, updated_by = u_va1 where store_id = s_a1;
    get diagnostics m = row_count;
    if n = 1 and m = 0 then pass := pass + 1; r := r || E'\nPASS W17e View Only sees own store''s score settings and cannot change them';
    else fail := fail + 1; r := r || E'\nFAIL W17e View Only saw ' || n || ' and changed ' || m || ' score settings'; end if;
    perform pg_temp.become(u_ga);
    update public.store_score_settings set days_supply = 60, updated_by = u_ga where store_id in (s_a1, s_b1);
    get diagnostics m = row_count;
    if m = 1 then pass := pass + 1; r := r || E'\nPASS W17f group admin changes own group''s stores only';
    else fail := fail + 1; r := r || E'\nFAIL W17f group admin changed ' || m || ' rows (expected 1)'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W17 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();
  begin
    perform pg_temp.become(null);
    select count(*) into n from public.store_score_settings;
    fail := fail + 1; r := r || E'\nFAIL W17g anonymous visitor can read score settings';
  exception when others then
    pass := pass + 1; r := r || E'\nPASS W17g anonymous visitor cannot read score settings';
  end;
  perform pg_temp.trusted();

  -- W19 Inventory Command settings: same rules as score settings. Store and group admins
  --     set their own stores only; View Only reads but cannot change; no other tenant;
  --     anonymous visitors see nothing
  begin
    insert into public.store_inventory_settings (store_id, stock_target, purchase_stock_prefixes, updated_by)
      values (s_b1, 150, array['ZB'], u_gb);
    perform pg_temp.become(u_sa1);
    begin
      insert into public.store_inventory_settings (store_id, stock_target, purchase_stock_prefixes)
        values (s_a1, 140, array['ZA']);
      update public.store_inventory_settings set turn_days = 40 where store_id = s_a1;
      get diagnostics m = row_count;
      if m = 1 then pass := pass + 1; r := r || E'\nPASS W19a store admin saves and changes own store''s inventory settings';
      else fail := fail + 1; r := r || E'\nFAIL W19a store admin updated ' || m || ' rows (expected 1)'; end if;
    exception when others then
      fail := fail + 1; r := r || E'\nFAIL W19a store admin blocked: ' || sqlerrm;
    end;
    begin
      update public.store_inventory_settings set updated_by = u_ga where store_id = s_a1;
      fail := fail + 1; r := r || E'\nFAIL W19b inventory settings change signed as another user';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W19b cannot sign an inventory settings change as another user';
    end;
    select count(*) into n from public.store_inventory_settings where store_id = s_b1;
    update public.store_inventory_settings set stock_target = 1, updated_by = u_sa1 where store_id = s_b1;
    get diagnostics m = row_count;
    n := n + m;
    delete from public.store_inventory_settings where store_id = s_b1;
    get diagnostics m = row_count;
    if n = 0 and m = 0 then pass := pass + 1; r := r || E'\nPASS W19c cannot see, change or delete another group''s inventory settings';
    else fail := fail + 1; r := r || E'\nFAIL W19c reached group B inventory settings'; end if;
    perform pg_temp.become(u_va1);
    select count(*) into n from public.store_inventory_settings where store_id in (s_a1, s_b1);
    update public.store_inventory_settings set stock_target = 1, updated_by = u_va1 where store_id = s_a1;
    get diagnostics m = row_count;
    if n = 1 and m = 0 then pass := pass + 1; r := r || E'\nPASS W19d View Only sees own store''s inventory settings and cannot change them';
    else fail := fail + 1; r := r || E'\nFAIL W19d View Only saw ' || n || ' and changed ' || m || ' inventory settings'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W19 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();
  begin
    perform pg_temp.become(null);
    select count(*) into n from public.store_inventory_settings;
    fail := fail + 1; r := r || E'\nFAIL W19e anonymous visitor can read inventory settings';
  exception when others then
    pass := pass + 1; r := r || E'\nPASS W19e anonymous visitor cannot read inventory settings';
  end;
  perform pg_temp.trusted();

  -- W18 Brake Plus: a store admin answers and closes their own deals; View Only cannot;
  --     closing needs an answer; nobody can type a closed date or turn the feature on
  begin
    update public.stores set brake_plus_start = current_date - 30 where id = s_a1;
    perform pg_temp.become(u_va1);
    update public.deals set brake_plus = true where id = deal_a1;
    get diagnostics m = row_count;
    if m = 0 then pass := pass + 1; r := r || E'\nPASS W18a View Only cannot answer Brake Plus';
    else fail := fail + 1; r := r || E'\nFAIL W18a View Only answered Brake Plus'; end if;

    perform pg_temp.become(u_sa1);
    begin
      update public.deals set status = 'closed' where id = deal_a1;
      fail := fail + 1; r := r || E'\nFAIL W18b deal closed without a Brake Plus answer';
    exception when others then
      if sqlerrm like '%Brake Plus%' then
        pass := pass + 1; r := r || E'\nPASS W18b a deal cannot close without a Brake Plus answer';
      else fail := fail + 1; r := r || E'\nFAIL W18b wrong error: ' || sqlerrm; end if;
    end;

    update public.deals set brake_plus = true, closed_on = '2020-01-01' where id = deal_a1;
    update public.deals set status = 'closed' where id = deal_a1;
    if exists (select 1 from public.deals where id = deal_a1 and status = 'closed'
               and closed_on = (now() at time zone 'America/Chicago')::date) then
      pass := pass + 1; r := r || E'\nPASS W18c closed date is today, whatever the user sends';
    else fail := fail + 1; r := r || E'\nFAIL W18c closed date is wrong'; end if;

    begin
      update public.stores set brake_plus_start = null where id = s_a1;
      get diagnostics m = row_count;
      if m = 0 then pass := pass + 1; r := r || E'\nPASS W18d stores cannot switch Brake Plus on or off';
      else fail := fail + 1; r := r || E'\nFAIL W18d store admin changed the Brake Plus switch'; end if;
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W18d stores cannot switch Brake Plus on or off';
    end;

    begin
      update public.stores set brake_plus_week_starts_on = 1 where id = s_a1;
      get diagnostics m = row_count;
      if m = 0 then pass := pass + 1; r := r || E'\nPASS W18f stores cannot change their Brake Plus pay week';
      else fail := fail + 1; r := r || E'\nFAIL W18f store admin changed the Brake Plus pay week'; end if;
    exception when others then
      pass := pass + 1; r := r || E'\nPASS W18f stores cannot change their Brake Plus pay week';
    end;

    update public.deals set brake_plus = true where id = deal_b1;
    get diagnostics m = row_count;
    if m = 0 then pass := pass + 1; r := r || E'\nPASS W18e store admin cannot answer for another tenant';
    else fail := fail + 1; r := r || E'\nFAIL W18e store admin changed another tenant''s deal'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W18 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- W20 DealerACQ start date (Impact tab): dealers can read it, but nobody outside the
  --     server (platform staff screens) can change it
  begin
    update public.stores set acquire_start_date = '2026-08-01' where id = s_a1;
    perform pg_temp.become(u_ga);
    select count(*) into n from public.stores where id = s_a1 and acquire_start_date = '2026-08-01';
    begin
      update public.stores set acquire_start_date = '2020-01-01' where id = s_a1;
      get diagnostics m = row_count;
    exception when others then
      m := 0;
    end;
    if n = 1 and m = 0 then pass := pass + 1; r := r || E'\nPASS W20 group admin reads the DealerACQ start date and cannot change it';
    else fail := fail + 1; r := r || E'\nFAIL W20 group admin read ' || n || ' and changed ' || m || ' start dates'; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL W20 error: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- ── PROFILES / ROLES ────────────────────────────────────────────────────────
  -- P01 nobody can create a profile through the API
  begin
    perform pg_temp.become(u_sa1);
    insert into public.profiles (id, user_id, email, role, status) values (u_sa1, u_sa1, 'x@test.invalid', 'platform_admin', 'active');
    fail := fail + 1; r := r || E'\nFAIL P01 created a profile via API';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS P01 profiles cannot be created via the API'; end if;
  end;
  perform pg_temp.trusted();

  -- P02 users cannot promote themselves
  begin
    perform pg_temp.become(u_va1);
    update public.profiles set role = 'group_admin' where id = u_va1;
    fail := fail + 1; r := r || E'\nFAIL P02 View Only promoted self';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS P02 users cannot promote themselves'; end if;
  end;
  perform pg_temp.trusted();

  -- P03 users can still edit their own name
  begin
    perform pg_temp.become(u_va1);
    update public.profiles set first_name = 'ZZ' where id = u_va1;
    get diagnostics n = row_count;
    if n = 1 then pass := pass + 1; r := r || E'\nPASS P03 users can edit their own name';
    else fail := fail + 1; r := r || E'\nFAIL P03 own name edit affected ' || n; end if;
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm <> 'rollback_ok' then fail := fail + 1; r := r || E'\nFAIL P03 own name blocked: ' || sqlerrm; end if;
  end;
  perform pg_temp.trusted();

  -- P04 platform admin (MFA) cannot promote self to owner or change platform admins
  begin
    perform pg_temp.become(u_plat, 'aal2');
    update public.profiles set role = 'owner_admin' where id = u_plat;
    fail := fail + 1; r := r || E'\nFAIL P04 platform admin became owner';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS P04 platform admin cannot promote self to owner'; end if;
  end;
  perform pg_temp.trusted();

  -- P05 owner (MFA) cannot change owner access through the API
  begin
    perform pg_temp.become(u_owner, 'aal2');
    update public.profiles set status = 'disabled' where id = u_owner;
    fail := fail + 1; r := r || E'\nFAIL P05 owner access changed via API';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS P05 owner access cannot be changed via the API'; end if;
  end;
  perform pg_temp.trusted();

  -- P06 anonymous visitors cannot call security helper functions
  begin
    perform pg_temp.become(null);
    perform public.accessible_store_ids();
    fail := fail + 1; r := r || E'\nFAIL P06 anon called accessible_store_ids';
    raise exception 'rollback_ok';
  exception when others then
    if sqlerrm = 'rollback_ok' then null;
    else pass := pass + 1; r := r || E'\nPASS P06 anon cannot call security functions'; end if;
  end;
  perform pg_temp.trusted();

  -- ── ADMIN ACTIVITY LOG ──────────────────────────────────────────────────────
  -- L01 the fixture changes above were logged (direct database session)
  select count(*) into n from public.admin_activity_log
    where dealer_group_id = g_a and table_name = 'dealer_groups' and source = 'database';
  if n >= 1 then pass := pass + 1; r := r || E'\nPASS L01 group changes are logged (' || n || ')';
  else fail := fail + 1; r := r || E'\nFAIL L01 group insert was not logged'; end if;

  -- L02 no signed-in user (not even platform staff with MFA) can read the log through the API
  begin
    perform pg_temp.become(u_owner, 'aal2');
    select count(*) into n from public.admin_activity_log;
    fail := fail + 1; r := r || E'\nFAIL L02 owner read the log via the API: ' || n;
  exception when others then
    pass := pass + 1; r := r || E'\nPASS L02 the log is not readable through the API';
  end;
  perform pg_temp.trusted();

  -- L03 a group admin cannot write fake log entries
  begin
    perform pg_temp.become(u_ga);
    insert into public.admin_activity_log (source, action) values ('app', 'fake');
    fail := fail + 1; r := r || E'\nFAIL L03 group admin wrote a log entry';
  exception when others then
    pass := pass + 1; r := r || E'\nPASS L03 users cannot write log entries';
  end;
  perform pg_temp.trusted();

  -- L04 nobody can change or delete log entries, not even the database owner
  begin
    update public.admin_activity_log set detail = 'tampered' where dealer_group_id = g_a;
    fail := fail + 1; r := r || E'\nFAIL L04 log entry was changed';
  exception when others then
    begin
      delete from public.admin_activity_log where dealer_group_id = g_a;
      fail := fail + 1; r := r || E'\nFAIL L04 log entry was deleted';
    exception when others then
      pass := pass + 1; r := r || E'\nPASS L04 log entries cannot be changed or deleted';
    end;
  end;

  -- L05 a dealer's own edit of dealer data is not logged; a staff member's is
  begin
    perform pg_temp.become(u_sa1);
    update public.salespeople set name = name where id = sp_a1;
    perform pg_temp.become(u_owner, 'aal2');
    update public.salespeople set name = name where id = sp_a1;
    perform pg_temp.trusted();
    select count(*) filter (where actor_profile_id = u_sa1),
           count(*) filter (where actor_profile_id = u_owner and actor_is_staff)
      into n, m
      from public.admin_activity_log where table_name = 'salespeople' and record_id = sp_a1::text;
    if n = 0 and m = 1 then
      pass := pass + 1; r := r || E'\nPASS L05 staff edits of dealer data are logged, dealers'' own are not';
    else
      fail := fail + 1; r := r || E'\nFAIL L05 dealer-logged=' || n || ' staff-logged=' || m;
    end if;
  exception when others then
    fail := fail + 1; r := r || E'\nFAIL L05 error: ' || sqlerrm;
  end;
  perform pg_temp.trusted();

  raise exception E'PERMISSION TEST RESULTS: % passed, % failed (everything rolled back)%', pass, fail, r;
end
$suite$;
