-- =====================================================================
--  SKIP THE LINE (also at the end of schema.sql)
-- =====================================================================
-- A $40 cut with no time picker. The client picks it, says the day they need the cut by
-- (plus times that work, if they want), and Miguel gets a phone alert and an email right away.
-- He then finds them a time from Heads up in the owner app, and the normal
-- "You're booked" email and the 24 hour reminder take over from there.
-- Safe to run more than once. Nothing here changes existing bookings.

-- 1. A service can be "on request": clients send a request instead of picking a time.
alter table public.services add column if not exists on_request boolean not null default false;

-- 2. The requests.
create table if not exists public.rush_requests (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients (id) on delete cascade,
  service_id      uuid references public.services (id) on delete set null,
  addon_ids       uuid[] not null default '{}',
  price           numeric(10,2) not null default 0,
  need_by         date,                         -- the day they need the cut by (required on the site)
  note            text not null default '',     -- times that work for them, style, anything else
  contact_email   text,                         -- the email typed for this request
  status          text not null default 'open' check (status in ('open', 'scheduled', 'closed')),
  appointment_id  uuid references public.appointments (id) on delete set null,
  ip              text not null default '',
  created_at      timestamptz not null default now(),
  notified_at     timestamptz,                  -- phone alert + emails went out
  handled_at      timestamptz,
  check (length(note) <= 600)
);
alter table public.rush_requests add column if not exists need_by date;
create index if not exists rush_requests_open_idx on public.rush_requests (status, created_at desc);
create index if not exists rush_requests_client_idx on public.rush_requests (client_id);
alter table public.rush_requests enable row level security;
revoke all on public.rush_requests from anon, authenticated;
grant select, update on public.rush_requests to authenticated;
-- only the owner and managers see and handle them (requests go to Miguel)
drop policy if exists rush_read on public.rush_requests;
create policy rush_read on public.rush_requests for select using (public.is_admin());
drop policy if exists rush_update on public.rush_requests;
create policy rush_update on public.rush_requests for update using (public.is_admin()) with check (public.is_admin());
do $$ begin
  alter publication supabase_realtime add table public.rush_requests;
exception when others then null; end $$;

-- 3. Online bookings can't pick a time for an on-request service (it has no time picker).
create or replace function public.check_on_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'online' and not public.is_staff()
     and coalesce((select on_request from public.services where id = new.service_id), false) then
    raise exception 'Skip the Line doesn''t need a time. Send it as a request and Miguel will reach out.';
  end if;
  return new;
end $$;
drop trigger if exists appointments_on_request on public.appointments;
create trigger appointments_on_request before insert or update of service_id on public.appointments
  for each row execute function public.check_on_request();

-- 4. The client sends a request (same checks as booking: paused, blocked numbers,
--    the max active bookings limit, plus one open request at a time and 3 per internet address a day).
create or replace function public.request_rush(
  p_name text, p_phone text, p_email text, p_service_id uuid, p_addon_ids uuid[], p_need_by date, p_note text default '')
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  s          public.settings%rowtype;
  svc        public.services%rowtype;
  v_ip       text := public.client_ip();
  v_phone    text := public.norm_phone(p_phone);
  v_email    text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_name     text := btrim(coalesce(p_name, ''));
  v_note     text := btrim(coalesce(p_note, ''));
  v_client   public.clients%rowtype;
  v_addons   uuid[];
  v_add_names text[];
  v_add_price numeric := 0;
  v_active   int;
  v_price    numeric;
  v_req      public.rush_requests%rowtype;
  v_args     text[];
  v_today    date;
