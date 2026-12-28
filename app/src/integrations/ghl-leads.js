// ┌─ src/86-ghl-leads.js ────────────────────────────────────────────────────
// │ GoHighLevel leads (per Isaac, Sep 30) — every lead that hits the lead
// │ management system, from the hourly sync's compact file
// │ (reporting/ghl/leads.json.gz). Each GHL source / attribution label maps
// │ to a provider (Settings → Configurations → GoHighLevel sources); a lead's
// │ credit is its LAST TOUCH (per Isaac, Oct 7 — last touch, not last PAID
// │ touch): the source on the person's latest OPPORTUNITY (contact source is
// │ only ever the first touch), else the contact's last attribution, else
// │ its source. Paid or not makes no difference, and a lead never borrows an
// │ earlier paid touch from another record of the same person.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
const GHL_PATH = 'ghl/leads.json.gz';
const GHL_NOT_LEAD = '__notlead', GHL_SELF = '__self';
const GHL_AUTO_RULES = [
  [/current customer/, GHL_NOT_LEAD],
  [/door to door|\bd2d\b/, GHL_NOT_LEAD],
  [/^crm\b|crm workflow|crm ui/, GHL_NOT_LEAD],
  [/do ?leads?/, 'DoLead'],
  [/local services|\blsa\b/, 'Google Local Services'],
  // Meta's two agencies are sources of their own (per Isaac, Dec 23 2026: "Facebook im splitting out into two sources and im
  // getting rid of facebook"). Before the Facebook rule, so "Facebook - Gravitate" and "Gravitate | Atlanta" land on Gravitate.
  [/gravitate/, 'Gravitate'],
  [/^\s*ror\b/, 'ROR'],
  [/paid social|facebook|instagram|\bmeta\b|\bfb\b|fbclid/, 'Facebook'],   // "$39 FB", "FB - $39", "FB Detroit"
  [/google ads|paid search|gclid|adwords|^google$|^gaw/, 'Google Ads'],
  [/service direct/, 'Service Direct'],
  [/\bangi\b|homeadvisor/, 'Angi'],
  [/elect ?gen/, 'ElectGen'],
  [/baton/, 'Baton'],
  [/pest ?net/, 'Pest Net'],
  [/\b6 ?brothers|six brothers/, '6 Brothers'],   // (per Isaac, Oct 17)
  [/sellify/, 'Sellify'],
  [/pest ?booker/, 'PestBooker'],
  [/clicki/, 'Referral'],                       // old referral tool (per Isaac)
  // Pest AI's Nov 19 source rename ("<Source> | <Office>", 16 names): the providers that had no rule yet.
  [/marchex/, 'Marchex'],
  [/flow ?bridge/, 'FlowBridge'],
  [/click ?thesis/, 'Click Thesis'],
  [/win[- ]?back/, 'Win-Back'],                 // win-back drip leads (per Isaac, Nov 23)
  [/skeduled/, 'Skeduled'],                    // added in FieldRoutes Nov 20 — so "Skeduled | Office" lands on the FieldRoutes source's row
  [/app ?lovin/, 'AppLovin'],                  // added in FieldRoutes Nov 26
  [/chat ?gpt/, 'ChatGPT'],                    // its own FieldRoutes source now (per Isaac, Dec 1) — was Organic
  [/\bgbp\b|google business|google my business/, 'Organic'],   // Google Business Profile is Organic (per Isaac, Nov 30)
  [/^google\s*\|/, 'Organic'],                // 'Google | Office' = Google Reserve, organic (per Isaac, Nov 19)
  [/click[- ]?to[- ]?buy/, 'Organic'],    // the old online booker, before PestBooker — wrapped into Organic (per Isaac, Dec 17 2026)
  [/organic|direct traffic|social media|referral|ridd form|website|vip marketing|pest lead form/, 'Organic'],
];
function ghlSourceMap() { const R = (typeof _adminRules === 'function') ? _adminRules() : null; return (R && R.ghlSourceMap) || {}; }
function setGhlSourceMap(label, val) { const m = Object.assign({}, ghlSourceMap()); if (val == null) delete m[label]; else m[label] = val; _setAdminRule('ghlSourceMap', m); }
// FieldRoutes subscription source → channel (per Isaac, Nov 9): so a sale's source and its lead's GoHighLevel label
// land on the same channel row. Admin pick (Configurations → FieldRoutes sources → channel) → the GHL auto rules →
// the source's own name. GHL_SELF keeps the source's own name on purpose.
function frSourceMap() { const R = (typeof _adminRules === 'function') ? _adminRules() : null; return (R && R.frSourceMap) || {}; }
function setFrSourceMap(src, val) { const m = Object.assign({}, frSourceMap()); if (val == null) delete m[src]; else m[src] = val; _setAdminRule('frSourceMap', m); }
function frChannelOf(src) {
  const s = String(src || '').trim(); if (!s) return 'Unspecified';
  const o = frSourceMap()[s];
  if (o === GHL_SELF) return s;
  if (o) return o;
  const a = ghlAutoProvider(s);
  return a && a !== GHL_NOT_LEAD ? a : s;
}
// Source → department (per Isaac, Nov 19 — "map sources to a department type and only display those sources [on
// Marketing] if it's office staff, cause this is all marketing related"). Settings → Configurations → FieldRoutes
// sources keeps the pick; unset sources get a default: door-to-door and termite-upsell sources → Door to Door, the
// technician-upsell source → Technician, Agency → Not a channel, everything else → Office Staff. Keyed by name, so a
// channel reads the department of the source (or channel) with that name.
const FR_DEPTS = [['office', 'Office Staff'], ['d2d', 'Door to Door'], ['tech', 'Technician'], ['none', 'Not a channel']];
function frSourceDeptMap() { const R = (typeof _adminRules === 'function') ? _adminRules() : null; return (R && R.frSourceDept) || {}; }
function setFrSourceDept(src, val) { const m = Object.assign({}, frSourceDeptMap()); if (val == null) delete m[src]; else m[src] = val; _setAdminRule('frSourceDept', m); }
function frSourceDeptDefault(name) {
  const s = String(name || '').trim();
  const is = (k) => typeof crmSourceIs === 'function' && crmSourceIs(k, s);
  if (is('d2d') || is('termite_upsell') || /^door\s*to\s*door$|termite pro/i.test(s)) return 'd2d';
  if (is('tech_upsell') || /service pro/i.test(s)) return 'tech';
  if (/^agency$/i.test(s)) return 'none';
  return 'office';
}
function frSourceDept(name) { const s = String(name || '').trim(); const o = frSourceDeptMap()[s]; return o || frSourceDeptDefault(s); }
// A channel shows on Marketing only when its department is Office Staff.
function mktgChannelShown(ch) { return frSourceDept(ch) === 'office'; }
// Hidden in FieldRoutes (per Isaac, Nov 24): a channel whose FieldRoutes source is set to not visible (retired vendors —
// Sellify, Pest Net, 6 Brothers, Click-To-Buy, eLocal …) stays off the Marketing channel tables. A channel is hidden only
// when a hidden source lands on it and NO visible source does (so "Facebook Lead" being hidden never hides Facebook).
// Visibility comes from the sources table (sources.fr_visible, stamped by the RevHawk sync from FieldRoutes).
function mktgChannelHidden(ch) {
  // PestBooker is a sales rep, not a source (per Isaac, Nov 25): its row stays off the Marketing channel tables while the
  // sources are being fixed (Auditing → Attribution → PestBooker). Totals still count those leads and sales.
  if (/^pest\s*booker$/i.test(String(ch || '').trim())) return true;
  const src = state.sources || [];
  let M = mktgChannelHidden._m;
  if (!M || M.src !== src || M.map !== frSourceMap()) {
    const hid = new Set(), vis = new Set();
    for (const x of src) {
      if (!x || !x.fr_source_id) continue;
      const n = String(x.name || '').trim(); if (!n) continue;
      const chans = [n, frChannelOf(n)];
      for (const c of chans) (x.fr_visible === false ? hid : vis).add(c);
    }
    M = mktgChannelHidden._m = { src, map: frSourceMap(), hid, vis };
  }
  const c = String(ch || '').trim();
  return M.hid.has(c) && !M.vis.has(c);
}
function ghlAutoProvider(label) { const s = String(label || '').toLowerCase().trim(); for (const [re, p] of GHL_AUTO_RULES) if (re.test(s)) return p; return ''; }
// → provider name, GHL_NOT_LEAD, or null (blank label).
function ghlProviderOf(label) {
  if (!label) return null;
  const o = ghlSourceMap()[label];
  if (o === GHL_SELF) return label;
  if (o) return o;
  const a = ghlAutoProvider(label);
  return a || label;
}
function ghlPaidSet() {
  const s = new Set((typeof reportingPaidSources === 'function') ? reportingPaidSources() : []);
  for (const p of (typeof AD_PROVIDERS !== 'undefined' ? AD_PROVIDERS : [])) s.add(p);
  if (s.size <= 3 && typeof MKTG_DEFAULT_CHANNELS !== 'undefined') for (const p of MKTG_DEFAULT_CHANNELS) s.add(p);
  return s;
}

