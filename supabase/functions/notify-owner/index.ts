// Lopezcuts: phone notifications for the owner app (web push).
//
// Called two ways:
//  1. By Supabase Database Webhooks on appointments INSERT/UPDATE and security_events INSERT
//     (see NOTIFICATIONS-SETUP.md).
//     It re-reads the appointment from the database and only notifies once per event,
//     so a fake call can't send made-up messages or spam.
//  2. By the owner app (signed in): { action: 'setup' } returns the public key the phone
//     needs to subscribe, and { action: 'test' } sends a test notification to your phones.
// The push keys are created on the first call and stored in public.push_keys, which only
// this function can read. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Email alerts: add the secret RESEND_API_KEY (from resend.com). The address and on/off
// switches are in the dashboard (Settings → Notifications).
// Client emails: when a client gave an email, they get a confirmation (and an update if the
// booking is moved or cancelled, and a thank-you once you check them out). These only send once the secret EMAIL_FROM is set to an
// address on a domain verified in Resend, e.g. "Lopez Cuts <bookings@lopezcuts.com>".
// Reminder emails: the database calls this hourly with { cron: 'reminders' } when an appointment
// is 12 to 24 hours away. { cron: 'links' } works the same way for booking links clients ask for.
// Skip the Line: when a client sends a request, the database calls this with { cron: 'rush' }.
// It claims each new request once, then sends your phone alert, your email and the client's
// "request received" email (no time in it: you pick the time from Heads up).
// Heads up: the database calls this with { cron: 'heads' } hourly, and when a review comes in.
// It claims each new Heads up item once (reviews to approve, past bookings still open, clients
// due for a cut, birthdays this week) and sends a phone alert. No email, nothing to clients.
// Reminder details: the database picks appointments The function asks the database which ones are due and claims them,
// so a fake call can only send reminders that were due anyway, and never twice.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

