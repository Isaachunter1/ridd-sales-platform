// ┌─ src/pay/close-rates.js ─────────────────────────────────────────────────
// │ Close rates from Plaibook (per Isaac, Nov 7): the Sales team page's own
// │ number per rep — sold ÷ qualified — keyed by the rep's NAME as Plaibook's
// │ roster shows it. Isaac only pays Plaibook seats for the reps he wants a
// │ close rate on, so a rep with no Plaibook row has NO close rate: the stub
// │ shows "No Close Rate" and the close-rate bonus never pays for them. The
// │ hand-kept close_rate_target on the profile is retired — no fallback.
// │
// │ Stored in app_settings.close_rates:
// │   { source: 'plaibook', window: { start, end, label }, pulled_at,
// │     reps: { '<name, lower-case>': { name, rate (0–1), sold, qualified, revenue } },
// │     aliases: { '<app name, lower-case>': '<plaibook name, lower-case>' } }
// │ Filled from Configurations → Commission rules → Close rates (paste the
// │ Plaibook rows, or Claude writes them from the Plaibook connection).
// │ Part of the app.js bundle (app/src/bundle.order.js).
// └────────────────────────────────────────────────────────────────────────
function _closeRatesStore() {
  if (typeof DEMO !== 'undefined' && DEMO) return state._closeRates || (state._closeRates = { source: 'plaibook', reps: {}, aliases: {} });
  if (state._closeRates === undefined) {
    state._closeRates = null;
    if (typeof supabase !== 'undefined' && supabase) supabase.from('app_settings').select('value, updated_at').eq('key', 'close_rates').maybeSingle().then(({ data }) => {
      (state._settingsSeen = state._settingsSeen || {}).close_rates = (data && data.updated_at) || null;
      state._closeRates = Object.assign({ source: 'plaibook', reps: {}, aliases: {} }, (data && data.value) || {});
      mountApp();
    }).catch(() => { state._closeRates = { source: 'plaibook', reps: {}, aliases: {} }; });
  }
  return state._closeRates;
}
const _crKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
// Matching an app user to a Plaibook rep (per Isaac, Nov 11 — "match the sales reps up from Plaibook to the same
// users making sales on the TV display"): exact name, then the saved alias (Configurations → Close rates), then
// the names with spaces and punctuation ignored ("Pere LeSueur" ↔ "Pere Le Sueur"). Returns the row's key, or null.
const _crLoose = (s) => _crKey(s).replace(/[^a-z0-9]/g, '');
function _crMatchKey(reps, aliases, fullName) {
  if (!reps) return null;
  const k = _crKey(fullName);
  if (reps[k]) return k;
  const a = (aliases || {})[k]; if (a && reps[a]) return a;
  const loose = _crLoose(fullName); if (!loose) return null;
  const hit = Object.keys(reps).find(x => _crLoose(x) === loose);
  return hit || null;
}

// The TV Display's copy (per Isaac, Nov 11): app_settings.close_rates_tv holds the same pull once per board
// range — { tz, pulled_at, seats, windows: { today: { start, end, label, reps: {…} }, … } } — written hourly by
// the Cloud Run job (server/services/pay/jobs/plaibook-close-rates.js). Only the board loads it (it is big).
function _closeRatesTvStore() {
  if (typeof DEMO !== 'undefined' && DEMO) return state._closeRatesTv || (state._closeRatesTv = { windows: {}, seats: [] });
  if (state._closeRatesTv === undefined) {
    state._closeRatesTv = null;
    if (typeof supabase !== 'undefined' && supabase) supabase.from('app_settings').select('value, updated_at').eq('key', 'close_rates_tv').maybeSingle().then(({ data }) => {
      state._closeRatesTv = Object.assign({ windows: {}, seats: [] }, (data && data.value) || {});
      state._closeRatesTvAt = Date.now();
      mountApp();
    }).catch(() => { state._closeRatesTv = { windows: {}, seats: [] }; });
  } else if (state._closeRatesTv && state._closeRatesTvAt && Date.now() - state._closeRatesTvAt > 10 * 60 * 1000) { state._closeRatesTv = undefined; return _closeRatesTvStore(); }   // the board runs for days: re-read every 10 min
  return state._closeRatesTv;
}

