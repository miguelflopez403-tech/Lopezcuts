-- Winter break 2026 (run after 2026-11-30-special-days.sql).
-- Last Utah day Sun Dec 20. Lands in Virginia Dec 22. Cuts in Herndon, VA on
-- Dec 23, 24, 26, 27 and 28 from 12:40 to 5:00 PM Eastern, Hometown Haircuts only.
-- Utah hours stay closed Dec 21 through Jan 4 (change "Back in Utah" below if the flight moves).
-- Safe to run more than once. Existing bookings are not touched.

-- Hometown Haircut can only be booked on a day that lists it
update public.services set special_days_only = true where name = 'Hometown Haircut';

insert into public.special_hours (staff_id, day, start_time, end_time, timezone, place, address, service_ids)
select '00000000-0000-4000-8000-000000000001', d::date, '12:40', '17:00', 'America/New_York', 'Herndon, VA', '',
       array(select id from public.services where name = 'Hometown Haircut')
from unnest(array['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27', '2026-12-28']) d
where not exists (select 1 from public.special_hours x where x.staff_id = '00000000-0000-4000-8000-000000000001' and x.day = d::date);

-- closed days around them (Utah midnights, so they never touch the Virginia hours)
insert into public.time_off (staff_id, starts_at, ends_at, reason)
select '00000000-0000-4000-8000-000000000001', v.s::timestamp at time zone 'America/Denver', v.e::timestamp at time zone 'America/Denver', v.r
from (values
  ('2026-12-21 00:00', '2026-12-23 00:00', 'Winter break: flying home'),
  ('2026-12-25 00:00', '2026-12-26 00:00', 'Christmas'),
  ('2026-12-29 00:00', '2027-01-05 00:00', 'Winter break (back in Utah Jan 5)')
) v(s, e, r)
where not exists (select 1 from public.time_off o where o.reason = v.r);

select 'winter break set' as status,
       (select count(*) from public.special_hours where day between '2026-12-21' and '2027-01-05') as virginia_days,
       (select count(*) from public.time_off where reason like 'Winter break%' or reason = 'Christmas') as closed_blocks;
