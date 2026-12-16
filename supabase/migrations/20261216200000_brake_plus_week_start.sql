-- Brake Plus pay week, per store.
--
-- stores.brake_plus_week_starts_on: the weekday each Brake Plus pay week starts, 0 = Sunday
-- through 6 = Saturday (the same numbering as JavaScript's getDay). The week runs seven days
-- from there. Default 4 = Thursday to Wednesday.
--
-- Only platform staff change it (service role). Dealers read it through the existing
-- table-level SELECT grant and the stores RLS policies; they have no UPDATE on stores.
--
-- Jim Butler Linn runs Wednesday to Tuesday (Dylan, 12/16). Centralia stays Thursday to
-- Wednesday.

alter table public.stores
  add column brake_plus_week_starts_on smallint not null default 4,
  add constraint stores_brake_plus_week_starts_on_check
    check (brake_plus_week_starts_on between 0 and 6);
comment on column public.stores.brake_plus_week_starts_on is
  'Weekday each Brake Plus pay week starts: 0 = Sunday ... 6 = Saturday. Default 4 = Thursday to Wednesday. Set by platform staff only.';

update public.stores set brake_plus_week_starts_on = 3
where id = 'ca0af90a-1ca2-4bd9-b43f-a3ecfe01bd19';