// Pest AI updates an opportunity when the same person comes back through another channel instead of opening a new
// one (per Isaac, Nov 25 2026). The sync keeps each change of source ([9] on the row); here every change becomes a row
// of its own — same person, the date and time the change was seen, the new source, [9] = 1 — so each channel that
// brought the person in counts its lead, and a sale reads the latest source on or before it (last touch).
// A file written before the history reset (histV < 2) carries the first run's invented changes: read each opportunity
// with the source it has now and no touches, exactly as the app did before history existed.
function _ghlCollapseOpps(opps) {
  return opps.map(o => { const t = o && o[9]; if (!Array.isArray(t) || !t.length) return o; const r = o.slice(); const last = t[t.length - 1]; if (last && last[2] != null && last[2] >= 0) r[1] = last[2]; r[9] = 0; return r; });
}
// Pest AI's relabel of Facebook into its two agencies (Dec 21-24 2026: about 20,500 cards changed on Dec 23 alone) is a
// rename of where the card came from, not a new touch (per Isaac, Dec 28 2026: "gravitate has sent us much more than just
// the one lead. is this updating with the updates pest ai made?"). A change seen in that window from Facebook (or one agency)
// to Gravitate or ROR rewrites the card's original source instead of adding a lead dated the day it was relabelled. Changes
// after the window are real touches again, as before.
const GHL_AGENCY_RELABEL = { from: '2026-12-21', to: '2026-12-24' };
function _ghlIsMetaFamily(label) { return /gravitate|^\s*ror\b|facebook|instagram|\bmeta\b|\bfb\b|fbclid|paid social/i.test(String(label || '')); }
function _ghlIsAgency(label) { return /gravitate|^\s*ror\b/i.test(String(label || '')); }
function _ghlExpandOpps(opps, labels) {
  const out = [], L = labels || [];
  for (const o of opps) {
    const t = o && o[9];
    if (!Array.isArray(t) || !t.length) { out.push(o); continue; }
    const b = o.slice(); b[9] = 0; out.push(b);
    const mine = [b]; let prev = b[1];
    for (const x of t) { if (!x || !x[0] || x[2] == null || x[2] < 0) continue;
      const d = String(x[0]).slice(0, 10);
      if (d >= GHL_AGENCY_RELABEL.from && d <= GHL_AGENCY_RELABEL.to && _ghlIsAgency(L[x[2]]) && _ghlIsMetaFamily(L[prev])) {
        // the rename: every row of this card so far takes the agency label
        for (const m of mine) if (_ghlIsMetaFamily(L[m[1]])) m[1] = x[2];
        prev = x[2]; continue; }
      const r = o.slice(); r[0] = x[0]; r[1] = x[2]; r[4] = x[1] || ''; r[8] = -1; r[9] = 1; out.push(r); mine.push(r); prev = x[2]; }
  }
  return out;
}
async function ghlLoadLeads(force) {
  if (!force && state._ghl !== undefined) return;
  if (!supabase || (typeof DEMO !== 'undefined' && DEMO)) { state._ghl = { rows: [], labels: [] }; return; }
  state._ghl = null;
  try {
    const { data, error } = await supabase.storage.from('reporting').download(GHL_PATH + '?t=' + Date.now());
    if (error || !data) state._ghl = { missing: true, rows: [], labels: [] };
    else {
      const txt = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
      const j = JSON.parse(txt);
      state._ghl = { at: j.at, backfillDone: !!j.backfillDone, labels: j.labels || [], rows: j.rows || [], opps: (Number(j.histV) || 0) >= 2 ? _ghlExpandOpps(j.opps || [], j.labels || []) : _ghlCollapseOpps(j.opps || []), stages: j.stages || [], oppBackfillDone: !!j.oppBackfillDone, movesFrom: j.movesFrom || '' };
    }
  } catch (e) { state._ghl = { error: String((e && e.message) || e), rows: [], labels: [] }; }
  mountApp();
}
async function ghlSyncNow() {
  try {
    const h = await _apiAuthHeaders({ accept: 'application/json' });
    const r = await fetch('/api/ghl-sync-now', { method: 'POST', headers: h });
    toast(r.ok ? 'GoHighLevel sync started — the first full pull takes ~10 min; refresh after.' : 'Could not start the sync (HTTP ' + r.status + ')', r.ok ? 'success' : 'error');
  } catch (e) { toast('Could not start the sync: ' + (e.message || e), 'error'); }
}

