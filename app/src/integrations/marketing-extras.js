// ┌─ integrations/marketing-extras.js ─────────────────────────────────────────
// │ Marketing visuals added in the Nov 24 2026 sweep (per Isaac):
// │   mkxFunnelCard    leads → new sales → serviced → active today, per channel
// │   mkxHeatCard      calls / forms by weekday × hour (staffing view)
// │   mkxPaybackCard   months until a channel's customers pay back their CAC
// │   mkxOpenBrief     the morning brief (button on Marketing)
// │ Every number comes from what the page already computes: mklMonth() cells
// │ (leads, new sales, serviced, spend), the lead rows behind Traffic by hour,
// │ the LTV cohort model (marketing-ltv.js) and the Reporting filters. Nothing
// │ here is a new definition.
// └──────────────────────────────────────────────────────────────────────────
const _mkxMuted = { color: 'var(--text-muted)' };
function _mkxShown(k) {
  return !/^(Unspecified|Unmapped GHL source|No branch)$/.test(k)
    && (typeof mktgChannelShown !== 'function' || mktgChannelShown(k))
    && !(typeof mktgChannelHidden === 'function' && mktgChannelHidden(k));
}

// ── Funnel by channel ────────────────────────────────────────────────────────
// Leads (GoHighLevel, one per person per 30 days) → New sales (initial pending or serviced) → Serviced (initial
// completed) → Active today (serviced and not cancelled). Sales are counted by sold date in the period, leads by lead
// date, so a lead and its sale can sit in different months — the same caveat as the channel table.
function mkxFunnelCard(D, lbl) {
  if (!D || !D.ch) return null;
  const sales = D.sales || [];
  // Serviced is counted off the sale rows (initial completed) — the month cell's own `svc` is the leaderboard rule
  // (initial pending OR serviced), which is the New sales column.
  const act = new Map(), done = new Map();
  for (const r of sales) {
    if (!(!!r.initial_serviced_date || /^completed$/i.test(String(r.initial_status || '').trim()))) continue;
    const ch = typeof _mklSaleChannel === 'function' ? _mklSaleChannel(r) : '';
    done.set(ch, (done.get(ch) || 0) + 1);
    if (r.subscription_date_canceled || !/active/i.test(String(r.subscription_status || ''))) continue;
    act.set(ch, (act.get(ch) || 0) + 1);
  }
  const keys = Object.keys(D.ch).filter(k => _mkxShown(k) && ((D.ch[k].leads || 0) || (D.ch[k].s || 0))).sort((a, b) => (D.ch[b].leads || 0) - (D.ch[a].leads || 0) || (D.ch[b].s || 0) - (D.ch[a].s || 0));
  if (!keys.length) return null;
  const rowOf = (k) => ({ k, leads: D.ch[k].leads || 0, s: D.ch[k].s || 0, svc: done.get(k) || 0, act: act.get(k) || 0 });
  const rows = keys.map(rowOf);
  const tot = rows.reduce((t, r) => ({ k: 'All channels', leads: t.leads + r.leads, s: t.s + r.s, svc: t.svc + r.svc, act: t.act + r.act }), { k: 'All channels', leads: 0, s: 0, svc: 0, act: 0 });
  const COL = ['#5F6C5B', '#DF643A', '#8E9C8A', '#A9441F'];   // brand board: sage, orange, light sage, rust
  const STEPS = [['leads', 'Leads'], ['s', 'New sales'], ['svc', 'Serviced'], ['act', 'Active today']];
  const pct = (a, b) => b > 0 ? (a / b * 100).toFixed(a / b < 0.1 ? 1 : 0) + '%' : '—';
  const line = (r, strong) => {
    const base = Math.max(r.leads, r.s, 1);
    return el('tr', { class: 'border-t', style: strong ? { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } : { borderColor: 'var(--border)' } },
      el('td', { class: 'px-3 py-2 whitespace-nowrap ' + (strong ? 'font-black' : 'font-semibold') }, r.k),
      ...STEPS.map(([f, name], i) => {
        const v = r[f], prev = i ? r[STEPS[i - 1][0]] : null;
        return el('td', { class: 'px-3 py-2', style: { minWidth: '120px' }, title: name + ': ' + fmt.int(v) + (i ? ' · ' + pct(v, prev) + ' of ' + STEPS[i - 1][1].toLowerCase() : '') },
          el('div', { class: 'flex items-baseline gap-2' },
            el('span', { class: 'tabular-nums text-[12px] ' + (strong ? 'font-black' : 'font-semibold') }, fmt.int(v)),
            i ? el('span', { class: 'tabular-nums text-[10px]', style: _mkxMuted }, pct(v, prev)) : null),
          el('div', { style: { height: '6px', borderRadius: '999px', background: 'var(--card-2)', marginTop: '3px', overflow: 'hidden', border: strong ? '1px solid var(--border)' : '0' } },
            el('div', { style: { width: Math.min(100, v / base * 100) + '%', minWidth: v ? '2px' : '0', height: '100%', background: COL[i], borderRadius: '999px' } })));
      }),
      el('td', { class: 'px-3 py-2 tabular-nums text-[12px] font-bold whitespace-nowrap', title: 'Leads that became a new sale' }, pct(r.s, r.leads)));
  };
  const th = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-funnel' },
    el('div', { class: 'px-5 py-3' }, el('h3', { class: 'card-h' }, 'Funnel by channel · ' + lbl)),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel'), th('Leads', 'GoHighLevel leads in the period'), th('New sales', 'Sold in the period — initial pending or serviced'), th('Serviced', 'Of those, initial completed'), th('Active today', 'Serviced and not cancelled'), th('Lead → sale', 'New sales ÷ leads'))),
      el('tbody', {}, ...rows.map(r => line(r, false)), line(tot, true)))));
}

// ── Calls / forms by weekday × hour ──────────────────────────────────────────
// Same leads and the same Calls / Forms switch as Traffic by hour (state._mkdHourKind), in each office's local time.
function mkxHeatCard(D, lbl) {
  if (!D || typeof _mkdLeadsOf !== 'function' || typeof _mkdLocalHour !== 'function') return null;
  const kind = state._mkdHourKind === 'form' ? 'form' : 'call';
  const want = kind === 'call' ? ['call', 'ai'] : ['form'];
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const grid = DAYS.map(() => new Array(24).fill(0)); let n = 0;
  const fmtCache = new Map();
  const dowOf = (l) => {
    const tz = (typeof MKD_OFFICE_TZ !== 'undefined' && MKD_OFFICE_TZ[String(l.market || '').toUpperCase()]) || 'America/New_York';
    let f = fmtCache.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }); fmtCache.set(tz, f); }
    const dt = new Date((l.dUtc || l.d) + 'T' + l.t + ':00Z'); if (isNaN(dt)) return -1;
    return DAYS.indexOf(f.format(dt));
  };
  for (const l of _mkdLeadsOf(D, null, null)) {
    if (!want.includes(l.type) || !l.t) continue;
    const h = _mkdLocalHour(l); if (h == null) continue;
    const d = dowOf(l); if (d < 0) continue;
    grid[d][h]++; n++;
  }
  if (!n) return null;
  const max = Math.max(1, ...grid.map(r => Math.max(...r)));
  const lab = (h) => h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p';
  const rgb = kind === 'call' ? '223,100,58' : '95,108,91';
  const dayTot = grid.map(r => r.reduce((a, v) => a + v, 0));
  let peak = { v: 0, d: 0, h: 0 }; grid.forEach((r, d) => r.forEach((v, h) => { if (v > peak.v) peak = { v, d, h }; }));
  const cell = (v, d, h) => el('div', { title: DAYS[d] + ' ' + lab(h) + '–' + lab((h + 1) % 24) + ' · ' + fmt.int(v) + (kind === 'call' ? ' call' : ' form') + (v === 1 ? '' : 's'),
    style: { height: '20px', borderRadius: '4px', background: v ? 'rgba(' + rgb + ',' + (0.12 + 0.88 * v / max).toFixed(2) + ')' : 'var(--card-2)', color: v / max > 0.55 ? '#fff' : 'var(--text-muted)', fontSize: '9px', lineHeight: '20px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' } }, v && v / max >= 0.35 ? String(v) : '');
  const cols = '34px repeat(24, minmax(16px, 1fr)) 40px';
  return el('div', { class: 'card p-4', 'data-arrange-id': 'mkt-heat' },
    el('div', { class: 'flex items-baseline gap-3 flex-wrap mb-3' },
      el('h3', { class: 'card-h' }, (kind === 'call' ? 'Calls' : 'Forms') + ' by day and hour · ' + lbl),
      el('span', { class: 'text-[11px]', style: _mkxMuted }, 'Busiest: ' + DAYS[peak.d] + ' ' + lab(peak.h) + ' (' + fmt.int(peak.v) + ') · local time · follows the Calls / Forms switch above')),
    el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '560px', display: 'grid', gridTemplateColumns: cols, gap: '2px', alignItems: 'center' } },
      el('div', {}), ...Array.from({ length: 24 }, (_, h) => el('div', { class: 'text-center text-[9px] tabular-nums', style: { color: h % 3 === 0 ? 'var(--text-muted)' : 'transparent' } }, lab(h))), el('div', { class: 'text-right text-[9px] uppercase', style: _mkxMuted }, 'Total'),
      ...grid.flatMap((r, d) => [el('div', { class: 'text-[10px] font-semibold', style: _mkxMuted }, DAYS[d]), ...r.map((v, h) => cell(v, d, h)), el('div', { class: 'text-right text-[10px] font-bold tabular-nums' }, fmt.int(dayTot[d]))]))));
}

// ── Channel payback ──────────────────────────────────────────────────────────
// CAC = the channel's marketing spend ÷ its new sales (the Marketing CAC rule), year to date through the selected month. Payback =
// the first month where what one of that channel's customers has paid (the LTV cohort curve for that FieldRoutes
// source; gross margin applied when one is set) reaches the CAC. A channel with too few customers of its own rides
// the company curve scaled to its early months — the LTV model's rule, unchanged. Spend-only: wages are not in.
function mkxPaybackCard(ym) {
  if (typeof mklMonth !== 'function' || typeof ltvModel !== 'function') return null;
  const year = Number(String(ym).slice(0, 4)), last = Number(String(ym).slice(5, 7));
  if (!(year > 2000) || !(last >= 1)) return null;
  // By channel or by office (per Isaac, Nov 25 — payback against CAC "by channel and office").
  const by = state._mkxPayBy === 'br' ? 'br' : 'ch';
  const seg = el('div', { class: 'ml-auto inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...[['ch', 'By channel'], ['br', 'By office']].map(([k, l]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-semibold', style: by === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._mkxPayBy = k; mountApp(); } }, l)));
  const title = 'Payback and lifetime value · ' + (by === 'br' ? 'by office' : 'by channel') + ' · ' + year + ' to date';
  const head = el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, title), seg);
  if (!state._ltv) return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-payback' }, head,
    el('div', { class: 'px-5 pb-4 text-sm flex items-center gap-3 flex-wrap', style: _mkxMuted }, state._ltvMissing ? 'This needs the customer lifetime file, which has not been built yet. It adds up what every customer has paid, month by month since they started.' : 'Loading customer lifetimes…',
      state._ltvMissing && typeof _ltvKick === 'function' && typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role) ? el('button', { class: 'px-2.5 py-1 rounded-lg text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: (ev) => _ltvKick(ev.currentTarget) }, 'Build it now (1–2 min)') : null));
  const skip = (k) => /^(Unspecified|No branch|Unmapped GHL source)$/.test(k);
  const agg = {};
  for (let i = 1; i <= last; i++) {
    const M = mklMonth(year + '-' + String(i).padStart(2, '0')); if (!M || !M[by] || !M.hasSpend) continue;
    for (const k in M[by]) { if (skip(k) || (by === 'ch' && !_mkxShown(k))) continue; const c = M[by][k], t = agg[k] || (agg[k] = { spend: 0, svc: 0 }); t.spend += c.spend || 0; t.svc += c.svc || 0; }
  }
  const margin = typeof ltvMargin === 'function' ? ltvMargin() : null;
  const gidOf = (k) => by === 'br' ? (typeof _ltvOfficeGid === 'function' ? _ltvOfficeGid(k, 'office') : null) : 'source:' + k;
  const rows = Object.keys(agg).filter(k => agg[k].spend > 0 && agg[k].svc > 0).map(k => {
    const cac = agg[k].spend / agg[k].svc;
    const gid = gidOf(k), own = gid ? ltvModel(gid, { horizon: 36, margin }) : null;
    const M = own || ltvModel('seller:office', { horizon: 36, margin });
    return { k, cac, svc: agg[k].svc, spend: agg[k].spend, pb: M ? M.payback(cac) : null, ltv: M ? M.ltv : null, ret12: M ? M.ret12 : null, own: !!own, n: own ? own.nAll : 0, seen: M ? M.observedTo : 0 };
  }).sort((a, b) => (a.pb == null ? 999 : a.pb) - (b.pb == null ? 999 : b.pb) || a.cac - b.cac);
  if (!rows.length) return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-payback' }, head, el('div', { class: 'px-5 pb-4 text-sm', style: _mkxMuted }, 'Nothing has both spend and serviced new sales for ' + year + ' yet.'));
  const th = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const col = (m) => m == null ? '#DC2626' : m <= 6 ? '#5F6C5B' : m <= 12 ? '#65A30D' : m <= 18 ? '#A9441F' : '#DC2626';
  const tcn = (k) => by === 'br' && typeof _mktgTC === 'function' ? _mktgTC(k) : k;
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-payback' },
    head,
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th(by === 'br' ? 'Office' : 'Channel'), th('Payback', 'First month where what one customer has paid' + (margin ? ', at ' + Math.round(margin) + '% gross margin,' : '') + ' reaches the CAC'), th('CAC', 'Marketing spend ÷ serviced new sales, year to date. Marketing spend only: wages and incentives are not in this CAC.'), th('36-mo value', 'What one customer pays over 36 months' + (margin ? ', at ' + Math.round(margin) + '% gross margin' : ' (revenue, no margin set)')), th('Value ÷ CAC', '36-month value ÷ CAC'), th('Kept 12 mo', 'Share of customers still paying a year after they started'), th('New sales', 'Serviced new sales, year to date'), th('Lifetime from', 'Whose customers the lifetime is measured on'))),
      el('tbody', {}, ...rows.map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap' }, tcn(r.k)),
        el('td', { class: 'px-3 py-2', style: { minWidth: '200px' } }, el('div', { class: 'flex items-center gap-2' },
          el('div', { style: { flex: '1 1 auto', height: '8px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden' } },
            el('div', { style: { width: (r.pb == null ? 100 : Math.min(100, r.pb / 36 * 100)) + '%', height: '100%', background: col(r.pb), borderRadius: '999px', opacity: r.pb == null ? '.35' : '1' } })),
          el('span', { class: 'tabular-nums font-black text-[12px] whitespace-nowrap', style: { color: col(r.pb), minWidth: '64px' } }, r.pb == null ? '36+ mo' : r.pb + ' mo'))),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap' }, fmt.usd0(r.cac)),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap' }, r.ltv ? fmt.usd0(r.ltv) : '—'),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap font-bold' }, r.ltv ? (r.ltv / r.cac).toFixed(1) + 'x' : '—'),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap' }, r.ret12 != null ? Math.round(r.ret12 * 100) + '%' : '—'),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap' }, fmt.int(r.svc)),
        el('td', { class: 'px-3 py-2 text-[11px] whitespace-nowrap', style: _mkxMuted }, r.own ? 'Its own customers (' + fmt.int(r.n) + ')' + (r.seen < 36 ? ' · company curve after month ' + r.seen : '') : 'Office Staff average (too few of its own)')))))));
}