// Department close rate by month (per Isaac, Nov 11 — Marketing → Metrics): app_settings.close_rates_dept =
// { pulled_at, months: { 'YYYY-MM': { rate, sold, qualified, opportunities, revenue } } }, hourly from the job.
function _closeRatesDeptStore() {
  if (typeof DEMO !== 'undefined' && DEMO) return state._closeRatesDept || (state._closeRatesDept = { months: {} });
  if (state._closeRatesDept === undefined) {
    state._closeRatesDept = null;
    if (typeof supabase !== 'undefined' && supabase) supabase.from('app_settings').select('value').eq('key', 'close_rates_dept').maybeSingle().then(({ data }) => {
      state._closeRatesDept = Object.assign({ months: {} }, (data && data.value) || {});
      mountApp();
    }).catch(() => { state._closeRatesDept = { months: {} }; });
  }
  return state._closeRatesDept;
}

// Loyalty save rates by rep and month (per Isaac, Dec 3 — scorecards): app_settings.save_rates =
// { source: 'revhawk', pulled_at, months: { 'YYYY-MM': { reps: { '<name, lower-case>': { name, saves, cancels, rate } } } } },
// written every 3 hours by the Cloud Run job (server/services/pay/jobs/loyalty-save-rates.js).
function _saveRatesStore() {
  if (typeof DEMO !== 'undefined' && DEMO) return state._saveRates || (state._saveRates = { months: {} });
  if (state._saveRates === undefined) {
    state._saveRates = null;
    if (typeof supabase !== 'undefined' && supabase) supabase.from('app_settings').select('value').eq('key', 'save_rates').maybeSingle().then(({ data }) => {
      state._saveRates = Object.assign({ months: {} }, (data && data.value) || {});
      mountApp();
    }).catch(() => { state._saveRates = { months: {} }; });
  }
  return state._saveRates;
}

