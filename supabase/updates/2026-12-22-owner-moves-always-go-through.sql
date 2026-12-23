-- Owner moves always go through (Miguel, 2026-12-22).
-- Before: the database refused any move that landed on another cut, so two cuts
-- could not trade places from the owner page.
-- Now: a cut the owner places on a taken time is marked overlap_ok and saved anyway.
-- Clients are not affected: online booking and client reschedules still only offer
-- open times, and every booked cut still counts as busy.
begin;
alter table public.appointments add column if not exists overlap_ok boolean not null default false;
alter table public.appointments drop constraint if exists appointments_no_overlap;
alter table public.appointments add constraint appointments_no_overlap exclude using gist (
  staff_id with =, tstzrange(starts_at, ends_at) with &&
) where (status in ('booked', 'confirmed') and not overlap_ok);
commit;
-- Check: should return ready = true.
select exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'appointments' and column_name = 'overlap_ok') as ready;