// ── Provider pulse ───────────────────────────────────────────────────────────
// "Should this provider get more budget?" at a glance (per Isaac, Nov 25: a provider runs out of budget before the
// month ends and emails for more). One row per lead provider: the monthly budget (typed in by the owner, saved for
// everyone in adminRules.provBudgets), what QuickBooks has booked against it so far and when it runs out at this
// pace, then what the money bought — leads, new sales, CAC, return — next to the provider's own last three closed
// months. Every number is the Marketing tab's own cell (mklMonth). The Suggestion column is a rule, written out in
// its tooltip, never a judgement call: it only speaks once there are 5 new sales or 30 leads to read.
//   Raise  = CAC at or under the month's all-provider CAC AND no more than 15% over its own 3-month CAC
//   Cut    = CAC at least 1.5x the all-provider CAC, or spend past two all-provider CACs with no sale
//   Hold   = anything else
// "Confirmed" = the share of the provider's new sales with a Pest AI lead behind them — the trust level of the row.
// Nov 25 (per Isaac): this table replaces "Funnel by channel" as Channel metrics — one row per source with the spend
// QuickBooks has for it, leads, bookings (new sales), serviced and the FieldRoutes revenue. On a range (YTD / full
// year) the budget and 3-month comparisons are left out: a budget is monthly.
function mkxProviderPulseCard(ym, DR, rangeLbl) {
  if (typeof mklMonth !== 'function') return null;
  const isRange = !!DR;
  const D = DR || mklMonth(ym); if (!D || !D.ch) return null;
  // The agency retainer is Organic's cost (per Isaac, Dec 14 2026: the agency runs SEO, the website and reviews on a
  // flat retainer, no percent of ad spend). On this table the QuickBooks lines marked Agency are shown as Organic's
  // spend and the Agency line is gone; the dollars and the table total are the same.
  const AG = typeof spqLabel === 'function' && typeof SPQ_TOOLS !== 'undefined' ? spqLabel(SPQ_TOOLS) : 'Agency', ORG = 'Organic';
  const fold = (ch) => { if (!ch || !ch[AG]) return ch || {}; const o = Object.assign({}, ch); o[ORG] = Object.assign({ spend: 0, leads: 0, s: 0, svc: 0, cv: 0 }, ch[ORG] || {}); o[ORG].spend = (o[ORG].spend || 0) + (ch[AG].spend || 0); delete o[AG]; return o; };
  const CH = fold(D.ch), folded = !!D.ch[AG];
  // Close rate by channel from Plaibook (per Isaac, Dec 14 2026: "pull in close rate across channels here from Plaibook
  // as a column"): sold \u00f7 qualified from Plaibook's lead-source table, already synced hourly for the Calls tab
  // (app_settings.plaibook_calls). Plaibook's source names are read as FieldRoutes sources by the Calls tab's own map
  // (mkcMerge); a name that map does not know is left out, not guessed. A range adds its months up.
  const PB = typeof _plaibookCallsStore === 'function' ? _plaibookCallsStore() : null;
  const pbBy = (() => { const out = new Map(); if (!PB || typeof mkcMerge !== 'function') return out;
    const FRL = mkcFrList(), picks = mkcCallMap(), y = ym.slice(0, 4), last = Number(ym.slice(5, 7)), months = isRange ? Array.from({ length: last }, (_, i) => y + '-' + String(i + 1).padStart(2, '0')) : [ym];
    for (const m of months) { const M = (PB.months || {})[m]; if (!M || !Array.isArray(M.funnel)) continue;
      for (const r of mkcMerge(M.funnel, ['leads', 'qualified', 'sold', 'revenue'], FRL, picks)) { if (r._un || r.name === 'Not a lead source') continue;
        const k = typeof frChannelOf === 'function' ? frChannelOf(r.name) : r.name, o = out.get(k) || { q: 0, s: 0 }; o.q += r.qualified || 0; o.s += r.sold || 0; out.set(k, o); } }
    return out; })();
  const closeCell = (pb) => el('div', { 'data-cm-close': pb && pb.q > 0 ? (pb.s / pb.q * 100).toFixed(1) : '', class: 'font-semibold', title: pb && pb.q > 0 ? fmt.int(pb.s) + ' sold of ' + fmt.int(pb.q) + ' qualified leads in Plaibook, on Plaibook\u2019s own source and sale attribution' : PB == null ? 'Loading Plaibook\u2026' : 'Plaibook has no qualified leads under this channel for the period' }, pb && pb.q > 0 ? (pb.s / pb.q * 100).toFixed(1) + '%' : '\u2014');
  const R = (typeof _adminRules === 'function' && _adminRules()) || {}, B = (R.provBudgets && typeof R.provBudgets === 'object') ? R.provBudgets : {};
  const owner = typeof isOwnerUser === 'function' && isOwnerUser();
  const today = new Date(), isOpen = !isRange && ym === _mklYm(today), dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate(), day = isOpen ? today.getDate() : dim;
  const prior = isRange ? [] : [1, 2, 3].map(n => mklMonth(_mklShift(ym, -n))).filter(Boolean);
  const keys = [...new Set([...Object.keys(CH), ...(isRange ? [] : Object.keys(B))])].filter(k => k !== AG && _mkxShown(k) && ((CH[k] && (CH[k].spend || CH[k].leads || CH[k].s)) || Number(B[k]) > 0));
  if (!keys.length) return null;
  const tot = keys.reduce((t, k) => { const c = CH[k] || {}; t.spend += c.spend || 0; t.s += c.s || 0; return t; }, { spend: 0, s: 0 });
  const allCac = tot.s > 0 && tot.spend > 0 ? tot.spend / tot.s : null;
  const salesOf = (k) => { if (D.ch[k] && Array.isArray(D.ch[k].sales)) return D.ch[k].sales; const out = []; for (const o in (D.x || {})) { const c = D.x[o][k]; if (c && c.sales) for (const s of c.sales) out.push(s); } return out; };
  const rows = keys.map(k => {
    const c = CH[k] || { spend: 0, leads: 0, s: 0, cv: 0 };
    const p = prior.reduce((t, M) => { const x = fold(M.ch)[k]; if (x) { t.spend += x.spend || 0; t.leads += x.leads || 0; t.s += x.s || 0; t.cv += x.cv || 0; } return t; }, { spend: 0, leads: 0, s: 0, cv: 0 });
    const budget0 = isRange ? null : (typeof mkbBudgetOf === 'function' ? mkbBudgetOf(ym, k) : (Number(B[k]) > 0 ? Number(B[k]) : null));
    const budget = !isRange && k === ORG && folded && typeof mkbBudgetOf === 'function' ? ((budget0 || 0) + (mkbBudgetOf(ym, AG) || 0)) || null : budget0;   // Organic's projected spend = the plan's fixed costs
    const cac = c.s > 0 && c.spend > 0 ? c.spend / c.s : null, cac3 = p.s > 0 && p.spend > 0 ? p.spend / p.s : null;
    const perDay = day > 0 ? c.spend / day : 0, runOut = budget && perDay > 0 ? Math.ceil(budget / perDay) : null;
    const sales = salesOf(k), linked = sales.filter(s => s._mklLead).length;
    const svcN = sales.filter(s => !!s.initial_serviced_date || String(s.initial_status || '').trim().toLowerCase() === 'completed').length;
    // The read (per Isaac, Nov 25): what the money spent so far SHOULD have bought, on the provider's own last three closed
    // months (mkbBaseline — the same record the budget's expectation uses), against what it has bought.
    const base = !isRange && typeof mkbBaseline === 'function' ? mkbBaseline(ym, k) : null;
    const expS = budget && base && base.cac ? budget / base.cac : null;
    const dueS = base && base.cac && c.spend ? c.spend / base.cac : null;
    const ratio = dueS && dueS >= 3 ? c.s / dueS : null;
    let verdict = null, why = '';
    if (isRange) why = '';
    else if (!D.hasSpend || !c.spend) why = 'No QuickBooks spend booked for this provider this month yet.';
    else if (!base || !base.cac) why = 'No spend with bookings in its last three closed months, so there is nothing to expect yet.';
    else if (ratio == null) why = 'The spend so far should have bought under 3 bookings — too little to read.';
    else { verdict = ratio >= 1.1 ? 'raise' : ratio >= 0.9 ? 'hold' : 'cut';
      why = fmt.int(c.s) + ' bookings against ' + fmt.int(Math.round(dueS)) + ' expected for ' + fmt.usd0(c.spend) + ' spent (' + Math.round(ratio * 100) + '%).' + (verdict === 'raise' ? ' More budget is buying at better than its usual cost.' : verdict === 'cut' ? ' More budget would buy at worse than its usual cost.' : ''); }
    return { k, c, p, budget, cac, cac3, runOut, linked, nSales: sales.length, svcN, verdict, why, expS, dueS,
      cpl: c.leads > 0 && c.spend > 0 ? c.spend / c.leads : null, close: c.leads > 0 ? c.s / c.leads : null, close3: p.leads > 0 ? p.s / p.leads : null, roas: c.spend > 0 ? c.cv / c.spend : null };
  }).sort((a, b) => { const ra = a.roas == null || !(a.c.cv > 0) ? -1 : a.roas, rb = b.roas == null || !(b.c.cv > 0) ? -1 : b.roas; return (rb - ra) || (b.c.spend - a.c.spend) || (b.c.leads - a.c.leads); });   // best ROAS first (per Isaac, Dec 10); channels with no spend or no revenue after, by spend
  const th = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (...kids) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap align-top' }, ...kids);
  const sub = (t, color) => el('div', { class: 'text-[10px]', style: { color: color || 'var(--text-subtle)', fontWeight: '400' } }, t);
  const V = { raise: ['Ahead of plan', 'rgba(95,108,91,.12)', '#5F6C5B'], hold: ['On plan', 'var(--card-2)', 'var(--text)'], cut: ['Behind plan', 'rgba(220,38,38,.12)', '#DC2626'] };
  const setBudget = (k, v) => { if (typeof mkbSetBudget === 'function') { mkbSetBudget(ym, k, v); mountApp(); return; } const next = Object.assign({}, B); const n = Number(String(v).replace(/[^0-9.]/g, '')); if (n > 0) next[k] = Math.round(n); else delete next[k]; _setAdminRule('provBudgets', next); try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ } mountApp(); };
  const dlt = (now, was, lowGood) => now == null || was == null || !was ? null : (() => { const d = now / was - 1; if (Math.abs(d) < 0.005) return null; const good = lowGood ? d < 0 : d > 0; return sub((d > 0 ? '↑ ' : '↓ ') + Math.abs(d * 100).toFixed(0) + '% vs its 3-mo', good ? '#5F6C5B' : '#DC2626'); })();
  // The pacer under the read (per Isaac, Nov 24 — a bar, not a sentence or a grid: the table was too big). Two thin
  // bars on one scale: spend and revenue. Solid = so far; the lighter run = where it lands at month end at this daily
  // pace (so far ÷ days gone × days in the month); the tick on the spend bar is the budget. Numbers are on hover.
  const pacer = (r) => {
    if (isRange || (!r.c.spend && !r.c.cv)) return null;
    const proj = (v) => isOpen && day > 0 ? v / day * dim : v;
    const sp = r.c.spend || 0, rv = r.c.cv || 0, pS = proj(sp), pR = proj(rv), max = Math.max(pS, pR, r.budget || 0, 1), overB = r.budget && pS > r.budget * 1.02;
    const W = 120, w = (v) => Math.max(0, Math.min(100, v / max * 100)) + '%';
    const bar = (lab, now, end, solid, light, tick) => el('div', { class: 'flex items-center gap-1.5' },
      el('span', { class: 'text-[9px] uppercase', style: { color: 'var(--text-subtle)', width: '24px', letterSpacing: '.04em' } }, lab),
      el('div', { style: { position: 'relative', width: W + 'px', height: '5px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden' } },
        el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: w(end), background: light } }),
        el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: w(now), background: solid } }),
        tick != null ? el('div', { style: { position: 'absolute', top: 0, bottom: 0, left: 'calc(' + w(tick) + ' - 1px)', width: '2px', background: 'var(--text)' } }) : null));
    const tip = 'Spend ' + (sp ? fmt.usd0(sp) : '\u2014') + (isOpen && sp ? ' so far \u2192 ' + fmt.usd0(pS) + ' projected' : '') + (r.budget ? ' (budget ' + fmt.usd0(r.budget) + ')' : '')
      + ' \u00b7 Revenue ' + fmt.usd0(rv) + (isOpen ? ' so far \u2192 ' + fmt.usd0(pR) + ' projected' : '') + (r.why ? ' \u00b7 ' + r.why : '');
    return el('div', { class: 'mt-1.5 flex flex-col gap-1', title: tip },
      bar('Spnd', sp, pS, overB ? '#DC2626' : '#5F6C5B', overB ? 'rgba(220,38,38,.3)' : 'rgba(95,108,91,.3)', r.budget || null),
      bar('Rev', rv, pR, '#5F6C5B', 'rgba(95,108,91,.3)', null));
  };
  const lbl = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  // Simpler table (per Isaac, Nov 30 — "can we make this any better and simpler"; CAC $ and CAC % by channel are the
  // numbers he wants a pulse on). Eight columns, one line of sub-text at most: Spend (with the share of budget used),
  // Leads, Bookings, Revenue, CAC $, CAC %, Read. Dropped from the grid: the Budget column (now the line under
  // Spend), Serviced, Return (it is CAC % upside down), Confirmed, the "vs its 3-mo" arrows and the two pacer bars.
  // A RIDD total closes the table, and the strip above it says how much of the month's QuickBooks marketing spend is
  // not on any channel yet — the one input these numbers wait on — with the way to the lines.
  const cacp = (c) => c.cv > 0 && c.spend > 0 ? c.spend / c.cv : null;
  const pctT = (v) => v == null ? '—' : (v * 100).toFixed(1) + '%';
  const thR = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const tdR = (...kids) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap align-top text-left', style: { borderLeft: '1px solid var(--border)' } }, ...kids);   // ruled cells, like the other tables on this card (per Isaac, Dec 1)
  const T = rows.reduce((t, r) => { t.spend += r.c.spend || 0; t.leads += r.c.leads || 0; t.s += r.c.s || 0; t.cv += r.c.cv || 0; t.budget += r.budget || 0; return t; }, { spend: 0, leads: 0, s: 0, cv: 0, budget: 0 });
  const A = !isRange && typeof spqAllocMonth === 'function' ? spqAllocMonth(ym) : null;
  const loose = A && A.unassigned > 0.5 ? A.unassigned : 0;
  // QuickBooks totals are for admins only (the Developer role must never see QuickBooks): no strip for anyone else.
  const admin = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const strip = isRange || !admin ? null : el('div', { class: 'px-5 py-2 text-[11px] flex items-center gap-2 flex-wrap', style: { borderTop: '1px solid var(--border)', color: loose ? '#A9441F' : 'var(--text-muted)', background: loose ? 'rgba(169,68,31,.08)' : undefined } },
    !A ? 'No QuickBooks spend loaded for ' + lbl + ' yet, so Spend, CAC $ and CAC % are blank.'
      : loose ? fmt.usd0(loose) + ' of ' + fmt.usd0(A.total) + ' QuickBooks marketing spend this month is not on a channel yet, so it is missing from every CAC here.'
      : 'All ' + fmt.usd0(A.total) + ' of QuickBooks marketing spend this month is placed.',
    A && admin ? el('button', { class: 'underline font-semibold', style: { color: 'var(--accent)' }, onclick: () => { state._spl = Object.assign(state._spl || {}, { year: ym.slice(0, 4), month: ym, grp: loose ? 'none' : '', label: '', q: '' }); state._mktSub = 'ledger'; mountApp(); } }, loose ? 'Assign it on the QuickBooks tab →' : 'QuickBooks tab →') : null);
  // The scoreboard (per Isaac, Dec 10 2026, from the mockups: "i like the roas target line on C, and then yes I like A.
  // just change cost per sale to cost per job and then its marketing spend / revenue"). Six columns: Channel (leads and
  // close % under the name), Spend (bar of the budget used), New revenue (sales under it), ROAS (a bar on a 0 to 4x scale
  // with the Media Plan's target drawn on it), Cost per job, Marketing spend ÷ revenue. Best ROAS first.
  const _tgt = (() => { try { const P = typeof mkpPlan === 'function' ? mkpPlan(Number(ym.slice(0, 4))) : null; return P && typeof mkpRoasOf === 'function' ? mkpRoasOf(P) : 2.5; } catch (e) { return 2.5; } })();
  const _roasCol = (x) => x == null ? null : x >= _tgt ? ['#5F6C5B', 'rgba(95,108,91,.22)'] : x >= _tgt * 0.8 ? ['#A9441F', 'rgba(169,68,31,.22)'] : ['#DC2626', 'rgba(220,38,38,.2)'];
  const roasBar = (x, strong) => { if (x == null) return el('div', { class: 'font-black' }, '—');
    const SC = Math.max(4, _tgt * 1.6), w = Math.max(0, Math.min(100, x / SC * 100)), tk = Math.min(100, _tgt / SC * 100), col = _roasCol(x);
    // The number sits in its own slot to the right of the bar, so it never lands on the target line.
    return el('div', { 'data-cm-roas': x.toFixed(2), class: 'flex items-center', title: x.toFixed(2) + 'x against the ' + _tgt.toFixed(2) + 'x target', style: { gap: '8px', minWidth: '210px' } },
      el('div', { style: { position: 'relative', height: '18px', flex: '1 1 auto', background: 'var(--card-2)', borderRadius: '6px' } },
        el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: w + '%', background: col[1], borderRadius: '6px' } }),
        el('div', { style: { position: 'absolute', top: '-3px', bottom: '-3px', left: 'calc(' + tk + '% - 1px)', width: '2px', background: 'var(--text)' } })),
      el('span', { class: strong ? 'font-black' : 'font-bold', style: { color: col[0], fontSize: '12px', width: '46px', textAlign: 'right', flex: '0 0 auto' } }, x.toFixed(2) + 'x')); };
  // Projected spend beside Actual spend (per Isaac, Dec 14 2026: "lets add a projected column instead of the bar that
  // says over. So Projected Spend, Actual Spend, New Revenue, ROAS, Cost Per Job, Marketing CAC %"). Projected = the
  // channel's budget for the month on the Media Plan (the figure the bar measured against); Actual turns red past it.
  const line = (k, c, budget, r, strong) => { const over = !!budget && (c.spend || 0) > budget * 1.005, cac = c.s > 0 && c.spend > 0 ? c.spend / c.s : null;
    return el('tr', { class: 'border-t', style: strong ? { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } : { borderColor: 'var(--border)' } },
      el('td', { class: 'px-3 py-2 whitespace-nowrap align-top ' + (strong ? 'font-black' : 'font-semibold') }, k),
      // Leads in a column of its own (per Isaac, Dec 15 2026: "make leads a column instead of a sub description under the
      // channel name"). Lead → Serviced and the cost of a lead, which sat beside it, are on the number's tooltip.
      tdR(el('div', { 'data-cm-leads': '1', class: 'font-semibold', title: c.leads > 0 ? (c.s / c.leads * 100).toFixed(0) + '% Lead → Serviced' + (c.spend > 0 ? ' · ' + fmt.usd0(c.spend / c.leads) + ' a lead' : '') : '' }, fmt.int(c.leads || 0))),
      isRange ? null : tdR(budget ? el('div', { 'data-cm-proj': '1', class: 'font-semibold' }, fmt.usd0(budget))
        : (!strong && owner ? el('button', { class: 'text-[10px] underline', style: { color: 'var(--accent)' }, onclick: () => { state._mktSub = 'plan'; mountApp(); } }, 'set on Media Plan') : el('div', { class: 'font-semibold' }, '—'))),
      tdR(el('div', { 'data-cm-actual': '1', class: 'font-semibold', style: over ? { color: '#DC2626' } : {} }, c.spend ? fmt.usd0(c.spend) : '—')),
      // New sales, New revenue, ACV and ROAS each in a column of their own, ROAS as a number with no bar (per Isaac, Dec 14 2026).
      tdR(el('div', { 'data-cm-sales': '1', class: 'font-semibold' }, fmt.int(c.s || 0))),
      tdR(el('div', { class: 'font-semibold' }, c.cv ? fmt.usd0(c.cv) : '—')),
      tdR(el('div', { 'data-cm-acv': '1', class: 'font-semibold' }, c.s > 0 && c.cv > 0 ? fmt.usd0(c.cv / c.s) : '—')),
      tdR(closeCell(strong ? rows.reduce((t, x) => { const pb = pbBy.get(x.k); if (pb) { t.q += pb.q; t.s += pb.s; } return t; }, { q: 0, s: 0 }) : pbBy.get(k))),
      tdR((() => { const x = c.spend > 0 && c.cv > 0 ? c.cv / c.spend : null, col = _roasCol(x); return el('div', { 'data-cm-roas': x == null ? '' : x.toFixed(2), class: strong ? 'font-black' : 'font-bold', title: x == null ? '' : x.toFixed(2) + 'x against the ' + _tgt.toFixed(2) + 'x target', style: col ? { color: col[0] } : {} }, x == null ? '—' : x.toFixed(2) + 'x'); })()),
      tdR(el('div', { class: 'font-black' }, cac != null ? fmt.usd0(cac) : '—')),
      tdR(el('div', { class: 'font-black' }, pctT(cacp(c))))); };
  // Agencies inside a channel (per Isaac, Dec 14 2026: ROR and Gravitate both run Facebook campaigns): one line each
  // under the channel, from the Pest AI tag. Spend is not split: QuickBooks holds the channel's spend as one figure.
  const agLines = (r) => { if (r.k !== 'Facebook') return [];   // per Isaac, Dec 14 2026: "we are only tagging agencies on facebook and facebook alone"; the source stays Facebook
      // the two agencies run Facebook campaigns; a stray tag on another channel's lead is not a line
    const ag = r.c.ag || {}, ks = Object.keys(ag).sort((a, b) => (ag[b].leads - ag[a].leads) || a.localeCompare(b)); if (!ks.length) return [];
    const tg = ks.reduce((t, g) => { t.leads += ag[g].leads; t.s += ag[g].s; t.cv += ag[g].cv; t.spend += ag[g].spend || 0; return t; }, { leads: 0, s: 0, cv: 0, spend: 0 });
    const rest = { leads: Math.max(0, (r.c.leads || 0) - tg.leads), s: Math.max(0, (r.c.s || 0) - tg.s), cv: Math.max(0, (r.c.cv || 0) - tg.cv), spend: tg.spend > 0 ? Math.max(0, (r.c.spend || 0) - tg.spend) : 0 };
    const d = () => tdR('\u2014'), sp = (a) => a.spend > 0.5 ? a.spend : 0;
    // Each agency line opens its own leads and booked sales (per Isaac, Dec 14 2026: "make those all drilldowns with
    // tables so i can see the leads associated to each agency"). g = the tag, or '' for the leads and sales with neither.
    const openAg = (name, g) => { if (typeof _mkdOpenLeads !== 'function' || typeof _mkdLeadsOf !== 'function') return;
      const leads = _mkdLeadsOf(D, null, r.k).filter(l => g ? l.tag === g : !ag[l.tag || '']), sales = _mkdSalesOf(D, null, r.k).filter(s => { const t = (s._mklLead && s._mklLead.tag) || ''; return g ? t === g : !ag[t]; });
      void sales; _mkdOpenLeads(r.k + ' \u00b7 ' + name + ' \u00b7 ' + (isRange ? rangeLbl : lbl), leads, { contact: true }); };   // straight to the leads (per Isaac, Dec 14 2026: "i just need leads so you can just immediately show it")
    const one = (name, a, tip, g) => el('tr', { 'data-cm-agency': name, class: 'cursor-pointer transition hover:brightness-95', title: 'Open the leads', onclick: () => openAg(name, g), style: { borderTop: '1px dotted var(--border)' } },
      el('td', { class: 'px-3 py-1.5 whitespace-nowrap align-top font-semibold', title: tip, style: { paddingLeft: '28px', color: 'var(--text-muted)' } }, name),
      tdR(el('div', { class: 'font-semibold', title: a.leads > 0 ? (a.s / a.leads * 100).toFixed(0) + '% Lead \u2192 Serviced' : '' }, fmt.int(a.leads))),
      isRange ? null : d(), sp(a) ? tdR(el('div', { 'data-cm-agspend': '1', class: 'font-semibold', title: 'Facebook\u2019s QuickBooks spend \u00d7 this agency\u2019s share of the month\u2019s Meta spend by ad account' }, fmt.usd0(a.spend))) : d(),
      tdR(el('div', { class: 'font-semibold' }, fmt.int(a.s))), tdR(el('div', { class: 'font-semibold' }, a.cv ? fmt.usd0(a.cv) : '\u2014')), tdR(el('div', { class: 'font-semibold' }, a.s > 0 && a.cv > 0 ? fmt.usd0(a.cv / a.s) : '\u2014')),
      d(), sp(a) && a.cv > 0 ? tdR((() => { const x = a.cv / a.spend, col = _roasCol(x); return el('div', { class: 'font-bold', style: col ? { color: col[0] } : {} }, x.toFixed(2) + 'x'); })()) : d(),
      sp(a) && a.s > 0 ? tdR(el('div', { class: 'font-bold' }, fmt.usd0(a.spend / a.s))) : d(), sp(a) && a.cv > 0 ? tdR(el('div', { class: 'font-bold' }, pctT(a.spend / a.cv))) : d());
    // Every sale of the channel with its agency, as a file (per Isaac, Dec 15 2026: he exported FieldRoutes' Facebook
    // report and asked for "the conversions tagged as ROR, the ones for gravitate, and ... any that arent tagged in pest
    // ai"). One row per sale behind the New sales figure: the agency is the tag on the Pest AI lead the sale links to
    // (same phone or email, the latest lead in the 180 days before the sale, the link the lines above count on); a sale
    // with no tagged lead says whether it has a Pest AI lead at all. IDs only, so it joins onto the FieldRoutes report
    // by customer ID.
    const salesCsv = (e) => { if (e) e.stopPropagation(); if (typeof _mkdSalesOf !== 'function') return;
      const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = _mkdSalesOf(D, null, r.k).slice().sort((x, y) => String(y.sold_date || '').localeCompare(String(x.sold_date || '')));
      const out = [['Customer ID', 'Subscription ID', 'Office', 'Sales rep', 'Sold', 'Contract value', 'Agency', 'Pest AI lead', 'Lead date', 'Lead source in Pest AI', 'Tag in Pest AI'].join(',')];
      for (const x of rows) { const L = x._mklLead || null, t = (L && L.tag) || '';
        out.push([x.customer_id, x.subscription_id, x.office_name, x.sold_by, String(x.sold_date || '').slice(0, 10), Number(x.subscription_contract_value) || 0, ag[t] ? t : 'No agency tag', L ? 'Yes' : 'No lead found', L ? L.d : '', L ? (L.label || '') : '', t].map(esc).join(',')); }
      const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })), a2 = el('a', { href: url, download: 'ridd-' + String(r.k).toLowerCase() + '-sales-by-agency-' + String(isRange ? rangeLbl : lbl).replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' });
      document.body.append(a2); a2.click(); a2.remove(); URL.revokeObjectURL(url); };
    const csvRow = el('tr', { 'data-cm-agcsv': '1', style: { borderTop: '1px dotted var(--border)' } }, el('td', { colspan: isRange ? 10 : 11, class: 'px-3 py-1.5', style: { paddingLeft: '28px' } },
      el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, title: 'Every ' + r.k + ' sale in ' + (isRange ? rangeLbl : lbl) + ' with its agency, by customer ID', onclick: salesCsv }, '\u2193 ' + r.k + ' sales by agency (CSV)')));
    return [...ks.map(g => one(g, ag[g], r.k + ' leads tagged ' + g + ' in Pest AI, and the ' + r.k + ' sales linked to one of those leads', g)),
      rest.leads || rest.s ? one('No agency tag', rest, r.k + ' leads with neither tag, and ' + r.k + ' sales not linked to a tagged lead', '') : null, csvRow].filter(Boolean); };
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-provpulse' },
    el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Channel metrics · ' + (isRange ? rangeLbl : lbl + (isOpen ? ' · day ' + day + ' of ' + dim : '')))),
    strip,
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse', minWidth: '1100px' } },
      el('thead', {}, el('tr', {}, th('Channel'), thR('Leads', 'Pest AI leads. Hover a number for Lead → Serviced (new sales ÷ all leads) and spend ÷ leads'), isRange ? null : thR('Projected spend', 'This channel’s budget for the month on the Media Plan'), thR('Actual spend', 'QuickBooks spend placed on this channel' + (isRange ? '' : '. Red = over the projected spend')),
        thR('New sales', 'Booked jobs: initial appointment scheduled or done, from FieldRoutes, by source (last touch)'),
        thR('New revenue', 'Contract value of the new sales, from FieldRoutes'), thR('Weighted ACV', 'New revenue \u00f7 new sales, one-time services included'), thR('Close rate', 'Plaibook: sold \u00f7 qualified leads for the channel, on Plaibook\u2019s own source and sale attribution'),
        thR('ROAS', 'New revenue \u00f7 spend. Green = at or above the Media Plan\u2019s ' + _tgt.toFixed(2) + 'x target, amber = within 20% of it, red = below'),
        thR('Cost per job', 'Marketing spend ÷ new sales'), thR('Marketing CAC %', 'Marketing spend ÷ new revenue'))),
      el('tbody', {}, ...rows.flatMap(r => [line(r.k, r.c, r.budget, r, false), ...agLines(r)]), line('RIDD · these channels', T, isRange ? null : T.budget || null, null, true)))));
}

