// ┌─ src/integrations/marketing-calendar.js ───────────────────────────────────
// │ Marketing → Content Calendar (per Isaac, Dec 8 2026).
// │ What each market talks about through the year, with the promotion that runs on top of it.
// │ Three parts, all saved with the shared config (admin rule "contentCalendar", one entry per year):
// │   1. the calendar: a focus per market per period (Feb is split at the 15th);
// │   2. the promotions: one offer per period for Standard markets and one for Warm markets;
// │   3. the offers: a short library. An offer is a lead service plus what is free on the first service;
// │      the sentence, the price and the deadline write themselves, so a new offer is plug and play.
// │ A year with nothing saved shows the built-in calendar; nothing is stored until something is changed.
// └────────────────────────────────────────────────────────────────────────────
const MCC_PERIODS = [['Jan', 'Jan 1', 'Jan 31'], ['Feb 1-14', 'Feb 1', 'Feb 14'], ['Feb 15-28', 'Feb 15', 'Feb 28'], ['Mar', 'Mar 1', 'Mar 31'], ['Apr', 'Apr 1', 'Apr 30'], ['May', 'May 1', 'May 31'],
  ['Jun', 'Jun 1', 'Jun 30'], ['Jul', 'Jul 1', 'Jul 31'], ['Aug', 'Aug 1', 'Aug 31'], ['Sep', 'Sep 1', 'Sep 30'], ['Oct', 'Oct 1', 'Oct 31'], ['Nov', 'Nov 1', 'Nov 30'], ['Dec', 'Dec 1', 'Dec 31']];
