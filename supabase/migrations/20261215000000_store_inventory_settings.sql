-- Inventory Command settings per store.
--
-- Until now every store was graded against the same numbers, written into the app:
-- build to 225 cars, turn under 45 days, full photos (16) by day 5, a price is stale after
-- 7 days. And the cars DealerACQ buys were recognized by Jim Butler's stock numbers only
-- (DHL / DHC) and tagged "Dylan Purchase". Each store now keeps its own numbers, its own
-- purchase stock prefixes, and the name of the source those cars get.
--
-- A store with no row keeps today's numbers, has no purchase prefix, and calls the source
-- "DealerACQ Purchase". The Jim Butler stores get a row below so nothing changes for them:
-- same numbers, DHL and DHC stock numbers are still "Dylan Purchase" at every store.
--
-- Anyone who can open the store can read its settings. Anyone who may change the store's
-- data (not View Only) can change them; the app only offers the editor to DealerACQ staff.

create table public.store_inventory_settings (
  store_id                uuid        primary key references public.stores(id) on delete cascade,
  stock_target            integer     not null default 225,
  turn_days               integer     not null default 45,
  ttl_days                integer     not null default 5,
  full_photo_count        integer     not null default 16,
  stale_days              integer     not null default 7,
  purchase_source_name    text        not null default 'DealerACQ Purchase',
  purchase_stock_prefixes text[]      not null default '{}',
  updated_by              uuid        default auth.uid() references auth.users(id) on delete set null,
  updated_at              timestamptz not null default now(),
  constraint store_inventory_settings_stock_target_check check (stock_target between 1 and 2000),
  constraint store_inventory_settings_turn_days_check check (turn_days between 10 and 180),
  constraint store_inventory_settings_ttl_days_check check (ttl_days between 1 and 30),
  constraint store_inventory_settings_full_photo_count_check check (full_photo_count between 1 and 100),
  constraint store_inventory_settings_stale_days_check check (stale_days between 1 and 60),
  constraint store_inventory_settings_source_name_check check (
    purchase_source_name = btrim(purchase_source_name)
    and char_length(purchase_source_name) between 1 and 80
  ),
  -- Up to 5 prefixes, each 1-8 capital letters or digits starting with a letter. The
  -- round trip through a comma-joined string catches empty, null or comma-holding entries.
  constraint store_inventory_settings_prefixes_check check (
    cardinality(purchase_stock_prefixes) <= 5
    and (
      cardinality(purchase_stock_prefixes) = 0
      or (
        array_to_string(purchase_stock_prefixes, ',') ~ '^[A-Z][A-Z0-9]{0,7}(,[A-Z][A-Z0-9]{0,7})*$'
        and cardinality(string_to_array(array_to_string(purchase_stock_prefixes, ','), ','))
            = cardinality(purchase_stock_prefixes)
      )
    )
  )
);

comment on table public.store_inventory_settings is
  'A store''s own Inventory Command targets and purchase stock rule. No row = the app defaults (225 cars, 45-day turn, 16 photos by day 5, stale after 7 days, no purchase prefix, source "DealerACQ Purchase").';
comment on column public.store_inventory_settings.purchase_stock_prefixes is
  'Stock numbers that are one of these followed by digits (e.g. DHL1042) are DealerACQ purchases and get purchase_source_name. The same prefix ending in a letter (DHL1042A) is a used car trade.';

alter table public.store_inventory_settings enable row level security;

create policy store_inventory_settings_select on public.store_inventory_settings
  as permissive for select to authenticated
  using (has_store_access(store_id));

create policy store_inventory_settings_insert on public.store_inventory_settings
  as permissive for insert to authenticated
  with check (can_mutate_store(store_id) and updated_by = (select auth.uid()));

create policy store_inventory_settings_update on public.store_inventory_settings
  as permissive for update to authenticated
  using (can_mutate_store(store_id))
  with check (can_mutate_store(store_id) and updated_by = (select auth.uid()));

create policy store_inventory_settings_delete on public.store_inventory_settings
  as permissive for delete to authenticated
  using (can_mutate_store(store_id));

-- Covers the foreign key to auth.users (deleting a user looks up the rows they saved).
create index store_inventory_settings_updated_by_idx
  on public.store_inventory_settings (updated_by);

grant select, insert, update, delete on table public.store_inventory_settings to authenticated;
grant select, insert, update, delete on table public.store_inventory_settings to service_role;

-- Jim Butler: keep today's behavior. Their DealerACQ cars are "Dylan Purchase", stocked as
-- DHL (Linn) or DHC (Centralia); the old rule matched both prefixes at every store.
-- Stores that don't exist (any other database) are skipped.
insert into public.store_inventory_settings (store_id, purchase_source_name, purchase_stock_prefixes, updated_by)
select s.id,
       'Dylan Purchase',
       case when s.id = '396ae8d2-7c86-4ba7-bda4-c314abef2acb' then array['DHC', 'DHL']
            else array['DHL', 'DHC'] end,
       null
from public.stores s
where s.id in (
  '396ae8d2-7c86-4ba7-bda4-c314abef2acb', -- Jim Butler Centralia
  'af224ed0-ad96-41c3-af14-ef9aae98df97', -- Jim Butler Fenton
  '10e69417-327c-4449-937f-c0bca2b2fae3', -- Jim Butler Kia
  'ca0af90a-1ca2-4bd9-b43f-a3ecfe01bd19', -- Jim Butler Linn
  '6fc4f198-4539-486a-8e22-8e62410dd71e', -- Jim Butler Maserati
  '0689563c-ed2c-48d2-9072-9f844c45a755'  -- Jim Butler Outlet
);
