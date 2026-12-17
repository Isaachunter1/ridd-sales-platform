// ┌─ src/indicators/pacer-card.js ──────────────────────────────────────────
// │ Revenue Pacer, rebuilt (per Isaac, Nov 5 2026 — the approved mock-up):
// │ one VERDICT per stream — Hit / Ahead / On pace / Behind / Missed — with
// │ the $ gap to where the range's pace sits RIGHT NOW as the second number,
// │ a bar whose tick is the thing to beat (not 100%), one quiet line under
// │ it (what it takes from here), and the year as a context strip with a
// │ projection instead of a second percentage. Colors mean STATUS, never the
// │ stream: sage = ahead / hit, orange = behind / missed, charcoal = on pace.
// │ The math is the callers' (deptRangePacer / dashLensPacer): this file only
// │ draws what they hand in, plus the intra-day share of today's goal.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
const PACER_SAGE = '#5F6C5B', PACER_ORANGE = '#DF643A', PACER_INK = '#323230';
// "On pace" = within this share of the range's goal either side of the tick.
const PACER_ON_PACE_BAND = 0.03;
// How much of TODAY's goal should be in by now: the work day's clock, by rep type (local time). Inside sales runs
// 7–3 and 9–5 (per Isaac, Oct 2026); door-to-door and technicians default to 9–8 / 8–5 until Isaac sets otherwise.
const PACER_DAY_HOURS = { office: [7, 17], d2d: [9, 20], techs: [8, 17] };
// The live hours: Settings → Goals → Pacer hours (shared admin rule, per rep type), else the defaults above.
function pacerDayHours(type) {
  try {
    const r = typeof _adminRules === 'function' ? _adminRules() : null;
    const h = r && r.pacerHours && r.pacerHours[type];
    if (Array.isArray(h) && h.length === 2 && Number.isFinite(Number(h[0])) && Number.isFinite(Number(h[1])) && Number(h[1]) > Number(h[0])) return [Number(h[0]), Number(h[1])];
  } catch (e) { /* defaults */ }
  return PACER_DAY_HOURS[type] || PACER_DAY_HOURS.office;
}
function pacerDayFraction(type, now) {
  const h = pacerDayHours(type);
  const t = (now || new Date()); const x = t.getHours() + t.getMinutes() / 60;
  return Math.max(0, Math.min(1, (x - h[0]) / (h[1] - h[0])));
}
const _pacerUsd = (v) => (typeof fmt !== 'undefined' && fmt.usd0) ? fmt.usd0(v) : '$' + Math.round(v).toLocaleString();
const _pacerShort = (v) => { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(v % 1e5 === 0 ? 1 : 2) + 'M' : v >= 1e5 ? '$' + Math.round(v / 1e3) + 'K' : _pacerUsd(v); };
// The day and week boxes (per Isaac, Dec 10 2026: "use decimals like 56.2k, 100.3k"): one decimal of thousands, so a box
// never cuts its number off. Under $1,000 is the whole dollars; a million and up is $1.25M.
const _pacerK = (v) => { v = Number(v) || 0; const a = Math.abs(v); return a >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : a >= 1000 ? '$' + (v / 1000).toFixed(1) + 'k' : _pacerUsd(v); };
const _pacerSigned = (v) => (v < 0 ? '−' : '+') + _pacerUsd(Math.abs(v));
const _pacerClock = (d) => { const h = d.getHours(), m = d.getMinutes(); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };

// The verdict for one stream. s = { actual, target, sp (share of the goal that should be in by now, 0–1), over
// (range finished), elapsed (anything of the range gone yet) }.
function pacerVerdict(s) {
  const target = Number(s.target) || 0, actual = Number(s.actual) || 0;
  if (!(target > 0)) return { kind: 'none', color: 'var(--text-muted)', label: '', gap: 0, expected: 0 };
  const expected = target * Math.max(0, Math.min(1, Number(s.sp) || 0));
  const gap = actual - expected;
  if (actual >= target) return { kind: 'hit', color: PACER_SAGE, label: 'Hit', gap: actual - target, expected };
  if (s.over) return { kind: 'missed', color: PACER_ORANGE, label: 'Missed', gap: actual - target, expected };
  if (!s.elapsed) return { kind: 'start', color: PACER_INK, label: 'Starts today', gap, expected };
  if (Math.abs(gap) <= target * PACER_ON_PACE_BAND) return { kind: 'pace', color: PACER_INK, label: 'On pace', gap, expected };
  return gap > 0 ? { kind: 'ahead', color: PACER_SAGE, label: 'Ahead', gap, expected } : { kind: 'behind', color: PACER_ORANGE, label: 'Behind', gap, expected };
}
function _pacerIcon(kind) {
  const d = kind === 'hit' || kind === 'ahead' ? 'M4 12l5 5L20 7' : kind === 'behind' || kind === 'missed' ? 'M12 5v14M5 12l7 7 7-7' : 'M5 12h14';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '11'); svg.setAttribute('height', '11'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '3'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); svg.appendChild(p);
  return svg;
}
function _pacerChip(v) {
  if (v.kind === 'none') return null;
  return el('div', { class: 'inline-flex items-center gap-1.5 shrink-0 uppercase font-bold', style: { padding: '3px 9px', background: v.color, color: '#fff', fontSize: '10px', letterSpacing: '.06em', borderRadius: 'var(--r-ctl)' } },   // sits a little higher in its box (per Isaac, Dec 10 2026)
    _pacerIcon(v.kind), v.label);
}
// A bar with the pace tick. pct / tick in 0–1.
// split (optional) = share of the fill, 0–1, drawn solid; the rest of the fill is the same color at 55% (the
// Loyalty Total bar: renewals solid, overflow new sales lighter).
function _pacerBar(pct, tick, color, h, tickTip, split) {
  const w = Math.max(0, Math.min(1, pct));
  // Rounded (per Isaac, Dec 10 2026: "round out those boxes and the bar"): the fill is clipped to the rounded track;
  // the pace tick sits outside the clip so it still stands taller than the bar.
  return el('div', { style: { position: 'relative', height: h + 'px' } },
    el('div', { style: { position: 'absolute', inset: '0', borderRadius: '999px', overflow: 'hidden', background: 'var(--border)' } },
      el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: (w * 100).toFixed(2) + '%', borderRadius: '999px', background: color, transition: 'width .3s', opacity: split != null ? '.55' : '1' } }),
      split != null ? el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: (w * Math.max(0, Math.min(1, split)) * 100).toFixed(2) + '%', borderRadius: '999px', background: color, transition: 'width .3s' } }) : null),
    tick != null ? el('div', { title: tickTip || '', style: { position: 'absolute', left: (Math.max(0, Math.min(1, tick)) * 100).toFixed(2) + '%', top: '-4px', bottom: '-4px', width: '2px', borderRadius: '1px', background: 'var(--text)' } }) : null);
}