// Admin "run it now" (Dec 10 2026): kicks the server's save job and reloads what it wrote. The server's own answer is
// shown when it fails, so it is plain whether the job is missing from the server, could not reach RevHawk, or ran.
async function _saveRatesKick(btn) {
  if (typeof DEMO !== 'undefined' && DEMO) { toast('Demo mode: nothing to run', 'warn'); return; }
  const orig = btn.textContent; btn.textContent = 'Running\u2026 (up to a minute)'; btn.disabled = true;
  try {
    const headers = typeof _apiAuthHeaders === 'function' ? await _apiAuthHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' };
    const r = await fetch('/api/jobs/loyalty-save-rates', { method: 'POST', headers, body: '{}' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error((j && (j.message || j.error)) || ('HTTP ' + r.status));
    state._saveRates = undefined;
    toast('Save job ran. Loading what it wrote\u2026', 'success'); mountApp();
  } catch (e) { toast('Save job did not run: ' + (e && e.message || e), 'error'); btn.textContent = orig; btn.disabled = false; }
}

// The rep's Plaibook close rate, or null = no seat in Plaibook → No Close Rate.
// With a board range id (today … this_year) the TV copy answers for THAT range: a seated rep with nothing
// qualified in the range comes back with rate null and 0 / 0 (shown as "—", not "No close rate").
function repCloseRate(repOrId, rangeId) {
  const prof = typeof repOrId === 'string' ? ((state.allProfiles || []).find(p => p.id === repOrId) || (state.profile && state.profile.id === repOrId ? state.profile : null)) : repOrId;
  const S = _closeRatesStore();
  if (!prof || !S || !S.reps) return null;
  const k = _crMatchKey(S.reps, S.aliases, prof.full_name);
  if (rangeId) {
    const TV = _closeRatesTvStore();
    const W = TV && TV.windows && TV.windows[rangeId];
    if (W && W.reps) {
      const hit = (k && W.reps[k]) || W.reps[_crMatchKey(W.reps, S.aliases, prof.full_name)] || null;
      if (hit) { const rate = Number(hit.rate); return { rate: Number.isFinite(rate) ? rate : null, sold: Number(hit.sold) || 0, qualified: Number(hit.qualified) || 0, name: hit.name || prof.full_name, window: { start: W.start, end: W.end, label: W.label, id: W.id }, pulledAt: TV.pulled_at || null, lists: hit, rangeId }; }
      if (!k) return null;   // no seat at all
      return { rate: null, sold: 0, qualified: 0, name: prof.full_name, window: { start: W.start, end: W.end, label: W.label, id: W.id }, pulledAt: TV.pulled_at || null, lists: { closed: [], closed_n: 0, qualified_not_closed: [], qualified_not_closed_n: 0, unqualified: [], unqualified_n: 0 }, rangeId };
    }
    // TV copy not pulled yet for this range → fall through to the pay window, labelled as such.
  }
  const hit = k ? S.reps[k] : null;
  if (!hit || !Number.isFinite(Number(hit.rate))) return null;
  return { rate: Number(hit.rate), sold: Number(hit.sold) || 0, qualified: Number(hit.qualified) || 0, name: hit.name || prof.full_name, window: S.window || null, pulledAt: S.pulled_at || null, lists: hit };
}
// ── Loyalty reps: the backend bonus reads their SAVE rate, not a close rate (per Isaac, Dec 14 2026: "for loyalty
// reps, lets pay out their backend on save rate instead of close rate. Same metrics. > 50% is 2%. 60% is 3%. Pull
// this automatically from revhawk"). The rate is RevHawk's saves ÷ (saves + cancels), the same number the scorecard
// shows, from app_settings.save_rates (the save job writes it by month). The tiers are the close-rate tiers.
// Window: the months the backend run covers. Until the backend goes monthly that is this quarter to date; from then
// on, the last full month. Saves and cancels are added across the months, then divided (not an average of rates).
function _bonusRateMonths(now) {
  const n = now || new Date(), ym = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  if (typeof backendIsMonthly === 'function' && backendIsMonthly(n)) {
    const d = new Date(n.getFullYear(), n.getMonth() - 1, 1);
    return { months: [ym(d)], label: d.toLocaleString('en-US', { month: 'long', year: 'numeric' }) };
  }
  const q0 = Math.floor(n.getMonth() / 3) * 3, months = [];
  for (let m = q0; m <= n.getMonth(); m++) months.push(ym(new Date(n.getFullYear(), m, 1)));
  return { months, label: 'Q' + (q0 / 3 + 1) + ' ' + n.getFullYear() + ' to date' };
}
function repSaveRate(repOrId, now) {
  const prof = typeof repOrId === 'string' ? ((state.allProfiles || []).find(p => p.id === repOrId) || (state.profile && state.profile.id === repOrId ? state.profile : null)) : repOrId;
  const S = _saveRatesStore();
  if (!prof || !S || !S.months) return null;
  const W = _bonusRateMonths(now);
  let saves = 0, cancels = 0, seen = 0;
  for (const m of W.months) {
    const M = S.months[m]; if (!M || !M.reps) continue;
    const k = _crMatchKey(M.reps, {}, prof.full_name), hit = k ? M.reps[k] : null;
    if (!hit) continue;
    saves += Number(hit.saves) || 0; cancels += Number(hit.cancels) || 0; seen++;
  }
  if (!seen || !(saves + cancels > 0)) return null;   // nothing on record in the window → no rate, and no bonus
  return { kind: 'save', rate: Math.round(saves / (saves + cancels) * 10000) / 10000, sold: saves, qualified: saves + cancels, saves, cancels,
    name: prof.full_name, window: { label: W.label, months: W.months }, pulledAt: S.pulled_at || null };
}
// The rate that picks a rep's backend bonus tier: a Loyalty rep's save rate, anyone else's Plaibook close rate.
function repBonusRate(repOrId, now) {
  const prof = typeof repOrId === 'string' ? ((state.allProfiles || []).find(p => p.id === repOrId) || (state.profile && state.profile.id === repOrId ? state.profile : null)) : repOrId;
  if (prof && typeof _isLoyaltyProfile === 'function' && _isLoyaltyProfile(prof)) return repSaveRate(prof, now);
  const r = repCloseRate(prof || repOrId);
  return r ? Object.assign({ kind: 'close' }, r) : null;
}
const repBonusRateIsSave = (repOrId) => { const prof = typeof repOrId === 'string' ? (state.allProfiles || []).find(p => p.id === repOrId) : repOrId; return !!prof && typeof _isLoyaltyProfile === 'function' && _isLoyaltyProfile(prof); };
// Used by every pay path (stub, pay run, commission view): the value of the rate above, or null = no bonus.
const repCloseRateValue = (repOrId) => { const r = repBonusRate(repOrId); return r ? r.rate : null; };
function closeRateLabel(repOrId) {
  const r = repCloseRate(repOrId);
  return r ? Math.round(r.rate * 1000) / 10 + '%' : 'No Close Rate';
}

// Configurations card: every Office Staff rep against the Plaibook rows, plus a paste box to refresh them.
function closeRatesCard() {
  if (!isAdminRole(state.profile?.role)) return null;
  const S = _closeRatesStore();
  const reps = (state.allProfiles || []).filter(p => p.is_active !== false && !['auditor', 'disabled'].includes(p.role) && (typeof repTypeGroup === 'function' ? repTypeGroup(p) === 'office' : true))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  const muted = { color: 'var(--text-muted)' };
  const th = (t, r) => el('th', { class: 'px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold ' + (r ? 'text-right' : 'text-left'), style: muted }, t);
  const td = (t, r, st) => el('td', { class: 'px-2 py-1.5 tabular-nums ' + (r ? 'text-right' : ''), style: st || {} }, t);
  const matchedKeys = new Set(reps.map(p => S && _crMatchKey(S.reps, S.aliases, p.full_name)).filter(Boolean));
  const extra = Object.entries((S && S.reps) || {}).filter(([k]) => !matchedKeys.has(k)).map(([k, x]) => ({ key: k, name: x.name || k, rate: x.rate }));
  // Match a user to a Plaibook rep by hand (per Isaac, Nov 11): saves aliases[app name] = Plaibook key; the job keeps aliases across pulls.
  const saveAlias = async (p, key) => {
    const next = Object.assign({ source: 'plaibook', reps: {}, aliases: {} }, S || {}); next.aliases = Object.assign({}, next.aliases || {});
    if (key) next.aliases[_crKey(p.full_name)] = key; else delete next.aliases[_crKey(p.full_name)];
    if (typeof DEMO !== 'undefined' && DEMO) { state._closeRates = next; mountApp(); return; }
    const r = await saveAppSettingCas('close_rates', next, async () => { state._closeRates = undefined; _closeRatesStore(); });
    if (!r || !r.ok) { toast('Could not save the match' + (r && r.error ? ': ' + r.error.message : ''), 'error'); return; }
    state._closeRates = next; toast(key ? p.full_name + ' → ' + ((S.reps[key] || {}).name || key) : 'Match cleared', 'success');
    try { logActivity('config_change', { detail: 'Close rates: ' + p.full_name + ' matched to Plaibook ' + (key || '(cleared)') }); } catch (e) { /* optional */ }
    mountApp();
  };
  const picker = (p) => el('select', { class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Which Plaibook rep is this user?', onchange: (e) => saveAlias(p, e.target.value) },
    el('option', { value: '' }, 'Match to a Plaibook rep…'), ...extra.map(x => el('option', { value: x.key }, x.name + ' · ' + Math.round(x.rate * 1000) / 10 + '%')));
  const rows = reps.map(p => { const r = repCloseRate(p); const k = S && _crMatchKey(S.reps, S.aliases, p.full_name); const viaAlias = k && (S.aliases || {})[_crKey(p.full_name)] === k; const loose = k && !viaAlias && k !== _crKey(p.full_name);
    return el('tr', { style: { borderTop: '1px solid var(--border)' } },
    td(p.full_name || '—'),
    td(r ? Math.round(r.rate * 1000) / 10 + '%' : 'No Close Rate', true, r ? { fontWeight: '700' } : { color: '#DC2626', fontWeight: '600' }),
    td(r ? r.sold + ' / ' + r.qualified : '—', true, muted),
    td(r ? el('span', {}, 'close-rate bonus on' + (loose ? ' · Plaibook: ' + ((S.reps[k] || {}).name || k) + ' (matched by name)' : viaAlias ? ' · Plaibook: ' + ((S.reps[k] || {}).name || k) + ' (matched by hand · ' : ''),
          viaAlias ? el('button', { class: 'underline', style: muted, onclick: () => saveAlias(p, '') }, 'clear') : null, viaAlias ? ')' : '')
      : (extra.length ? picker(p) : 'no seat in Plaibook — no close-rate bonus'), false, muted)); });
  const box = el('textarea', { class: 'w-full rounded-lg border px-2 py-1 text-[11px]', rows: 4, placeholder: 'One rep per line, as Plaibook shows them:\nDrew Sauer, 45.1%, 390 / 865\nDom Polk, 37.5, 138/368', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', fontFamily: 'ui-monospace, monospace' } });
  const win = el('input', { type: 'text', value: (S && S.window && S.window.label) || '', placeholder: 'window, e.g. Aug 8 – Nov 6 (90 days)', class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '240px' } });
  const save = el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: async () => {
    const next = Object.assign({ source: 'plaibook', reps: {}, aliases: {} }, S || {});
    const raw = String(box.value || '').trim();
    let n = 0;
    if (raw.startsWith('{')) {
      // Full payload: { window: {label,start,end}, reps: { name: { rate, sold, qualified, closed: [{name,sub}], qualified_not_closed: [...], unqualified: [...] } } }
      try { const j = JSON.parse(raw); if (j.reps && typeof j.reps === 'object') { for (const [k, v] of Object.entries(j.reps)) { const rate = Number(v.rate); if (!Number.isFinite(rate)) continue; next.reps[_crKey(v.name || k)] = Object.assign({}, v, { name: v.name || k, rate: rate > 1 ? rate / 100 : rate }); n++; } if (j.window) next.window = Object.assign({}, next.window || {}, j.window); if (j.aliases) next.aliases = Object.assign({}, next.aliases || {}, j.aliases); } }
      catch (e) { toast('That JSON did not parse: ' + e.message, 'error'); return; }
    }
    const lines = raw.startsWith('{') ? [] : raw.split(/\n+/).map(x => x.trim()).filter(Boolean);
    for (const L of lines) {
      const m = L.match(/^(.+?)\s*[,\t]\s*([\d.]+)\s*%?(?:\s*[,\t]\s*(\d+)\s*\/\s*(\d+))?/);
      if (!m) continue;
      const rate = Number(m[2]); if (!Number.isFinite(rate)) continue;
      next.reps[_crKey(m[1])] = { name: m[1].trim(), rate: rate > 1 ? rate / 100 : rate, sold: Number(m[3]) || 0, qualified: Number(m[4]) || 0 }; n++;
    }
    if (!n && !lines.length && !win.value) { toast('Nothing to save', 'warn'); return; }
    if (win.value.trim()) next.window = Object.assign({}, next.window || {}, { label: win.value.trim() });
    next.pulled_at = new Date().toISOString();
    if (typeof DEMO !== 'undefined' && DEMO) { state._closeRates = next; toast(n + ' close rate' + (n === 1 ? '' : 's') + ' saved', 'success'); mountApp(); return; }
    const r = await saveAppSettingCas('close_rates', next, async () => { state._closeRates = undefined; _closeRatesStore(); });
    if (!r || !r.ok) { toast('Could not save close rates' + (r && r.error ? ': ' + r.error.message : r && r.conflict ? ' — someone else just saved; reloaded, try again' : ''), 'error'); return; }
    state._closeRates = next; toast(n + ' close rate' + (n === 1 ? '' : 's') + ' saved from Plaibook', 'success');
    try { logActivity('config_change', { detail: 'Close rates (Plaibook): ' + n + ' reps · ' + win.value }); } catch (e) { /* optional */ }
    mountApp();
  } }, 'Save');
  return el('div', { class: 'card p-5' },
    el('h3', { class: 'text-base font-bold mb-1' }, 'Close rates · Plaibook'),
    el('div', { class: 'text-[11px] mb-3', style: muted }, 'The close rate the bonus tier reads, per rep, as Plaibook’s Sales team page shows it (sold ÷ qualified). A rep with no seat in Plaibook has No Close Rate and no close-rate bonus.'
      + (S && S.pulled_at ? ' Last saved ' + new Date(S.pulled_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + (S.window && S.window.label ? ' · ' + S.window.label : '') + '.' : '')),
    el('div', { class: 'overflow-x-auto' }, el('table', { class: 'w-full text-[11px]' },
      el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, th('Office Staff rep'), th('Close rate', true), th('Sold / qualified', true), th(''))),
      el('tbody', {}, ...rows))),
    extra.length ? el('div', { class: 'text-[11px] mt-2', style: muted }, 'In Plaibook but not an Office Staff rep here: ' + extra.map(x => x.name + ' ' + Math.round(x.rate * 1000) / 10 + '%').join(' · ')) : null,
    el('div', { class: 'mt-3 flex flex-col gap-2' }, box, el('div', { class: 'flex items-center gap-2 flex-wrap' }, win, save)));
}