// ── Morning brief ────────────────────────────────────────────────────────────
// Yesterday at a glance + anything that needs fixing. Opens from the button on Marketing; nothing is sent anywhere.
function mkxBriefData() {
  const now = new Date(), y = new Date(now); y.setDate(y.getDate() - 1);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const day = iso(y);
  const subs = (typeof reportingFilters === 'function' ? (reportingFilters().visible || []) : (state.reportingSubscriptions || []));
  const F = typeof reportingFilters === 'function' ? reportingFilters() : {};
  const isRen = (r) => typeof reportingSourceClass === 'function' && reportingSourceClass(reportingSourceOf(r)) === 'renewal';
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  const bump = (m, k, v) => m.set(k, (m.get(k) || 0) + (v == null ? 1 : v));
  const sold = { n: 0, cv: 0, by: new Map(), office: new Map() }, svc = { n: 0, arr: 0 }, cxl = { n: 0, arr: 0, office: new Map() };
  for (const r of subs) {
    if (String(r.sold_date || '').slice(0, 10) === day && !isRen(r)) { sold.n++; sold.cv += Number(r.subscription_contract_value) || 0; bump(sold.by, String(r.sold_by_type || 'Other')); bump(sold.office, String(r.office_name || '—')); }
    if (String(r.initial_serviced_date || '').slice(0, 10) === day && !isRen(r)) { svc.n++; svc.arr += Number(r.annual_recurring_value) || 0; }
    if (String(r.subscription_date_canceled || '').slice(0, 10) === day && (!F.isRealCancel || F.isRealCancel(r))) { cxl.n++; cxl.arr += Number(r.annual_recurring_value) || 0; bump(cxl.office, String(r.office_name || '—')); }
  }
  const AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null;
  const leads = { n: 0, by: new Map(), ok: !!AL };
  if (AL) for (const l of AL.leads) { if (l.d !== day) continue; if (!_mkxShown(l.prov)) continue; leads.n++; bump(leads.by, l.prov); }
  // Needs a look
  const issues = [];
  try {
    const m = new Map();
    for (const s of (state.allSales || [])) { if (s.rep_id || (s.queue_type || 'office') !== 'office' || !['serviced', 'below_minimums'].includes(s.audit_status) || s.payroll_processed_at) continue; const raw = String(s.crm_seller_name || '').trim(); bump(m, raw.includes(',') ? raw.split(',').map(t => t.trim()).reverse().join(' ') : (raw || 'No seller in FieldRoutes')); }
    if (m.size) issues.push('Payable sales under sellers with no app account: ' + top(m, 6).map(([n, c]) => n + ' (' + c + ')').join(', '));
  } catch (e) { /* skip */ }
  try {
    const G = state._ghl;
    if (G && G.opps && G.labels) {
      const since = iso(new Date(now.getFullYear(), now.getMonth(), 1)); const un = new Map();
      for (const o of G.opps) { if (!o || o[0] < since || o[1] == null || o[1] < 0) continue; const lab = G.labels[o[1]]; if (!lab) continue; if (typeof MKP_NOT_A_SOURCE !== 'undefined' && MKP_NOT_A_SOURCE.test(String(lab))) continue; const p = typeof ghlProviderOf === 'function' ? ghlProviderOf(lab) : lab; const set = typeof mkmChannelSet === 'function' ? mkmChannelSet() : null; if (p && p !== GHL_NOT_LEAD && set && !set.has(p)) bump(un, lab); }
      if (un.size) issues.push('GoHighLevel sources with no channel this month: ' + top(un, 5).map(([n, c]) => n + ' (' + c + ')').join(', '));
      if (G.at && Date.now() - Date.parse(G.at) > 3 * 3600000) issues.push('GoHighLevel leads last synced ' + new Date(G.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' — more than 3 hours ago');
    } else issues.push('GoHighLevel leads are not loaded');
  } catch (e) { /* skip */ }
  const asOf = typeof crmDataAsOfStr === 'function' ? crmDataAsOfStr(false) : '';
  return { day, dayLabel: y.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), sold, svc, cxl, leads, issues, asOf, top };
}
function mkxOpenBrief() {
  const B = mkxBriefData();
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const list = (m, n) => B.top(m, n).map(([k, c]) => k + ' ' + c).join(' · ');
  const net = B.svc.arr - B.cxl.arr;
  const lines = [
    ['New sales', fmt.int(B.sold.n) + ' · ' + fmt.usd0(B.sold.cv) + ' contracted', list(B.sold.by, 4) + (B.sold.office.size ? '  |  ' + list(B.sold.office, 3) : '')],
    ['Serviced (new ARR)', fmt.int(B.svc.n) + ' · ' + fmt.usd0(B.svc.arr), ''],
    ['Churned', fmt.int(B.cxl.n) + ' · ' + fmt.usd0(B.cxl.arr) + ' ARR', list(B.cxl.office, 3)],
    ['Net book change', (net < 0 ? '−' : '+') + fmt.usd0(Math.abs(net)), 'serviced − churned'],
    ['Leads', B.leads.ok ? fmt.int(B.leads.n) : 'not loaded', B.leads.ok ? list(B.leads.by, 5) : ''],
  ];
  const text = 'RIDD morning brief — ' + B.dayLabel + '\n' + lines.map(([a, b, c]) => a + ': ' + b + (c ? ' (' + c + ')' : '')).join('\n')
    + '\n' + (B.issues.length ? 'Needs a look:\n' + B.issues.map(x => '• ' + x).join('\n') : 'Nothing flagged.') + (B.asOf ? '\nData as of ' + B.asOf : '');
  const tile = ([a, b, c], i) => el('div', { style: { borderRadius: '10px', padding: '10px 12px', background: 'var(--card-2)' } },
    el('div', { class: 'text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, a),
    el('div', { class: 'text-lg font-black tabular-nums', style: { color: i === 3 ? (net < 0 ? '#DC2626' : '#5F6C5B') : i === 2 ? '#DC2626' : 'var(--text)' } }, b),
    c ? el('div', { class: 'text-[11px]', style: _mkxMuted }, c) : null);
  overlay.append(el('div', { class: 'card', style: { width: 'min(640px, 96vw)', maxHeight: '86vh', overflow: 'auto', margin: '8vh auto 0' }, onclick: (e) => e.stopPropagation() },
    el('div', { class: 'flex items-center gap-3 px-5 py-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1' }, el('h3', { class: 'card-h' }, 'Morning brief'), el('div', { class: 'text-[11px]', style: _mkxMuted }, 'Yesterday · ' + B.dayLabel + (B.asOf ? ' · data as of ' + B.asOf : ''))),
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: (e) => { try { navigator.clipboard.writeText(text); e.currentTarget.textContent = 'Copied'; } catch (err) { /* clipboard blocked */ } } }, 'Copy as text'),
      el('button', { class: 'text-2xl leading-none px-1', style: _mkxMuted, 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { class: 'p-4 grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' } }, ...lines.map(tile)),
    el('div', { class: 'px-5 pb-4' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, 'Needs a look'),
      B.issues.length ? el('ul', { class: 'text-[12px] flex flex-col gap-1' }, ...B.issues.map(x => el('li', { style: { color: '#A9441F' } }, '• ' + x))) : el('div', { class: 'text-[12px]', style: { color: '#5F6C5B' } }, 'Nothing flagged.'))));
  document.body.append(overlay);
}

