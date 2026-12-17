// Per-user Slack DM sender (per Isaac). POST { user_id, text } with the
// caller's Supabase JWT. Sends a DM to the target user's Slack (their
// Member ID from ⚙ My Settings) IF they've enabled notifications.
//
// SECURITY: caller must be signed in; may target THEMSELVES, or anyone if
// they're an admin/auditor (auditors notify reps of audit results).
// ENV: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY,
//      SLACK_BOT_TOKEN (Slack app bot token with chat:write + im:write).
const { createClient } = require('@supabase/supabase-js');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: KEY, SUPABASE_ANON_KEY: ANON, SLACK_BOT_TOKEN: BOT } = process.env;
  if (!SUPABASE_URL || !KEY || !ANON) return json(500, { error: 'missing Supabase env' });
  if (!BOT) return json(200, { ok: false, skipped: 'no SLACK_BOT_TOKEN configured' });

  const jwt = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'missing bearer token' });
  const verifier = createClient(SUPABASE_URL, ANON);
  const { data: userRes, error: uErr } = await verifier.auth.getUser(jwt);
  if (uErr || !userRes?.user) return json(401, { error: 'invalid session' });
  const callerId = userRes.user.id;

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'bad JSON' }); }
  const { user_id, text } = body;
  if (!user_id || !text) return json(400, { error: 'user_id and text required' });

  const admin = createClient(SUPABASE_URL, KEY, { auth: { persistSession: false } });
  if (user_id !== callerId) {
    const { data: caller } = await admin.from('profiles').select('role').eq('id', callerId).maybeSingle();
    if (!caller || !['admin', 'admin_rep', 'admin_director', 'auditor'].includes(caller.role)) {
      return json(403, { error: 'not allowed to notify other users' });
    }
  }

  const { data: target } = await admin.from('profiles')
    .select('slack_member_id, slack_notify, full_name, role').eq('id', user_id).maybeSingle();
  if (!target) return json(404, { error: 'user not found' });
  // Slack is no longer a per-user opt-in (per Isaac, Dec 17 2026): a Slack Member ID on file is what counts, and admins set those
  // (Settings → Rep Slack IDs) plus the per-rep-type switch below. profiles.slack_notify is ignored.
  if (!target.slack_member_id) return json(200, { ok: false, skipped: 'no Slack member ID on file' });
  // Per-rep-type switch (Settings → Configurations → Slack notifications).
  // Defaults: office on, D2D + technicians off. Admins/auditors always pass.
  try {
    const { data: ps } = await admin.from('app_settings').select('value').eq('key', 'pay_settings').maybeSingle();
    const cfg = Object.assign({ office: true, loyalty: true, d2d: false, tech: false }, (ps && ps.value && ps.value.slack_types) || {});
    const r = String(target.role || '');
    const type = /^tech_/.test(r) ? 'tech' : (r === 'rep_app_only' || r === 'rep_sales' || r === 'rep_partner' || r === 'rep_team_lead') ? 'd2d'
      : (r === 'rep_loyalty' || r === 'rep_loyalty_lead') ? 'loyalty'
      : (r === 'rep_office' || r === 'rep_office_lead' || r === 'office_staff' || r === 'creative_director' || r === 'rep') ? 'office' : null;
    if (type && cfg[type] === false) return json(200, { ok: false, skipped: 'Slack is off for ' + type + ' reps (Configurations)' });
  } catch (e) { /* config unreadable — fall through and send */ }

  const res = await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + BOT },
    body: JSON.stringify({ channel: target.slack_member_id, text: String(text).slice(0, 3000) }),
  });
  const out = await res.json().catch(() => ({}));
  if (!out.ok) return json(502, { error: 'Slack: ' + (out.error || 'unknown') });
  return json(200, { ok: true });
};

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