// ZIP → office from the FieldRoutes snapshot (most customers in that ZIP).
function _ghlZipOffice() {
  const subs = state.reportingSubscriptions || [];
  if (state._ghlZipMemo && state._ghlZipMemo.src === subs) return state._ghlZipMemo.map;
  const cnt = new Map();
  for (const r of subs) {
    const m = /(\d{5})/.exec(String(r.zip_code || r.zip || '')); if (!m) continue;
    const off = String(r.office_name || '').toUpperCase(); if (!off) continue;
    const c = cnt.get(m[1]) || new Map(); c.set(off, (c.get(off) || 0) + 1); cnt.set(m[1], c);
  }
  const map = new Map();
  for (const [z, c] of cnt) { let best = null, n = -1; for (const [o, k] of c) if (k > n) { best = o; n = k; } map.set(z, best); }
  state._ghlZipMemo = { src: subs, map };
  return map;
}

// Current customers aren't leads (per Isaac, Nov 19): a phone on a FieldRoutes plan sold at least a day before the
// contact / opportunity came in, and not cancelled before it, was already a customer — left out of every lead count
// (contacts here, opportunities on the Marketing dashboard). Former customers (every plan cancelled) still count.
function ghlIsCurrentCustomer(phone, day) {
  const subs = state.reportingSubscriptions || [];
  let M = ghlIsCurrentCustomer._m;
  if (!M || M.src !== subs) {
    const by = new Map();
    for (const r of subs) {
      const p = String(r.phone || '').replace(/\D/g, '').slice(-10); if (p.length !== 10) continue;
      const sd = String(r.sold_date || r.initial_service || '').slice(0, 10); if (!sd) continue;
      (by.get(p) || by.set(p, []).get(p)).push([sd, r.subscription_date_canceled ? String(r.subscription_date_canceled).slice(0, 10) : '9999-12-31']);
    }
    M = ghlIsCurrentCustomer._m = { src: subs, by };
  }
  const L = phone && M.by.get(String(phone).replace(/\D/g, '').slice(-10)); if (!L || !day) return false;
  const d = String(day).slice(0, 10); const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); const cut = x.toISOString().slice(0, 10);
  return L.some(([sd, cx]) => sd < cut && cx >= d);
}
// Every GHL lead with its credited provider + office. Memoized on the file,
// the source map and the paid-channel list.
function ghlLeads() {
  const G = state._ghl;
  if (!G || !G.rows || !G.rows.length) return null;
  const paid = ghlPaidSet();
  const sig = JSON.stringify(ghlSourceMap()) + '|' + [...paid].sort().join(',');
  const zipOff = _ghlZipOffice();
  const subs = state.reportingSubscriptions || null;
  const memo = state._ghlMemo;
  if (memo && memo.rows === G.rows && memo.opps === G.opps && memo.sig === sig && memo.zipOff === zipOff && memo.subs === subs) return memo.out;
  const isCurrent = ghlIsCurrentCustomer;
  const lab = G.labels;
  const pOf = (i) => i >= 0 ? ghlProviderOf(lab[i]) : null;
  // People: same phone or email = one person.
  const byPhone = new Map(), byEmail = new Map(); let nextId = 0;
  const pid = new Array(G.rows.length);
  G.rows.forEach((r, k) => {
    const p = r[4], e = r[5];
    let id = (p && byPhone.get(p)); if (id == null && e) id = byEmail.get(e);
    if (id == null) id = nextId++;
    if (p && !byPhone.has(p)) byPhone.set(p, id);
    if (e && !byEmail.has(e)) byEmail.set(e, id);
    pid[k] = id;
  });
  // Latest opportunity with a real source per phone / email → [date, time, provider].
  const oppLast = new Map();
  for (const o of (G.opps || [])) {
    const pv = o[1] >= 0 ? ghlProviderOf(lab[o[1]]) : null;
    if (!o[0] || !pv || pv === GHL_NOT_LEAD) continue;
    for (const k of [o[2] && 'p' + o[2], o[3] && 'e' + o[3]]) { if (!k) continue; const c = oppLast.get(k); if (!c || o[0] > c[0] || (o[0] === c[0] && (o[4] || '') >= c[1])) oppLast.set(k, [o[0], o[4] || '', pv]); }
  }
  const leads = [];
  const notLead = new Map();
  G.rows.forEach((r, k) => {
    const own = pOf(r[1]);
    if (own === GHL_NOT_LEAD) { notLead.set(lab[r[1]], (notLead.get(lab[r[1]]) || 0) + 1); return; }
    if (isCurrent(r[4], r[0])) { notLead.set('Current customer (FieldRoutes)', (notLead.get('Current customer (FieldRoutes)') || 0) + 1); return; }
    let credit = null, how = 'source';
    // LAST TOUCH = OPPORTUNITY SOURCE (per Isaac, Oct 7, from the GoHighLevel
    // admin): the contact's source never changes after the first touch, but
    // each opportunity carries the source of the touch that opened it. So the
    // person's latest opportunity with a source wins, paid or not. No
    // opportunity on file: the contact's last attribution, then its source.
    const op = (r[4] && oppLast.get('p' + r[4])) || (r[5] && oppLast.get('e' + r[5])) || null;
    const la = pOf(r[3]);
    if (op) { credit = op[2]; how = 'opportunity source'; }
    // A lead VENDOR's contact (DoLead, ElectGen, Angi…) keeps the vendor even when GoHighLevel's attribution says
    // Facebook / Google (per Isaac, Oct 9): those vendors run their own Meta ads, so the click tag rides in on a
    // lead we bought from the vendor — our ad spend didn't produce it.
    else if (la && la !== GHL_NOT_LEAD && !(own && own !== GHL_NOT_LEAD && paid.has(own) && !AD_PROVIDERS.includes(own) && AD_PROVIDERS.includes(la))) { credit = la; how = 'last touch'; }
    if (!credit) credit = own || 'Unknown';
    leads.push({ d: r[0], mi: Number(r[0].slice(5, 7)) - 1, y: r[0].slice(0, 4), prov: credit, own: own || 'Unknown', how, office: zipOff.get(r[6]) || null, p: r[4], e: r[5], t: r[7] || '' });
  });
  const out = { leads, notLead, people: nextId, phones: byPhone, emails: byEmail };
  state._ghlMemo = { rows: G.rows, opps: G.opps, sig, zipOff, subs, out };
  return out;
}
// Month × provider × office counts for one year (Metrics).
function ghlLeadIndex(year) {
  const L = ghlLeads(); if (!L) return null;
  const Y = String(year);
  const ents = L.leads.filter(l => l.y === Y);
  const has = new Map(); for (const l of ents) has.set(l.prov, (has.get(l.prov) || 0) + 1);
  const cell = (chs, bs, i) => { let n = 0; for (const l of ents) { if (l.mi !== i) continue; if (chs && !chs.includes(l.prov)) continue; if (bs && !(l.office && bs.includes(l.office))) continue; n++; } return n; };
  return { has, cell, n: ents.length };
}
// Is this phone / email in GoHighLevel? (Lead reconciliation check.)
function ghlHasContact(phone, email) {
  const L = ghlLeads(); if (!L) return null;
  const p = String(phone || '').replace(/\D/g, '').replace(/^1(\d{10})$/, '$1').slice(0, 10);
  const e = String(email || '').trim().toLowerCase();
  return !!((p && L.phones.has(p)) || (e && L.emails.has(e)));
}