// ── Office × channel (per Isaac, Nov 25): the CMO view — new revenue, spend and acquisition cost for every office by
// every channel on one table, one measure at a time. Offices across, channels down, a total row and column. Cells are
// the Marketing tab's own (mklMonth → x[office][channel]): revenue and sales from FieldRoutes by the account's office
// and last-touch source, leads from Pest AI, spend from QuickBooks as split to offices on Spend setup — so a cell's
// spend is only as exact as that channel's split rule. A cost or rate on a thin cell is noise, not a signal: CAC and
// return need 5 sales, close rate needs 10 leads; under that the cell is blank. Replaces Channels × offices.
function mkxOfficeChannelCard(ym, cur, rangeLbl) {
  if (typeof mklMonth !== 'function' || !cur) return null;
  const S = state._mkxOC || (state._mkxOC = { metric: 'cac', span: 'month' });
  const year = Number(ym.slice(0, 4)), mi = Number(ym.slice(5, 7)) - 1;
  const fixed = !!cur.range;   // the page's own picker is already on a range
  const D = fixed ? cur : S.span === 'ytd' && typeof mklRange === 'function' ? mklRange(year, mi, 0) : cur;
  if (!D || !D.ch || !D.br) return null;
  const skip = (k) => /^(Unspecified|No branch|Unmapped GHL source)$/.test(k);
  const has = (c) => c && ((c.spend || 0) || (c.leads || 0) || (c.s || 0));
  const offices = Object.keys(D.br).filter(k => !skip(k) && has(D.br[k])).sort((a, b) => (D.br[b].cv || 0) - (D.br[a].cv || 0) || a.localeCompare(b));
  const channels = Object.keys(D.ch).filter(k => !skip(k) && _mkxShown(k) && has(D.ch[k])).sort((a, b) => (D.ch[b].cv || 0) - (D.ch[a].cv || 0) || (D.ch[b].spend || 0) - (D.ch[a].spend || 0) || a.localeCompare(b));
  if (!offices.length || !channels.length) return null;
  const X = D.x || {}, zero = { spend: 0, leads: 0, s: 0, cv: 0 };
  const usd = (v) => v == null || !isFinite(v) ? null : fmt.usd0(v), int = (v) => v ? fmt.int(v) : null;
  const sp = (c) => D.hasSpend ? (c.spend || 0) : null;
  const linkedOf = (c) => c._linked != null ? c._linked : c.linked != null ? c.linked : (c.s || 0) - ((c.unlinked || []).length);
  // Totals carry the linked count summed from their cells (the month's own totals do not hold it by office or channel).
  const sumLinked = (pick) => { let t = 0; for (const o in (D.x || {})) for (const c in D.x[o]) if (pick(o, c)) t += linkedOf(D.x[o][c]); return t; };
  const withLinked = (cell, pick) => Object.assign({}, cell, { _linked: sumLinked(pick) });
  const M = {
    cv:    { t: 'New revenue', get: (c) => c.cv || null, f: usd, up: true, tip: 'Contract value of new sales (initial booked or serviced), by the account’s office and FieldRoutes source' },
    spend: { t: 'Spend', get: (c) => sp(c) || null, f: usd, up: null, tip: 'QuickBooks marketing spend, split to offices by each channel’s rule on the Spend tab' },
    // CAC both ways (per Isaac, Nov 30 — "the most important thing I need numbers on is CAC % and CAC $ by channel").
    cac:   { t: 'CAC $', get: (c) => sp(c) > 0 && (c.s || 0) >= 5 ? sp(c) / c.s : null, f: usd, up: false, tip: 'Spend ÷ new sales: dollars to win one sale. Blank under 5 sales.' },
    cacp:  { t: 'CAC %', get: (c) => sp(c) > 0 && (c.s || 0) >= 5 && (c.cv || 0) > 0 ? sp(c) / c.cv : null, f: (v) => v == null ? null : (v * 100).toFixed(1) + '%', up: false, tip: 'Spend ÷ new revenue: cents spent per dollar of new revenue. Blank under 5 sales.' },
    s:     { t: 'New sales', get: (c) => c.s || null, f: int, up: true, tip: 'New sales: initial booked or serviced' },
    leads: { t: 'Leads', get: (c) => c.leads || null, f: int, up: true, tip: 'Pest AI leads, by the lead’s office' },
    // Close rate counts only sales that trace back to a lead (as the old Channels × offices grid did): a channel like
    // Organic books sales that never were a Pest AI lead, and counting every sale read as 200%+.
    close: { t: 'Close rate', get: (c) => (c.leads || 0) >= 10 ? linkedOf(c) / c.leads : null, f: (v) => v == null ? null : (v * 100).toFixed(0) + '%', up: true, tip: 'New sales that came from a lead / leads. Blank under 10 leads.' },
    ret:   { t: 'Return', get: (c) => sp(c) > 0 && (c.s || 0) >= 5 ? (c.cv || 0) / sp(c) : null, f: (v) => v == null ? null : v.toFixed(1) + 'x', up: true, tip: 'New revenue ÷ spend. Blank under 5 sales.' } };
  { const order = ['cac', 'cacp', 'spend', 'cv', 's', 'leads', 'close', 'ret'], O = {}; for (const k of order) if (M[k]) O[k] = M[k]; for (const k in M) delete M[k]; Object.assign(M, O); }   // CAC first
  const m = M[S.metric] || M.cac;
  const cellOf = (o, c) => (X[o] && X[o][c]) || zero;
  const vals = channels.flatMap(c => offices.map(o => m.get(cellOf(o, c)))).filter(v => v != null && isFinite(v));
  const max = vals.length ? Math.max(...vals) : 0, all = m.get({ spend: D.spend, leads: D.leads, s: D.s, cv: D.cv, _linked: D.linked != null ? D.linked : D.s });
  // Shade: bigger = darker for the measures where more is the point; for CAC the colour says which side of the
  // company-wide figure a cell sits on (green = cheaper, red = dearer by 25% or more).
  const style = (v) => { if (v == null) return { color: 'var(--text-subtle)' };
    if (m.up === false) return all ? { color: v <= all * 0.75 ? '#5F6C5B' : v >= all * 1.25 ? '#DC2626' : 'var(--text)', fontWeight: v <= all * 0.75 || v >= all * 1.25 ? '800' : '500' } : {};
    if (m.up === null || !max) return {};
    const r = Math.min(1, v / max); return { background: 'rgba(95,108,91,' + (0.06 + 0.6 * r).toFixed(2) + ')', color: r > 0.55 ? '#fff' : 'var(--text)' }; };
  const lbl = fixed ? (rangeLbl || 'range') : S.span === 'ytd' ? 'Jan–' + new Date(year, mi, 1).toLocaleDateString('en-US', { month: 'short' }) + ' ' + year : new Date(year, mi, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const open = (title, o, c, base) => () => { if (typeof _mkdOpenCell === 'function' && typeof _mkdAgg === 'function') _mkdOpenCell(title, _mkdAgg(D, o, c, base), D); };
  const td = (v, title, onclick, strong, bandBg) => { const st = bandBg ? { background: bandBg } : style(v);
    return el('td', { class: 'px-2 py-1.5 text-right tabular-nums whitespace-nowrap' + (onclick && v != null ? ' cursor-pointer' : ''), title: title || '', onclick: v != null ? onclick : null,
      style: Object.assign({ borderLeft: '1px solid var(--border)', fontWeight: strong ? '800' : undefined }, st) }, m.f(v) || '—'); };
  const th = (t, right) => el('th', { class: 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const seg = (opts, cur2, set) => mkxPick(opts.map(([k, l]) => [k, l]), cur2, set);   // dropdowns, not button rows (per Isaac, Dec 1)
  const tcn = (o) => typeof _mktgTC === 'function' ? _mktgTC(o) : o;
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-tables' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('h3', { class: 'card-h' }, m.t + ' by office and channel · ' + lbl),
      el('span', { class: 'ml-auto' }),
      mkxTableSwitch('oc'),
      seg(Object.keys(M).map(k => [k, M[k].t, M[k].tip]), S.metric in M ? S.metric : 'cac', (k) => { S.metric = k; }),
      fixed ? null : seg([['month', 'Month'], ['ytd', 'Year to date']], S.span, (k) => { S.span = k; })),
    (S.metric === 'spend' || S.metric === 'cac' || S.metric === 'cacp' || S.metric === 'ret') && !D.hasSpend ? el('div', { class: 'px-5 pb-2 text-[11px]', style: { color: '#A9441F' } }, 'QuickBooks spend has not loaded, so there is nothing to show for this measure yet.') : null,
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel'), ...offices.map(o => th(tcn(o), true)), th('All offices', true))),
      el('tbody', {},
        ...channels.map(c => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1.5 font-semibold whitespace-nowrap', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, c),
          ...offices.map(o => { const cell = cellOf(o, c); return td(m.get(cell), c + ' · ' + tcn(o) + ' — click for the sales and leads', open(c + ' · ' + tcn(o), o, c, cell)); }),
          td(m.get(withLinked(D.ch[c], (o2, c2) => c2 === c)), c + ' · all offices', open(c + ' · all offices', null, c, D.ch[c]), true, 'var(--card-2)'))),
        el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-1.5 font-black', style: { position: 'sticky', left: 0, background: 'var(--card-2)', zIndex: 1 } }, 'All channels'),
          ...offices.map(o => td(m.get(withLinked(D.br[o], (o2) => o2 === o)), tcn(o) + ' · all channels', open(tcn(o) + ' · all channels', o, null, D.br[o]), true, 'var(--card-2)')),
          td(all, 'RIDD', null, true, 'var(--card-2)'))))));
}

