// Manager invite links (per Isaac, Dec 15 2026): "Each manager, like Grayson,
// gets their own sign-up link. Whoever signs up through it lands on that
// manager's team and is approved right away."
//
// This is the ONE place a person can create their own account. It only works
// with a live link token from public.manager_invite_links (made in Settings →
// Users, on the manager's user). The new account is always "Sales Rep - App
// Only" (rep_app_only): the role is fixed here, never taken from the request.
//
// POST /api/team-join
//   { action: 'check', token }                               → 200 { ok, manager, team }
//   { action: 'join',  token, full_name, email, phone?, password, confirm_new? } → 200 { ok: true }
//   409 { confirm_name: true, error }  ← same full name already on that team; resend with confirm_new: true
//   4xx { error }
//
// The team itself is written by the app, not here: the sign-up lands in
// public.manager_invite_signups and the next admin session places the rep on
// the team through the normal Manage Teams save (one writer for that config).
//
// Trade-off (Isaac's call): the email is not verified before the account is
// active. A link can be switched off at any time and stops at max_signups.

const { createClient } = require('@supabase/supabase-js');

function json(statusCode, body) { return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) }; }
const ROLE = 'rep_app_only';

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const SUPABASE_URL = process.env.SUPABASE_URL, SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_KEY) return json(500, { error: 'Server missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Invalid JSON' }); }
  const token = String(body.token || '').trim();
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return json(404, { error: 'This invite link is not valid. Ask your manager for a new one.' });
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: link, error: linkErr } = await admin.from('manager_invite_links').select('id, manager_id, team, active, max_signups').eq('token', token).maybeSingle();
    if (linkErr) return json(500, { error: 'Lookup failed: ' + linkErr.message });
    if (!link || link.active === false) return json(404, { error: 'This invite link is switched off. Ask your manager for a new one.' });
    const { data: mgr } = await admin.from('profiles').select('full_name, is_active, role').eq('id', link.manager_id).maybeSingle();
    if (!mgr || mgr.is_active === false || mgr.role !== 'rep_partner') return json(404, { error: 'This invite link is switched off. Ask your manager for a new one.' });
    const { count } = await admin.from('manager_invite_signups').select('profile_id', { count: 'exact', head: true }).eq('link_id', link.id);
    if (Number(count || 0) >= Number(link.max_signups || 0)) return json(403, { error: 'This invite link is full. Ask your manager for a new one.' });

    if (body.action === 'check') return json(200, { ok: true, manager: mgr.full_name || '', team: link.team });
    if (body.action !== 'join') return json(400, { error: 'Unknown action' });

    const full_name = String(body.full_name || '').replace(/\s+/g, ' ').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    if (full_name.length < 3 || full_name.length > 80 || !/\s/.test(full_name) || /[<>{}\\]/.test(full_name)) return json(400, { error: 'Enter your first and last name.' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return json(400, { error: 'Enter a valid email address.' });
    if (phone && !/^[0-9+().\-\s]{7,25}$/.test(phone)) return json(400, { error: 'Enter a valid phone number, or leave it blank.' });
    if (password.length < 8 || password.length > 200 || !/[A-Z]/.test(password) || !/[^A-Za-z0-9]/.test(password)) return json(400, { error: 'Password needs at least 8 characters, one capital letter and one special character.' });

    const { data: existing } = await admin.from('profiles').select('id').ilike('email', email).limit(1).maybeSingle();
    if (existing) return json(409, { error: 'An account already uses that email. Sign in instead, or use Forgot password.' });
    // Same person, different email (per Cam, Dec 15 2026): a phone number already on an app account also stops a second account.
    const digits = (v) => String(v || '').replace(/\D/g, '').slice(-10);
    if (digits(phone).length === 10) {
      const { data: phones, error: phErr } = await admin.from('profiles').select('phone').not('phone', 'is', null).limit(5000);
      if (phErr) return json(500, { error: 'Lookup failed: ' + phErr.message });
      if ((phones || []).some(r => digits(r.phone) === digits(phone))) return json(409, { error: 'An account already uses that phone number. Sign in instead, or use Forgot password.' });
    }

    // "Is this you?" (per Isaac, Dec 15 2026): the same full name is already on this partner's team, either from an
    // earlier sign-up through a link or in Manage Teams. The person confirms they are someone else before a second
    // account is made. Nothing about the other account is sent back.
    if (body.confirm_new !== true) {
      const sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
      const mine = sig(full_name);
      let same = false;
      const { data: prior } = await admin.from('manager_invite_signups').select('full_name').eq('team', link.team).limit(2000);
      if ((prior || []).some(r => sig(r.full_name) === mine)) same = true;
      if (!same) {
        const { data: cfg } = await admin.from('indicator_config').select('rep_teams').eq('id', 1).maybeSingle();
        const byYear = (cfg && cfg.rep_teams) || {};
        const y = new Date().getFullYear();
        for (const yr of [String(y), String(y + 1)]) {
          const m = byYear[yr];
          if (m && typeof m === 'object' && Object.keys(m).some(n => m[n] === link.team && sig(n) === mine)) { same = true; break; }
        }
      }
      if (same) return json(409, { confirm_name: true, error: full_name + ' is already on Team ' + link.team + '. Is this you?' });
    }

    const initials = full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    // Same hand-off admin-set-password uses: handle_new_user() copies this row into profiles when the login is created.
    const { error: pendErr } = await admin.from('pending_invites').upsert({ email, full_name, role: ROLE, initials, created_by: link.manager_id }, { onConflict: 'email' });
    if (pendErr) return json(500, { error: 'Could not start the sign-up: ' + pendErr.message });
    const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
    if (createErr || !created || !created.user) {
      await admin.from('pending_invites').delete().eq('email', email);
      if (/already.+(registered|exists)/i.test((createErr && createErr.message) || '')) return json(409, { error: 'An account already uses that email. Sign in instead, or use Forgot password.' });
      return json(500, { error: 'Could not create the account: ' + ((createErr && createErr.message) || 'unknown error') });
    }
    const uid = created.user.id;
    // A sign-up can never come out as anything but App Only: if the profile is any other type, the login is removed.
    const { data: prof } = await admin.from('profiles').select('role').eq('id', uid).maybeSingle();
    if (!prof || prof.role !== ROLE) {
      await admin.auth.admin.deleteUser(uid);
      return json(500, { error: 'Sign-up is not set up yet. Tell your manager.' });
    }
    const { error: profErr } = await admin.from('profiles').update({ full_name, initials, phone: phone || null }).eq('id', uid);
    if (profErr) return json(500, { error: 'Account created, but the profile could not be finished: ' + profErr.message });
    const { error: sErr } = await admin.from('manager_invite_signups').insert({ profile_id: uid, link_id: link.id, manager_id: link.manager_id, team: link.team, full_name });
    if (sErr) return json(200, { ok: true, team_pending: true });   // the account works; the team was not recorded
    return json(200, { ok: true });
  } catch (e) {
    return json(500, { error: (e && e.message) || 'team-join failed' });
  }
};