// Settings → Configurations: FieldRoutes source → channel (per Isaac, Nov 9). Every active FieldRoutes source, plus
// any source seen on a subscription this year, with its new-sale count, the channel it lands on, and how many
// GoHighLevel labels land on the same channel — so the two systems can be lined up row by row.
function reportingFrSourcesPanel() {
  const muted = { color: 'var(--text-muted)' };
  const admin = isAdminRole(state.profile?.role);
  const y = String(new Date().getFullYear());
  const subs = state.reportingSubscriptions || [];
  const seen = new Map();
  for (const r of subs) { const n = String(r.subscription_source || '').trim() || 'Unspecified'; const c = seen.get(n) || { n: 0, office: 0 }; if (String(r.sold_date || '').slice(0, 4) === y) { c.n++; if (String(r.sold_by_type || '').trim() === 'Office Staff') c.office++; } seen.set(n, c); }
  const names = new Set([...(typeof mkpFrSources === 'function' ? mkpFrSources() : []), ...seen.keys()]);
  const isRen = (n) => typeof reportingSourceClass === 'function' && reportingSourceClass(n) !== 'new';
  const list = [...names].map(n => ({ src: n, cnt: seen.get(n) || { n: 0, office: 0 }, renewal: isRen(n) })).sort((a, b) => (b.cnt.office - a.cnt.office) || (b.cnt.n - a.cnt.n) || a.src.localeCompare(b.src));
  const map = frSourceMap(), gmap = ghlSourceMap();
  const provs = [...new Set([...(typeof MKTG_DEFAULT_CHANNELS !== 'undefined' ? MKTG_DEFAULT_CHANNELS : []), ...AD_PROVIDERS, 'PestBooker', 'Organic', 'Referral', ...Object.values(map).filter(v => v && v !== GHL_SELF), ...Object.values(gmap).filter(v => v && v !== GHL_NOT_LEAD && v !== GHL_SELF)])].sort();
  // GoHighLevel labels per channel (what the lead side calls it).
  const G = state._ghl; const ghlByCh = new Map();
  if (G && G.labels) for (const lbl of G.labels) { const p = ghlProviderOf(lbl); if (!p || p === GHL_NOT_LEAD) continue; (ghlByCh.get(p) || ghlByCh.set(p, []).get(p)).push(lbl); }
  const th = (t) => el('th', { class: 'px-2 py-1.5 text-left text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, t);
  const td = (v, st) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap', style: st || {} }, v == null || v === '' ? '—' : v);
  const sel = (x) => {
    const o = map[x.src]; const a = ghlAutoProvider(x.src); const autoTo = a && a !== GHL_NOT_LEAD ? a : x.src;
    const autoLbl = 'Auto · ' + autoTo;
    if (!admin) return o == null ? autoLbl : o === GHL_SELF ? 'Its own name' : o;
    return el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', maxWidth: '240px' },
      onchange: (e) => { const v = e.target.value; setFrSourceMap(x.src, v === '__auto' ? null : v); state._mklMemo = {}; mountApp(); } },
      el('option', { value: '__auto', selected: o == null }, autoLbl),
      el('option', { value: GHL_SELF, selected: o === GHL_SELF }, 'Its own name (' + x.src + ')'),
      ...provs.map(p => el('option', { value: p, selected: o === p }, p)));
  };
  const deptSel = (x) => {
    const o = frSourceDeptMap()[x.src], d = frSourceDeptDefault(x.src), lbl = (k) => (FR_DEPTS.find(z => z[0] === k) || [k, k])[1];
    if (!admin) return lbl(o || d);
    return el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', title: 'Only Office Staff sources show as channels on Marketing', style: { borderColor: 'var(--border-2)', background: 'var(--card)' },
      onchange: (e) => { const v = e.target.value; setFrSourceDept(x.src, v === '__auto' ? null : v); state._mklMemo = {}; mountApp(); } },
      el('option', { value: '__auto', selected: o == null }, 'Auto · ' + lbl(d)),
      ...FR_DEPTS.map(([k, l]) => el('option', { value: k, selected: o === k }, l)));
  };
  const open = !!state._frCfgOpen;
  const unmatched = list.filter(x => !x.renewal && x.cnt.office > 0 && !ghlByCh.has(frChannelOf(x.src)));
  return el('div', { class: 'card p-3', id: 'cfg-frsrc' },
    el('div', { class: 'flex items-center gap-3 flex-wrap mb-2' },
      el('div', { class: 'text-sm font-bold' }, 'FieldRoutes sources → channel'),
      el('div', { class: 'text-[11px] flex-1', style: muted }, 'The source on a FieldRoutes account decides which channel its sale counts under on Marketing → Metrics; the GoHighLevel label decides the lead. Department: only Office Staff sources show as channels on Marketing. Point both at the same channel name and the channel’s close rate, CAC and return line up. Auto uses the same rules as the GoHighLevel list; pick a channel to override.')),
    el('div', { class: 'text-[11px] mb-2' }, list.length + ' sources · ' + (unmatched.length ? el('span', { style: { color: '#A9441F', fontWeight: '600' } }, unmatched.length + ' with Office Staff sales this year but no GoHighLevel label on the same channel: ' + unmatched.slice(0, 6).map(x => x.src).join(', ') + (unmatched.length > 6 ? '…' : '')).textContent : 'every source with Office Staff sales this year has GoHighLevel labels on its channel')),
    el('button', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => { state._frCfgOpen = !open; mountApp(); } }, (open ? 'Hide' : 'Show') + ' the ' + list.length + ' sources'),
    open ? el('div', { class: 'scroll-x mt-2' }, el('table', { class: 'w-full text-[11px]' },
      el('thead', {}, el('tr', {}, th('FieldRoutes source'), th('Class'), th('Sales ' + y), th('Office Staff'), th('Department'), th('Channel'), th('GoHighLevel labels on this channel'))),
      el('tbody', {}, ...list.map(x => { const ch = frChannelOf(x.src); const g = ghlByCh.get(ch) || []; return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        td(x.src, { fontWeight: '600' }), td(x.renewal ? (typeof reportingSourceClass === 'function' ? reportingSourceClass(x.src) : 'renewal') : 'new', x.renewal ? muted : null), td(x.cnt.n.toLocaleString()), td(x.cnt.office.toLocaleString()), td(deptSel(x)), td(sel(x)),
        td(g.length ? g.slice(0, 4).join(', ') + (g.length > 4 ? ' +' + (g.length - 4) : '') : (x.renewal ? '—' : 'none'), g.length ? muted : x.renewal ? muted : { color: '#A9441F', fontWeight: '600' })); })))) : null);
}