const env = (k: string) => Deno.env.get(k) ?? '';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const payload = await req.json().catch(() => ({}));

  // ---- hourly reminder emails (the day before) ----
  if (payload?.cron === 'reminders') {
    const { data: ids, error } = await sb.rpc('claim_email_reminders');
    if (error) return json({ error: 'Reminders are not set up yet. Run the reminder emails SQL.' }, 500);
    const { data: st } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
    const results: string[] = [];
    for (const id of ((ids ?? []) as string[]).slice(0, 50)) {
      let res = 'failed';
      const { data: a } = await sb.from('appointments').select('*').eq('id', id).maybeSingle();
      try {
        if (!a || !['booked', 'confirmed'].includes(a.status)) res = 'skipped';
        else {
          const [{ data: c }, { data: svc }] = await Promise.all([
            sb.from('clients').select('full_name, email').eq('id', a.client_id).maybeSingle(),
            sb.from('services').select('name').eq('id', a.service_id).maybeSingle(),
          ]);
          res = await sendClientEmail('reminder', a, c, svc?.name ?? 'Haircut', st, '');
        }
      } catch (e: any) { res = 'failed: ' + String(e?.message || e).slice(0, 160); }
      // a failed send is released so the next hourly run tries again
      if (res.startsWith('failed') && a) await sb.from('email_reminders').delete().eq('appointment_id', id).eq('starts_at', a.starts_at);
      results.push(res);
    }
    return json({ kind: 'reminders', results });
  }

  // ---- "Email me my link" from the My appointment screen ----
  if (payload?.cron === 'links') {
    const { data: ids, error } = await sb.rpc('claim_link_requests');
    if (error) return json({ error: 'Booking link emails are not set up yet. Run the email link SQL.' }, 500);
    const { data: st } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
    const results: string[] = [];
    for (const cid of [...new Set((ids ?? []) as string[])].slice(0, 20)) {
      try {
        const { data: c } = await sb.from('clients').select('full_name, email').eq('id', cid).maybeSingle();
        const { data: list } = await sb.from('appointments').select('*').eq('client_id', cid).in('status', ['booked', 'confirmed']).gt('ends_at', new Date().toISOString()).order('starts_at').limit(5);
        for (const a of list ?? []) {
          const { data: svc } = await sb.from('services').select('name').eq('id', a.service_id).maybeSingle();
          results.push(await sendClientEmail('link', a, c, svc?.name ?? 'Haircut', st, ''));
        }
      } catch (e: any) { results.push('failed: ' + String(e?.message || e).slice(0, 160)); }
    }
    return json({ kind: 'links', results });
  }

  // ---- keys (made once, kept in the database) ----
  let { data: keys } = await sb.from('push_keys').select('*').eq('id', 1).maybeSingle();
  if (!keys) {
    const k = webpush.generateVAPIDKeys();
    await sb.from('push_keys').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    ({ data: keys } = await sb.from('push_keys').select('*').eq('id', 1).maybeSingle());
  }
  if (!keys) return json({ error: 'Could not create notification keys. Did you run the notifications SQL?' }, 500);
  webpush.setVapidDetails('mailto:miguel@lopezcuts.com', keys.public_key, keys.private_key);

  // ---- Skip the Line requests ----
  if (payload?.cron === 'rush') {
    const { data: ids, error } = await sb.rpc('claim_rush_alerts');
    if (error) return json({ error: 'Skip the Line is not set up yet. Run the skip the line SQL.' }, 500);
    const { data: st } = await sb.from('settings').select('*').eq('id', 1).maybeSingle();
    const results: Record<string, unknown>[] = [];
    for (const id of ((ids ?? []) as string[]).slice(0, 20)) {
      const out: Record<string, unknown> = { id };
      try {
        const { data: r } = await sb.from('rush_requests').select('*').eq('id', id).maybeSingle();
        if (!r || r.status !== 'open') { out.skipped = 'not open'; results.push(out); continue; }
        const [{ data: c }, { data: svc }, { data: adds }] = await Promise.all([
          sb.from('clients').select('full_name, email').eq('id', r.client_id).maybeSingle(),
          sb.from('services').select('name').eq('id', r.service_id).maybeSingle(),
          (r.addon_ids || []).length ? sb.from('services').select('name').in('id', r.addon_ids) : Promise.resolve({ data: [] }),
        ]);
        const service = [svc?.name ?? 'Skip the Line', ...((adds ?? []) as any[]).map((x) => x.name)].join(' + ');
        const by = needBy(r.need_by);
        const note = String(r.note || '').replace(/\n?Reference photo:\s*\S+/g, '').trim();
        const msg = { title: `⚡ Skip the Line: ${c?.full_name || 'A client'}`, body: `Needs a cut by ${by}${note ? ` · "${note.slice(0, 120)}"` : ''} · $${Number(r.price).toFixed(0)} · tap to find a time`, url: '/owner#today', tag: 'rush-' + r.id };
        const { data: subs } = await sb.from('push_subscriptions').select('*, profiles!inner(role, active)').eq('profiles.active', true).in('profiles.role', ['owner', 'manager']);
        const want = (subs ?? []).filter((x: any) => x.notify_bookings !== false);
        out.sent = await sendAll(sb, want, msg); out.devices = want.length;
        out.emailed = st?.email_bookings !== false ? await sendEmail(st?.notify_email, msg, req) : 'off';
        out.clientEmail = 'off';
        if (st?.email_clients !== false) {
          try { out.clientEmail = await sendRushEmail(r, c, service, by, note, st); }
          catch (e: any) { out.clientEmail = 'failed: ' + String(e?.message || e).slice(0, 160); }
        }
      } catch (e: any) { out.failed = String(e?.message || e).slice(0, 160); }
      results.push(out);
    }
    return json({ kind: 'rush', results });
  }

  // ---- Heads up items: reviews to approve, past bookings still open, clients due, birthdays ----
  if (payload?.cron === 'heads') {
    const { data: rows, error } = await sb.rpc('claim_heads_alerts');
    if (error) return json({ error: 'Heads up alerts are not set up yet. Run the heads up alerts SQL.' }, 500);
    const list = (rows ?? []) as { key: string; kind: string; name: string; detail: string }[];
    const of = (k: string) => list.filter((r) => r.kind === k);
    const names = (rs: { name: string }[]) => rs.slice(0, 4).map((r) => r.name).join(', ') + (rs.length > 4 ? ` and ${rs.length - 4} more` : '');
    const msgs: Record<string, string>[] = [];
    const rv = of('review'), stale = of('stale'), due = of('due'), bd = of('bday');
    if (rv.length === 1) msgs.push({ title: `New review to approve: ${rv[0].name}`, body: `${rv[0].detail} star${rv[0].detail === '1' ? '' : 's'} · tap to read and approve it`, url: '/owner#reviews', tag: 'heads-review' });
    else if (rv.length) msgs.push({ title: `${rv.length} new reviews to approve`, body: `${names(rv)} · tap to read and approve them`, url: '/owner#reviews', tag: 'heads-review' });
    if (stale.length === 1) msgs.push({ title: `Still open: ${stale[0].name}`, body: `${stale[0].detail} is not checked out · check out or mark no-show`, url: '/owner#today', tag: 'heads-stale' });
    else if (stale.length) msgs.push({ title: `${stale.length} past bookings still open`, body: `${names(stale)} · check out or mark no-show`, url: '/owner#today', tag: 'heads-stale' });
    if (due.length === 1) msgs.push({ title: `Due for a cut: ${due[0].name}`, body: `Usually comes every ${due[0].detail} days and is overdue · tap to send a rebook text`, url: '/owner#today', tag: 'heads-due' });
    else if (due.length) msgs.push({ title: `${due.length} clients due for a cut`, body: `${names(due)} · tap to send a rebook text`, url: '/owner#today', tag: 'heads-due' });
    if (bd.length === 1) msgs.push({ title: `Birthday ${bd[0].detail === 'today' ? 'today' : 'this week'}: ${bd[0].name}`, body: bd[0].detail === 'today' ? 'It is today' : `It is ${bd[0].detail}`, url: '/owner#today', tag: 'heads-bday' });
    else if (bd.length) msgs.push({ title: `${bd.length} birthdays this week`, body: bd.slice(0, 4).map((r) => `${r.name} (${r.detail})`).join(', ') + (bd.length > 4 ? ` and ${bd.length - 4} more` : ''), url: '/owner#today', tag: 'heads-bday' });
    const { data: subs } = await sb.from('push_subscriptions').select('*, profiles!inner(role, active)').eq('profiles.active', true).in('profiles.role', ['owner', 'manager']);
    const want = (subs ?? []).filter((x: any) => x.notify_heads !== false);
    let sent = 0;
    for (const m of msgs) sent += await sendAll(sb, want, m);
    return json({ kind: 'heads', items: list.length, messages: msgs.length, devices: want.length, sent });
  }

  // ---- calls from the owner app ----
  if (payload?.action) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: 'Please sign in again.' }, 401);
    const { data: prof } = await sb.from('profiles').select('role, active').eq('id', u.user.id).maybeSingle();
    if (!prof?.active) return json({ error: 'Not allowed.' }, 403);
    if (payload.action === 'setup') return json({ publicKey: keys.public_key });
    if (payload.action === 'test') {
      const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', u.user.id);
      const sent = await sendAll(sb, subs ?? [], { title: 'Lopezcuts', body: 'Notifications are on. You\'ll get one every time someone books.', url: '/owner', tag: 'test' });
      return json({ sent, devices: (subs ?? []).length, errors: lastErrors });
    }
    if (payload.action === 'test-email') {
      const { data: st } = await sb.from('settings').select('notify_email').eq('id', 1).maybeSingle();
      const emailed = await sendEmail(st?.notify_email, { title: 'Lopezcuts email alerts are on', body: 'You\'ll get an email like this every time someone books online.', url: '/owner' }, req);
      return json({ emailed });
    }
    return json({ error: 'Unknown action' }, 400);
  }

  // ---- database webhook: failed sign-ins ----
  if (payload?.table === 'security_events' && payload?.record?.id) {
    const { data: ev } = await sb.from('security_events').select('*').eq('id', payload.record.id).maybeSingle();
    if (!ev || ev.notified_at || !ev.ip) return json({ skipped: 'nothing to notify' });
    const hourAgo = new Date(Date.now() - 36e5).toISOString();
    const { data: recent } = await sb.from('security_events').select('id, stage, notified_at').eq('ip', ev.ip).gte('at', hourAgo).order('at');
    const list = recent ?? [];
    const third = list.length === 3 && list[2].id === ev.id;
    const firstCode = ev.stage === 'code' && list.filter((r: any) => r.stage === 'code')[0]?.id === ev.id;
    if (!third && !firstCode) return json({ skipped: 'below alert threshold' });
    const { data: claimed } = await sb.from('security_events').update({ notified_at: new Date().toISOString() }).eq('id', ev.id).is('notified_at', null).select().maybeSingle();
    if (!claimed) return json({ skipped: 'already notified' });
    const who = ev.email ? ` using ${ev.email}` : '';
    const msg = firstCode
      ? { title: '⚠️ Wrong 2-step code on your dashboard', body: `Someone got past the password${who} but entered a wrong 2-step code (internet address ${ev.ip}). If this wasn't you, change your password now.${third ? ' That address is locked out for 1 hour.' : ''}`, url: '/owner#setup', tag: 'security-' + ev.ip }
      : { title: '🔒 Sign-in blocked', body: `3 failed sign-ins${who} from internet address ${ev.ip}. That address is locked out for 1 hour. If this wasn't you, nothing else is needed.`, url: '/owner#setup', tag: 'security-' + ev.ip };
    const { data: subs } = await sb.from('push_subscriptions').select('*, profiles!inner(role, active)').eq('profiles.active', true).in('profiles.role', ['owner', 'manager']);
    const sent = await sendAll(sb, subs ?? [], msg);
    const { data: st } = await sb.from('settings').select('notify_email').eq('id', 1).maybeSingle();
    const emailed = await sendEmail(st?.notify_email, msg, req);
    return json({ kind: 'security', sent, emailed });
  }

  // ---- database webhook: appointments ----
  if (payload?.table !== 'appointments' || !payload?.record?.id) return json({ skipped: 'not an appointment event' });
  const { data: a } = await sb.from('appointments').select('*').eq('id', payload.record.id).maybeSingle();
  if (!a) return json({ skipped: 'not found' });
  const fresh = (t: string | null) => !!t && Date.now() - new Date(t).getTime() < 15 * 60e3;
  let kind = '';
  if (payload.type === 'INSERT' && a.source === 'online' && fresh(a.created_at)) kind = 'booked';
  else if (payload.type === 'INSERT' && a.source !== 'walk_in' && fresh(a.created_at)) kind = 'manual';
  else if (payload.type === 'UPDATE' && a.status === 'cancelled' && payload.old_record?.status !== 'cancelled' && fresh(a.cancelled_at)) kind = 'cancelled';
  else if (payload.type === 'UPDATE' && ['booked', 'confirmed'].includes(a.status) && payload.old_record?.starts_at && new Date(payload.old_record.starts_at).getTime() !== new Date(a.starts_at).getTime() && new Date(payload.record?.starts_at).getTime() === new Date(a.starts_at).getTime()) kind = 'moved';
  else if (payload.type === 'UPDATE' && a.status === 'confirmed' && payload.old_record?.status !== 'confirmed' && fresh(a.confirmed_at)) kind = 'confirmed';
  else if (payload.type === 'UPDATE' && a.status === 'completed' && payload.old_record?.status !== 'completed' && fresh(a.completed_at)) kind = 'completed';
  if (!kind) return json({ skipped: 'nothing to notify' });

  // once per appointment per kind
  // a booking can be moved more than once, so each new time counts as its own event
  const { error: dup } = await sb.from('push_sent').insert({ appointment_id: a.id, kind: kind === 'moved' ? 'moved ' + a.starts_at : kind });
  if (dup) return json({ skipped: 'already notified' });

  const [{ data: st }, { data: c }, { data: svc }, { data: rush }] = await Promise.all([
    sb.from('settings').select('*').eq('id', 1).maybeSingle(),
    sb.from('clients').select('full_name, email, ref_code').eq('id', a.client_id).maybeSingle(),
    sb.from('services').select('name').eq('id', a.service_id).maybeSingle(),
    kind === 'manual' ? sb.from('rush_requests').select('id').eq('appointment_id', a.id).limit(1) : Promise.resolve({ data: null }),
  ]);
  // a time Miguel picked for a Skip the Line request gets its own wording in the "You're booked" email
  if (kind === 'manual' && rush && rush.length) a.from_rush = true;
  // checked out: the client gets a thank-you email (no phone alert, you're the one who checked them out)
  if (kind === 'completed') {
    let clientEmail = 'off';
    if (st?.email_clients !== false) {
      try { clientEmail = await sendClientEmail('completed', a, c, svc?.name ?? 'Haircut', st, ''); }
      catch (e: any) { clientEmail = 'failed: ' + String(e?.message || e).slice(0, 160); }
    }
    return json({ kind, clientEmail });
  }
  const spNow = await specialFor(sb, a.staff_id, a.starts_at, st).catch(() => ({ tz: st?.timezone || 'America/Denver', place: '', tag: '' }));
  const fmt = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: spNow.tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + spNow.tag;
  const when = fmt(a.starts_at);
  const byClient = a.cancelled_by === 'client';
  const name = c?.full_name || 'A client';
  const price = a.price != null ? ` · $${Number(a.price).toFixed(0)}` : '';
  const msg = ({
    booked: { title: `New booking: ${name}`, body: `${svc?.name ?? 'Haircut'} · ${when}${price}`, url: '/owner#calendar', tag: 'appt-' + a.id },
    manual: { title: `Booked: ${name}`, body: `${svc?.name ?? 'Haircut'} · ${when}${price} · tap to confirm it`, url: '/owner#schedule', tag: 'appt-' + a.id },
    confirmed: { title: `Confirmed: ${name}`, body: `${svc?.name ?? 'Haircut'} · ${when}`, url: '/owner#schedule', tag: 'appt-' + a.id },
    cancelled: { title: byClient ? `Cancelled: ${name}` : `You cancelled ${name}`, body: `${when} is open again${a.cancel_reason ? ` · "${String(a.cancel_reason).slice(0, 80)}"` : ''}`, url: '/owner#calendar', tag: 'appt-' + a.id },
    moved: { title: `Rescheduled: ${name}`, body: `${payload.old_record?.starts_at ? fmt(payload.old_record.starts_at) + ' → ' : ''}${when}`, url: '/owner#schedule', tag: 'appt-' + a.id },
  } as Record<string, Record<string, string>>)[kind];
  const pref: Record<string, string> = { booked: 'notify_bookings', manual: 'notify_manual', confirmed: 'notify_confirms', cancelled: 'notify_cancels', moved: 'notify_cancels' };

  // who gets it: owner/manager see everything, employees only their own chair
  const { data: subs } = await sb.from('push_subscriptions').select('*, profiles!inner(role, staff_id, active)').eq('profiles.active', true);
  const want = (subs ?? []).filter((s: any) => s[pref[kind]] !== false
    && (s.profiles.role !== 'employee' || s.profiles.staff_id === a.staff_id));
  const sent = await sendAll(sb, want, msg);
  // email only for client bookings and cancellations; your own bookings and confirmations are phone-only
  const emailOn = kind === 'booked' ? st?.email_bookings : kind === 'cancelled' && byClient ? st?.email_cancels : false;
  const emailed = emailOn !== false ? await sendEmail(st?.notify_email, msg, req) : 'off';
  // the client's own copy (never blocks or fails the owner alert)
  let clientEmail = 'off';
  if (st?.email_clients !== false && kind !== 'confirmed') {
    try { clientEmail = await sendClientEmail(kind, a, c, svc?.name ?? 'Haircut', st, payload.old_record?.starts_at ? fmt(payload.old_record.starts_at) : ''); }
    catch (e: any) { clientEmail = 'failed: ' + String(e?.message || e).slice(0, 160); }
  }
  return json({ kind, sent, devices: want.length, emailed, clientEmail });
});

