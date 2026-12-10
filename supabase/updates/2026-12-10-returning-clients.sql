-- Returning clients book with just their first and last name (2026-12-10).
-- When no number or email is typed, book_appointment and request_rush match the one client on Miguel's list with that
-- name and use the number and email already on file (number + first name also works). Nothing private is sent back to the browser. New clients still give an email.
-- Safe to run more than once.

create or replace function public.book_appointment(
  p_name text, p_phone text, p_email text, p_service_id uuid, p_addon_ids uuid[],
  p_staff_id uuid, p_starts_at timestamptz, p_note text default '')
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  s          public.settings%rowtype;
  svc        public.services%rowtype;
  v_phone    text := public.norm_phone(p_phone);
  v_email    text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_name     text := btrim(coalesce(p_name, ''));
  v_key      text;
  v_n        int;
  v_client   public.clients%rowtype;
  v_addons   uuid[];
  v_add_names text[];
  v_add_price numeric := 0;
  v_add_dur  int := 0;
  v_dur      int;
  v_new      boolean;
  v_price    numeric;
  v_active   int;
  v_appt     public.appointments%rowtype;
begin
  select * into s from public.settings where id = 1;
  if not s.booking_open then raise exception 'Online booking is paused right now. Please DM @lopezcuts.dmv on Instagram to book.'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'Please enter your full name.'; end if;
  if v_phone is null then
    -- Returning client with just a first and last name: recognized when exactly one client on the list has that name.
    -- Anything else (no match, two clients with the same name, only one word) asks for the full details instead.
    v_key := lower(btrim(regexp_replace(regexp_replace(v_name, '[^[:alpha:][:space:]]', '', 'g'), '[[:space:]]+', ' ', 'g')));
    if nullif(btrim(coalesce(p_phone, '')), '') is not null or v_email is not null then raise exception 'Please enter a valid phone number.'; end if;
    if position(' ' in v_key) = 0 then raise exception 'Please enter your email so we can send your confirmation.'; end if;
    select count(*), min(c.phone) into v_n, v_phone from public.clients c
     where lower(btrim(regexp_replace(regexp_replace(c.full_name, '[^[:alpha:][:space:]]', '', 'g'), '[[:space:]]+', ' ', 'g'))) = v_key;
    if v_n <> 1 or v_phone is null then raise exception 'Please enter your email so we can send your confirmation.'; end if;
  end if;
  -- No email typed is allowed only for a returning client (matched by name above, or below by number + first name).
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200) then raise exception 'That email address doesn''t look right.'; end if;
  if length(coalesce(p_note, '')) > 500 then raise exception 'Please keep your note under 500 characters.'; end if;

  select * into svc from public.services where id = p_service_id and active and bookable and not is_addon;
  if not found then raise exception 'Please choose a service.'; end if;

  select coalesce(array_agg(id order by sort), '{}'), coalesce(array_agg(name order by sort), '{}'),
         coalesce(sum(price), 0), coalesce(sum(duration_min), 0)
    into v_addons, v_add_names, v_add_price, v_add_dur
  from public.services where id = any (coalesce(p_addon_ids, '{}')) and active and is_addon;

  v_dur := svc.duration_min + v_add_dur;

  if not exists (
    select 1 from public.get_available_slots(p_staff_id, (p_starts_at at time zone s.timezone)::date, v_dur) t
    where t = p_starts_at) then
    raise exception 'Sorry, that time was just taken. Please pick another one.';
  end if;

  select * into v_client from public.clients where phone = v_phone for update;
  if not found then
    if v_email is null then raise exception 'Please enter your email so we can send your confirmation.'; end if;
    insert into public.clients (full_name, phone, email, source, created_by)
    values (v_name, v_phone, v_email, 'online', null) returning * into v_client;
  else
    if v_client.blocked then raise exception 'Online booking isn''t available for this number. Please DM @lopezcuts.dmv on Instagram to book.'; end if;
    if v_email is null then
      -- Returning client on a new phone or browser: number + first name is enough. The email on file is used
      -- for the confirmation and is never sent back to the browser.
      if coalesce(v_client.email, '') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
         and lower(regexp_replace(split_part(btrim(v_client.full_name), ' ', 1), '[^[:alpha:]]', '', 'g'))
           = lower(regexp_replace(split_part(v_name, ' ', 1), '[^[:alpha:]]', '', 'g'))
         and length(regexp_replace(split_part(v_name, ' ', 1), '[^[:alpha:]]', '', 'g')) >= 1 then
        v_email := lower(btrim(v_client.email));
      else
        raise exception 'Please enter your email so we can send your confirmation.';
      end if;
    elsif v_client.email is null then
      update public.clients set email = v_email where id = v_client.id;
    end if;
  end if;

  select count(*) into v_active from public.appointments
  where client_id = v_client.id and status in ('booked', 'confirmed') and starts_at > now();
  if v_active >= s.max_active_bookings then
    raise exception 'You already have % upcoming bookings. DM @lopezcuts.dmv on Instagram if you need another.', v_active;
  end if;

  v_new := v_client.prior_visits = 0
           and not exists (select 1 from public.appointments where client_id = v_client.id and status = 'completed');
  if svc.first_visit_only and not v_new then
    raise exception 'Welcome back! That option is for first visits. Please pick the returning client haircut.';
  end if;
  v_price := case when v_new and svc.new_client_price is not null then svc.new_client_price else svc.price end + v_add_price;

  insert into public.appointments (client_id, staff_id, service_id, addon_ids, starts_at, ends_at,
                                   price, new_client, source, client_message, created_by, contact_email)
  values (v_client.id, p_staff_id, svc.id, v_addons, p_starts_at, p_starts_at + make_interval(mins => v_dur),
          v_price, v_new, 'online', coalesce(p_note, ''), null, v_email)
  returning * into v_appt;

  return json_build_object(
    'token', v_appt.manage_token, 'starts_at', v_appt.starts_at, 'ends_at', v_appt.ends_at,
    'price', v_price, 'new_client', v_new, 'service', svc.name, 'addons', v_add_names,
    'staff', (select display_name from public.staff where id = p_staff_id), 'status', v_appt.status);
