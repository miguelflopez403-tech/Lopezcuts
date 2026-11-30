-- Special days: hours for one date that replace the usual weekly hours.
-- Made for trips home (winter break in Virginia), but works for any one-off day.
-- A special day can be in another time zone and town: clients then see times in that
-- zone, the emails say that town, and the morning text uses that day's address.
-- Safe to run more than once. Nothing here removes or changes existing bookings or hours.

create table if not exists public.special_hours (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff (id) on delete cascade,
  day         date not null,
  start_time  time not null,
  end_time    time not null,
  timezone    text not null default 'America/Denver',
  place       text not null default '',   -- public, e.g. "Herndon, VA"
  address     text not null default '',   -- private: only used in the morning text
  created_at  timestamptz not null default now(),
  check (end_time > start_time),
  check (timezone in ('America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Chicago', 'America/New_York')),
  check (length(place) <= 80 and length(address) <= 200)
);
-- which services clients can book that day (empty = any service)
alter table public.special_hours add column if not exists service_ids uuid[];
-- a service that can only be booked on a special day that lists it (Hometown Haircut)
alter table public.services add column if not exists special_days_only boolean not null default false;
create index if not exists special_hours_staff_day_idx on public.special_hours (staff_id, day);
alter table public.special_hours enable row level security;
revoke all on public.special_hours from anon;
grant select, insert, update, delete on public.special_hours to authenticated;
drop policy if exists special_read on public.special_hours;
create policy special_read on public.special_hours for select using (public.is_staff());
drop policy if exists special_write on public.special_hours;
create policy special_write on public.special_hours for all
  using (public.is_admin() or (public.is_staff() and staff_id = public.my_staff_id()))
  with check (public.is_admin() or (public.is_staff() and staff_id = public.my_staff_id()));

-- The time zone an appointment happens in: the special day's zone, else the shop's.
create or replace function public.local_tz(p_staff_id uuid, p_at timestamptz)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select sh.timezone from public.special_hours sh
      where sh.staff_id = p_staff_id and sh.day = (p_at at time zone s.timezone)::date
      order by sh.start_time limit 1),
    s.timezone)
  from public.settings s where s.id = 1;
$$;

create or replace function public.tz_short(p_tz text)
returns text language sql immutable as $$
  select case p_tz when 'America/New_York' then 'ET' when 'America/Chicago' then 'CT'
                   when 'America/Denver' then 'MT' when 'America/Phoenix' then 'MST'
                   when 'America/Los_Angeles' then 'PT' else '' end;
$$;

-- Public list of special days (no addresses), so the site can show the right zone, town and services.
drop function if exists public.get_special_days(date, int);
create or replace function public.get_special_days(p_from date, p_days int default 93)
returns table (day date, timezone text, place text, opens time, closes time, service_ids uuid[])
language sql stable security definer set search_path = public as $$
  select sh.day, min(sh.timezone), min(sh.place), min(sh.start_time), max(sh.end_time),
         case when bool_or(sh.service_ids is null or cardinality(sh.service_ids) = 0) then null
              else array(select distinct u from public.special_hours z, unnest(z.service_ids) u where z.day = sh.day) end
  from public.special_hours sh join public.staff st on st.id = sh.staff_id and st.active and st.accepts_online
  where sh.day between p_from and p_from + least(greatest(p_days, 1), 200)
  group by sh.day
  order by sh.day;
$$;

-- Can a client book this service at this time? A special day that lists services allows only
-- those; a "special days only" service needs a special day that lists it.
create or replace function public.special_day_allows(p_staff_id uuid, p_service_id uuid, p_at timestamptz)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_day date; v_has boolean; v_ok boolean;
begin
  select (p_at at time zone timezone)::date into v_day from public.settings where id = 1;
  select count(*) > 0, coalesce(bool_or(sh.service_ids is null or cardinality(sh.service_ids) = 0 or p_service_id = any (sh.service_ids)), false)
    into v_has, v_ok
    from public.special_hours sh where sh.staff_id = p_staff_id and sh.day = v_day;
  if v_has then
    -- a "special days only" service still needs to be listed by name
    if coalesce((select special_days_only from public.services where id = p_service_id), false) then
      return exists (select 1 from public.special_hours sh where sh.staff_id = p_staff_id and sh.day = v_day and p_service_id = any (coalesce(sh.service_ids, '{}')));
    end if;
    return v_ok;
  end if;
  return not coalesce((select special_days_only from public.services where id = p_service_id), false);
end $$;