const lastErrors: string[] = [];
async function sendAll(sb: any, subs: any[], msg: Record<string, string>) {
  let sent = 0; lastErrors.length = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 3600, urgency: 'high' });
      sent++; await sb.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('id', s.id);
    } catch (e: any) {
      lastErrors.push(`${e?.statusCode ?? ''} ${String(e?.body || e?.message || e).slice(0, 160)}`.trim());
      // the phone turned notifications off or the app was removed
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
    }
  }
  return sent;
}

// Email through Resend. Without a domain set up in Resend, it sends from onboarding@resend.dev,
// which only delivers to the email you signed up to Resend with (use miguel@lopezcuts.com).
async function sendEmail(to: string | null | undefined, msg: Record<string, string>, req: Request) {
  const key = env('RESEND_API_KEY');
  if (!key) return 'no RESEND_API_KEY secret';
  if (!to) return 'no email set';
  const site = env('SITE_URL') || 'https://www.lopezcuts.com';
  const link = site + (msg.url || '/owner');
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env('EMAIL_FROM') || 'Lopezcuts <onboarding@resend.dev>',
      to: [to], subject: msg.title,
      text: `${msg.body}\n\nOpen your dashboard: ${link}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5"><p style="font-size:18px;margin:0 0 6px"><b>${esc(msg.title)}</b></p><p style="margin:0 0 16px">${esc(msg.body)}</p><p><a href="${link}" style="background:#d4b46a;color:#111;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open dashboard</a></p></div>`,
    }),
  });
  if (r.ok) return 'sent';
  const j = await r.json().catch(() => ({}));
  return 'failed: ' + String(j.message ?? r.statusText).slice(0, 200);
}