// Channel metrics with its Month / Year-to-date switch (per Isaac, Nov 25 — plan vs actual in one place). Month is the
// provider pulse; Year to date is the media plan's progress when the year has a plan, otherwise the same table over
// the year so far (no budget to set it against).
function mkxPulseBlock(ym, cur, RNG, lead) {
  if (RNG) { const rc = mkxProviderPulseCard(ym, cur, RNG.label || 'range'); if (rc && lead) { try { rc.dataset.arrangeId = 'mkt-tables'; const h = rc.firstElementChild; h.classList.add('flex', 'items-center', 'gap-3', 'flex-wrap'); h.append(el('span', { class: 'ml-auto' }), ...lead); } catch (e) { /* no controls */ } } return rc; }
  const span = state._mkxPulseSpan === 'ytd' ? 'ytd' : 'month';
  const year = Number(ym.slice(0, 4)), mi = Number(ym.slice(5, 7)) - 1;
  let card = null;
  if (span === 'ytd') { try { card = typeof mkpProgressCard === 'function' ? mkpProgressCard(year) : null; } catch (e) { card = null; }
    if (!card && typeof mklRange === 'function') card = mkxProviderPulseCard(ym, mklRange(year, mi, 0), 'Jan\u2013' + new Date(year, mi, 1).toLocaleDateString('en-US', { month: 'short' }) + ' ' + year + ' (no plan for ' + year + ')'); }
  else card = mkxProviderPulseCard(ym);
  if (!card) return null;
  const seg = mkxPick([['month', 'Month'], ['ytd', 'Year to date']], span, (k) => { state._mkxPulseSpan = k; });
  try { const head = card.firstElementChild; if (head) { head.classList.remove('items-baseline'); head.classList.add('flex', 'items-center', 'gap-3', 'flex-wrap'); head.append(el('span', { class: 'ml-auto' }), ...(lead || []), seg); } if (lead) card.dataset.arrangeId = 'mkt-tables'; } catch (e) { /* no switch */ }
  return card;
}

// The switch between the Dashboard's two tables (per Isaac, Nov 25): the same card shows revenue, spend and cost by
// office and channel, or one measure by month across the year.
// Every option on the Dashboard's table card is a dropdown (per Isaac, Dec 1), built here.
function mkxPick(opts, cur, set, tip) {
  return el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', title: tip || '', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    onchange: (e) => { set(e.target.value); mountApp(); } }, ...opts.map(([k, l]) => el('option', { value: k, selected: cur === k }, l)));
}
// One dropdown picks the table (per Isaac, Dec 14 2026: "we need to simplify the dropdowns. Its a bit confusing and
// theres a bunch of options in there it gets convoluted"). It was two that overlapped: a table picker (All measures /
// By office & channel / By month / By rep) and a rows picker (channels / offices / months / reps). Now one list: the
// four row choices, then the two cross tables. Every table that was reachable still is.
function mkxTableSwitch(cur) {
  const by = ['br', 'month', 'rep'].includes(state._mkxSumBy) ? state._mkxSumBy : 'br';
  const val = cur === 'oc' ? 'oc' : cur === 'month' ? 'trend' : by;
  return mkxPick([['br', 'By office'], ['month', 'By month'], ['rep', 'By rep'], ['oc', 'Office × channel'], ['trend', 'Trend by month']], val, (k) => {
    if (k === 'oc') state._mkxTblView = 'oc';
    else if (k === 'trend') state._mkxTblView = 'month';
    else { state._mkxTblView = 'sum'; state._mkxSumBy = k; } }, 'Which table to show');
}