begin
  select * into s from public.settings where id = 1;
  v_today := (now() at time zone s.timezone)::date;
  if not s.booking_open then raise exception 'Online booking is paused right now. Please DM @lopezcuts.dmv on Instagram to book.'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'Please enter your full name.'; end if;
  if v_phone is null then raise exception 'Please enter a valid phone number.'; end if;
  if v_email is null then raise exception 'Please enter your email so we can send your confirmation.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then raise exception 'That email address doesn''t look right.'; end if;
  if p_need_by is null then raise exception 'Pick the day you need your cut by.'; end if;
  if p_need_by < v_today then raise exception 'That day already passed. Pick the day you need your cut by.'; end if;
  if p_need_by > v_today + s.booking_window_days then raise exception 'Pick a day in the next % days, or book a regular time instead.', s.booking_window_days; end if;
  if length(v_note) > 500 then raise exception 'Please keep your note under 500 characters.'; end if;

  select * into svc from public.services where id = p_service_id and active and bookable and not is_addon and on_request;
  if not found then raise exception 'Please choose a service.'; end if;

  select coalesce(array_agg(id order by sort), '{}'), coalesce(array_agg(name order by sort), '{}'), coalesce(sum(price), 0)
    into v_addons, v_add_names, v_add_price
  from public.services where id = any (coalesce(p_addon_ids, '{}')) and active and is_addon;

  if v_ip <> '' and (select count(*) from public.rush_requests where ip = v_ip and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Miguel already got a few requests from you today. He''ll be in touch soon, or DM @lopezcuts.dmv on Instagram.';
  end if;

  select * into v_client from public.clients where phone = v_phone for update;
  if not found then
    insert into public.clients (full_name, phone, email, source, created_by)
    values (v_name, v_phone, v_email, 'online', null) returning * into v_client;
  else
    if v_client.blocked then raise exception 'Online booking isn''t available for this number. Please DM @lopezcuts.dmv on Instagram to book.'; end if;
    if v_client.email is null then update public.clients set email = v_email where id = v_client.id; end if;
  end if;

  if exists (select 1 from public.rush_requests where client_id = v_client.id and status = 'open') then
    raise exception 'You already asked to skip the line. Miguel got it and will reach out soon.';
  end if;
  select count(*) into v_active from public.appointments
  where client_id = v_client.id and status in ('booked', 'confirmed') and starts_at > now();
  if v_active >= s.max_active_bookings then
    raise exception 'You already have % upcoming bookings. DM @lopezcuts.dmv on Instagram if you need another.', v_active;
  end if;

  v_price := svc.price + v_add_price;
  insert into public.rush_requests (client_id, service_id, addon_ids, price, need_by, note, contact_email, ip)
  values (v_client.id, svc.id, v_addons, v_price, p_need_by, v_note, v_email, v_ip)
  returning * into v_req;

  -- wake the notify-owner function (same address and key as the appointments webhook).
  -- If it can't be reached, the request still shows under Heads up in the owner app.
  begin
    select string_to_array(encode(t.tgargs, 'escape'), '\000') into v_args
      from pg_trigger t
     where t.tgrelid = 'public.appointments'::regclass and not t.tgisinternal
       and encode(t.tgargs, 'escape') like '%/functions/v1/notify-owner%'
     limit 1;
    if v_args is not null then
      perform net.http_post(url := v_args[1], headers := v_args[3]::jsonb, body := '{"cron":"rush"}'::jsonb);
    end if;
  exception when others then null;
  end;

  return json_build_object('id', v_req.id, 'price', v_price, 'need_by', p_need_by, 'service', svc.name, 'addons', v_add_names,
                           'first_name', split_part(v_name, ' ', 1), 'status', 'open');
end $$;
revoke execute on function public.request_rush(text, text, text, uuid, uuid[], date, text) from public;
grant execute on function public.request_rush(text, text, text, uuid, uuid[], date, text) to anon, authenticated;

-- 5. Called by the notify-owner function: hands out each fresh request once.
create or replace function public.claim_rush_alerts()
returns setof uuid
language sql security definer set search_path = public as $$
  update rush_requests set notified_at = now()
   where notified_at is null and created_at > now() - interval '15 minutes'
  returning id;
$$;
revoke all on function public.claim_rush_alerts() from public, anon, authenticated;
grant execute on function public.claim_rush_alerts() to service_role;

-- 6. Miguel picks a time: books it like any dashboard booking (so the "You're booked" email,
--    the reminder and the day-of text all work as usual) and links it to the request.
create or replace function public.schedule_rush(
  p_id uuid, p_staff_id uuid, p_starts_at timestamptz, p_price numeric default null, p_force boolean default false)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare r public.rush_requests%rowtype; v_appt uuid;
begin
  if not public.is_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into r from public.rush_requests where id = p_id for update;
  if not found then raise exception 'That request is gone.'; end if;
  if r.status <> 'open' then raise exception 'That request was already handled.'; end if;
  v_appt := public.staff_book(r.client_id, null, null, null, r.service_id, r.addon_ids, p_staff_id, p_starts_at,
                              coalesce(p_price, r.price), '', p_force, 'manual');
  update public.appointments
     set contact_email = r.contact_email,
         client_message = btrim(case when r.need_by is not null then 'Skip the Line, needs it by ' || to_char(r.need_by, 'FMDay, FMMon FMDD') || '. ' else '' end || r.note)
   where id = v_appt;
  update public.rush_requests set status = 'scheduled', appointment_id = v_appt, handled_at = now() where id = r.id;
  return v_appt;
end $$;
revoke execute on function public.schedule_rush(uuid, uuid, timestamptz, numeric, boolean) from public, anon;
grant execute on function public.schedule_rush(uuid, uuid, timestamptz, numeric, boolean) to authenticated;

-- 7. The service itself (only added once; edit it any time in Settings > Services).
--    Hometown Haircut moves down one spot so Skip the Line sits right under the regular cuts.
update public.services set sort = 3 where name = 'Hometown Haircut' and sort = 2
  and not exists (select 1 from public.services where on_request);
insert into public.services (name, description, is_addon, duration_min, price, new_client_price, first_visit_only, bookable, active, sort, on_request)
select 'Skip the Line',
       'Need a cut fast? Skip picking a time. Leave a note with when you need it by, and I''ll reach out to lock in your time ASAP. Usually within 24 hours (72 max), sometimes the same day.',
       false, 40, 40, null, false, true, true, 2, true
where not exists (select 1 from public.services where on_request)
  and exists (select 1 from public.services);   -- a brand-new database gets it from seed.sql instead

select 'skip the line ready' as status,
       to_regclass('public.rush_requests') is not null as table_ok,
       (select count(*) from public.services where on_request and active) as skip_services,
       (select count(*) from pg_proc where proname in ('request_rush', 'claim_rush_alerts', 'schedule_rush', 'check_on_request')) as functions;
