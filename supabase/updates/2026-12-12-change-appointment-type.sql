-- =====================================================================
--  CHANGE APPOINTMENT TYPE (2026-12-12)
--  Clients can switch the type of cut from their "My appointment" link
--  (for example Returning Client Haircut to Hometown Haircut), and the
--  day they pick has to be a day that type is allowed on. The owner's
--  Heads up "Moved or cancelled" list shows the switch.
--  Safe to run more than once. Paste the whole file in the SQL editor.
-- =====================================================================
alter table public.appointments add column if not exists type_changed_at timestamptz;  -- last type change
alter table public.appointments add column if not exists type_from       text;         -- the type's name before that change
alter table public.appointments add column if not exists type_by         text;         -- client or shop

-- Stamps time changes (as before) and now type changes too.
create or replace function public.appointments_track_moves()
returns trigger language plpgsql set search_path = public as $$
declare v_by text := case when coalesce(current_setting('lopezcuts.moved_by', true), '') = 'client' then 'client' else 'shop' end;
begin
  if old.status in ('booked', 'confirmed') and new.status in ('booked', 'confirmed') then
    if new.starts_at is distinct from old.starts_at then
      new.moved_at   := now();
      new.moved_from := old.starts_at;
      -- the client's link sets this flag; anything else is the shop
      new.moved_by   := v_by;
    end if;
    if new.service_id is distinct from old.service_id then
      new.type_changed_at := now();
      new.type_from       := (select name from public.services where id = old.service_id);
      new.type_by         := v_by;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.appointments_track_moves() from public, anon, authenticated;
drop trigger if exists appointments_track_moves on public.appointments;
create trigger appointments_track_moves before update of starts_at, service_id on public.appointments
  for each row execute function public.appointments_track_moves();

-- The client's booking link now also says which type it is, so the page can offer the others.
create or replace function public.get_booking(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'first_name', split_part(c.full_name, ' ', 1),
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status, 'price', a.price,
    'service', sv.name, 'staff', st.display_name,
    'staff_id', a.staff_id,
    'service_id', a.service_id,
    'first_visit', c.prior_visits = 0 and not exists (select 1 from public.appointments z where z.client_id = c.id and z.status = 'completed'),
    'can_change_type', a.status in ('booked', 'confirmed')
                  and a.starts_at > now() + make_interval(hours => s.cancel_cutoff_hours)
                  and sv.id is not null and not sv.on_request and not sv.is_addon,
    'duration_min', (extract(epoch from (a.ends_at - a.starts_at)) / 60)::int,
    'addons', (select coalesce(array_agg(x.name), '{}') from public.services x where x.id = any (a.addon_ids)),
    'can_cancel', a.status in ('booked', 'confirmed')
                  and a.starts_at > now() + make_interval(hours => s.cancel_cutoff_hours),
    'can_reschedule', a.status in ('booked', 'confirmed')
                  and a.starts_at > now() + make_interval(hours => s.cancel_cutoff_hours),
    'can_confirm', a.status = 'booked' and a.starts_at > now(),
    'can_review', a.status = 'completed' and a.completed_at > now() - interval '60 days'
                  and not exists (select 1 from public.reviews r where r.appointment_id = a.id),
    'reviewed', exists (select 1 from public.reviews r where r.appointment_id = a.id),
    'cut', (select json_build_object('date', x.starts_at, 'service', xs.name, 'service_id', x.service_id,
                                     'addon_ids', x.addon_ids, 'notes', x.cut_notes, 'photo', x.cut_photo_url)
              from public.appointments x left join public.services xs on xs.id = x.service_id
             where x.client_id = a.client_id and x.status = 'completed'
               and (x.cut_notes <> '' or x.cut_photo_url is not null)
             order by x.starts_at desc limit 1),
    'ref_code', c.ref_code,
    'friends', public.ref_stats(c.id))
  from public.appointments a
  join public.clients c on c.id = a.client_id
  join public.staff st on st.id = a.staff_id
  left join public.services sv on sv.id = a.service_id
  cross join public.settings s
  where a.manage_token = p_token and s.id = 1;
$$;
grant execute on function public.get_booking(uuid) to anon, authenticated;