// code, label, tint
const MCC_FOCUS = [['PR', 'Pest + Rodent', 'rgba(217,119,6,.18)'], ['PM', 'Pest + Mosquito', 'rgba(13,148,136,.18)'], ['P', 'Pest', 'rgba(22,163,74,.16)'], ['PT', 'Pest + Termite', 'rgba(124,58,237,.16)']];
const MCC_STD = ['PR', 'PR', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PR', 'PR'];
const MCC_WARM = ['PT', 'PT', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PT', 'PT'];
const _mccMk = (n, sat, warm) => ({ n, sat: sat || '', warm: !!warm, f: (warm ? MCC_WARM : MCC_STD).slice() });
// The starting calendar: Isaac's windows (Dec 8) — rodent Jan to mid-Feb and Nov–Dec, mosquito mid-Feb to April,
// general pest May–October; Destin and Fort Myers run termite where the others run rodent.
const MCC_DEFAULT = {
  price: 1, regular: 199,
  markets: [_mccMk('Salt Lake'), _mccMk('Charleston', 'Savannah'), _mccMk('Myrtle Beach', 'Wilmington'), _mccMk('Virginia Beach', 'Richmond'), _mccMk('Raleigh'), _mccMk('Atlanta'), _mccMk('Detroit'),
    _mccMk('Little Rock'), _mccMk('Joplin', 'Springfield & Joplin'), _mccMk('Destin', 'Panama City', true), _mccMk('Fort Myers', '', true)],
  offers: [
    { id: 'rodent-w', name: 'Winter Rodent Deal', lead: 'pest control', free: 'rodent treatment' },
    { id: 'termite-w', name: 'Winter Termite Deal', lead: 'pest control', free: 'termite inspection' },
    { id: 'mosquito', name: 'Spring Mosquito Deal', lead: 'pest control', free: 'mosquito treatment' },
    { id: 'pest', name: 'Summer Pest Deal', lead: 'pest control', free: '' },
    { id: 'rodent-h', name: 'Holiday Rodent Deal', lead: 'pest control', free: 'rodent treatment' },
    { id: 'termite-h', name: 'Holiday Termite Deal', lead: 'pest control', free: 'termite inspection' }],
  promo: {
    std: ['rodent-w', 'rodent-w', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'rodent-h', 'rodent-h'],
    warm: ['termite-w', 'termite-w', 'mosquito', 'mosquito', 'mosquito', 'pest', 'pest', 'pest', 'pest', 'pest', 'pest', 'termite-h', 'termite-h'] },
};
function _mccNorm(C) {
  const D = MCC_DEFAULT, N = MCC_PERIODS.length, codes = MCC_FOCUS.map(f => f[0]);
  const row = (a, dflt) => Array.from({ length: N }, (_, i) => { const v = Array.isArray(a) ? a[i] : undefined; return v == null ? dflt[i] : String(v); });
  const offers = (Array.isArray(C.offers) ? C.offers : D.offers).filter(o => o && o.id).map(o => { const r = { id: String(o.id), name: String(o.name || ''), lead: String(o.lead || ''), free: String(o.free || '') };
    if (Number(o.price) >= 0 && o.price !== '' && o.price != null) r.price = Number(o.price); return r; });
  const ids = new Set(offers.map(o => o.id)), pr = (a) => row(a, Array(N).fill('')).map(v => ids.has(v) ? v : '');
  return {
    price: Number(C.price) >= 0 && C.price != null ? Number(C.price) : D.price, regular: Number(C.regular) >= 0 && C.regular != null ? Number(C.regular) : D.regular,
    markets: (Array.isArray(C.markets) ? C.markets : D.markets).filter(m => m).map(m => ({ n: String(m.n || ''), sat: String(m.sat || ''), warm: !!m.warm,
      f: row(m.f, m.warm ? MCC_WARM : MCC_STD).map(v => v === '' || codes.includes(v) ? v : '') })),
    offers, promo: { std: pr(C.promo && C.promo.std), warm: pr(C.promo && C.promo.warm) },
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
  const price = o.price != null ? o.price : C.price, reg = Number(C.regular) || 0;
  return 'Get ' + o.lead.trim() + ' for ' + _mccUsd(price) + (reg > price ? ' (regularly ' + _mccUsd(reg) + ')' : '')
    + (String(o.free || '').trim() ? ' and get ' + _mccA(o.free) + ' added to your first service free' : '') + '.' + (ends ? ' Offer ends ' + ends + '.' : '');
}
// The same offer the other way round ("get rodent control for $1 and a pest treatment free"). Only when both halves
// are a service ("… control" / "… treatment"); the regular price is left off, since it belongs to the lead service.
function mccOfferFlip(C, o, ends) {
  const lead = String((o && o.lead) || '').trim(), free = String((o && o.free) || '').trim();
  if (!/ control$/i.test(lead) || !/ treatment$/i.test(free)) return '';
  const price = o.price != null ? o.price : C.price;
  return 'Get ' + free.replace(/ treatment$/i, ' control') + ' for ' + _mccUsd(price) + ' and get ' + _mccA(lead.replace(/ control$/i, ' treatment')) + ' added to your first service free.' + (ends ? ' Offer ends ' + ends + '.' : '');
}
// A promotions row as runs: consecutive periods on the same offer are one promotion, and it ends on the last day of
// its last period. [{ id, from, to }] with period indexes; periods with no offer are left out.
function mccRuns(row) {
  const out = []; let cur = null;
  (row || []).forEach((id, i) => { if (id && cur && cur.id === id) cur.to = i; else { cur = id ? { id, from: i, to: i } : null; if (cur) out.push(cur); } });
  return out;
}
// ── view ─────────────────────────────────────────────────────────────────────
function mktgCalendarView() {
  const year = Number(typeof _mktgYearSel === 'function' ? _mktgYearSel() : new Date().getFullYear());
  const canEdit = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const saved = mccCal(year), C = saved || _mccNorm(MCC_DEFAULT);
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const N = MCC_PERIODS.length, PER = Array.from({ length: N }, (_, i) => mccPeriod(i, year));
  // A change saves the whole year and redraws; focus goes back to the field Tab or the click landed on.
  const edit = (fn) => { const next = JSON.parse(JSON.stringify(C)); fn(next); mccSave(year, next);
    setTimeout(() => { const a = document.activeElement, id = a && a.dataset ? a.dataset.mcc : ''; mountApp(); if (id) { const t = document.querySelector('[data-mcc="' + id + '"]'); if (t) { t.focus(); try { t.select(); } catch (e) { /* not a text field */ } } } }, 0); };
  const BOX = { borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' };
  const txt = (id, val, onSet, w, ph, tip) => canEdit
    ? el('input', { type: 'text', value: val, 'data-mcc': id, placeholder: ph || '', title: tip || '', class: 'rounded-md border px-1.5 py-1 text-[11px]', style: Object.assign({ width: typeof w === 'number' ? w + 'px' : w }, BOX),
        onchange: (e) => onSet(e.target.value.trim()), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'text-[11px]' }, val || '—');
  const money = (id, val, onSet, tip, ph) => canEdit
    ? el('input', { type: 'text', inputmode: 'decimal', value: val, 'data-mcc': id, title: tip || '', placeholder: ph || '', class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums', style: Object.assign({ width: '70px' }, BOX),
        onchange: (e) => { const s = String(e.target.value).replace(/[^0-9.]/g, ''); onSet(s === '' ? null : Number(s)); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'text-[11px] tabular-nums font-semibold' }, val || '—');
  const tint = (node, bg) => { try { if (bg) node.style.setProperty('background', bg, 'important'); } catch (e) { /* plain select */ } return node; };
  // The market name stays put while the months scroll sideways.
  const PIN = { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' };
  const TH = 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold text-left whitespace-nowrap', TD = 'px-1 py-1';
  const offerOf = (id) => C.offers.find(o => o.id === id) || null;

  // ── 1. header: the price every offer uses ──
  const head = el('div', { class: 'card p-4 flex flex-col gap-3' },
    el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'text-base font-bold' }, 'Content Calendar · ' + year),
      el('span', { class: 'text-[11px] flex-1', style: muted }, canEdit ? 'Pick a focus for each market, then drop an offer onto the months it runs. Offers are built at the bottom of the page.' : ''),
      canEdit && saved ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, title: 'Puts ' + year + ' back to the built-in calendar, promotions and offers',
        onclick: () => { if (!window.confirm('Reset the ' + year + ' content calendar to the built-in one? Your markets, promotions and offers for ' + year + ' are replaced.')) return; mccSave(year, JSON.parse(JSON.stringify(_mccNorm(MCC_DEFAULT)))); mountApp(); } }, 'Reset') : null),
    el('div', { class: 'flex gap-x-6 gap-y-3 flex-wrap items-end' },
      el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Offer price'),
        money('price', _mccUsd(C.price), (v) => edit(n => { n.price = v == null ? 0 : v; }), 'What the first service costs on every offer, unless an offer has its own price')),
      el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Regular price'),
        money('regular', _mccUsd(C.regular), (v) => edit(n => { n.regular = v == null ? 0 : v; }), 'Shown as "regularly $…" beside the offer price. Set it to 0 to leave it out.')),
      el('div', { class: 'flex items-center gap-2 flex-wrap text-[10px]', style: muted }, ...MCC_FOCUS.map(f => el('span', { class: 'rounded-md px-2 py-1 font-semibold', style: { background: f[2], color: 'var(--text)' } }, f[1])))),
    saved ? null : el('div', { class: 'text-[11px]', style: subtle }, 'Nothing is saved for ' + year + ' yet: this is the built-in calendar.' + (canEdit ? ' Change anything and ' + year + ' gets its own copy.' : '')));

  // ── 2. the calendar and the promotions on one grid ──
  const focusCell = (m, j, i) => { const code = m.f[i], F = MCC_FOCUS.find(f => f[0] === code);
    if (!canEdit) return el('td', { class: TD }, el('div', { class: 'rounded-md px-1.5 py-1 text-[10px] font-semibold text-center whitespace-nowrap', style: { background: F ? F[2] : 'transparent' } }, F ? F[1] : '—'));
    return el('td', { class: TD }, tint(el('select', { 'data-mcc': 'f' + j + '_' + i, title: m.n + ' · ' + PER[i][0], class: 'rounded-md border text-[10px] font-semibold cursor-pointer w-full',
      style: { padding: '4px 2px', minWidth: '104px', borderColor: 'var(--border)', color: 'var(--text)' },
      onchange: (e) => edit(n => { n.markets[j].f[i] = e.target.value; }) },
      ...MCC_FOCUS.map(f => el('option', { value: f[0], selected: f[0] === code }, f[1])), el('option', { value: '', selected: !F }, '— none')), F ? F[2] : '')); };
  const marketRow = (m, j) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: TD, style: Object.assign({ paddingLeft: '10px' }, PIN) }, canEdit ? el('span', { class: 'inline-flex items-center gap-1' },
      txt('mn' + j, m.n, (v) => edit(n => { n.markets[j].n = v; }), 118, 'Market'),
      el('button', { class: 'text-[11px] px-1', style: subtle, title: 'Remove ' + (m.n || 'this market') + ' from the calendar', onclick: () => { if (window.confirm('Remove ' + (m.n || 'this market') + ' from the ' + year + ' calendar?')) edit(n => { n.markets.splice(j, 1); }); } }, '✕'))
      : el('span', { class: 'text-xs font-bold' }, m.n)),
    el('td', { class: TD }, txt('ms' + j, m.sat, (v) => edit(n => { n.markets[j].sat = v; }), 130, 'Satellites', 'Nearby areas that follow this market')),
    el('td', { class: TD }, canEdit ? el('select', { 'data-mcc': 'mw' + j, class: 'rounded-md border text-[10px] font-semibold cursor-pointer', style: Object.assign({ padding: '4px 2px', minWidth: '84px' }, BOX), title: 'Warm markets get the Warm promotions row. Switching also sets this market to that climate’s usual focus.',
      onchange: (e) => edit(n => { const w = e.target.value === 'warm'; n.markets[j].warm = w; n.markets[j].f = (w ? MCC_WARM : MCC_STD).slice(); }) },
      el('option', { value: 'std', selected: !m.warm }, 'Standard'), el('option', { value: 'warm', selected: m.warm }, 'Warm')) : el('span', { class: 'text-[11px]' }, m.warm ? 'Warm' : 'Standard')),
    ...m.f.map((_, i) => focusCell(m, j, i)));
  const promoRow = (key, label, tip) => { const row = C.promo[key];
    return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
      el('td', { class: TD + ' text-xs font-bold whitespace-nowrap', style: Object.assign({ paddingLeft: '10px' }, PIN), title: tip }, label), el('td', { colspan: 2 }),
      ...(canEdit ? row.map((id, i) => el('td', { class: TD }, el('select', { 'data-mcc': 'p' + key + i, title: label + ' · ' + PER[i][0], class: 'rounded-md border text-[10px] font-semibold cursor-pointer w-full',
          style: { padding: '4px 2px', minWidth: '104px', borderColor: 'var(--border)', background: id ? 'var(--card-2)' : 'var(--card)', color: id ? 'var(--text)' : 'var(--text-subtle)' },
          onchange: (e) => edit(n => { n.promo[key][i] = e.target.value; }) },
          el('option', { value: '', selected: !id }, '— no offer'), ...C.offers.map(o => el('option', { value: o.id, selected: o.id === id }, o.name || o.lead || 'Offer')))))
        // Read-only: one bar per promotion across the periods it runs.
        : (() => { const cells = []; let i = 0; const runs = mccRuns(row);
            while (i < N) { const r = runs.find(x => x.from === i); if (r) { const o = offerOf(r.id); cells.push(el('td', { class: TD, colspan: r.to - r.from + 1 }, el('div', { class: 'rounded-md px-2 py-1 text-[10px] font-semibold text-center', style: { background: 'var(--card-2)' } }, (o && o.name) || 'Offer'))); i = r.to + 1; } else { cells.push(el('td', { class: TD })); i++; } }
            return cells; })())); };
  const grid = el('div', { class: 'card p-0 overflow-hidden' },
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', 'data-mcc-grid': '1' },
      el('thead', {}, el('tr', {}, el('th', { class: TH, style: Object.assign({ paddingLeft: '10px' }, muted, PIN) }, 'Market'), el('th', { class: TH, style: muted }, 'Satellites'), el('th', { class: TH, style: muted }, 'Climate'),
        ...PER.map(p => el('th', { class: TH, style: muted }, p[0])))),
      el('tbody', {},
        ...C.markets.map(marketRow),
        canEdit ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2', colspan: 3 + N },
          el('button', { class: 'text-[11px] font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => edit(n => { n.markets.push(_mccMk('')); }) }, '+ Add a market'))) : null,
        el('tr', { class: 'border-t', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-black', colspan: 3 + N }, 'Promotions')),
        promoRow('std', 'Standard markets', 'The offer running in every market whose climate is Standard'),
        promoRow('warm', 'Warm markets', 'The offer running in every market whose climate is Warm')))));

  // ── 3. the promotions as they read, with their deadlines ──
  const copyBtn = (text) => el('button', { class: 'rounded-md border px-2 py-0.5 text-[10px] font-semibold shrink-0', style: { borderColor: 'var(--border-2)' }, title: 'Copy this offer',
    onclick: () => { try { navigator.clipboard.writeText(text).then(() => toast('Offer copied', 'success'), () => toast('Copy failed', 'error')); } catch (e) { toast('Copy failed', 'error'); } } }, 'Copy');
  const names = (warm) => C.markets.filter(m => !!m.warm === warm && m.n).map(m => m.n);
  const reads = (key, label, warm) => { const runs = mccRuns(C.promo[key]), who = names(warm);
    return el('div', { class: 'flex flex-col gap-2', style: { flex: '1 1 380px', minWidth: 0 } },
      el('div', {}, el('div', { class: 'text-xs font-bold' }, label), el('div', { class: 'text-[10px]', style: subtle }, who.length ? who.join(', ') : 'No markets with this climate')),
      runs.length ? null : el('div', { class: 'text-[11px]', style: muted }, 'No offers on the calendar yet.'),
      ...runs.map(r => { const o = offerOf(r.id), ends = PER[r.to][2], t = mccOfferText(C, o, ends), flip = mccOfferFlip(C, o, ends);
        return el('div', { class: 'rounded-lg border p-2.5 flex flex-col gap-1', style: { borderColor: 'var(--border)' } },
          el('div', { class: 'flex items-baseline gap-2 flex-wrap' }, el('span', { class: 'text-[11px] font-bold' }, (o && o.name) || 'Offer'),
            el('span', { class: 'text-[10px] tabular-nums', style: muted }, PER[r.from][1] + ' – ' + ends)),
          el('div', { class: 'flex items-start gap-2' }, el('div', { class: 'text-[12px] flex-1', style: { minWidth: 0 } }, t || 'This offer needs a lead service.'), t ? copyBtn(t) : null),
          flip ? el('div', { class: 'flex items-start gap-2' }, el('div', { class: 'text-[11px] flex-1', style: Object.assign({ minWidth: 0 }, muted) }, 'Or: ' + flip), copyBtn(flip)) : null); })); };
  const readCard = el('div', { class: 'card p-4 flex flex-col gap-3' },
    el('div', {}, el('h3', { class: 'text-sm font-bold' }, 'Promotions as they read'),
      el('div', { class: 'text-[11px]', style: muted }, 'Months in a row on the same offer are one promotion. Its deadline is the last day of its last month.')),
    el('div', { class: 'flex gap-x-6 flex-wrap', style: { rowGap: '16px' } }, reads('std', 'Standard markets', false), reads('warm', 'Warm markets', true)));

  // ── 4. the offers ──
  const usedBy = (id) => C.promo.std.concat(C.promo.warm).filter(x => x === id).length;
  const offerRow = (o, k) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: TD, style: { paddingLeft: '10px' } }, txt('on' + k, o.name, (v) => edit(n => { n.offers[k].name = v; }), 160, 'Deal name')),
    el('td', { class: TD }, txt('ol' + k, o.lead, (v) => edit(n => { n.offers[k].lead = v; }), 140, 'pest control', 'What they are buying, as it reads in the ad: "pest control"')),
    el('td', { class: TD }, txt('of' + k, o.free, (v) => edit(n => { n.offers[k].free = v; }), 150, 'nothing free', 'Added free on the first service: "rodent treatment". Leave empty for a price-only offer.')),
    el('td', { class: TD }, money('op' + k, o.price != null ? _mccUsd(o.price) : '', (v) => edit(n => { if (v == null) delete n.offers[k].price; else n.offers[k].price = v; }), 'Only if this offer has its own price. Empty = the offer price at the top (' + _mccUsd(C.price) + ').', _mccUsd(C.price))),
    el('td', { class: TD + ' text-[11px]', style: Object.assign({ minWidth: '260px' }, muted) }, mccOfferText(C, o, '') || 'Type a lead service.'),
    el('td', { class: TD + ' text-right whitespace-nowrap', style: { paddingRight: '10px' } }, el('span', { class: 'text-[10px] tabular-nums', style: subtle }, usedBy(o.id) ? 'on ' + usedBy(o.id) + ' slot' + (usedBy(o.id) === 1 ? '' : 's') : 'not on the calendar'),
      canEdit ? el('button', { class: 'text-[11px] px-1.5', style: subtle, title: 'Delete this offer', onclick: () => { const u = usedBy(o.id); if (!window.confirm('Delete "' + (o.name || 'this offer') + '"?' + (u ? ' It comes off the ' + u + ' calendar slot' + (u === 1 ? '' : 's') + ' it is on.' : ''))) return;
        edit(n => { n.offers.splice(k, 1); ['std', 'warm'].forEach(g => { n.promo[g] = n.promo[g].map(x => x === o.id ? '' : x); }); }); } }, '✕') : null));
  const offersCard = el('div', { class: 'card p-0 overflow-hidden' },
    el('div', { class: 'px-4 pt-4 pb-2' }, el('h3', { class: 'text-sm font-bold' }, 'Offers'),
      el('div', { class: 'text-[11px]', style: muted }, canEdit ? 'An offer is a lead service and what is free on the first service. Name it, then pick it on the Promotions rows above.' : '')),
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs' },
      el('thead', {}, el('tr', {}, ...[['Deal name', 1], ['Lead service'], ['Free on the first service'], ['Own price'], ['Reads as'], ['']].map((h, i) => el('th', { class: TH, style: Object.assign(i === 0 ? { paddingLeft: '10px' } : {}, muted) }, h[0])))),
      el('tbody', {}, ...C.offers.map(offerRow),
        canEdit ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2', colspan: 6 },
          el('button', { class: 'text-[11px] font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => edit(n => { n.offers.push({ id: 'o' + Date.now().toString(36), name: 'New offer', lead: 'pest control', free: '' }); }) }, '+ Add an offer'))) : null))));

  return el('div', { class: 'flex flex-col gap-4', 'data-mcc-page': '1' }, head, grid, readCard, offersCard);
}