// ── All measures (per Isaac, Dec 1 — Channel metrics folded into the table card: "the bottom one IS a more holistic
// view by channel but then I could also see it by month or by rep too"). Every measure side by side, with a dropdown
// for what a row is. Rows = channels is the Channel metrics table itself (budget share, the read, plan vs actual on
// Year to date, the unassigned-spend line). Offices, months and reps get the same measures from the same cells
// (mklMonth); reps carry no spend or leads, so they show sales, revenue, wages, incentives and cost per job.
function mkxSummaryCard(ym, cur, RNG) {
  if (typeof mklMonth !== 'function' || !cur) return null;
  const by = ['br', 'month', 'rep'].includes(state._mkxSumBy) ? state._mkxSumBy : 'br';
  const viewSel = mkxTableSwitch('sum');
  let _sPhone = false; try { _sPhone = window.matchMedia('(max-width: 640px)').matches; } catch (e) { _sPhone = false; }
  // Desktop keeps the fuller Channel metrics table for channels; a phone gets the ranked list below for every kind of row.
  if (by === 'ch' && !_sPhone) { let card = null; try { card = mkxPulseBlock(ym, cur, RNG, [viewSel]); } catch (e) { card = null; } if (card) return card; }
  const year = Number(ym.slice(0, 4)), mi = Number(ym.slice(5, 7)) - 1, fixed = !!cur.range;
  const span = state._mkxPulseSpan === 'ytd' ? 'ytd' : 'month';   // one Month / Year to date choice for every row kind
  const D = fixed || by === 'month' ? cur : span === 'ytd' && typeof mklRange === 'function' ? mklRange(year, mi, 0) : cur;
  if (!D) return null;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const skip = (k) => /^(Unspecified|No branch|Unmapped GHL source|No rep)$/.test(k);
  const totOf = (X) => ({ spend: X.hasSpend ? (X.spend || 0) : 0, leads: X.leads || 0, s: X.s || 0, svc: X.svc || 0, cv: X.cv || 0, labor: X.labor || 0, wages: X.wages || 0, inc: X.incentives || 0 });
  const add = (t, c) => { for (const k of ['spend', 'leads', 's', 'svc', 'cv', 'labor', 'wages', 'inc', 'cx', 'my', 'rec', 'crS', 'crQ']) t[k] = (t[k] || 0) + (c[k] || 0); return t; };
  let rows = [], total = null, hasSpend = !!D.hasSpend;
  if (by === 'month') {
    const Ms = MON.map((_, i) => { const k = year + '-' + String(i + 1).padStart(2, '0'); let X = null; try { X = mklMonth(k); } catch (e) { X = null; } return { k, X }; });
    hasSpend = Ms.some(m => m.X && m.X.hasSpend);
    rows = Ms.map((m, i) => ({ n: MON[i], c: m.X ? totOf(m.X) : {}, future: m.k > ym, cur: m.k === ym }));
    total = rows.filter(r => !r.future).reduce((t, r) => add(t, r.c), {});
  } else {
    const src = by === 'br' ? D.br : by === 'rep' ? D.rep : D.ch;
    rows = Object.keys(src || {}).filter(k => !skip(k) && (by !== 'ch' || _mkxShown(k)) && ((src[k].spend || 0) || (src[k].leads || 0) || (src[k].s || 0)))
      .sort((a, b) => (src[b].cv || 0) - (src[a].cv || 0) || a.localeCompare(b)).map(k => ({ n: by === 'br' && typeof _mktgTC === 'function' ? _mktgTC(k) : k, c: src[k] }));
    // By rep (per Isaac, Dec 14 2026: "do close rate ... add attrition here, Multi Year %, Recurring Mix %"). From the
    // rep's own new sales in the period: cx = cancelled since, my = sold on a term over 12 months, rec = recurring
    // (annual recurring value above $0). Close rate is Plaibook's sold and qualified for the rep, month by month
    // (app_settings.close_rates_dept \u2192 months[ym].reps), added up over the period.
    if (by === 'rep') { const norm = (n) => String(n || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
      const ex = new Map(), at = (n) => { const k = norm(n); let o = ex.get(k); if (!o) { o = { cx: 0, my: 0, rec: 0, crS: 0, crQ: 0 }; ex.set(k, o); } return o; };
      for (const r of (D.sales || [])) { const nm = String(r.sold_by || '').trim() ? (typeof flipLastFirst === 'function' ? flipLastFirst(String(r.sold_by).trim()) : String(r.sold_by).trim()) : 'No rep', o = at(nm);
        if (r.subscription_date_canceled || /cancel/i.test(String(r.subscription_status || ''))) o.cx++;
        if ((Number(r.agreement_length) || 0) > 12) o.my++;
        if ((Number(r.annual_recurring_value) || 0) > 0) o.rec++; }
      const CR = typeof _closeRatesDeptStore === 'function' ? _closeRatesDeptStore() : null;
      const months = D.range ? Array.from({ length: mi + 1 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')) : [ym];
      for (const m of months) { const reps = CR && CR.months && CR.months[m] && CR.months[m].reps; if (!reps) continue; for (const k in reps) { const o = at(reps[k].name || k); o.crS += Number(reps[k].sold) || 0; o.crQ += Number(reps[k].qualified) || 0; } }
      rows = rows.map(r => ({ n: r.n, c: Object.assign({}, r.c, ex.get(norm(r.n)) || {}) })); }
    total = by === 'rep' ? rows.reduce((t, r) => add(t, r.c), {}) : totOf(D);
  }
  const usd = (v) => fmt.usd0(v), int = (v) => fmt.int(v), p1 = (v) => (v * 100).toFixed(1) + '%';
  const sp = (c) => hasSpend ? (c.spend || 0) : 0;
  const cols = by === 'rep'
    ? (typeof MKL_GRID_METRICS !== 'undefined' ? MKL_GRID_METRICS : []).filter(x => (x.in || '').split(' ').includes('rep') && x.k !== 'cac').map(x => [x.label, x.get, x.fmt, x.tip])
      // Cost per job is off the rep table (per Isaac, Dec 14 2026); Pay \u00f7 revenue and Share of revenue came off the same day.
      .concat([['Close rate', (c) => c.crQ > 0 ? c.crS / c.crQ : null, (v) => (v * 100).toFixed(1) + '%', 'Plaibook: sold \u00f7 qualified leads for the rep over the period'],
        ['Attrition', (c) => c.s > 0 ? (c.cx || 0) / c.s : null, (v) => (v * 100).toFixed(1) + '%', 'Of the rep\u2019s new sales in the period, the share cancelled since'],
        ['Multi year %', (c) => c.s > 0 ? (c.my || 0) / c.s : null, (v) => (v * 100).toFixed(1) + '%', 'Share of the rep\u2019s new sales on a term longer than 12 months'],
        ['Recurring mix %', (c) => c.s > 0 ? (c.rec || 0) / c.s : null, (v) => (v * 100).toFixed(1) + '%', 'Share of the rep\u2019s new sales that are recurring (not one-time)']])
    : [['Spend', (c) => sp(c) || null, usd, 'QuickBooks marketing spend'], ['New revenue', (c) => c.cv || null, usd, 'Contract value of the bookings'], ['ROAS', (c) => sp(c) > 0 && c.cv > 0 ? c.cv / sp(c) : null, (v) => v.toFixed(2) + 'x', 'New revenue \u00f7 spend'],
       ['Leads', (c) => c.leads || null, int, 'Pest AI leads'], ['Bookings', (c) => c.s || null, int, 'New sales with the initial appointment scheduled or done'],
       ['CAC $', (c) => sp(c) > 0 && c.s > 0 ? sp(c) / c.s : null, usd, 'Spend \u00f7 bookings'],
       ['CAC %', (c) => sp(c) > 0 && c.cv > 0 ? sp(c) / c.cv : null, p1, 'Spend \u00f7 new revenue'], ['Lead → Serviced', (c) => c.leads > 0 ? (c.s || 0) / c.leads : null, p1, 'Bookings \u00f7 leads']];
  const th = (t, right, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const val = (col, c) => { let v = null; try { v = col[1](c); } catch (e) { v = null; } return v == null || !isFinite(v) || v === 0 ? '\u2014' : col[2](v); };
  const td = (t, strong, soft) => el('td', { class: 'px-3 py-1.5 text-left tabular-nums whitespace-nowrap', style: { borderLeft: '1px solid var(--border)', fontFamily: 'ui-monospace, monospace', fontWeight: strong ? '800' : undefined, color: t === '\u2014' || soft ? 'var(--text-subtle)' : undefined } }, t);
  const what = by === 'br' ? 'office' : by === 'rep' ? 'rep' : by === 'month' ? 'month' : 'channel';
  // ── Phones: one measure at a time, ranked (per Isaac, Dec 12 2026, from the "Channel metrics on a phone" mockups:
  // "i like channel metrics option B just include CAC $ AND CAC % just with a / inbetween"). The table has eight
  // measures and slid sideways. Here a row of chips picks the measure; the rows are listed best first with a bar
  // (lowest first for a cost; months stay in calendar order); a tap on a row opens its other measures. Same cells and
  // the same arithmetic as the table: nothing is computed differently.
  const phoneList = () => {
    const numOf = (col, c) => { let v = null; try { v = col[1](c); } catch (e) { v = null; } return v == null || !isFinite(v) || v === 0 ? null : v; };
    const M = [];
    const cacD = cols.find(c => c[0] === 'CAC $'), cacP = cols.find(c => c[0] === 'CAC %');
    for (const c of cols) {
      if (c === cacP && cacD) continue;
      if (c === cacD && cacP) M.push({ label: 'CAC $ / CAC %', num: (x) => numOf(cacD, x), text: (x) => val(cacD, x) + ' / ' + val(cacP, x), low: true });
      else M.push({ label: c[0], num: (x) => numOf(c, x), text: (x) => val(c, x), low: /^CAC|cost per job|CPL/i.test(c[0]) });
    }
    if (!M.length) return null;
    const pick = M.find(m => m.label === state._mkxPhM) || (hasSpend && M.find(m => m.label === 'ROAS')) || M.find(m => m.label === 'New revenue') || M[0];
    const live = rows.filter(r => !r.future);
    const list = by === 'month' ? live : live.slice().sort((a, b) => { const x = pick.num(a.c), y = pick.num(b.c); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return pick.low ? x - y : y - x; });
    const max = Math.max(0, ...list.map(r => pick.num(r.c) || 0));
    const MONO = { fontFamily: 'ui-monospace, monospace' };
    // The measure is a dropdown (per Isaac, Dec 14 2026: "with the spend, new revenue, roas, leads, bookings buttons,
    // lets turn that into a dropdown"). It was a row of chips that wrapped onto two or three lines.
    const chips = el('div', { 'data-mkx-chips': '1', style: { padding: '0 14px 10px' } }, el('select', { 'data-mkx-measure': '1', 'aria-label': 'Measure', class: 'rounded-lg border font-bold cursor-pointer',
      style: { width: '100%', minHeight: '44px', padding: '0 12px', fontSize: '14px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { state._mkxPhM = e.target.value; mountApp(); } }, ...M.map(m => el('option', { value: m.label, selected: m === pick }, m.label))));
    const row = (r, i) => { const v = pick.num(r.c), open = state._mkxPhOpen === r.n, others = M.filter(m => m !== pick);
      return el('div', { 'data-mkx-row': r.n, style: { borderTop: '1px solid var(--border)' } },
        el('button', { type: 'button', style: { display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', background: 'transparent', border: '0', cursor: 'pointer' }, onclick: () => { state._mkxPhOpen = open ? null : r.n; mountApp(); } },
          el('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px' } },
            by === 'month' ? null : el('span', { class: 'tabular-nums', style: Object.assign({ width: '16px', fontSize: '11px', color: 'var(--text-subtle)' }, MONO) }, String(i + 1)),
            el('span', { style: { flex: '1 1 0', minWidth: '0', fontSize: '13px', fontWeight: '700', color: r.cur ? 'var(--accent)' : 'var(--text)', overflowWrap: 'anywhere' } }, r.n),
            el('span', { class: 'tabular-nums whitespace-nowrap', style: Object.assign({ fontSize: '14px', fontWeight: '700', color: v == null ? 'var(--text-subtle)' : 'var(--text)' }, MONO) }, pick.text(r.c)),
            el('span', { 'aria-hidden': 'true', style: { fontSize: '10px', color: 'var(--text-subtle)' } }, open ? '▴' : '▾')),
          el('div', { style: { height: '8px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden', margin: '6px 0 0 ' + (by === 'month' ? '0' : '24px') } }, el('div', { style: { width: (v != null && max > 0 ? Math.max(2, Math.round(v / max * 100)) : 0) + '%', height: '100%', borderRadius: '999px', background: 'var(--text)' } }))),
        open ? el('div', { 'data-mkx-open': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 12px', margin: '0 14px 12px ' + (by === 'month' ? '14px' : '38px'), padding: '10px 12px', background: 'var(--card-2)', borderRadius: 'var(--r-ctl)' } },
          ...others.map(m => el('div', { style: { minWidth: '0' } }, el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, m.label), el('div', { class: 'tabular-nums', style: Object.assign({ fontSize: '12px', fontWeight: '600' }, MONO) }, m.text(r.c))))) : null); };
    return el('div', { 'data-mkx-phone': by, style: { borderTop: '1px solid var(--border)', paddingTop: '10px' } }, chips,
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)', padding: '0 14px 8px' } }, pick.label + (by === 'month' ? '' : pick.low ? ' · lowest first' : ' · highest first')),
      ...list.map(row),
      el('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px', padding: '11px 14px', borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
        el('span', { style: { flex: '1 1 0', fontSize: '13px', fontWeight: '800' } }, by === 'month' ? 'Year to date' : 'RIDD'),
        el('span', { class: 'tabular-nums whitespace-nowrap', style: Object.assign({ fontSize: '14px', fontWeight: '800' }, MONO) }, pick.text(total || {}))));
  };
  const lbl = by === 'month' ? String(year) : fixed ? ((RNG && RNG.label) || 'range') : span === 'ytd' ? 'Jan\u2013' + MON[mi] + ' ' + year : new Date(year, mi, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-tables' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('h3', { class: 'card-h' }, what.charAt(0).toUpperCase() + what.slice(1) + ' metrics \u00b7 ' + lbl), el('span', { class: 'ml-auto' }), viewSel,
      by === 'month' || fixed ? null : mkxPick([['month', 'Month'], ['ytd', 'Year to date']], span, (k) => { state._mkxPulseSpan = k; })),
    by !== 'rep' && !hasSpend ? el('div', { class: 'px-5 pb-2 text-[11px]', style: { color: '#A9441F' } }, 'QuickBooks spend has not loaded, so Spend, CAC $ and CAC % are blank.') : null,
    rows.length && _sPhone ? phoneList() :
    rows.length ? el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th(what[0].toUpperCase() + what.slice(1)), ...cols.map(c => th(c[0], false, c[3])))),   // everything left-justified on All measures (per Isaac, Dec 1)
      el('tbody', {},
        ...rows.map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1.5 font-semibold whitespace-nowrap', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1, color: r.cur ? 'var(--accent)' : r.future ? 'var(--text-subtle)' : undefined } }, r.n),
          ...cols.map(c => td(r.future ? '\u2014' : val(c, r.c), false, r.future)))),
        el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-1.5 font-black', style: { position: 'sticky', left: 0, background: 'var(--card-2)', zIndex: 1 } }, by === 'month' ? 'Year to date' : 'RIDD'),
          ...cols.map(c => td(val(c, total || {}), true))))))
      : el('div', { class: 'px-5 py-4 text-sm text-center', style: { color: 'var(--text-muted)', borderTop: '1px solid var(--border)' } }, 'Nothing to show for ' + lbl + ' yet.'));
}

