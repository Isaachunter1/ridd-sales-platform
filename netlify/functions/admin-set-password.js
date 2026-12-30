// Admin password-setter — lets an admin create a user with a password
// (no magic-link round-trip) or reset an existing user's password from
// the in-app Users editor. The browser SDK can only update the CURRENT
// session's password, so anything that touches another user's password
// has to go through this function with the service-role key.
//
// SETUP
// -----
// 1. Netlify dashboard → Site settings → Environment variables, add:
//      SUPABASE_URL              = https://<project-ref>.supabase.co
//      SUPABASE_SERVICE_ROLE_KEY = eyJ... (Project Settings → API → service_role)
//      SUPABASE_ANON_KEY         = eyJ... (Project Settings → API → anon public)
//    The service role key bypasses RLS — KEEP IT SERVER-SIDE ONLY.
//
// 2. netlify.toml already has the redirect:
//      [[redirects]]
//        from = "/api/admin-set-password"
//        to   = "/.netlify/functions/admin-set-password"
//        status = 200
//
// REQUEST SHAPE
// -------------
// POST /api/admin-set-password
// Headers:
//   Authorization: Bearer <caller's Supabase session JWT>
// Body:
//   {
//     mode: 'create' | 'update' | 'profile' | 'reset',
//     // 'reset': { user_id } — emails that user a set-your-password link; the address is looked up here
//     password: '...',                  // required, ≥ 8 chars
//     // For 'create':
//     email: '...', full_name: '...', role: 'rep'|'admin_rep'|..., office_id?: ...,
//     // For 'update':
//     user_id: '<auth user uuid>',
//   }
//
// RESPONSE
// --------
// 200 { ok: true, user_id: '...' }
// 4xx { error: '...' }
//
// SECURITY
// --------
// We verify the caller's JWT against Supabase, then look up their
// profile row and require role ∈ {admin, admin_rep}. Without this check
// any authenticated user could escalate privileges by hitting this
// endpoint directly with their own JWT.

