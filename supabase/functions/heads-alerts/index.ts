// Lopezcuts: phone alerts for new Heads up items in the owner app.
//
// The database calls this hourly, and the moment a client leaves a review (see
// supabase/updates/2026-12-29-heads-up-alerts.sql). It asks the database which Heads up
// items are new (reviews to approve, past bookings still open, clients due for a cut,
// birthdays this week), claims each one once, and sends one phone alert per category
// to owner and manager devices. No email. Nothing is sent to clients.
// A fake call can only send alerts that were due anyway, and never twice.
// It uses the same push keys as the notify-owner function (public.push_keys).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

const env = (k: string) => Deno.env.get(k) ?? '';
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
type Item = { key: string; kind: string; name: string; detail: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  const { data: keys } = await sb.from('push_keys').select('*').eq('id', 1).maybeSingle();
  if (!keys) return json({ error: 'Notifications are not set up yet.' }, 500);
  webpush.setVapidDetails('mailto:miguel@lopezcuts.com', keys.public_key, keys.private_key);

  const { data: rows, error } = await sb.rpc('claim_heads_alerts');
  if (error) return json({ error: 'Heads up alerts are not set up yet. Run the heads up alerts SQL.' }, 500);
  const list = (rows ?? []) as Item[];
  if (!list.length) return json({ kind: 'heads', items: 0 });

  const of = (k: string) => list.filter((r) => r.kind === k);
  const names = (rs: Item[]) => rs.slice(0, 4).map((r) => r.name).join(', ') + (rs.length > 4 ? ` and ${rs.length - 4} more` : '');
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
  let sent = 0; const errors: string[] = [];
  for (const m of msgs) {
    for (const s of want) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { TTL: 3600, urgency: 'high' });
        sent++; await sb.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('id', s.id);
      } catch (e: any) {
        errors.push(`${e?.statusCode ?? ''} ${String(e?.body || e?.message || e).slice(0, 160)}`.trim());
        // the phone turned notifications off or the app was removed
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
      }
    }
  }
  return json({ kind: 'heads', items: list.length, messages: msgs.length, devices: want.length, sent, errors });
});