// Scroll one way at a time (per Isaac, Nov 19 — "I should only be able to slide horizontal or vertical"): a trackpad
// swipe moves a wide table sideways OR up and down, whichever way it mostly went, never both. When the box can't
// scroll further up / down, the page takes the vertical swipe.
function axisLockScroll(n) {
  if (!n || n._axisLock) return n; n._axisLock = true;
  n.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? n.clientHeight : 1, dx = e.deltaX * k, dy = e.deltaY * k;
    if (!dx || !dy) return;
    e.preventDefault();
    if (Math.abs(dx) > Math.abs(dy)) { n.scrollLeft += dx; return; }
    const atEnd = dy < 0 ? n.scrollTop <= 0 : n.scrollTop + n.clientHeight >= n.scrollHeight - 1;
    if (n.scrollHeight > n.clientHeight && !atEnd) { n.scrollTop += dy; return; }
    let p = n.parentElement; while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    if (p) p.scrollTop += dy; else window.scrollBy(0, dy);
  }, { passive: false });
  return n;
}
const _axisLockEl = (...a) => axisLockScroll(el(...a));
// Marketing to-do (per Isaac, Nov 16): every GoHighLevel source label with opportunities in the selected month (was the last 90 days until Nov 19) that
// maps to nothing yet — pick its channel right here (or "Its own source" / "Not a new lead"); the pick is the same
// one Settings → Configurations → GoHighLevel sources keeps, so Channels, Metrics and the misattribution audit all
// read it at once. Nothing to map → no card.
function ghlUnmappedTodoCard() {
  const G = state._ghl; if (!G || !G.opps || !G.labels) return null;
  const admin = isAdminRole(state.profile?.role);
  // Window = the month picked top-right on Marketing (per Isaac, Nov 19 — it should run down toward zero as sources get
  // mapped), not a trailing 90 days. "recent" below means "in that month".
  const W = typeof mklWindow === 'function' ? mklWindow() : (() => { const v = new Date().toISOString().slice(0, 7); return { from: v + '-01', to: v + '-31', label: v }; })();   // month, YTD or full year
  const sinceIso = W.from, untilIso = W.to;
  const inWin = (d) => d >= sinceIso && d <= untilIso;
  const ymLbl = W.label;
  const map = ghlSourceMap(), lab = G.labels;
  const chSet = typeof mkmChannelSet === 'function' ? mkmChannelSet() : null;
  const isMapped = (label) => { const pv = ghlProviderOf(label); if (!pv) return false; if (pv === GHL_NOT_LEAD) return true; return !chSet || chSet.has(pv); };
  // These labels are the OPPORTUNITY's source field (whatever the workflow that created the opportunity wrote
  // there). The contact's own source is a different field — shown beside each label so an odd one can be placed.
  const byP = new Map(), byE = new Map();
  for (const r of G.rows || []) { const cs = r[1] >= 0 ? lab[r[1]] : ''; if (!cs) continue; if (r[4] && !byP.has(r[4])) byP.set(r[4], cs); if (r[5] && !byE.has(r[5])) byE.set(r[5], cs); }
  const cnt = new Map(); let blank = 0, blankRecent = 0;
  for (const o of G.opps) {
    if (!o || !o[0]) continue;
    if (o[1] == null || o[1] < 0) { blank++; if (inWin(o[0])) blankRecent++; continue; }
    const label = lab[o[1]]; if (!label || isMapped(label)) continue;
    const c = cnt.get(label) || { n: 0, recent: 0, last: '', cs: new Map() }; c.n++; if (inWin(o[0])) c.recent++; if (o[0] > c.last) c.last = o[0];
    const cs = (o[2] && byP.get(o[2])) || (o[3] && byE.get(o[3])) || ''; if (cs && inWin(o[0])) c.cs.set(cs, (c.cs.get(cs) || 0) + 1);
    cnt.set(label, c);
  }
  const csTop = (c) => [...c.cs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => k + ' (' + n + ')').join(' · ');
  const list = [...cnt.entries()].filter(([, c]) => c.recent > 0).map(([label, c]) => ({ label, ...c })).sort((a, b) => b.recent - a.recent);
  if (!list.length) return null;
  const muted = { color: 'var(--text-muted)' };
  const provs = [...new Set([...(typeof MKTG_DEFAULT_CHANNELS !== 'undefined' ? MKTG_DEFAULT_CHANNELS : []), ...(typeof AD_PROVIDERS !== 'undefined' ? AD_PROVIDERS : []), 'PestBooker', 'Organic', ...Object.values(map).filter(v => v && v !== GHL_NOT_LEAD && v !== GHL_SELF), ...(chSet ? [...chSet] : [])])].filter(Boolean).sort();
  const pick = (x) => el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: { borderColor: '#DC2626', background: 'var(--card)', maxWidth: '240px' }, disabled: !admin,
      onchange: (e) => { const v = e.target.value; if (!v) return; setGhlSourceMap(x.label, v); if (typeof mkpAllLeads === 'function') mkpAllLeads._m = null; state._mklMemo = {}; state._mkpMemo = null; mountApp(); } },
    el('option', { value: '', selected: true, disabled: true }, 'Map to…'),
    ...provs.map(p => el('option', { value: p }, p)),
    el('option', { value: GHL_SELF }, 'Its own channel (' + x.label + ')'),
    el('option', { value: GHL_NOT_LEAD }, 'Not a new lead'));
  const open = state._ghlTodoOpen === true;   // closed by default (per Isaac, Nov 16)
  const total = list.reduce((t, x) => t + x.recent, 0);
  const head = el('button', { class: 'w-full flex items-center gap-2 px-4 py-2.5 text-left', onclick: () => { state._ghlTodoOpen = !open; mountApp(); } },
    el('span', { class: 'inline-block rounded-full', style: { width: '8px', height: '8px', background: '#DC2626' } }),
    el('span', { class: 'text-[11px] uppercase tracking-widest font-bold' }, 'Unmapped GoHighLevel sources'),
    el('span', { class: 'text-[11px]', style: muted }, list.length + ' source' + (list.length === 1 ? '' : 's') + ' · ' + total.toLocaleString() + ' opportunit' + (total === 1 ? 'y' : 'ies') + ' in ' + ymLbl + ' with no channel — counted as not a lead until mapped' + (open ? '' : ' · ' + list.slice(0, 3).map(x => x.label).join(', ') + (list.length > 3 ? '…' : ''))),
    el('span', { class: 'ml-auto text-[11px]', style: muted }, open ? '▴' : '▾'));
  const th = (t) => el('th', { class: 'px-3 py-1.5 text-left text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: Object.assign({ background: 'var(--card-2)' }, muted) }, t);
  const td = (v, st) => el('td', { class: 'px-3 py-1 whitespace-nowrap tabular-nums', style: st || {} }, v);
  return el('div', { class: 'card overflow-hidden', style: { borderColor: 'rgba(220,38,38,.45)' } }, head,
    open ? _axisLockEl('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)', maxHeight: '40vh', overflowY: 'auto', touchAction: 'pan-x pan-y' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Opportunity source'), th('Leads · ' + ymLbl), th('All time'), th('Last seen'), th('Contact source (most common)'), th('Channel'))),
      el('tbody', {}, ...list.map(x => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(x.label, { fontWeight: '700' }), td(x.recent.toLocaleString()), td(x.n.toLocaleString(), muted), td(x.last, muted), td(csTop(x) || '—', muted), el('td', { class: 'px-3 py-1' }, pick(x)))),
        blankRecent ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td('(no source on the opportunity)', Object.assign({ fontStyle: 'italic' }, muted)), td(blankRecent.toLocaleString()), td(blank.toLocaleString(), muted), td('—', muted), td('—', muted), td('Nothing to map — these need a source set in GoHighLevel.', muted)) : null))) : null,
    open ? el('div', { class: 'px-4 py-2 border-t text-[10px]', style: { borderColor: 'var(--border)', color: 'var(--text-subtle)' } }, 'These are the source field on the OPPORTUNITY (what the workflow that created it wrote), not the contact’s source — the contact’s is shown beside it to help place odd ones. Until mapped they count as not a lead (per Isaac, Nov 16). A pick here is the same mapping as Settings → Configurations → GoHighLevel sources; Metrics and the misattribution audit use it right away. New labels show up here as GoHighLevel starts sending them.') : null);
}

