-- Brake Plus + closed dates.
--
-- 1. deals.closed_on: the day a deal was closed (Central time). Every store gets it.
--    Set by the database, never typed in. Reopening a deal and closing it again keeps the
--    first date, so a car cannot land on two Brake Plus pay sheets. It starts over when
--    the deal is marked lost or unwound, or when Brake Plus is added after the first close
--    (nobody has been paid for it yet).
-- 2. deals.brake_plus: did the customer buy Brake Plus? Blank = nobody has answered.
-- 3. deal_salespeople.brake_plus_percent: each person's share of the Brake Plus
--    commission. Blank = same as their share of the deal.
-- 4. stores.brake_plus_start: the first sale date the store sells Brake Plus.
--    Blank = the store does not have the feature. From that date on, a deal cannot be
--    closed until the question is answered.

alter table public.stores add column brake_plus_start date;
comment on column public.stores.brake_plus_start is
  'First sale date the store sells Brake Plus. Null = the store does not use Brake Plus.';

alter table public.deals
  add column closed_on date,
  add column brake_plus boolean;
comment on column public.deals.closed_on is
  'Central-time date the deal was first closed. Set by the deals_close_rules trigger. Null for deals imported as already closed before this column existed.';
comment on column public.deals.brake_plus is
  'Customer bought Brake Plus: true / false. Null = not answered.';

alter table public.deal_salespeople
  add column brake_plus_percent numeric,
  add constraint deal_salespeople_brake_plus_percent_check
    check (brake_plus_percent is null or brake_plus_percent between 0 and 100);
comment on column public.deal_salespeople.brake_plus_percent is
  'Share of the Brake Plus commission, 0 to 100. Null = same as share_percent.';

-- Closed dates for past deals, from the status history (recorded since August 2026).
-- Deals imported as already closed have no real closing date, so they stay blank.
-- The other deals triggers are paused so nothing else on these rows is recalculated.
alter table public.deals disable trigger user;
update public.deals d
set closed_on = h.closed_on
from (
  select deal_id, (min(created_at) at time zone 'America/Chicago')::date as closed_on
  from public.deal_events
  where event_type = 'status_changed' and to_status = 'closed'
  group by deal_id
) h
where h.deal_id = d.id and d.status = 'closed';
alter table public.deals enable trigger user;

create index deals_store_closed_on_idx on public.deals (store_id, closed_on);

create function public.deals_close_rules()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_today date := (now() at time zone 'America/Chicago')::date;
  v_start date;
  v_trusted boolean := coalesce(auth.role(), 'service_role') = 'service_role';
begin
  select s.brake_plus_start into v_start from public.stores s where s.id = new.store_id;

  if tg_op = 'INSERT' then
    -- Only bulk imports create deals that are already closed. Their real closing date is
    -- unknown, so it stays blank unless the car belongs on a Brake Plus board.
    if not v_trusted then
      new.closed_on := null;
    end if;
    if new.status = 'closed' and new.closed_on is null
       and (new.sale_date >= v_start or new.brake_plus) then
      new.closed_on := v_today;
    end if;
    return new;
  end if;

  if not v_trusted then
    new.closed_on := old.closed_on;
  end if;

  if new.status in ('dead', 'unwound') then
    new.closed_on := null;
  elsif old.status is distinct from 'closed'
        and new.brake_plus is true and old.brake_plus is not true then
    new.closed_on := null;
  end if;

  if new.status = 'closed' then
    if new.brake_plus is null
       and new.sale_date >= v_start
       and (old.status is distinct from 'closed' or old.brake_plus is not null) then
      raise exception 'Choose Yes or No for Brake Plus before closing this deal.'
        using errcode = 'P0001';
    end if;
    if old.status is distinct from 'closed' and new.closed_on is null then
      new.closed_on := v_today;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.deals_close_rules() from public, anon, authenticated;
grant execute on function public.deals_close_rules() to service_role;

create trigger deals_close_rules
  before insert or update on public.deals
  for each row execute function public.deals_close_rules();

-- Turn it on for Jim Butler Centralia and Jim Butler Linn, starting December 14, 2026.
update public.stores set brake_plus_start = '2026-12-14'
where id in ('396ae8d2-7c86-4ba7-bda4-c314abef2acb', 'ca0af90a-1ca2-4bd9-b43f-a3ecfe01bd19');