// One stream block. s = { label, sub, actual, target, sp, over, elapsed, tickLabel, tip, need, left, avgSale, annual: { actual, target, sp }, hint }
// This week, day by day (per Isaac, Dec 2). W = { days: [{ label, date, goal, actual, state: hit|miss|open|todo, today }],
// goal, actual, extra, left, full }. A past day shows what came in (sage = at or over its goal, red = under); today is
// outlined in the accent; a day to come shows $0 (it showed its goal until Dec 9, which read as a number already in).
function _pacerWeekStrip(W, o) {
  if (!W || !W.days || !W.days.length) return null;
  const RED = '#DC2626';
  const cell = (d) => {
    const hit = d.state === 'hit', miss = d.state === 'miss', open = d.state === 'open', todo = d.state === 'todo';
    return el('div', { class: 'flex flex-col min-w-0', style: { gap: '3px' },
      title: (d.state === 'off' || (!(d.goal > 0) && !todo)) ? d.label + ' ' + d.date + ' \u00b7 ' + _pacerUsd(d.actual) + ' in \u00b7 no goal this day' : d.label + ' ' + d.date + ' · ' + (todo ? (d.unit || 'day') + ' goal ' + _pacerUsd(d.goal) : _pacerUsd(d.actual) + ' in · ' + (d.unit || 'day') + ' goal ' + _pacerUsd(d.goal) + (hit ? ' · hit' : miss ? ' · ' + _pacerUsd(d.goal - d.actual) + ' short' : ' · ' + _pacerUsd(Math.max(0, d.goal - d.actual)) + ' to go')) },
      el('div', { class: 'tabular-nums font-semibold text-center truncate', style: { height: '30px', lineHeight: '27px', padding: '0 2px', fontSize: o.phone ? '10px' : '11px', boxSizing: 'border-box', borderRadius: 'var(--r-ctl)',
        border: '1.5px solid ' + (hit ? PACER_SAGE : miss ? RED : open ? 'var(--accent)' : 'var(--border)'),
        background: hit ? PACER_SAGE : miss ? 'rgba(220,38,38,.10)' : open ? 'rgba(223,100,58,.12)' : 'transparent',
        color: hit ? '#fff' : todo ? 'var(--text-muted)' : 'var(--text)' } }, (o.office ? _pacerK : _pacerShort)(todo ? 0 : d.actual)),   /* a day to come reads $0 (per Isaac, Dec 9: "just display those as zero"); its goal is on the hover */
      el('div', { class: 'text-center whitespace-nowrap', style: { fontSize: '9px', letterSpacing: '.04em', color: d.today ? 'var(--text)' : 'var(--text-subtle)', fontWeight: d.today ? '700' : undefined } }, d.today ? (d.nowLabel || 'Today') : d.label));
  };
  const toGo = Math.max(0, W.goal - W.actual);
  // Office Staff pacer (per Isaac, Dec 10): no small "This week … of … needed" line above the days; the week is a
  // total box at the end of the row instead (light on both pacers; sage outline once the goal is in). Its hover text carries the rest.
  if (o.office) { const hit = W.goal > 0 && W.actual >= W.goal;
    const total = el('div', { class: 'flex flex-col min-w-0', 'data-pacer-total': '1', style: { gap: '3px' },
      title: (W.full ? 'Total: ' : 'This week: ') + _pacerUsd(W.actual) + ' of ' + _pacerUsd(W.goal) + ' needed' + (toGo > 0 ? ' \u00b7 ' + _pacerUsd(toGo) + ' to go' : ' \u00b7 goal hit') + (W.left > 0 ? ' \u00b7 ' + W.left + ' ' + (W.unit || 'day') + (W.left === 1 ? '' : 's') + ' left' : '') + (W.extra > 0 ? ' \u00b7 +' + _pacerUsd(W.extra) + ' on days off' : '') },
      el('div', { class: 'tabular-nums text-center truncate', style: { height: '30px', lineHeight: '27px', padding: '0 2px', fontSize: o.phone ? '10px' : '11px', fontWeight: '800', boxSizing: 'border-box', borderRadius: 'var(--r-ctl)',
        border: '1.5px solid ' + (hit ? PACER_SAGE : 'var(--text-muted)'), background: 'var(--card-2)', color: 'var(--text)' } }, o.phone && W.actual >= 1e5 ? '$' + Math.round(W.actual / 1e3) + 'k' : _pacerK(W.actual)),   /* on a phone $109.8k was cut off in the narrow box; the exact figure is the big number above */   /* same light box on both pacers (per Isaac, Dec 9); a hit week keeps the sage outline */
      el('div', { class: 'text-center whitespace-nowrap', style: { fontSize: '9px', letterSpacing: '.04em', color: 'var(--text)', fontWeight: '700' } }, W.totalLabel || (W.full ? 'Total' : 'Week')));
    // A year's twelve months and its total do not fit one row on a phone, so more than seven boxes wrap into two rows there.
    const nCells = W.days.length + 1, perRow = o.phone && nCells > 7 ? Math.ceil(nCells / 2) : nCells;
    return el('div', { 'data-pacer-strip': String(nCells), style: { display: 'grid', gridTemplateColumns: 'repeat(' + perRow + ', minmax(0, 1fr))', gap: '6px' } }, ...W.days.map(cell), total); }
  return el('div', { class: 'flex flex-col', style: { gap: '6px' } },
    el('div', { class: 'flex items-baseline justify-between gap-3 text-[11px] tabular-nums flex-wrap', style: { color: 'var(--text-muted)' } },
      el('div', { class: 'flex items-baseline gap-2 min-w-0' },
        el('span', { class: 'uppercase font-bold', style: { fontSize: '9px', letterSpacing: '.08em', color: 'var(--text-subtle)' } }, W.full ? 'Day by day' : 'This week'),
        W.full ? null : el('strong', { style: { color: 'var(--text)' } }, _pacerUsd(W.actual)),
        W.full ? null : el('span', {}, 'of ' + _pacerUsd(W.goal) + ' needed')),
      el('span', { class: 'whitespace-nowrap' }, (W.full ? '' : (toGo > 0 ? _pacerUsd(toGo) + ' to go · ' : 'Week goal hit · ')) + (W.left > 0 ? W.left + ' day' + (W.left === 1 ? '' : 's') + ' left' : 'week over')
        + (W.extra > 0 ? ' · +' + _pacerUsd(W.extra) + ' on days off' : ''))),
    el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(' + W.days.length + ', minmax(0, 1fr))', gap: '6px' } }, ...W.days.map(cell)));
}
function _pacerStream(s, o) {
  const v = pacerVerdict(s);
  const phone = o.phone, scoreboard = !!o.office && !phone, big = phone ? '34px' : scoreboard ? '60px' : '36px';
  const pct = s.target > 0 ? s.actual / s.target : 0;
  const barColor = v.kind === 'none' ? 'var(--text-subtle)' : v.color;
  // Second number + what it means.
  let gapEl = null, gapNote = '';
  if (v.kind === 'hit') { gapEl = _pacerSigned(v.gap); gapNote = 'over the ' + _pacerUsd(s.target) + ' goal'; }
  else if (v.kind === 'missed') { gapEl = _pacerSigned(v.gap); gapNote = 'to the ' + _pacerUsd(s.target) + ' goal'; }
  else if (v.kind === 'start') { gapNote = _pacerUsd(s.target) + ' goal for ' + (o.rangeLabel || 'the range').toLowerCase(); }
  else if (v.kind !== 'none') { gapEl = _pacerSigned(v.gap); gapNote = (v.gap >= 0 ? 'over ' : 'to ') + (o.rangeLabel ? o.rangeLabel.toLowerCase() + '’s ' : '') + _pacerUsd(v.expected) + ' pace'; }
  if (o.office) gapNote = '';   // Office Staff (per Isaac, Dec 10): the signed gap stays, the "over today's $811 pace" words go
  // Under the bar: % of goal. What it takes from here (rightTxt) is shown up by the big number.
  const leftTxt = v.kind === 'none' ? (s.hint || '') : v.kind === 'hit' ? '' /* the HIT box says it (per Isaac, Dec 10 2026) */ : v.kind === 'missed' ? 'Range over' : v.kind === 'start' ? '' : o.office ? '' : Math.round(pct * 100) + '% of goal';   // Office Staff (per Isaac, Dec 9): no "% of goal"; what is left to go sits there instead
  let rightTxt = '';
  if (v.kind === 'behind' || v.kind === 'pace' || v.kind === 'ahead' || v.kind === 'start') {
    const toGo = Math.max(0, s.target - s.actual);
    if (s.left > 1 && s.need > 0) rightTxt = _pacerUsd(s.need) + ' / work day · ' + s.left + ' left';
    else if (s.left === 1 && toGo > 0) rightTxt = s.avgSale > 0 ? '≈ ' + Math.max(1, Math.ceil(toGo / s.avgSale)) + ' more at ' + _pacerShort(s.avgSale) + ' avg' : _pacerUsd(toGo) + ' to go today';
    else if (s.left === 0) rightTxt = 'No work days left';
  }
  // The year strip: ytd of the annual goal, with the projection where the caller allows it.
  let annual = null, annualA = null;
  const A = s.annual;
  if (A && A.target > 0) {
    const ap = A.actual / A.target;
    const proj = (o.projection && A.sp > 0.03 && A.actual > 0) ? Math.max(A.actual, A.actual / A.sp) : null;
    const projOk = proj != null && proj >= A.target;
    // Office Staff (per Isaac, Dec 10): the year sits up beside the big number, not in a strip at the foot of the card.
    annual = el('div', { class: 'flex items-center justify-between gap-3', 'data-pacer-year': '1', style: o.office ? {} : { paddingTop: '10px', borderTop: '1px solid var(--border)', marginTop: '2px' },
      title: _pacerUsd(A.actual) + ' of the ' + _pacerUsd(A.target) + ' annual goal so far this year' + (A.sp > 0 ? ' · ' + Math.round(A.sp * 100) + '% of it should be in by today' : '') + (proj != null ? ' · projection = year to date ÷ the share of the year that should be in' : '') },
      el('div', { class: 'flex items-baseline gap-2 text-[11px] tabular-nums min-w-0 flex-wrap', style: { color: 'var(--text-muted)' } },
        el('span', { class: 'uppercase font-bold', style: { fontSize: '9px', letterSpacing: '.08em', color: 'var(--text-subtle)' } }, 'Year'),
        el('strong', { style: { color: 'var(--text)' } }, phone ? _pacerShort(A.actual) : _pacerUsd(A.actual)),
        el('span', {}, 'of ' + _pacerShort(A.target) + ' · ' + Math.round(ap * 100) + '%'),
        proj != null ? el('span', { class: 'font-semibold', style: { color: projOk ? PACER_SAGE : '#A9441F' } }, (phone ? '' : '· ') + (projOk ? 'on track for' : 'tracking to') + ' ~' + _pacerShort(proj)) : null));
    // Office Staff on desktop (per Isaac, Dec 12 2026, from the "Revenue pacer header" mockups: "i like option a"):
    // the year reads as three labelled figures on the right (Year, Goal, Tracking to) with a thin year bar under
    // them whose tick is where the year lands at this pace. Same figures the one-line strip carried; "to go" and
    // "short / over" are the goal less the year so far and less the projection.
    if (scoreboard) { const blk = (label, val, sub, color) => el('div', { 'data-pacer-stat': label, style: { minWidth: '0' } },
        el('div', { class: 'uppercase font-bold whitespace-nowrap', style: { fontSize: '9px', letterSpacing: '.12em', color: 'var(--text-subtle)' } }, label),
        el('div', { class: 'font-display tabular-nums whitespace-nowrap', style: { fontSize: '26px', lineHeight: '1.1', color: color || 'var(--text)' } }, val),
        el('div', { class: 'text-[11px] tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } }, sub));
      annualA = el('div', { 'data-pacer-year': 'scoreboard', class: 'flex flex-col shrink-0', style: { gap: '6px', marginLeft: 'auto' }, title: annual.title },
        el('div', { class: 'flex items-end', style: { gap: '26px' } },
          blk('Year', _pacerShort(A.actual), _pacerUsd(A.actual)),
          blk('Goal', _pacerShort(A.target), Math.round(ap * 100) + '% there' + (A.target > A.actual ? ' · ' + _pacerShort(A.target - A.actual) + ' to go' : '')),
          proj != null ? blk(projOk ? 'On track for' : 'Tracking to', '~' + _pacerShort(proj), projOk ? _pacerShort(proj - A.target) + ' over' : _pacerShort(A.target - proj) + ' short', projOk ? PACER_SAGE : '#A9441F') : null),
        _pacerBar(ap, proj != null ? Math.min(1, proj / A.target) : null, 'var(--text)', 6, proj != null ? 'Where the year lands at this pace: ' + _pacerUsd(proj) : '')); }
  }
  return el('div', { class: 'flex flex-col min-w-0', style: { gap: '10px' } },
    // With the New / Total / Renewal dropdown (now in the card's top right corner) the stream has no title row of its own.
    (o.pick || o.office) && !s.sub ? null : el('div', { class: 'flex items-center justify-between gap-2 min-w-0' },   // the Office layout has no stream title row either (Sales Reps too, per Isaac, Dec 17 2026)
      el('div', { class: 'flex items-center gap-2 min-w-0' },
        el('span', { style: { width: '9px', height: '9px', background: barColor, flexShrink: 0 }, 'aria-hidden': 'true' }),
        o.pick ? null : el('span', { class: 'font-bold whitespace-nowrap', style: { fontSize: phone ? '13px' : '14px' } }, s.label),   // the picker is the title when the card can switch streams
        s.sub ? el('span', { class: 'text-[11px] truncate', style: { color: 'var(--text-muted)' } }, s.sub) : null),
      // "% of goal" sits left of the verdict chip (per Isaac, Nov 18), not under the bar.
      o.pick ? null : el('div', { class: 'flex items-center gap-2 shrink-0', style: o.office ? { position: 'relative', top: '-8px' } : {} },   // Office Staff only: on the other pacers the raised chip ran into the Today / Week / Year buttons on a phone (audit, Dec 11)   // the verdict and the words beside it sit a little higher, together (per Isaac, Dec 10-11 2026)
        leftTxt ? el('span', { class: 'text-[11px] tabular-nums whitespace-nowrap', style: { color: v.kind === 'none' ? 'var(--accent)' : 'var(--text-muted)', fontWeight: v.kind === 'none' ? '600' : undefined } }, leftTxt) : null,
        o.office && rightTxt ? el('span', { class: 'text-[11px] tabular-nums font-semibold whitespace-nowrap', 'data-pacer-togo': '1', style: { color: 'var(--text-muted)' } }, rightTxt) : null,
        _pacerChip(v))),
    // "$X to go today" / "need $/day" sits up here beside the big number (per Isaac, Nov 16), not under the bar.
    el('div', { class: 'flex items-end justify-between gap-3 min-w-0' },
      el('div', { class: 'flex items-baseline gap-3 flex-wrap min-w-0' },
        el('span', { class: (scoreboard ? 'font-display' : 'font-black') + ' tabular-nums', 'data-pacer-big': '1', style: { fontSize: big, lineHeight: '1', letterSpacing: scoreboard ? '0' : '-.01em' } }, _pacerUsd(s.actual)),
        gapEl && scoreboard ? el('span', { class: 'font-bold tabular-nums whitespace-nowrap', 'data-pacer-pill': v.kind, style: { alignSelf: 'center', fontSize: '13px', color: '#fff', background: v.color, borderRadius: '999px', padding: '5px 12px' } }, gapEl, v.kind === 'hit' ? ' over goal' : v.kind === 'missed' ? ' to goal' : v.gap >= 0 ? ' ahead of pace' : ' behind pace')
          : gapEl ? el('span', { class: 'font-bold tabular-nums', style: { fontSize: '15px', color: v.color } }, gapEl) : null,
        gapNote ? el('span', { class: 'text-[12px]', style: { color: 'var(--text-muted)' } }, gapNote) : null,
        o.office && !o.pick && v.kind === 'none' && leftTxt ? el('span', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)', alignSelf: 'center' } }, leftTxt) : null,   // no goal yet: the hint sits by the number now the title row is gone
        o.office && !annualA ? annual : null),
      annualA,
      rightTxt && !o.office ? el('span', { class: 'shrink-0 text-[11px] tabular-nums font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)' } }, rightTxt) : null),
    el('div', { class: 'flex flex-col', style: { gap: '5px' }, title: s.tip || '' },
      _pacerBar(pct, s.target > 0 && v.kind !== 'hit' && v.kind !== 'missed' ? s.sp : null, barColor, phone ? 14 : 12, s.target > 0 ? 'Where you should be by now: ' + _pacerUsd(v.expected) : '', s.parts && s.actual > 0 ? (Number(s.parts[0].value) || 0) / s.actual : null),
      // Breakout (Loyalty — per Isaac, Nov 6): the Total bar is renewals + the overflow new sales they take.
      s.parts ? el('div', { class: 'flex items-center gap-3 text-[11px] tabular-nums flex-wrap', style: { color: 'var(--text-muted)' } },
        ...s.parts.map((pt, i) => el('span', { class: 'inline-flex items-center gap-1.5' },
          el('span', { style: { width: '8px', height: '8px', background: barColor, opacity: i === 0 ? '1' : '.55', flexShrink: 0 }, 'aria-hidden': 'true' }),
          el('span', {}, pt.label + ' '), el('strong', { style: { color: 'var(--text)' } }, _pacerUsd(pt.value)))),
        el('span', {}, '= ' + s.label.toLowerCase())) : null),
    _pacerWeekStrip(s.week, o),
    o.office ? null : annual);
}
// Side panel (admin dept pacer: offices; team pacer: reps). rows = [{ label, pct, tick, gap, text }]
function _pacerSide(side, o) {
  if (!side || !side.rows || !side.rows.length) return null;
  const phone = o.phone;
  return el('div', { class: 'flex flex-col min-w-0', style: { gap: '8px', ...(phone ? { paddingTop: '12px', borderTop: '1px solid var(--border)' } : { paddingLeft: '28px', borderLeft: '1px solid var(--border)' }) } },
    el('div', { class: 'uppercase font-bold', style: { fontSize: '9px', letterSpacing: '.08em', color: 'var(--text-subtle)' } }, side.title),
    // side.scrollRows: show that many rows, the rest scroll inside the panel (thin scrollbar, per Isaac Nov 8).
    el('div', { class: 'grid items-center text-[12px]' + (side.scrollRows && side.rows.length > side.scrollRows ? ' pacer-side-scroll' : ''), style: { gridTemplateColumns: (phone ? '92px' : '116px') + ' minmax(0, 1fr) ' + (side.textW || 68) + 'px', gap: '6px 10px',
        ...(side.scrollRows && side.rows.length > side.scrollRows ? { maxHeight: (side.scrollRows * 24 + 6) + 'px', overflowY: 'auto', paddingRight: '6px', alignContent: 'start' } : {}) } },
      ...side.rows.flatMap(r => [
        el('div', { class: 'font-semibold truncate', title: r.label }, r.label),
        _pacerBar(r.pct, r.tick, r.color || 'var(--text)', 8, r.tickTip || ''),
        el('div', { class: 'font-bold tabular-nums text-right whitespace-nowrap', style: { color: r.color || 'var(--text)' } }, r.text)])),
    side.more ? el('div', { class: 'text-[11px] font-semibold', style: { color: 'var(--text-muted)' } }, side.more) : null);
}
// Today / Week / Year inside the card (per Isaac, Nov 5): it IS the page's date picker — the whole dashboard follows —
// one tap away instead of under Filters.
function _pacerRangeToggle(pre) {
  const opts = [['today', 'Today'], ['this_week', 'Week'], ['this_year', 'Year']];
  return el('div', { class: 'inline-flex border overflow-hidden shrink-0', style: { borderColor: 'var(--border-2)' }, role: 'group', 'aria-label': 'Pacer range' },
    ...opts.map(([v, l]) => el('button', { type: 'button', class: 'font-semibold', style: { padding: '5px 10px', fontSize: '11px', minHeight: '28px', border: 0, cursor: 'pointer', background: pre === v ? 'var(--accent)' : 'var(--card)', color: pre === v ? 'var(--accent-text)' : 'var(--text)' },
      onclick: () => { state.indicatorsView = 'range'; state.indicatorsRangePreset = v; state.indicatorsCustomStart = null; state.indicatorsCustomEnd = null; mountApp(); } }, l)));
}
// New / Total / Renewal on one card (per Isaac, Dec 11 2026: "change that into a dropdown that shows the pacer between
// new, total, and renewal instead and then we dont have to display both … for office staff sales reps default to new
// revenue. for loyalty reps default to renewal rev"). The pick is the viewer's own and is remembered on their device.
function pacerPick() {
  let p = state._pacerPick;
  if (!p) { try { p = localStorage.getItem('ridd_pacer_pick'); } catch (e) { /* private mode */ } }
  if (p !== 'new' && p !== 'total' && p !== 'renewal') p = (typeof _isLoyaltyProfile === 'function' && _isLoyaltyProfile(state.profile)) ? 'renewal' : 'new';
  return p;
}
// Total = the two streams added: revenue, goal, the year, and each day (or week, or month) box. The pace tick is the
// two ticks weighted by their goals. Nothing new is computed about a sale here.
function pacerTotalStream(a, b) {
  const n = (v) => Number(v) || 0, tg = n(a.target) + n(b.target);
  const S = { key: 'total', label: 'Total Revenue', sub: '', actual: n(a.actual) + n(b.actual), target: tg,
    sp: tg > 0 ? (n(a.sp) * n(a.target) + n(b.sp) * n(b.target)) / tg : 0, over: !!(a.over || b.over), elapsed: !!(a.elapsed || b.elapsed),
    need: (a.need == null && b.need == null) ? null : n(a.need) + n(b.need), left: (a.left == null && b.left == null) ? null : Math.max(n(a.left), n(b.left)),
    tip: '', hint: tg > 0 ? '' : (a.hint || b.hint || '') };
  if (a.annual || b.annual) { const A = a.annual || { actual: 0, target: 0, sp: 0 }, B = b.annual || { actual: 0, target: 0, sp: 0 }, at = n(A.target) + n(B.target);
    S.annual = { actual: n(A.actual) + n(B.actual), target: at, sp: at > 0 ? (n(A.sp) * n(A.target) + n(B.sp) * n(B.target)) / at : 0 }; }
  const WA = a.week, WB = b.week;
  if (WA || WB) { const base = WA || WB, map = new Map(), ord = (d) => { const m = /^(\d+)\/(\d+)/.exec(d.date || ''); return m ? Number(m[1]) * 100 + Number(m[2]) : 0; };
    for (const W of [WA, WB]) for (const d of (W ? W.days : [])) { const x = map.get(d.date);
      if (!x) map.set(d.date, Object.assign({}, d, { _todo: d.state === 'todo' }));
      else { x.goal = n(x.goal) + n(d.goal); x.actual = n(x.actual) + n(d.actual); x.today = x.today || d.today; x._todo = x._todo && d.state === 'todo'; } }
    const days = [...map.values()]; const wrap = days.some(d => ord(d) >= 1200) && days.some(d => ord(d) < 200);   // a week across New Year: January sorts after December
    days.sort((x, y) => (ord(x) + (wrap && ord(x) < 200 ? 1300 : 0)) - (ord(y) + (wrap && ord(y) < 200 ? 1300 : 0)));
    for (const d of days) { d.state = !(d.goal > 0) ? (d._todo ? 'todo' : 'none') : d.today ? (d.actual >= d.goal ? 'hit' : 'open') : d._todo ? 'todo' : (d.actual >= d.goal ? 'hit' : 'miss'); delete d._todo; }
    S.week = { days, goal: days.reduce((t, d) => t + n(d.goal), 0), actual: days.reduce((t, d) => t + n(d.actual), 0), extra: n(WA && WA.extra) + n(WB && WB.extra),
      left: Math.max(n(WA && WA.left), n(WB && WB.left)), full: base.full, unit: base.unit, totalLabel: base.totalLabel }; }
  return S;
}
function _pacerPickSelect(pick) {
  return el('select', { 'data-pacer-pick': pick, 'aria-label': 'Which revenue the pacer shows', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    onchange: (e) => { state._pacerPick = e.target.value; try { localStorage.setItem('ridd_pacer_pick', e.target.value); } catch (x) { /* private mode */ } mountApp(); } },
    ...[['new', 'New Revenue'], ['total', 'Total Revenue'], ['renewal', 'Renewal Revenue']].map(([v, l]) => el('option', { value: v, selected: v === pick }, l)));
}
// opts = { title, subtitle, note, streams, side, rangeToggle (preset key or null), projection }
function pacerCard(opts) {
  const phone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  const wide = (() => { try { return window.matchMedia('(min-width: 900px)').matches; } catch (e) { return false; } })();
  const o = { phone, rangeLabel: opts.rangeLabel, projection: !!opts.projection, office: !!opts.office };   // office = the Office Staff layout; door-to-door, technician and team pacers are unchanged
  let _list = opts.streams || [];
  // The Me pacer hands over its three views ready-made (opts.pickStreams: { new, total, renewal }), because a rep has
  // ONE goal and it belongs to one of them; the same dropdown picks which is shown (per Isaac, Dec 12 2026: "just match
  // the all pacer with the dropdown so reps can see how they are doing across multiple revenue fronts"). Until the
  // rep picks, it opens on the view that carries their goal (opts.pickDefault).
  if (opts.office && opts.pickStreams) { let stored = state._pacerPick; if (!stored) { try { stored = localStorage.getItem('ridd_pacer_pick'); } catch (e) { stored = null; } }
    const pick = (stored === 'new' || stored === 'total' || stored === 'renewal') ? stored : (opts.pickDefault || pacerPick());
    o.pick = _pacerPickSelect(pick); _list = [opts.pickStreams[pick] || _list[0]].filter(Boolean); }
  else if (opts.office && _list.length === 2 && _list[0].key === 'new' && _list[1].key === 'renewal') { const pick = pacerPick();
    o.pick = _pacerPickSelect(pick); _list = [pick === 'total' ? pacerTotalStream(_list[0], _list[1]) : pick === 'renewal' ? _list[1] : _list[0]]; }
  const streams = _list.map(s => _pacerStream(s, o));
  const side = _pacerSide(opts.side, o);
  const two = streams.length === 2 && wide;
  const body = side
    ? el('div', { class: 'grid', style: { gridTemplateColumns: wide ? 'minmax(0, 1.6fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: wide ? '0 28px' : '12px' } }, streams[0], side)
    : el('div', { class: 'grid', style: { gridTemplateColumns: two ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', columnGap: '32px', rowGap: '18px' } }, ...streams);
  return el('div', { class: 'card rev-goal-card', style: { padding: phone ? '14px' : '18px 20px' } },
    el('div', { class: 'flex items-center justify-between gap-2 flex-wrap', style: { marginBottom: '12px' } },
      // No descriptions on the card (per Isaac, Nov 7): the title, and the range toggle where there is one. The
      // subtitle and the goal formula live in the card's tooltip instead.
      el('div', { class: 'flex items-baseline gap-2 min-w-0 flex-wrap', title: [opts.subtitle, opts.note].filter(Boolean).join(' \u00b7 ') },
        el('span', { class: 'uppercase font-bold', style: { fontSize: '10px', letterSpacing: '.1em', color: 'var(--text)' } }, opts.title || 'Revenue Pacer')),
      // The New / Total / Renewal dropdown sits in the top right corner of the card (per Isaac, Dec 12 2026).
      o.pick || opts.rangeToggle ? el('div', { class: 'flex items-center gap-2 flex-wrap justify-end', 'data-pacer-corner': '1', style: { marginLeft: 'auto' } }, opts.rangeToggle ? _pacerRangeToggle(opts.rangeToggle) : null, o.pick || null) : null),
    body);
}
