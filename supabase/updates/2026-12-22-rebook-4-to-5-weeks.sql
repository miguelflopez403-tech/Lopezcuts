-- Thank-you text: say 4 to 5 weeks instead of 3 to 4 (Miguel, 2026-12-22).
-- The thank-you email wording lives in the notify-owner function.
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
      return format(E'Thanks for coming in, %s! Hope you love the cut.\nYour cut and one-tap rebook: %s\nMost cuts look best rebooked in 4 to 5 weeks. A quick review on that link helps me a lot.%s\n- Miguel%s',
                    v_first, v_link, v_friend, v_stop);
    end if;
    return format(E'Thanks again, %s! Rebook the same cut in one tap: %s\nEnjoyed it? A quick review on that link means a lot.%s\n- Miguel%s',
                  v_first, v_link, v_friend, v_stop);
  end if;
end $$;

select 'rebook wording ready' as status, position('4 to 5 weeks' in pg_get_functiondef('public.sms_body(text, uuid)'::regprocedure)) > 0 as ready;
