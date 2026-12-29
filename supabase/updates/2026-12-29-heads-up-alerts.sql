-- Heads up alerts (Miguel, 2026-12-29): a phone notification for every Heads up category.
-- Skip the Line, new bookings, moves and cancels already send one. This adds the other four:
--   Reviews to approve        the moment a client leaves one
--   Past bookings still open  one hour after a cut ended and is not checked out
--   Clients due for a cut     the day a client first shows up as overdue
--   Birthdays this week       the day a birthday first shows up (7 days ahead)
-- Each item sends once. The last three only send between 9 AM and 9 PM shop time.
-- Phone only, no email, owner and manager devices only. Nothing is sent to clients.
begin;

-- The per-device switch (Settings > Notifications).
alter table public.push_subscriptions add column if not exists notify_heads boolean not null default true;
grant update (notify_bookings, notify_cancels, notify_manual, notify_confirms, notify_heads, device) on public.push_subscriptions to authenticated;

-- One row per alert already sent, so nothing is sent twice.
create table if not exists public.heads_alerts (
  key     text primary key,
  sent_at timestamptz not null default now()
);
alter table public.heads_alerts enable row level security;
revoke all on public.heads_alerts from anon, authenticated;

-- What would show up new in Heads up right now and has not been sent yet.
create or replace function public.due_heads_alerts(p_any_hour boolean default false)
returns table (key text, kind text, name text, detail text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz    text := coalesce((select s.timezone from settings s where s.id = 1), 'America/Denver');
  v_today date := (now() at time zone v_tz)::date;
  v_hour  int  := extract(hour from now() at time zone v_tz);
  v_day   boolean := p_any_hour or (v_hour >= 9 and v_hour < 21);
begin
  -- Reviews to approve
  return query
    select 'review:' || r.id, 'review', coalesce(nullif(r.display_name, ''), 'A client'), r.rating::text
      from reviews r
     where r.status = 'pending' and r.created_at > now() - interval '7 days'
       and not exists (select 1 from heads_alerts h where h.key = 'review:' || r.id);
  if not v_day then return; end if;

  -- Past bookings still open
  return query
    select 'stale:' || a.id, 'stale', coalesce(c.full_name, 'A client'),
           trim(to_char(a.starts_at at time zone v_tz, 'Dy Mon FMDD')) || ' at ' || trim(to_char(a.starts_at at time zone v_tz, 'FMHH12:MI AM'))
      from appointments a left join clients c on c.id = a.client_id
     where a.status in ('booked', 'confirmed')
       and a.ends_at < now() - interval '1 hour' and a.ends_at > now() - interval '14 days'
       and not exists (select 1 from heads_alerts h where h.key = 'stale:' || a.id)
     order by a.starts_at;

  -- Clients due for a cut: same rule as the owner app (2 or more past cuts, more than
  -- 5 days past their usual gap, nothing on the books).
  return query
    with v as (
      select a.client_id, count(*) as n, min(a.starts_at) as first_at, max(a.starts_at) as last_at
        from appointments a where a.status = 'completed' and a.client_id is not null
       group by a.client_id having count(*) >= 2
    ), d as (
      select v.client_id, v.last_at, (v.last_at - v.first_at) / (v.n - 1) as gap from v
    )
    select 'due:' || d.client_id || ':' || (d.last_at at time zone v_tz)::date, 'due', c.full_name,
           round(extract(epoch from d.gap) / 86400)::text
      from d join clients c on c.id = d.client_id
     where not c.blocked
       and d.last_at + d.gap < now() - interval '5 days' and d.last_at + d.gap > now() - interval '60 days'
       and not exists (select 1 from appointments n where n.client_id = d.client_id and n.status in ('booked', 'confirmed') and n.starts_at > now())
       and not exists (select 1 from heads_alerts h where h.key = 'due:' || d.client_id || ':' || (d.last_at at time zone v_tz)::date)
     order by d.last_at + d.gap;

  -- Birthdays this week
  return query
    select 'bday:' || c.id || ':' || extract(year from g.day)::int, 'bday', c.full_name,
           case when g.day = v_today then 'today' else trim(to_char(g.day, 'Day')) end
      from clients c
      join generate_series(v_today::timestamp, v_today + 6, interval '1 day') as g(day)
        on to_char(g.day, 'MM-DD') = to_char(c.birthday, 'MM-DD')
     where c.birthday is not null and not c.blocked
       and not exists (select 1 from heads_alerts h where h.key = 'bday:' || c.id || ':' || extract(year from g.day)::int)
     order by g.day;
end $$;

-- Called by the heads-alerts function: hands out each new item once.
create or replace function public.claim_heads_alerts()
returns table (key text, kind text, name text, detail text)
language sql security definer set search_path = public as $$
  with d as materialized (select * from due_heads_alerts()),
       ins as (insert into heads_alerts (key) select d.key from d on conflict do nothing returning heads_alerts.key)
  select d.key, d.kind, d.name, d.detail from d join ins on ins.key = d.key;
$$;

-- Called every hour, and the moment a review comes in: wakes the heads-alerts function
-- only when there is something new. It reuses the address and key of the notify-owner
-- webhook that already exists on appointments.
create or replace function public.send_heads_alerts()
returns text
language plpgsql security definer set search_path = public as $$
declare v_args text[];
begin
  if not exists (select 1 from due_heads_alerts()) then return 'nothing new'; end if;
  select string_to_array(encode(t.tgargs, 'escape'), '\000') into v_args
    from pg_trigger t
   where t.tgrelid = 'public.appointments'::regclass and not t.tgisinternal
     and encode(t.tgargs, 'escape') like '%/functions/v1/notify-owner%'
   limit 1;
  if v_args is null then return 'notify-owner webhook not found'; end if;
  perform net.http_post(url := replace(v_args[1], '/functions/v1/notify-owner', '/functions/v1/heads-alerts'), headers := v_args[3]::jsonb, body := '{"cron":"heads"}'::jsonb);
  return 'called';
end $$;

-- A new review never fails because the alert could not be sent.
create or replace function public.reviews_heads_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin perform public.send_heads_alerts(); exception when others then null; end;
  return null;
end $$;
drop trigger if exists reviews_heads_alert on public.reviews;
create trigger reviews_heads_alert after insert on public.reviews
  for each row when (new.status = 'pending') execute function public.reviews_heads_alert();

revoke all on function public.due_heads_alerts(boolean) from public, anon, authenticated;
revoke all on function public.claim_heads_alerts()  from public, anon, authenticated;
revoke all on function public.send_heads_alerts()   from public, anon, authenticated;
revoke all on function public.reviews_heads_alert() from public, anon, authenticated;
grant execute on function public.claim_heads_alerts() to service_role;

-- Items already sitting in Heads up today are marked as sent, so turning this on
-- does not set off a burst of old alerts. Only new items notify from here on.
insert into public.heads_alerts (key)
select d.key from public.due_heads_alerts(true) d
union
select 'review:' || r.id from public.reviews r where r.status = 'pending'
on conflict do nothing;
commit;

-- The hourly check.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('lopezcuts-heads-alerts') where exists (select 1 from cron.job where jobname = 'lopezcuts-heads-alerts');
  perform cron.schedule('lopezcuts-heads-alerts', '12 * * * *', 'select public.send_heads_alerts()');
exception when others then
  raise notice 'Could not set the hourly schedule: %', sqlerrm;
end $$;

-- Check: should return ready = true.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'push_subscriptions' and column_name = 'notify_heads')
   and exists (select 1 from pg_trigger where tgname = 'reviews_heads_alert')
   and exists (select 1 from cron.job where jobname = 'lopezcuts-heads-alerts') as ready;
