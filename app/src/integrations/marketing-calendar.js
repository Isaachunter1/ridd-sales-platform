// ┌─ src/integrations/marketing-calendar.js ───────────────────────────────────
// │ Marketing → Content Calendar (per Isaac, Dec 8 2026).
// │ What each market talks about through the year, with the promotion that runs on top of it.
// │ Three parts, all saved with the shared config (admin rule "contentCalendar", one entry per year):
// │   1. the calendar: a focus per market per month; any month can start mid-month (a start day, Dec 22 2026);
// │   2. the promotions: the bundle running each period, for Standard markets and for Warm markets. A bundle is
// │      pest control at the offer price plus one thing free on the first service (rodent, mosquito, termite
// │      inspection) or nothing;
// │   3. the promotion library (Dec 10, replacing the Promotions card): every promotion as a card, and a builder
// │      for the one picked: service, what is included, prices, reason, goal, the offer line that writes itself,
// │      three hooks, the primary text, headline, and the lines the calendar wrote before.
// │ A year with nothing saved shows the built-in calendar; nothing is stored until something is changed.
// │ New / Current (per Isaac, Dec 22 2026): a toggle swaps between the new-customer calendar (everything above) and a
// │   current-customer one for the yearly upsell campaign. Current starts empty and is saved on its own, under
// │   "current-<year>" in the same admin rule. It is separate from the GHL drip campaigns.
// └────────────────────────────────────────────────────────────────────────────
// One column per month (per Isaac, Dec 22 2026: "get rid of the Feb 1-14 and Feb 15-28 breakout and just do Feb to be
// consistent"). A month that starts its focus mid-month carries a start day instead (see _mccNorm `d`).
const MCC_PERIODS = [['Jan', 'Jan 1', 'Jan 31'], ['Feb', 'Feb 1', 'Feb 28'], ['Mar', 'Mar 1', 'Mar 31'], ['Apr', 'Apr 1', 'Apr 30'], ['May', 'May 1', 'May 31'],
  ['Jun', 'Jun 1', 'Jun 30'], ['Jul', 'Jul 1', 'Jul 31'], ['Aug', 'Aug 1', 'Aug 31'], ['Sep', 'Sep 1', 'Sep 30'], ['Oct', 'Oct 1', 'Oct 31'], ['Nov', 'Nov 1', 'Nov 30'], ['Dec', 'Dec 1', 'Dec 31']];
// code, label, tint
const MCC_FOCUS = [['PR', 'Pest + Rodent', 'rgba(169,68,31,.18)'], ['PM', 'Pest + Mosquito', 'rgba(13,148,136,.18)'], ['P', 'Pest', 'rgba(95,108,91,.16)'], ['PT', 'Pest + Termite', 'rgba(124,58,237,.16)']];
const MCC_STD = ['PR', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PR', 'PR'];
const MCC_WARM = ['PT', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PT', 'PT'];
// Start day per month (0 = the 1st): mosquito starts Feb 15, so Jan's rodent focus runs through Feb 14.
const MCC_DAYS = [0, 15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const _mccDay = (v) => { const n = Math.round(Number(v)); return n >= 2 && n <= 31 ? n : 0; };
// A row saved when February was two columns (13 slots): Feb takes the second half's value from the 15th when the
// halves differ, so Jan 1 - Feb 14 and Feb 15 on read exactly as before. { v: 12 values, d: 12 start days } or null.
function _mccFold(a) {
  if (!Array.isArray(a) || a.length !== 13) return null;
  const s = (x) => x == null ? '' : String(x), h1 = s(a[1]), h2 = s(a[2]), split = !!h2 && h2 !== h1;
  return { v: [s(a[0]), split ? h2 : h1].concat(a.slice(3).map(s)), d: MCC_DAYS.map((_, i) => i === 1 && split && h1 ? 15 : 0) };
}
// A market can have several satellites (per Isaac, Dec 8): nearby areas that follow it.
const _mccMk = (n, sat, warm) => ({ n, sats: sat ? [sat] : [], warm: !!warm, f: (warm ? MCC_WARM : MCC_STD).slice(), d: MCC_DAYS.slice() });
// The starting calendar: Isaac's windows (Dec 8) — rodent Jan to mid-Feb and Nov–Dec, mosquito mid-Feb to April,
// general pest May–October; Destin and Fort Myers run termite where the others run rodent.
const MCC_DEFAULT = {
  price: 39, regular: 199,   // $39 is RIDD's lowest offer (per Isaac, Dec 8; $1 was floated and dropped the same day)
  markets: [_mccMk('Salt Lake'), _mccMk('Charleston', 'Savannah'), _mccMk('Myrtle Beach', 'Wilmington'), _mccMk('Virginia Beach', 'Richmond'), _mccMk('Raleigh'), _mccMk('Atlanta'), _mccMk('Detroit'),
    _mccMk('Little Rock'), _mccMk('Joplin', 'Springfield & Joplin'), _mccMk('Destin', 'Panama City', true), _mccMk('Fort Myers', '', true)],
  promo: {
    std: ['rodent', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'rodent', 'rodent'],
    warm: ['termite', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'termite', 'termite'] },
  pd: { std: MCC_DAYS.slice(), warm: MCC_DAYS.slice() },
};
// The bundles a promotion can run (per Isaac, Dec 8: "promotional ad copy ... based on the bundled offer we are
// running"): code, name on the calendar, what is free on the first service. The lead is always pest control.
const MCC_BUNDLES = [['rodent', 'Rodent', 'rodent treatment'], ['mosquito', 'Mosquito', 'mosquito treatment'], ['termite', 'Termite', 'termite inspection'], ['pest', 'Pest only', '']];
const MCC_LEAD = 'pest control';
// Which calendar the page shows (per Isaac, Dec 22 2026): 'new' customers (the original) or 'current' customers.
const MCC_AUDS = [['new', 'New'], ['current', 'Current']];
function mccAud() { let a = state._mccAud; if (!a) { try { a = localStorage.getItem('mccAud'); } catch (e) { /* private mode */ } }
  return a === 'current' ? 'current' : 'new'; }
function mccSetAud(a) { state._mccAud = a === 'current' ? 'current' : 'new'; try { localStorage.setItem('mccAud', state._mccAud); } catch (e) { /* private mode */ } }
// Where a calendar is stored: the year for new customers (as before), "current-<year>" for current customers.
const mccKey = (year, aud) => (aud || mccAud()) === 'current' ? 'current-' + year : String(year);
// The current-customer calendar starts cleared out: same markets, no focus and no promotion in any period.
function mccBlank() { const D = JSON.parse(JSON.stringify(MCC_DEFAULT)), N = MCC_PERIODS.length;
  D.markets.forEach(m => { m.f = Array(N).fill(''); m.d = Array(N).fill(0); }); D.promo = { std: Array(N).fill(''), warm: Array(N).fill('') }; D.pd = { std: Array(N).fill(0), warm: Array(N).fill(0) }; return D; }
const mccStart = (aud) => (aud || mccAud()) === 'current' ? mccBlank() : MCC_DEFAULT;
function mccBundle(code) { const b = MCC_BUNDLES.find(x => x[0] === code); return b ? { code: b[0], name: b[1], lead: MCC_LEAD, free: b[2] } : null; }
// ── promotions by service (per Isaac, Dec 9) ─────────────────────────────────
// "Have promotions by service type: Pest, Rodent, Mole, Mosquito, Termite. And then we offer the bundled rate
// discounts and or just the initial discount promo price." A promotion is a service plus one of three shapes:
//   price  — that service's first visit at the offer price;
//   free   — the same, plus a second service's first treatment free;
//   bundle — two services on one plan at the bundled monthly rate.
// Each service: code, name, the plan as advertised, one treatment of it, then three prices from the Standard pricing
// sheet (app/src/admin/pricing.js): the one-time price for a new customer (the "regularly" figure, editable on the
// calendar; Mole has none on the sheet), the quarterly plan a month, and the same service a month as an add-on.
// Mosquito is the sheet's Tick, Flea & Mosquito. Termite Defense is its own subscription with no add-on rate, so it
// cannot be in a bundled rate; as a promotion it is the termite inspection.
const MCC_SERVICES = [
  ['pest', 'Pest', 'pest control', 'pest treatment', 199, 49, 20],
  ['rodent', 'Rodent', 'rodent control', 'rodent treatment', 249, 49, 20],
  ['mole', 'Mole', 'mole control', 'mole treatment', null, 69, 40],
  ['mosquito', 'Mosquito', 'mosquito control', 'mosquito treatment', 199, 69, 40],
  ['termite', 'Termite', 'termite inspection', 'termite inspection', 199, null, null]];
const MCC_TYPES = [['price', 'Initial price only'], ['free', 'Initial price + a free service'], ['bundle', 'Bundled monthly rate']];
function mccService(code) { const x = MCC_SERVICES.find(v => v[0] === code); return x ? { code: x[0], name: x[1], plan: x[2], treat: x[3], reg: x[4], mo: x[5], add: x[6] } : null; }
// A promotion code read into its parts. The four codes the calendar started with still mean what they meant:
// 'pest' is pest at the offer price; 'rodent' / 'mosquito' / 'termite' are pest plus that treatment free.
function mccSpec(code) {
  code = String(code || '');
  if (code === 'pest') return { code, type: 'price', lead: 'pest', second: '' };
  if (MCC_BUNDLES.some(b => b[0] === code)) return { code, type: 'free', lead: 'pest', second: code };
  const m = /^(price|free|bundle):([a-z]+)(?::([a-z]+))?$/.exec(code); if (!m) return null;
  const L = mccService(m[2]), S = m[3] ? mccService(m[3]) : null; if (!L) return null;
  if (m[1] === 'price') return m[3] ? null : { code, type: 'price', lead: L.code, second: '' };
  if (!S || S.code === L.code) return null;
  if (m[1] === 'bundle' && (L.mo == null || S.mo == null || S.add == null)) return null;
  return { code, type: m[1], lead: L.code, second: S.code };
}
// The code for a service and a shape: one of the four starting codes when it is the same promotion.
function mccCode(type, lead, second) {
  if (lead === 'pest' && type === 'price') return 'pest';
  if (lead === 'pest' && type === 'free' && MCC_BUNDLES.some(b => b[0] === second && b[0] !== 'pest')) return second;
  const code = type + ':' + lead + (type === 'price' ? '' : ':' + (second || '')); return mccSpec(code) ? code : '';
}
// What a promotion is called: on the calendar's dropdowns (short) and inside a deal name.
function mccPromoLabel(code) { const sp = mccSpec(code); if (!sp) return ''; const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null;
  return sp.type === 'price' ? L.name + ' only' : sp.type === 'bundle' ? L.name + ' + ' + S.name.toLowerCase() + ' bundle' : (sp.lead === 'pest' ? '+ Free ' : L.name + ' + free ') + S.name.toLowerCase(); }
function mccPromoName(code) { const sp = mccSpec(code); if (!sp) return 'Pest Deal'; const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null;
  return sp.type === 'price' ? L.name + ' Deal' : sp.type === 'bundle' ? L.name + ' + ' + S.name + ' Bundle' : (sp.lead === 'pest' ? S.name : L.name + ' + ' + S.name) + ' Deal'; }
function _mccNorm(C) {
  const D = MCC_DEFAULT, N = MCC_PERIODS.length, codes = MCC_FOCUS.map(f => f[0]), bcodes = MCC_BUNDLES.map(b => b[0]);
  const row = (a, dflt) => { const F = _mccFold(a); if (F) a = F.v; return Array.from({ length: N }, (_, i) => { const v = Array.isArray(a) ? a[i] : undefined; return v == null ? dflt[i] : String(v); }); };
  // Start days: from the saved days, else from a 13-slot row being folded, else the built-in days when the row itself
  // is the built-in one, else none.
  const days = (dSaved, a, dflt) => { const F = _mccFold(a); if (F) return F.d; if (Array.isArray(dSaved)) return Array.from({ length: N }, (_, i) => _mccDay(dSaved[i])); return Array.isArray(a) ? Array(N).fill(0) : dflt.slice(); };
  // A year saved while promotions pointed at an offers list (the first build, Dec 8): each slot becomes the bundle
  // its offer gave away, read from that offer's "free on the first service" text.
  const old = {}; (Array.isArray(C.offers) ? C.offers : []).forEach(o => { if (!o || !o.id) return; const f = String(o.free || '');
    old[String(o.id)] = /rodent|mouse|mice|rat/i.test(f) ? 'rodent' : /mosquito/i.test(f) ? 'mosquito' : /termite/i.test(f) ? 'termite' : 'pest'; });
  // Promotions made by hand (per Isaac, Dec 8). Each is a name and its own lines, and is picked on the Promotions rows
  // like a bundle, so its dates and markets come from where it sits on the calendar (no start, end or audience of its
  // own: "once I make a promotion at the bottom it should just add to the promotions dropdowns").
  const custom = (Array.isArray(C.custom) ? C.custom : []).filter(x => x && x.id).map(x => ({ id: String(x.id), name: String(x.name || '').trim(),
    lines: (Array.isArray(x.lines) ? x.lines : []).filter(l => l).map(l => ({ label: String(l.label || '').trim(), text: String(l.text || '') })) }));
  const cids = new Set(custom.map(x => 'c:' + x.id));
  const pr = (a) => row(a, Array(N).fill('')).map(v => bcodes.includes(v) || cids.has(v) || mccSpec(v) ? v : (old[v] || ''));
  // The regular price of each service. A year saved with the one "regular price" keeps it as pest's.
  const reg = {}; MCC_SERVICES.forEach(x => { const has = C.reg && typeof C.reg === 'object' && x[0] in C.reg, src = has ? C.reg[x[0]] : (x[0] === 'pest' && C.regular != null ? C.regular : x[4]);
    reg[x[0]] = src == null ? null : (Number(src) > 0 ? Number(src) : 0); });
  return {
    price: Number(C.price) >= 0 && C.price != null ? Number(C.price) : D.price, regular: reg.pest || 0, reg,
    // The promotion price of each service (per Isaac, Dec 18 2026). Empty = the offer price above stands in for it.
    // The promotion library's own list per season or holiday (per Isaac, Dec 18 2026: add and edit promotions). Absent = the built-in list.
    lib: (() => { const o = {}; if (C.lib && typeof C.lib === 'object') ['winter', 'spring', 'summer', 'fall', 'holiday'].forEach(k => { if (Array.isArray(C.lib[k])) o[k] = C.lib[k].filter(x => Array.isArray(x) && mccSpec(x[0])).map(x => [String(x[0]), String(x[1] || ''), String(x[2] || '')]); }); return o; })(),
    promoPrice: (() => { const o = {}; MCC_SERVICES.forEach(x => { const src = C.promoPrice && typeof C.promoPrice === 'object' ? C.promoPrice[x[0]] : null, v = Number(src); o[x[0]] = src != null && src !== '' && v >= 0 ? v : null; }); return o; })(),
    // Promotions built from a service and a shape; they stay in the calendar's dropdowns until deleted.
    built: (Array.isArray(C.built) ? C.built : []).map(String).filter((v, i, a) => mccSpec(v) && a.indexOf(v) === i),
    markets: (Array.isArray(C.markets) ? C.markets : D.markets).filter(m => m).map(m => ({ n: String(m.n || ''),
      // a year saved when a market had one satellite field keeps it (commas split it into several)
      sats: (Array.isArray(m.sats) ? m.sats : String(m.sat || '').split(',')).map(x => String(x || '').trim()).filter(Boolean), warm: !!m.warm,
      f: row(m.f, m.warm ? MCC_WARM : MCC_STD).map(v => v === '' || codes.includes(v) ? v : ''), d: days(m.d, m.f, MCC_DAYS) })),
    promo: { std: pr(C.promo && C.promo.std), warm: pr(C.promo && C.promo.warm) },
    pd: { std: days(C.pd && C.pd.std, C.promo && C.promo.std, MCC_DAYS), warm: days(C.pd && C.pd.warm, C.promo && C.promo.warm, MCC_DAYS) },
    // Ad copy lines typed over by hand (per Isaac, Dec 8): { '<deal id>': { '<line>': 'text' } }. A deal id is its
    // bundle and the periods it runs, so an edit belongs to that promotion and no other.
    custom,
    // A calendar deal renamed by hand (per Isaac: "edit the names of the promotions ... I'll have like renditions of
    // winter pest + rodent offers"): { '<deal id>': 'name' }. Blank or missing = the name that writes itself.
    names: (() => { const out = {}, src = C.names && typeof C.names === 'object' ? C.names : {}; for (const k in src) { const t = String(src[k] == null ? '' : src[k]).trim(); if (t) out[k] = t; } return out; })(),
    // What the builder holds for a promotion on top of its words (per Isaac, Dec 10): its own prices, the reason, the
    // goal, three hooks and the problem paragraph. Only what was typed over the written version is kept.
    deals: (() => { const out = {}, src = C.deals && typeof C.deals === 'object' ? C.deals : {};
      for (const id in src) { const R = src[id]; if (!R || typeof R !== 'object') continue; const o = {};
        ['price', 'reg'].forEach(k => { if (R[k] != null && R[k] !== '' && Number(R[k]) >= 0) o[k] = Number(R[k]); });
        ['reason', 'goal', 'h0', 'h1', 'h2', 'problem'].forEach(k => { if (R[k] != null) o[k] = String(R[k]); });
        if (Object.keys(o).length) out[id] = o; }
      return out; })(),
    copy: (() => { const out = {}, src = C.copy && typeof C.copy === 'object' ? C.copy : {};
      for (const d in src) { const L = src[d]; if (!L || typeof L !== 'object') continue; const o = {};
        for (const k in L) { const t = String(L[k] == null ? '' : L[k]).trim(); if (t) o[k] = t; } if (Object.keys(o).length) out[d] = o; }
      return out; })(),
  };
}
function mccCal(year, aud) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const C = R.contentCalendar && R.contentCalendar[mccKey(year, aud)];
  return C && typeof C === 'object' ? _mccNorm(C) : null;
}
function mccSave(year, C, aud) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const all = Object.assign({}, R.contentCalendar || {}); all[mccKey(year, aud)] = C;
  _setAdminRule('contentCalendar', all);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ }
}
const _mccLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// Month label / first day / last day for a year (February ends on the 29th in a leap year).
function mccPeriod(i, year) { const p = MCC_PERIODS[i]; return i === 1 && _mccLeap(Number(year)) ? ['Feb', p[1], 'Feb 29'] : p; }
const _mccDim = (i, year) => new Date(Number(year) || 2001, i + 1, 0).getDate();
// The first and last day of a run (from mccRuns) in words: "Jan 1" - "Feb 14".
function mccRunDates(r, year) { const M = (i) => MCC_PERIODS[i][0];
  return [M(r.from) + ' ' + (r.d0 || 1), r.end ? M(r.to + 1) + ' ' + r.end : mccPeriod(r.to, year)[2]]; }