exception
  when exclusion_violation then
    raise exception 'Sorry, that time was just taken. Please pick another one.';
end $$;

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
  v_key      text;
  v_n        int;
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
  if v_phone is null then
    -- Returning client with just a first and last name: recognized when exactly one client on the list has that name.
    -- Anything else (no match, two clients with the same name, only one word) asks for the full details instead.
    v_key := lower(btrim(regexp_replace(regexp_replace(v_name, '[^[:alpha:][:space:]]', '', 'g'), '[[:space:]]+', ' ', 'g')));
    if nullif(btrim(coalesce(p_phone, '')), '') is not null or v_email is not null then raise exception 'Please enter a valid phone number.'; end if;
    if position(' ' in v_key) = 0 then raise exception 'Please enter your email so we can send your confirmation.'; end if;
    select count(*), min(c.phone) into v_n, v_phone from public.clients c
     where lower(btrim(regexp_replace(regexp_replace(c.full_name, '[^[:alpha:][:space:]]', '', 'g'), '[[:space:]]+', ' ', 'g'))) = v_key;
    if v_n <> 1 or v_phone is null then raise exception 'Please enter your email so we can send your confirmation.'; end if;
  end if;
  -- No email typed is allowed only for a returning client (matched by name above, or below by number + first name).
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200) then raise exception 'That email address doesn''t look right.'; end if;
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
    if v_email is null then raise exception 'Please enter your email so we can send your confirmation.'; end if;
    insert into public.clients (full_name, phone, email, source, created_by)
    values (v_name, v_phone, v_email, 'online', null) returning * into v_client;
  else
    if v_client.blocked then raise exception 'Online booking isn''t available for this number. Please DM @lopezcuts.dmv on Instagram to book.'; end if;
    if v_email is null then
      -- Returning client on a new phone or browser: number + first name is enough. The email on file is used
      -- for the confirmation and is never sent back to the browser.
      if coalesce(v_client.email, '') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
         and lower(regexp_replace(split_part(btrim(v_client.full_name), ' ', 1), '[^[:alpha:]]', '', 'g'))
           = lower(regexp_replace(split_part(v_name, ' ', 1), '[^[:alpha:]]', '', 'g'))
         and length(regexp_replace(split_part(v_name, ' ', 1), '[^[:alpha:]]', '', 'g')) >= 1 then
        v_email := lower(btrim(v_client.email));
      else
        raise exception 'Please enter your email so we can send your confirmation.';
      end if;
    elsif v_client.email is null then
      update public.clients set email = v_email where id = v_client.id;
    end if;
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
