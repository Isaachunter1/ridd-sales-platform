// ┌─ src/integrations/marketing-calendar.js ───────────────────────────────────
// │ Marketing → Content Calendar (per Isaac, Dec 8 2026).
// │ What each market talks about through the year, with the promotion that runs on top of it.
// │ Three parts, all saved with the shared config (admin rule "contentCalendar", one entry per year):
// │   1. the calendar: a focus per market per period (Feb is split at the 15th);
// │   2. the promotions: the bundle running each period, for Standard markets and for Warm markets. A bundle is
// │      pest control at the offer price plus one thing free on the first service (rodent, mosquito, termite
// │      inspection) or nothing;
// │   3. the promotion library (Dec 10, replacing the Promotions card): every promotion as a card, and a builder
// │      for the one picked: service, what is included, prices, reason, goal, the offer line that writes itself,
// │      three hooks, the primary text, headline, and the lines the calendar wrote before.
// │ A year with nothing saved shows the built-in calendar; nothing is stored until something is changed.
// └────────────────────────────────────────────────────────────────────────────
const MCC_PERIODS = [['Jan', 'Jan 1', 'Jan 31'], ['Feb 1-14', 'Feb 1', 'Feb 14'], ['Feb 15-28', 'Feb 15', 'Feb 28'], ['Mar', 'Mar 1', 'Mar 31'], ['Apr', 'Apr 1', 'Apr 30'], ['May', 'May 1', 'May 31'],
  ['Jun', 'Jun 1', 'Jun 30'], ['Jul', 'Jul 1', 'Jul 31'], ['Aug', 'Aug 1', 'Aug 31'], ['Sep', 'Sep 1', 'Sep 30'], ['Oct', 'Oct 1', 'Oct 31'], ['Nov', 'Nov 1', 'Nov 30'], ['Dec', 'Dec 1', 'Dec 31']];
