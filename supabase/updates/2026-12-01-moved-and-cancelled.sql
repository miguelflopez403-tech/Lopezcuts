-- Moved and cancelled: every time change is written on the appointment itself,
-- so Heads up can list moves the client made from their link as well as the ones
-- made in the owner app (before, only owner moves showed, because they were
-- read from the text queue). Cancellations need no change: they already have
-- cancelled_at and cancelled_by.
-- Safe to run more than once. Nothing here changes a booking's time or status.

alter table public.appointments add column if not exists moved_at   timestamptz;  -- last time change
alter table public.appointments add column if not exists moved_from timestamptz;  -- the time before that change
alter table public.appointments add column if not exists moved_by   text;         -- client or shop

create or replace function public.appointments_track_moves()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at
     and old.status in ('booked', 'confirmed') and new.status in ('booked', 'confirmed') then
    new.moved_at   := now();
    new.moved_from := old.starts_at;
    -- reschedule_booking (the client's link) sets this flag; anything else is the shop
    new.moved_by   := case when coalesce(current_setting('lopezcuts.moved_by', true), '') = 'client' then 'client' else 'shop' end;
  end if;
  return new;
end $$;
revoke execute on function public.appointments_track_moves() from public, anon, authenticated;
drop trigger if exists appointments_track_moves on public.appointments;
create trigger appointments_track_moves before update of starts_at on public.appointments
  for each row execute function public.appointments_track_moves();

-- Moves you made in the owner app before today were only recorded as texts; copy them over.
update public.appointments a
   set moved_at = m.created_at, moved_by = 'shop'
  from (select distinct on (appointment_id) appointment_id, created_at
          from public.sms_outbox where kind = 'rescheduled' order by appointment_id, created_at desc) m
 where m.appointment_id = a.id and a.moved_at is null;

select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'appointments' and column_name in ('moved_at', 'moved_from', 'moved_by')) = 3
   and exists (select 1 from pg_trigger where tgname = 'appointments_track_moves') as ready;
