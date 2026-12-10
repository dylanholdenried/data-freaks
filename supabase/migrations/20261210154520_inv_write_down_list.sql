-- 2026 write-down list: the dealer's final, fixed list of written-down cars.
--
-- Replaces the old auto-built list (inv_write_down_cohort: "60+ days old on Dec 31",
-- write-down = cost - Black Book). The dealer now hands us the final list per store,
-- with each car's write-down and the pack added back on top. The Write Down tab reads
-- this list and works out each car's status (available / pending / sold / missing)
-- live from the latest inventory upload and the sales registry.
--
-- Rows are loaded by DealerACQ staff (service role / direct DB), never from the app,
-- so signed-in users get read access only, limited to stores they can see.
-- The old tables are dropped in a follow-up migration once the new code is live.

create table public.inv_write_down_list (
  store_id        uuid          not null references public.stores(id) on delete cascade,
  write_down_year integer       not null,
  stk             text          not null,
  ymm             text,
  vin             text,
  list_age        integer,
  write_down      numeric(12,2) not null,
  pack            numeric(12,2) not null default 0,
  loaded_at       timestamptz   not null default now(),
  constraint inv_write_down_list_pkey primary key (store_id, write_down_year, stk),
  constraint inv_write_down_list_stk_check check (stk <> '' and stk = upper(btrim(stk))),
  constraint inv_write_down_list_amounts_check check (write_down >= 0 and pack >= 0)
);

comment on table public.inv_write_down_list is
  'Final year-end write-down list per store, loaded from the dealer''s sheet. Status is computed live from inventory uploads and the sales registry.';
comment on column public.inv_write_down_list.vin is
  'VIN as given on the sheet: the full VIN, or only its last 6 characters when the sheet had no more.';
comment on column public.inv_write_down_list.list_age is
  'Age in days on the dealer''s sheet. Used only when neither inventory nor the registry has an age.';

alter table public.inv_write_down_list enable row level security;

create policy inv_write_down_list_select on public.inv_write_down_list
  as permissive for select to public
  using (has_store_access(store_id));

grant select on table public.inv_write_down_list to authenticated;
grant select, insert, update, delete on table public.inv_write_down_list to service_role;