// code, label, tint
const MCC_FOCUS = [['PR', 'Pest + Rodent', 'rgba(217,119,6,.18)'], ['PM', 'Pest + Mosquito', 'rgba(13,148,136,.18)'], ['P', 'Pest', 'rgba(22,163,74,.16)'], ['PT', 'Pest + Termite', 'rgba(124,58,237,.16)']];
const MCC_STD = ['PR', 'PR', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PR', 'PR'];
const MCC_WARM = ['PT', 'PT', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PT', 'PT'];
// A market can have several satellites (per Isaac, Dec 8): nearby areas that follow it.
const _mccMk = (n, sat, warm) => ({ n, sats: sat ? [sat] : [], warm: !!warm, f: (warm ? MCC_WARM : MCC_STD).slice() });
// The starting calendar: Isaac's windows (Dec 8) — rodent Jan to mid-Feb and Nov–Dec, mosquito mid-Feb to April,
// general pest May–October; Destin and Fort Myers run termite where the others run rodent.
const MCC_DEFAULT = {
  price: 39, regular: 199,   // $39 is RIDD's lowest offer (per Isaac, Dec 8; $1 was floated and dropped the same day)
  markets: [_mccMk('Salt Lake'), _mccMk('Charleston', 'Savannah'), _mccMk('Myrtle Beach', 'Wilmington'), _mccMk('Virginia Beach', 'Richmond'), _mccMk('Raleigh'), _mccMk('Atlanta'), _mccMk('Detroit'),
    _mccMk('Little Rock'), _mccMk('Joplin', 'Springfield & Joplin'), _mccMk('Destin', 'Panama City', true), _mccMk('Fort Myers', '', true)],
  promo: {
    std: ['rodent', 'rodent', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'rodent', 'rodent'],
    warm: ['termite', 'termite', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'termite', 'termite'] },
};
// The bundles a promotion can run (per Isaac, Dec 8: "promotional ad copy ... based on the bundled offer we are
// running"): code, name on the calendar, what is free on the first service. The lead is always pest control.
const MCC_BUNDLES = [['rodent', 'Rodent', 'rodent treatment'], ['mosquito', 'Mosquito', 'mosquito treatment'], ['termite', 'Termite', 'termite inspection'], ['pest', 'Pest only', '']];
const MCC_LEAD = 'pest control';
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
  const row = (a, dflt) => Array.from({ length: N }, (_, i) => { const v = Array.isArray(a) ? a[i] : undefined; return v == null ? dflt[i] : String(v); });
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
    // Promotions built from a service and a shape; they stay in the calendar's dropdowns until deleted.
    built: (Array.isArray(C.built) ? C.built : []).map(String).filter((v, i, a) => mccSpec(v) && a.indexOf(v) === i),
    markets: (Array.isArray(C.markets) ? C.markets : D.markets).filter(m => m).map(m => ({ n: String(m.n || ''),
      // a year saved when a market had one satellite field keeps it (commas split it into several)
      sats: (Array.isArray(m.sats) ? m.sats : String(m.sat || '').split(',')).map(x => String(x || '').trim()).filter(Boolean), warm: !!m.warm,
      f: row(m.f, m.warm ? MCC_WARM : MCC_STD).map(v => v === '' || codes.includes(v) ? v : '') })),
    promo: { std: pr(C.promo && C.promo.std), warm: pr(C.promo && C.promo.warm) },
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
function mccCal(year) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const C = R.contentCalendar && R.contentCalendar[String(year)];
  return C && typeof C === 'object' ? _mccNorm(C) : null;
}
function mccSave(year, C) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const all = Object.assign({}, R.contentCalendar || {}); all[String(year)] = C;
  _setAdminRule('contentCalendar', all);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ }
}
const _mccLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// Period label / first day / last day for a year (the second half of February ends on the 29th in a leap year).
function mccPeriod(i, year) { const p = MCC_PERIODS[i]; return i === 2 && _mccLeap(Number(year)) ? ['Feb 15-29', p[1], 'Feb 29'] : p; }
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
// A promotions row as runs: consecutive periods on the same offer are one promotion, and it ends on the last day of
// its last period. [{ id, from, to }] with period indexes; periods with no offer are left out.
function mccRuns(row) {
  const out = []; let cur = null;
  (row || []).forEach((id, i) => { if (id && cur && cur.id === id) cur.to = i; else { cur = id ? { id, from: i, to: i } : null; if (cur) out.push(cur); } });
  return out;
}
// A promotion's name writes itself from when it runs and what it bundles: "Winter Rodent Deal", "Spring Mosquito
// Deal", "Summer Pest Deal", "Holiday Termite Deal". The season is the month in the middle of the run.
const _MCC_PERIOD_MONTH = [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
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
  const dflt = { price: Number(C && C.price) || 0, reg: sp ? Math.max(0, Number(((C && C.reg) || {})[sp.lead]) || 0) : 0, reason: sp && sp.type === 'free' ? T.reason : '', goal: T.goal,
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
// Which calendar period today falls in (February splits at the 15th).
function mccPeriodNow(d) { const m = d.getMonth(), day = d.getDate(); return m === 0 ? 0 : m === 1 ? (day < 15 ? 1 : 2) : m + 1; }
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
  const saved = mccCal(year), C = saved || _mccNorm(MCC_DEFAULT);
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const PH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();   // phone layout: see phParts
  const N = MCC_PERIODS.length, PER = Array.from({ length: N }, (_, i) => mccPeriod(i, year));
  // The period that is running today, on this year's calendar only: its column is marked on the grid and the
  // Promotions card opens on the deal that is live (per Isaac, Dec 9).
  const _nowD = new Date(), nowP = year === _nowD.getFullYear() ? mccPeriodNow(_nowD) : -1;
  // A change saves the whole year and redraws; focus goes back to the field Tab or the click landed on.
  const edit = (fn) => { const next = JSON.parse(JSON.stringify(C)); fn(next); mccSave(year, next);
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
  const priceBox = (label, node) => el('label', { class: 'inline-flex items-center gap-1.5' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, label), node);
  const head = el('div', { class: 'card p-4 flex flex-col gap-3' },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('h3', { class: 'text-base font-bold' }, 'Content Calendar · ' + year),
      el('span', { class: 'flex-1' }),   // the focus colour key that sat here is gone too (per Isaac, Dec 8)
      priceBox('Offer price', money('price', _mccUsd(C.price), (v) => edit(n => { n.price = v == null ? 0 : v; }), 'What the first service costs on every offer, unless an offer has its own price')),
      // One regular price per service (per Isaac, Dec 9), starting from the pricing sheet's one-time prices.
      el('span', { class: 'inline-flex items-center gap-x-2 gap-y-1 flex-wrap', 'data-mcc-regs': '1' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: muted }, 'Regular price'),
        ...MCC_SERVICES.map(x => el('label', { class: 'inline-flex items-center gap-1' }, el('span', { class: 'text-[10px] font-semibold whitespace-nowrap', style: muted }, x[1]),
          money('reg_' + x[0], C.reg[x[0]] ? _mccUsd(C.reg[x[0]]) : '', (v) => edit(n => { n.reg = Object.assign({}, n.reg); n.reg[x[0]] = v == null ? 0 : v; if (x[0] === 'pest') n.regular = n.reg.pest; }), 'What ' + x[2] + ' costs without an offer. Shown as "regularly $…" and counted in a promotion\u2019s total value. Leave it empty to claim no saving on it.', '—', 54)))),
      canEdit && saved ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, title: 'Puts ' + year + ' back to the built-in calendar and promotions',
        onclick: () => { if (!window.confirm('Reset the ' + year + ' content calendar to the built-in one? Your markets and promotions for ' + year + ' are replaced.')) return; mccSave(year, JSON.parse(JSON.stringify(_mccNorm(MCC_DEFAULT)))); mountApp(); } }, 'Reset') : null),
    saved ? null : el('div', { class: 'text-[11px]', style: subtle }, 'Nothing is saved for ' + year + ' yet: this is the built-in calendar.' + (canEdit ? ' Change anything and ' + year + ' gets its own copy.' : '')));

  // A promotion's name: a hand-made one carries its own; a calendar bundle writes its own unless it was renamed.
  const customOf = (id) => /^c:/.test(String(id || '')) ? (C.custom || []).find(x => 'c:' + x.id === id) || null : null;
  const dealNameOf = (r) => { const x = customOf(r.id); return x ? (x.name || 'New promotion') : ((C.names || {})[r.id + ':' + r.from + ':' + r.to] || mccDealName(r.id, r.from, r.to)); };
  // ── 2. the calendar and the promotions on one grid ──
  const focusCell = (m, j, i) => { const code = m.f[i], F = MCC_FOCUS.find(f => f[0] === code);
    if (!canEdit) return el('td', { class: GTD, style: padOf(i) }, el('div', { class: 'rounded-md py-1 font-semibold text-center whitespace-nowrap', style: { fontSize: '9.5px', background: F ? F[2] : 'transparent' } }, F ? F[1] : '—'));
    return el('td', { class: GTD, style: padOf(i) }, tint(el('select', { 'data-mcc': 'f' + j + '_' + i, title: m.n + ' · ' + PER[i][0] + (F ? ' · ' + F[1] : ''), class: 'rounded-md border font-semibold cursor-pointer',
      style: Object.assign({}, GSEL),
      onchange: (e) => edit(n => { n.markets[j].f[i] = e.target.value; }) },
      ...MCC_FOCUS.map(f => el('option', { value: f[0], selected: f[0] === code }, f[1])), el('option', { value: '', selected: !F }, '— none')), F ? F[2] : '')); };
  const marketRow = (m, j) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: TD, style: Object.assign({ paddingLeft: '4px' }, PIN) }, canEdit ? el('span', { class: 'inline-flex items-center gap-1' },
      // the remove ✕ sits left of the name (per Isaac, Dec 9)
      el('button', { class: 'px-1', style: Object.assign({ fontSize: '10px', lineHeight: '21px', height: '21px' }, subtle), title: 'Remove ' + (m.n || 'this market') + ' from the calendar', onclick: () => { if (window.confirm('Remove ' + (m.n || 'this market') + ' from the ' + year + ' calendar?')) edit(n => { n.markets.splice(j, 1); }); } }, '✕'),
      gtxt('mn' + j, m.n, (v) => edit(n => { n.markets[j].n = v; }), 92, 'Market'))
      : el('span', { class: 'text-xs font-bold' }, m.n)),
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
      onchange: (e) => edit(n => { const w = e.target.value === 'warm'; n.markets[j].warm = w; n.markets[j].f = (w ? MCC_WARM : MCC_STD).slice(); }) },
      el('option', { value: 'std', selected: !m.warm }, 'Standard'), el('option', { value: 'warm', selected: m.warm }, 'Warm')) : el('span', { class: 'text-[11px]' }, m.warm ? 'Warm' : 'Standard')),
    ...m.f.map((_, i) => focusCell(m, j, i)));
  // The four the calendar started with, then every promotion built since, then anything already on a row.
  const promoCodes = [...new Set(MCC_BUNDLES.map(b => b[0]).concat(C.built || [], C.promo.std, C.promo.warm).filter(v => v && mccSpec(v)))];
  const promoRow = (key, label, tip) => { const row = C.promo[key];
    return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
      el('td', { class: TD + ' text-xs font-bold whitespace-nowrap', style: Object.assign({ paddingLeft: '10px' }, PIN), title: tip }, label), el('td', { colspan: 2 }),
      ...(canEdit ? row.map((id, i) => el('td', { class: GTD, style: padOf(i) }, el('select', { 'data-mcc': 'p' + key + i, title: label + ' · ' + PER[i][0], class: 'rounded-md border font-semibold cursor-pointer',
          style: Object.assign({}, GSEL, { background: id ? 'var(--card-2)' : 'var(--card)', color: id ? 'var(--text)' : 'var(--text-subtle)' }),
          onchange: (e) => edit(n => { n.promo[key][i] = e.target.value; }) },
          el('option', { value: '', selected: !id }, '— no offer'), ...promoCodes.map(c => el('option', { value: c, selected: c === id }, mccPromoLabel(c))),
          ...(C.custom || []).map(x => el('option', { value: 'c:' + x.id, selected: 'c:' + x.id === id }, x.name || 'New promotion')))))
        // Read-only: one bar per promotion across the periods it runs.
        : (() => { const cells = []; let i = 0; const runs = mccRuns(row);
            while (i < N) { const r = runs.find(x => x.from === i); if (r) { cells.push(el('td', { class: GTD, style: GPAD, colspan: r.to - r.from + 1 }, el('div', { class: 'rounded-md px-2 py-1 text-[10px] font-semibold text-center', style: { background: 'var(--card-2)' } }, dealNameOf(r)))); i = r.to + 1; } else { cells.push(el('td', { class: GTD })); i++; } }
            return cells; })())); };
  const grid = el('div', { class: 'card p-0 overflow-hidden' },
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', 'data-mcc-grid': '1', style: { tableLayout: 'fixed', minWidth: '1180px' } },
      el('colgroup', {}, el('col', { style: { width: canEdit ? '124px' : '110px' } }), el('col', { style: { width: '108px' } }), el('col', { style: { width: '66px' } }), ...PER.map(() => el('col', {}))),
      el('thead', {}, el('tr', {}, el('th', { class: TH, style: Object.assign({ paddingLeft: '10px' }, muted, PIN) }, 'Market'), el('th', { class: TH, style: muted }, 'Satellites'), el('th', { class: TH, style: muted }, 'Climate'),
        ...PER.map((p, i) => i === nowP ? el('th', { class: GTH, 'data-mcc-now': '1', title: 'Running now', style: { color: 'var(--accent)', background: NOWPAD.background, boxShadow: 'inset 0 2px 0 var(--accent)' } }, p[0]) : el('th', { class: GTH, style: muted }, p[0])))),
      el('tbody', {},
        ...C.markets.map(marketRow),
        canEdit ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2', colspan: 3 + N },
          el('button', { class: 'text-[11px] font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => edit(n => { n.markets.push(_mccMk('')); }) }, '+ Add a market'))) : null,
        el('tr', { class: 'border-t', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-black', colspan: 3 + N }, 'Promotions')),
        promoRow('std', 'Standard markets', 'The bundle running in every market whose climate is Standard'),
        promoRow('warm', 'Warm markets', 'The bundle running in every market whose climate is Warm')))));

  // ── 3. ad copy: one deal at a time, picked from a dropdown, as a small table with one Copy for the whole deal ──
  // (per Isaac, Dec 8: "condense ad copy down to a table with a dropdown of each offer we are doing ... just one
  // [copy button] for the entire deal"). A deal running on the same dates in Standard and Warm markets is listed once.
  const deals = []; [['std', 'Standard markets'], ['warm', 'Warm markets']].forEach(([key, who]) => mccRuns(C.promo[key]).forEach(r => {
    const id = r.id + ':' + r.from + ':' + r.to, hit = deals.find(d => d.id === id), x = customOf(r.id);
    if (hit) hit.who = 'All markets'; else deals.push({ id, code: r.id, from: r.from, to: r.to, who, name: dealNameOf(r), custom: x, auto: x ? '' : mccDealName(r.id, r.from, r.to) }); }));
  deals.sort((a, b) => a.from - b.from || a.to - b.to);
  // A bundle launched early from the weather card, when nothing on the calendar carries it: same copy, no deadline.
  { const m = /^now:([a-z]+):(.*)$/.exec(String(state._mccDeal || '')); const b = m && mccBundle(m[1]);
    if (b) deals.unshift({ id: m[0], code: b.code, from: null, to: null, who: m[2] || 'Launch now', name: ({ rodent: 'Rodent', mosquito: 'Mosquito', termite: 'Termite', pest: 'Pest' }[b.code]) + ' Deal', adhoc: true }); }
  // A hand-made promotion that is not on the calendar yet is still listed, so it can be written before it is placed.
  (C.custom || []).forEach(x => { if (!deals.some(d => d.custom === x)) deals.push({ id: 'custom:' + x.id, custom: x, name: x.name || 'New promotion', who: 'not on the calendar yet', loose: true }); });
  (C.built || []).forEach(code => { if (!deals.some(d => d.code === code && !d.adhoc)) deals.push({ id: 'b:' + code, code, from: null, to: null, who: 'not on the calendar yet', name: (C.names || {})['b:' + code] || mccPromoName(code), auto: mccPromoName(code), loose: true, built: true }); });
  const whenOf = (d) => d.loose ? '' : d.adhoc ? 'launch now' : PER[d.from][1] + ' \u2013 ' + PER[d.to][2];
  // The dropdown shows the name alone (per Isaac, Dec 9: the dates in it were confusing). When and where the picked
  // promotion runs sits beside the dropdown. Two promotions with the same name keep their dates so they can be told apart.
  const runsOf = (d) => [whenOf(d), d.who].filter(Boolean).join(' \u00b7 ');
  const optLabel = (d) => deals.filter(o => o.name === d.name).length > 1 ? [d.name, runsOf(d)].filter(Boolean).join(' \u00b7 ') : d.name;
  // A hand-made promotion stays selected when it is placed on the calendar (its entry changes from loose to a run).
  const _selCustom = (/^custom:(.+)$/.exec(String(state._mccDeal || '')) || [])[1];
  const deal = deals.find(d => d.id === state._mccDeal) || (_selCustom && deals.find(d => d.custom && d.custom.id === _selCustom)) || deals.find(d => !d.adhoc && !d.loose && d.from <= nowP && d.to >= nowP) || deals.find(d => !d.adhoc && !d.loose) || deals[0] || null;
  // ── 3b. the promotion library and its builder (per Isaac, Dec 10: his library mockup "would almost replace our
  // promotions table"; "we can get rid of the ad preview"; lead service is pest, rodent, mosquito, mole, termite) ──
  // Every promotion is a card; the one picked opens in the builder under the cards. What is changed in the builder is
  // held until Save, the service and what is included with it as well, so a click does not move the calendar.
  const LIB = state._mccLib = state._mccLib || {};
  const _nextFrom = Math.min(...deals.filter(d => !d.adhoc && !d.loose && d.from > nowP).map(d => d.from));
  const chipOf = (d) => { const s = mccDealState(d, nowP, year - _nowD.getFullYear(), _nextFrom), c = s[1] === 'ok' ? 'var(--ok)' : s[1] === 'accent' ? 'var(--accent)' : 'var(--text-muted)';
    // the stylesheet paints every chip the same grey, so the tint is set over it (as the focus cells are)
    return tint(el('span', { class: 'chip', 'data-mcc-state': s[0], style: { alignSelf: 'flex-start', whiteSpace: 'nowrap', color: s[1] ? 'var(--text)' : 'var(--text-muted)' } }, s[0]), 'color-mix(in srgb, ' + c + ' ' + (s[1] ? 22 : 10) + '%, transparent)'); };
  const cidOf = (d) => d.adhoc ? 'now:' + d.code : d.id;
  const cap = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  const sumOf = (d) => { const sp = d.custom ? null : mccSpec(d.code); if (!sp) return ''; const f = mccDealFields(C, cidOf(d), d.code), L = mccService(sp.lead), S = sp.second ? mccService(sp.second) : null;
    return cap(L.plan) + (S ? ' + ' + (sp.type === 'bundle' ? S.plan : S.treat) : '') + ' · ' + (sp.type === 'bundle' ? _mccUsd(L.mo + S.add) + ' a month' : _mccUsd(f.price)); };
  const clip = (text, what) => { try { navigator.clipboard.writeText(text).then(() => toast(what + ' copied', 'success'), () => toast('Copy failed', 'error')); } catch (e) { toast('Copy failed', 'error'); } };
  const addPromo = () => { const id = 'p' + Date.now().toString(36); state._mccDeal = state._mccRename = 'custom:' + id;
    edit(n => { n.custom = n.custom || []; n.custom.push({ id, name: 'New promotion', lines: MCC_CUSTOM_LINES.map(label => ({ label, text: '' })) }); }); };
  // New promotion: pick the service, the shape, and the second service when the shape has one (per Isaac, Dec 9).
  // "Write my own" is the promotion typed by hand.
  const Bd = state._mccBuild || null, openBuild = () => { state._mccBuild = { lead: 'pest', type: 'free', second: 'rodent' }; mountApp(); };
  const addBtn = canEdit ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', 'data-mcc-addpromo': '1', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, title: 'Build a promotion from a service, or write your own. It is added to the Promotions dropdowns on the calendar, where you pick the months it runs.', onclick: () => openBuild() }, 'New promotion') : null;
  const buildRow = (() => { if (!Bd || !canEdit) return null;
    const fix = () => { const ok = (t, sec) => !!mccCode(t, Bd.lead, sec); if (Bd.type !== 'price' && !ok(Bd.type, Bd.second)) { const s2 = MCC_SERVICES.map(x => x[0]).find(c => ok(Bd.type, c)); if (s2) Bd.second = s2; else Bd.type = 'price'; } };
    fix();
    const pick = (id, val, opts, onSet, tip) => el('select', { 'data-mcc': id, class: 'rounded-md border cursor-pointer text-[11px]', title: tip, style: Object.assign({ padding: '0 8px', fontWeight: '600' }, BOX),
      onchange: (e) => { onSet(e.target.value); fix(); mountApp(); } }, ...opts.map(o => el('option', { value: o[0], selected: o[0] === val }, o[1])));
    const types = MCC_TYPES.filter(t => t[0] === 'price' || MCC_SERVICES.some(x => mccCode(t[0], Bd.lead, x[0])));
    const seconds = MCC_SERVICES.filter(x => mccCode(Bd.type, Bd.lead, x[0])).map(x => [x[0], x[1]]);
    const add = () => { const code = mccCode(Bd.type, Bd.lead, Bd.second); if (!code) return; state._mccBuild = null; state._mccRename = null;
      const on = deals.find(d => d.code === code && !d.adhoc); state._mccDeal = on ? on.id : 'b:' + code;
      if (on) mountApp(); else edit(n => { n.built = (n.built || []).filter(v => v !== code).concat(code); }); };
    return el('div', { class: 'flex items-center gap-2 flex-wrap', 'data-mcc-build': '1' },
      pick('b_lead', Bd.lead, MCC_SERVICES.map(x => [x[0], x[1]]), (v) => { Bd.lead = v; }, 'The service this promotion is for'),
      pick('b_type', Bd.type, types, (v) => { Bd.type = v; }, 'What the promotion gives'),
      Bd.type === 'price' ? null : pick('b_second', Bd.second, seconds, (v) => { Bd.second = v; }, Bd.type === 'free' ? 'The service whose first treatment is free' : 'The service bundled with it'),
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', 'data-mcc-buildadd': '1', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: add }, 'Add'),
      el('button', { class: 'text-[11px] underline', 'data-mcc-own': '1', style: muted, title: 'A promotion with its own name and words, typed by hand', onclick: () => { state._mccBuild = null; addPromo(); } }, 'Write my own'),
      el('button', { class: 'text-[11px] underline', style: muted, onclick: () => { state._mccBuild = null; mountApp(); } }, 'Cancel')); })();
  // ── Phone layout (per Isaac, Dec 12 2026, from the "Content Calendar on a phone" mockups: "lets do option A").
  // Pick a period, see every market: the grid's column for that period as a list, the two promotion rows under it,
  // the prices folded to one line. Same fields and the same saves as the grid; the desktop page is untouched.
  const phP = (() => { const v = Number(state._mccPhP); return state._mccPhP != null && v >= 0 && v < N ? v : nowP >= 0 ? nowP : 0; })();
  const phParts = !PH ? null : (() => { const i = phP, editM = canEdit && state._mccPhEdit === true;
    const SEL = { height: '36px', minHeight: '36px', padding: '0 8px', fontSize: '12px', fontWeight: '700', borderColor: 'var(--border)', color: 'var(--text)', maxWidth: '100%' };
    const lnk = (label, attrs) => el('button', Object.assign({ type: 'button', style: { fontSize: '12px', fontWeight: '700', color: 'var(--accent)', minHeight: '28px', flexShrink: '0' } }, attrs), label);
    const hd = (title, right) => el('div', { class: 'flex items-baseline gap-3', style: { padding: '12px 14px 10px' } }, el('h3', { class: 'text-base font-bold', style: { flex: '1 1 0', minWidth: '0' } }, title), right || null);
    const show = el('div', { class: 'card', 'data-mcc-showing': String(i), style: { padding: '12px' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Showing'),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px', marginTop: '8px' } }, ...PER.map((p, k) => { const on = k === i, now = k === nowP;
        return el('button', { type: 'button', 'data-mcc-per': String(k), 'aria-pressed': on ? 'true' : 'false', title: now ? 'Running now' : '', style: { minHeight: '36px', minWidth: '0', padding: '0 2px', borderRadius: 'var(--r-ctl)', border: '1px solid ' + (on ? 'var(--text)' : now ? 'var(--accent)' : 'var(--border)'), background: on ? 'var(--text)' : 'var(--card)', color: on ? 'var(--bg, #fff)' : 'var(--text)', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' },
          onclick: () => { state._mccPhP = k; mountApp(); } }, p[0]); })));
    const fsel = (m, j) => { const code = m.f[i], F = MCC_FOCUS.find(f => f[0] === code);
      if (!canEdit) return el('span', { class: 'rounded-md font-semibold', style: { padding: '6px 10px', fontSize: '12px', whiteSpace: 'nowrap', flexShrink: '0', background: F ? F[2] : 'transparent' } }, F ? F[1] : '—');
      return tint(el('select', { 'data-mcc': 'f' + j + '_' + i, title: m.n + ' · ' + PER[i][0], class: 'rounded-md border cursor-pointer', style: Object.assign({ flexShrink: '0' }, SEL), onchange: (e) => edit(n => { n.markets[j].f[i] = e.target.value; }) },
        ...MCC_FOCUS.map(f => el('option', { value: f[0], selected: f[0] === code }, f[1])), el('option', { value: '', selected: !F }, '— none')), F ? F[2] : ''); };
    const mrow = (m, j) => el('div', { 'data-mcc-mrow': String(j), style: { padding: '10px 14px', borderTop: '1px solid var(--border)' } },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        el('div', { style: { flex: '1 1 0', minWidth: '0' } },
          el('div', { style: { fontSize: '13px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, m.n || 'New market', m.sats.length ? el('span', { style: Object.assign({ fontSize: '11px', fontWeight: '400' }, muted) }, ' + ' + m.sats.join(', ')) : null),
          el('div', { style: Object.assign({ fontSize: '10px' }, muted) }, m.warm ? 'Warm' : 'Standard')),
        fsel(m, j)),
      editM ? el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' } },
        el('div', { style: { display: 'flex', gap: '6px' } }, (() => { const b = txt('mn' + j, m.n, (v) => edit(n => { n.markets[j].n = v; }), '100%', 'Market'); b.style.flex = '1 1 0'; b.style.minWidth = '0'; return b; })(),
          el('select', { 'data-mcc': 'mw' + j, class: 'rounded-md border cursor-pointer', style: Object.assign({ background: 'var(--card)' }, SEL), title: 'Warm markets get the Warm promotions. Switching also sets this market to that climate’s usual focus.',
            onchange: (e) => edit(n => { const w = e.target.value === 'warm'; n.markets[j].warm = w; n.markets[j].f = (w ? MCC_WARM : MCC_STD).slice(); }) }, el('option', { value: 'std', selected: !m.warm }, 'Standard'), el('option', { value: 'warm', selected: m.warm }, 'Warm'))),
        el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
          ...m.sats.map((t, k) => txt('ms' + j + '_' + k, t, (v) => edit(n => { if (v) n.markets[j].sats[k] = v; else n.markets[j].sats.splice(k, 1); }), 130, 'Satellite', 'A nearby area that follows this market. Clear it to remove it.')),
          txt('msn' + j, '', (v) => { if (v) edit(n => { n.markets[j].sats.push(v); }); }, 130, '+ satellite', 'Add a nearby area that follows this market'),
          el('span', { class: 'flex-1' }),
          el('button', { type: 'button', 'data-mcc-rm': String(j), style: { fontSize: '12px', fontWeight: '700', color: '#B91C1C', minHeight: '28px' }, onclick: () => { if (window.confirm('Remove ' + (m.n || 'this market') + ' from the ' + year + ' calendar?')) edit(n => { n.markets.splice(j, 1); }); } }, 'Remove'))) : null);
    const markets = el('div', { class: 'card p-0 overflow-hidden', 'data-mcc-phmarkets': '1' }, hd('Markets · ' + PER[i][0], canEdit ? lnk(editM ? 'Done' : 'Edit markets', { 'data-mcc-phedit': '1', onclick: () => { state._mccPhEdit = !editM; mountApp(); } }) : null),
      ...C.markets.map(mrow),
      editM ? el('div', { style: { padding: '10px 14px', borderTop: '1px solid var(--border)' } }, lnk('+ Add a market', { onclick: () => edit(n => { n.markets.push(_mccMk('')); }) })) : null);
    const prow = (key, label) => { const row = C.promo[key], id = row[i], r = mccRuns(row).find(x => x.from <= i && x.to >= i), d = r ? deals.find(x => x.id === r.id + ':' + r.from + ':' + r.to) : null;
      return el('div', { 'data-mcc-prow': key, style: { padding: '10px 14px', borderTop: '1px solid var(--border)' } },
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, el('span', { style: { flex: '1 1 0', minWidth: '0', fontSize: '13px', fontWeight: '700' } }, label),
          canEdit ? el('select', { 'data-mcc': 'p' + key + i, title: label + ' · ' + PER[i][0], class: 'rounded-md border cursor-pointer', style: Object.assign({ background: id ? 'var(--card-2)' : 'var(--card)', maxWidth: '58%' }, SEL), onchange: (e) => edit(n => { n.promo[key][i] = e.target.value; }) },
            el('option', { value: '', selected: !id }, '— no offer'), ...promoCodes.map(c => el('option', { value: c, selected: c === id }, mccPromoLabel(c))), ...(C.custom || []).map(x => el('option', { value: 'c:' + x.id, selected: 'c:' + x.id === id }, x.name || 'New promotion')))
            : el('span', { style: { fontSize: '12px', fontWeight: '700' } }, d ? d.name : '— no offer')),
        d ? el('button', { type: 'button', 'data-mcc-open': d.id, style: { display: 'block', textAlign: 'left', marginTop: '6px', fontSize: '12px' }, title: 'Open this promotion in the builder',
          onclick: () => { state._mccDeal = d.id; state._mccRename = null; mountApp(); setTimeout(() => { const c = document.querySelector('[data-mcc-copy]'); if (c) try { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* old browser */ } }, 60); } },
          el('b', { style: { textDecoration: 'underline', textDecorationColor: 'var(--border-2)', textUnderlineOffset: '3px' } }, d.name), el('span', { style: muted }, [' · ' + whenOf(d), sumOf(d)].filter(Boolean).join(' · '))) : null); };
    const running = el('div', { class: 'card p-0 overflow-hidden', 'data-mcc-phrun': '1' }, hd('Running in ' + PER[i][0]), prow('std', 'Standard markets'), prow('warm', 'Warm markets'));
    const open = state._mccPhPrices === true;
    const prices = open ? head : el('div', { class: 'card', 'data-mcc-phprices': '1', style: { padding: '12px 14px' } },
      el('div', { class: 'flex items-baseline gap-3' }, el('h3', { class: 'text-base font-bold', style: { flex: '1 1 0' } }, 'Content Calendar · ' + year), canEdit ? lnk('Edit ▸', { 'data-mcc-phpricesbtn': '1', onclick: () => { state._mccPhPrices = true; mountApp(); } }) : null),
      el('div', { class: 'text-[12px]', style: Object.assign({ marginTop: '6px' }, muted) }, 'Offer ', el('b', { style: { color: 'var(--text)' } }, _mccUsd(C.price)), ...MCC_SERVICES.filter(x => C.reg[x[0]]).flatMap(x => [' · ' + String(x[1]).toLowerCase() + ' ', el('b', { style: { color: 'var(--text)' } }, _mccUsd(C.reg[x[0]]))])),
      saved ? null : el('div', { class: 'text-[11px]', style: Object.assign({ marginTop: '6px' }, subtle) }, 'Nothing is saved for ' + year + ' yet: this is the built-in calendar.'));
    if (open) head.appendChild(el('div', {}, lnk('Done', { 'data-mcc-phpricesbtn': '1', onclick: () => { state._mccPhPrices = false; mountApp(); } })));
    return [show, markets, running, prices]; })();
  const libCard = el('div', { class: 'card p-4 flex flex-col gap-3', 'data-mcc-lib': '1' },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('h3', { class: 'text-base font-bold' }, 'Promotion library'), el('span', { class: 'flex-1' }), addBtn),
    buildRow,
    deals.length ? el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '10px' } },
      ...deals.map(d => { const on = deal && d.id === deal.id, sum = sumOf(d), runs = d.loose ? '' : runsOf(d);
        return el('button', { type: 'button', 'data-mcc-card': d.id, class: 'rounded-lg border flex flex-col', title: 'Open ' + d.name + ' in the builder',
          style: { font: 'inherit', textAlign: 'left', cursor: 'pointer', gap: '6px', padding: '12px', minWidth: '0', borderColor: on ? 'var(--text)' : 'var(--border)', background: 'var(--card)', color: 'var(--text)', boxShadow: on ? 'inset 0 0 0 1px var(--text)' : 'none' },
          onclick: () => { state._mccDeal = d.id; state._mccRename = null; mountApp(); } },
          chipOf(d), el('span', { style: { fontSize: '14px', fontWeight: '800', lineHeight: '1.15' } }, d.name),
          runs ? el('span', { style: Object.assign({ fontSize: '11px' }, muted) }, runs) : null,
          sum ? el('span', { style: { fontSize: '12px' } }, sum) : null); }))
      : el('div', { class: 'text-[11px]', style: muted }, 'No promotions on the calendar yet.'));

  const builderCard = !deal ? null : el('div', { class: 'card p-0 overflow-hidden', 'data-mcc-copy': '1' }, ...(() => {
    // The name is changed in place (per Isaac, Dec 9): the pencil turns it into a box; Enter or clicking away keeps
    // the name, Esc leaves it.
    const canRename = canEdit && !deal.adhoc, renaming = canRename && state._mccRename === deal.id;
    const setName = (v) => { if (deal.custom) { const k = (C.custom || []).indexOf(deal.custom); edit(n => { n.custom[k].name = v; }); }
      else edit(n => { n.names = n.names || {}; if (!v || v === deal.auto) delete n.names[deal.id]; else n.names[deal.id] = v; }); };
    const PICK = Object.assign({ padding: '0 8px', height: '28px', minHeight: '28px', boxSizing: 'border-box', fontSize: '11px', lineHeight: '16.5px', fontWeight: '600', maxWidth: '100%' }, BOX);
    const renameBox = () => { let done = false; const close = (v) => { if (done) return; done = true; state._mccRename = null; if (v != null && v !== deal.name) setName(v); else mountApp(); };
      const t = el('input', { type: 'text', value: deal.name, 'data-mcc': 'rename', placeholder: deal.auto || 'New promotion', title: deal.auto ? 'Clear the box to go back to ' + deal.auto : 'The name of this promotion', class: 'rounded-md border', style: Object.assign({}, PICK, { width: '260px' }),
        onblur: (e) => close(e.target.value.trim()), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); else if (e.key === 'Escape') close(null); } });
      setTimeout(() => { try { t.focus(); t.select(); } catch (e) { /* gone already */ } }, 0); return t; };
    // Duplicate makes a hand-made copy of the promotion on screen, words as they read now, ready to rename.
    const dup = (ls) => { const id = 'p' + Date.now().toString(36); state._mccDeal = state._mccRename = 'custom:' + id;
      edit(n => { n.custom = n.custom || []; n.custom.push({ id, name: deal.name + ' copy', lines: ls.filter(l => l.label || l.text).map(l => ({ label: l.label, text: l.text })) }); }); };
    const HB = 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold';
    const headRow = (allFn, lsFn, extra) => el('div', { class: 'px-4 pt-4 pb-3 flex items-center gap-3 flex-wrap' },
      el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Builder'),
      renaming ? renameBox() : el('h3', { class: 'text-base font-bold', 'data-mcc-dealname': '1' }, deal.name),
      canRename && !renaming ? el('button', { 'data-mcc-rename': '1', title: 'Rename this promotion', style: Object.assign({ fontSize: '13px', lineHeight: '1', marginLeft: '-6px' }, muted), onclick: () => { state._mccRename = deal.id; mountApp(); } }, '✎') : null,
      canRename && !renaming && !deal.custom && (C.names || {})[deal.id] ? el('button', { class: 'text-[10px] underline', 'data-mcc-namereset': '1', style: muted, title: 'Back to ' + deal.auto, onclick: () => edit(n => { if (n.names) delete n.names[deal.id]; }) }, 'Reset name') : null,
      chipOf(deal),
      el('span', { class: 'flex-1 whitespace-nowrap', 'data-mcc-runs': '1', style: Object.assign({ fontSize: '11px' }, muted) }, deal.loose ? '' : runsOf(deal)),
      canEdit ? el('button', { class: HB, 'data-mcc-dup': '1', style: { borderColor: 'var(--border-2)' }, title: 'Make a copy of this promotion that you can rename and reword', onclick: () => dup(lsFn()) }, 'Duplicate') : null,
      el('button', { class: HB, 'data-mcc-copyall': '1', style: { borderColor: 'var(--border-2)' }, title: 'Copy everything for this promotion', onclick: () => clip(allFn(), deal.name) }, 'Copy all'),
      ...[].concat(extra || []));
    // ── a promotion made by hand: its name and its lines are typed here; where and when it runs is set on the calendar ──
    if (deal.custom) { const x = deal.custom, k = (C.custom || []).indexOf(x), set = (fn) => edit(n => { fn(n.custom[k]); });
      // Typed words are held until Save (per Isaac, Dec 9): one Save at the top keeps every line and label; Enter does
      // the same. Adding or removing a line keeps what was typed first.
      const CD = state._mccDraft = state._mccDraft || {}, dr = CD['custom:' + x.id] = CD['custom:' + x.id] || {};
      const shownNow = () => x.lines.map((l, i) => ({ label: dr['l' + i] != null ? dr['l' + i] : l.label, text: dr['t' + i] != null ? dr['t' + i] : l.text })), shown = shownNow();
      const keep = (c) => { Object.keys(dr).forEach(key => { const i = Number(key.slice(1)); if (c.lines[i]) c.lines[i][key[0] === 't' ? 'text' : 'label'] = String(dr[key]).trim(); delete dr[key]; }); };
      const saveC = () => { if (Object.keys(dr).length) set(keep); };
      const saveBtnC = canEdit ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', 'data-mcc-saveall': '1', title: 'Keep every line as typed', style: { background: 'var(--accent)', color: 'var(--accent-text)', display: Object.keys(dr).length ? '' : 'none' }, onclick: saveC }, 'Save') : null;
      const typed = (key, was) => (e) => { const v = e.target.value; if (v.trim() === String(was || '')) delete dr[key]; else dr[key] = v; if (saveBtnC) saveBtnC.style.display = Object.keys(dr).length ? '' : 'none'; };
      const onEnter = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (Object.keys(dr).length) saveC(); else e.target.blur(); } };
      const ta = (i, ph) => { if (!canEdit) return el('div', { class: 'text-[12px]' }, shown[i].text || '—'); const note = typed('t' + i, x.lines[i].text);
        const t = el('textarea', { rows: 1, 'data-mcc': 'ct' + i, placeholder: ph || '', class: 'rounded-md text-[12px]', style: { display: 'block', width: '100%', resize: 'none', overflow: 'hidden', padding: '2px 6px', margin: '-2px -6px', border: '1px solid transparent', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: '12px', lineHeight: '1.45' },
          oninput: (e) => { e.target.style.height = 'auto'; e.target.style.height = Math.max(22, e.target.scrollHeight) + 'px'; note(e); }, onkeydown: onEnter });
        t.value = shown[i].text; setTimeout(() => { t.style.height = 'auto'; t.style.height = Math.max(22, t.scrollHeight) + 'px'; }, 0); return t; };
      const delBtn = el('button', { class: 'text-[11px] underline', 'data-mcc-delpromo': '1', style: muted, title: 'Delete this promotion', onclick: () => { const used = C.promo.std.concat(C.promo.warm).filter(v => v === 'c:' + x.id).length;
        if (!window.confirm('Delete "' + (x.name || 'this promotion') + '"? Its lines go with it' + (used ? ', and it comes off the ' + used + ' calendar slot' + (used === 1 ? '' : 's') + ' it is on.' : '.'))) return; state._mccDeal = null;
        edit(n => { n.custom.splice(k, 1); ['std', 'warm'].forEach(g => { n.promo[g] = n.promo[g].map(v => v === 'c:' + x.id ? '' : v); }); }); } }, 'Delete promotion');
      return [headRow(() => mccCustomText(Object.assign({}, x, { lines: shownNow() }), deal.name, whenOf(deal), deal.loose ? '' : deal.who), shownNow, saveBtnC),
        el('table', { class: 'w-full text-xs' }, el('tbody', {},
          ...x.lines.map((l, i) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            el('td', { class: 'py-2 align-top', style: { paddingLeft: '16px', paddingRight: '10px', width: '170px' } }, canEdit
              ? el('input', { type: 'text', value: shown[i].label, 'data-mcc': 'cl' + i, placeholder: 'Line', class: 'rounded-md', style: { width: '100%', border: '1px solid transparent', background: 'transparent', color: 'var(--text-muted)', fontSize: '10px', fontWeight: '600', letterSpacing: '.08em', textTransform: 'uppercase', padding: '2px 4px', margin: '-2px -4px' }, oninput: typed('l' + i, l.label), onkeydown: onEnter })
              : el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, l.label)),
            el('td', { class: 'py-2 text-[12px]', style: { paddingRight: '10px' } }, ta(i, 'Type this line')),
            el('td', { class: 'py-2 align-top text-right', style: { width: '50px', paddingRight: '16px' } }, canEdit ? el('button', { class: 'px-1', style: Object.assign({ fontSize: '11px' }, subtle), title: 'Remove this line', onclick: () => set(c => { keep(c); c.lines.splice(i, 1); }) }, '✕') : null))),
          canEdit ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-4 py-2', colspan: 3, 'data-mcc-custom': x.id }, el('span', { class: 'flex items-center' }, el('button', { class: 'text-[11px] font-semibold underline', 'data-mcc-addline': '1', style: { color: 'var(--accent)' }, onclick: () => set(c => { keep(c); c.lines.push({ label: '', text: '' }); }) }, '+ Add a line'), el('span', { class: 'flex-1' }), delBtn))) : null))]; }
    // ── a promotion built from a service ──
    const cid = cidOf(deal), draft = LIB[cid] = LIB[cid] || {}, sp0 = mccSpec(deal.code), shapeOff = !canEdit || !!deal.adhoc;
    const ends = deal.adhoc || deal.to == null ? '' : PER[deal.to][2], when = whenOf(deal);
    // The shape being built: a second service that cannot ride with the lead falls away, and a bundled rate that
    // the pair does not have goes back to the free first treatment.
    const shape = (c) => { if (!c.second || c.second === c.lead || !mccCode('free', c.lead, c.second)) { c.second = ''; c.type = 'price'; } else if (c.type !== 'bundle' || !mccCode('bundle', c.lead, c.second)) c.type = 'free'; return c; };
    const cur = shape({ lead: draft.lead || sp0.lead, second: draft.second != null ? draft.second : sp0.second, type: draft.type || sp0.type });
    const code = mccCode(cur.type, cur.lead, cur.second) || deal.code;
    const setShape = (patch) => { shape(Object.assign(cur, patch)); ['lead', 'second', 'type'].forEach(k => { if (cur[k] === sp0[k]) delete draft[k]; else draft[k] = cur[k]; }); mountApp(); };
    const calc = () => { const f = mccDealFields(C, cid, code, draft); return { f, offer: mccOfferLine(C, code, f, ends), value: mccDealValue(C, code, f), body: mccPrimaryText(C, code, f, ends), head: mccHeadLine(C, code, f), desc: mccDescLine(C, code, f, ends) }; };
    const f0 = mccDealFields(C, cid, code), mine = (C.copy && C.copy[cid]) || {};
    let K = calc();
    const save = () => { const d = Object.assign({}, draft); if (!Object.keys(d).length) return; let nid = deal.id; delete LIB[cid];
      edit(n => {
        // A changed service moves with the promotion: the calendar slots it sits on (or its place in the dropdowns),
        // and its name, typed lines and fields, unless the promotion it turned into already has its own.
        if (!deal.adhoc && code !== deal.code) {
          if (deal.from != null) {
            ['std', 'warm'].forEach(g => { if (mccRuns(n.promo[g]).some(r => r.id === deal.code && r.from === deal.from && r.to === deal.to)) for (let i = deal.from; i <= deal.to; i++) n.promo[g][i] = code; });
            const r = ['std', 'warm'].map(g => mccRuns(n.promo[g]).find(x => x.id === code && x.from <= deal.from && x.to >= deal.from)).find(Boolean); if (r) nid = code + ':' + r.from + ':' + r.to;
          } else { n.built = (n.built || []).map(v => v === deal.code ? code : v).filter((v, i, a) => a.indexOf(v) === i); nid = 'b:' + code; }
          if (nid !== deal.id) ['names', 'copy', 'deals'].forEach(k => { const o = n[k] = n[k] || {}; if (o[deal.id] != null && o[nid] == null) o[nid] = o[deal.id]; delete o[deal.id]; });
        }
        const key = deal.adhoc ? cid : nid; n.deals = n.deals || {};
        const rec = Object.assign({}, n.deals[key]);
        MCC_DEAL_KEYS.forEach(k => { if (d[k] == null) return; if (k === 'price' || k === 'reg') { const s = String(d[k]).replace(/[^0-9.]/g, ''); if (s === '' || !(Number(s) >= 0)) delete rec[k]; else rec[k] = Number(s); } else rec[k] = String(d[k]).trim(); });
        const D = mccDealFields(n, '', code).dflt; MCC_DEAL_KEYS.forEach(k => { if (rec[k] === D[k]) delete rec[k]; });
        if (Object.keys(rec).length) n.deals[key] = rec; else delete n.deals[key];
        const typed = Object.keys(d).filter(k => /^cp_/.test(k));
        if (typed.length) { const autos = mccAdCopy(mccDealCal(n, code, mccDealFields(n, key, code)), code, ends, deal.name); n.copy = n.copy || {}; const L = n.copy[key] = n.copy[key] || {};
          typed.forEach(k => { const lk = k.slice(3), a = (autos.find(l => l.k === lk) || {}).text, t = String(d[k] || '').trim(); if (!t || t === a) delete L[lk]; else L[lk] = t; }); if (!Object.keys(L).length) delete n.copy[key]; }
      });
      state._mccDeal = deal.adhoc ? deal.id : nid; };
    const saveBtn = canEdit ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', 'data-mcc-saveall': '1', style: { background: 'var(--accent)', color: 'var(--accent-text)', display: Object.keys(draft).length ? '' : 'none' }, onclick: save }, 'Save') : null;
    const undoBtn = canEdit ? el('button', { class: 'text-[11px] underline', 'data-mcc-undo': '1', style: Object.assign({ display: Object.keys(draft).length ? '' : 'none' }, muted), onclick: () => { delete LIB[cid]; mountApp(); } }, 'Cancel') : null;
    const LBL = (t) => el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, t);
    const BOX2 = { borderRadius: '8px', background: 'var(--card-2)', padding: '10px 12px', fontSize: '13px', lineHeight: '1.45', whiteSpace: 'pre-wrap' };
    const offerN = el('div', { 'data-mcc-offer': '1', style: BOX2 }, K.offer);
    const valueN = tint(el('span', { class: 'chip', 'data-mcc-value': '1', style: { color: 'var(--text)', display: K.value > K.f.price ? '' : 'none' } }, _mccUsd(K.value) + ' of service'), 'color-mix(in srgb, var(--ok) 22%, transparent)');
    const goalN = el('span', { style: Object.assign({ fontSize: '12px' }, muted) }, K.f.goal.trim() ? 'Goal: ' + K.f.goal.trim() : '');
    const bodyN = el('div', { 'data-mcc-body': '1', style: BOX2 }, K.body), headN = el('span', { style: { flex: '1 1 auto', fontSize: '13px', fontWeight: '700' } }, K.head), descN = el('span', { style: { flex: '1 1 auto', fontSize: '13px' } }, K.desc || '—');
    const refresh = () => { K = calc(); offerN.textContent = K.offer; valueN.textContent = _mccUsd(K.value) + ' of service'; valueN.style.display = K.value > K.f.price ? '' : 'none'; goalN.textContent = K.f.goal.trim() ? 'Goal: ' + K.f.goal.trim() : '';
      bodyN.textContent = K.body; headN.textContent = K.head; descN.textContent = K.desc || '—'; const on = Object.keys(draft).length ? '' : 'none'; if (saveBtn) saveBtn.style.display = on; if (undoBtn) undoBtn.style.display = on; };
    const setD = (k, v, was) => { if (String(v).trim() === String(was == null ? '' : was)) delete draft[k]; else draft[k] = v; refresh(); };
    const onEnter = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (Object.keys(draft).length) save(); else e.target.blur(); } };
    const inp = (k, val, was, ph, numeric) => canEdit
      ? el('input', Object.assign({ type: 'text', value: val, placeholder: ph || '', 'data-mcc': 'lib_' + k, class: 'rounded-md border px-2 py-1 text-[12px]', style: Object.assign({ width: '100%' }, BOX), oninput: (e) => setD(k, e.target.value, was), onkeydown: onEnter }, numeric ? { inputmode: 'decimal' } : {}))
      : el('span', { class: 'text-[12px] font-semibold' }, val || '—');
    const field = (label, node) => el('label', { class: 'flex flex-col gap-1', style: { minWidth: '0' } }, LBL(label), node);
    const fit = (t) => { t.style.height = 'auto'; t.style.height = Math.max(22, t.scrollHeight) + 'px'; };
    const area = (k, val, was, ph) => { if (!canEdit) return el('div', { class: 'text-[12px]', style: { flex: '1 1 auto', whiteSpace: 'pre-wrap' } }, val || '—');
      const t = el('textarea', { rows: 1, 'data-mcc': 'lib_' + k, placeholder: ph || '', class: 'rounded-md text-[12px]', style: { display: 'block', flex: '1 1 auto', width: '100%', minWidth: '0', resize: 'none', overflow: 'hidden', padding: '2px 6px', border: '1px solid transparent', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: '12.5px', lineHeight: '1.4' },
        oninput: (e) => { fit(e.target); setD(k, e.target.value, was); }, onkeydown: onEnter });
      t.value = val; setTimeout(() => fit(t), 0); return t; };
    const segBtn = (on, label, onPick, off) => el('button', { type: 'button', disabled: off && !on ? 'disabled' : false, class: 'px-2.5 py-1 text-[11px] font-semibold', style: Object.assign({ borderRight: '1px solid var(--border)' }, on ? { background: 'var(--text)', color: 'var(--card)' } : { color: off ? 'var(--text-subtle)' : 'var(--text)', cursor: off ? 'default' : 'pointer' }), onclick: () => { if (!on && !off) onPick(); } }, label);
    const seg = (id, btns) => el('span', { class: 'inline-flex flex-wrap rounded-lg border overflow-hidden', 'data-mcc-seg': id, style: { borderColor: 'var(--border-2)', alignSelf: 'flex-start' } }, ...btns);
    const ORDER = ['pest', 'rodent', 'mosquito', 'mole', 'termite'];   // per Isaac, Dec 10
    const row = (...kids) => el('div', { class: 'flex items-center gap-2 rounded-lg border', style: { borderColor: 'var(--border)', padding: '8px 10px' } }, ...kids);
    const cbtn = (getText, what) => el('button', { type: 'button', class: 'rounded-lg border px-2 py-1 text-[10px] font-semibold', style: { borderColor: 'var(--border-2)', flex: 'none' }, onclick: () => clip(getText(), what) }, 'Copy');
    const shown = (k) => draft[k] != null ? draft[k] : null;
    const left = el('div', { class: 'flex flex-col gap-3', style: { minWidth: '0' } },
      el('div', { class: 'flex flex-col gap-1' }, LBL('Lead service'), seg('lead', ORDER.map(c => segBtn(cur.lead === c, mccService(c).name, () => setShape({ lead: c }), shapeOff)))),
      el('div', { class: 'flex flex-col gap-1' }, LBL('Included on first visit'), seg('second', [segBtn(!cur.second, 'Nothing extra', () => setShape({ second: '' }), shapeOff)].concat(ORDER.filter(c => c !== cur.lead).map(c => segBtn(cur.second === c, cap(mccService(c).treat), () => setShape({ second: c, type: cur.type === 'bundle' ? 'bundle' : 'free' }), shapeOff))))),
      cur.second && mccCode('bundle', cur.lead, cur.second) ? el('div', { class: 'flex flex-col gap-1' }, LBL('How it is offered'), seg('type', [segBtn(cur.type === 'free', 'Free on first visit', () => setShape({ type: 'free' }), shapeOff), segBtn(cur.type === 'bundle', 'Bundled monthly rate', () => setShape({ type: 'bundle' }), shapeOff)])) : null,
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' } },
        field('Initial price ($)', inp('price', shown('price') != null ? shown('price') : String(K.f.price), String(f0.price), String(K.f.dflt.price), true)),
        field('Regular price ($)', inp('reg', shown('reg') != null ? shown('reg') : (K.f.reg ? String(K.f.reg) : ''), f0.reg ? String(f0.reg) : '', K.f.dflt.reg ? String(K.f.dflt.reg) : '—', true)),
        cur.type === 'free' ? field('Reason it is included', inp('reason', K.f.reason, f0.reason, K.f.dflt.reason)) : null,
        field('Goal', inp('goal', K.f.goal, f0.goal, K.f.dflt.goal)),
        field('Offer ends', el('span', { class: 'text-[12px] font-semibold', style: { padding: '4px 0' } }, ends || '—'))),
      el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'flex items-center gap-2' }, LBL('Offer line'), el('span', { class: 'flex-1' }), cbtn(() => calc().offer, 'Offer line')), offerN,
        el('div', { class: 'flex items-center gap-2 flex-wrap' }, valueN, goalN)));
    const TABS = [['hooks', 'Hooks'], ['body', 'Body'], ['head', 'Headline'], ['lines', 'More lines']], tab = TABS.some(t => t[0] === state._mccTab) ? state._mccTab : 'hooks';
    const tabBar = el('div', { class: 'flex gap-4', style: { borderBottom: '1px solid var(--border)' } }, ...TABS.map(t => el('button', { type: 'button', 'data-mcc-tab': t[0], class: 'text-[12px] font-bold', style: { padding: '6px 0', color: tab === t[0] ? 'var(--text)' : 'var(--text-muted)', boxShadow: tab === t[0] ? 'inset 0 -2px 0 var(--accent)' : 'none' }, onclick: () => { state._mccTab = t[0]; mountApp(); } }, t[1])));
    const resetTo = (k, was) => canEdit && (draft[k] != null ? String(draft[k]).trim() : String(was)) !== K.f.dflt[k] ? el('button', { class: 'text-[10px] underline', 'data-mcc-reset': k, style: Object.assign({ flex: 'none' }, muted), title: 'Back to: ' + (K.f.dflt[k] || 'empty'), onclick: () => { if (K.f.dflt[k] === String(was)) delete draft[k]; else draft[k] = K.f.dflt[k]; mountApp(); } }, 'Reset') : null;
    // The lines the calendar already wrote for each promotion stay under "More lines", with anything typed over them.
    // The old headline and offer sentence only show where one was typed over, now that the builder writes both.
    const lines = mccAdCopy(mccDealCal(C, code, K.f), code, ends, deal.name).filter(l => (l.k !== 'head' && l.k !== 'offer') || mine[l.k]).map(l => Object.assign({}, l, { auto: l.text, saved: mine[l.k] || '', text: draft['cp_' + l.k] != null ? draft['cp_' + l.k] : (mine[l.k] || l.text) }));
    const resetLine = (l) => { delete draft['cp_' + l.k]; edit(n => { const L = n.copy && n.copy[cid]; if (!L) return; delete L[l.k]; if (!Object.keys(L).length) delete n.copy[cid]; }); };
    const pane = tab === 'hooks' ? [0, 1, 2].map(i => row(el('span', { class: 'font-display', style: { fontSize: '18px', width: '16px', flex: 'none' } }, String(i + 1)), area('h' + i, K.f.hooks[i], f0.hooks[i], 'Hook ' + (i + 1)), resetTo('h' + i, f0.hooks[i]), cbtn(() => calc().f.hooks[i].trim(), 'Hook ' + (i + 1))))
      : tab === 'body' ? [el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'flex items-center gap-2' }, LBL('Problem'), el('span', { class: 'flex-1' }), resetTo('problem', f0.problem)), row(area('problem', K.f.problem, f0.problem, 'What the first hook leads into'))),
          el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'flex items-center gap-2' }, LBL('Primary text'), el('span', { class: 'flex-1' }), cbtn(() => calc().body, 'Primary text')), bodyN)]
      : tab === 'head' ? [row(el('span', { style: { width: '84px', flex: 'none' } }, LBL('Headline')), headN, cbtn(() => calc().head, 'Headline')), row(el('span', { style: { width: '84px', flex: 'none' } }, LBL('Description')), descN, cbtn(() => calc().desc, 'Description')),
          row(el('span', { style: { width: '84px', flex: 'none' } }, LBL('Button')), el('span', { style: { flex: '1 1 auto', fontSize: '13px' } }, MCC_BUTTON), cbtn(() => MCC_BUTTON, 'Button'))]
      : lines.map(l => row(el('span', { style: { width: '84px', flex: 'none' } }, LBL(l.label)), area('cp_' + l.k, l.text, l.saved || l.auto),
          canEdit && l.saved ? el('button', { class: 'text-[10px] underline', 'data-mcc-reset': l.k, style: Object.assign({ flex: 'none' }, muted), title: 'Back to: ' + l.auto, onclick: () => resetLine(l) }, 'Reset') : null, cbtn(() => String(draft['cp_' + l.k] != null ? draft['cp_' + l.k] : l.text).trim(), l.label)));
    const right = el('div', { class: 'flex flex-col gap-2', 'data-mcc-pane': tab, style: { minWidth: '0' } }, tabBar, ...pane);
    const allText = () => { const k = calc(); return deal.name + ' (' + [when, deal.who].filter(Boolean).join(', ') + ')\nOffer: ' + k.offer + '\n' + k.f.hooks.map((h, i) => h.trim() ? 'Hook ' + (i + 1) + ': ' + h.trim() : '').filter(Boolean).join('\n')
      + '\n\nPrimary text:\n' + k.body + '\n\nHeadline: ' + k.head + (k.desc ? '\nDescription: ' + k.desc : '') + '\nButton: ' + MCC_BUTTON; };
    const allLines = () => { const k = calc(); return [{ label: 'Offer', text: k.offer }].concat(k.f.hooks.map((h, i) => ({ label: h.trim() ? 'Hook ' + (i + 1) : '', text: h.trim() })), [{ label: 'Primary text', text: k.body }, { label: 'Headline', text: k.head }, { label: k.desc ? 'Description' : '', text: k.desc }, { label: 'Button', text: MCC_BUTTON }]); };
    return [headRow(allText, allLines, [undoBtn, saveBtn]),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', padding: '4px 16px 16px' } }, left, right),
      // A built promotion that is not on the calendar can be deleted; one that is on it comes off the calendar first.
      deal.built && canEdit ? el('div', { class: 'px-4 py-2 text-right', style: { borderTop: '1px solid var(--border)' } },
        el('button', { class: 'text-[11px] underline', 'data-mcc-delbuilt': '1', style: muted, title: 'Take this promotion out of the library and the Promotions dropdowns', onclick: () => { state._mccDeal = null; delete LIB[cid];
          edit(n => { n.built = (n.built || []).filter(v => v !== deal.code); ['names', 'copy', 'deals'].forEach(k => { if (n[k]) delete n[k][deal.id]; }); }); } }, 'Delete promotion')) : null]; })());

  // ── 4. weather triggers: each market's next 7 days, and whether the weather is ahead of the calendar ──
  const wxCard = (() => {
    const W = _mccWxStore(), _today = new Date(), nowIdx = mccPeriodNow(_today), named = C.markets.filter(m => m.n);
    if (typeof ghlLoadLeads === 'function' && state._ghl === undefined) ghlLoadLeads().then(() => { if (state.view === 'reporting' && state.reportingSubTab === 'marketing' && state._mktSub === 'calendar') mountApp(); }, () => {});
    // Leads and bookings as the Marketing dashboard counts them, so a number here is the number there.
    const AL = (() => { try { return typeof mkpAllLeads === 'function' ? mkpAllLeads() : null; } catch (e) { return null; } })();
    const WIN = mccWindows(_today);
    const _sales = (() => { try { if (typeof mklMonth !== 'function' || !(state.reportingSubscriptions || []).length) return null;
      const yms = [...new Set([WIN.prev[0], WIN.prev[1], WIN.cur[0], WIN.cur[1]].map(d => d.slice(0, 7)))]; return yms.flatMap(ym => mklMonth(ym).sales || []); } catch (e) { return null; } })();
    // A lead "booked" when a booking traces back to it (the dashboard's link: the person's latest lead on or before the sold date).
    const _bookedLeads = new Set((_sales || []).map(r => r._mklLead).filter(Boolean));
    const _leads = AL && AL.leads ? AL.leads.map(l => ({ d: l.d, market: l.market, src: l.prov === 'Unmapped' ? 'Unmapped source' : l.prov, hit: _bookedLeads.has(l), lead: l })) : null;
    const _addonBySub = new Map(); for (const x of (state.allSales || [])) { if (!x || x.crm_subscription_id == null || x.sale_kind === 'upsell') continue; const a = mccSaleAddons(x); if (a.length) _addonBySub.set(String(x.crm_subscription_id), a); }
    const _books = _sales ? _sales.map(r => ({ addons: (r.subscription_id != null && _addonBySub.get(String(r.subscription_id))) || [], d: String(r.sold_date || '').slice(0, 10), market: r.office_name, src: typeof _mklSaleChannel === 'function' ? _mklSaleChannel(r) : String(r.subscription_source || ''), hit: !!r._mklLead, sale: r })) : null;
    const pctTxt = (p) => (p >= 0 ? '+' : '\u2212') + Math.round(Math.abs(p) * 100) + '%', pctCol = (p) => p >= MCC_LEAD_MOVE ? 'var(--ok)' : p <= -MCC_LEAD_MOVE ? '#DC2626' : 'var(--text-muted)';
    mccWxLoad(named.map(m => m.n));
    const deg = (v) => v == null ? '—' : Math.round(v) + '\u00b0';
    const bName = (code) => ({ rodent: 'Rodent', mosquito: 'Mosquito', termite: 'Termite', pest: 'Pest only' }[code] || '—');
    const stamps = named.map(m => (W.by[_mccWxKey(m.n)] || {}).at || 0).filter(Boolean), last = stamps.length ? new Date(Math.max(...stamps)) : null;
    // Two chips side by side (per Isaac, Dec 8): Template = the focus the calendar has for this time of year;
    // Weather says = the focus the forecast points to (cold snap → Pest + Rodent, warm stretch → Pest + Mosquito,
    // neither → Pest).
    // One box for both columns (per Isaac, Dec 8: "make sure these box sizes are the same too"): a fixed height and
    // width, so a Template chip and a Weather says chip line up whatever they say and whatever sits beside them.
    // A chip with somewhere to go is a button with an accent ring (per Isaac, Dec 9): when the weather is ahead of the
    // calendar, clicking Weather says opens that bundle's words in the Promotions card, ready to copy.
    const chip = (F, tip, go) => { const st = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', height: '22px', minHeight: '22px', width: '104px', padding: '0 8px', fontSize: '10px', lineHeight: '1', background: F ? F[2] : 'transparent', color: 'var(--text)' };
      const at = { class: 'rounded-md font-semibold whitespace-nowrap', 'data-mcc-chip': '1', title: tip || '', style: st };
      if (go) { st.cursor = 'pointer'; st.boxShadow = 'inset 0 0 0 1.5px var(--accent)'; at.onclick = go; at['data-mcc-go'] = '1'; }
      return el(go ? 'button' : 'span', at, F ? F[1] : '—'); };
    const FOCUS_OF = { rodent: 'PR', mosquito: 'PM' };
    const rowOf = (m) => { const k = _mccWxKey(m.n), rec = W.by[k] || {}, w = rec.w || null, F = MCC_FOCUS.find(f => f[0] === m.f[nowIdx]), trig = mccWxTriggers(w)[0] || null;
      const names = [m.n].concat(m.sats || []), T = _leads ? mccLeadTrend(_leads, names, _today) : null, B = _books ? mccLeadTrend(_books, names, _today) : null;
      // One column (per Isaac, Dec 8: "combine the leads and bookings columns. The leads column is less relevant but I
      // still like seeing the total but bookings is more important"): bookings and their change first, the lead total
      // smaller beside it. Each number opens the drill-down on its own tab.
      const open = (tab) => openMccDrill({ market: m.n, names, tab, leads: _leads, books: _books, today: _today });
      const link = { textDecoration: 'underline', textDecorationColor: 'var(--border-2)', textUnderlineOffset: '3px' };
      // Bookings alone, and their change in a column of its own (per Isaac, Dec 9: "hide the leads portion under the
      // bookings column but I do like the % change just add it as its own column"). The number still opens the
      // drill-down, which keeps its Leads tab.
      const demandCell = el('td', { class: 'py-2 text-[11px] tabular-nums whitespace-nowrap', 'data-mcc-demand': k, style: { paddingRight: '12px' } },
        !B || !B.any ? el('span', { style: subtle }, _books ? 'None matched' : '—')
          : el('button', { class: 'font-bold', 'data-mcc-books': k, style: Object.assign({ fontSize: '12px' }, link), title: 'See where ' + m.n + '\u2019s bookings came from', onclick: () => open('books') }, B.cur.toLocaleString()));
      const changeCell = el('td', { class: 'py-2 text-[11px] tabular-nums whitespace-nowrap', 'data-mcc-change': k, style: { paddingRight: '12px' } },
        B && B.any && B.pctPrev != null ? el('span', { class: 'font-semibold', style: { color: B.rel != null ? pctCol(B.rel) : 'var(--text-muted)' } }, pctTxt(B.pctPrev)) : el('span', { style: subtle }, '—'));
      const wCode = trig ? FOCUS_OF[trig.bundle] : 'P', WF = MCC_FOCUS.find(f => f[0] === wCode), ahead = !!(trig && mccBundle(trig.bundle) && wCode !== m.f[nowIdx]);
      const says = !MCC_COORDS[k] ? el('span', { style: subtle }, 'No forecast for this market')
        : !w ? el('span', { style: subtle }, W.busy[k] ? 'Loading\u2026' : rec.err ? 'Forecast unavailable' : 'Loading\u2026')
        : el('span', { class: 'inline-flex items-center gap-2 flex-wrap', 'data-mcc-trig': k + ':' + (trig ? trig.id : 'none') },
            chip(WF, mccWxWhy(w) + (ahead ? '\nClick for the words to launch it in ' + m.n : ''), ahead ? () => { state._mccDeal = 'now:' + trig.bundle + ':' + m.n; state._mccRename = null; mountApp();
              setTimeout(() => { const c = document.querySelector('[data-mcc-copy]'); if (c) try { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* old browser */ } }, 60); } : null),   // the Why column is gone (per Isaac, Dec 8); the reason is the chip's hover text
            null);   // the Get copy button that sat here is gone (per Isaac, Dec 8): pick the deal in the Ad copy dropdown
      return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        el('td', { class: 'py-2 text-xs font-bold whitespace-nowrap', style: { paddingLeft: '16px', paddingRight: '12px' } }, m.n),
        el('td', { class: 'py-2 text-[11px] tabular-nums whitespace-nowrap', style: { paddingRight: '12px' }, title: w ? w.coldNights + ' night' + (w.coldNights === 1 ? '' : 's') + ' at or below ' + MCC_WX_COLD_F + '\u00b0 \u00b7 ' + w.warmDays + ' day' + (w.warmDays === 1 ? '' : 's') + ' at ' + MCC_WX_WARM_F + '\u00b0 or warmer' : '' }, ...(w ? ['Low ', el('span', { class: 'font-bold', 'data-mcc-temp': 'lo', style: { color: mccWxTempColor(w.lo) } }, deg(w.lo)), ' \u00b7 High ', el('span', { class: 'font-bold', 'data-mcc-temp': 'hi', style: { color: mccWxTempColor(w.hi) } }, deg(w.hi))] : ['—'])),
        el('td', { class: 'py-2 text-[11px] whitespace-nowrap', style: { paddingRight: '12px' } }, chip(F, PER[nowIdx][0] + ' on the calendar')),
        el('td', { class: 'py-2 text-[11px]', style: { paddingRight: '12px' } }, says),
        demandCell, changeCell,
        el('td', { class: 'py-2 text-[11px]', 'data-mcc-suggest': k, style: { paddingRight: '16px', minWidth: '240px' } }, B && B.any && B.rel != null ? mccSuggest(m.f[nowIdx], w, B, 'Bookings') : mccSuggest(m.f[nowIdx], w, T && T.any ? T : null, 'Leads'))); };
    // On a phone each market is a block instead of a table row (per Isaac, Dec 12 2026): the same cells, restacked.
    const phWx = (tr) => { const c = [...tr.children].map(td => [...td.childNodes]);
      return el('div', { 'data-mcc-wxrow': '1', style: { padding: '10px 14px', borderTop: '1px solid var(--border)' } },
        el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } }, el('span', { class: 'text-xs font-bold' }, ...c[0]), el('span', {}, ...c[2])),
        el('div', { class: 'text-[11px] tabular-nums', style: { marginTop: '4px', display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'center' } }, el('span', {}, ...c[1]), el('span', {}, ...c[3])),
        el('div', { class: 'text-[11px] tabular-nums', style: { marginTop: '4px', color: 'var(--text-muted)' } }, 'Bookings · ' + MCC_LEAD_DAYS + ' days ', ...c[4], ' ', ...c[5]),
        c[6].length ? el('div', { class: 'text-[11px]', style: { marginTop: '4px' } }, ...c[6]) : null); };
    return el('div', { class: 'card p-0 overflow-hidden', 'data-mcc-wx': '1' },
      el('div', { class: 'px-4 pt-4 pb-3 flex items-center gap-3 flex-wrap' }, el('h3', { class: 'text-sm font-bold' }, 'Weather and demand'),
        el('span', { class: 'flex-1' }),
        last ? el('span', { class: 'text-[10px] tabular-nums', style: subtle }, 'National Weather Service \u00b7 ' + last.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : null,
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, title: 'Pull the forecasts again', onclick: () => { mccWxLoad(named.map(m => m.n), true); mountApp(); } }, 'Refresh')),
      PH ? el('div', { 'data-mcc-wxlist': '1' }, ...named.map(m => phWx(rowOf(m)))) : el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs' },
        el('thead', {}, el('tr', {}, ...[['Market'], ['Next 7 days'], ['Template', 'The focus the calendar has for ' + PER[nowIdx][0]], ['Weather says', MCC_WX_RULES.map(r => r.label + ' \u2192 Pest + ' + bName(r.bundle) + ': ' + r.why).join('\n') + '\nNeither \u2192 Pest'], ['Bookings \u00b7 ' + MCC_LEAD_DAYS + ' days', 'FieldRoutes new sales (Office Staff, initial booked or done) sold in this market over the last ' + MCC_LEAD_DAYS + ' days, Click the number for where they came from.'], ['vs prior ' + MCC_LEAD_DAYS, 'Bookings in the last ' + MCC_LEAD_DAYS + ' days against the ' + MCC_LEAD_DAYS + ' days before. Blank when the earlier count is too small to compare.'], ['Suggestion']].map((h, i) =>
          el('th', { class: TH, title: h[1] || '', style: Object.assign(i === 0 ? { paddingLeft: '16px' } : { paddingLeft: '0' }, muted) }, h[0])))),
        el('tbody', {}, ...named.map(rowOf)))));
  })();

  return el('div', { class: 'flex flex-col gap-4', 'data-mcc-page': '1' }, ...(phParts || [head, grid]), libCard, builderCard, wxCard);
}
