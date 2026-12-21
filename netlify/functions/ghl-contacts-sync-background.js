// GoHighLevel contacts → Supabase (per Isaac, Sep 30). Background worker,
// kicked hourly by ghl-scheduled.js. Two passes each run:
//   1. Incremental — newest-UPDATED contacts first, until we reach what the
//      last run already saw (catches new leads AND changed attribution).
//   2. Backfill — walks the full history (newest-added → Jan 1 of last
//      year) across runs, resuming from a saved cursor, until done.
// Then it rebuilds reporting/ghl/leads.json.gz: one compact row per contact
// (date, source, first/last attribution, phone, email, ZIP) that Marketing →
// Metrics turns into leads by provider / office with last-paid-touch credit.
// Token + location: Netlify env GHL_PRIVATE_TOKEN / GHL_LOCATION_ID.
const zlib = require('zlib');
const { createClient } = require('@supabase/supabase-js');
const { requireSyncSecret } = require('../lib/sync-gate.js');

const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';
const PAGE = 500;
const SYNC_BUDGET_MS = 11 * 60 * 1000;   // leave room for the file build inside the 15-min background limit
const FETCH_MS = 20000;

function phone10(v) { let d = String(v == null ? '' : v).replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d.length >= 10 ? d.slice(0, 10) : ''; }
function srcOf(c) { let s = c.source; if (s && typeof s === 'object') s = s.name || s.value || null; return s == null ? '' : String(s).trim(); }
// An attribution object → one label the app can map to a provider.
function attrLabel(a) {
  if (!a || typeof a !== 'object') return typeof a === 'string' ? a.trim() : '';
  const s = a.utmSource || a.utm_source || a.sessionSource || '';
  if (s) return String(s).trim();
  if (a.gclid) return 'gclid';
  if (a.fbclid) return 'fbclid';
  return String(a.medium || a.referrer || '').trim();
}
// Campaign + click id (per Isaac, Oct 15 — Marketing Pulse campaign drilldowns). Columns from
// migrations/20261015g_ghl_contacts_campaign.sql; until it's run the sync keeps writing without them.
function attrCampaign(a) { if (!a || typeof a !== 'object') return ''; return String(a.utmCampaign || a.utm_campaign || a.campaign || a.campaignName || a.utmCampaignId || a.campaignId || '').trim().slice(0, 160); }
function attrClick(a) { if (!a || typeof a !== 'object') return ''; return a.gclid ? 'gclid' : a.fbclid ? 'fbclid' : (a.wbraid || a.gbraid) ? 'gclid' : ''; }
let CAMPAIGN_COLS = true;
// An office written on the contact as a tag: "office: Atlanta", "Office - Myrtle Beach", "office_destin". Blank = none.
function officeTag(tags) {
  for (const t of Array.isArray(tags) ? tags : []) { const m = /^\s*office\s*[:\-_|]\s*(.+?)\s*$/i.exec(String(t || '')); if (m) return m[1].replace(/[_-]+/g, ' ').trim(); }
  return '';
}
// The agency that ran the ad, when Pest AI tags the contact with it (per Isaac, Nov 25 2026): "ROR" or "Gravitate",
// as a whole word inside any tag ("ror", "ROR - Atlanta", "gravitate lead"). Blank = neither. Shown as-is; counts nothing.
function agencyTag(tags) {
  let ror = false;
  for (const t of Array.isArray(tags) ? tags : []) { const v = String(t || ''); if (/\bgravitate\b/i.test(v)) return 'Gravitate'; if (/(^|[^a-z0-9])ror([^a-z0-9]|$)/i.test(v)) ror = true; }
  return ror ? 'ROR' : '';
}
function toRow(c, loc) {
  const added = c.dateAdded || c.createdAt || null, upd = c.dateUpdated || added;
  return {
    id: String(c.id), location_id: loc, date_added: added, date_updated: upd,
    source: srcOf(c) || null, first_attr: attrLabel(c.attributionSource) || null, last_attr: attrLabel(c.lastAttributionSource) || null,
    phone10: phone10(c.phone || c.phoneNumber) || null, email: String(c.email || '').trim().toLowerCase() || null,
    postal_code: String(c.postalCode || '').trim().slice(0, 10) || null, city: c.city || null, state: c.state || null,
    tags: Array.isArray(c.tags) ? c.tags.slice(0, 30).map(String) : null, synced_at: new Date().toISOString(),
    ...(CAMPAIGN_COLS ? { first_campaign: attrCampaign(c.attributionSource) || null, last_campaign: attrCampaign(c.lastAttributionSource) || null,
      first_click: attrClick(c.attributionSource) || null, last_click: attrClick(c.lastAttributionSource) || null } : {}),
  };
}
async function search(headers, body) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), FETCH_MS);
  try {
    const r = await fetch(BASE + '/contacts/search', { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    return { ok: r.ok, status: r.status, j, txt };
  } finally { clearTimeout(t); }
}

// ── Opportunities (per Isaac, Oct 2): a contact carries ONE source — whoever
// created it — but every new lead for that person lands as its own pipeline
// opportunity with its own source and timestamp. Last-touch attribution needs
// those, so we keep them in reporting/ghl/opps.json.gz (id → compact row),
// merged every run. Needs the "View Opportunities" scope on the token; without
// it this pass logs the error and the rest of the sync carries on.
const OPP_PAGE = 100;
async function oppSearch(headers, qs) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), FETCH_MS);
  try {
    const r = await fetch(BASE + '/opportunities/search?' + new URLSearchParams(qs).toString(), { headers, signal: ac.signal });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    return { ok: r.ok, status: r.status, j, txt };
  } finally { clearTimeout(t); }
}
function oppRow(o, prev) {
  const c = (o.contact && typeof o.contact === 'object') ? o.contact : {};
  // [6] = pipeline stage id (per Isaac, Oct 6: the Demand drill shows where each lead sits in GoHighLevel).
  // [7] = the FIRST stage this opportunity was seen in (per Isaac, Nov 18 — calls vs forms vs AI calls by hour):
  //   every opportunity lands in New Lead - Calls / New Lead - Forms / AI Calls first and reps move it on from
  //   there, so the current stage loses how it arrived. Kept from the earlier stored row once set. On first sight,
  //   the current stage counts as the entry stage only if GoHighLevel says the stage has not changed since the
  //   opportunity was created (lastStageChangeAt within a minute of createdAt, or absent); otherwise '' = unknown.
  const created = Date.parse(o.createdAt || o.dateAdded || '') || 0, changed = Date.parse(o.lastStageChangeAt || '') || 0;
  const moved = created && changed && (changed - created) > 60 * 1000;
  const first = (prev && prev[7] != null) ? String(prev[7]) : (moved ? '' : String(o.pipelineStageId || ''));
  // [8] = source history (per Isaac, Nov 25 2026): Pest AI UPDATES an opportunity when the same person comes back
  //   through another channel (Facebook, then a Google Ads resubmission) instead of opening a new one. Each change of
  //   source is kept as [when seen, source], oldest first, so the earlier touch is not lost and the later one is a
  //   touch of its own. "When" is GoHighLevel's updatedAt when it is later than the last entry, else the time of this
  //   sync — never earlier than the change, at most one sync cycle (or a later stage move) after it. History starts
  //   the day this shipped: a change made before then shows as one change, dated when it was first noticed.
  const createdIso = o.createdAt || o.dateAdded || '';
  const src = String(o.source == null ? '' : o.source).trim();
  // A row stored BEFORE history was kept has no record of when its source last changed, so it starts from the source
  // it has today — no change is invented for it (fix, Nov 30 2026: the first run turned the Nov 19 rename of every
  // label into ~7,800 "changes" dated by updatedAt, which the app then read as thousands of new leads).
  let hist = (prev && Array.isArray(prev[8]) && prev[8].length) ? prev[8].slice() : [[createdIso, src || (prev ? String(prev[1] || '') : '')]];
  const last = hist[hist.length - 1];
  if (src && src !== last[1]) {
    if (!last[1]) last[1] = src;   // first seen with no source: the first real one is the original, not a change
    else { const lt = Date.parse(last[0]) || 0, up = Date.parse(o.updatedAt || '') || 0, now = Date.now(); hist.push([new Date(up > lt && up <= now ? up : now).toISOString(), src]); if (hist.length > 12) hist = [hist[0]].concat(hist.slice(-11)); }
  }
  // [9] = stage history (per Isaac, Dec 21 2026: "the day the opportunity moved to Sold" for attribution, and speed to lead):
  //   [[when, stageId], ...], oldest first. GoHighLevel's lastStageChangeAt is the exact moment the opportunity entered the
  //   stage it is in now, so a stage change seen by a sync is dated by it (never earlier than the entry before it). On first
  //   sight (rows stored before this shipped included) the current stage is dated by lastStageChangeAt straight away, so an
  //   opportunity sitting in Sold today gets its exact Sold date on the first run; the stages in between are not known and
  //   are not invented. Two moves between hourly syncs keep only the later one. Capped at 16 entries (first + last 15).
  const cur = String(o.pipelineStageId || ''), chIso = changed ? new Date(changed).toISOString() : '';
  let moves = (prev && Array.isArray(prev[9]) && prev[9].length) ? prev[9].slice() : null;
  if (!moves) moves = moved && chIso ? [[createdIso, first], [chIso, cur]] : [[createdIso, cur]];
  else if (cur && cur !== String(moves[moves.length - 1][1] || '')) {
    const lt = Date.parse(moves[moves.length - 1][0]) || 0, now = Date.now();
    moves.push([changed && changed >= lt && changed <= now + 60000 ? chIso : new Date(now).toISOString(), cur]);
    if (moves.length > 16) moves = [moves[0]].concat(moves.slice(-15));
  }
  return [createdIso, src, phone10(c.phone), String(c.email || '').trim().toLowerCase(), String(o.status || ''), String(o.contactId || c.id || ''), String(o.pipelineStageId || ''), first, hist, moves];
}
// Pipeline stage id → "Pipeline · Stage" (one small call per run; a failure just leaves stages blank).
async function stageNames(headers, loc) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), FETCH_MS);
  try {
    const r = await fetch(BASE + '/opportunities/pipelines?' + new URLSearchParams({ locationId: loc }).toString(), { headers, signal: ac.signal });
    const j = await r.json().catch(() => null); const out = {};
    const many = ((j && j.pipelines) || []).length > 1;
    for (const p of (j && j.pipelines) || []) for (const s of (p.stages || [])) if (s && s.id) out[String(s.id)] = (many && p.name ? p.name + ' \u00b7 ' : '') + (s.name || '');
    return out;
  } catch (e) { return {}; } finally { clearTimeout(t); }
}
async function syncOpps(sb, headers, loc, st, CUTOFF, started, log) {
  let store = {};
  try {
    const { data } = await sb.storage.from('reporting').download('ghl/opps.json.gz?t=' + Date.now());
    if (data) { const j = JSON.parse(zlib.gunzipSync(Buffer.from(await data.arrayBuffer())).toString()); if (j && j.byId) store = j.byId; }
  } catch (e) { /* first run — no file yet */ }
  const o = st.opp = st.opp || {};
  // One-time reset (Nov 30 2026): throw away the source "changes" recorded by the first run of history (see oppRow)
  // and start every opportunity from the source it has now. Real changes are recorded from here on.
  let histReset = false;
  if ((o.histV || 0) < 2) { for (const id of Object.keys(store)) { const r = store[id]; if (Array.isArray(r)) r[8] = [[r[0] || '', String(r[1] || '')]]; } o.histV = 2; histReset = true; }
  // When stage moves started being kept (oppRow [9]): opportunities created after this have every move from their first stage,
  // so the app can time the first move (speed to lead) for them only.
  if (!o.movesFrom) o.movesFrom = new Date().toISOString();
  // One-time re-walk so opportunities stored before the stage column pick it up.
  if (!o.stageV) { o.stageV = 1; o.backfillDone = false; delete o.backfillAfter; }
  let useOrder = o.noOrder ? false : true, pulled = 0;
  const page = async (cursor) => {
    const qs = { location_id: loc, limit: String(OPP_PAGE) };
    if (useOrder) qs.order = 'added_desc';
    if (cursor && cursor.startAfter) { qs.startAfter = String(cursor.startAfter); qs.startAfterId = String(cursor.startAfterId || ''); }
    let res = await oppSearch(headers, qs);
    if (!res.ok && useOrder && (res.status === 400 || res.status === 422)) { useOrder = false; o.noOrder = true; delete qs.order; res = await oppSearch(headers, qs); }
    return res;
  };
  const walk = async (cursor, stopBefore, budgetEnd, onCursor) => {
    for (let p = 0; p < 3000 && Date.now() < budgetEnd; p++) {
      const res = await page(cursor);
      if (!res.ok) { log.errors.push('opportunities ' + res.status + ' ' + String(res.txt).slice(0, 160)); return 'error'; }
      const os = (res.j && res.j.opportunities) || [];
      if (!os.length) return 'end';
      for (const x of os) if (x && x.id) store[String(x.id)] = oppRow(x, store[String(x.id)]);
      pulled += os.length;
      const meta = (res.j && res.j.meta) || {};
      const oldest = Math.min(...os.map(x => Date.parse(x.createdAt || x.dateAdded || 0) || Infinity));
      if (useOrder && isFinite(oldest) && oldest < stopBefore) return 'reached';
      if (!meta.startAfter || !meta.startAfterId || os.length < OPP_PAGE) return 'end';
      cursor = { startAfter: meta.startAfter, startAfterId: meta.startAfterId };
      if (onCursor) onCursor(cursor);
    }
    return 'budget';
  };
  const half = started + SYNC_BUDGET_MS / 2 + 60000, end = started + SYNC_BUDGET_MS;
  // Incremental: newest first until we pass what the last run saw.
  if (o.mark) { const r = await walk(null, Date.parse(o.mark) - 2 * 86400000, half); if (r !== 'error') o.mark = new Date().toISOString(); }
  // Backfill: resume the walk back to the cutoff.
  if (!o.backfillDone) {
    if (!o.mark) o.mark = new Date().toISOString();
    const r = await walk(o.backfillAfter || null, CUTOFF, end, (c) => { o.backfillAfter = c; });
    if (r === 'reached' || r === 'end') { o.backfillDone = true; delete o.backfillAfter; }
  }
  // Refresh: once history is in, keep walking ALL of it with whatever time is left, a stretch per run, and start
  // over at the end (per Isaac, Nov 25 2026). The incremental pass above only sees opportunities CREATED in the last
  // two days, so a source Pest AI changed on an older opportunity was never picked up.
  else if (Date.now() < end - 20000) {
    const r = await walk(o.refreshAfter || null, CUTOFF, end, (c) => { o.refreshAfter = c; });
    if (r === 'reached' || r === 'end') { delete o.refreshAfter; o.refreshedAt = new Date().toISOString(); }
    log.oppRefresh = r;
  }
  log.opps = pulled; o.count = Object.keys(store).length;
  if (pulled || histReset) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ v: 1, at: new Date().toISOString(), byId: store })));
    const { error } = await sb.storage.from('reporting').upload('ghl/opps.json.gz', gz, { contentType: 'application/gzip', upsert: true });
    if (error) log.errors.push('opps upload: ' + error.message);
  }
  return store;
}