-- Online bookings and client reschedules are checked against it (Miguel can still book anything from the dashboard).
create or replace function public.check_special_day() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'online' and not public.is_staff() and new.status in ('booked', 'confirmed')
     and not public.special_day_allows(new.staff_id, new.service_id, new.starts_at) then
    if exists (select 1 from public.special_hours sh, public.settings s
               where s.id = 1 and sh.staff_id = new.staff_id and sh.day = (new.starts_at at time zone s.timezone)::date) then
      raise exception 'That day is only for %. Pick another day for this service.',
        coalesce((select string_agg(v.name, ' or ') from public.services v
                  where v.id in (select unnest(sh.service_ids) from public.special_hours sh, public.settings s
                                 where s.id = 1 and sh.staff_id = new.staff_id and sh.day = (new.starts_at at time zone s.timezone)::date)), 'some services');
    end if;
    raise exception 'That service can only be booked on the days Miguel is back home. Pick one of those days.';
  end if;
  return new;
end $$;
drop trigger if exists appointments_special_day on public.appointments;
create trigger appointments_special_day before insert or update of starts_at, service_id on public.appointments
  for each row execute function public.check_special_day();
grant execute on function public.get_special_days(date, int) to anon, authenticated;

-- Open start times for one barber on one day. Same as before, except a day with
-- special hours uses those (in that day's time zone) instead of the weekly hours.
create or replace function public.get_available_slots(p_staff_id uuid, p_day date, p_duration int default 40)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  s      public.settings%rowtype;
  dur    interval;
  buf    interval;
  mingap interval;
  d0     timestamptz;
  d1     timestamptz;
begin
  select * into s from public.settings where id = 1;
  if not found or not s.booking_open then return; end if;
  if not exists (select 1 from public.staff where id = p_staff_id and active and accepts_online) then return; end if;
  dur := make_interval(mins => greatest(coalesce(p_duration, 40), 5));
  buf := make_interval(mins => s.buffer_min);
  select make_interval(mins => greatest(coalesce(min(duration_min), 40), 5)) into mingap
    from public.services where active and bookable and not is_addon and duration_min > 0;
  -- widened by a few hours so a day in another time zone is fully covered
  d0 := (p_day::timestamp at time zone s.timezone) - interval '4 hours';
  d1 := ((p_day + 1)::timestamp at time zone s.timezone) + interval '4 hours';

  return query
  with sp as (
    select x.start_time, x.end_time, x.timezone from public.special_hours x
    where x.staff_id = p_staff_id and x.day = p_day
  ), wh as (
    select (p_day + x.start_time) at time zone x.timezone as ws,
           (p_day + x.end_time)   at time zone x.timezone as we
    from sp x
    union all
    select (p_day + w.start_time) at time zone s.timezone,
           (p_day + w.end_time)   at time zone s.timezone
    from public.working_hours w
    where w.staff_id = p_staff_id and w.weekday = extract(dow from p_day)::int
      and not exists (select 1 from sp)
  ), busy as (
    select a.starts_at - buf as bs, a.ends_at + buf as be from public.appointments a
    where a.staff_id = p_staff_id and a.status in ('booked', 'confirmed')
      and a.starts_at < d1 + interval '1 hour' and a.ends_at > d0 - interval '1 hour'
    union all
    select o.starts_at, o.ends_at from public.time_off o
    where o.staff_id = p_staff_id and o.starts_at < d1 and o.ends_at > d0
  ), cand as (
    select g.t, wh.ws, wh.we from wh
    cross join lateral generate_series(wh.ws, wh.we - dur, make_interval(mins => s.slot_interval_min)) g(t)
    union
    -- the last time that ends right at closing (matters when the hours aren't a multiple of the slot length)
    select wh.we - dur, wh.ws, wh.we from wh where wh.we - dur >= wh.ws
    union
    select b.be, wh.ws, wh.we from wh join busy b on s.avoid_gaps and b.be >= wh.ws and b.be + dur <= wh.we
    union
    select b.bs - dur, wh.ws, wh.we from wh join busy b on s.avoid_gaps and b.bs - dur >= wh.ws and b.bs <= wh.we
  ), ok as (
    select c.t, c.ws, c.we from cand c
    where c.t >= now() + make_interval(mins => s.min_notice_min)
      and c.t <= now() + make_interval(days => s.booking_window_days)
      and not exists (select 1 from busy b where tstzrange(b.bs, b.be) && tstzrange(c.t, c.t + dur))
  )
  , gaps as (
    select ok.t,
      ok.t - greatest(ok.ws, coalesce((select max(b.be) from busy b where b.be <= ok.t), ok.ws)) as before_gap,
      least(ok.we, coalesce((select min(b.bs) from busy b where b.bs >= ok.t + dur), ok.we)) - (ok.t + dur) as after_gap
    from ok
  )
  -- keep a time if it sits right against a booking/opening/closing on one side,
  -- or if neither side leaves a gap too short to fill
  select distinct g.t from gaps g
  where not s.avoid_gaps
     or g.before_gap = interval '0' or g.after_gap = interval '0'
     or (g.before_gap >= mingap and g.after_gap >= mingap)
  order by 1;
end $$;

-- Same for the dashboard (ignores notice/window limits).
create or replace function public.get_available_slots_staff(p_staff_id uuid, p_day date, p_duration int default 40)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare s public.settings%rowtype; dur interval; buf interval;
begin
  if not public.is_staff() then return; end if;
  select * into s from public.settings where id = 1;
  dur := make_interval(mins => greatest(coalesce(p_duration, 40), 5));
  buf := make_interval(mins => s.buffer_min);
  return query
  with sp as (
    select x.start_time, x.end_time, x.timezone from public.special_hours x
    where x.staff_id = p_staff_id and x.day = p_day
  ), wh as (
    select x.start_time, x.end_time, x.timezone as tz from sp x
    union all
    select w.start_time, w.end_time, s.timezone from public.working_hours w
    where w.staff_id = p_staff_id and w.weekday = extract(dow from p_day)::int
      and not exists (select 1 from sp)
  )
  select g.t
  from wh
  cross join lateral generate_series(
      (p_day + wh.start_time) at time zone wh.tz,
      ((p_day + wh.end_time) at time zone wh.tz) - dur,
      make_interval(mins => s.slot_interval_min)) as g(t)
  where g.t >= now() - interval '15 minutes'
    and not exists (select 1 from public.appointments a
      where a.staff_id = p_staff_id and a.status in ('booked', 'confirmed')
        and tstzrange(a.starts_at - buf, a.ends_at + buf) && tstzrange(g.t, g.t + dur))
    and not exists (select 1 from public.time_off o
      where o.staff_id = p_staff_id and tstzrange(o.starts_at, o.ends_at) && tstzrange(g.t, g.t + dur))
  order by 1;
end $$;

-- Texts: show the time in the zone the cut happens in (adds "ET" on a Virginia day).
create or replace function public.sms_body(p_kind text, p_appt uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  s public.settings%rowtype; a public.appointments%rowtype; c public.clients%rowtype;
  v_first text; v_when text; v_stop text; v_svc text; v_link text; v_site text; v_visits int; v_friend text; v_credit text;
begin
  select * into s from public.settings where id = 1;
  select * into a from public.appointments where id = p_appt;
  select * into c from public.clients where id = a.client_id;
  v_first := split_part(trim(c.full_name), ' ', 1);
  v_when := to_char(a.starts_at at time zone public.local_tz(a.staff_id, a.starts_at), 'FMDay, FMMon FMDD "at" FMHH12:MI AM')
            || case when public.local_tz(a.staff_id, a.starts_at) <> s.timezone then ' ' || public.tz_short(public.local_tz(a.staff_id, a.starts_at)) else '' end;
  v_svc := coalesce((select name from public.services where id = a.service_id), 'haircut');
  v_site := rtrim(s.site_url, '/');
  v_link := v_site || '/#manage-' || a.manage_token;
  v_stop := case when s.text_mode = 'auto' then E'\nReply STOP to opt out.' else '' end;
  if p_kind = 'booked' then
    return format(E'Hi %s! Your booking with %s went through: %s (%s).\nMiguel will text you the day of your appointment.\nNeed to change it? %s%s',
                  v_first, s.business_name, v_when, v_svc, v_link, v_stop);
  elsif p_kind = 'rescheduled' then
    return format(E'Hi %s, Miguel moved your %s appointment to %s.\nIf that time doesn''t work, change it here: %s or text %s.',
                  v_first, s.business_name, v_when, v_link, s.phone);
  elsif p_kind = 'cancelled' then
    return format(E'Hi %s, sorry! Miguel had to cancel your %s appointment on %s.%s\nBook a new time here: %s',
                  v_first, s.business_name, v_when,
                  case when coalesce(a.cancel_reason, '') <> '' then E'\nNote: ' || a.cancel_reason else '' end, v_site);
  else
    v_visits := c.prior_visits + (select count(*) from public.appointments where client_id = c.id and status = 'completed');
    v_credit := rtrim(rtrim(s.referral_credit::text, '0'), '.');
    v_friend := case when c.ref_code is null then format(E'\nSend your friends my way: %s', v_site)
                     when s.referral_credit > 0 then format(E'\nBring a friend: %s/?ref=%s (you get $%s off when they come in)', v_site, c.ref_code, v_credit)
                     else format(E'\nBring a friend: %s/?ref=%s', v_site, c.ref_code) end;
    if a.new_client or v_visits <= 1 then
      return format(E'Thanks for coming in, %s! Hope you love the cut.\nYour cut and one-tap rebook: %s\nMost cuts look best rebooked in 3 to 4 weeks. A quick review on that link helps me a lot.%s\n- Miguel%s',
                    v_first, v_link, v_friend, v_stop);
    end if;
    return format(E'Thanks again, %s! Rebook the same cut in one tap: %s\nEnjoyed it? A quick review on that link means a lot.%s\n- Miguel%s',
                  v_first, v_link, v_friend, v_stop);
  end if;
end $$;


select 'special days ready' as status,
       to_regclass('public.special_hours') is not null as table_ok,
       (select count(*) from pg_proc where proname in ('local_tz', 'tz_short', 'get_special_days')) as new_functions;