// Settings → Configurations: GHL source → provider, sync status.
function reportingGhlSourcesPanel() {
  ghlLoadLeads();
  const G = state._ghl;
  const muted = { color: 'var(--text-muted)' };
  const admin = isAdminRole(state.profile?.role);
  const btn = 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold';
  const head = el('div', { class: 'flex items-center gap-3 flex-wrap mb-2' },
    el('div', { class: 'text-sm font-bold' }, 'GoHighLevel sources → provider'),
    el('div', { class: 'text-[11px] flex-1', style: muted, title: '' }, 'Every source and attribution GoHighLevel records, mapped to a provider. A lead is credited to its last touch, which is the source on the person’s latest opportunity (the contact source only ever shows the first touch). With no opportunity on file it falls back to the contact’s last attribution, then its source. Paid or not makes no difference. Not a new lead = left out of lead counts (door-to-door, CRM workflows, current customers). Paid channels = Lead sources config + Facebook / Google.'),
    G && G.at ? el('span', { class: 'text-[10px]', style: muted }, 'synced ' + new Date(G.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (G.backfillDone ? '' : ' · history still loading')) : null,
    admin ? el('button', { class: btn, style: { borderColor: 'var(--border-2)' }, onclick: () => ghlSyncNow() }, '↻ Sync now') : null,
    el('button', { class: btn, style: { borderColor: 'var(--border-2)' }, onclick: () => { state._ghl = undefined; ghlLoadLeads(true); } }, 'Reload'));
  if (G === null) return el('div', { class: 'card p-3', id: 'cfg-ghl' }, head, el('div', { class: 'text-[11px] py-2', style: muted }, 'Loading GoHighLevel leads…'));
  if (!G || !G.rows.length) return el('div', { class: 'card p-3', id: 'cfg-ghl' }, head, el('div', { class: 'text-[11px] py-2', style: G && G.error ? { color: '#DC2626' } : muted },
    G && G.error ? 'Couldn’t read the GoHighLevel file: ' + G.error : 'No GoHighLevel sync yet — run the migration, then Sync now (it also runs every hour).'));
  const cnt = new Map();
  for (const r of G.rows) for (const [j, i] of [[0, r[1]], [1, r[2]], [2, r[3]]]) { if (i < 0) continue; const c = cnt.get(i) || [0, 0]; c[j === 0 ? 0 : 1]++; cnt.set(i, c); }
  const list = [...cnt.entries()].map(([i, c]) => ({ label: G.labels[i], asSource: c[0], asAttr: c[1] })).sort((a, b) => (b.asSource - a.asSource) || (b.asAttr - a.asAttr));
  const map = ghlSourceMap();
  const provs = [...new Set([...(typeof MKTG_DEFAULT_CHANNELS !== 'undefined' ? MKTG_DEFAULT_CHANNELS : []), ...AD_PROVIDERS, 'PestBooker', 'Organic', ...Object.values(map).filter(v => v && v !== GHL_NOT_LEAD && v !== GHL_SELF)])].sort();
  const paid = ghlPaidSet();
  const L = ghlLeads();
  const th = (t) => el('th', { class: 'px-2 py-1.5 text-left text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, t);
  const td = (v, st) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap', style: st || {} }, v == null || v === '' ? '—' : v);
  const sel = (x) => {
    const o = map[x.label]; const a = ghlAutoProvider(x.label);
    const autoLbl = 'Auto · ' + (a === GHL_NOT_LEAD ? 'Not a new lead' : (a || x.label + ' (own source)'));
    if (!admin) return o == null ? autoLbl : o === GHL_NOT_LEAD ? 'Not a new lead' : o === GHL_SELF ? 'Its own source' : o;
    return el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', maxWidth: '240px' },
      onchange: (e) => { const v = e.target.value; setGhlSourceMap(x.label, v === '__auto' ? null : v); mountApp(); } },
      el('option', { value: '__auto', selected: o == null }, autoLbl),
      el('option', { value: GHL_SELF, selected: o === GHL_SELF }, 'Its own source (' + x.label + ')'),
      el('option', { value: GHL_NOT_LEAD, selected: o === GHL_NOT_LEAD }, 'Not a new lead'),
      ...provs.map(p => el('option', { value: p, selected: o === p }, p)));
  };
  const open = !!state._ghlCfgOpen;
  const y = String(new Date().getFullYear());
  const yLeads = L ? L.leads.filter(l => l.y === y) : [];
  const noOff = yLeads.filter(l => !l.office).length;
  return el('div', { class: 'card p-3', id: 'cfg-ghl' }, head,
    el('div', { class: 'text-[11px] mb-2' }, G.rows.length.toLocaleString() + ' GoHighLevel contacts · ' + (L ? L.leads.length.toLocaleString() + ' new leads (' + yLeads.length.toLocaleString() + ' in ' + y + ') · ' + [...L.notLead.values()].reduce((t, n) => t + n, 0).toLocaleString() + ' not new leads' : '') +
      (yLeads.length ? ' · ' + Math.round(noOff / yLeads.length * 100) + '% with no office (ZIP not in FieldRoutes)' : '')),
    el('button', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => { state._ghlCfgOpen = !open; mountApp(); } }, (open ? 'Hide' : 'Show') + ' the ' + list.length + ' sources'),
    open ? el('div', { class: 'scroll-x mt-2' }, el('table', { class: 'w-full text-[11px]' },
      el('thead', {}, el('tr', {}, th('GoHighLevel label'), th('Contacts (as source)'), th('As attribution'), th('Provider'), th('Paid?'))),
      el('tbody', {}, ...list.map(x => { const pv = ghlProviderOf(x.label); return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        td(x.label), td(x.asSource.toLocaleString()), td(x.asAttr.toLocaleString()), td(sel(x)), td(pv === GHL_NOT_LEAD ? '—' : paid.has(pv) ? 'Paid' : 'Organic / own', paid.has(pv) ? { color: 'var(--ok)', fontWeight: '600' } : muted)); })))) : null);
}