// Confirmation / change / cancellation email to the client. Needs EMAIL_FROM on a domain
// verified in Resend: the shared onboarding@resend.dev sender can't deliver to clients.
// A special day (like a Virginia day over winter break) has its own time zone and town.
const TZ_SHORT: Record<string, string> = { 'America/New_York': 'ET', 'America/Chicago': 'CT', 'America/Denver': 'MT', 'America/Phoenix': 'MST', 'America/Los_Angeles': 'PT' };
async function specialFor(sb: any, staffId: string, at: string, st: any): Promise<{ tz: string; place: string; tag: string }> {
  const shop = st?.timezone || 'America/Denver';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: shop, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  const { data } = await sb.from('special_hours').select('timezone, place').eq('staff_id', staffId).eq('day', `${p.year}-${p.month}-${p.day}`).order('start_time').limit(1);
  const sp = data && data[0];
  const tz = sp?.timezone || shop;
  return { tz, place: sp?.place || '', tag: tz === shop ? '' : ' ' + (TZ_SHORT[tz] || '') };
}

async function sendClientEmail(kind: string, a: any, c: any, service: string, st: any, oldWhen: string) {
  const key = env('RESEND_API_KEY'); const from = env('EMAIL_FROM');
  if (!key) return 'no RESEND_API_KEY secret';
  if (!from || /resend\.dev/i.test(from)) return 'no EMAIL_FROM on your own domain yet';
  // the email typed for this booking wins; the client record is the fallback for older and owner-made bookings
  const to = String(a?.contact_email || c?.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return 'client gave no email';
  const spx = await specialFor(createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } }), a.staff_id, a.starts_at, st).catch(() => ({ tz: st?.timezone || 'America/Denver', place: '', tag: '' }));
  const tz = spx.tz;
  const day = new Date(a.starts_at).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' });
  const t = (x: string) => new Date(x).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }) + spx.tag;
  const time = `${t(a.starts_at).replace(spx.tag, '')} – ${t(a.ends_at)}`;
  const first = String(c?.full_name || '').trim().split(' ')[0] || 'there';
  const site = String(st?.site_url || env('SITE_URL') || 'https://www.lopezcuts.com').replace(/\/+$/, '');
  const link = `${site}/#manage-${a.manage_token}`;
  const biz = st?.business_name || 'Lopez Cuts';
  const price = a.price != null ? `$${Number(a.price).toFixed(0)}` : '';
  const esc = (x: string) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  const byClient = a.cancelled_by === 'client';
  const copy = ({
    booked: { subject: `You're booked: ${day} at ${t(a.starts_at)}`, head: `You're booked, ${first}!`, lead: 'Here are your appointment details.', btn: 'View or change my booking', href: link },
    manual: a?.from_rush
      ? { subject: `You're booked: ${day} at ${t(a.starts_at)}`, head: `You're in, ${first}!`, lead: 'Miguel found you a time for your Skip the Line cut. Here are the details.', btn: 'View or change my booking', href: link }
      : { subject: `You're booked: ${day} at ${t(a.starts_at)}`, head: `You're booked, ${first}!`, lead: 'Miguel added this appointment for you. Here are the details.', btn: 'View or change my booking', href: link },
    moved: { subject: `New time: ${day} at ${t(a.starts_at)}`, head: 'Your appointment moved', lead: oldWhen ? `It was ${oldWhen}. Here is your new time.` : 'Here is your new time.', btn: 'View or change my booking', href: link },
    link: { subject: `Your booking link: ${day} at ${t(a.starts_at)}`, head: 'Change or cancel your appointment', lead: `Hi ${first}, you asked for your booking link. Tap the button to change your time or cancel. If this wasn't you, you can ignore this email.`, btn: 'Change or cancel my booking', href: link },
    reminder: { subject: `Reminder: your cut is ${day} at ${t(a.starts_at)}`, head: `See you soon, ${first}!`, lead: 'A quick reminder about your appointment.', btn: 'View or change my booking', href: link },
    completed: { subject: `Thanks for coming in, ${first}!`, head: `Thanks for coming in, ${first}!`, lead: 'Hope you love the cut. Most cuts look best rebooked in 4 to 5 weeks, and your booking page lets you book the same cut again in one tap. If you have a minute, a quick review there helps me a lot.', btn: 'Rebook or leave a review', href: link },
    cancelled: { subject: `Cancelled: ${day} at ${t(a.starts_at)}`, head: 'Your appointment was cancelled', lead: byClient ? 'You cancelled this appointment. Book a new time whenever you\'re ready.' : `Sorry, Miguel had to cancel this appointment.${a.cancel_reason ? ' Note: ' + String(a.cancel_reason).slice(0, 200) : ''}`, btn: 'Book a new time', href: site + '/#book' },
  } as Record<string, Record<string, string>>)[kind];
  if (!copy) return 'off';
  const rows = kind === 'completed' ? [['Your visit', day], ['Service', service]]
    : [['When', `${day}, ${time}`], ['Service', service], ...(price && kind !== 'cancelled' ? [['Price', `${price} (pay after your cut)`]] : []), ['Where', spx.place ? `${spx.place}. Miguel texts you the address.` : 'Salt Lake City, UT. Miguel texts you the address the morning of.']];
  // thank-you email: their own bring-a-friend link (same as the thank-you text)
  const credit = Number(st?.referral_credit ?? 0);
  const friend = kind !== 'completed' ? null : c?.ref_code
    ? { lead: credit > 0 ? `Bring a friend: share your link and you get $${credit.toFixed(0)} off when they come in.` : 'Bring a friend: share your link so they can book their first cut.', href: `${site}/?ref=${encodeURIComponent(c.ref_code)}` }
    : { lead: 'Send your friends my way:', href: site };
  const foot = kind === 'completed' ? '- Miguel' : kind === 'cancelled' ? '' : 'Need to change or cancel? Use the button above up to ' + (st?.cancel_cutoff_hours ?? 6) + ' hours before your appointment. You can also check your time anytime at ' + site + '/#appointment with your mobile number and first name.';
  const text = `${copy.head}\n${copy.lead}\n\n${rows.map((r) => `${r[0]}: ${r[1]}`).join('\n')}\n\n${copy.btn}: ${copy.href}${friend ? `\n\n${friend.lead} ${friend.href}` : ''}\n\n${foot}\n\n${biz}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">
<p style="font-size:22px;margin:0 0 4px"><b>${esc(copy.head)}</b></p>
<p style="margin:0 0 16px;color:#444">${esc(copy.lead)}</p>
<table style="border-collapse:collapse;width:100%;margin:0 0 18px">${rows.map((r) => `<tr><td style="padding:8px 12px 8px 0;color:#666;vertical-align:top;white-space:nowrap">${esc(r[0])}</td><td style="padding:8px 0"><b>${esc(r[1])}</b></td></tr>`).join('')}</table>
<p style="margin:0 0 18px"><a href="${esc(copy.href)}" style="background:#d4b46a;color:#111;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">${esc(copy.btn)}</a></p>
${friend ? `<p style="margin:0 0 18px;padding:12px 14px;border:1px solid #e6d8b0;border-radius:8px">${esc(friend.lead)}<br><a href="${esc(friend.href)}" style="color:#8a6d1f;font-weight:bold">${esc(friend.href.replace('https://', ''))}</a></p>` : ''}
${foot ? `<p style="margin:0 0 14px;color:#666;font-size:14px">${esc(foot)}</p>` : ''}
<p style="margin:0;color:#666;font-size:14px">${esc(biz)} · Instagram @lopezcuts.dmv</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], reply_to: st?.notify_email || undefined, subject: copy.subject, text, html }),
  });
  if (r.ok) return 'sent';
  const j = await r.json().catch(() => ({}));
  return 'failed: ' + String(j.message ?? r.statusText).slice(0, 200);
}

// "Thursday, Dec 3" for a Skip the Line deadline (a plain date, no time zone shift)
function needBy(d: string | null | undefined) {
  if (!d) return 'soon';
  const [y, m, day] = String(d).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day, 12)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
}

// Skip the Line: "Got your request" email. It never shows a time, because there isn't one yet.
async function sendRushEmail(r: any, c: any, service: string, by: string, note: string, st: any) {
  const key = env('RESEND_API_KEY'); const from = env('EMAIL_FROM');
  if (!key) return 'no RESEND_API_KEY secret';
  if (!from || /resend\.dev/i.test(from)) return 'no EMAIL_FROM on your own domain yet';
  const to = String(r?.contact_email || c?.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return 'client gave no email';
  const { subject, text, html } = rushEmail(r, c, service, by, note, st);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], reply_to: st?.notify_email || undefined, subject, text, html }),
  });
  if (res.ok) return 'sent';
  const j = await res.json().catch(() => ({}));
  return 'failed: ' + String(j.message ?? res.statusText).slice(0, 200);
}
function rushEmail(r: any, c: any, service: string, by: string, note: string, st: any) {
  const first = String(c?.full_name || '').trim().split(' ')[0] || 'there';
  const biz = st?.business_name || 'Lopez Cuts';
  const esc = (x: string) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  const head = `Got it, ${first}!`;
  const lead = 'Miguel just got your Skip the Line request and will reach out shortly to lock in your time. That\'s usually within 24 hours and never more than 72, sometimes even the same day.';
  const rows = [['Service', service], ['Need it by', by], ...(note ? [['Your note', note.slice(0, 300)]] : []), ['Price', `$${Number(r.price).toFixed(0)} (pay after your cut)`], ['Time', 'Miguel will reach out with one']];
  const foot = 'Once you have a time, you\'ll get a "You\'re booked" email and a reminder the day before. Need to change something? Just reply to this email or DM @lopezcuts.dmv on Instagram.';
  const text = `${head}\n${lead}\n\n${rows.map((x) => `${x[0]}: ${x[1]}`).join('\n')}\n\n${foot}\n\n${biz}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">
<p style="font-size:22px;margin:0 0 4px"><b>${esc(head)}</b></p>
<p style="margin:0 0 16px;color:#444">${esc(lead)}</p>
<table style="border-collapse:collapse;width:100%;margin:0 0 18px">${rows.map((x) => `<tr><td style="padding:8px 12px 8px 0;color:#666;vertical-align:top;white-space:nowrap">${esc(x[0])}</td><td style="padding:8px 0"><b>${esc(x[1])}</b></td></tr>`).join('')}</table>
<p style="margin:0 0 14px;color:#666;font-size:14px">${esc(foot)}</p>
<p style="margin:0;color:#666;font-size:14px">${esc(biz)} · Instagram @lopezcuts.dmv</p></div>`;
  return { subject: `Got your Skip the Line request, ${first}`, text, html };
}