-- Change the type of cut, the time, or both. Only works with the private booking link,
-- only for upcoming bookings, only into a time that is really open, and only on a day
-- the new type is allowed on (Hometown Haircut needs one of the hometown days).
create or replace function public.change_booking(p_token uuid, p_service_id uuid, p_starts_at timestamptz) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  a public.appointments%rowtype; s public.settings%rowtype;
  old_svc public.services%rowtype; svc public.services%rowtype;
  v_start timestamptz; v_dur int; v_old_dur int; v_new boolean; v_price numeric; v_add_dur int;
begin
  select * into s from public.settings where id = 1;
  select * into a from public.appointments where manage_token = p_token for update;
  if not found then raise exception 'We couldn''t find that booking.'; end if;
  if a.status not in ('booked', 'confirmed') then raise exception 'This booking can''t be changed anymore.'; end if;
  if a.starts_at <= now() + make_interval(hours => s.cancel_cutoff_hours) then
    raise exception 'It''s too close to your appointment to change it online. Please reply to Miguel''s text or DM @lopezcuts.dmv on Instagram.';
  end if;
  v_start := coalesce(p_starts_at, a.starts_at);
  v_old_dur := (extract(epoch from (a.ends_at - a.starts_at)) / 60)::int;
  v_dur := v_old_dur; v_price := a.price;

  if p_service_id is not null and p_service_id is distinct from a.service_id then
    select * into old_svc from public.services where id = a.service_id;
    if not found or old_svc.on_request or old_svc.is_addon then
      raise exception 'This booking''s type can''t be changed online. Please DM @lopezcuts.dmv on Instagram.';
    end if;
    select * into svc from public.services
     where id = p_service_id and active and bookable and not is_addon and not on_request;
    if not found then raise exception 'Please choose a service.'; end if;
    v_new := (select c.prior_visits = 0 from public.clients c where c.id = a.client_id)
             and not exists (select 1 from public.appointments z where z.client_id = a.client_id and z.status = 'completed');
    if svc.first_visit_only and not v_new then
      raise exception 'Welcome back! That option is for first visits. Please pick the returning client haircut.';
    end if;
    -- swap the old type's price for the new one; add-ons and anything else on the price stay
    v_price := greatest(a.price
      - (case when a.new_client and old_svc.new_client_price is not null then old_svc.new_client_price else old_svc.price end)
      + (case when v_new and svc.new_client_price is not null then svc.new_client_price else svc.price end), 0);
    select coalesce(sum(duration_min), 0) into v_add_dur from public.services where id = any (a.addon_ids);
    v_dur := svc.duration_min + v_add_dur;
  elsif v_start = a.starts_at then
    raise exception 'Please pick a different time.';
  else
    svc.id := a.service_id;
  end if;

  if not public.special_day_allows(a.staff_id, svc.id, v_start) then
    if coalesce((select special_days_only from public.services where id = svc.id), false) then
      raise exception 'That service can only be booked on the days Miguel is back home. Pick one of those days.';
    end if;
    raise exception 'That day is kept for another type of cut. Pick another day for this service.';
  end if;
  -- keeping the same time and length needs no open-time check (the booking already holds it)
  if (v_start <> a.starts_at or v_dur <> v_old_dur) and not exists (
    select 1 from public.get_available_slots(a.staff_id, (v_start at time zone s.timezone)::date, v_dur) t
    where t = v_start) then
    raise exception 'Sorry, that time was just taken. Please pick another one.';
  end if;

  -- tells the triggers the client did this (no "Miguel moved your appointment" text)
  perform set_config('lopezcuts.moved_by', 'client', true);
  update public.appointments
     set service_id = svc.id, price = v_price,
         starts_at = v_start, ends_at = v_start + make_interval(mins => v_dur),
         reminder_sent_at = case when v_start <> a.starts_at then null else reminder_sent_at end
   where id = a.id;
  return public.get_booking(p_token);
exception
  when exclusion_violation then
    raise exception 'Sorry, that time was just taken. Please pick another one.';
end $$;
revoke execute on function public.change_booking(uuid, uuid, timestamptz) from public;
grant execute on function public.change_booking(uuid, uuid, timestamptz) to anon, authenticated;

-- check: ready should be true
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'appointments'
          and column_name in ('type_changed_at', 'type_from', 'type_by')) = 3
   and exists (select 1 from pg_proc where proname = 'change_booking') as ready;
