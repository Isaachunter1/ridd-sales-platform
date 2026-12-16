// JOIN (manager invite link) — per Isaac, Dec 15 2026: each manager has a
// sign-up link; whoever signs up through it gets an account right away and is
// placed on that manager's team. The link is /?join=<token>. Everything that
// matters is checked by /api/team-join; this screen is only the form.
function joinTokenFromUrl() {
  try { const t = new URLSearchParams(window.location.search).get('join') || ''; return /^[A-Za-z0-9_-]{20,80}$/.test(t) ? t : ''; } catch { return ''; }
}
function mountAuthOrJoin() { const t = joinTokenFromUrl(); if (t) mountJoin(t); else mountAuth(); }
function mountJoin(token) {
  const MONO = "'IBM Plex Mono', ui-monospace, monospace";
  const labelStyle = { fontFamily: MONO, letterSpacing: '.22em', color: 'rgba(0,0,0,.7)' };
  const fieldStyle = { border: 0, borderBottom: '1px solid rgba(0,0,0,.3)', background: 'transparent', color: '#000', outline: 'none', borderRadius: 0, fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif' };
  const field = (name, label, attrs) => el('label', { class: 'block' },
    el('span', { class: 'block text-[11px] uppercase', style: labelStyle }, label),
    el('input', { name, class: 'door-field w-full mt-2 pb-2 text-base', style: fieldStyle, ...attrs }));
  const heading = el('p', { class: 'text-[11px] uppercase', style: { fontFamily: MONO, letterSpacing: '.24em', color: '#000' } }, 'Create your account');
  const sub = el('p', { class: 'text-[10px] uppercase', style: { fontFamily: MONO, letterSpacing: '.08em', lineHeight: '1.6', color: 'rgba(0,0,0,.7)', marginTop: '-12px' } }, 'Checking your invite…');
  const errLine = el('div', { class: 'font-semibold py-1 pl-3', style: { display: 'none', fontSize: '14px', color: '#000', borderLeft: '2px solid #DF643A', lineHeight: '1.5' } });
  const fail = (m) => { errLine.textContent = m; errLine.style.display = 'block'; };
  const submitBtn = el('button', { type: 'submit', class: 'w-full uppercase cursor-pointer', disabled: true, style: { background: '#000', color: '#fff', fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif', fontWeight: 600, fontSize: '1.375rem', lineHeight: 1, letterSpacing: '.03em', padding: '16px 24px', border: 0, borderRadius: 0 } }, 'Create account');
  const toLogin = () => { try { history.replaceState(null, '', window.location.pathname); } catch { /* keep */ } mountAuth(); };
  const loginBtn = el('button', { type: 'button', class: 'text-[10px] uppercase self-start', style: { fontFamily: MONO, letterSpacing: '.18em', color: 'rgba(0,0,0,.7)', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }, onclick: toLogin }, 'Already have an account? Sign in');
  const plate = (label, dark, onclick) => el('button', { type: 'button', class: 'w-full uppercase cursor-pointer', onclick, style: { background: dark ? '#000' : '#fff', color: dark ? '#fff' : '#000', border: '1px solid #000', fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif', fontWeight: 600, fontSize: '1rem', lineHeight: 1.1, letterSpacing: '.03em', padding: '14px 16px', borderRadius: 0 } }, label);
  const isYou = el('div', { class: 'flex-col gap-2', style: { display: 'none' } },
    plate('Yes, that\u2019s me \u2014 sign in', true, () => toLogin()),
    plate('No, I\u2019m someone else', false, () => { form.dataset.confirmNew = '1'; isYou.style.display = 'none'; submitBtn.style.display = ''; errLine.style.display = 'none'; form.requestSubmit(); }));
  const post = async (payload) => {
    const res = await fetch('/api/team-join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { const er = new Error(out.error || ('Sign-up failed (' + res.status + ')')); er.confirmName = !!out.confirm_name; throw er; }
    return out;
  };
  const form = el('form', { method: 'post', action: '#', novalidate: true, class: 'w-full flex flex-col gap-6', style: { maxWidth: '320px', color: '#000' },
    onsubmit: async (e) => {
      e.preventDefault();
      errLine.style.display = 'none';
      const full_name = (form.full_name.value || '').replace(/\s+/g, ' ').trim();
      const email = (form.email.value || '').trim();
      const phone = (form.phone.value || '').trim();
      const password = form.password.value || '';
      if (full_name.length < 3 || !/\s/.test(full_name)) return fail('Enter your first and last name.');
      if (!/\S+@\S+\.\S+/.test(email)) return fail('Enter your email address.');
      const missing = passwordPolicyErrors(password);
      if (missing.length) return fail('Password needs: ' + missing.join(' · ').toLowerCase() + '.');
      if ((form.confirm.value || '') !== password) return fail('The two passwords don’t match.');
      submitBtn.disabled = true; submitBtn.innerHTML = '<span class="spinner"></span>';
      try {
        await post({ action: 'join', token, full_name, email, phone, password, ...(form.dataset.confirmNew === '1' ? { confirm_new: true } : {}) });
        // Account exists: sign in the same lock-free way the login screen does.
        const t = await fetch(CFG.SUPABASE_URL + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: CFG.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
        const fresh = t.ok ? await t.json().catch(() => null) : null;
        try { history.replaceState(null, '', window.location.pathname); } catch { /* keep */ }
        if (!fresh || !fresh.access_token) { toast('Account created — sign in with your email and password.', 'success'); mountAuth(); return; }
        authStoreSession(fresh);
        try { localStorage.setItem('ridd_last_auth_v1', String(Date.now())); sessionStorage.setItem('ridd_fresh_login', '1'); } catch { /* private mode */ }
        submitBtn.innerHTML = '✓ Account created';
        // Per Cam (via Isaac, Dec 15 2026): the login is shared but the session is not, so they go to whyridd.com's own login, which drops them on the checklist (/account) after.
        setTimeout(() => location.replace('https://whyridd.com/market/login?next=/account'), 600);
      } catch (err) {
        fail(err.message || 'Something went wrong — try again.');
        submitBtn.disabled = false; submitBtn.textContent = 'Create account';
        // Same full name already on this team: ask before making a second account.
        if (err.confirmName) { submitBtn.style.display = 'none'; isYou.style.display = 'flex'; }
      }
    } },
    heading, sub,
    field('full_name', 'Full name', { type: 'text', autocomplete: 'name', autocapitalize: 'words', placeholder: 'First and last name' }),
    field('email', 'Email', { type: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'you@email.com' }),
    field('phone', 'Phone', { type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: 'Optional' }),
    field('password', 'Password', { type: 'password', autocomplete: 'new-password', autocapitalize: 'off', placeholder: '8+ characters, a capital, a symbol' }),
    field('confirm', 'Confirm password', { type: 'password', autocomplete: 'new-password', autocapitalize: 'off', placeholder: '••••••••' }),
    submitBtn, errLine, isYou, loginBtn);
  mount(el('main', { class: 'flex flex-col w-full', style: { position: 'fixed', inset: '0', overflowY: 'auto', overscrollBehavior: 'none', WebkitOverflowScrolling: 'touch', background: '#fff', color: '#000', padding: '20px 20px', zIndex: '50' } },
    el('header', { class: 'flex items-center justify-center' }, (typeof riddmadeWordmark === 'function') ? riddmadeWordmark(150) : el('div', { class: 'font-display text-2xl' }, 'RIDDMADE')),
    el('div', { class: 'flex flex-1 flex-col items-center justify-center', style: { padding: '64px 0' } }, form)));
  post({ action: 'check', token })
    .then((o) => { sub.textContent = (o.manager ? o.manager + ' · ' : '') + 'Team ' + o.team; submitBtn.disabled = false; })
    .catch((e) => { sub.textContent = ''; fail(e.message || 'This invite link is not valid.'); });
}

// ── Admin side ───────────────────────────────────────────────────────────
// Links for one manager (Settings → Users → the manager → Teams led).
function teamInviteUrl(token) { return window.location.origin + '/?join=' + token; }
function teamInviteNewToken() {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// The teams a partner's links cover: the team they are assigned to in Manage Teams plus anything under "Teams led"
// (per Isaac, Dec 15 2026: partners are assigned to the team they manage). The owners' RIDD team is left out.
function managerInviteTeams(profile) {
  if (!profile) return [];
  const own = getRepTeam(profile.full_name) || '';
  const set = new Set(partnerTeamsOf(profile.id));
  if (own) set.add(own);
  return [...set].filter(t => t && !(typeof isOwnerTeam === 'function' && isOwnerTeam(t)));
}
function teamInviteLinksBox(managerId, opts = {}) {
  const ro = !!opts.readOnly;   // the manager's own view (Settings → Goals): copy only
  const host = el('div', { class: 'flex flex-col gap-1.5' });
  if (typeof DEMO !== 'undefined' && DEMO) return host;
  let links = null;
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); toast('Invite link copied', 'success'); } catch { window.prompt('Copy this invite link', url); } };
  const draw = () => {
    host.innerHTML = '';
    const _mp = (state.profile && state.profile.id === managerId) ? state.profile : (state.allProfiles || []).find(x => x.id === managerId);
    const teams = [...new Set([...managerInviteTeams(_mp || { id: managerId }), ...((links || []).map(l => l.team))])];
    if (links === null) { host.append(el('span', { class: 'text-[11px] text-muted-' }, 'Loading…')); return; }
    if (!teams.length) { host.append(el('span', { class: 'text-[11px] text-muted-' }, ro ? 'No team is assigned to you yet.' : 'Assign this partner to a team in Manage Teams first.')); return; }
    teams.forEach(team => {
      const l = links.find(x => x.team === team);
      host.append(el('div', { class: 'flex items-center gap-2 text-[12px]' },
        el('span', { class: 'font-semibold flex-1 min-w-0 truncate' }, team),
        (l && !ro) ? el('span', { class: 'text-[11px] text-muted-' }, (l._n || 0) + ' signed up') : null,
        (l && ro && !l.active) ? el('span', { class: 'text-[11px] text-muted-' }, 'Switched off') : null,
        (!l && ro) ? el('span', { class: 'text-[11px] text-muted-' }, 'Not ready yet') : null,
        (l && !ro) ? el('button', { type: 'button', class: 'rounded-full px-2.5 py-1 text-[11px] font-semibold border', style: { borderColor: 'var(--border-2)', color: l.active ? 'var(--text)' : 'var(--text-muted)' },
          onclick: async () => { const { error } = await supabase.from('manager_invite_links').update({ active: !l.active }).eq('id', l.id); if (error) { toast(error.message, 'error'); return; } l.active = !l.active; draw(); } }, l.active ? 'On' : 'Off') : null,
        (ro && (!l || !l.active)) ? null : el('button', { type: 'button', class: 'rounded-full px-2.5 py-1 text-[11px] font-semibold border', style: { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' },
          onclick: async () => {
            if (l) { copy(teamInviteUrl(l.token)); return; }
            const row = { token: teamInviteNewToken(), manager_id: managerId, team, created_by: state.profile && state.profile.id };
            const { data, error } = await supabase.from('manager_invite_links').insert(row).select().single();
            if (error) { toast('Could not make the link: ' + error.message, 'error'); return; }
            links.push(data); draw(); copy(teamInviteUrl(data.token));
          } }, l ? 'Copy link' : 'Create link')));
    });
  };
  draw();
  (async () => {
    const { data, error } = await supabase.from('manager_invite_links').select('*').eq('manager_id', managerId);
    if (error) { host.innerHTML = ''; host.append(el('span', { class: 'text-[11px] text-muted-' }, 'Invite links are not set up yet.')); return; }
    links = data || [];
    if (!ro) try { const { data: s } = await supabase.from('manager_invite_signups').select('link_id').eq('manager_id', managerId); for (const l of links) l._n = (s || []).filter(x => x.link_id === l.id).length; } catch { /* count only */ }
    draw();
  })();
  host._redraw = draw;
  return host;
}
// A manager's own links, shown to them under Settings → Goals (per Isaac, Dec 15 2026).
function myTeamInviteCard() {
  if (!state.profile || state.profile.role !== 'rep_partner' || (typeof DEMO !== 'undefined' && DEMO)) return null;
  return el('div', { class: 'card p-4 flex flex-col gap-3' }, el('h3', { class: 'text-sm font-bold' }, 'Team invite links'), teamInviteLinksBox(state.profile.id, { readOnly: true }));
}
// Every partner / team lead gets a link for each team they lead, made by the first admin session that sees one
// missing. An existing link (on or off) is never touched.
async function ensureManagerInviteLinks() {
  if ((typeof DEMO !== 'undefined' && DEMO) || !state.profile || !isAdminRole(state.profile.role)) return;
  const want = [];
  for (const p of (state.allProfiles || [])) {
    if (!p || p.is_active === false || p.role !== 'rep_partner') continue;   // partners only (per Isaac, Dec 15 2026)
    for (const team of managerInviteTeams(p)) want.push({ manager_id: p.id, team });
  }
  if (!want.length) return;
  const { data, error } = await supabase.from('manager_invite_links').select('manager_id, team');
  if (error) return;
  const have = new Set((data || []).map(l => l.manager_id + '|' + l.team));
  const rows = want.filter(w => !have.has(w.manager_id + '|' + w.team)).map(w => ({ ...w, token: teamInviteNewToken(), created_by: state.profile.id }));
  if (rows.length) await supabase.from('manager_invite_links').upsert(rows, { onConflict: 'manager_id,team', ignoreDuplicates: true });
}
// A team renamed in Manage Teams keeps its invite links and the sign-ups made through them (per Isaac, Dec 16 2026: "team
// names be dynamic"). Both tables store the name as text, so the rename is written to them too. Best effort and safe to
// repeat. If the partner already has a link under the new name (made automatically before this ran), the old row is left as
// it is and Settings → Users shows both: switch the old one Off.
async function renameTeamInviteRecords(oldName, newName) {
  if ((typeof DEMO !== 'undefined' && DEMO) || !state.profile || !isAdminRole(state.profile.role) || !oldName || !newName || oldName === newName) return;
  try {
    const { data: links } = await supabase.from('manager_invite_links').select('id, manager_id').eq('team', oldName);
    if (links && links.length) {
      const { data: have } = await supabase.from('manager_invite_links').select('manager_id').eq('team', newName);
      const taken = new Set((have || []).map(r => r.manager_id));
      for (const l of links) { if (!taken.has(l.manager_id)) await supabase.from('manager_invite_links').update({ team: newName }).eq('id', l.id); }
    }
    await supabase.from('manager_invite_signups').update({ team: newName }).eq('team', oldName);
  } catch { /* the rename itself already happened; the links can be fixed by hand */ }
}
// Place link sign-ups on their manager's team. Runs in an admin session after the team config has loaded from the
// server, and goes through the normal Manage Teams save. A rep who already has a team is left where they are.
async function applyTeamInviteSignups() {
  if ((typeof DEMO !== 'undefined' && DEMO) || !state.profile || !isAdminRole(state.profile.role)) return;
  if (!state._indCfgServerCounts || !(state._indCfgServerCounts.reps > 0)) return;   // teams not confirmed loaded: never write
  const { data, error } = await supabase.from('manager_invite_signups').select('profile_id, team, full_name').is('applied_at', null).limit(200);
  if (error || !data || !data.length) return;
  const teams = new Set(allTeamNames());
  const done = [];
  for (const s of data) {
    if (!s.full_name || !teams.has(s.team)) continue;   // team renamed or emptied: stays pending for Manage Teams
    if (!getRepTeam(s.full_name)) setRepTeam(s.full_name, s.team);
    done.push(s.profile_id);
  }
  if (!done.length) return;
  await saveIndicatorConfigToSupabase();
  if (typeof _indCfgDirty === 'function' && _indCfgDirty()) return;   // the save did not land: leave them pending and try again next load
  await supabase.from('manager_invite_signups').update({ applied_at: new Date().toISOString(), applied_by: state.profile.id }).in('profile_id', done);
}
