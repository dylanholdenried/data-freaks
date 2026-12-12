-- Score settings per store.
--
-- Until now the weights behind the Profit Center score (front gross, back gross, turn,
-- trade %) were set once per dealer group, by DealerACQ staff. Each store decides for
-- itself what a good car is, so a store may now save its own weights, plus the two
-- numbers the Buy Sheet needs: the score a car must reach, and how many days of sales
-- to keep on the lot.
--
-- A store with no row here keeps using the group default (profit_center_settings), so
-- nothing changes for anyone until a store saves its own. Deleting the row goes back to
-- the group default.
--
-- Anyone who can open the store can read its settings. Anyone who may change the store's
-- data (not View Only) can change them.

create table public.store_score_settings (
  store_id     uuid         primary key references public.stores(id) on delete cascade,
  weight_front numeric(5,2) not null,
  weight_back  numeric(5,2) not null,
  weight_turn  numeric(5,2) not null,
  weight_trade numeric(5,2) not null,
  min_volume   integer      not null default 3,
  score_line   integer      not null default 70,
  days_supply  integer      not null default 45,
  updated_by   uuid         default auth.uid() references auth.users(id) on delete set null,
  updated_at   timestamptz  not null default now(),
  constraint store_score_settings_weights_check check (
    weight_front between 0 and 100
    and weight_back between 0 and 100
    and weight_turn between 0 and 100
    and weight_trade between 0 and 100
    and weight_front + weight_back + weight_turn + weight_trade > 0
  ),
  constraint store_score_settings_min_volume_check check (min_volume between 1 and 20),
  constraint store_score_settings_score_line_check check (score_line between 40 and 95),
  constraint store_score_settings_days_supply_check check (days_supply between 30 and 75)
);

comment on table public.store_score_settings is
  'A store''s own score weights, score line and days of supply. No row = the store follows its group default (profit_center_settings).';
comment on column public.store_score_settings.weight_front is
  'Slider position 0 to 100, not a share. The app divides each weight by the sum of the four.';

alter table public.store_score_settings enable row level security;

create policy store_score_settings_select on public.store_score_settings
  as permissive for select to authenticated
  using (has_store_access(store_id));

create policy store_score_settings_insert on public.store_score_settings
  as permissive for insert to authenticated
  with check (can_mutate_store(store_id) and updated_by = (select auth.uid()));

create policy store_score_settings_update on public.store_score_settings
  as permissive for update to authenticated
  using (can_mutate_store(store_id))
  with check (can_mutate_store(store_id) and updated_by = (select auth.uid()));

create policy store_score_settings_delete on public.store_score_settings
  as permissive for delete to authenticated
  using (can_mutate_store(store_id));

-- Covers the foreign key to auth.users (deleting a user looks up the rows they saved).
create index store_score_settings_updated_by_idx
  on public.store_score_settings (updated_by);

grant select, insert, update, delete on table public.store_score_settings to authenticated;
grant select, insert, update, delete on table public.store_score_settings to service_role;