const _mccOrd = (d) => d + (d % 100 >= 11 && d % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
const _mccUsd = (v) => '$' + (Math.round(Number(v) * 100) / 100).toLocaleString('en-US');
const _mccA = (w) => (/^[aeiou]/i.test(String(w).trim()) ? 'an ' : 'a ') + String(w).trim();
// The offer as it is advertised (Isaac's wording, Dec 8): "Get pest control for $1 (regularly $199) and get a rodent
// treatment added to your first service free. Offer ends Feb 14."
function mccOfferText(C, o, ends) {
  if (!o || !String(o.lead || '').trim()) return '';
  const price = Number(C.price) || 0, reg = Number(o.reg != null ? o.reg : C.regular) || 0, lead = o.lead.trim();
  return 'Get ' + (/ inspection$/i.test(lead) ? _mccA(lead) : lead) + ' for ' + _mccUsd(price) + (reg > price ? ' (regularly ' + _mccUsd(reg) + ')' : '')
    + (String(o.free || '').trim() ? ' and get ' + _mccA(o.free) + ' added to your first service free' : '') + '.' + (ends ? ' Offer ends ' + ends + '.' : '');
}
// The same offer the other way round ("get rodent control for $1 and a pest treatment free"). Only when both halves
// are a service ("… control" / "… treatment"); the regular price is left off, since it belongs to the lead service.
function mccOfferFlip(C, o, ends) {
  const lead = String((o && o.lead) || '').trim(), free = String((o && o.free) || '').trim();
  if (!/ control$/i.test(lead) || !/ treatment$/i.test(free)) return '';
  const price = Number(C.price) || 0;
  return 'Get ' + free.replace(/ treatment$/i, ' control') + ' for ' + _mccUsd(price) + ' and get ' + _mccA(lead.replace(/ control$/i, ' treatment')) + ' added to your first service free.' + (ends ? ' Offer ends ' + ends + '.' : '');
}
// A row as runs: consecutive months on the same value are one run, ending on the last day of its last month, or the day
// before the next month's start day when that month starts mid-month on something else. [{ id, from, to, d0, end }]
// with month indexes; d0 = the day the run starts (1 unless its first month has a start day), end = the day it stops
// inside the month after `to` (0 = it stops at the end of `to`). Months with nothing are left out.
function mccRuns(row, days) {
  const out = [], D = (i) => _mccDay(Array.isArray(days) ? days[i] : 0), r = row || []; let cur = null;
  r.forEach((id, i) => { if (id && cur && cur.id === id && !cur.cut) cur.to = i; else { cur = id ? { id, from: i, to: i, d0: D(i) || 1, end: 0 } : null; if (cur) out.push(cur); } });
  out.forEach(x => { const n = x.to + 1; if (n < r.length && D(n) > 1 && r[n] !== x.id) x.end = D(n) - 1; });
  return out;
}
// A promotion's name writes itself from when it runs and what it bundles: "Winter Rodent Deal", "Spring Mosquito
// Deal", "Summer Pest Deal", "Holiday Termite Deal". The season is the month in the middle of the run.
const _MCC_PERIOD_MONTH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
function mccDealName(code, from, to) {
  const m = _MCC_PERIOD_MONTH[Math.floor((from + to) / 2)];
  const season = m >= 11 ? 'Holiday' : m <= 2 ? 'Winter' : m <= 5 ? 'Spring' : m <= 8 ? 'Summer' : 'Fall';
  return season + ' ' + mccPromoName(code);
}
// Ad copy for one promotion (per Isaac, Dec 8). [{ k, label, text }]; a line that does not apply is left out.
// How the lines are written (his brief: "high conversion, scientifically backed verbiage"; "I like displaying $39
// initial service versus Get $160 off ... $160 off on its own would be a nebulous thing and a customer still doesn't
// know what they would be paying"):
//   · every line that mentions money says the price they PAY; the saving only ever rides beside it (anchoring:
//     the regular price is the reference point, the offer price is the answer);
//   · the bonus is "free", never "discounted" (a free item pulls harder than the same value off);
//   · the deadline says what the price becomes after it (a concrete loss, not "hurry");
//   · the guarantee removes the risk of committing to a plan; the proof line is other people's verdict;
//   · the last line tells them the one thing to do.
// Sources are on the "Offer ideas" tab of the content calendar sheet (Dec 8).
const MCC_PROOF = 'Rated 4.8 stars across 15,000+ reviews.';   // ridd.com homepage, read Dec 7 2026 — update when the count moves
function mccAdCopy(C, code, ends, name) {
  const sp = mccSpec(code); if (!sp) return [];
  const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null, regOf = (c) => Math.max(0, Number((C.reg || {})[c]) || 0);
  const price = Number(C.price) || 0, reg = regOf(sp.lead), P = _mccUsd(price), R = _mccUsd(reg), anchored = reg > price, save = anchored ? _mccUsd(reg - price) : '';
  const o = { lead: L.plan, free: sp.type === 'free' ? S.treat : '', reg }, out = [], endTxt = ends ? ' Offer ends ' + ends + '.' : '';
  if (sp.type === 'bundle') {
    // Two services on one plan: the first at its own monthly price, the second at the add-on price.
    const both = L.mo + S.add, apart = L.mo + S.mo, B = _mccUsd(both), A = _mccUsd(apart);
    out.push({ k: 'head', label: 'Headline', text: L.name + ' + ' + S.name.toLowerCase() + ' control for ' + B + ' a month.' });
    out.push({ k: 'monthly', label: 'Monthly', text: 'Apart they\u2019re ' + A + ' a month. Together they\u2019re ' + B + '. That\u2019s ' + _mccUsd(apart - both) + ' less every month.' });
    out.push({ k: 'offer', label: 'Offer', text: 'Bundle ' + L.plan + ' and ' + S.plan + ' for ' + B + ' a month (regularly ' + A + ') and your first service is ' + P + (anchored ? ' (regularly ' + R + ')' : '') + '.' + endTxt });
  } else {
    out.push({ k: 'head', label: 'Headline', text: P + ' ' + L.plan + (o.free ? ' + free ' + o.free + '.' : '.') });
    // The whole saving (per Isaac, Dec 9: the free treatment "is additional savings ... there's a step there that we
    // are missing"): what both services cost on their own, against the one price paid. Needs both regular prices.
    const regS = S ? regOf(S.code) : 0, total = reg + regS;
    if (o.free && reg > 0 && regS > 0 && total > price) out.push({ k: 'value', label: 'Value', text: 'Get ' + _mccUsd(total) + ' of service for ' + P + ': ' + L.plan + ' (' + R + ') plus ' + _mccA(S.treat) + ' (' + _mccUsd(regS) + '), free.' });
    else if (anchored) out.push({ k: 'price', label: 'Price', text: 'Your first service is ' + P + ', not ' + R + '. That\u2019s ' + save + ' off.' });
    out.push({ k: 'offer', label: 'Offer', text: mccOfferText(C, o, ends) });
    const flip = mccOfferFlip(C, o, ends); if (flip) out.push({ k: 'flip', label: 'Flipped', text: flip });
  }
  if (ends) out.push({ k: 'deadline', label: 'Deadline', text: anchored ? P + ' ends ' + ends + '. After that, the first service is ' + R + '.' : (name || 'This offer') + ' ends ' + ends + '.' });
  out.push({ k: 'guarantee', label: 'Guarantee', text: 'If pests come back between visits, so do we. Free.' });
  out.push({ k: 'proof', label: 'Proof', text: MCC_PROOF });
  // No "plan vs one-time" line (per Isaac, Dec 9: "I don't want to promote one times").
  out.push({ k: 'cta', label: 'Call to action', text: 'Book online in minutes. See your price before you book.' });
  return out;
}
// A promotion added by hand starts with these empty lines; any can be renamed, removed or added to.
const MCC_CUSTOM_LINES = ['Headline', 'Offer', 'Deadline', 'Guarantee', 'Call to action'];
// What "Copy deal" puts on the clipboard for one: its name, when and where it runs, then every line that has words.
function mccCustomText(x, name, when, who) { return (name || x.name || 'Promotion') + (when || who ? ' (' + [when, who].filter(Boolean).join(', ') + ')' : '') + '\n' + (x.lines || []).filter(l => String(l.text || '').trim()).map(l => (l.label ? l.label + ': ' : '') + String(l.text).trim()).join('\n'); }
// ── promotion library (per Isaac, Dec 10: his library mockup "would almost replace our promotions table") ──
// Each promotion carries, on top of its service and shape: its own initial and regular price, the reason the second
// service is included, a goal, three hooks to test and the problem paragraph of the primary text. The words below are
// the ones in Isaac's library (Dec 10), by what the promotion is about; Mole has none yet, so it starts empty.
// Anything typed over them is saved with the year as deals: { '<deal id>': { price, reg, reason, goal, h0, h1, h2, problem } }.
const MCC_THEMES = {
  rodent: { reason: 'It is rodent season', goal: 'recurring plans',
    hooks: ['A mouse only needs a gap the width of a pencil to get into your house.', 'Scratching in the walls at night? That is not the house settling.', 'The best time to deal with mice is before you see one.'],
    problem: 'That is a quarter inch. The corner of a garage door. The hole where the gas line comes in. When the temperature drops, they go looking for one.' },
  termite: { reason: 'Termites stay active all winter here', goal: 'open the termite plan',
    hooks: ['When did someone last check your home for termites?', 'In [City], pests do not take a winter off.', 'The pest problem you cannot see is the one that costs the most.'],
    problem: 'In [City] it never gets cold enough to slow pests down. Ants, roaches and termites stay active all year.' },
  mosquito: { reason: 'Mosquito season starts early', goal: 'plans before peak season',
    hooks: ['By the time you are getting bitten, you are already a generation behind.', 'Egg to biting mosquito in as little as 7 days.', 'This summer’s mosquitoes start in a plant saucer this spring.'],
    problem: 'A mosquito goes from egg to biting adult in as little as 7 days. All it needs is a little standing water.' },
  pest: { reason: '', goal: 'peak-season demand',
    hooks: ['That one ant on your counter is not lost. It is a scout.', 'Spraying the ants you can see is why they keep coming back.', 'Ants, spiders, wasps. One visit.'],
    problem: 'When it finds food, it lays a scent trail home and the rest of the colony follows it.' },
};
const MCC_DEAL_KEYS = ['price', 'reg', 'reason', 'goal', 'h0', 'h1', 'h2', 'problem'];
// A promotion's fields as they read: what is being typed (draft), else what was saved, else what writes itself.
// dflt is the written version of each, so a field put back to it is not stored.
function mccDealFields(C, cid, code, draft) {
  const sp = mccSpec(code), T = (sp && MCC_THEMES[sp.second || sp.lead]) || { reason: '', goal: '', hooks: [], problem: '' };
  const own = ((C && C.deals) || {})[cid] || {}, d = draft || {};
  const pick = (k) => d[k] != null ? d[k] : own[k] != null ? own[k] : null;
  const num = (v, dflt) => { const s = String(v == null ? '' : v).replace(/[^0-9.]/g, ''); return s === '' || !(Number(s) >= 0) ? dflt : Number(s); };
  const dflt = { price: (sp && C && C.promoPrice && C.promoPrice[sp.lead] != null && Number(C.promoPrice[sp.lead]) >= 0 ? Number(C.promoPrice[sp.lead]) : Number(C && C.price) || 0), reg: sp ? Math.max(0, Number(((C && C.reg) || {})[sp.lead]) || 0) : 0, reason: sp && sp.type === 'free' ? T.reason : '', goal: T.goal,
    h0: T.hooks[0] || '', h1: T.hooks[1] || '', h2: T.hooks[2] || '', problem: T.problem };
  const txt = (k) => { const v = pick(k); return String(v == null ? dflt[k] : v); };
  return { price: num(pick('price'), dflt.price), reg: num(pick('reg'), dflt.reg), reason: txt('reason'), goal: txt('goal'), hooks: [txt('h0'), txt('h1'), txt('h2')], problem: txt('problem'), dflt };
}
// The calendar as one promotion sees it: its own initial price, and its own regular price for the lead service.
function mccDealCal(C, code, f) { const sp = mccSpec(code), reg = Object.assign({}, C.reg); if (sp) reg[sp.lead] = f.reg;
  return Object.assign({}, C, { price: f.price, reg, regular: sp && sp.lead === 'pest' ? f.reg : C.regular }); }
// What the start-up is worth: the lead service's regular price, plus the included treatment's when it has one.
function mccDealValue(C, code, f) { const sp = mccSpec(code); if (!sp || sp.type === 'bundle') return 0;
  const b = sp.second ? Math.max(0, Number((C.reg || {})[sp.second]) || 0) : 0; return (f.reg > 0 ? f.reg : 0) + (f.reg > 0 ? b : 0); }
// The offer line (Isaac's wording, Dec 10): "A full pest control and rodent treatment start-up: $448 of service, $39
// to start your plan. It is rodent season: your rodent treatment is included on your first visit. Offer ends Dec 31."
// The value is left out when there is no regular price to stand on. A bundled monthly rate keeps its own sentence.
function mccOfferLine(C, code, f, ends) {
  const sp = mccSpec(code); if (!sp) return '';
  if (sp.type === 'bundle') { const l = mccAdCopy(mccDealCal(C, code, f), code, ends, '').find(x => x.k === 'offer'); return l ? l.text : ''; }
  const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null, V = mccDealValue(C, code, f), why = String(f.reason || '').trim().replace(/[.:]+$/, '');
  return 'A full ' + L.plan + (S ? ' and ' + S.treat : '') + ' start-up: ' + (V > f.price ? _mccUsd(V) + ' of service, ' : '') + _mccUsd(f.price) + ' to start your plan.'
    + (S ? ' ' + (why ? why + ': your ' : 'Your ') + S.treat + ' is included on your first visit.' : '') + (ends ? ' Offer ends ' + ends + '.' : '');
}
// Headline, description and button for the ad, and the primary text: first hook, the problem, what they get for what
// they pay, the proof and the guarantee, then the deadline and the one thing to do.
const MCC_BUTTON = 'Get Offer';
function mccHeadLine(C, code, f) {
  const sp = mccSpec(code); if (!sp) return '';
  if (sp.type === 'bundle') { const l = mccAdCopy(mccDealCal(C, code, f), code, '', '').find(x => x.k === 'head'); return l ? l.text : ''; }
  const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null;
  return L.name + (S ? ' + ' + S.name : sp.lead === 'termite' ? ' Inspection' : ' Control') + ' Start-Up: ' + _mccUsd(f.price);
}
function mccDescLine(C, code, f, ends) { const V = mccDealValue(C, code, f); return [V > f.price ? _mccUsd(V) + ' of service.' : '', ends ? 'Ends ' + ends + '.' : ''].filter(Boolean).join(' '); }
function mccPrimaryText(C, code, f, ends) {
  const sp = mccSpec(code); if (!sp) return '';
  const V = mccDealValue(C, code, f), P = _mccUsd(f.price), mo = sp.type === 'bundle' ? mccAdCopy(mccDealCal(C, code, f), code, '', '').find(x => x.k === 'monthly') : null;
  return [String(f.hooks[0] || '').trim(), String(f.problem || '').trim(),
    mo ? mo.text : (V > f.price ? 'That is ' + _mccUsd(V) + ' of service. ' : '') + 'You start your plan for ' + P + '.',
    MCC_PROOF + ' If covered pests come back between services, so do we, at no additional charge.',
    (ends ? 'Offer ends ' + ends + '. ' : '') + 'Tap ' + MCC_BUTTON + '.'].filter(Boolean).join('\n\n');
}
// A promotion's place in time, for its chip on the library: [label, tone].
function mccDealState(d, nowP, yearDiff, nextFrom) {
  if (d.adhoc) return ['Launch now', 'accent']; if (d.loose) return ['Not scheduled', ''];
  if (yearDiff) return [yearDiff > 0 ? 'Scheduled' : 'Ended', ''];
  return d.from <= nowP && d.to >= nowP ? ['Live now', 'ok'] : d.to < nowP ? ['Ended', ''] : d.from === nextFrom ? ['Up next', 'accent'] : ['Scheduled', ''];
}
// The add-ons on a booking, by name (per Isaac, Dec 8: "include an add on column here too"). They come from the app's
// own sales row for that FieldRoutes subscription: the add-ons sync writes every ticket-item line on it
// (commission_split, kind 'addon'), whoever is credited; a row the sync has not split yet may still carry addon_names.
function mccSaleAddons(sale) {
  if (!sale) return [];
  const lines = Array.isArray(sale.commission_split) ? sale.commission_split.filter(l => l && l.kind === 'addon' && String(l.name || '').trim()).map(l => String(l.name).trim()) : [];
  const names = lines.length ? lines : String(sale.addon_names || '').split(' + ').map(x => x.trim()).filter(Boolean);
  return [...new Set(names)];
}
// ── weather triggers ─────────────────────────────────────────────────────────
// Per Isaac, Dec 8: "I do like the trigger on weather by market. Can you incorporate that with live weather data ...
// keep it simple but we can at least have a template and if we need to launch in certain markets sooner, we can
// cause we will have content ready to go." Each market's 7-day forecast comes from the U.S. National Weather
// Service (api.weather.gov: public, no key, no account) straight from the browser; nothing is stored on the server.
// Two rules to start. A rule names the bundle whose content should go out when the weather turns.
const MCC_WX_COLD_F = 40, MCC_WX_WARM_F = 70;
const MCC_WX_RULES = [
  { id: 'cold', label: 'Cold snap', bundle: 'rodent', why: '2 or more nights at or below ' + MCC_WX_COLD_F + '\u00b0F in the next 7 days: rodents move indoors', test: (w) => w.coldNights >= 2 },
  { id: 'warm', label: 'Warm stretch', bundle: 'mosquito', why: '4 or more days at ' + MCC_WX_WARM_F + '\u00b0F or warmer and no night at or below ' + MCC_WX_COLD_F + '\u00b0F: mosquitoes are active', test: (w) => w.warmDays >= 4 && w.coldNights === 0 },
];
// City centres for the built-in markets (a market added by hand has no forecast until it is listed here).
const MCC_COORDS = { 'salt lake': [40.7608, -111.891], 'charleston': [32.7765, -79.9311], 'myrtle beach': [33.6891, -78.8867], 'virginia beach': [36.8529, -75.978], 'raleigh': [35.7796, -78.6382],
  'atlanta': [33.749, -84.388], 'detroit': [42.3314, -83.0458], 'little rock': [34.7465, -92.2896], 'joplin': [37.0842, -94.5133], 'destin': [30.3935, -86.4958], 'fort myers': [26.6406, -81.8723] };
const _mccWxKey = (n) => String(n || '').trim().toLowerCase();
// NWS forecast periods (day and night halves, each with a temperature in °F) → the week in four numbers.
function mccWxSummary(periods) {
  const P = (Array.isArray(periods) ? periods : []).filter(p => p && isFinite(Number(p.temperature)) && String(p.temperatureUnit || 'F').toUpperCase() === 'F').slice(0, 14);
  const days = P.filter(p => p.isDaytime), nights = P.filter(p => !p.isDaytime);
  if (!days.length && !nights.length) return null;
  const t = (a) => a.map(p => Number(p.temperature));
  return { hi: days.length ? Math.max(...t(days)) : null, lo: nights.length ? Math.min(...t(nights)) : null,
    warmDays: t(days).filter(v => v >= MCC_WX_WARM_F).length, coldNights: t(nights).filter(v => v <= MCC_WX_COLD_F).length, days: days.length, nights: nights.length };
}
// Font colour for a temperature (per Isaac, Dec 8: "blue yellow orange red"). The steps sit on the trigger lines:
// blue = cold-snap cold, orange starts where a warm stretch does. The yellow is a dark gold so it reads on white.
function mccWxTempColor(f) {
  if (f == null || !isFinite(Number(f))) return '';
  return f <= MCC_WX_COLD_F ? '#2563EB' : f < MCC_WX_WARM_F ? '#CA8A04' : f < 85 ? '#EA580C' : '#DC2626';
}
function mccWxTriggers(w) { return w ? MCC_WX_RULES.filter(r => r.test(w)) : []; }
// Why the weather says what it says, in this week's own numbers (the Why column, per Isaac, Dec 8).
function mccWxWhy(w) {
  if (!w) return '';
  const n = (c, one, many) => c + ' ' + (c === 1 ? one : many), t = mccWxTriggers(w)[0];
  if (t && t.id === 'cold') return n(w.coldNights, 'night', 'nights') + ' at or below ' + MCC_WX_COLD_F + '\u00b0F this week. Rodents move indoors when nights turn cold.';
  if (t && t.id === 'warm') return n(w.warmDays, 'day', 'days') + ' at ' + MCC_WX_WARM_F + '\u00b0F or warmer and no cold nights. Mosquitoes are active.';
  if (w.coldNights === 1) return 'Only 1 night at or below ' + MCC_WX_COLD_F + '\u00b0F. Not a cold snap yet.';
  if (w.warmDays >= 4) return n(w.warmDays, 'day', 'days') + ' at ' + MCC_WX_WARM_F + '\u00b0F or warmer, but ' + n(w.coldNights, 'night is', 'nights are') + ' still cold. Too early for mosquitoes.';
  if (w.warmDays > 0) return 'Only ' + n(w.warmDays, 'day', 'days') + ' at ' + MCC_WX_WARM_F + '\u00b0F or warmer. Not a warm stretch yet.';
  return 'No cold nights and no ' + MCC_WX_WARM_F + '\u00b0F days this week. Nothing seasonal to lead with.';
}
// Demand beside the weather (per Isaac, Dec 8: "search interest is a good one ... keep it simple and comprehensive
// ... just high level suggestions"). Two counts RIDD already has, per market, last 14 days against the 14 before:
//   · leads    = the Marketing dashboard's own lead list (mkpAllLeads: Pest AI opportunities, one per person per 30
//                days, the market read from the "Channel | Office" source label, else the ZIP's office);
//   · bookings = the dashboard's new sales (mklMonth: Office Staff, initial booked or done, renewals and upsells out).
// No year-over-year (per Isaac: "YoY will be difficult cause we are going to ramp our lead volume every year"). The
// same ramp bends any raw trend, so a market is also read against the whole company over the same two fortnights.
// A percentage is only given on a base of 10 or more.
const MCC_LEAD_DAYS = 14, MCC_LEAD_MIN_BASE = 10, MCC_LEAD_MOVE = 0.2;
function mccWindows(today) {
  const day = (off) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  return { cur: [day(MCC_LEAD_DAYS - 1), day(0)], prev: [day(2 * MCC_LEAD_DAYS - 1), day(MCC_LEAD_DAYS)] };
}
const _mccIn = (d, w) => d >= w[0] && d <= w[1];
const _mccMarketOf = (l) => _mccWxKey(l.market != null ? l.market : l.office);
// rows: [{ d: 'YYYY-MM-DD', market }] (leads, or bookings by sold date). names: the market and its satellites.
function mccLeadTrend(rows, names, today) {
  const want = new Set((names || []).map(_mccWxKey).filter(Boolean)); if (!Array.isArray(rows) || !want.size) return null;
  const W = mccWindows(today), n = { cur: 0, prev: 0 }, all = { cur: 0, prev: 0 }; let any = false;
  for (const l of rows) { if (!l || !l.d) continue; const mine = want.has(_mccMarketOf(l)); if (mine) any = true;
    for (const k in W) if (_mccIn(l.d, W[k])) { all[k]++; if (mine) n[k]++; } }
  const pct = (a, b) => b >= MCC_LEAD_MIN_BASE ? (a - b) / b : null;
  const pctPrev = pct(n.cur, n.prev), pctAll = pct(all.cur, all.prev);
  // rel: how much more (or less) this market moved than the company did, in points of percent.
  return { cur: n.cur, prev: n.prev, pctPrev, allCur: all.cur, allPrev: all.prev, pctAll, rel: pctPrev != null && pctAll != null ? pctPrev - pctAll : null, any };
}
// The drill-down: one market's rows by source, this fortnight against the last. rows carry { d, market, src } and may
// carry `hit` (a lead that booked; a booking that traces to a lead). Sorted by this fortnight, then the last.
function mccBySource(rows, names, today) {
  const want = new Set((names || []).map(_mccWxKey).filter(Boolean)), W = mccWindows(today), by = new Map(), list = [];
  for (const l of rows || []) { if (!l || !l.d || !want.has(_mccMarketOf(l))) continue; const cur = _mccIn(l.d, W.cur), prev = !cur && _mccIn(l.d, W.prev); if (!cur && !prev) continue;
    const k = String(l.src || 'Unknown'), o = by.get(k) || { src: k, cur: 0, prev: 0, hit: 0 }; if (cur) { o.cur++; if (l.hit) o.hit++; list.push(l); } else o.prev++; by.set(k, o); }
  const src = [...by.values()].sort((a, b) => b.cur - a.cur || b.prev - a.prev || a.src.localeCompare(b.src));
  list.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
  return { src, list, cur: src.reduce((t, o) => t + o.cur, 0), prev: src.reduce((t, o) => t + o.prev, 0), hit: src.reduce((t, o) => t + o.hit, 0), win: W };
}
// One high-level line per market from the three readings: the calendar's template, the weather, and lead demand.
function mccSuggest(tplCode, w, trend, noun) {
  noun = noun || 'Leads';
  const name = (c) => { const F = MCC_FOCUS.find(f => f[0] === c); return F ? F[1] : 'the calendar'; };
  const t = mccWxTriggers(w)[0] || null, wCode = t ? ({ rodent: 'PR', mosquito: 'PM' }[t.bundle]) : null, parts = [];
  if (!w) parts.push('Stay on ' + name(tplCode) + '.');
  else if (wCode && wCode !== tplCode) parts.push('Weather is ahead of the calendar: have ' + name(wCode) + ' ready to launch here.');
  else if (wCode) parts.push('Weather backs the calendar: run ' + name(tplCode) + ' now.');
  else parts.push('Stay on ' + name(tplCode) + '.');
  const r = trend ? trend.rel : null, pc = (v) => (v >= 0 ? 'up ' : 'down ') + Math.round(Math.abs(v) * 100) + '%';
  if (r != null && r >= MCC_LEAD_MOVE) parts.push(noun + ' here are ' + pc(trend.pctPrev) + ' while the company is ' + pc(trend.pctAll) + ': demand is building in this market.');
  else if (r != null && r <= -MCC_LEAD_MOVE) parts.push(noun + ' here are ' + pc(trend.pctPrev) + ' while the company is ' + pc(trend.pctAll) + ': this market is lagging, so lead with the deadline and the free add-on.');
  return parts.join(' ');
}
// Which calendar month today falls in.
function mccPeriodNow(d) { return d.getMonth(); }
const MCC_WX_TTL = 3 * 3600 * 1000, MCC_WX_LS = 'ridd_mcc_wx';
function _mccWxStore() {
  if (!state._mccWx) { let c = {}; try { c = JSON.parse(localStorage.getItem(MCC_WX_LS) || '{}') || {}; } catch (e) { c = {}; } state._mccWx = { by: c, busy: {} }; }
  return state._mccWx;
}
// Fetch any market whose forecast is missing or older than 3 hours. Two requests the first time (the point's
// forecast address, then the forecast); the address is kept, so later refreshes are one request per market.
function mccWxLoad(names, force) {
  const W = _mccWxStore(), now = Date.now();
  const onCal = () => state.view === 'reporting' && state.reportingSubTab === 'marketing' && state._mktSub === 'calendar';
  const done = () => { try { localStorage.setItem(MCC_WX_LS, JSON.stringify(W.by)); } catch (e) { /* private window */ } window._riddMutRev = (window._riddMutRev || 0) + 1; if (onCal()) (typeof scheduleBackgroundRemount === 'function' ? scheduleBackgroundRemount : mountApp)(); };
  const get = (u) => fetch(u, { headers: { Accept: 'application/geo+json' } }).then(r => { if (!r.ok) throw new Error('weather.gov ' + r.status); return r.json(); });
  [...new Set((names || []).map(_mccWxKey))].forEach(k => {
    const xy = MCC_COORDS[k]; if (!xy || W.busy[k]) return;
    const cur = W.by[k] || {};
    if (!force && cur.w && now - (cur.at || 0) < MCC_WX_TTL) return;
    if (!force && cur.err && now - (cur.at || 0) < 10 * 60 * 1000) return;   // a failed try waits 10 minutes
    W.busy[k] = true;
    (cur.url ? Promise.resolve(cur.url) : get('https://api.weather.gov/points/' + xy[0] + ',' + xy[1]).then(j => { const u = j && j.properties && j.properties.forecast; if (!u) throw new Error('no forecast address'); return String(u).replace(/^http:/, 'https:'); }))
      .then(url => get(url).then(j => { const w = mccWxSummary(j && j.properties && j.properties.periods); if (!w) throw new Error('empty forecast'); W.by[k] = { url, w, at: Date.now() }; }))
      .catch(e => { W.by[k] = { url: cur.url || '', w: cur.w || null, at: Date.now(), err: String((e && e.message) || e).slice(0, 80) }; })
      .then(() => { delete W.busy[k]; done(); });
  });
}
// Leads / Bookings drill-down for one market (per Isaac, Dec 8: "make the leads a drilldown so I can see where the
// leads are coming from in that market ... link those leads up ... add bookings ... make both columns a drilldown").
// Two tabs on one sheet. Each: sources this fortnight against the last, then every record, newest first. A lead shows
// whether it booked; a booking shows the lead it traces to. Phones and FieldRoutes customer numbers only, no names.
function openMccDrill(o) {
  const overlay = el('div', { class: 'modal-overlay' }), close = () => overlay.remove();
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  const modal = el('div', { class: 'card w-full p-0 my-8 overflow-hidden flex flex-col', 'data-mcc-drill': '1', style: { maxWidth: '980px', maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const TH = 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', TD = 'px-3 py-1.5 text-[11px]';
  const pct = (a, b) => b >= MCC_LEAD_MIN_BASE ? ((a - b) / b >= 0 ? '+' : '\u2212') + Math.round(Math.abs((a - b) / b) * 100) + '%' : '—';
  const md = (d) => { const t = new Date(d + 'T12:00:00'); return isNaN(t) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const phone = (p) => { const s = String(p || '').replace(/\D/g, '').slice(-10); return s.length === 10 ? '(' + s.slice(0, 3) + ') ' + s.slice(3, 6) + '-' + s.slice(6) : (p || '—'); };
  let tab = o.tab === 'books' ? 'books' : 'leads';
  const render = () => {
    modal.innerHTML = '';
    const isL = tab === 'leads', rows = isL ? o.leads : o.books, D = mccBySource(rows || [], o.names, o.today), hitLbl = isL ? 'Booked' : 'From a lead';
    const tabBtn = (k, label, n) => el('button', { class: 'px-3 py-1 text-[11px] font-semibold', 'data-mcc-drilltab': k, style: tab === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { tab = k; render(); } }, label + (n != null ? ' \u00b7 ' + n.toLocaleString() : ''));
    const nL = o.leads ? mccBySource(o.leads, o.names, o.today).cur : null, nB = o.books ? mccBySource(o.books, o.names, o.today).cur : null;
    modal.append(
      el('div', { class: 'px-5 pt-4 pb-3 flex items-center gap-3 flex-wrap' }, el('h2', { class: 'text-lg font-bold' }, o.market),
        el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, tabBtn('leads', 'Leads', nL), tabBtn('books', 'Bookings', nB)),
        el('span', { class: 'text-[11px] tabular-nums', style: muted }, md(D.win.cur[0]) + ' \u2013 ' + md(D.win.cur[1]) + ', against ' + md(D.win.prev[0]) + ' \u2013 ' + md(D.win.prev[1])),
        el('span', { class: 'flex-1' }), el('button', { class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', title: 'Close', onclick: close }, '\u00d7')),
      el('div', { class: 'overflow-y-auto', style: { borderTop: '1px solid var(--border)' } },
        !rows ? el('div', { class: 'p-5 text-[12px]', style: muted }, isL ? 'Leads have not loaded yet.' : 'FieldRoutes sales have not loaded yet.')
        : !D.src.length ? el('div', { class: 'p-5 text-[12px]', style: muted }, 'Nothing in either fortnight.')
        : el('div', {},
          el('table', { class: 'w-full text-xs', 'data-mcc-drill-src': '1' },
            el('thead', {}, el('tr', {}, el('th', { class: TH + ' text-left', style: muted }, 'Source'), ...['Last 14', 'Prior 14', 'Change', hitLbl].map(h => el('th', { class: TH + ' text-right', style: muted }, h)))),
            el('tbody', {}, ...D.src.map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
              el('td', { class: TD + ' font-semibold' }, r.src), el('td', { class: TD + ' text-right tabular-nums font-bold' }, r.cur.toLocaleString()), el('td', { class: TD + ' text-right tabular-nums', style: muted }, r.prev.toLocaleString()),
              el('td', { class: TD + ' text-right tabular-nums', style: muted }, pct(r.cur, r.prev)), el('td', { class: TD + ' text-right tabular-nums' }, r.cur ? r.hit + ' of ' + r.cur : '—'))),
              el('tr', { class: 'border-t', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
                el('td', { class: TD + ' font-black' }, 'Total'), el('td', { class: TD + ' text-right tabular-nums font-black' }, D.cur.toLocaleString()), el('td', { class: TD + ' text-right tabular-nums' }, D.prev.toLocaleString()),
                el('td', { class: TD + ' text-right tabular-nums' }, pct(D.cur, D.prev)), el('td', { class: TD + ' text-right tabular-nums' }, D.cur ? D.hit + ' of ' + D.cur : '—')))),
          el('div', { class: 'px-3 pt-4 pb-1 text-[10px] uppercase tracking-wider font-semibold', style: muted }, (isL ? 'Leads' : 'Bookings') + ' in the last 14 days'),
          el('table', { class: 'w-full text-xs', 'data-mcc-drill-list': '1' },
            el('thead', {}, el('tr', {}, ...(isL ? ['Date', 'Source', 'Phone', 'Booked'] : ['Sold', 'Rep', 'Customer', 'Plan', 'Add-ons', 'Source', 'Lead it came from']).map(h => el('th', { class: TH + ' text-left', style: muted }, h)))),
            el('tbody', {}, ...D.list.slice(0, 400).map(x => { if (isL) { const l = x.lead || {}, s = (o.books || []).find(b => b.sale && b.sale._mklLead === l);
                return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: TD + ' tabular-nums whitespace-nowrap' }, md(x.d)), el('td', { class: TD }, x.src), el('td', { class: TD + ' tabular-nums whitespace-nowrap' }, phone(l.p)),
                  el('td', { class: TD }, s ? el('span', { style: { color: 'var(--ok)', fontWeight: '700' } }, 'Booked ' + md(s.d) + ' \u00b7 #' + (s.sale.customer_id || '')) : el('span', { style: subtle }, 'Not yet'))); }
              const r = x.sale || {}, L = r._mklLead;
              return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: TD + ' tabular-nums whitespace-nowrap' }, md(x.d)), el('td', { class: TD + ' whitespace-nowrap' }, String(r.sold_by || '').trim() ? (typeof flipLastFirst === 'function' ? flipLastFirst(String(r.sold_by).trim()) : r.sold_by) : '—'), el('td', { class: TD + ' tabular-nums' }, '#' + (r.customer_id || '')), el('td', { class: TD }, r.subscription || '—'), el('td', { class: TD, 'data-mcc-addons': '1' }, (x.addons || []).length ? x.addons.join(', ') : el('span', { style: subtle }, '—')), el('td', { class: TD }, x.src),
                el('td', { class: TD }, L ? (L.prov || 'Lead') + ' \u00b7 ' + md(L.d) : el('span', { style: subtle }, 'No lead found'))); }))),
          D.list.length > 400 ? el('div', { class: 'px-3 py-2 text-[11px]', style: muted }, 'Showing the newest 400 of ' + D.list.length.toLocaleString() + '.') : null)));
  };
  render();
  document.body.append(overlay);
}
// ── view ─────────────────────────────────────────────────────────────────────
function mktgCalendarView() {
  const year = Number(typeof _mktgYearSel === 'function' ? _mktgYearSel() : new Date().getFullYear());
  const canEdit = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const aud = mccAud(), cur = aud === 'current';
  const saved = mccCal(year, aud), C = saved || _mccNorm(mccStart(aud));
  // New | Current (per Isaac, Dec 22 2026): which customers this calendar is for. Each side keeps its own markets,
  // promotions and library; Current starts empty for the yearly current-customer upsell campaign.
  const audSw = () => el('div', { class: 'inline-flex rounded-lg border overflow-hidden', 'data-mcc-aud': aud, role: 'group', 'aria-label': 'Which customers this calendar is for', style: { borderColor: 'var(--border-2)' } },
    ...MCC_AUDS.map(([k, l]) => el('button', { type: 'button', 'aria-pressed': aud === k ? 'true' : 'false', 'data-mcc-audbtn': k, class: 'px-2.5 py-1 text-[11px] font-semibold', title: k === 'current' ? 'Current-customer upsell calendar' : 'New-customer calendar',
      style: aud === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
      onclick: () => { if (aud === k) return; mccSetAud(k); state._mccDeal = null; state._mccRename = null; mountApp(); } }, l)));
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const PH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();   // phone layout: see phParts
  const N = MCC_PERIODS.length, PER = Array.from({ length: N }, (_, i) => mccPeriod(i, year));
  // The period that is running today, on this year's calendar only: its column is marked on the grid and the
  // Promotions card opens on the deal that is live (per Isaac, Dec 9).
  const _nowD = new Date(), nowP = year === _nowD.getFullYear() ? mccPeriodNow(_nowD) : -1;
  // A change saves the whole year and redraws; focus goes back to the field Tab or the click landed on.
  const edit = (fn) => { const next = JSON.parse(JSON.stringify(C)); fn(next); mccSave(year, next, aud);
    setTimeout(() => { const a = document.activeElement, id = a && a.dataset ? a.dataset.mcc : ''; mountApp(); if (id) { const t = document.querySelector('[data-mcc="' + id + '"]'); if (t) { t.focus(); try { t.select(); } catch (e) { /* not a text field */ } } } }, 0); };
  const BOX = { borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' };
  const txt = (id, val, onSet, w, ph, tip) => canEdit
    ? el('input', { type: 'text', value: val, 'data-mcc': id, placeholder: ph || '', title: tip || '', class: 'rounded-md border px-1.5 py-1 text-[11px]', style: Object.assign({ width: typeof w === 'number' ? w + 'px' : w }, BOX),
        onchange: (e) => onSet(e.target.value.trim()), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'text-[11px]' }, val || '—');
  const money = (id, val, onSet, tip, ph, w) => canEdit
    ? el('input', { type: 'text', inputmode: 'decimal', value: val, 'data-mcc': id, title: tip || '', placeholder: ph || '', class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums', style: Object.assign({ width: (w || 70) + 'px' }, BOX),
        onchange: (e) => { const s = String(e.target.value).replace(/[^0-9.]/g, ''); onSet(s === '' ? null : Number(s)); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'text-[11px] tabular-nums font-semibold' }, val || '—');
  const tint = (node, bg) => { try { if (bg) node.style.setProperty('background', bg, 'important'); } catch (e) { /* plain select */ } return node; };
  // The market name stays put while the months scroll sideways.
  const PIN = { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' };
  const TH = 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold text-left whitespace-nowrap', TD = 'px-1 py-1';
  // The grid's own cells are tighter (per Isaac, Dec 8: "shrink the calendar itself so the font fits"): smaller type and
  // no dropdown arrow, so the whole year sits on one screen and a label is not cut off.
  const GTH = 'py-2 text-[9px] uppercase tracking-wider font-semibold text-center whitespace-nowrap', GTD = 'py-1';
  const GSEL = { padding: '4px 1px', width: '100%', minWidth: '0', fontSize: '9px', letterSpacing: '-0.1px', lineHeight: '1.2', textAlign: 'center', textAlignLast: 'center', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none', borderColor: 'var(--border)', color: 'var(--text)' };
  const GPAD = { paddingLeft: '1.5px', paddingRight: '1.5px' };
  const NOWPAD = Object.assign({}, GPAD, { background: 'color-mix(in srgb, var(--accent) 14%, transparent)' }), padOf = (i) => i === nowP ? NOWPAD : GPAD;
  // Market, satellite and climate boxes are the same box as the month cells (per Isaac, Dec 8: "have the office,
  // satellite, and climate boxes match the monthly promo boxes. It will give us a bit more room and also just look
  // cleaner"): same height, type size and weight. No text-[11px] class, which the stylesheet pins at 28px tall.
  const GBOX = { height: '21px', minHeight: '21px', boxSizing: 'border-box', padding: '0 6px', fontSize: '9px', letterSpacing: '-0.1px', lineHeight: '1.2', fontWeight: '600', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' };
  const gtxt = (id, val, onSet, w, ph, tip) => canEdit
    ? el('input', { type: 'text', value: val, 'data-mcc': id, placeholder: ph || '', title: tip || '', class: 'rounded-md border', style: Object.assign({ width: typeof w === 'number' ? w + 'px' : w }, GBOX),
        onchange: (e) => onSet(e.target.value.trim()), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'font-semibold', style: { fontSize: '10px' } }, val || '—');

  // ── 1. header: the price every offer uses ──
  // One row (per Isaac, Dec 8): title on the left; the two prices sit at the right, just left of Reset. The
  // description under the title is gone.
  const priceMode = state._mccPriceMode === 'promo' ? 'promo' : 'regular';
  // What is running now: the distinct promotions in the current period across the markets, each with the regular value of
  // what the customer gets, the offer price and the discount against the regular plans.
  const promoStrip = (() => { const eff = (x) => { const v = (C.promoPrice || {})[x[0]]; return v != null && v >= 0 ? v : (Number(C.price) || 0); };
    return el('span', { class: 'inline-flex items-start gap-x-2 gap-y-1 flex-wrap', 'data-mcc-promos-price': '1' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: Object.assign({ paddingTop: '7px' }, muted) }, 'Promotion price'),
      ...MCC_SERVICES.map(x => { const reg = Number(C.reg[x[0]]) || 0, pr = eff(x), off = reg > 0 && pr < reg ? reg - pr : 0;
        return el('span', { class: 'inline-flex flex-col items-end', 'data-mcc-promo-svc': x[0], style: { gap: '2px' } },
          el('label', { class: 'inline-flex items-center gap-1' }, el('span', { class: 'text-[10px] font-semibold whitespace-nowrap', style: muted }, x[1]),
            money('promo_' + x[0], _mccUsd(pr), (v) => edit(n => { n.promoPrice = Object.assign({}, n.promoPrice); n.promoPrice[x[0]] = v; }), 'What the first ' + x[2] + ' costs on a promotion. Empty uses the offer price.', '\u2014', 54)),
          el('span', { class: 'text-[10px] font-bold whitespace-nowrap', 'data-mcc-disc': x[0], style: { color: off ? 'var(--accent)' : 'transparent' } }, off ? _mccUsd(off) + ' off \u00b7 ' + Math.round(off / reg * 100) + '%' : '\u00a0')); })); })();
  const priceBox = (label, node) => el('label', { class: 'inline-flex items-center gap-1.5' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, label), node);
  const head = el('div', { class: 'card p-4 flex flex-col gap-3' },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Content Calendar · ' + year), audSw(),
      el('span', { class: 'flex-1' }),   // the focus colour key that sat here is gone too (per Isaac, Dec 8)
      priceMode === 'promo' ? promoStrip : null,
      // One regular price per service (per Isaac, Dec 9), starting from the pricing sheet's one-time prices.
      priceMode === 'promo' ? null : el('span', { class: 'inline-flex items-center gap-x-2 gap-y-1 flex-wrap', 'data-mcc-regs': '1' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, 'Regular price'),
        ...MCC_SERVICES.map(x => el('label', { class: 'inline-flex items-center gap-1' }, el('span', { class: 'text-[10px] font-semibold whitespace-nowrap', style: muted }, x[1]),
          money('reg_' + x[0], C.reg[x[0]] ? _mccUsd(C.reg[x[0]]) : '', (v) => edit(n => { n.reg = Object.assign({}, n.reg); n.reg[x[0]] = v == null ? 0 : v; if (x[0] === 'pest') n.regular = n.reg.pest; }), 'What ' + x[2] + ' costs without an offer. Shown as "regularly $…" and counted in a promotion\u2019s total value. Leave it empty to claim no saving on it.', '—', 54)))),
      // Regular | Promotion (per Isaac, Dec 18 2026): in place of the Reset button. Regular is the regular prices; Promotion
      // shows what is running now with its regular value, its offer price and the discount against the regular plans.
      el('div', { class: 'inline-flex rounded-lg border overflow-hidden', 'data-mcc-pricemode': priceMode, style: { borderColor: 'var(--border-2)' } },
        ...[['regular', 'Regular'], ['promo', 'Promotion']].map(([k, l]) => el('button', { type: 'button', 'aria-pressed': priceMode === k ? 'true' : 'false', 'data-mcc-pm': k, class: 'px-2.5 py-1 text-[11px] font-semibold',
          style: priceMode === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._mccPriceMode = k; mountApp(); } }, l)))),
    saved ? null : el('div', { class: 'text-[11px]', style: subtle }, cur
      ? 'The ' + year + ' current-customer calendar is empty.' + (canEdit ? ' Pick a focus or a promotion and it saves on its own, apart from the new-customer calendar.' : '')
      : 'Nothing is saved for ' + year + ' yet: this is the built-in calendar.' + (canEdit ? ' Change anything and ' + year + ' gets its own copy.' : '')));

  // ── 2. the calendar and the promotions on one grid ──
  // A start day (per Isaac, Dec 22 2026: "a good way to get specific on days we want to start campaigns within the
  // months"): a month's focus can start on any day; the month before carries on until the day before. The cell shows
  // the day in its corner and its colour splits where the change happens.
  const cellLook = (m, i) => { const code = m.f[i], F = MCC_FOCUS.find(f => f[0] === code), d = F ? _mccDay(m.d && m.d[i]) : 0;   // no focus, no start day to show
    const P = i > 0 ? MCC_FOCUS.find(f => f[0] === m.f[i - 1]) : null, cut = d > 1 && P && P[0] !== code;
    const pct = Math.round((d - 1) / _mccDim(i, year) * 100), bg = F ? (cut ? 'linear-gradient(90deg, ' + P[2] + ' 0 ' + pct + '%, ' + F[2] + ' ' + pct + '% 100%)' : F[2]) : '';
    const tip = m.n + ' \u00b7 ' + PER[i][0] + (F ? ' \u00b7 ' + F[1] : '') + (d > 1 ? ' from ' + PER[i][0] + ' ' + d + (cut ? ' (' + PER[i][0] + ' 1\u2013' + (d - 1) + ' stays ' + P[1] + ')' : '') : '');
    return { code, F, d, bg, tip }; };
  const dayTag = (d) => d > 1 ? el('span', { 'data-mcc-day': String(d), style: { position: 'absolute', top: '-5px', right: '-2px', fontSize: '8px', fontWeight: '800', lineHeight: '1', padding: '2px 3px', borderRadius: '6px', background: 'var(--accent)', color: 'var(--accent-text)', pointerEvents: 'none' } }, _mccOrd(d)) : null;
  // The cell's dropdown picks the focus, and under "Starts" the day it starts on ("Other day" asks for any day).
  const dayOpts = (d) => [el('option', { disabled: true, value: '' }, '\u2014 starts \u2014'), ...[1, 8, 15, 22].map(k => el('option', { value: '@' + k }, (k === (d || 1) ? '\u2713 ' : '') + 'From the ' + _mccOrd(k))), el('option', { value: '@?' }, (d > 1 && ![8, 15, 22].includes(d) ? '\u2713 From the ' + _mccOrd(d) : 'Other day\u2026'))];
  const pickCell = (j, i, v) => { if (String(v).charAt(0) !== '@') { edit(n => { n.markets[j].f[i] = v; }); return; }
    let k = v.slice(1); if (k === '?') { const a = window.prompt('Day of ' + PER[i][0] + ' this focus starts (1\u2013' + _mccDim(i, year) + ')', String(_mccDay(C.markets[j].d && C.markets[j].d[i]) || 1)); if (a == null) { mountApp(); return; } k = a; }
    const n0 = Math.round(Number(k)); if (!(n0 >= 1 && n0 <= _mccDim(i, year))) { toast('Pick a day from 1 to ' + _mccDim(i, year), 'error'); mountApp(); return; }
    edit(n => { const M = n.markets[j]; M.d = Array.isArray(M.d) ? M.d.slice() : Array(N).fill(0); M.d[i] = n0 > 1 ? n0 : 0; }); };
  const focusCell = (m, j, i) => { const L = cellLook(m, i), F = L.F, code = L.code;
    if (!canEdit) return el('td', { class: GTD, style: padOf(i) }, el('div', { class: 'rounded-md py-1 font-semibold text-center whitespace-nowrap', title: L.tip, style: { position: 'relative', fontSize: '9.5px', background: L.bg || 'transparent' } }, F ? F[1] : '\u2014', dayTag(L.d)));
    return el('td', { class: GTD, style: padOf(i) }, el('div', { style: { position: 'relative' } }, tint(el('select', { 'data-mcc': 'f' + j + '_' + i, title: L.tip, class: 'rounded-md border font-semibold cursor-pointer',
      style: Object.assign({}, GSEL),
      onchange: (e) => pickCell(j, i, e.target.value) },
      ...MCC_FOCUS.map(f => el('option', { value: f[0], selected: f[0] === code }, f[1])), el('option', { value: '', selected: !F }, '\u2014 none'), ...dayOpts(L.d)), L.bg), dayTag(L.d))); };
  const marketRow = (m, j) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: TD, style: Object.assign({ fontSize: '11px', paddingLeft: '10px' }, PIN) }, wxOf(m)),   // 7 day forecast now sits left of Market (per Isaac, Dec 18 2026)
    el('td', { class: TD, style: Object.assign({}, PIN, { left: '116px' }) }, el('span', { class: 'text-xs font-bold' }, m.n)),
    // Satellites: one box each; clear a box to remove it. The "+" beside the last one opens an empty box for another
    // (a market with none shows the empty box straight away), so rows stay one line tall until they need more.
    el('td', { class: TD }, canEdit ? el('div', { class: 'flex flex-col', style: { rowGap: '3px' } },
        ...m.sats.map((t, k) => el('span', { class: 'inline-flex items-center', style: { columnGap: '2px' } },
          gtxt('ms' + j + '_' + k, t, (v) => edit(n => { if (v) n.markets[j].sats[k] = v; else n.markets[j].sats.splice(k, 1); }), 84, 'Satellite', 'A nearby area that follows this market. Clear it to remove it.'),
          k === m.sats.length - 1 && state._mccAddSat !== j ? el('button', { class: 'text-[12px] font-bold', 'data-mcc-addsat': String(j), style: Object.assign({ width: '14px' }, subtle), title: 'Add another satellite to ' + (m.n || 'this market'),
            onclick: () => { state._mccAddSat = j; mountApp(); setTimeout(() => { const t = document.querySelector('[data-mcc="msn' + j + '"]'); if (t) t.focus(); }, 0); } }, '+') : null)),
        !m.sats.length || state._mccAddSat === j ? gtxt('msn' + j, '', (v) => { state._mccAddSat = null; if (v) edit(n => { n.markets[j].sats.push(v); }); else mountApp(); }, 84, '+ satellite', 'Add a nearby area that follows this market') : null)
      : el('span', { class: 'text-[11px]' }, m.sats.join(', ') || '—')),
    el('td', { class: TD }, canEdit ? el('select', { 'data-mcc': 'mw' + j, class: 'rounded-md border cursor-pointer', style: Object.assign({ width: '100%', appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none' }, GBOX), title: 'Warm markets get the Warm promotions row. Switching also sets this market to that climate’s usual focus.',
      onchange: (e) => edit(n => { const w = e.target.value === 'warm'; n.markets[j].warm = w; n.markets[j].f = (w ? MCC_WARM : MCC_STD).slice(); n.markets[j].d = MCC_DAYS.slice(); }) },
      el('option', { value: 'std', selected: !m.warm }, 'Standard'), el('option', { value: 'warm', selected: m.warm }, 'Warm')) : el('span', { class: 'text-[11px]' }, m.warm ? 'Warm' : 'Standard')),
    ...m.f.map((_, i) => focusCell(m, j, i)));
  // Next 7 days beside each market (per Isaac, Dec 17: "7 day high/low for those markets thats all i really need there").
  const _W = _mccWxStore(); mccWxLoad(C.markets.filter(m => m.n).map(m => m.n));
  const _deg = (v) => v == null ? '\u2014' : Math.round(v) + '\u00b0';
  const wxOf = (m) => { const k = _mccWxKey(m.n), rec = _W.by[k] || {}, w = rec.w || null;
    if (!m.n) return null;
    if (!MCC_COORDS[k]) return el('span', { style: subtle, title: 'No forecast for this market' }, '\u2014');
    if (!w) return el('span', { style: subtle }, _W.busy[k] || !rec.err ? 'Loading\u2026' : 'Unavailable');
    return el('span', { class: 'tabular-nums whitespace-nowrap', 'data-mcc-wxhl': k, title: 'National Weather Service, next 7 days: warmest day and coldest night' },
      'H ', el('b', { 'data-mcc-temp': 'hi', style: { color: mccWxTempColor(w.hi) } }, _deg(w.hi)), ' \u00b7 L ', el('b', { 'data-mcc-temp': 'lo', style: { color: mccWxTempColor(w.lo) } }, _deg(w.lo))); };
  const grid = el('div', { class: 'card p-0 overflow-hidden' },
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', 'data-mcc-grid': '1', style: { tableLayout: 'fixed', minWidth: '1180px' } },
      el('colgroup', {}, el('col', { style: { width: '116px' } }), el('col', { style: { width: '124px' } }), el('col', { style: { width: '108px' } }), el('col', { style: { width: '66px' } }), ...PER.map(() => el('col', {}))),
      el('thead', {}, el('tr', {}, el('th', { class: TH, style: Object.assign({ paddingLeft: '10px' }, muted, PIN), title: 'Warmest day and coldest night in the next 7 days' }, '7 day forecast'), el('th', { class: TH, style: Object.assign({}, muted, PIN, { left: '116px' }) }, 'Market'), el('th', { class: TH, style: muted }, 'Satellites'), el('th', { class: TH, style: muted }, 'Climate'),
        ...PER.map((p, i) => i === nowP ? el('th', { class: GTH, 'data-mcc-now': '1', title: 'Running now', style: { color: 'var(--accent)', background: NOWPAD.background, boxShadow: 'inset 0 2px 0 var(--accent)' } }, p[0]) : el('th', { class: GTH, style: muted }, p[0])))),
      el('tbody', {},
        ...C.markets.map(marketRow),
      ))));

  // ── Phone layout (per Isaac, Dec 12 2026, from the "Content Calendar on a phone" mockups: "lets do option A").
  // Pick a period, see every market: the grid's column for that period as a list, the two promotion rows under it,
  // the prices folded to one line. Same fields and the same saves as the grid; the desktop page is untouched.
  const phP = (() => { const v = Number(state._mccPhP); return state._mccPhP != null && v >= 0 && v < N ? v : nowP >= 0 ? nowP : 0; })();
  const phParts = !PH ? null : (() => { const i = phP, editM = canEdit && state._mccPhEdit === true;
    const SEL = { height: '36px', minHeight: '36px', padding: '0 8px', fontSize: '12px', fontWeight: '700', borderColor: 'var(--border)', color: 'var(--text)', maxWidth: '100%' };
    const lnk = (label, attrs) => el('button', Object.assign({ type: 'button', style: { fontSize: '12px', fontWeight: '700', color: 'var(--accent)', minHeight: '28px', flexShrink: '0' } }, attrs), label);
    const hd = (title, right) => el('div', { class: 'flex items-baseline gap-3', style: { padding: '12px 14px 10px' } }, el('h3', { class: 'card-h', style: { flex: '1 1 0', minWidth: '0' } }, title), right || null);
    const show = el('div', { class: 'card', 'data-mcc-showing': String(i), style: { padding: '12px' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Showing'),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px', marginTop: '8px' } }, ...PER.map((p, k) => { const on = k === i, now = k === nowP;
        return el('button', { type: 'button', 'data-mcc-per': String(k), 'aria-pressed': on ? 'true' : 'false', title: now ? 'Running now' : '', style: { minHeight: '36px', minWidth: '0', padding: '0 2px', borderRadius: 'var(--r-ctl)', border: '1px solid ' + (on ? 'var(--text)' : now ? 'var(--accent)' : 'var(--border)'), background: on ? 'var(--text)' : 'var(--card)', color: on ? 'var(--bg, #fff)' : 'var(--text)', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' },
          onclick: () => { state._mccPhP = k; mountApp(); } }, p[0]); })));
    const fsel = (m, j) => { const L = cellLook(m, i), F = L.F, code = L.code;
      if (!canEdit) return el('span', { class: 'rounded-md font-semibold', title: L.tip, style: { position: 'relative', padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap', flexShrink: '0', background: L.bg || 'transparent' } }, F ? F[1] : '\u2014', dayTag(L.d));
      return el('span', { style: { position: 'relative', flexShrink: '0' } }, tint(el('select', { 'data-mcc': 'f' + j + '_' + i, title: L.tip, class: 'rounded-md border cursor-pointer', style: Object.assign({ flexShrink: '0' }, SEL), onchange: (e) => pickCell(j, i, e.target.value) },
        ...MCC_FOCUS.map(f => el('option', { value: f[0], selected: f[0] === code }, f[1])), el('option', { value: '', selected: !F }, '\u2014 none'), ...dayOpts(L.d)), L.bg), dayTag(L.d)); };
    const mrow = (m, j) => el('div', { 'data-mcc-mrow': String(j), style: { padding: '10px 14px', borderTop: '1px solid var(--border)' } },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        el('div', { style: { flex: '1 1 0', minWidth: '0' } },
          el('div', { style: { fontSize: '13px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, m.n || 'New market', m.sats.length ? el('span', { style: Object.assign({ fontSize: '11px', fontWeight: '400' }, muted) }, ' + ' + m.sats.join(', ')) : null),
          el('div', { style: Object.assign({ fontSize: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }, muted) }, el('span', {}, m.warm ? 'Warm' : 'Standard'), wxOf(m))),
        fsel(m, j)),
      editM ? el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' } },
        el('div', { style: { display: 'flex', gap: '6px' } },
          el('select', { 'data-mcc': 'mw' + j, class: 'rounded-md border cursor-pointer', style: Object.assign({ background: 'var(--card)' }, SEL), title: 'Warm markets get the Warm promotions. Switching also sets this market to that climate’s usual focus.',
            onchange: (e) => edit(n => { const w = e.target.value === 'warm'; n.markets[j].warm = w; n.markets[j].f = (w ? MCC_WARM : MCC_STD).slice(); n.markets[j].d = MCC_DAYS.slice(); }) }, el('option', { value: 'std', selected: !m.warm }, 'Standard'), el('option', { value: 'warm', selected: m.warm }, 'Warm'))),
        el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
          ...m.sats.map((t, k) => txt('ms' + j + '_' + k, t, (v) => edit(n => { if (v) n.markets[j].sats[k] = v; else n.markets[j].sats.splice(k, 1); }), 130, 'Satellite', 'A nearby area that follows this market. Clear it to remove it.')),
          txt('msn' + j, '', (v) => { if (v) edit(n => { n.markets[j].sats.push(v); }); }, 130, '+ satellite', 'Add a nearby area that follows this market'),
          el('span', { class: 'flex-1' }))) : null);
    const markets = el('div', { class: 'card p-0 overflow-hidden', 'data-mcc-phmarkets': '1' }, hd('Markets · ' + PER[i][0], canEdit ? lnk(editM ? 'Done' : 'Edit markets', { 'data-mcc-phedit': '1', onclick: () => { state._mccPhEdit = !editM; mountApp(); } }) : null),
      ...C.markets.map(mrow),
      );
    const open = state._mccPhPrices === true;
    const prices = open ? head : el('div', { class: 'card', 'data-mcc-phprices': '1', style: { padding: '12px 14px' } },
      el('div', { class: 'flex items-baseline gap-3' }, el('h3', { class: 'card-h', style: { flex: '1 1 0' } }, 'Content Calendar · ' + year), audSw(), canEdit ? lnk('Edit ▸', { 'data-mcc-phpricesbtn': '1', onclick: () => { state._mccPhPrices = true; mountApp(); } }) : null),
      el('div', { class: 'text-[12px]', style: Object.assign({ marginTop: '6px' }, muted) }, 'Regular price', ...MCC_SERVICES.filter(x => C.reg[x[0]]).flatMap(x => [' · ' + String(x[1]).toLowerCase() + ' ', el('b', { style: { color: 'var(--text)' } }, _mccUsd(C.reg[x[0]]))])),
      saved ? null : el('div', { class: 'text-[11px]', style: Object.assign({ marginTop: '6px' }, subtle) }, cur ? 'The ' + year + ' current-customer calendar is empty.' : 'Nothing is saved for ' + year + ' yet: this is the built-in calendar.'));
    if (open) head.appendChild(el('div', {}, lnk('Done', { 'data-mcc-phpricesbtn': '1', onclick: () => { state._mccPhPrices = false; mountApp(); } })));
    return [show, markets, prices]; })();
  // ── 3. the promotion library (per Isaac, Dec 17: "get rid of the builder table. Keep the promotion library but just
  // have 4 seasonal promotion boxes and then a holiday promotion box ... when I click on each of those, I run with some
  // promotions we can run within each"). Boxes follow the calendar's own windows (rodent Nov to mid Feb, mosquito mid
  // Feb to April, general pest May to October). Prices come from the offer price and regular prices above; the words
  // are the ones the calendar already writes for a bundle.
  const LIBX = [
    { id: 'winter', name: 'Winter', when: 'Nov \u2013 mid Feb', periods: [10, 11, 0, 1], line: 'Rodents move in when it turns cold', promos: [
      ['rodent', 'Pest + free rodent treatment', 'The default winter offer in Standard markets'],
      ['price:rodent', 'Rodent only', 'For a home with a rodent problem now'],
      ['bundle:pest:rodent', 'Pest + rodent monthly bundle', 'A plan price instead of a start-up price'],
      ['termite', 'Pest + free termite inspection', 'Warm markets, where termites stay active all winter']] },
    { id: 'spring', name: 'Spring', when: 'mid Feb \u2013 Apr', periods: [1, 2, 3], line: 'Get ahead of mosquito season', promos: [
      ['mosquito', 'Pest + free mosquito treatment', 'The default spring offer'],
      ['price:mosquito', 'Mosquito only', 'For yards, before the first bites'],
      ['bundle:pest:mosquito', 'Pest + mosquito monthly bundle', 'One plan for the house and the yard'],
      ['pest', 'Pest only', 'For markets where mosquitoes have not started']] },
    { id: 'summer', name: 'Summer', when: 'May \u2013 Aug', periods: [4, 5, 6, 7], line: 'Peak pest season', promos: [
      ['pest', 'Pest only', 'The default summer offer: ants, spiders, wasps'],
      ['mosquito', 'Pest + free mosquito treatment', 'Peak mosquito months'],
      ['price:mosquito', 'Mosquito only', 'Backyard events and cookouts'],
      ['bundle:pest:mosquito', 'Pest + mosquito monthly bundle', 'Summer-long coverage at one rate']] },
    { id: 'fall', name: 'Fall', when: 'Sep \u2013 Oct', periods: [8, 9], line: 'Before the cold sends pests indoors', promos: [
      ['pest', 'Pest only', 'The default fall offer'],
      ['rodent', 'Pest + free rodent treatment', 'Rodent-proof the house before the first cold nights'],
      ['termite', 'Pest + free termite inspection', 'Warm markets, before the winter swarm'],
      ['bundle:pest:rodent', 'Pest + rodent monthly bundle', 'Cover the house through winter at one rate']] },
    { id: 'holiday', name: 'Holiday', when: 'Through the year', periods: [], line: 'Offers built around the date', promos: [
      ['rodent', 'New Year, new start', 'January: start the year with the house sealed'],
      ['mosquito', 'Memorial Day weekend', 'Late May: the yard is about to be used'],
      ['pest', 'Fourth of July', 'Cookouts and guests: no ants at the picnic'],
      ['pest', 'Labor Day', 'Last long weekend of summer'],
      ['rodent', 'Black Friday and Cyber Monday', 'Late November: the biggest deal weekend'],
      ['rodent', 'Holiday guests', 'December: nobody wants a mouse at the family dinner']] },
  ];
  const promosOf = (b) => (C.lib && Array.isArray(C.lib[b.id])) ? C.lib[b.id] : b.promos;
  const _boxNow = nowP === 1 ? (_nowD.getDate() < 15 ? 'winter' : 'spring') : (LIBX.find(b => b.periods.includes(nowP)) || LIBX[0]).id;   // February: winter to the 14th, spring from the 15th
  const boxId = LIBX.some(b => b.id === state._mccLibBox) ? state._mccLibBox : _boxNow, box = LIBX.find(b => b.id === boxId);
  const capw = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  const clip = (text, what) => { try { navigator.clipboard.writeText(text).then(() => toast(what + ' copied', 'success'), () => toast('Copy failed', 'error')); } catch (e) { toast('Copy failed', 'error'); } };
  const sumOf = (code, f) => { const sp = mccSpec(code); if (!sp) return ''; const L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null;
    return capw(L.plan) + (S ? ' + ' + (sp.type === 'bundle' ? S.plan : S.treat) : '') + ' \u00b7 ' + (sp.type === 'bundle' ? _mccUsd(L.mo + S.add) + ' a month' : _mccUsd(f.price)); };
  const HBn = 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold';
  // The promotion concept shown for each offer (per Isaac, Dec 18 2026): the season boxes fill the row, and under them each
  // promotion is a concept: its name and one plain sentence ("Pest Control for $39 ... we will throw in Rodent Control for
  // free on the initial visit"). The ad copy is still there, behind a toggle on each concept.
  const tcase = (t) => String(t).replace(/\b\w/g, (ch) => ch.toUpperCase());
  const conceptOf = (code, f) => { const sp = mccSpec(code), L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null, P = _mccUsd(f.price);
    const _V = sp.type === 'bundle' ? 0 : mccDealValue(C, code, f), _extra = { get: L.name + (L.code === 'termite' ? ' Inspection' : ' Control') + (S ? ' + ' + S.name + (S.code === 'termite' ? ' Inspection' : ' Control') + (sp.type === 'free' ? ' (free)' : ' on one plan') : ''), V: _V, off: _V > f.price ? _V - f.price : 0, pct: _V > f.price ? Math.round((1 - f.price / _V) * 100) : 0, pays: sp.type === 'bundle' ? _mccUsd(L.mo + S.add) + '/mo' : _mccUsd(f.price), first: sp.type === 'bundle' ? 'First service ' + P : 'First service' };
    if (sp.type === 'bundle') return { ..._extra, title: capw(L.name.toLowerCase()) + ' + ' + S.name + ' for ' + _mccUsd(L.mo + S.add) + ' a month', kick: 'Monthly bundle',
      text: 'Bundle ' + L.plan + ' and ' + S.plan + ' into one plan at ' + _mccUsd(L.mo + S.add) + ' a month, and your first service is ' + P + '.' };
    if (sp.type === 'free') { const val = Math.max(0, Number((C.reg || {})[S.code]) || 0);
      return { ..._extra, title: L.name + (L.code === 'termite' ? ' Inspection' : ' Control') + ' for ' + P, kick: 'Free ' + S.plan,
        text: 'Pay ' + P + ' for your first ' + L.name + ' Service and we will throw in ' + tcase(S.plan) + ' for free on initial visit' + (val > 0 ? ' (' + _mccUsd(val) + ' value)' : '') + '.' }; }
    return { ..._extra, title: L.name + (L.code === 'termite' ? ' Inspection' : ' Control') + ' for ' + P, kick: 'Initial price only', text: 'Pay ' + P + ' for your first ' + L.name + ' Service and start your plan.' }; };
  const promoCard = (pr, k) => { const [code, label, note] = pr, cid = 'lib:' + box.id + ':' + k + ':' + code, f = mccDealFields(C, cid, code), ends = '', K = box.id + ':' + k;
    const cp = conceptOf(code, f), hol = box.id === 'holiday';
    return el('div', { class: 'rounded-lg border flex flex-col gap-2', 'data-mcc-promo': code, 'data-mcc-concept': K, style: { padding: '14px 16px', minWidth: '0', borderColor: 'var(--border)', background: 'var(--card)', gridColumn: 'auto' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--accent)' } }, hol ? label : cp.kick),
      el('div', { style: { fontSize: '16px', fontWeight: '800', lineHeight: '1.15' } }, cp.title),
      el('div', { class: 'text-[13px]' }, cp.text),
      el('div', { class: 'text-[11px]', style: muted }, note)); };
  // Desktop: the promotions as one plain list (per Isaac, Dec 18 2026, "do the plain list"): a row each, with what the customer
  // gets, the regular value against the offer with the dollars and percent off, and who it is for.
  // Edit the list for this box: copies the built-in list into the saved calendar the first time something changes.
  const libEdit = (fn) => edit(n => { n.lib = JSON.parse(JSON.stringify(n.lib || {})); if (!Array.isArray(n.lib[box.id])) n.lib[box.id] = promosOf(box).map(x => x.slice()); fn(n.lib[box.id]); });
  const editorRow = (pr, k) => { const sp = mccSpec(pr[0]), hol = box.id === 'holiday', K = box.id + ':' + k, BX = 'rounded-lg border px-2 py-1 text-[11px] font-semibold';
    const apply = (type, lead, second, label, note) => { const code = mccCode(type, lead, type === 'price' ? '' : second); if (!code) { toast('That combination is not available', 'error'); mountApp(); return; }
      libEdit(L => { L[k] = [code, hol ? label : mccPromoLabel(code), note]; }); };
    const sel = (opts, cur, on) => el('select', { class: BX + ' cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => on(e.target.value) }, ...opts.map(([v, l]) => el('option', { value: v, selected: v === cur }, l)));
    const cur = { type: sp.type, lead: sp.lead, second: sp.second || (MCC_SERVICES.find(x => x[0] !== sp.lead) || [])[0] };
    const svc = MCC_SERVICES.map(x => [x[0], x[1]]);
    const fld = (l, n) => el('label', { class: 'flex flex-col gap-1 text-[10px] uppercase tracking-widest font-semibold', style: muted }, l, n);
    return el('tr', { 'data-mcc-editor': K }, el('td', { colspan: '5', class: 'px-4 py-3', style: { background: 'var(--card-2)' } }, el('div', { class: 'flex items-end gap-3 flex-wrap' },
      fld('Shape', sel(MCC_TYPES.map(t => [t[0], t[1]]), cur.type, (v) => apply(v, cur.lead, cur.second, pr[1], pr[2]))),
      fld('Service', sel(svc, cur.lead, (v) => apply(cur.type, v, cur.second === v ? (MCC_SERVICES.find(x => x[0] !== v) || [])[0] : cur.second, pr[1], pr[2]))),
      cur.type === 'price' ? null : fld(cur.type === 'bundle' ? 'Bundled with' : 'Free service', sel(svc.filter(x => x[0] !== cur.lead), cur.second, (v) => apply(cur.type, cur.lead, v, pr[1], pr[2]))),
      hol ? fld('Occasion', el('input', { type: 'text', value: pr[1], class: BX, style: { borderColor: 'var(--border-2)', width: '190px' }, onchange: (e) => libEdit(L => { L[k][1] = e.target.value.trim(); }) })) : null,
      hol ? null : fld('Best for', el('input', { type: 'text', value: pr[2], class: BX, style: { borderColor: 'var(--border-2)', width: '280px', maxWidth: '100%' }, onchange: (e) => libEdit(L => { L[k][2] = e.target.value.trim(); }) })),
      hol ? fld('Best for', el('input', { type: 'text', value: pr[2], class: BX, style: { borderColor: 'var(--border-2)', width: '280px', maxWidth: '100%' }, onchange: (e) => libEdit(L => { L[k][2] = e.target.value.trim(); }) })) : null,
      el('button', { type: 'button', class: HBn, 'data-mcc-del': K, style: { borderColor: 'var(--border-2)', color: '#DC2626' }, onclick: () => { if (!window.confirm('Remove this promotion from the ' + box.name.toLowerCase() + ' list?')) return; state._mccLibEdit = ''; libEdit(L => { L.splice(k, 1); }); } }, 'Remove'),
      el('button', { type: 'button', class: HBn, style: { borderColor: 'var(--border-2)' }, onclick: () => { state._mccLibEdit = ''; mountApp(); } }, 'Done')))); };
  const promoRows = (pr, k) => { const [code, label, note] = pr, cid = 'lib:' + box.id + ':' + k + ':' + code, f = mccDealFields(C, cid, code), K = box.id + ':' + k, hol = box.id === 'holiday', cp = conceptOf(code, f);
    const TDc = 'px-3 py-2.5 align-top', out = [el('tr', { class: 'border-t', 'data-mcc-promo': code, 'data-mcc-concept': K, style: { borderColor: 'var(--border)' } },
      hol ? el('td', { class: TDc }, el('div', { class: 'text-[13px] font-bold' }, label)) : null,
      el('td', { class: TDc }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--accent)' } }, cp.kick), el('div', { style: { fontSize: '14px', fontWeight: '800', lineHeight: '1.15' } }, cp.title)),
      el('td', { class: TDc + ' text-[12px]' }, cp.get),
      el('td', { class: TDc + ' tabular-nums whitespace-nowrap' }, cp.V > 0 ? el('div', { class: 'text-[12px]' }, _mccUsd(cp.V) + ' \u2192 ', el('b', {}, cp.pays)) : el('div', { class: 'text-[12px]' }, el('b', {}, cp.pays)),
        cp.off ? el('div', { class: 'text-[11px] font-bold', style: { color: 'var(--accent)' } }, _mccUsd(cp.off) + ' off \u00b7 ' + cp.pct + '%') : el('div', { class: 'text-[11px]', style: muted }, cp.first)),
      hol ? null : el('td', { class: TDc + ' text-[12px]', style: muted }, note),
      el('td', { class: TDc + ' text-right whitespace-nowrap' }, canEdit ? el('button', { type: 'button', class: HBn + ' mr-1.5', 'data-mcc-editbtn': K, style: { borderColor: 'var(--border-2)' }, onclick: () => { state._mccLibEdit = state._mccLibEdit === K ? '' : K; mountApp(); } }, state._mccLibEdit === K ? 'Editing' : 'Edit') : null))];
    if (canEdit && state._mccLibEdit === K) out.push(editorRow(pr, k));
    return out; };
  const th3 = (t) => el('th', { class: 'text-left px-3 py-2 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, t);
  const promoTable = el('div', { class: 'card overflow-hidden', 'data-mcc-promolist': box.id, style: { padding: '0' } }, el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { minWidth: '760px' } },
    el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, box.id === 'holiday' ? th3('Occasion') : null, th3('Promotion'), th3('What the customer gets'), th3('Regular \u2192 offer'), box.id === 'holiday' ? null : th3('Best for'), th3(''))),
    el('tbody', {}, ...promosOf(box).map((pr, k) => [pr, k]).filter(([pr]) => mccSpec(pr[0])).flatMap(([pr, k]) => promoRows(pr, k))))),
    canEdit ? el('div', { class: 'px-3 py-2 border-t', style: { borderColor: 'var(--border)' } }, el('button', { type: 'button', 'data-mcc-addpromo': box.id, class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
      onclick: () => { const n0 = promosOf(box).length; state._mccLibEdit = box.id + ':' + n0; libEdit(L => { L.push(['pest', box.id === 'holiday' ? 'New occasion' : mccPromoLabel('pest'), '']); }); } }, '+ Promotion')) : null);
  const libCard = el('div', { class: 'card p-4 flex flex-col gap-3', 'data-mcc-lib': '1' },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Promotion library')),
    el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' } },
      ...LIBX.map(b => { const on = b.id === boxId, now = b.id === _boxNow && b.periods.length;
        return el('button', { type: 'button', 'data-mcc-box': b.id, 'aria-pressed': on ? 'true' : 'false', class: 'rounded-lg border flex flex-col', title: 'Open the ' + b.name.toLowerCase() + ' promotions',
          style: { font: 'inherit', textAlign: 'left', cursor: 'pointer', gap: '6px', padding: '18px 20px', minWidth: '0', borderColor: on ? 'var(--text)' : now ? 'var(--accent)' : 'var(--border)', background: 'var(--card)', color: 'var(--text)', boxShadow: on ? 'inset 0 0 0 1px var(--text)' : 'none' },
          onclick: () => { state._mccLibBox = b.id; mountApp(); } },
          el('span', { style: { fontSize: '22px', fontWeight: '800', lineHeight: '1.1' } }, b.name),
          el('span', { style: Object.assign({ fontSize: '12px' }, muted) }, b.when),
          el('span', { style: { fontSize: '12px', color: now ? 'var(--accent)' : 'var(--text-subtle)', fontWeight: now ? '700' : '400' } }, now ? 'Running now' : promosOf(b).length + ' promotions')); })),
    PH ? el('div', { 'data-mcc-promos': box.id, style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '10px' } },
      ...promosOf(box).map((pr, k) => [pr, k]).filter(([pr]) => mccSpec(pr[0])).map(([pr, k]) => promoCard(pr, k))) : promoTable);

  return el('div', { class: 'flex flex-col gap-4', 'data-mcc-page': '1' }, ...(phParts || [head, grid]), libCard);
}