const { createClient } = require('@supabase/supabase-js');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'POST only' });
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ANON_KEY     = process.env.SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    return json(500, { error: 'Server missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY env vars' });
  }

  // ── Auth gate: verify the caller is signed in as an admin ───────────
  const jwt = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'Missing Authorization bearer token' });

  // Anon-key client just to verify the JWT belongs to a real user.
  const verifier = createClient(SUPABASE_URL, ANON_KEY);
  const { data: userRes, error: userErr } = await verifier.auth.getUser(jwt);
  if (userErr || !userRes?.user) return json(401, { error: 'Invalid session token' });
  const callerId = userRes.user.id;

  // Service-role client for the privileged work below.
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Confirm the caller's profile row carries an admin role.
  const { data: callerProfile, error: profErr } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', callerId)
    .maybeSingle();
  if (profErr) return json(500, { error: 'Profile lookup failed: ' + profErr.message });
  // User managers (per Isaac, Dec 14 2026: Office Staff - Office "needs the ability to add or inactivate users"): the
  // office_staff user type may CREATE a user here and nothing else. Not an admin, director or developer account; no
  // password or login-email change on anyone ('update' stays admin only); no pay, goal or commission field (those
  // are left at the database defaults for an admin to set). Active / inactive goes through the database function
  // user_manager_set_active, which holds the same rule. This function runs with the service key, so the check is here.
  const USER_MANAGER_ROLES = ['creative_director'];   // moved from office_staff (per Isaac, Dec 14 2026: the Creative Director role)
  const callerIsManager = !!callerProfile && USER_MANAGER_ROLES.includes(callerProfile.role);
  if (!callerProfile || !(['admin', 'admin_rep', 'admin_director'].includes(callerProfile.role) || callerIsManager)) {
    return json(403, { error: 'Admin role required' });
  }
  if (callerIsManager) {
    const { data: me2 } = await admin.from('profiles').select('is_active').eq('id', callerId).maybeSingle();
    if (me2 && me2.is_active === false) return json(403, { error: 'This account is inactive' });
  }
  // The Director of Inside Sales (admin_director, Dec 10 2026) is a sub-admin: it manages users, but never an admin
  // account. It cannot create an account with an admin role, and cannot change an admin's password or login email
  // (either would be a way to promote itself). This function runs with the service key, so the check lives here.
  const PRIV = ['admin', 'admin_rep', 'admin_director'];
  const callerIsDirector = callerProfile.role === 'admin_director';

  // ── Parse request body ─────────────────────────────────────────────
  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch (err) { return json(400, { error: 'Bad JSON: ' + err.message }); }

  const { mode, password } = body;
  if (!['create', 'update', 'profile', 'reset'].includes(mode)) {
    return json(400, { error: 'mode must be "create", "update", "profile" or "reset"' });
  }
  // mode 'reset' (per Isaac and Cam, Dec 29 2026: brand-new reps could not get in, and the Creative Director could not
  // send them a reset link because a user manager never sees login emails). Emails the user Supabase's own
  // set-your-password link. The address is looked up here from the login itself, never sent from the browser, and only
  // a masked copy goes back, so the caller still never sees it. Not on an admin account unless the caller is a full
  // admin. Sends only; nothing about the account changes.
  if (mode === 'reset') {
    const user_id = String(body.user_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(user_id)) return json(400, { error: 'user_id required' });
    const { data: tgt, error: tgtErr } = await admin.from('profiles').select('id, role').eq('id', user_id).maybeSingle();
    if (tgtErr) return json(500, { error: 'Profile lookup failed: ' + tgtErr.message });
    if (!tgt) return json(404, { error: 'User not found' });
    if ((callerIsManager || callerIsDirector) && PRIV.includes(String(tgt.role))) return json(403, { error: 'Only an admin can send an admin a reset link' });
    const { data: au, error: auErr } = await admin.auth.admin.getUserById(user_id);
    const email = au && au.user && au.user.email;
    if (auErr || !email) return json(404, { error: 'This user has no app login yet. An admin can create one with a password.' });
    const site = String(process.env.URL || '').replace(/\/$/, '');
    const { error: rsErr } = await admin.auth.resetPasswordForEmail(email, site ? { redirectTo: site } : undefined);
    if (rsErr) return json(/rate|limit|seconds/i.test(rsErr.message || '') ? 429 : 500, { error: /rate|limit|seconds/i.test(rsErr.message || '') ? 'A reset link was sent a moment ago. Wait a minute and try again.' : 'Could not send: ' + rsErr.message });
    const [u, d] = email.split('@');
    return json(200, { ok: true, user_id, sent_to: (u.slice(0, 1) + '***@' + (d || '')) });
  }
  if (callerIsManager && mode === 'update') return json(403, { error: 'Only an admin can change a password or login email' });
  // mode 'profile' (per Isaac, Dec 15 2026: "the creative director can have permission to edit profiles too"): a user
  // manager edits an existing user's IDENTITY fields. Anyone but an admin ("just not admins but they can edit anyone
  // else") and not their own account. They still cannot GIVE the admin, developer, auditor or Creative Director user
  // type (same rule as create). Never pay, goals, commission, login email, password or active state (those keep
  // their own paths). Only the fields listed below are read from the request; anything else in it is ignored.
  if (mode === 'profile') {
    if (!callerIsManager) return json(400, { error: 'Admins save profiles directly' });
    const BLOCKED = ['admin', 'admin_rep', 'admin_director', 'developer', 'auditor', 'creative_director'];
    const user_id = String(body.user_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(user_id)) return json(400, { error: 'user_id required' });
    if (user_id === callerId) return json(403, { error: 'Only an admin can change your own account' });
    const { data: tgt, error: tgtErr } = await admin.from('profiles').select('id, role').eq('id', user_id).maybeSingle();
    if (tgtErr) return json(500, { error: 'Profile lookup failed: ' + tgtErr.message });
    if (!tgt) return json(404, { error: 'User not found' });
    if (PRIV.includes(String(tgt.role))) return json(403, { error: 'Only an admin can change an admin account' });
    const p = body.profile || {}, o = {};
    if (typeof p.full_name === 'string') { const n = p.full_name.replace(/\s+/g, ' ').trim(); if (n.length < 1 || n.length > 120) return json(400, { error: 'Enter a name' }); o.full_name = n; }
    if (p.initials == null || (typeof p.initials === 'string' && p.initials.length <= 4)) { if ('initials' in p) o.initials = p.initials || null; }
    if ('avatar_url' in p && (p.avatar_url == null || (typeof p.avatar_url === 'string' && p.avatar_url.length <= 400000))) o.avatar_url = p.avatar_url || null;
    if ('phone' in p && (p.phone == null || (typeof p.phone === 'string' && p.phone.length <= 40))) o.phone = p.phone ? String(p.phone).trim() : null;
    if (typeof p.rep_type === 'string' && /^[a-z_]{1,40}$/.test(p.rep_type)) o.rep_type = p.rep_type;
    if ('office_id' in p && (p.office_id == null || Number.isInteger(Number(p.office_id)))) o.office_id = p.office_id == null ? null : Number(p.office_id);
    if ('fieldroutes_employee_id' in p) {
      if (p.fieldroutes_employee_id == null || p.fieldroutes_employee_id === '') o.fieldroutes_employee_id = null;
      else if (/^[0-9A-Za-z_-]{1,40}$/.test(String(p.fieldroutes_employee_id))) o.fieldroutes_employee_id = p.fieldroutes_employee_id;
    }
    if (typeof p.role === 'string' && p.role !== String(tgt.role)) {
      if (!/^[a-z_]{2,40}$/.test(p.role) || BLOCKED.includes(p.role)) return json(403, { error: 'Only an admin can give that user type' });
      o.role = p.role;
    }
    if (!Object.keys(o).length) return json(400, { error: 'Nothing to save' });
    const { error: upErr } = await admin.from('profiles').update(o).eq('id', user_id);
    if (upErr) return json(500, { error: 'Could not save: ' + upErr.message });
    return json(200, { ok: true, user_id });
  }
  // 'update' may change the password, the LOGIN EMAIL, or both. 'create'
  // always needs a password.
  const newEmail = typeof body.email === 'string' && mode === 'update' ? body.email.trim() : null;
  const hasPassword = typeof password === 'string' && password.length > 0;
  if (hasPassword && password.length < 8) {
    return json(400, { error: 'Password must be at least 8 characters' });
  }
  if (mode === 'create' && !hasPassword) {
    return json(400, { error: 'Password must be at least 8 characters' });
  }
  if (mode === 'update' && !hasPassword && !newEmail) {
    return json(400, { error: 'Nothing to update — provide a password and/or email' });
  }
  if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    return json(400, { error: 'Invalid email' });
  }

  try {
    if (mode === 'create') {
      const { email, full_name, role, office_id, initials, avatar_url, annual_revenue_goal } = body;
      if (!email)    return json(400, { error: 'email required for create' });
      if (!role)     return json(400, { error: 'role required for create' });
      if (callerIsDirector && PRIV.includes(String(role))) return json(403, { error: 'Only an Admin can create an admin account' });
      if (callerIsManager && (PRIV.includes(String(role)) || ['developer', 'auditor', 'creative_director'].includes(String(role)))) return json(403, { error: 'Only an Admin can create an admin, developer, auditor or Creative Director account' });
      // A user manager's new user: the identity fields only, written here with the service key (a user manager cannot
      // write the profiles table). Pay and goal fields are not accepted from them.
      const mgrPatch = callerIsManager ? (() => { const p = body.profile || {}, o = {};
        if (typeof p.rep_type === 'string' && /^[a-z_]{1,40}$/.test(p.rep_type)) o.rep_type = p.rep_type;
        if (p.phone == null || (typeof p.phone === 'string' && p.phone.length <= 40)) o.phone = p.phone ? String(p.phone).trim() : null;
        if (p.fieldroutes_employee_id != null && /^[0-9A-Za-z_-]{1,40}$/.test(String(p.fieldroutes_employee_id))) o.fieldroutes_employee_id = p.fieldroutes_employee_id;
        return o; })() : null;
      const stampMgr = async (uid) => { if (!mgrPatch || !uid || !Object.keys(mgrPatch).length) return null;
        const { error } = await admin.from('profiles').update(mgrPatch).eq('id', uid); return error ? error.message : null; };

      // Refresh the pending_invites row so the existing handle_new_user
      // trigger picks up the latest profile metadata when it copies
      // into `profiles`. Same shape the OTP flow upserts.
      const { error: pendingErr } = await admin.from('pending_invites').upsert({
        email,
        full_name: full_name || '',
        role,
        office_id:           office_id ?? null,
        initials:            initials ?? null,
        avatar_url:          avatar_url ?? null,
        annual_revenue_goal: callerIsManager ? null : (annual_revenue_goal ?? null),
        created_by:          callerId,
      }, { onConflict: 'email' });
      if (pendingErr) return json(500, { error: 'pending_invites upsert failed: ' + pendingErr.message });

      // Create the auth user with the password directly — email_confirm
      // skips the magic-link confirmation step so the rep can sign in
      // immediately with email + password.
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: full_name || '' },
      });
      if (createErr) {
        const dup = /already.+(registered|exists)/i.test(createErr.message || '');
        if (!dup) return json(500, { error: 'createUser failed: ' + createErr.message });
        // Duplicate email. Two very different situations land here:
        //   a) a REAL app user with this email exists -> genuine duplicate,
        //      the admin should edit that user instead; or
        //   b) an ORPHANED login: auth.users has the email but no profiles
        //      row behind it (half-finished invite, deleted profile). The
        //      Users screen shows such a person as "In CRM", so the admin
        //      is TOLD to edit a user that does not exist anywhere in the
        //      UI - an unwinnable loop (Titus Atkins, Aug 2026).
        // Distinguish them, and ADOPT the orphan: set the password on the
        // existing login and build the profile as if create had succeeded.
        // generateLink is the supported way to resolve email -> auth user
        // without paging the whole user list.
        const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({ type: 'recovery', email });
        const orphanUid = linkData && linkData.user && linkData.user.id;
        if (linkErr || !orphanUid) {
          return json(409, { error: 'A login already exists for ' + email + ' — open that user and use Edit to change their password or details instead.' });
        }
        const { data: existingProf } = await admin.from('profiles').select('id, full_name, email').eq('id', orphanUid).maybeSingle();
        if (existingProf) {
          // Hand back WHO owns the login so the client can open their editor
          // directly instead of telling the admin to go find a user that may
          // be filed under a different name/email (Dom Polk, Aug 2026: the
          // profile's email had drifted from the auth email, so the Users
          // screen showed his CRM row as unmatched while the profile hid
          // under another tab).
          return json(409, {
            error: 'A login already exists for ' + email + ' (' + (existingProf.full_name || 'unnamed') + ') — opening that user.',
            existing_user_id: existingProf.id,
            existing_name: existingProf.full_name || '',
            existing_profile_email: existingProf.email || '',
          });
        }
        const { error: adoptErr } = await admin.auth.admin.updateUserById(orphanUid, { password, email_confirm: true, user_metadata: { full_name: full_name || '' } });
        if (adoptErr) return json(500, { error: 'Found an orphaned login for ' + email + ' but could not set its password: ' + adoptErr.message });
        const { error: adoptProfErr } = await admin.from('profiles').upsert({
          id: orphanUid, email, full_name: full_name || '', role,
          office_id: office_id ?? null, initials: initials ?? null,
          avatar_url: avatar_url ?? null,
          annual_revenue_goal: annual_revenue_goal ?? 0,
        }, { onConflict: 'id' });
        if (adoptProfErr) return json(500, { error: 'Orphaned login adopted but the profile row failed: ' + adoptProfErr.message + ' — re-save this user.' });
        console.log('[admin-set-password] adopted orphaned auth user ' + orphanUid + ' for ' + email);
        const adoptWarn = await stampMgr(orphanUid);
        return json(200, { ok: true, user_id: orphanUid, adopted: true, ...(adoptWarn ? { warning: adoptWarn } : {}) });
      }

      // Post-verify: the handle_new_user trigger should have produced the
      // profiles row. If it didn't (trigger error / legacy path), build it
      // here with the service role so "Created" can never be a lie.
      const uid = created.user?.id;
      if (uid) {
        const { data: prow } = await admin.from('profiles').select('id').eq('id', uid).maybeSingle();
        if (!prow) {
          const { error: healErr } = await admin.from('profiles').upsert({
            id: uid, email, full_name: full_name || '', role,
            office_id: office_id ?? null, initials: initials ?? null,
            avatar_url: avatar_url ?? null,
            annual_revenue_goal: annual_revenue_goal ?? 0,
          }, { onConflict: 'id' });
          if (healErr) return json(500, { error: 'Login created but the profile row failed: ' + healErr.message + ' — fix and re-save this user.' });
        }
      }

      const mgrWarn = await stampMgr(uid);
      return json(200, { ok: true, user_id: uid, ...(mgrWarn ? { warning: mgrWarn } : {}) });
    }

    // mode === 'update' — password and/or LOGIN EMAIL. Changing the email
    // here updates auth.users (what the login screen checks) with
    // email_confirm so the rep can sign in with the new address instantly —
    // no confirmation round-trip. The profiles row is synced to match so
    // the app and the login can never disagree again (per Isaac: the app
    // email is the source of truth, not whatever FieldRoutes had).
    const { user_id } = body;
    if (!user_id) return json(400, { error: 'user_id required for update' });
    if (callerIsDirector) {
      const { data: tgt, error: tgtErr } = await admin.from('profiles').select('id, role').eq('id', user_id).maybeSingle();
      if (tgtErr) return json(500, { error: 'Profile lookup failed: ' + tgtErr.message });
      if (!tgt || PRIV.includes(String(tgt.role))) return json(403, { error: 'Only an Admin can change an admin account' });
    }
    const patch = {};
    if (hasPassword) patch.password = password;
    if (newEmail) { patch.email = newEmail; patch.email_confirm = true; }
    const { error: updErr } = await admin.auth.admin.updateUserById(user_id, patch);
    if (updErr) {
      // Edge case (per Isaac): a profile row can exist with NO auth login
      // behind it. A password "update" silently goes nowhere — surface it
      // plainly so the admin uses the create path instead.
      const nf = /not.?found/i.test(updErr.message || '');
      return json(nf ? 404 : 500, { error: nf
        ? 'No LOGIN exists for this user yet — their profile has no auth account. Use "Add user" (create with password) for this person instead.'
        : 'updateUserById failed: ' + updErr.message });
    }
    if (newEmail) {
      const { error: profErr2 } = await admin.from('profiles').update({ email: newEmail }).eq('id', user_id);
      if (profErr2) return json(500, { error: 'auth email updated but profile email failed: ' + profErr2.message });
    }
    return json(200, { ok: true, user_id, email: newEmail || undefined });
  } catch (err) {
    return json(500, { error: 'Unexpected: ' + (err.message || String(err)) });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