// ── Gravitate vs ROR: the Meta test (per Isaac, Dec 23 2026: "i want to run a fair test between now and march and
// honestly best performance wins"). Jan 1 – Mar 31 2027, both agencies on Facebook, judged on cost per booked sale.
// Per agency, per month:
//   ad spend  Meta's own spend by ad account (the same feed and account map as MKL_FB_AGENCY_ACCOUNTS: ROR's account, and
//             the RIDD account Gravitate runs), any campaign named for recruiting or hiring left out. Platform spend, not
//             QuickBooks, so both agencies are measured the same way and the month reads before the books close.
//   fee       the agency's line in the Media Plan's fixed costs for that month (Gravitate's retainer). ROR's fee is not
//             counted: ROR/Incline is paid the same whether or not it runs Facebook ("ROR is willing to take over all
//             facebook at no extra cost"), so none of it is a cost of this test.
//   leads, bookings, new revenue  the agency's own source ("Gravitate | Office", "ROR | Office") plus, while the old
//             Facebook source is still in use, Facebook leads and sales carrying the agency's Pest AI tag (mklMonth).
//             Bookings = new sales (scheduled or done), the same count as every other channel row.
// The leader is marked only once both agencies have 5 bookings in the period; fewer is too little to call.
const MKX_META_TEST = { from: '2027-01', to: '2027-03', base: '2026-12', min: 5, agencies: [
  { g: 'Gravitate', ch: /^gravitate\b/i, fee: /gravitate/i },
  { g: 'ROR', ch: /^ror\b/i, fee: null }] };
