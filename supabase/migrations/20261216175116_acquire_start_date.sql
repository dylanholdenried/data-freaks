-- DealerACQ start date per store.
--
-- stores.acquire_start_date: the day DealerACQ started buying for the store. The Impact tab
-- (Acquire > Performance) compares the store's Pre-Owned results from this date on with the
-- same months a year earlier (or the months just before). Blank = DealerACQ has not started
-- at the store, and the store is left out of Impact.
--
-- Only platform staff set it, on the admin store screen (service role). Dealers can read it
-- through the existing table-level SELECT grant and the stores RLS policies; they have no
-- UPDATE on stores, so they cannot move it.
--
-- Jim Butler Linn and Jim Butler Centralia started August 1, 2026 (Dylan, 12/16).

alter table public.stores add column acquire_start_date date;
comment on column public.stores.acquire_start_date is
  'Day DealerACQ started buying for this store; the Impact tab splits before/after here. Null = not started (left out of Impact). Set by platform staff only.';

update public.stores set acquire_start_date = '2026-08-01'
where id in ('ca0af90a-1ca2-4bd9-b43f-a3ecfe01bd19', '396ae8d2-7c86-4ba7-bda4-c314abef2acb');
