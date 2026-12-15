// ┌─ src/21-review-marks.js ───────────────────────────────────────────────
// │ Reviewed check-offs (per Isaac, Oct 15) for the Auditing tasks and the
// │ Marketing "Needs attention" list: tick a task once it has been looked at
// │ and it leaves the list — until something NEW shows up in it (an account
// │ that wasn't there when it was ticked, or a changed count for tasks that
// │ don't list accounts). Shared by every admin: app_settings 'review_marks'
// │ = { taskKey: { ids: [...], sig, at, by } }.
// │ Also: the service-type → contract-length audit (auditing/service-changes.json).
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
function rvLoad() {
  if (state._reviewMarks !== undefined) return;
  state._reviewMarks = {};
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  Promise.resolve(supabase.from('app_settings').select('value').eq('key', 'review_marks').maybeSingle())
    .then(({ data }) => { if (data && data.value && typeof data.value === 'object') { state._reviewMarks = data.value; mountApp(); } }).catch(() => {});
}
function _rvSave() {
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  Promise.resolve(supabase.from('app_settings').upsert({ key: 'review_marks', value: state._reviewMarks || {} }, { onConflict: 'key' }))
    .then(({ error }) => { if (error) toast('Couldn’t save the check-off: ' + error.message, 'error'); }).catch(() => {});
}
function rvSet(key, item, on) {
  rvLoad();
  const M = Object.assign({}, state._reviewMarks || {});
  if (on) M[key] = { ids: item.rvIds ? [...new Set(item.rvIds.map(String))].slice(0, 20000) : null, sig: _rvSig(item), at: new Date().toISOString(), by: (state.profile && state.profile.full_name) || '' };
  else delete M[key];
  state._reviewMarks = M; _rvSave(); mountApp();
}
function _rvSig(i) { return i.count != null ? 'n:' + i.count : String(i.text || ''); }
// Per-account check-offs (per Isaac, Nov 16): the boxes live in the task's Review table, one per row. A task leaves
// the Auditing list once every account in it is ticked; a new account brings it back with just what's left.
function rvHasId(key, id) { rvLoad(); const m = (state._reviewMarks || {})[key]; return !!(m && m.ids && m.ids.indexOf(String(id)) >= 0); }
// who (per Isaac, Dec 1 — Reviewed by lives inside the tables): { id, n } of the admin or auditor named on the row;
// kept per account in M[key].who = { '<account id>': { id, n, at, setBy } } beside the ids. A row ticked before this
// has no entry and reads "Reviewed".
function rvSetId(key, id, on, who) {
  rvLoad();
  const M = Object.assign({}, state._reviewMarks || {}); const cur = M[key] && M[key].ids ? M[key].ids.map(String) : [];
  const set = new Set(cur); if (on) set.add(String(id)); else set.delete(String(id));
  const W = Object.assign({}, (M[key] && M[key].who) || {}); const me = state.profile || {};
  if (on && who && who.id) W[String(id)] = { id: who.id, n: who.n || '', at: new Date().toISOString(), setBy: String(me.id) === String(who.id) ? null : (me.full_name || '') }; else if (!on) delete W[String(id)];
  for (const k of Object.keys(W)) if (!set.has(k)) delete W[k];
  if (set.size) M[key] = { ids: [...set].slice(0, 20000), who: W, sig: null, at: new Date().toISOString(), by: (state.profile && state.profile.full_name) || '' }; else delete M[key];
  state._reviewMarks = M; _rvSave();
}
// "Fixed" ticks on the source-check lists (per Isaac, Dec 2): he fixes a row in FieldRoutes or Pest AI and ticks it
// before the sync has caught up. A ticked row is greyed and off the task's count; once the sync confirms the fix the
// row leaves the list by itself. A row still on the list RV_FIX_STALE_MS after its tick was not fixed by what was
// changed, so it comes back as open, saying so. Stored with the other row marks (rvSetId), under a 'fix:' key.
const RV_FIX_STALE_MS = 2 * 86400000;
function rvFixState(key, id) {
  if (!rvHasId(key, id)) return null;
  const w = rvWhoOf(key, id), at = w && w.at ? Date.parse(w.at) : 0;
  return { who: w, at, stale: !!at && Date.now() - at > RV_FIX_STALE_MS };
}
function rvFixSplit(key, rows, idOf) {
  const left = []; let wait = 0;
  for (const r of rows) { const st = rvFixState(key, String(idOf(r))); if (st && !st.stale) wait++; else left.push(r); }
  return { left, wait };
}
// An Auditing task with fix ticks: the count is what is left; all ticked → amber, waiting on the sync.
function rvFixApply(i) {
  if (!i || !i._fix || !i._fix.rows.length) return i;
  const S = rvFixSplit(i._fix.key, i._fix.rows, i._fix.idOf); if (!S.wait) return i;
  return Object.assign({}, i, S.left.length
    ? { count: S.left.length, text: i.text + ' \u00b7 ' + S.wait + ' marked fixed, waiting on the sync' }
    : { sev: 'amber', count: 0, _fixed: S.wait, text: 'Checked off \u00b7 ' + (S.wait === 1 ? '1 sale' : 'all ' + S.wait + ' sales') + ' marked fixed, waiting on the next sync to confirm. A row that is still wrong 2 days after its tick comes back here.' });
}
function rvWhoOf(key, id) { rvLoad(); const m = (state._reviewMarks || {})[key]; return (m && m.who && m.who[String(id)]) || null; }
// Split items into what still needs a look and what's been checked off. A checked task with new accounts comes
// back with just the new ones (count, text and — when it can — its Review list).
function rvApply(items) {
  rvLoad();
  const M = state._reviewMarks || {};
  const active = [], done = [];
  for (const i of items) {
    if (!i || i.sev === 'ok') { if (i) active.push(i); continue; }
    const k = i.rvKey || i.key || i.tag; const m = M[k];
    if (!m) { active.push(i); continue; }
    if (i.rvIds && m.ids) {
      const seen = new Set(m.ids.map(String)); const nw = i.rvIds.map(String).filter(id => !seen.has(id));
      if (!nw.length) { done.push(Object.assign({}, i, { _rvMark: m })); continue; }
      // Some accounts ticked in the Review table, some not (per Isaac, Nov 16): the count is what's left; Review
      // opens the whole list with the ticked rows greyed, so one can be unticked.
      const nDone = i.rvIds.length - nw.length;
      active.push(Object.assign({}, i, { count: nw.length, _rvNew: m, text: i.text + (nDone ? ' · ' + nDone + ' checked off' : '') }));
      continue;
    }
    if (m.sig === _rvSig(i)) done.push(Object.assign({}, i, { _rvMark: m })); else active.push(Object.assign({}, i, { _rvNew: m }));
  }
  return { active, done };
}
function rvBox(i) {
  // Tasks with a Review table are ticked row by row inside it (per Isaac, Nov 16) — no box on the list.
  if (!i || i.sev === 'ok' || (i.rvIds && !i._rvMark)) return el('span', { style: { width: '15px', flexShrink: '0' } });
  const k = i.rvKey || i.key || i.tag;
  return el('input', { type: 'checkbox', checked: !!i._rvMark, title: i._rvMark ? 'Checked off by ' + (i._rvMark.by || 'an admin') + ' ' + fmt.dateShort(String(i._rvMark.at).slice(0, 10)) + ' — untick to bring it back' : 'Reviewed — check it off (it comes back if something new shows up)',
    style: { width: '15px', height: '15px', accentColor: 'var(--accent)', cursor: 'pointer', flexShrink: '0' },
    onclick: (e) => e.stopPropagation(), onchange: (e) => rvSet(k, i, e.target.checked) });
}
// The "checked off" footer line: each one can be unticked to bring it back.
function rvDoneLine(done) {
  if (!done.length) return null;
  return el('div', { class: 'px-4 py-2 border-t text-[11px] flex items-center gap-2 flex-wrap', style: { borderColor: 'var(--border)', color: 'var(--text-muted)' } },
    el('span', { style: { fontWeight: 700 } }, '☑ Checked off:'),
    ...done.map(i => el('label', { class: 'inline-flex items-center gap-1 cursor-pointer', title: 'Checked off by ' + (i._rvMark.by || 'an admin') + ' ' + fmt.dateShort(String(i._rvMark.at).slice(0, 10)) + ' — untick to bring it back' },
      rvBox(i), el('span', {}, i.title || i.tag))));
}