function _mkxMetaAgencyMonth(ym, A) {
  const t = { spend: 0, ig: 0, fee: 0, feeName: '', leads: 0, s: 0, cv: 0, metaLeads: 0, unk: 0, unkCamps: [], mis: [], leadRows: [], saleRows: [], camps: [] };
  let D = null; try { D = typeof mklMonth === 'function' ? mklMonth(ym) : null; } catch (e) { D = null; }
  if (D && D.ch) for (const k in D.ch) { const c = D.ch[k];
    if (A.ch.test(k)) { t.leads += c.leads || 0; t.s += c.s || 0; t.cv += c.cv || 0; }
    else if (k === 'Facebook' && c.ag) for (const tg in c.ag) if (A.ch.test(tg)) { t.leads += c.ag[tg].leads || 0; t.s += c.ag[tg].s || 0; t.cv += c.ag[tg].cv || 0; } }
  // The rows behind the counts (per Isaac, Dec 28 2026: "let me be able to click in and see the opportunties, leads, or
  // bookings producing the numbers"): the same cells mklMonth counted, by office and channel. The agency's own channel
  // gives all its leads and sales; Facebook gives only those whose Pest AI lead carries the agency's tag.
  if (D && D.x) for (const o in D.x) for (const k in D.x[o]) { const c = D.x[o][k];
    if (A.ch.test(k)) { for (const l of (c.leadRows || [])) t.leadRows.push(l); for (const r of (c.sales || [])) t.saleRows.push(r); }
    else if (k === 'Facebook') { for (const l of (c.leadRows || [])) if (A.ch.test(String(l.tag || ''))) t.leadRows.push(l);
      for (const r of (c.sales || [])) if (r._mklLead && A.ch.test(String(r._mklLead.tag || ''))) t.saleRows.push(r); } }
  const y = Number(ym.slice(0, 4)), mi = Number(ym.slice(5, 7)) - 1;
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
  const S = (state._adSpend || {})[y], accts = (typeof MKL_FB_AGENCY_ACCOUNTS !== 'undefined' && MKL_FB_AGENCY_ACCOUNTS[A.g]) || [];
  t.hasAds = !!(S && Array.isArray(S.rows));
  // Who a Meta campaign belongs to (per Isaac, Dec 23 2026, so a ROR campaign launched in the RIDD account is never
  // counted as Gravitate's): a campaign named "GRAVITATE ..." is Gravitate's in any account; otherwise ROR's own account
  // is ROR. Any other campaign in an agency account is no one's: it shows as unassigned spend, by name, not guessed.
  const allAcc = typeof MKL_FB_AGENCY_ACCOUNTS !== 'undefined' ? [].concat(...Object.values(MKL_FB_AGENCY_ACCOUNTS)).map(String) : [];
  const rorAcc = ((typeof MKL_FB_AGENCY_ACCOUNTS !== 'undefined' && MKL_FB_AGENCY_ACCOUNTS.ROR) || []).map(String);
  const ownerOf = (r) => { const camp = String(r.campaign || ''); if (/^\s*gravitate\b/i.test(camp)) return 'Gravitate'; if (rorAcc.includes(String(r.acct))) return 'ROR'; return allAcc.includes(String(r.acct)) ? '' : null; };
  void accts;
  for (const r of ((S && S.rows) || [])) { if (r.platform !== 'facebook' || String(r.ym) !== ym) continue;
    const camp = String(r.campaign || ''); if (/recruit|hiring|career|\bjobs?\b/i.test(camp)) continue;
    const own = ownerOf(r), v = Number(r.spend) || 0;
    if (own === '') { if (A.g === 'Gravitate' && v > 0) { t.unk += v; t.unkCamps.push(camp + ' (' + fmt.usd0(v) + ')'); } continue; }   // listed once, under the first agency
    if (own !== A.g) continue;
    t.spend += v; t.metaLeads += Number(r.leads) || 0; if (/instant.?form|lead.?form/i.test(camp)) t.ig += v; t.camps.push({ ym, camp, spend: v, leads: Number(r.leads) || 0 }); }
  // Source check (per Isaac, Dec 23 2026: "misattributed accounts from one source when it should be another will effect
  // this"). Every booking in the month whose FieldRoutes source and matching Pest AI lead (mklMonth's link: same phone or
  // email, latest lead in the 180 days before the sale) disagree about this agency. Listed under the agency the Pest AI
  // lead names, or, when there is no such lead, the agency the FieldRoutes source names.
  if (D && Array.isArray(D.sales)) for (const r of D.sales) {
    const fr = typeof _mklSaleChannel === 'function' ? _mklSaleChannel(r) : '', L = r._mklLead || null;
    const frAg = A.ch.test(fr) ? A.g : null, leadAg = L ? (A.ch.test(String(L.prov || '')) || A.ch.test(String(L.tag || '')) ? A.g : null) : null;
    const leadOther = L && !leadAg && MKX_META_TEST.agencies.some(o => o.g !== A.g && (o.ch.test(String(L.prov || '')) || o.ch.test(String(L.tag || ''))));
    let why = '';
    if (frAg && !L) why = 'Booked under ' + A.g + ' in FieldRoutes, no Pest AI lead found';
    else if (frAg && !leadAg) why = 'Booked under ' + A.g + ' in FieldRoutes, Pest AI lead is ' + (leadOther ? 'the other agency' : (L.prov || L.label || 'another source'));
    else if (leadAg && !frAg && fr === 'Facebook') { if (!L.tag) why = 'Booked under Facebook, Pest AI lead is ' + A.g; }
    else if (leadAg && !frAg && !MKX_META_TEST.agencies.some(o => o.g !== A.g && o.ch.test(fr))) why = 'Pest AI lead is ' + A.g + ', booked under ' + (fr || 'no source') + ' in FieldRoutes';   // booked under the other agency: listed once, under that agency
    // Old Facebook source with no agency on the lead: counted for neither agency. Listed once, as "Neither".
    if (!why && A.g === 'Gravitate' && fr === 'Facebook' && !MKX_META_TEST.agencies.some(o => L && (o.ch.test(String(L.prov || '')) || o.ch.test(String(L.tag || ''))))) { t.mis.push({ r, L, fr, why: 'Booked under Facebook, no agency on the Pest AI lead: counted for neither', ag: 'Neither' }); continue; }
    if (why) t.mis.push({ r, L, fr, why });
  }
  if (A.fee && typeof mkpPlan === 'function' && typeof _mkpFixed === 'function') { const P = mkpPlan(y);
    if (P) for (const f of _mkpFixed(P)) if (A.fee.test(f.n)) { t.fee += Number(f.mm[mi]) || 0; t.feeName = f.n; } }
  return t;
}
function mkxMetaTestCard() {
  const T = MKX_META_TEST, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date(), openYm = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const testYms = []; for (let ym = T.from; ym <= T.to; ) { testYms.push(ym); const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)); ym = (m === 12 ? y + 1 : y) + '-' + String(m === 12 ? 1 : m + 1).padStart(2, '0'); }
  const started = testYms.filter(ym => ym <= openYm), lblOf = (ym) => MON[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
  const opts = []; if (started.length) opts.push(['test', 'Test to date (' + lblOf(started[0]).slice(0, 3) + '\u2013' + lblOf(started[started.length - 1]) + ')']);
  for (const ym of started.slice().reverse()) opts.push([ym, lblOf(ym)]);
  opts.push([T.base, lblOf(T.base) + ' (before the test)']);
  const per = opts.some(o => o[0] === state._mkxMetaPer) ? state._mkxMetaPer : opts[0][0];
  const yms = per === 'test' ? started : [per];
  const cells = T.agencies.map(A => { const t = { g: A.g, spend: 0, ig: 0, fee: 0, feeName: '', leads: 0, s: 0, cv: 0, metaLeads: 0, unk: 0, unkCamps: [], mis: [], hasAds: true };
    for (const ym of yms) { const m = _mkxMetaAgencyMonth(ym, A); for (const k of ['spend', 'ig', 'fee', 'leads', 's', 'cv', 'metaLeads', 'unk']) t[k] += m[k]; for (const k of ['unkCamps', 'mis', 'leadRows', 'saleRows', 'camps']) t[k] = (t[k] || []).concat(m[k]); if (m.feeName) t.feeName = m.feeName; t.hasAds = t.hasAds && m.hasAds; }
    t.all = t.spend + t.fee; return t; });
  const usd = (v) => v == null || !isFinite(v) ? '\u2014' : fmt.usd0(v), div = (a, b) => b > 0 && a > 0 ? a / b : null;
  const enough = cells.every(c => c.s >= T.min);
  // [label, value fn, format, better ('lo' | 'hi' | null), tip]
  const ROWS = [
    ['Ad spend', c => c.spend, usd, null, 'Meta\u2019s own spend in the agency\u2019s ad account (recruiting and hiring campaigns left out)'],
    ['Agency fee', c => c.fee, usd, null, 'Gravitate: its line in the Media Plan\u2019s fixed costs. ROR: none counted, since ROR/Incline is paid the same whether or not it runs Facebook'],
    ['Leads', c => c.leads, v => fmt.int(v || 0), null, 'Pest AI leads on the agency\u2019s source, plus Facebook leads tagged with the agency'],
    ['Leads Meta reported', c => c.metaLeads, v => fmt.int(v || 0), null, 'Leads as Meta counts them for the agency\u2019s campaigns. Far more than Pest AI shows means leads are not reaching Pest AI, or are landing on another source'],
    ['Pest AI \u00f7 Meta leads', c => c.metaLeads > 0 ? c.leads / c.metaLeads : null, v => v == null ? '\u2014' : (v * 100).toFixed(0) + '%', null, 'Pest AI leads as a share of the leads Meta reported. Under about 80% is worth a look'],
    ['Cost per lead', c => div(c.spend, c.leads), usd, 'lo', 'Ad spend \u00f7 leads'],
    ['Bookings', c => c.s, v => fmt.int(v || 0), 'hi', 'New sales (scheduled or done) linked to the agency\u2019s leads'],
    ['Lead \u2192 booked', c => c.leads > 0 ? c.s / c.leads : null, v => v == null ? '\u2014' : (v * 100).toFixed(1) + '%', 'hi', 'Bookings \u00f7 leads'],
    ['New revenue', c => c.cv, usd, 'hi', 'Contract value of the bookings'],
    ['Cost per booking (ads)', c => div(c.spend, c.s), usd, 'lo', 'Ad spend \u00f7 bookings: who buys a customer more cheaply'],
    ['Cost per booking (with fee)', c => div(c.all, c.s), usd, 'lo', '(Ad spend + agency fee) \u00f7 bookings: what a customer really costs through the agency. The deciding number'],
    ['ROAS (ads)', c => div(c.cv, c.spend), v => v == null ? '\u2014' : v.toFixed(2) + 'x', 'hi', 'New revenue \u00f7 ad spend'],
    ['ROAS (with fee)', c => div(c.cv, c.all), v => v == null ? '\u2014' : v.toFixed(2) + 'x', 'hi', 'New revenue \u00f7 (ad spend + fee)'],
    ['Instant-form spend', c => c.ig, usd, null, 'Spend on instant-form campaigns. The test runs web conversions only, so this should be $0']];
  // Which list a row's number opens: Pest AI leads (opportunities), the bookings (FieldRoutes sales), or Meta campaigns.
  const OPENS = { 'Leads': 'leads', 'Lead \u2192 booked': 'sales', 'Bookings': 'sales', 'New revenue': 'sales', 'Cost per booking (ads)': 'sales', 'Cost per booking (with fee)': 'sales',
    'Ad spend': 'camps', 'Leads Meta reported': 'camps', 'Cost per lead': 'leads', 'Instant-form spend': 'camps', 'Pest AI \u00f7 Meta leads': 'leads' };
  const perLbl = per === 'test' ? 'test to date' : lblOf(per);
  const openCamps = (c) => { const rows = c.camps.filter(x => x.spend > 0.5 || x.leads).sort((a, b) => b.spend - a.spend);
    const ov = el('div', { class: 'modal-overlay' }), close = () => ov.remove(); ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    const tdc = (v, r) => el('td', { class: 'px-3 py-1.5 text-[12px] ' + (r ? 'text-right tabular-nums' : ''), style: { borderTop: '1px solid var(--border)' } }, v);
    ov.append(el('div', { class: 'card', style: { maxWidth: '760px', width: '94vw', maxHeight: '80vh', overflow: 'auto', margin: '8vh auto' } },
      el('div', { class: 'px-4 py-3 flex items-center gap-3' }, el('div', { class: 'font-bold' }, c.g + ' \u00b7 Meta campaigns \u00b7 ' + perLbl), el('span', { class: 'ml-auto' }), el('button', { class: 'text-[12px] underline', onclick: close }, 'Close')),
      el('table', { class: 'w-full' }, el('thead', {}, el('tr', {}, ...['Month', 'Campaign', 'Spend', 'Meta leads'].map((h, i) => el('th', { class: 'px-3 py-2 text-[10px] uppercase ' + (i > 1 ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, h)))),
        el('tbody', {}, ...rows.map(x => el('tr', {}, tdc(lblOf(x.ym)), tdc(x.camp), tdc(fmt.usd0(x.spend), true), tdc(fmt.int(x.leads), true))),
          el('tr', {}, tdc(el('b', {}, 'Total')), tdc(''), tdc(el('b', {}, fmt.usd0(c.spend)), true), tdc(el('b', {}, fmt.int(c.metaLeads)), true)))),
      el('div', { class: 'px-4 py-2 text-[11px]', style: { color: 'var(--text-muted)' } }, 'Meta\u2019s own figures by campaign (recruiting and hiring campaigns left out).')));
    document.body.append(ov); };
  const openOf = (kind, c) => {
    if (kind === 'camps') return openCamps(c);
    if (kind === 'leads') { if (typeof _mkdOpenLeads === 'function') _mkdOpenLeads(c.g + ' \u00b7 Pest AI leads \u00b7 ' + perLbl, c.leadRows, { contact: true }); return; }
    if (kind === 'sales' && typeof openReportingDrillModal === 'function') openReportingDrillModal({ chartTitle: c.g + ' \u00b7 bookings \u00b7 ' + perLbl, sliceLabel: c.s + ' booking' + (c.s === 1 ? '' : 's') + ' \u00b7 ' + fmt.usd0(c.cv) + ' contracted', rows: c.saleRows, formatValue: fmt.usd0 });
  };
  const th = (t, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const body = ROWS.map(([n, f, fm, better, tip]) => { const v = cells.map(f);
    let win = -1; if (better && enough && v.every(x => x != null && isFinite(x)) && v[0] !== v[1]) win = better === 'lo' ? (v[0] < v[1] ? 0 : 1) : (v[0] > v[1] ? 0 : 1);
    const key = n.startsWith('Cost per booking');
    const flag = n === 'Instant-form spend';
    return el('tr', { 'data-meta-row': n, style: { borderTop: '1px solid var(--border)', background: key ? 'var(--card-2)' : '' } },
      el('td', { class: 'px-3 py-1.5 text-[12px] ' + (key ? 'font-black' : 'font-semibold'), title: tip }, n),
      ...v.map((x, i) => { const kind = OPENS[n], c = cells[i], has = kind === 'camps' ? c.camps.length > 0 : kind === 'leads' ? c.leadRows.length > 0 : kind === 'sales' ? c.saleRows.length > 0 : false;
        return el('td', { class: 'px-3 py-1.5 text-right tabular-nums text-[12px] ' + (key ? 'font-black' : 'font-semibold') + (has ? ' cursor-pointer hover:underline' : ''), 'data-meta-open': has ? kind : '',
          title: has ? (kind === 'camps' ? 'See the Meta campaigns' : kind === 'leads' ? 'See the Pest AI leads' : 'See the bookings') : '',
          style: win === i ? { color: '#5F6C5B' } : flag && x > 0.5 ? { color: '#DC2626' } : {}, onclick: has ? () => openOf(kind, c) : null }, fm(x), win === i ? ' \u2713' : ''); })); });
  // The call is on ads only (per Isaac, Dec 23 2026: "as we scale into the summer months, that retainer becomes more
  // obsolete"): cost per booking on ad spend is what carries to a bigger budget; the fee-in figure is shown beside it.
  const kv = cells.map(c => div(c.spend, c.s)), kf = cells.map(c => div(c.all, c.s));
  const verdict = !cells.some(c => c.s) ? 'No bookings for either agency yet in ' + (per === 'test' ? 'the test' : lblOf(per)) + '.'
    : !enough ? 'Too early to call: each agency needs ' + T.min + ' bookings (Gravitate ' + cells[0].s + ', ROR ' + cells[1].s + ').'
    : kv[0] == null || kv[1] == null ? 'Not enough spend to compare.'
    : (kv[0] < kv[1] ? 'Gravitate' : 'ROR') + ' leads on ads: ' + usd(Math.min(kv[0], kv[1])) + ' a booking vs ' + usd(Math.max(kv[0], kv[1])) + ' (' + Math.round((Math.max(kv[0], kv[1]) / Math.min(kv[0], kv[1]) - 1) * 100) + '% more). With the fee: Gravitate ' + usd(kf[0]) + ', ROR ' + usd(kf[1]) + '.';
  const sel = mkxPick(opts, per, (k) => { state._mkxMetaPer = k; }, 'Period');
  const unk = cells[0].unk, unkLine = unk > 0.5 ? el('div', { 'data-meta-unk': '1', class: 'px-4 py-2 text-[12px] font-semibold', title: cells[0].unkCamps.join('\n'), style: { color: '#DC2626', borderTop: '1px solid var(--border)' } },
    fmt.usd0(unk) + ' of Meta spend in an agency account is on a campaign not named for either agency, so it is in neither column: ' + cells[0].unkCamps.slice(0, 4).join(', ') + (cells[0].unkCamps.length > 4 ? ' \u2026' : '') + '. Name Gravitate\u2019s campaigns "GRAVITATE | \u2026".') : null;
  const mis = cells.flatMap(c => c.mis.map(m => Object.assign({ ag: c.g }, m)));
  const misN = (g) => mis.filter(m => m.ag === g).length;
  const misCsv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const out = [['Agency', 'Issue', 'Customer ID', 'Subscription ID', 'Office', 'Sold', 'Contract value', 'FieldRoutes source', 'Pest AI lead source', 'Pest AI tag', 'Lead date'].join(',')];
    for (const m of mis) out.push([m.ag, m.why, m.r.customer_id, m.r.subscription_id, m.r.office_name, String(m.r.sold_date || '').slice(0, 10), Number(m.r.subscription_contract_value) || 0, typeof reportingSourceOf === 'function' ? reportingSourceOf(m.r) : m.fr, m.L ? (m.L.label || m.L.prov || '') : '', m.L ? (m.L.tag || '') : '', m.L ? m.L.d : ''].map(esc).join(','));
    const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })), a = el('a', { href: url, download: 'ridd-meta-test-source-check-' + String(per) + '.csv' });
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const byAg = ['Gravitate', 'ROR', 'Neither'].filter(g => misN(g)).map(g => g + ' ' + misN(g)).join(' \u00b7 ');
  const misLine = el('div', { 'data-meta-mis': String(mis.length), class: 'px-4 py-2 text-[12px] flex items-center gap-3 flex-wrap', style: { borderTop: '1px solid var(--border)' } },
    el('span', { class: 'font-semibold', style: mis.length ? { color: '#DC2626' } : { color: 'var(--text-muted)' } }, mis.length ? mis.length + ' booking' + (mis.length === 1 ? '' : 's') + ' where FieldRoutes and Pest AI disagree on the source (' + byAg + ')' : 'Source check: every booking\u2019s FieldRoutes source agrees with its Pest AI lead'),
    mis.length && typeof openReportingDrillModal === 'function' ? el('button', { type: 'button', 'data-meta-misopen': '1', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)' }, title: 'Open the bookings', onclick: () => openReportingDrillModal({ chartTitle: 'Gravitate vs ROR \u00b7 source check \u00b7 ' + perLbl, sliceLabel: mis.length + ' booking' + (mis.length === 1 ? '' : 's') + ' where FieldRoutes and Pest AI disagree', rows: mis.map(m => m.r), formatValue: fmt.usd0 }) }, 'See them') : null,
    mis.length ? el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)' }, title: 'One row per booking, by customer ID: fix the source in FieldRoutes or Pest AI before each read', onclick: misCsv }, '\u2193 Source check (CSV)') : null);
  const note = !started.length ? 'The test runs Jan 1 \u2013 Mar 31 2027. Until then this shows December as a baseline. First read end of January; the call at the end of February.' : 'Test: Jan 1 \u2013 Mar 31 2027. First read end of January; the call at the end of February.';
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-metatest' },
    el('div', { class: 'px-4 pt-3 pb-2 flex items-center gap-3 flex-wrap' }, el('div', { class: 'font-bold' }, 'Gravitate vs ROR \u00b7 Meta test'), el('span', { class: 'ml-auto' }), sel),
    el('div', { class: 'px-4 pb-2 text-[12px] font-semibold', 'data-meta-verdict': '1' }, verdict),
    el('table', { class: 'w-full', style: { tableLayout: 'fixed' } },
      el('colgroup', {}, el('col', { style: { width: '46%' } }), el('col', { style: { width: '27%' } }), el('col', { style: { width: '27%' } })),
      el('thead', {}, el('tr', {}, th(''), th('Gravitate', true), th('ROR', true))), el('tbody', {}, ...body)),
    unkLine, misLine,
    el('div', { class: 'px-4 py-2 text-[11px]', style: { color: 'var(--text-muted)' } }, note + ' \u2713 marks the better number once both have ' + T.min + '+ bookings. Click a number to see the leads, bookings or campaigns behind it; hover a row for how it is counted.'));
}
