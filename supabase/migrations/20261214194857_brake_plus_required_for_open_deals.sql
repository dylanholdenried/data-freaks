-- Brake Plus goes by the day a deal CLOSES, not the day the car was sold.
--
-- A car sold before the store started Brake Plus but still open can still be sold Brake
-- Plus, so closing it now needs a Yes or No too. Only a deal that first closed before the
-- store started can be reopened and closed again without an answer.
-- The only change to the function is that one condition (it was: new.sale_date >= v_start).

create or replace function public.deals_close_rules()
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
      new.brake_plus_closed_on := null;
    end if;
    if new.status = 'closed' and new.closed_on is null
       and (new.sale_date >= v_start or new.brake_plus) then
      new.closed_on := v_today;
    end if;
    if new.status = 'closed' and new.brake_plus then
      new.brake_plus_closed_on := coalesce(new.brake_plus_closed_on, new.closed_on);
    end if;
    return new;
  end if;

  if not v_trusted then
    new.closed_on := old.closed_on;
    new.brake_plus_closed_on := old.brake_plus_closed_on;
  end if;

  if new.status in ('dead', 'unwound') then
    new.closed_on := null;
  elsif old.status is distinct from 'closed'
        and new.brake_plus is true and old.brake_plus is not true then
    new.closed_on := null;
  end if;

  if new.status = 'closed' then
    if new.brake_plus is null
       and coalesce(new.closed_on, v_today) >= v_start
       and (old.status is distinct from 'closed' or old.brake_plus is not null) then
      raise exception 'Choose Yes or No for Brake Plus before closing this deal.'
        using errcode = 'P0001';
    end if;
    if old.status is distinct from 'closed' and new.closed_on is null then
      new.closed_on := v_today;
    end if;
    if new.brake_plus then
      -- Already payable once: back to that pay week, never a new one.
      new.closed_on := coalesce(new.brake_plus_closed_on, new.closed_on);
      new.brake_plus_closed_on := new.closed_on;
    end if;
  end if;

  return new;
end;
$function$;

comment on column public.stores.brake_plus_start is
  'Day the store started Brake Plus. Every deal closed from then on needs a Yes or No. Null = the store does not use Brake Plus.';