// ── Reviewed by (per Isaac, Nov 25 2026) ──────────────────────────────────────
// "We should have checkmarks next to each one verifying it's been reviewed. Even better… a dropdown with admins and
// auditors only so we can see WHO approved it." Each Auditing task carries a Reviewed-by pick: an admin or auditor's
// name. It is a record, not a filter — the task stays on the list while it has rows (per Isaac, Nov 19). Kept with
// it: when it was signed, how many rows the task had then (so "12 when reviewed, 15 now" shows), and who made the
// pick if it was not the person named. Only admins and auditors can change it; everyone else sees it.
// Shared: app_settings 'audit_signoffs' = { taskKey: { id, name, at, count, setBy } }.
function asLoad() {
  if (state._auditSignoffs !== undefined) return;
  state._auditSignoffs = {};
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  Promise.resolve(supabase.from('app_settings').select('value').eq('key', 'audit_signoffs').maybeSingle())
    .then(({ data }) => { if (data && data.value && typeof data.value === 'object') { state._auditSignoffs = data.value; mountApp(); } }).catch(() => {});
}
function asReviewers() {
  return (state.allProfiles || []).filter(p => p && p.full_name && p.is_active !== false && (isAdminRole(p.role) || (typeof isAuditorRole === 'function' && isAuditorRole(p.role))))
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
}
function asCanSign() { const r = state.profile && state.profile.role; return !!r && (isAdminRole(r) || (typeof isAuditorRole === 'function' && isAuditorRole(r))); }
async function asSet(key, item, profileId) {
  asLoad();
  const who = profileId ? asReviewers().find(p => String(p.id) === String(profileId)) : null;
  const me = state.profile || {};
  const apply = (M) => { const N = Object.assign({}, M || {}); if (who) N[key] = { id: who.id, name: who.full_name, at: new Date().toISOString(), count: item && item.count != null ? Number(item.count) : null, setBy: String(me.id) === String(who.id) ? null : (me.full_name || '') }; else delete N[key]; return N; };
  state._auditSignoffs = apply(state._auditSignoffs); mountApp();
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  try {
    // Read the saved copy first so two people signing different tasks at once don't overwrite each other.
    const { data } = await supabase.from('app_settings').select('value').eq('key', 'audit_signoffs').maybeSingle();
    const merged = apply(data && data.value && typeof data.value === 'object' ? data.value : state._auditSignoffs);
    const { error } = await supabase.from('app_settings').upsert({ key: 'audit_signoffs', value: merged }, { onConflict: 'key' });
    if (error) { toast('Couldn’t save who reviewed it: ' + error.message, 'error'); return; }
    state._auditSignoffs = merged;
  } catch (e) { toast('Couldn’t save who reviewed it.', 'error'); }
}
// The pick itself, for one task row.
function asPick(i) {
  asLoad();
  if (!i || i.sev === 'ok') return null;
  const key = i.rvKey || i.key || i.tag; if (!key) return null;
  const m = (state._auditSignoffs || {})[key] || null;
  const when = m && m.at ? fmt.dateShort(String(m.at).slice(0, 10)) : '';
  const moved = m && m.count != null && i.count != null && Number(m.count) !== Number(i.count);
  const tip = m ? 'Reviewed by ' + m.name + ' on ' + when + (m.setBy ? ' (entered by ' + m.setBy + ')' : '') + (m.count != null ? ' · ' + Number(m.count).toLocaleString() + ' on the list then' + (moved ? ', ' + Number(i.count).toLocaleString() + ' now' : '') : '') : 'Nobody has signed this off yet';
  const note = m ? el('span', { class: 'text-[10px] whitespace-nowrap', style: { color: moved ? '#A9441F' : 'var(--text-muted)' } }, when + (moved ? ' · was ' + Number(m.count).toLocaleString() : '')) : null;
  if (!asCanSign()) return el('span', { class: 'inline-flex items-center gap-1.5 shrink-0 text-[11px]', title: tip, style: { color: m ? 'var(--text)' : 'var(--text-subtle)' } }, m ? '✓ ' + m.name : 'Not reviewed', note);
  const people = asReviewers(), known = !m || people.some(p => String(p.id) === String(m.id));
  return el('span', { class: 'inline-flex items-center gap-1.5 shrink-0', title: tip, onclick: (e) => e.stopPropagation() },
    el('select', { class: 'rounded-lg border px-1.5 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: m ? 'var(--ok)' : 'var(--border-2)', background: 'var(--card)', color: m ? 'var(--text)' : 'var(--text-muted)', maxWidth: '170px' },
      onchange: (e) => asSet(key, i, e.target.value) },
      el('option', { value: '', selected: !m }, m ? 'Clear review' : 'Reviewed by…'),
      ...(known ? [] : [el('option', { value: m.id, selected: true }, '✓ ' + m.name)]),
      ...people.map(p => el('option', { value: p.id, selected: !!m && String(m.id) === String(p.id) }, (m && String(m.id) === String(p.id) ? '✓ ' : '') + p.full_name))),
    note);
}