exports.handler = async (event) => {
  const _gate = requireSyncSecret(event); if (_gate) return _gate;
  const token = process.env.GHL_PRIVATE_TOKEN, loc = process.env.GHL_LOCATION_ID;
  if (!token || !loc) { console.log('[ghl-sync] GHL env not set — skipped'); return { statusCode: 200, body: 'skipped' }; }
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const started = Date.now();
  const headers = { Authorization: 'Bearer ' + token, Version: VERSION, Accept: 'application/json', 'Content-Type': 'application/json' };
  const cutoffYear = new Date().getUTCFullYear() - 1;
  const CUTOFF = Date.parse(cutoffYear + '-01-01T00:00:00Z');
  const { data: stRow } = await sb.from('app_settings').select('value').eq('key', 'ghl_sync').maybeSingle();
  const st = Object.assign({}, (stRow && stRow.value) || {});
  const log = { incremental: 0, backfill: 0, errors: [] };
  const upsert = async (contacts) => {
    let rows = contacts.filter(c => c && c.id).map(c => toRow(c, loc));
    if (!rows.length) return;
    let { error } = await sb.from('ghl_contacts').upsert(rows, { onConflict: 'id' });
    if (error && CAMPAIGN_COLS && /first_campaign|last_campaign|first_click|last_click/.test(error.message || '')) {
      CAMPAIGN_COLS = false; log.errors.push('campaign columns missing — run migrations/20261015g_ghl_contacts_campaign.sql');
      rows = contacts.filter(c => c && c.id).map(c => toRow(c, loc));
      ({ error } = await sb.from('ghl_contacts').upsert(rows, { onConflict: 'id' }));
    }
    if (error) throw new Error('upsert: ' + error.message);
  };
  const saveState = async () => { await sb.from('app_settings').upsert({ key: 'ghl_sync', value: st }, { onConflict: 'key' }); };

  // One-time re-walk (per Isaac, Oct 15): contacts stored before the campaign columns get them filled in.
  try {
    const probe = await sb.from('ghl_contacts').select('first_campaign').limit(1);
    if (probe.error) CAMPAIGN_COLS = false;
    else if (st.backfillDone && st.campaignWalk !== 1) { st.backfillDone = false; delete st.backfillAfter; st.campaignWalk = 1; }
  } catch (e) { CAMPAIGN_COLS = false; }
  try {
    // 1. Incremental (only once a backfill has started, so there's a mark to stop at).
    if (st.mark) {
      const stopAt = Date.parse(st.mark) - 3600000;
      let after = null, newest = null, field = 'dateUpdated';
      for (let p = 0; p < 400 && Date.now() - started < SYNC_BUDGET_MS / 2; p++) {
        const body = { locationId: loc, pageLimit: PAGE, sort: [{ field, direction: 'desc' }] };
        if (after) body.searchAfter = after;
        const res = await search(headers, body);
        if (!res.ok) { if (field === 'dateUpdated' && p === 0) { field = 'dateAdded'; p--; continue; } log.errors.push('incremental ' + res.status + ' ' + String(res.txt).slice(0, 160)); break; }
        const cs = (res.j && (res.j.contacts || res.j.data)) || [];
        if (!cs.length) break;
        if (!newest) newest = cs[0][field] || cs[0].dateAdded;
        await upsert(cs); log.incremental += cs.length;
        const lastT = Date.parse(cs[cs.length - 1][field] || cs[cs.length - 1].dateAdded || 0);
        if (lastT && lastT < stopAt) break;
        const nx = cs[cs.length - 1].searchAfter || (res.j && res.j.searchAfter);
        if (!nx || cs.length < PAGE) break;
        after = nx;
      }
      if (newest) st.mark = newest;
    }
    // 2. Backfill.
    if (!st.backfillDone) {
      if (!st.mark) st.mark = new Date().toISOString();
      let after = st.backfillAfter || null;
      for (let p = 0; p < 2000 && Date.now() - started < SYNC_BUDGET_MS; p++) {
        const body = { locationId: loc, pageLimit: PAGE, sort: [{ field: 'dateAdded', direction: 'desc' }] };
        if (after) body.searchAfter = after;
        const res = await search(headers, body);
        if (!res.ok) { log.errors.push('backfill ' + res.status + ' ' + String(res.txt).slice(0, 160)); break; }
        const cs = (res.j && (res.j.contacts || res.j.data)) || [];
        if (!cs.length) { st.backfillDone = true; break; }
        await upsert(cs); log.backfill += cs.length;
        const lastAdded = Date.parse(cs[cs.length - 1].dateAdded || 0);
        const nx = cs[cs.length - 1].searchAfter || (res.j && res.j.searchAfter);
        if ((lastAdded && lastAdded < CUTOFF) || !nx || cs.length < PAGE) { st.backfillDone = true; break; }
        after = nx; st.backfillAfter = after;
        if (p % 20 === 19) await saveState();
      }
      if (st.backfillDone) delete st.backfillAfter;
    }
  } catch (e) { log.errors.push(String(e.message || e)); }
  let oppStore = {};
  try { oppStore = await syncOpps(sb, headers, loc, st, CUTOFF, started, log); } catch (e) { log.errors.push('opps: ' + String(e.message || e)); }
  st.lastRunAt = new Date().toISOString(); st.lastRun = log;
  await saveState();

  // 3. Compact file for the app.
  try {
    const labels = [], li = new Map();
    const L = (s) => { if (!s) return -1; if (!li.has(s)) { li.set(s, labels.length); labels.push(s); } return li.get(s); };
    const rows = [], byContact = new Map();
    const hhmm = (iso) => { const m = /T(\d{2}:\d{2})/.exec(String(iso || '')); return m ? m[1] : ''; };
    const from = new Date(CUTOFF).toISOString();
    for (let off = 0; off < 1000000; off += 1000) {
      const { data, error } = await sb.from('ghl_contacts').select('id,date_added,source,first_attr,last_attr,phone10,email,postal_code,tags' + (CAMPAIGN_COLS ? ',first_campaign,last_campaign,first_click,last_click' : ''))
        .gte('date_added', from).order('date_added', { ascending: true }).order('id', { ascending: true }).range(off, off + 999);
      if (error) throw new Error('read: ' + error.message);
      for (const r of data || []) { rows.push([String(r.date_added || '').slice(0, 10), L(r.source), L(r.first_attr), L(r.last_attr), r.phone10 || '', r.email || '', String(r.postal_code || '').slice(0, 5), hhmm(r.date_added),
        // [8] first campaign, [9] last campaign (label indexes), [10] click id kind 'g' / 'f' / '' (per Isaac, Oct 15).
        L(r.first_campaign), L(r.last_campaign), (r.last_click || r.first_click) === 'gclid' ? 'g' : (r.last_click || r.first_click) === 'fbclid' ? 'f' : '',
        // [11] office Pest AI stamps on the contact as a tag "office: Atlanta" / "Office - Atlanta" (per Isaac, Nov 18) — beats the ZIP guess in the app.
        L(officeTag(r.tags)),
        // [12] agency tag on the contact: 'ROR' / 'Gravitate' (per Isaac, Nov 25) — shown on the leads drill-down.
        L(agencyTag(r.tags))]);
        if (r.id) byContact.set(String(r.id), [r.phone10 || '', r.email || '', r.last_campaign || r.first_campaign || '']); }
      if (!data || data.length < 1000) break;
    }
    // One row per opportunity: [date, source label, phone, email, HH:MM (UTC), status, stage index (into `stages`, -1 = none), campaign label, FIRST stage index (-1 = unknown)].
    const stageMap = await stageNames(headers, loc); const stages = []; const stageIx = new Map();
    const SI = (id) => { const nm = stageMap[String(id || '')]; if (!nm) return -1; if (!stageIx.has(nm)) { stageIx.set(nm, stages.length); stages.push(nm); } return stageIx.get(nm); };
    // Birth stage from the "opportunity created" webhook (per Isaac, Nov 24 2026 — reps disposition calls within
    // minutes, so this hourly sync rarely sees a call card in New Lead - Calls). By opportunity id, else the same
    // contact's event within 15 minutes of the card's creation. Missing table / no events = the old first-seen stage.
    const born = new Map(), bornByContact = new Map();
    try {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('ghl_opp_created').select('opp_id, contact_id, created_at, stage_id, stage_name').gte('created_at', new Date(CUTOFF).toISOString()).range(from, from + 999);
        if (error) break;
        for (const e of data || []) { born.set(String(e.opp_id), e); if (e.contact_id) (bornByContact.get(String(e.contact_id)) || bornByContact.set(String(e.contact_id), []).get(String(e.contact_id))).push(e); }
        if (!data || data.length < 1000) break;
      }
    } catch (e) { /* table not there yet */ }
    const SIname = (nm) => { if (!nm) return -1; for (const k in stageMap) if (stageMap[k] === nm || String(stageMap[k]).endsWith(' · ' + nm) || String(stageMap[k]).replace(/\s+/g, ' ').endsWith(' · ' + String(nm).replace(/\s+/g, ' '))) return SI(k); return -1; };
    const bornIx = (id, o) => {
      let e = born.get(String(id));
      if (!e && o[5]) { const t = Date.parse(o[0]) || 0; e = (bornByContact.get(String(o[5])) || []).find(x => Math.abs((Date.parse(x.created_at) || 0) - t) <= 15 * 60000); }
      if (!e) return null;
      const i = e.stage_id ? SI(e.stage_id) : -1; return i >= 0 ? i : SIname(e.stage_name);
    };
    const opps = [];
    for (const id of Object.keys(oppStore || {})) {
      const o = oppStore[id]; const iso = String(o[0] || ''); if (!iso || Date.parse(iso) < CUTOFF) continue;
      const c = byContact.get(o[5]) || ['', ''];
      const ph = o[2] || c[0], em = o[3] || c[1]; if (!ph && !em) continue;
      // [1] is the source the opportunity CAME IN with; [9] lists each later source it was changed to, as
      // [date, HH:MM, label] (0 = never changed) — the app counts each as a touch of its own (per Isaac, Nov 25).
      const hist = Array.isArray(o[8]) && o[8].length ? o[8] : null;
      const touches = hist && hist.length > 1 ? hist.slice(1).filter(h => h && h[0] && h[1]).map(h => [String(h[0]).slice(0, 10), hhmm(h[0]), L(h[1])]) : [];
      // [10] stage moves as [date, HH:MM, stage index] (UTC), oldest first; index -1 = a stage not known (see oppRow [9]).
      const mv = Array.isArray(o[9]) ? o[9].filter(m => m && m[0]).map(m => [String(m[0]).slice(0, 10), hhmm(m[0]), m[1] ? SI(m[1]) : -1]) : [];
      opps.push([iso.slice(0, 10), L(hist && hist[0][1] ? hist[0][1] : o[1]), ph, em, hhmm(iso), o[4] || '', SI(o[6]), L(c[2] || ''), (() => { const b = bornIx(id, o); return b != null && b >= 0 ? b : SI(o[7]); })(), touches.length ? touches : 0, mv.length ? mv : 0]);   // [7] the contact's campaign · [8] first stage seen (per Isaac, Nov 18)
    }
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ v: 2, histV: (st.opp && st.opp.histV) || 0, movesFrom: (st.opp && st.opp.movesFrom) || '', at: new Date().toISOString(), backfillDone: !!st.backfillDone, oppBackfillDone: !!(st.opp && st.opp.backfillDone), labels, rows, opps, stages })));
    const { error } = await sb.storage.from('reporting').upload('ghl/leads.json.gz', gz, { contentType: 'application/gzip', upsert: true });
    if (error) throw new Error('upload: ' + error.message);
    console.log('[ghl-sync] ok', JSON.stringify(log), 'file rows', rows.length, 'bytes', gz.length);
  } catch (e) { console.error('[ghl-sync] build failed', e); }
  return { statusCode: 200, body: 'ok' };
};