// ── Service type changed → contract length (per Isaac, Oct 15) ────────────────
// Changing a plan's service in FieldRoutes often changes its agreement length too, so a rep can be paid on a
// term the account no longer has. The RevHawk sync publishes every service-type change from the change log
// (auditing/service-changes.json, every 6 hours); this compares it to the term each app sale was paid on.
function _svcChgLoad() {
  if (state._svcChg !== undefined) return;
  state._svcChg = null;
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) { state._svcChg = { rows: [] }; return; }
  Promise.resolve(supabase.storage.from('reporting').download('auditing/service-changes.json?t=' + Date.now()))
    .then(async ({ data, error }) => { if (error || !data) { state._svcChg = { missing: true, rows: [] }; } else { const j = JSON.parse(await data.text());
      const c = j.cols || []; state._svcChg = { at: j.at, since: j.changelog_since, rows: (j.rows || []).map(r => Object.fromEntries(c.map((k, i) => [k, r[i]]))) }; } mountApp(); })
    .catch(e => { state._svcChg = { error: String(e.message || e), rows: [] }; mountApp(); });
}
// ── A sold plan altered after its agreement was signed, before it is paid (per Isaac, Dec 15 2026) ───────────────
// "flag for commissions for manual audit ... if accounts are changed for the better or worse for commissions", then
// "its just changes AFTER an agreement is signed and before commissions are paid. If there are alterations, flag for
// manual audit", and "a rep to rep change can be flagged". The sync publishes, from FieldRoutes' own change log, every
// change to a plan's recurring charge, initial quote, agreement length, service type, services per year or Sold By
// made after a completed e-sign agreement, with who made it (auditing/sale-changes.json).
// Listed: an Office Staff sale not yet paid with such a change and no agreement signed after it, whoever made it.
// Not listed: the recurring charge going up by exactly the service fee (Settings → pay automation, $4.87). RevHawk,
// Dec 15: of 293 plans altered after signing since 11/12, 260 were that one step, 194 of them within ten minutes of
// the signature. It is the fee being added, not a price change. ASSUMPTION, to confirm with Isaac.
// Held (per Isaac, Dec 15 2026: "they should be held out of pay runs until they are audited"): a listed sale is left
// out of the pay run until an admin or auditor puts their name on it (Reviewed by, on the task row or in the run).
// The name is kept against the plan AND the time of its last alteration, so a later alteration holds it again.
// Add-on (ticket item) price changes are not in the change log RevHawk copies yet (Isaac has asked RevHawk).
const SALE_CHG_LABEL = { recurringCharge: 'recurring charge', initialQuote: 'initial', agreementLength: 'term', serviceID: 'service type', annualRecurringServices: 'services a year', soldBy: 'Sold By' };
function _saleChgLoad() {
  if (state._saleChg !== undefined) return;
  state._saleChg = null;
  if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) { state._saleChg = { rows: [] }; return; }
  Promise.resolve(supabase.storage.from('reporting').download('auditing/sale-changes.json?t=' + Date.now()))
    .then(async ({ data, error }) => { if (error || !data) { state._saleChg = { missing: true, rows: [] }; } else { const j = JSON.parse(await data.text());
      const c = j.cols || []; state._saleChg = j.v !== 2 ? { missing: true, rows: [] } : { at: j.at, since: j.since, rows: (j.rows || []).map(r => Object.fromEntries(c.map((k, i) => [k, r[i]]))) }; } mountApp(); })
    .catch(e => { state._saleChg = { error: String(e.message || e), rows: [] }; mountApp(); });
}
// Pure: which sales are listed. changes = rows of sale-changes.json (each already after a signature); sales = app sale
// rows; fee = the service fee, whose addition to the recurring charge is not an alteration.
function saleChangeFlags(changes, sales, fee) {
  const F = Number(fee) > 0 ? Number(fee) : 0;
  const bySid = new Map(); for (const c of (changes || [])) { const k = String(c.sid); (bySid.get(k) || bySid.set(k, []).get(k)).push(c); }
  const isFee = (c) => F > 0 && c.key === 'recurringCharge' && Math.abs((Number(c.new) - Number(c.old)) - F) < 0.011;
  const out = [];
  for (const s of (sales || [])) {
    if (!s || s.crm_subscription_id == null || s.sale_kind === 'upsell' || s.payroll_processed_at) continue;
    if ((s.queue_type || 'office') !== 'office') continue;
    const list = (bySid.get(String(s.crm_subscription_id)) || []).filter(c => c.signedBefore && !c.signedAfter && !isFee(c));
    if (!list.length) continue;
    list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    out.push({ sale: s, sid: String(s.crm_subscription_id), cust: list[0].cust, changes: list, lastAt: String(list[list.length - 1].at), signed: String(list[list.length - 1].signedBefore || '').slice(0, 10) });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
function saleChgLine(c) {
  const empName = (id) => { const p = (state.allProfiles || []).find(x => String(x.fieldroutes_employee_id || '').trim() === String(id || '').trim()); return p ? p.full_name : 'employee ' + id; };
  const val = (k, v) => (k === 'recurringCharge' || k === 'initialQuote') && isFinite(Number(v)) ? fmt.usd(Number(v)) : k === 'agreementLength' && isFinite(Number(v)) ? Number(v) + ' mo' : k === 'soldBy' ? empName(v) : String(v == null ? '' : v);
  return (SALE_CHG_LABEL[c.key] || c.key) + ' ' + val(c.key, c.old) + ' \u2192 ' + val(c.key, c.new) + ' by ' + (String(c.by) === '0' ? 'the system' : (c.byName || 'employee ' + c.by)) + (String(c.by) === String(c.soldBy) ? ' (the seller)' : '') + ' on ' + String(c.at).slice(0, 16);
}
// Pure: of the flagged sales, the ones nobody has audited yet. audited(id) says whether 'sub|lastAt' carries a name.
function saleChgHeldOf(flags, audited) {
  const bySale = new Map();
  for (const x of (flags || [])) { const id = x.sid + '|' + x.lastAt; if (!audited(id)) bySale.set(String(x.sale.id), { rvId: id, x }); }
  return bySale;
}
// For the pay run: { ready, state, at, bySale }. state: 'loading' (run locked until the change log is read),
// 'error' (could not be read: locked), 'missing' (the sync has not published the file yet: nothing can be held, the
// run says so), 'ok'.
function saleChgHeld() {
  _saleChgLoad(); rvLoad();
  const D = state._saleChg;
  if (!D) return { ready: false, state: 'loading', bySale: new Map() };
  if (D.error) return { ready: false, state: 'error', bySale: new Map() };
  if (D.missing || !Array.isArray(D.rows)) return { ready: true, state: 'missing', bySale: new Map() };
  const fee = Number(((state._autolog || {}).pricing || {}).fee) || 4.87;
  return { ready: true, state: 'ok', at: D.at, bySale: saleChgHeldOf(saleChangeFlags(D.rows, state.allSales || [], fee), (id) => rvHasId('salechg', id)) };
}
// Reviewed-by pick for one flagged sale (admins and auditors pick; others read it).
function saleChgPick(id, after) {
  const on = rvHasId('salechg', id), who = rvWhoOf('salechg', id), can = asCanSign(), me = String((state.profile && state.profile.id) || '');
  const tip = on ? 'Audited' + (who ? ' by ' + who.n + ' on ' + fmt.dateShort(String(who.at).slice(0, 10)) + (who.setBy ? ' (entered by ' + who.setBy + ')' : '') : '') + ' \u2014 released to the pay run' : 'Not audited \u2014 held out of the pay run';
  if (!can) return el('span', { class: 'text-[11px] whitespace-nowrap shrink-0', title: tip, style: { color: on ? 'var(--text)' : 'var(--text-subtle)' } }, on ? '\u2713 ' + (who ? who.n : 'Audited') : 'Held');
  const people = asReviewers().slice().sort((x, y) => (String(y.id) === me) - (String(x.id) === me)), known = !who || people.some(p => String(p.id) === String(who.id));
  return el('select', { class: 'rounded-md border px-1 py-0.5 text-[11px] cursor-pointer shrink-0', title: tip, 'data-salechg-pick': id, style: { borderColor: on ? 'var(--ok)' : 'var(--border-2)', background: 'var(--card)', color: on ? 'var(--text)' : 'var(--text-muted)', maxWidth: '140px' },
    onclick: (e) => e.stopPropagation(),
    onchange: (e) => { const v = e.target.value, p = people.find(x => String(x.id) === String(v)); if (v === '__keep') return;
      rvSetId('salechg', id, !!p, p ? { id: p.id, n: p.full_name } : null); if (after) after(); else mountApp(); } },
    el('option', { value: '', selected: !on }, on ? 'Clear (hold again)' : 'Reviewed by\u2026'),
    ...(on && !known ? [el('option', { value: '__keep', selected: true }, '\u2713 ' + who.n)] : []),
    ...(on && !who ? [el('option', { value: '__keep', selected: true }, '\u2713 Audited')] : []),
    ...people.map(p => el('option', { value: p.id, selected: !!who && String(who.id) === String(p.id) }, (who && String(who.id) === String(p.id) ? '\u2713 ' : '') + p.full_name)));
}
function saleChangeAuditItem() {
  _saleChgLoad();
  const D = state._saleChg;
  const fee = Number(((state._autolog || {}).pricing || {}).fee) || 4.87;
  const out = D && Array.isArray(D.rows) ? saleChangeFlags(D.rows, state.allSales || [], fee) : [];
  const line = saleChgLine;
  const nHeld = out.filter(x => !rvHasId('salechg', x.sid + '|' + x.lastAt)).length;
  const status = !D ? 'checking…' : D.missing || D.error ? 'waiting on the first change-log pull (the RevHawk sync builds it every 6 hours)'
    : !out.length ? 'All clear — no unpaid Office Staff sale was altered after its agreement was signed.'
    : out.length + ' unpaid Office Staff sale' + (out.length === 1 ? '' : 's') + ' altered after the agreement was signed, with nothing signed since. ' + (nHeld ? nHeld + ' held out of the pay run until audited' : 'All audited and released to the pay run') + (D.since ? ' (plans added since ' + fmt.dateShort(String(D.since).slice(0, 10)) + ')' : '');
  const detail = el('div', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ...out.slice(0, 600).map((x, i) =>
    el('div', { class: 'flex items-start gap-3 px-4 py-2 border-t text-xs flex-wrap', style: { borderColor: 'var(--border)', opacity: rvHasId('salechg', x.sid + '|' + x.lastAt) ? '.55' : '1' } },
      el('span', { class: 'text-[10px] font-bold tabular-nums shrink-0', style: { color: 'var(--text-subtle)', width: '22px', textAlign: 'right' } }, (i + 1) + '.'),
      el('span', { class: 'font-semibold shrink-0', style: { minWidth: '70px' } }, '#' + (x.cust || x.sale.customer_number || '')),
      el('span', { class: 'shrink-0', style: { minWidth: '90px', color: 'var(--text-muted)' } }, 'sub ' + x.sid),
      el('span', { class: 'shrink-0 font-semibold', style: { minWidth: '120px' } }, ((state.allProfiles || []).find(p => p.id === x.sale.rep_id) || {}).full_name || x.sale.crm_seller_name || 'Unlinked'),
      el('span', { class: 'flex-1 min-w-0', style: { color: '#DC2626' } }, x.changes.map(line).join('; ') + ' · agreement signed ' + x.signed),
      saleChgPick(x.sid + '|' + x.lastAt))));
  return { key: 'salechg', tag: 'Changed after sale', title: 'Altered after the agreement was signed, not yet paid', sev: !D || !Array.isArray(D.rows) || D.missing || D.error ? 'amber' : out.length ? 'red' : 'ok',
    count: D && Array.isArray(D.rows) && !D.missing && !D.error ? out.length : null, text: status, detail: out.length ? detail : undefined,
    rvIds: out.map(x => x.sid + '|' + x.lastAt) };
}
function serviceChangeAuditItem() {
  _svcChgLoad();
  const D = state._svcChg;
  const sales = new Map(); for (const s of (state.allSales || [])) if (s.crm_subscription_id != null && s.sale_kind !== 'upsell') sales.set(String(s.crm_subscription_id), s);
  const bySid = new Map(); for (const r of ((D && D.rows) || [])) { const k = String(r.sid); (bySid.get(k) || bySid.set(k, []).get(k)).push(r); }
  const H = (iso) => Date.parse(String(iso || '').replace(' ', 'T'));
  const out = [];
  for (const [sid, list] of bySid) {
    list.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const last = list[0], sale = sales.get(sid);
    const paidM = sale ? Number(sale.contract_months) || 0 : 0, cur = Number(last.curLen) || 0;
    const afterSale = sale ? list.filter(r => String(r.at).slice(0, 10) >= String(sale.sold_date || '').slice(0, 10)) : [];
    const moved = list.filter(r => r.lenOld != null && r.lenNew != null && r.lenOld !== r.lenNew && (H(r.at) - H(r.added)) > 86400000);
    const chain = (rs) => rs.slice().reverse().map(r => (r.oldSvc || '?') + ' → ' + (r.newSvc || '?') + (r.lenOld != null && r.lenNew != null && r.lenOld !== r.lenNew ? ' (' + r.lenOld + ' → ' + r.lenNew + ' mo)' : '') + ' on ' + String(r.at).slice(0, 10)).join('; ');
    if (sale && afterSale.length && paidM > 1 && cur > 0 && paidM !== cur && String(last.status).toLowerCase() === 'active') {
      out.push({ sid, sev: 'red', last, sale, paidM, cur, text: 'Paid as ' + paidM + ' mo, FieldRoutes now ' + cur + ' mo after ' + chain(afterSale) + (sale.payroll_processed_at ? ' — already paid, likely ' + (paidM > cur ? 'over' : 'under') + 'paid' : ' — not paid yet, fix the term before payroll') });
    }
    // (The amber "contract length moved with the service" rows — 2,231 on Nov 19 — are gone, per Isaac's audit review:
    // a service change that resets the term is normal, not an error. Only a sale PAID on a term the plan no longer
    // has is a task.)
    void moved;
  }
  out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'red' ? -1 : 1) || String(b.last.at).localeCompare(String(a.last.at)));
  const reds = out.filter(x => x.sev === 'red').length;
  const status = !D ? 'checking…' : D.missing || D.error ? 'waiting on the first change-log pull (the RevHawk sync builds it every 6 hours)'
    : !out.length ? 'All clear — no service change left a plan on a different contract length.'
    : out.length + ' sale' + (out.length === 1 ? '' : 's') + ' paid on a term the plan no longer has after a service change — fix the term (or the pay) before payroll' + (D.since ? ' (change log since ' + fmt.dateShort(String(D.since).slice(0, 10)) + ')' : '');
  const detail = el('div', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ...out.slice(0, 600).map((x, i) =>
    el('div', { class: 'flex items-center gap-3 px-4 py-2 border-t text-xs', style: { borderColor: 'var(--border)' } },
      el('span', { class: 'text-[10px] font-bold tabular-nums shrink-0', style: { color: 'var(--text-subtle)', width: '22px', textAlign: 'right' } }, (i + 1) + '.'),
      el('span', { class: 'font-semibold shrink-0', style: { minWidth: '70px' } }, '#' + x.last.cust),
      el('span', { class: 'shrink-0', style: { minWidth: '170px', color: 'var(--text-muted)' } }, (x.last.curSvc || '') + ' · sub ' + x.sid),
      el('span', { class: 'shrink-0 font-semibold', style: { minWidth: '120px' } }, x.sale ? ((state.allProfiles || []).find(p => p.id === x.sale.rep_id) || {}).full_name || x.sale.crm_seller_name || 'Unlinked' : 'not an app sale'),
      el('span', { class: 'flex-1 min-w-0', style: { color: x.sev === 'red' ? '#DC2626' : 'var(--text-muted)' } }, x.text))));
  return { key: 'svcchg', tag: 'Term', title: 'Service changed, contract length off', sev: !D || !Array.isArray(D.rows) ? 'amber' : reds ? 'red' : out.length ? 'amber' : 'ok',
    count: D && Array.isArray(D.rows) && !D.missing ? out.length : null, text: status, detail: out.length ? detail : undefined,
    rvIds: out.map(x => x.sid + '|' + x.last.at + '|' + x.paidM + '|' + x.cur) };
}
