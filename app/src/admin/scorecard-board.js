// ┌─ src/admin/scorecard-board.js ─────────────────────────────────────────
// │ The 1:1 accountability board (per Isaac, Nov 9): "an accountability
// │ place for TLs to make sure they are actually doing the recurring
// │ meetings they are supposed to do with their reps — simple, easy to use,
// │ moves the needle forward." Meetings are the headline; the scorecard is
// │ what gets reviewed inside the Review meeting.
// │   Each month, every Inside Sales / Loyalty rep owes two 1:1s with their
// │   TL: a Performance review (due by the 10th) and a Coaching session (due
// │   by the 25th). A chip per meeting: logged ✓, past due (red), coming up.
// │   Blocks are by department (a TL's reps = their department's reps),
// │   with the month's completion % and a six-month streak strip per block.
// │ Admins see every department, a TL theirs, a rep their own row plus the
// │ action items they own. Reads scorecard_meetings (openMeetingLogModal
// │ writes it); nothing new is stored.
// │ Part of the app.js bundle (app/src/bundle.order.js).
// └────────────────────────────────────────────────────────────────────────
const MEETING_DUE_DAY = { review: 10, coaching: 25 };
const _scbYm = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const _scbShift = (ym, n) => _scbYm(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
const _scbLbl = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' });
// One rep, one month: what was logged, what's late, what's still coming.
// A 1:1 is DONE when it is written up AND has its meeting date (per Isaac, Dec 3: "scorecards are done once the
// review is complete and the meeting date is complete"). The meeting date is the reviewed stamp on that month's
// scorecard. Months before MEETING_MET_FROM had no meeting-date box, so they still go by the write-up alone and no
// past month changes.
const MEETING_MET_FROM = '2026-12';
function _meetingMetOn(profileId, ym, kind) {
  const c = (state._scorecardData || {})[profileId + '|' + ym];
  const r = c ? c.reviewed : (state._scorecardMet || {})[profileId + '|' + ym];
  if (!r) return null;
  return kind === 'coaching' ? ((r.coaching && r.coaching.on) || null) : (r.on || null);
}
// The reviewed stamps for a span of months (the board only loads the selected month's scorecards; the six-month
// streak needs the others).
function loadScorecardMetCloud(fromYm, toYm) {
  const key = fromYm + '>' + toYm;
  if (state._scorecardMetKey === key) return;
  state._scorecardMetKey = key;
  if ((typeof DEMO !== 'undefined' && DEMO) || typeof supabase === 'undefined' || !supabase) return;
  Promise.resolve(supabase.from('scorecard_cards').select('profile_id, period, reviewed').gte('period', fromYm).lte('period', toYm))
    .then(({ data, error }) => { if (error) return; const out = {}; for (const r of (data || [])) if (r.reviewed) out[r.profile_id + '|' + r.period] = r.reviewed;
      state._scorecardMet = out; if (state.view === 'scorecards') mountApp(); })
    .catch(() => {});
}
// ┌─ Which month a review scores (per Isaac, Dec 4 2026) ────────────────────────────────────────────────────────────
// │ "the reviews in the current month are from the prior month": the review a lead holds in December (due the 10th)
// │ goes over NOVEMBER's scorecard, and December's coaching session follows up on that review.
// │   · A review row's `period` is the month it SCORES (it always was). From REVIEW_LAG_FROM on, the month it belongs
// │     to on the Scorecards table is the month after.
// │   · Reviews of October 2026 and earlier were held inside the month they scored, and stay there.
// │   · November 2026 is the hand-over month: a review of November dated December or later is December's review;
// │     one dated in November (including one logged late from November's row) is November's.
// └──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const REVIEW_LAG_FROM = '2026-12';   // first month on the table whose review scores the month before
const reviewScoreMonth = (boardYm) => (String(boardYm || '') >= REVIEW_LAG_FROM ? _scbShift(boardYm, -1) : boardYm);
function reviewBoardMonth(m) {
  const p = String((m && (m.period || m.meeting_date)) || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(p)) return p;
  const first = _scbShift(REVIEW_LAG_FROM, -1);
  if (p > first) return _scbShift(p, 1);
  // Which row it was logged from is the review's meeting date: logged from December's row it is dated this month, logged
  // from November's row it is dated November 1 (startNew). Going by the day it was typed in sent a November review
  // written in December to December's row, so November's row stayed open (per Isaac, Dec 16: Jackson logged the
  // meetings and set the dates and November still read not done).
  if (p === first) { const at = String((m && m.meeting_date) || (m && m.created_at) || '').slice(0, 7); return at >= REVIEW_LAG_FROM ? REVIEW_LAG_FROM : p; }
  return p;
}
const meetingIsAnnualMonth = (ym) => String(ym || '').slice(5, 7) === '12';
function meetingMonthStatus(profileId, ym) {
  const ms = meetingsFor(profileId);
  const today = new Date(), curYm = _scbYm(today), dom = today.getDate();
  const inMonth = (m) => (m.kind === 'review' ? reviewBoardMonth(m) : String(m.period || m.meeting_date || '').slice(0, 7)) === ym;
  const out = {};
  for (const kind of ['review', 'coaching']) {
    // December's coaching meeting IS the annual performance review (per Isaac, Dec 4 2026: "the coaching meeting in
    // december and december only is the annual performance review"). So in a December the coaching slot is filled by
    // that year's annual review, not by a coaching write-up.
    const hit = kind === 'coaching' && meetingIsAnnualMonth(ym) ? (typeof annualReviewFor === 'function' ? annualReviewFor(profileId, ym.slice(0, 4)) : null)
      : ms.filter(m => m.kind === kind && inMonth(m)).sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date)))[0] || null;
    const due = MEETING_DUE_DAY[kind];
    const met = _meetingMetOn(profileId, ym, kind);
    let st;
    if (hit && (ym < MEETING_MET_FROM || met)) st = 'done';
    else if (ym < curYm) st = 'missed';
    // Next month can be logged early: its review scores the month we are in (per Isaac, Dec 9: "they can technically
    // audit scores in january for december IN december"; then "im still not seeing the option to log like the prior
    // months"). It reads as due, never late. Anything further out is still a dash.
    else if (ym > curYm) st = ym === _scbShift(curYm, 1) ? 'due' : 'upcoming';
    else st = dom > due ? 'late' : 'due';
    out[kind] = { st, m: hit, met, due, daysLate: st === 'late' ? dom - due : 0 };
  }
  const last = ms[0] || null;
  // Days since the last 1:1 counts the "met on" dates in the date boxes too (per Isaac, Dec 14 2026: a rep marked Done
  // on 12/04 still read "No 1:1 in 43 days", because only written-up meetings were counted).
  const _lastOn = [last && last.meeting_date, out.review && out.review.met, out.coaching && out.coaching.met].filter(Boolean).map(d => String(d).slice(0, 10)).sort().pop() || null;
  out.last = last; out.daysSince = _lastOn ? _mtgDays(_lastOn) : null;
  out.openItems = last ? (last.action_items || []).filter(a => a && !a.done) : [];
  out.doneN = (out.review.st === 'done' ? 1 : 0) + (out.coaching.st === 'done' ? 1 : 0);
  return out;
}
// Completion for a set of reps in a month: logged ÷ owed (two per rep).
function meetingCompletion(profileIds, ym) {
  let done = 0, owed = profileIds.length * 2, late = 0;
  for (const id of profileIds) { const s = meetingMonthStatus(id, ym); done += s.doneN; if (s.review.st === 'late' || s.review.st === 'missed') late++; if (s.coaching.st === 'late' || s.coaching.st === 'missed') late++; }
  return { done, owed, late, pct: owed ? done / owed : null };
}

// Layout (per Isaac, Dec 3 — "clean up this screen and simplify it"): one summary strip with the filters at its right
// end, then a plain table per department. The due dates are in the column headers, not on every row; a cell only
// speaks when there is something to say (logged, late, an open item, a score); the row opens the scorecard.
function scorecardBoard({ roster, isAdmin, canScoreRoster, isAllDepts, dept, period, tplFor, upsertCard, allProfiles, controls, former }) {
  const ym = period, curYm = _scbYm(new Date());
  // The month this table's review scores (the month before, from December 2026), and its name for the headers.
  const sm = reviewScoreMonth(ym), smName = new Date(Number(sm.slice(0, 4)), Number(sm.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' });
  const upsertSm = sm === ym ? upsertCard : (pid, patch) => scorecardUpsertCard(pid, sm, patch);
  loadScorecardMetCloud(_scbShift(ym, -5), ym);
  const muted = { color: 'var(--text-muted)' };
  const depts = isAllDepts ? SCORECARD_DEPTS : SCORECARD_DEPTS.filter(d => d.id === dept);
  const leadsOf = (d) => (allProfiles || []).filter(p => p.is_active !== false && typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role) && scorecardDeptOf(p) === d);
  const C = { done: '#3E5A3A', late: '#DC2626', missed: '#DC2626', due: '#A9441F', upcoming: 'var(--text-muted)' };
  const COLS = 'minmax(170px, 1.2fr) minmax(216px, 1.1fr) minmax(216px, 1.1fr) minmax(120px, 1fr) minmax(150px, 1.5fr) 70px';   // Rep · Review · Coaching · Focus areas · Rep goals · Score
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const thenActive = (p) => !!p && p.is_active === false && !!p.inactive_at && ym < String(p.inactive_at).slice(0, 7);   // inactive now, but still active in the month shown
  // "Reviewed with agent" stamps live on the month's scorecard: the review's as { on, by } (as it always was), the
  // coaching session's beside it as { coaching: { on, by } }.
  const cardOf = (p) => (state._scorecardData || {})[p.id + '|' + ym] || null;
  const rvOf = (p, kind) => { const r = cardOf(p) && cardOf(p).reviewed; if (!r) return null; return kind === 'coaching' ? (r.coaching || null) : (r.on ? { on: r.on, by: r.by } : null); };
  const rvSet = (p, kind, val) => { const r = Object.assign({}, (cardOf(p) && cardOf(p).reviewed) || {});
    if (kind === 'coaching') { if (val) r.coaching = val; else delete r.coaching; } else if (val) { r.on = val.on; r.by = val.by; } else { delete r.on; delete r.by; }
    upsertCard(p.id, { reviewed: (r.on || r.coaching) ? r : null });
    // Entering the review's meeting date locks the scorecard that review scored (per Isaac, Dec 4: "just make it
    // automatic"). The rep has seen it by then. Clearing the date does not unlock it; a lead or admin unlocks it on the
    // scorecard when an edit is needed.
    if (kind !== 'coaching' && val) { const c = (state._scorecardData || {})[p.id + '|' + sm];
      if (c && !c.finalized) upsertSm(p.id, { finalized: { on: new Date().toISOString().slice(0, 10), by: (state.profile && state.profile.full_name) || '', auto: true } }); }
    mountApp(); };
  // One meeting cell (per Isaac, Dec 3: "put the 2 meeting date boxes on the main table ... the TLs will do the reviews
  // and not necessarily meet with them right after"). Two separate things sit side by side:
  //   the write-up  : "+ Log" until the lead has written it, then "Done" (opens the scorecard; renamed from "Written" per Isaac, Dec 4); late / missed in red
  //   the meeting   : a date box for the day it was gone over with the rep. A date here IS "reviewed with agent"
  //                   (stored on the month's scorecard as before); clearing the date clears it.
  const cell = (kind, s, profile, d) => {
    const annual = kind === 'coaching' && meetingIsAnnualMonth(ym);
    const k = annual ? { label: 'Annual performance review', desc: 'December\u2019s coaching meeting is the annual performance review' } : MEETING_KINDS[kind]; const x = s[kind];
    // A rep who has since gone inactive owes nothing new: what was written stays, an unwritten meeting is just a dash.
    if (profile.is_active === false && !thenActive(profile) && !x.m) return el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, '\u2014');
    if (x.st === 'upcoming') return el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, '—');
    const open = () => annual ? openAnnualReviewModal(profile, ym.slice(0, 4), canScoreRoster) : x.m ? openScorecardDetailModal(profile, sm, tplFor(profile), upsertSm, canScoreRoster)   /* a finished one opens the scorecard with everything on it, not the 1:1 history pop-up (per Isaac, Dec 4) */
      : openMeetingLogModal(profile, d, tplFor(profile), canScoreRoster, { startKind: kind, period: kind === 'review' ? sm : ym });   // a review scores the month before; coaching belongs to this month
    const rv = rvOf(profile, kind), who = profile.full_name || 'the agent';
    const pill = (txt, style, tip) => el('button', { class: 'rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap' + (canScoreRoster || x.m ? '' : ' cursor-default'), style: Object.assign({ background: 'transparent' }, style), title: tip,
      onclick: canScoreRoster || x.m ? stop(open) : (e) => e.stopPropagation() }, txt);
    const overdue = x.st === 'late' || x.st === 'missed';
    const writeUp = x.m ? pill('✓ Done', { color: C.done, background: 'color-mix(in srgb, ' + C.done + ' 16%, transparent)' }, k.label + ' done ' + _mtgFmt(x.m.meeting_date) + ' · open the scorecard')
      : overdue ? pill(x.st === 'late' ? x.daysLate + 'd late' : 'Missed', { background: 'rgba(220,38,38,.12)', color: C.late }, canScoreRoster ? 'Write up the ' + k.label.toLowerCase() + ' now' : k.desc)
      : canScoreRoster ? pill('+ Log', { border: '1.5px solid var(--text)', color: 'var(--text)', fontWeight: '700' }, 'Write up the ' + k.label.toLowerCase())
      : el('span', { class: 'text-[11px]', style: muted }, 'Not yet');
    const met = canScoreRoster
      ? el('input', { type: 'date', value: rv && rv.on ? String(rv.on).slice(0, 10) : '', 'aria-label': 'Date the ' + k.label.toLowerCase() + ' was held with ' + who,
          title: rv && rv.on ? 'Met with ' + who + (rv.by ? ' · entered by ' + rv.by : '') + ' · clear the date to undo' : 'The day you met with ' + who + ' for this ' + k.label.toLowerCase(),
          class: 'rounded-full border px-2.5 py-0.5 text-[11px] tabular-nums' /* a pill, like the + Log beside it (per Isaac, Dec 11 2026) */, style: { borderColor: rv ? C.done : x.m && overdue ? C.late : 'var(--border-2)', background: 'var(--card)', color: rv ? C.done : 'var(--text)', fontWeight: rv ? '700' : '400', width: '128px' },
          onclick: (e) => e.stopPropagation(), onchange: (e) => rvSet(profile, kind, e.target.value ? { on: e.target.value, by: (state.profile && state.profile.full_name) || '' } : null) })
      : el('span', { class: 'text-[11px] font-semibold whitespace-nowrap', style: rv ? { color: C.done } : muted }, rv && rv.on ? 'Met ' + new Date(String(rv.on).slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }) : 'Not met yet');
    // The write-up mark sits in a fixed-width slot so the date boxes line up down the column whatever the mark says
    // (a tick, "+ Log", "12d late", "Missed"). Per Isaac, Dec 4: a tick alone, no "Done".
    return el('div', { class: 'flex items-center gap-1.5', style: { justifySelf: 'start' } }, el('div', { class: 'flex items-center', style: { width: '76px', flexShrink: '0' } }, writeUp), met);   // 76px: room for "✓ Done" (per Isaac, Dec 12 2026, board mockup A; the date box beside it stays, since the meeting and its write-up happen on different days)
  };
  const streak = (ids) => {
    // The whole year of the month picked, January to December (per Isaac, Dec 14 2026: "why arent we showing the full
    // year of months its just jul through dec showing"). It was the six months ending at the selected one. On a phone
    // the twelve sit in one full-width row.
    const months = []; for (let i = 1; i <= 12; i++) months.push(ym.slice(0, 4) + '-' + String(i).padStart(2, '0'));
    return el('div', { 'data-scb-months': '1', class: _scPhone ? '' : 'flex items-center gap-1', style: _scPhone ? { display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: '3px', width: '100%' } : {}, title: ym.slice(0, 4) + ' by month: green = every 1:1 logged, amber = at least half, red = less than half' },
      ...months.map(m => { const c = meetingCompletion(ids, m); const future = m > curYm; const full = c.pct != null && c.pct >= 0.999, half = c.pct != null && c.pct >= 0.5;
        // A strip of month pills (per Isaac, Dec 12 2026, board mockup A) in place of the dots: same three readings by
        // colour (every 1:1 logged, at least half, less), the selected month outlined.
        const col = future ? 'var(--text-subtle)' : full ? C.done : half ? C.due : C.late;
        return el('span', { title: _scbLbl(m) + ': ' + c.done + ' of ' + c.owed, 'data-scb-month': m, class: 'uppercase tabular-nums', style: { padding: _scPhone ? '4px 0' : '3px 7px', textAlign: 'center', borderRadius: '6px', fontSize: _scPhone ? '8px' : '9px', fontWeight: '700', letterSpacing: _scPhone ? '.02em' : '.06em', color: col, background: future ? 'var(--card-2)' : 'color-mix(in srgb, ' + col + ' 14%, transparent)', boxShadow: m === ym ? 'inset 0 0 0 1.5px var(--text)' : 'none' } }, _scbLbl(m)); }));
  };
  const scoreOf = (profile) => { const c = (state._scorecardData || {})[profile.id + '|' + sm]; const s = c ? computeScorecardScore(c, tplFor(profile), sm, profile.id) : null; return s && s.coverage > 0 ? s.final : null; };   // the month being reviewed
  const th = (t, sub) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, t, sub ? el('span', { class: 'normal-case tracking-normal font-normal' }, ' · ' + sub) : null);
  const _scPhone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  const head = () => el('div', { class: 'grid items-center gap-3 px-4 py-1.5 border-t', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card-2)' } },
    th('Rep'), th(sm !== ym ? 'Review of ' + smName : 'Review', 'due the ' + MEETING_DUE_DAY.review + 'th'), th(meetingIsAnnualMonth(ym) ? 'Annual review' : 'Coaching', 'due the ' + MEETING_DUE_DAY.coaching + 'th'), th('Focus areas'), th('Rep goals'), el('div', { class: 'text-right' }, th(sm !== ym ? smName + ' score' : 'Score')));
  const row = (profile, d) => {
    const s = meetingMonthStatus(profile.id, ym);
    // No score on the board until that month's review has been written up (per Isaac, Dec 9: "dont post a score until the
    // full performance score is reviewed"). Before that the number is half-filled (a rate with no audits, say) and reads as final.
    const sc = s.review && s.review.m ? scoreOf(profile) : null;
    const open = s.openItems.length;
    const stale = s.last && s.daysSince > 31;   // only said when it has been more than a month
    const _open = () => openScorecardDetailModal(profile, sm, tplFor(profile), upsertSm, canScoreRoster);
    const _kids = [
      el('div', { class: 'flex items-center gap-2.5 min-w-0' },
        avatarNode(profile.avatar_url, profile.initials || (profile.full_name || '?').slice(0, 2), 'w-7 h-7 text-[10px]'),
        el('div', { class: 'min-w-0' },
          el('div', { class: 'text-sm font-bold truncate' }, profile.full_name || '—'),
          profile.is_active === false ? el('div', { class: 'text-[10px] font-semibold', style: muted }, 'Inactive') : stale ? el('div', { class: 'text-[10px]', style: { color: C.due } }, 'No 1:1 in ' + s.daysSince + ' days') : null)),
      cell('review', s, profile, d), cell('coaching', s, profile, d),
      // Focus areas the lead picked on the review's Overview step (per Isaac, Dec 3 — in place of open items).
      (() => { const f = (s.review.m && Array.isArray(s.review.m.focus) ? s.review.m.focus : []).filter(Boolean); if (!f.length) return el('span', {});
        return el('div', { class: 'flex items-center gap-1 min-w-0', title: f.join(' \u00b7 ') }, ...f.slice(0, 2).map(t => el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold truncate', style: { background: 'rgba(223,100,58,.12)', color: '#DF643A', maxWidth: '110px' } }, t)),
          f.length > 2 ? el('span', { class: 'text-[10px]', style: muted }, '+' + (f.length - 2)) : null); })(),
      // Rep goals from the review's Overview step (per Isaac, Dec 4), two lines at most; hover for all of it.
      (() => { const rv = s.review.m; if (!rv || !rv.notes || typeof _mtgNotesParse !== 'function') return el('span', {});
        const t0 = tplFor(profile) || {}, labels = [...(t0.metrics || []).filter(x => x.source === 'manual').map(x => x.label), 'Attendance', 'Rep Goals'];
        const g = String(_mtgNotesParse(rv.notes, labels)['Rep Goals'] || '').trim(); if (!g) return el('span', {});
        return el('div', { class: 'text-[11px] min-w-0', title: g, style: { display: '-webkit-box', WebkitLineClamp: '2', WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: '1.3' } }, g); })(),
      sc != null ? el('div', { class: 'font-display tabular-nums text-right', 'data-scb-score': '1', style: { fontSize: '22px', lineHeight: '1', color: scorecardBand(sc).color }, title: 'Scorecard composite for ' + sm }, fmtScore(sc, 1)) : el('span', {})];
    // Phone: one stacked block per rep, nothing to scroll sideways (phone pass, Dec 11 2026). Same cells, same clicks.
    if (_scPhone) { const lab = (t) => el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: Object.assign({ width: '70px', flexShrink: '0' }, muted) }, t);
      _kids[0].style.flex = '1 1 0';
      return el('div', { 'data-sc-phone': 'meet', class: 'px-4 py-3 border-t cursor-pointer', style: { borderColor: 'var(--border)', background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: '8px' }, onclick: _open },
        el('div', { class: 'flex items-center gap-2.5 min-w-0' }, _kids[0], _kids[5]),
        el('div', { class: 'flex items-center gap-2' }, lab('Review'), _kids[1]),
        el('div', { class: 'flex items-center gap-2' }, lab(meetingIsAnnualMonth(ym) ? 'Annual' : 'Coaching'), _kids[2]),
        _kids[3].childNodes.length ? _kids[3] : null, _kids[4].childNodes.length ? _kids[4] : null); }
    return el('div', { class: 'grid items-center gap-3 px-4 py-3 border-t cursor-pointer transition hover:brightness-95', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card)' },
      title: 'Open ' + (profile.full_name || 'this rep') + '’s scorecard', onclick: _open }, ..._kids);
  };
  const table = (reps, deptOf) => _scPhone ? el('div', {}, ...reps.map(p => row(p, deptOf(p)))) : el('div', { style: { overflowX: 'auto' } }, el('div', { style: { minWidth: '1040px' } }, head(), ...reps.map(p => row(p, deptOf(p)))));
  const blockHead = (title, sub, ids) => { const c = meetingCompletion(ids, ym);
    return el('div', { class: 'px-4 py-2.5 flex items-center gap-3 flex-wrap' },
      el('div', { class: 'min-w-0' }, el('div', { class: 'font-display uppercase', style: { fontSize: '22px', lineHeight: '1.1' } }, title), sub ? el('div', { class: 'text-[11px]', style: muted }, sub) : null),
      el('div', { class: 'ml-auto flex items-center gap-3 flex-wrap' },
        c.owed > 0 ? el('div', { 'data-scb-prog': '1', style: { width: '140px', height: '8px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden' } }, el('div', { style: { width: Math.round(Math.min(1, c.done / c.owed) * 100) + '%', height: '100%', borderRadius: '999px', background: c.pct >= 0.999 ? C.done : c.late ? C.late : C.due } })) : null,
        el('div', { class: 'text-[12px] font-bold tabular-nums whitespace-nowrap', style: { color: c.pct == null ? 'var(--text)' : c.pct >= 0.999 ? C.done : c.late ? C.late : C.due }, title: '1:1s done this month (written up and met), of the two each rep owes' }, c.done + ' of ' + c.owed + ' done'),
        streak(ids))); };

  const out = el('div', { class: 'flex flex-col gap-4' });
  // ── One strip for the month: the counts on the left, the filters on the right. ──
  const hasWork = (p) => { const c = (state._scorecardData || {})[p.id + '|' + ym];
    if (c && (c.finalized || c.reviewed || String(c.notes || '').trim() || Object.keys(c.metrics || {}).length || Object.keys(c.attendance || {}).length)) return true;
    if ((((state._scorecardAudits || {})[p.id + '|' + ym]) || []).length) return true;
    return meetingsFor(p.id).some(m => String(m.period || m.meeting_date || '').slice(0, 7) === ym); };
  // Per Isaac, Dec 18 2026: a rep who has since gone inactive is shown only in months where something was recorded for them; the months after they were marked inactive they fall off, and so do empty months before.
  const shownThen = (p) => thenActive(p) && hasWork(p);
  const ids = roster.concat((former || []).filter(shownThen)).map(p => p.id);   // incl. reps since gone inactive who were still active this month
  const tot = meetingCompletion(ids, ym);
  const reviews = ids.filter(id => meetingMonthStatus(id, ym).review.st === 'done').length, coachings = ids.filter(id => meetingMonthStatus(id, ym).coaching.st === 'done').length;
  const openAll = ids.reduce((a, id) => a + meetingMonthStatus(id, ym).openItems.length, 0);
  const stat = (label, value, color) => el('div', { class: 'flex items-baseline gap-1.5 whitespace-nowrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, label),
    el('span', { class: 'text-sm font-black tabular-nums', style: color ? { color } : {} }, value));
  // On a phone the dropdowns lead the strip (per Isaac, Dec 14 2026: "can you fit the dropdowns up at the top?").
  if (controls) out.append(el('div', { class: 'px-1 pb-2 flex items-center gap-x-6 gap-y-2 flex-wrap border-b', style: { borderColor: 'var(--border)' } },   // no card, so no black bar: the plain row Competitions and Commissions use (per Isaac, Dec 17 2026)
    _scPhone && controls ? el('div', { 'data-scb-controls': 'top', style: { width: '100%' } }, controls) : null,
    // (The Reviews / Coaching / Past due / Open items counts are gone — per Isaac, Dec 17 2026.)
    controls && !_scPhone ? el('div', { class: 'ml-auto' }, controls) : null));

  // Reps who have since gone inactive (per Isaac, Dec 4: "some reps get performance reviews and coaching done but then
  // they go inactive"). Their work is kept and still shown in the months they have any: a scorecard, an audited call
  // or a written 1:1 in THIS month puts them at the foot of their department, marked Inactive. They are left out of
  // every count (done, past due, the streak), and a month with nothing saved for them does not list them at all.
  // When the day they went inactive is known (profiles.inactive_at, stamped by the database from Dec 4 2026), the rule
  // is Isaac's: "stop displaying them from the current month they were marked as inactive". Every month BEFORE that
  // month they are on the table like any other rep and counted, because they were active then. From that month on
  // they are only listed if something was already saved for them in it, and never counted. With no date on file
  // (anyone marked inactive before the column existed) it is the saved-work rule for every month.
  const formerThen = (former || []).filter(shownThen);
  const formerHere = (former || []).filter(p => !shownThen(p) && hasWork(p)).sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  // ── Blocks by department (a TL's reps). ──
  const isLead = (p) => typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role);
  for (const d of depts) {
    const reps = roster.concat(formerThen).filter(p => scorecardDeptOf(p) === d.id && !isLead(p));   // a TL's own 1:1 is with an admin — their block below
    const gone = formerHere.filter(p => scorecardDeptOf(p) === d.id);
    if (!reps.length && !gone.length) continue;
    const leads = leadsOf(d.id);
    const order = (p) => { const s = meetingMonthStatus(p.id, ym); const w = (x) => x.st === 'late' || x.st === 'missed' ? 0 : x.st === 'due' ? 1 : x.st === 'done' ? 3 : 2; return Math.min(w(s.review), w(s.coaching)); };
    reps.sort((a, b) => order(a) - order(b) || String(a.full_name || '').localeCompare(String(b.full_name || '')));
    out.append(el('div', { class: 'card overflow-hidden' },
      // (The "TL: name \u00b7 n reps" line under the department name is gone, per Isaac Dec 4. A department with no team lead still says so.)
      blockHead(d.label, leads.length ? '' : 'No team lead assigned \u2014 give someone the TL role in Settings \u2192 Users', reps.map(p => p.id)),
      table(reps.concat(gone), () => d.id)));
  }

  // ── Team leads: their own 1:1s are with an admin (admins only). ──
  const tls = isAdmin ? roster.filter(isLead) : [];
  if (tls.length) out.append(el('div', { class: 'card overflow-hidden' },
    blockHead('Team leads', 'Their 1:1s are with you · ' + tls.length + ' TL' + (tls.length === 1 ? '' : 's'), tls.map(p => p.id)),
    table(tls, (p) => scorecardDeptOf(p))));

  // ── A rep's own view: their row, plus the action items they own. ──
  if (!canScoreRoster && roster.length) {
    const p = roster[0]; const s = meetingMonthStatus(p.id, ym);
    if (s.openItems.length) out.append(el('div', { class: 'card p-4' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-2', style: muted }, 'Your open action items'),
      ...s.openItems.map(a => el('div', { class: 'text-xs py-1 border-t', style: { borderColor: 'var(--border)' } }, '• ' + a.text + (a.carried_from ? '  (since ' + _mtgFmt(a.carried_from) + ')' : '')))));
    if (s.last && (s.last.notes || s.last.wins)) out.append(el('div', { class: 'card p-4' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-2', style: muted }, 'From your last 1:1 · ' + _mtgFmt(s.last.meeting_date)),
      s.last.wins ? el('div', { class: 'text-xs mb-1' }, el('span', { class: 'font-bold', style: { color: C.done } }, 'Wins: '), s.last.wins) : null,
      s.last.notes ? el('div', { class: 'text-xs whitespace-pre-wrap' }, s.last.notes) : null));
  }
  return out;
}

// ┌─ Annual performance review (per Isaac, Dec 3 2026) ──────────────────────
// │ "An accumulation of the monthly performance scores into an annual one",
// │ reviewed in a meeting with the rep, their team lead and (today) the CMO.
// │ Annual raises will be based on this meeting, so the number is kept plain:
// │   annual score = the average of the monthly scorecard scores on file for
// │   the year (each month's saved final score). Months with no scorecard are
// │   left out, not counted as 0, and the review says how many months it is
// │   built on and how many of those are finalized (locked).
// │ There is NO raise formula here: none has been given. The review records
// │ the meeting; what a score is worth is decided outside the app for now.
// │ The meeting is saved in scorecard_meetings as kind 'annual', period 'YYYY'
// │ (no table change): strengths in `wins`, the other sections as headed
// │ paragraphs in `notes`, the annual score at the time in `score_snapshot`.
// └─────────────────────────────────────────────────────────────────────────
const ANNUAL_NOTE_LABELS = ['Attended by', 'Areas to grow', 'Goals for next year', 'Other notes'];
// ── Goals for next year, as a checklist (per Isaac, Dec 17 2026) ────────────────────────────────────────────────────────
// The annual review's "Goals for next year" box is a list of goals, each with a checkbox. Saved in the same notes field
// under the same heading, one goal per line: "[ ] goal" or "[x] goal" (a plain line from before this change is a goal not yet
// done), so no table change. The monthly review's Overview step shows the same list for the year after the annual review
// (scorecardGoalsFor), and ticking a box there saves it back onto the annual review (scorecardToggleAnnualGoal).
function scorecardGoalsParse(txt) {
  return String(txt || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const mm = /^\[( |x|X)\]\s*(.*)$/.exec(l); return mm ? { done: mm[1].toLowerCase() === 'x', t: mm[2].trim() } : { done: false, t: l.replace(/^[-\u2022*]\s+/, '') }; }).filter(g => g.t);
}
function scorecardGoalsCompose(items) { return (items || []).filter(g => String(g.t || '').trim()).map(g => '[' + (g.done ? 'x' : ' ') + '] ' + String(g.t).trim().replace(/\s*\n\s*/g, ' ')).join('\n'); }
function _annualNoteLabels(profile) { const dept = scorecardDeptOf(profile); return [...((scorecardTplFor(getScorecardTemplate(dept), '2026-12') || {}).metrics || []).map(x => x.label), ...ANNUAL_NOTE_LABELS]; }
// The goals set at the annual review of `annualYear` for this rep → { meeting, items } | null.
function scorecardGoalsFor(profile, annualYear) {
  const ann = annualReviewFor(profile.id, annualYear); if (!ann) return null;
  const items = scorecardGoalsParse(_mtgNotesParse(ann.notes, _annualNoteLabels(profile))['Goals for next year']);
  return items.length ? { meeting: ann, items } : null;
}
async function scorecardToggleAnnualGoal(profile, annualYear, idx, done) {
  const ann = annualReviewFor(profile.id, annualYear); if (!ann) return false;
  const labels = _annualNoteLabels(profile), N = _mtgNotesParse(ann.notes, labels), items = scorecardGoalsParse(N['Goals for next year']);
  if (!items[idx]) return false; items[idx].done = !!done; N['Goals for next year'] = scorecardGoalsCompose(items);
  const next = Object.assign({}, ann, { notes: _mtgNotesCompose(Object.assign({ _other: '' }, N), labels) });
  return await saveScorecardMeeting(next);
}
function annualReviewFor(profileId, year) { return (typeof _mtgAll === 'function' ? _mtgAll() : []).find(m => m.profile_id === profileId && m.kind === 'annual' && String(m.period) === String(year)) || null; }
function scorecardRowSections(r, aud) { const d = r.data || {}, tpl = scorecardTplFor(getScorecardTemplate(r.dept || 'inside_sales'), r.period), out = {}, mt = d.metrics || {};
    for (const m of (tpl.metrics || [])) { let score = null, rate = null; const b = d.breakdown ? d.breakdown[m.id] : null;
      if (b != null && Number.isFinite(Number(b))) { score = Number(b); const rt = d.rates ? d.rates[m.id] : null; if (rt != null && Number.isFinite(Number(rt))) rate = Number(rt); }
      else if (m.source === 'attendance') { const a = computeAttendanceScore(d.attendance || {}, tpl.attendance, r.period, r.profile_id); if (Number.isFinite(a)) score = a; }
      else { const isRate = scorecardIsRateMetric(m.id, r.period), ov = isRate ? scorecardRateOverride({ metrics: mt }, m.id) : null;
        let v = ov != null ? ov : (mt[m.id] == null || mt[m.id] === '' ? NaN : Number(mt[m.id]));
        if (!Number.isFinite(v) && (m.id === 'audit' || m.id === 'accuracy')) { const xs = (aud || {})[m.id] || []; if (xs.length) v = Math.round(xs.reduce((x, y) => x + y, 0) / xs.length * 10) / 10; }
        if (Number.isFinite(v)) { if (isRate) { rate = v; score = scorecardRateScore(v); } else score = v; } }
      if (score != null) out[m.id] = { score, rate }; }
    return out;
}
// One rep's scorecard for one month, straight from what was saved (for "last month" on the review's Overview step, per
// Isaac Dec 4). → state._scorecardPrevM['<id>|<ym>'] = { score, sec } | {} when there is none. Calls onDone when it lands.
function loadScorecardMonthOf(profileId, ym, onDone) {
  const M = state._scorecardPrevM || (state._scorecardPrevM = {}), key = profileId + '|' + ym;
  if (M[key] !== undefined) return;
  M[key] = null;
  if ((typeof DEMO !== 'undefined' && DEMO) || typeof supabase === 'undefined' || !supabase) { M[key] = {}; return; }
  Promise.all([supabase.from('scorecard_cards').select('profile_id, period, dept, final_score, data').eq('profile_id', profileId).eq('period', ym).maybeSingle(),
    supabase.from('call_audits').select('call_score, accuracy_score').eq('profile_id', profileId).eq('period', ym)])
    .then(([card, audits]) => { const A = { audit: [], accuracy: [] };
      if (!audits.error) for (const a of (audits.data || [])) { if (a.call_score != null && Number.isFinite(Number(a.call_score))) A.audit.push(Number(a.call_score)); if (a.accuracy_score != null && Number.isFinite(Number(a.accuracy_score))) A.accuracy.push(Number(a.accuracy_score)); }
      const r = !card.error && card.data ? card.data : null; let sec = {}; try { sec = r ? scorecardRowSections(r, A) : {}; } catch (e) { sec = {}; }
      M[key] = r ? { score: r.final_score == null ? null : Number(r.final_score), sec } : {};
      if (typeof onDone === 'function') onDone(); })
    .catch(() => { M[key] = {}; });
}
// The year's monthly scores from the cloud (every month, not only the ones opened this session).
function loadScorecardYearCloud(year, force) {
  state._scorecardYearData = state._scorecardYearData || {};
  if (state._scorecardYearData[year] !== undefined && !force) return;
  state._scorecardYearData[year] = null;
  if ((typeof DEMO !== 'undefined' && DEMO) || typeof supabase === 'undefined' || !supabase) { state._scorecardYearData[year] = {}; return; }
  // Each month's section scores (per Isaac, Dec 3: "take the averages of all their scores and use each section as a
  // talking point"). A month saved since Dec 3 2026 carries its own section breakdown. An older month is rebuilt only
  // from what was saved: the typed number, the attendance counts, and that month's audited calls. A section with
  // nothing saved for a month is left out of the average, never counted as 0.
  const secOf = scorecardRowSections;
  Promise.all([supabase.from('scorecard_cards').select('profile_id, period, dept, final_score, finalized, data').gte('period', year + '-01').lte('period', year + '-12'),
    supabase.from('call_audits').select('profile_id, period, call_score, accuracy_score').gte('period', year + '-01').lte('period', year + '-12')])
    .then(([cards, audits]) => { const out = {}, A = {};
      if (!audits.error) for (const a of (audits.data || [])) { const k = a.profile_id + '|' + a.period, o = A[k] || (A[k] = { audit: [], accuracy: [] });
        if (a.call_score != null && Number.isFinite(Number(a.call_score))) o.audit.push(Number(a.call_score)); if (a.accuracy_score != null && Number.isFinite(Number(a.accuracy_score))) o.accuracy.push(Number(a.accuracy_score)); }
      if (!cards.error) for (const r of (cards.data || [])) { let sec = {}; try { sec = secOf(r, A[r.profile_id + '|' + r.period]); } catch (e) { sec = {}; }
        out[r.profile_id + '|' + r.period] = { score: r.final_score == null ? null : Number(r.final_score), finalized: !!r.finalized, sec }; }
      // Every audited call of the year by rep, for the annual review's synopsis (annualSynopsisOf).
      const AU = {}; for (const k in A) { const pid = k.split('|')[0], o = AU[pid] || (AU[pid] = { audit: [], accuracy: [] }); o.audit.push(...A[k].audit); o.accuracy.push(...A[k].accuracy); }
      (state._scorecardYearAud = state._scorecardYearAud || {})[year] = AU;
      state._scorecardYearData[year] = out; if (state.view === 'scorecards') mountApp(); })
    .catch(() => { state._scorecardYearData[year] = {}; });
}
// The year in numbers for the annual review (per Isaac, Dec 14 2026: "we should be able to pull a synopsis of the rep's
// annual stats into these metrics here. We shouldnt have to fill them in"). One line per scorecard section, read
// straight from the sources and not from saved scorecards, for January through November (the review's year):
//   close_pct  Plaibook sold \u00f7 qualified for the rep, the months added up (app_settings.close_rates_dept \u2192 reps)
//   save_pct   RevHawk saves \u00f7 (saves + cancels), the months added up (app_settings.save_rates)
//   audit / accuracy   the audited calls on file for the year (call_audits)
//   indicators the rep's FieldRoutes new sales: count, revenue, ACV, multi-year %, recurring mix %, attrition
// A source with nothing for the rep gives no line; nothing is estimated. → { [metric id]: text }.
// YTD (per Isaac, Dec 30 2026: "those numbers on the annual performance reviews should be YTD numbers"): the review's
// numbers run Jan 1 through today in the current year, and the whole year for a past year.
function annualYtdEnd(year) { const now = new Date(); return Number(year) >= now.getFullYear() ? now : new Date(Number(year), 11, 31, 23, 59, 59); }
function annualSynopsisOf(profile, year) {
  const out = {}, nm = String((profile && profile.full_name) || ''), norm = (n) => String(n || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' '), key = norm(nm);
  const _ytd = annualYtdEnd(year), _ytdLbl = _ytd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), yms = Array.from({ length: _ytd.getMonth() + 1 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')), p1 = (v) => (v * 100).toFixed(1) + '%', int = (v) => Math.round(v).toLocaleString('en-US');
  try { const CR = typeof _closeRatesDeptStore === 'function' ? _closeRatesDeptStore() : null; let sold = 0, q = 0, n = 0;
    for (const ym of yms) { const reps = CR && CR.months && CR.months[ym] && CR.months[ym].reps; if (!reps) continue; for (const k in reps) if (norm(reps[k].name || k) === key) { sold += Number(reps[k].sold) || 0; q += Number(reps[k].qualified) || 0; n++; } }
    if (q > 0) out.close_pct = 'Close rate ' + p1(sold / q) + ' \u00b7 ' + int(sold) + ' sold of ' + int(q) + ' qualified leads \u00b7 Plaibook, ' + n + ' month' + (n === 1 ? '' : 's'); } catch (e) { /* no line */ }
  try { const SV = typeof _saveRatesStore === 'function' ? _saveRatesStore() : null; let sv = 0, cx = 0, n = 0;
    for (const ym of yms) { const reps = SV && SV.months && SV.months[ym] && SV.months[ym].reps; if (!reps) continue; for (const k in reps) if (norm((reps[k] && reps[k].name) || k) === key) { sv += Number(reps[k].saves) || 0; cx += Number(reps[k].cancels) || 0; n++; } }
    if (sv + cx > 0) out.save_pct = 'Save rate ' + p1(sv / (sv + cx)) + ' \u00b7 ' + int(sv) + ' saves, ' + int(cx) + ' cancels \u00b7 RevHawk, ' + n + ' month' + (n === 1 ? '' : 's'); } catch (e) { /* no line */ }
  try { const AU = ((state._scorecardYearAud || {})[year] || {})[profile.id], av = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    // Each section gets its own line (per Isaac's Dec 14 screenshot: Call Audits and Accuracy both read the combined line).
    // Where the scorecard has no Accuracy section (Indicators months), the accuracy checks ride on the Call Audits line.
    if (AU && (AU.audit.length || AU.accuracy.length)) { const c = AU.audit.length ? int(AU.audit.length) + ' audited call' + (AU.audit.length === 1 ? '' : 's') + ', average ' + av(AU.audit).toFixed(1) : '', ac = AU.accuracy.length ? int(AU.accuracy.length) + ' accuracy check' + (AU.accuracy.length === 1 ? '' : 's') + ', average ' + av(AU.accuracy).toFixed(1) : '';
      let hasAcc = false; try { hasAcc = ((scorecardTplFor(getScorecardTemplate(scorecardDeptOf(profile)), year + '-12') || {}).metrics || []).some(x => x.id === 'accuracy'); } catch (e) { hasAcc = false; }
      if (hasAcc) { if (c) out.audit = c; if (ac) out.accuracy = ac; } else { const t = [c, ac].filter(Boolean).join(' \u00b7 '); if (t) out.audit = t; } } } catch (e) { /* no line */ }
  // Indicators: the player card's own numbers and rules (per Isaac, Dec 29 2026: the review read different numbers from the
  // player card). The same sales set (indicatorSales, every department), the same definitions (METRIC_DEFS): new sales
  // with add-ons in and renewals out, revenue as FieldRoutes shows it today, Recurring ACV, Multi-Year %, Attrition
  // (no 3-day ROR) and Renewal Attrition. January through November by sold date.
  try { if (typeof indicatorSales === 'function' && (state._indicatorRawSales || []).length) {
      const keep = state.indicatorDept; let rows = []; try { state.indicatorDept = 'all'; rows = indicatorSales() || []; } finally { state.indicatorDept = keep; }
      const canon = (n) => typeof getCanonicalRepName === 'function' ? getCanonicalRepName(n) : n, lo = new Date(year, 0, 1), hi = _ytd;
      const mine = rows.filter(x => { if (norm(canon(x.rep)) !== key) return false; const d = typeof _parseSlashDate === 'function' ? _parseSlashDate(x.dateSold) : null; return !!d && d >= lo && d <= hi; });
      const isRen = (x) => typeof _indicatorIsRenewal === 'function' && _indicatorIsRenewal(x), neu = mine.filter(x => !isRen(x));
      const n = neu.length, rev = neu.reduce((t, x) => t + (Number(x.contractValue) || 0), 0), acv = typeof indAcvSplit === 'function' ? indAcvSplit(neu).acv : 0;
      let tw = 0, mu = 0; for (const x of neu) { const b = typeof myBucketOf === 'function' ? myBucketOf(x) : null; if (b === 'multi') mu++; else if (b === 'twelve') tw++; }
      const rate = (kind) => { let sv = 0, cx = 0; for (const x of mine) { const q = _attrRevParts(x, { kind, ror: false }); sv += q.serv; cx += q.cxl; } return sv > 0 ? cx / sv : null; };
      const at = rate('new'), ar = rate('renewal');
      if (n > 0) out.indicators = int(n) + ' new sales \u00b7 ' + fmt.usd0(rev) + ' new revenue \u00b7 Recurring ACV ' + fmt.usd0(acv) + ' \u00b7 multi-year ' + (mu + tw > 0 ? p1(mu / (mu + tw)) : '\u2014')
        + ' \u00b7 attrition ' + (at == null ? '\u2014' : p1(at)) + (ar != null ? ' \u00b7 renewal attrition ' + p1(ar) : '') + ' \u00b7 FieldRoutes, YTD through ' + _ytdLbl; } } catch (e) { /* no line */ }
  return out;
}
// Indicators on the annual review as target bars (per Isaac, Dec 30 2026: "i like option b lets roll with that"). One bar
// per scorecard indicator: the red / yellow / green range from SCORECARD_INDICATOR_BANDS, a dark mark where the rep's YTD
// number lands, and a dashed mark for the team average (the average of the department's active reps who have a number).
// YTD = Jan 1 through today (the whole year for a past year), the same sales and rules as the monthly Indicators score.
// Inside Sales only: Loyalty's indicators aren't worked out yet.
function annualIndicatorBars(profile, year) {
  if (typeof scorecardIndicatorStats !== 'function' || typeof SCORECARD_INDICATOR_BANDS === 'undefined') return null;
  const dept = scorecardDeptOf(profile); if (dept === 'loyalty') return null;
  const end = annualYtdEnd(year), iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const range = year + '-01-01..' + iso(end);
  let me = null; try { me = scorecardIndicatorStats(profile.id, range); } catch (e) { me = null; }
  if (!me || !me.n) return null;
  const team = (state.allProfiles || []).filter(p => p && p.id && p.is_active !== false && scorecardDeptOf(p) === dept && /^rep_office/.test(String(p.role || '')));
  const teamStats = []; for (const p of team) { try { const t = scorecardIndicatorStats(p.id, range); if (t && t.n) teamStats.push(t); } catch (e) { /* skip */ } }
  const avg = (k) => { const v = teamStats.map(t => t[k]).filter(x => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const fmtV = (v, u) => v == null ? '\u2014' : u === '$' ? '$' + Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10) + '%';
  const muted = { color: 'var(--text-muted)' };
  const rows = [];
  for (const B of SCORECARD_INDICATOR_BANDS) {
    const v = me[B.key], tv = avg(B.key);
    const span = (B.green - B.red) || Math.max(1, B.green * 0.1);
    let lo = B.red - span * 1.5, hi = B.green + span * 1.5;
    for (const x of [v, tv]) if (x != null && isFinite(x)) { if (x < lo) lo = x - span * 0.25; if (x > hi) hi = x + span * 0.25; }
    if (B.unit === '%') { lo = Math.max(0, lo); hi = Math.min(100, hi); if (B.red === B.green) lo = Math.min(lo, 50); }
    else lo = Math.max(0, lo);
    const pc = (x) => Math.max(0, Math.min(100, (x - lo) / ((hi - lo) || 1) * 100));
    // A 100% indicator (Signed agreement, Auto Pay) has no yellow: green is only the very end, so keep a sliver of it visible.
    const r = B.red === B.green ? Math.min(pc(B.red), 96) : pc(B.red), g = B.red === B.green ? r : pc(B.green);
    const zone = v == null ? null : (B.strict ? v > B.green || v === B.green : v >= B.green) ? 'Green' : v >= B.red ? 'Yellow' : 'Red';
    const track = el('div', { style: { position: 'relative', height: '14px', borderRadius: '4px', display: 'flex', overflow: 'visible' } },
      el('div', { style: { width: r + '%', background: '#f2c4be', borderRadius: '4px 0 0 4px' } }),
      el('div', { style: { width: (g - r) + '%', background: '#f6e2a8' } }),
      el('div', { style: { width: (100 - g) + '%', background: '#bfe0c8', borderRadius: '0 4px 4px 0' } }),
      tv != null ? el('span', { title: 'Team average ' + fmtV(tv, B.unit), style: { position: 'absolute', top: '2px', left: pc(tv) + '%', height: '10px', borderLeft: '2px dashed #fff' } }) : null,
      v != null ? el('span', { title: profile.full_name + ' ' + fmtV(v, B.unit), style: { position: 'absolute', top: '-3px', left: 'calc(' + pc(v) + '% - 1.5px)', width: '3px', height: '20px', background: 'var(--text)', borderRadius: '2px' } }) : null);
    rows.push(
      el('div', { class: 'text-xs font-semibold', style: { minWidth: '0' } }, B.label),
      el('div', { style: { minWidth: '0' } }, track,
        el('div', { class: 'flex justify-between text-[10px] tabular-nums', style: { color: 'var(--text-subtle)', marginTop: '2px' } },
          el('span', {}, fmtV(lo, B.unit)), el('span', {}, B.red === B.green ? 'green at ' + fmtV(B.green, B.unit) : 'red ' + fmtV(B.red, B.unit) + ' \u00b7 green ' + fmtV(B.green, B.unit)), el('span', {}, fmtV(hi, B.unit)))),
      el('div', { class: 'text-right tabular-nums', 'data-annual-ind': B.key },
        el('div', { class: 'text-sm font-black', style: { color: zone === 'Green' ? '#2f7d4a' : zone === 'Yellow' ? '#9a6b00' : zone === 'Red' ? '#b3261e' : 'var(--text-subtle)' } }, fmtV(v, B.unit)),
        el('div', { class: 'text-[10px]', style: muted }, 'team ' + fmtV(tv, B.unit))));
  }
  const key = (bg, t, extra) => el('span', { class: 'inline-flex items-center gap-1' }, el('span', { style: Object.assign({ width: '10px', height: '10px', borderRadius: '2px', background: bg, display: 'inline-block' }, extra || {}) }), t);
  return el('div', { 'data-annual-ind-bars': '1', class: 'mb-2' },
    el('div', { class: 'grid items-center', style: { gridTemplateColumns: 'minmax(84px, 128px) minmax(0, 1fr) 70px', gap: '8px 12px' } }, ...rows),
    el('div', { class: 'flex flex-wrap gap-x-4 gap-y-1 text-[11px] mt-2', style: muted },
      key('#f2c4be', 'Red'), key('#f6e2a8', 'Yellow'), key('#bfe0c8', 'Green'), key('var(--text)', profile.full_name ? String(profile.full_name).split(' ')[0] : 'Rep'),
      key('#fff', 'Team average (' + teamStats.length + ' rep' + (teamStats.length === 1 ? '' : 's') + ')', { border: '2px dashed #9a988f' }),
      el('span', {}, 'YTD through ' + end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' \u00b7 ' + me.n.toLocaleString('en-US') + ' new sales')));
}
// One rep's year: 12 months (score or null), the average of the months that have one, and the counts behind it.
const ANNUAL_MONTHS = 11;
function annualScoreOf(profileId, year) {
  const D = (state._scorecardYearData || {})[year] || {};
  const months = []; let sum = 0, n = 0, locked = 0;
  // January through November (per Isaac, Dec 4): December is the month the annual reviews are held, so it is not part of the year.
  // No score for a month until its scorecard is complete (per Isaac, Dec 11 2026, on a team lead showing 44 from one
  // metric: "we werent going to display a score until a scorecard was completed for the month fully and not just off of
  // one metric"). Complete = finalized, or every metric on that month's scorecard has a score. A part-filled month
  // shows an empty box and is left out of the year's average, the team average and the ranking.
  const _prof0 = (state.allProfiles || []).find(p => p.id === profileId) || state.profile || {}, _dept0 = scorecardDeptOf(_prof0);
  const _complete = (c, ym) => { if (!c) return false; if (c.finalized) return true; let ms = []; try { ms = (scorecardTplFor(getScorecardTemplate(_dept0), ym) || {}).metrics || []; } catch (e) { ms = []; }
    return ms.length > 0 && ms.every(m => c.sec && c.sec[m.id] && c.sec[m.id].score != null); };
  for (let i = 1; i <= ANNUAL_MONTHS; i++) { const ym = year + '-' + String(i).padStart(2, '0'), c = D[profileId + '|' + ym] || null, v = c && Number.isFinite(c.score) && _complete(c, ym) ? c.score : null;
    months.push({ ym, score: v, finalized: !!(c && c.finalized), sec: (c && v != null && c.sec) || {} }); if (v != null) { sum += v; n++; if (c.finalized) locked++; } }
  const half = (a, b) => { const xs = months.slice(a, b).map(m => m.score).filter(v => v != null); return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null; };
  const scored = months.filter(m => m.score != null);
  // The year by section: each scorecard metric averaged over the months that have it.
  const prof = (state.allProfiles || []).find(p => p.id === profileId) || state.profile || {};
  const sections = ((scorecardTplFor(getScorecardTemplate(scorecardDeptOf(prof)), year + '-12') || {}).metrics || []).map(mt => { const xs = months.map(m => m.sec[mt.id]).filter(Boolean), rs = xs.map(x => x.rate).filter(x => x != null);
    const av = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    return { id: mt.id, label: mt.label, weight: mt.weight, n: xs.length, score: av(xs.map(x => x.score)), rate: av(rs), nRate: rs.length, months: months.map(m => (m.sec[mt.id] ? m.sec[mt.id].score : null)) }; });
  return { months, sections, n, locked, score: n ? Math.round(sum / n * 100) / 100 : null, h1: half(0, 6), h2: half(6, ANNUAL_MONTHS),
    best: scored.slice().sort((a, b) => b.score - a.score)[0] || null, low: scored.slice().sort((a, b) => a.score - b.score)[0] || null };
}
function scorecardAnnualBoard({ roster, isAdmin, canScoreRoster, isAllDepts, dept, allProfiles, controls, year, former }) {
  loadScorecardYearCloud(year);
  const muted = { color: 'var(--text-muted)' }, GREEN = '#3E5A3A';
  const loading = (state._scorecardYearData || {})[year] == null;
  const depts = isAllDepts ? SCORECARD_DEPTS : SCORECARD_DEPTS.filter(d => d.id === dept);
  // Poster look (per Isaac, Dec 11 2026, on the mockup: "the main point of that view was to show the monthly scores at a
  // glance and their annual average"): month cells are rounded boxes in their zone colour, the year's average is set
  // big in the display face, and each team's average sits in its card's corner. No description under the team name.
  const ML = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];
  const DISP = { fontFamily: 'var(--font-display)', fontWeight: '400', letterSpacing: '.01em' };
  const COLS = '26px minmax(160px, 1.4fr) repeat(' + ANNUAL_MONTHS + ', minmax(34px, 1fr)) 84px minmax(96px, .9fr)';
  const _scPhone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  const th = (t, right) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold' + (right ? ' text-right' : ''), style: muted }, t);
  const row = (p, i, arr) => { const A = annualScoreOf(p.id, year), rv = annualReviewFor(p.id, year);
    // Rank: top rated first (per Isaac, Dec 3: "rank it based on top rated and then we can assign dollar amounts"). Equal scores share a rank; no score, no rank.
    const rank = A.score == null || p.is_active === false ? null : 1 + arr.filter(q => { const b = annualScoreOf(q.id, year).score; return b != null && b > A.score; }).length;
    const _open = () => openAnnualReviewModal(p, year, canScoreRoster);
    const _kids = [
      el('div', { class: 'text-[12px] font-black tabular-nums', style: rank === 1 ? { color: '#DF643A' } : muted }, rank != null ? String(rank) : '\u2014'),
      el('div', { class: 'flex items-center gap-2.5 min-w-0' }, avatarNode(p.avatar_url, p.initials || (p.full_name || '?').slice(0, 2), 'w-7 h-7 text-[10px]'), el('div', { class: 'text-sm font-bold truncate' }, p.full_name || '—')),
      ...A.months.map(m => el('div', { class: 'tabular-nums text-center', 'data-sc-month': m.ym, title: m.ym + (m.score != null ? ': ' + m.score + (m.finalized ? ' · finalized' : ' · not finalized') : ': no scorecard'),
        style: Object.assign({ height: '30px', lineHeight: '30px', borderRadius: 'var(--r-ctl)', fontSize: '12px', boxSizing: 'border-box' }, m.score != null ? { background: scorecardBand(m.score).bg, color: scorecardBand(m.score).color, fontWeight: '700', outline: m.finalized ? 'none' : '1px dashed var(--border-2)' } : { color: 'var(--text-subtle)', border: '1.5px dashed var(--border)', lineHeight: '27px' }) }, m.score != null ? String(Math.round(m.score)) : '')),
      el('div', { class: 'tabular-nums text-right', 'data-sc-year': '1', style: Object.assign({ fontSize: '28px', lineHeight: '1' }, DISP, A.score != null ? { color: scorecardBand(A.score).color } : muted), title: A.n ? 'Average of ' + A.n + ' month' + (A.n === 1 ? '' : 's') + ' · ' + A.locked + ' finalized' : 'No scorecards saved for ' + year }, A.score != null ? fmtScore(A.score, 1) : '—'),
      rv ? el('div', { class: 'text-[11px] font-bold whitespace-nowrap', style: { color: GREEN } }, '✓ Done')   /* the meeting date is on December's column of the month table */
        : canScoreRoster ? el('span', { class: 'rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', justifySelf: 'start' } }, '+ Log')
        : el('span', { class: 'text-[11px]', style: muted }, 'Not yet')];
    // Phone: the name and the year's score on one line, the months in a 6-across grid under it, nothing to scroll sideways.
    if (_scPhone) { const N = A.months.length; _kids[1].style.flex = '1 1 0';
      return el('div', { 'data-sc-phone': 'year', class: 'px-4 py-3 border-t cursor-pointer', style: { borderColor: 'var(--border)', background: 'var(--card)' }, onclick: _open },
        el('div', { class: 'flex items-center gap-2.5 min-w-0' }, _kids[0], _kids[1], _kids[2 + N + 1], _kids[2 + N]),
        el('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: '6px 5px', marginTop: '10px' } },
          ..._kids.slice(2, 2 + N).map((c, i) => el('div', {}, el('div', { class: 'text-[10px] uppercase font-semibold text-center', style: Object.assign({ marginBottom: '2px' }, muted) }, ML[i] || ''), c)))); }
    return el('div', { class: 'grid items-center gap-1.5 px-4 py-2 border-t cursor-pointer transition hover:brightness-95', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card)' },
      title: 'Open ' + (p.full_name || 'this rep') + '’s ' + year + ' annual review', onclick: _open }, ..._kids); };
  const out = el('div', { class: 'flex flex-col gap-4' });
  const done = roster.filter(p => annualReviewFor(p.id, year)).length;
  out.append(el('div', { class: 'px-1 pb-2 flex items-center gap-x-6 gap-y-2 flex-wrap border-b', style: { borderColor: 'var(--border)' } },   // no card, so no black bar: the plain row Competitions and Commissions use (per Isaac, Dec 17 2026)
    _scPhone && controls ? el('div', { 'data-scb-controls': 'top', style: { width: '100%' } }, controls) : null,
    el('div', { class: 'flex items-baseline gap-1.5 whitespace-nowrap' }, el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, 'Scores \u00b7 ' + year + ' \u00b7 month by month')),
    loading ? el('span', { class: 'text-[11px]', style: muted }, 'Loading the year’s scores…') : null,
    controls && !_scPhone ? el('div', { class: 'ml-auto' }, controls) : null));
  const isLead = (p) => typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role);
  const byScore = (a, b) => { const x = annualScoreOf(a.id, year).score, y = annualScoreOf(b.id, year).score; return (y == null ? -1 : y) - (x == null ? -1 : x) || String(a.full_name || '').localeCompare(String(b.full_name || '')); };
  const block = (title, sub, reps) => { const sc = reps.filter(p => p.is_active !== false).map(p => annualScoreOf(p.id, year).score).filter(v => v != null), avg = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null;
    return el('div', { class: 'card overflow-hidden', title: sub },
    el('div', { class: 'px-4 py-3 flex items-center gap-3' }, el('h3', { class: 'text-xl', style: { textTransform: 'uppercase', lineHeight: '1' } }, title), el('span', { class: 'flex-1' }),
      avg != null && reps.length > 1 ? el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, 'Team average') : null,
      avg != null && reps.length > 1 ? el('span', { class: 'tabular-nums', 'data-sc-teamavg': '1', style: Object.assign({ fontSize: '24px', lineHeight: '1', color: scorecardBand(avg).color }, DISP) }, fmtScore(avg, 1)) : null),
    _scPhone ? el('div', {}, ...reps.slice().sort(byScore).map(row)) : el('div', { style: { overflowX: 'auto' } }, el('div', { style: { minWidth: '820px' } },
      el('div', { class: 'grid items-center gap-1.5 px-4 py-1.5 border-t', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card-2)' } },
        th('#'), th('Rep'), ...ML.map(l => el('div', { class: 'text-[10px] uppercase font-semibold text-center', style: muted }, l)), th('Year', true), th('Annual review')),
      ...reps.slice().sort(byScore).map(row)))); };
  for (const d of depts) { const reps = roster.filter(p => scorecardDeptOf(p) === d.id && !isLead(p)).sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
    if (reps.length) out.append(block(d.label, reps.length + ' rep' + (reps.length === 1 ? '' : 's') + ' · ranked by the year score, the average of the monthly scorecard scores · a dashed month is not finalized yet', reps)); }
  const tls = isAdmin ? roster.filter(isLead) : [];
  if (tls.length) out.append(block('Team leads', 'Their annual review is with you', tls));
  // Reps who have gone inactive keep the months they were scored (per Isaac, Dec 4). Listed apart and not ranked.
  const gone = (former || []).filter(p => annualScoreOf(p.id, year).n > 0);
  if (gone.length) out.append(block('No longer active', 'Scorecards from the months they were here \u00b7 not ranked', gone));
  if (!canScoreRoster && roster.length) out.append(block('Your year', 'The average of your monthly scorecard scores', roster));
  return out;
}
function openAnnualReviewModal(profile, year, canEdit) {
  const overlay = el('div', { class: 'modal-overlay' });
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  const modal = el('div', { class: 'card w-full max-w-3xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);
  const existing = annualReviewFor(profile.id, year);
  const me = state.profile || {}, dept = scorecardDeptOf(profile);
  const leads = (state.allProfiles || []).filter(p => p.is_active !== false && typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role) && scorecardDeptOf(p) === dept).map(p => p.full_name).filter(Boolean);
  const _t = new Date(), todayIso = _t.getFullYear() + '-' + String(_t.getMonth() + 1).padStart(2, '0') + '-' + String(_t.getDate()).padStart(2, '0');
  const m = existing ? JSON.parse(JSON.stringify(existing)) : { profile_id: profile.id, dept, period: String(year), kind: 'annual', meeting_date: todayIso, lead_id: me.id || null, lead_name: me.full_name || '', notes: '', wins: '', focus: [], action_items: [] };
  const secLabels = ((scorecardTplFor(getScorecardTemplate(dept), year + '-12') || {}).metrics || []).map(x => x.label), NOTE_LABELS = [...secLabels, ...ANNUAL_NOTE_LABELS];
  const N = _mtgNotesParse(m.notes, NOTE_LABELS);
  const GI = scorecardGoalsParse(N['Goals for next year']), syncGoals = () => { N['Goals for next year'] = scorecardGoalsCompose(GI); };   // the goal checklist; N keeps the saved text up to date
  if (!existing && !N['Attended by']) N['Attended by'] = [...new Set([...leads, me.full_name].filter(Boolean))].join(', ');
  const muted = { color: 'var(--text-muted)' };
  const lab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1', style: muted }, t);
  const area = (get, set, ph, rows) => el('textarea', { rows: rows || 3, placeholder: ph, readonly: canEdit ? null : true, class: 'w-full rounded-lg border px-2.5 py-1.5 text-xs', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, oninput: (e) => set(e.target.value) }, get() || '');
  // Section notes sit behind a note icon on each section (per Isaac, Dec 30 2026: "get rid of the little note boxes and turn
  // them into a note icon on each section"). The icon is orange when the section has a note; clicking it opens the box.
  const noteOpen = new Set();
  const NOTE_SVG = (filled) => '<svg viewBox="0 0 24 24" width="15" height="15" fill="' + (filled ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v12H9l-5 4z"/></svg>';
  const noteBtn = (key) => { const has = !!String(N[key] || '').trim(), on = noteOpen.has(key); if (!canEdit && !has) return null;
    const b = el('button', { type: 'button', 'data-annual-note': key, title: has ? 'Note' : 'Add a note', 'aria-label': (has ? 'Open the note for ' : 'Add a note for ') + key, 'aria-pressed': on ? 'true' : 'false',
      class: 'shrink-0 inline-flex items-center justify-center rounded', style: { width: '30px', height: '30px', color: has ? '#DF643A' : 'var(--text-subtle)', background: on ? 'var(--card-2)' : 'transparent', border: '1px solid ' + (on ? 'var(--border-2)' : 'transparent') },
      onclick: () => { if (on) noteOpen.delete(key); else noteOpen.add(key); render(); const t = modal.querySelector('textarea[data-annual-note-box="' + key.replace(/"/g, '') + '"]'); if (t && !on) t.focus(); } });
    b.innerHTML = NOTE_SVG(has); return b; };
  const render = () => {
    modal.innerHTML = '';
    const A = annualScoreOf(profile.id, year), band = scorecardBand(A.score);
    let SY = {}; try { SY = annualSynopsisOf(profile, year); } catch (e) { SY = {}; }
    const held = (kind) => (typeof meetingsFor === 'function' ? meetingsFor(profile.id) : []).filter(x => x.kind === kind && String(x.period || x.meeting_date || '').slice(0, 4) === String(year)).length;
    const mName = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' });
    const fact = (label, value) => el('div', {}, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: muted }, label), el('div', { class: 'text-sm font-bold tabular-nums' }, value));
    modal.append(...[
      el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
        el('div', { class: 'flex items-center gap-3 min-w-0' }, avatarNode(profile.avatar_url, profile.initials || (profile.full_name || '?').slice(0, 2), 'w-12 h-12 text-base'),
          el('div', { class: 'min-w-0' }, el('h2', { class: 'text-xl font-bold truncate' }, profile.full_name || 'Rep'), el('div', { class: 'text-xs mt-1', style: muted }, 'Annual Performance Review · ' + year))),
        el('div', { class: 'flex items-center gap-2.5 shrink-0' },
          el('span', { class: 'text-3xl font-black tabular-nums', style: { color: band.color, lineHeight: '1' } }, A.score != null ? fmtScore(A.score) : '—'),
          A.score != null ? el('span', { class: 'text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded', style: { background: band.bg, color: band.color } }, band.label) : null,
          el('button', { class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×'))),
      el('div', { class: 'grid gap-1.5 mb-3', style: { gridTemplateColumns: 'repeat(' + ANNUAL_MONTHS + ', minmax(0, 1fr))' } }, ...A.months.map(x => el('div', { class: 'rounded-lg border px-1 py-1.5 text-center', title: x.score != null ? (x.finalized ? 'Finalized' : 'Not finalized yet') : 'No scorecard this month',
        style: { borderColor: 'var(--border)', borderStyle: x.score != null && !x.finalized ? 'dashed' : 'solid', background: x.score != null ? scorecardBand(x.score).bg : 'transparent' } },
        el('div', { class: 'text-[9px] uppercase tracking-wider', style: muted }, mName(x.ym)),
        el('div', { class: 'text-sm font-black tabular-nums', style: { color: x.score != null ? scorecardBand(x.score).color : 'var(--text-subtle)' } }, x.score != null ? String(Math.round(x.score)) : '—')))),
      // (The row of facts under the months, from Built on to 1:1s written up, and the "not finalized" warning are gone, per Isaac Dec 4.)
      // One talking point per scorecard section: its average for the year, the months behind it, and a notes box.
      el('div', { class: 'flex flex-col gap-2 mb-3' }, lab('Section by section \u00b7 the year\u2019s average'),
        ...A.sections.map(S => { const b = scorecardBand(S.score);
          return el('div', { class: 'rounded-lg border p-3', style: { borderColor: 'var(--border)', background: 'var(--card)' } },
            el('div', { class: 'flex items-baseline gap-2 flex-wrap mb-1.5' },
              el('span', { class: 'text-sm font-bold' }, S.label),
              S.id === 'indicators' || S.id === 'close_pct' ? el('button', { type: 'button', 'data-metric-defs-open': S.id, class: 'text-[10px] underline', style: muted, onclick: () => openMetricDefinitions(S.id === 'indicators' ? ['new_sale', 'new_revenue', 'recurring_acv', 'multi_year', 'attrition', 'attrition_renewal'] : ['close_pct']) }, 'Definitions') : null,
              el('span', { class: 'text-[10px]', style: muted }, Math.round(S.weight * 100) + '% of the scorecard \u00b7 ' + (S.n ? 'average of ' + S.n + ' month' + (S.n === 1 ? '' : 's') : 'nothing saved for ' + year)
                + (S.nRate ? ' \u00b7 average rate ' + fmtScore(S.rate, 1) + '%' + (S.nRate < S.n ? ' (' + S.nRate + ' month' + (S.nRate === 1 ? '' : 's') + ')' : '') : '')),
              el('span', { class: 'ml-auto text-lg font-black tabular-nums', style: { color: b.color } }, S.score != null ? fmtScore(S.score, 1) : '\u2014'), noteBtn(S.label)),
            el('div', { class: 'grid gap-1 mb-2', style: { gridTemplateColumns: 'repeat(' + ANNUAL_MONTHS + ', minmax(0, 1fr))' } }, ...S.months.map((v, i) => el('div', { class: 'text-[10px] tabular-nums text-center rounded py-0.5', title: mName(A.months[i].ym) + (v != null ? ': ' + fmtScore(v, 1) : ': nothing saved'),
              style: v != null ? { background: scorecardBand(v).bg, color: scorecardBand(v).color, fontWeight: '700' } : { color: 'var(--text-subtle)' } }, v != null ? String(Math.round(v)) : '\u00b7'))),
            S.id === 'indicators' ? (() => { try { return annualIndicatorBars(profile, year); } catch (e) { return null; } })() : null,
            SY[S.id] ? el('div', { 'data-annual-synopsis': S.id, class: 'text-[12px] font-semibold tabular-nums mb-2', style: { lineHeight: '1.35' } }, SY[S.id]) : null,
            noteOpen.has(S.label) ? (() => { const t = area(() => N[S.label], (v) => { N[S.label] = v; }, S.label + ' notes', 3); t.setAttribute('data-annual-note-box', S.label.replace(/"/g, '')); return t; })() : null); })),
      // Every rep goal set at this year's monthly reviews (per Isaac, Dec 17 2026: "pull in all of the goals that they set for
      // the rep goals tab on the scorecards into the annual performance review"). Read from each review's Overview-step
      // "Rep Goals" box, oldest first, so the year's goals sit next to the year's scores. Read-only: edit them on the review.
      (() => { const goalRows = []; try {
          for (const rv of (typeof meetingsFor === 'function' ? meetingsFor(profile.id) : [])) {
            if (rv.kind !== 'review' || !rv.notes) continue;
            const day = String(rv.meeting_date || '').slice(0, 10), yr = (day || String(rv.period || '')).slice(0, 4);
            if (yr !== String(year)) continue;
            const t0 = scorecardTplFor(getScorecardTemplate(dept), String(rv.period || day).slice(0, 7)) || {};
            const labels = [...(t0.metrics || []).filter(x => x.source === 'manual').map(x => x.label), 'Attendance', 'Rep Goals'];
            const g = String(_mtgNotesParse(rv.notes, labels)['Rep Goals'] || '').trim();
            if (g) goalRows.push({ day, g, by: rv.lead_name || '' });
          }
        } catch (e) { /* no goals block */ }
        goalRows.sort((x, y) => x.day.localeCompare(y.day));
        const fmtDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Review';
        return el('div', { 'data-annual-goals': '1', class: 'rounded-lg border p-3 mb-3', style: { borderColor: 'var(--border)', background: 'var(--card)' } },
          lab('Rep goals set this year \u00b7 ' + goalRows.length + (goalRows.length === 1 ? ' review' : ' reviews')),
          goalRows.length ? el('div', { class: 'flex flex-col gap-2' }, ...goalRows.map(r => el('div', { class: 'grid gap-3', style: { gridTemplateColumns: '64px 1fr' } },
            el('div', { class: 'text-[11px] font-bold tabular-nums', style: muted }, fmtDay(r.day)),
            el('div', { class: 'text-xs', style: { whiteSpace: 'pre-wrap', lineHeight: '1.4' } }, r.g))))
            : el('div', { class: 'text-xs italic', style: muted }, 'No rep goals were set at this year\u2019s reviews.')); })(),
      el('div', { class: 'flex flex-col gap-3 rounded-lg border p-3 mb-3', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('div', { class: 'flex items-center gap-3 flex-wrap text-[11px]' },
          // (No meeting date here: it is the date box in December's column on the Scorecards table, as for every other meeting.)
          el('label', { class: 'font-semibold', for: 'annual-who' }, 'Attended by'),
          el('input', { id: 'annual-who', type: 'text', value: N['Attended by'] || '', disabled: canEdit ? null : true, placeholder: 'Team lead, CMO…', class: 'flex-1 rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', minWidth: '180px' }, oninput: (e) => { N['Attended by'] = e.target.value; } })),
        el('div', {}, lab('Strengths this year'), area(() => m.wins, (v) => { m.wins = v; }, 'What they did well across the year…')),
        el('div', {}, lab('Areas to grow'), area(() => N['Areas to grow'], (v) => { N['Areas to grow'] = v; }, 'Where the monthly scores and audits say they need to improve…')),
        // A checklist (per Isaac, Dec 17 2026): the lead adds each goal, ticks it off as the year goes; the same list shows on the
        // rep's monthly review cards.
        el('div', { 'data-annual-goals': '1' }, lab('Goals for next year'),
          el('div', { class: 'flex flex-col gap-1.5' }, ...GI.map((g, i) => el('div', { class: 'flex items-center gap-2' },
            el('button', { type: 'button', disabled: canEdit ? null : true, 'aria-label': g.done ? 'Done' : 'Not done', title: g.done ? 'Done' : 'Not done yet',
              style: { width: '20px', height: '20px', flexShrink: '0', border: '1.5px solid ' + (g.done ? '#16A34A' : 'var(--border-2)'), background: g.done ? '#16A34A' : 'transparent', color: '#fff', fontSize: '12px', fontWeight: '900', lineHeight: '1', borderRadius: '4px', cursor: canEdit ? 'pointer' : 'default' },
              onclick: () => { g.done = !g.done; syncGoals(); render(); } }, g.done ? '\u2713' : ''),
            el('input', { type: 'text', value: g.t, readonly: canEdit ? null : true, placeholder: 'A specific, checkable goal\u2026', class: 'flex-1 rounded-lg border px-2 py-1 text-xs', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', textDecoration: g.done ? 'line-through' : 'none', opacity: g.done ? '.7' : '1' },
              oninput: (e) => { g.t = e.target.value; syncGoals(); } }),
            canEdit ? el('button', { type: 'button', 'aria-label': 'Remove goal', title: 'Remove goal', style: Object.assign({ fontSize: '16px', lineHeight: '1' }, muted), onclick: () => { GI.splice(i, 1); syncGoals(); render(); } }, '\u00d7') : null)),
            canEdit ? el('button', { type: 'button', class: 'self-start rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { GI.push({ done: false, t: '' }); render(); const ins = modal.querySelectorAll('[data-annual-goals] input'); if (ins.length) ins[ins.length - 1].focus(); } }, '+ Add goal') : null,
            !canEdit && !GI.length ? el('div', { class: 'text-xs italic', style: muted }, 'No goals set yet.') : null)),
        el('div', {}, lab('Other notes'), area(() => N['Other notes'], (v) => { N['Other notes'] = v; }, 'Anything else from the meeting…', 2))),
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        canEdit ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
          onclick: async () => { if (!m.meeting_date) m.meeting_date = todayIso;
            m.notes = _mtgNotesCompose(Object.assign({ _other: '' }, N), NOTE_LABELS); m.score_snapshot = A.score;
            if (await saveScorecardMeeting(m)) { toast('Annual review saved', 'success'); overlay.remove(); if (state.view === 'scorecards') mountApp(); } } }, existing ? 'Save changes' : 'Save annual review') : null,
        el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, canEdit ? 'Cancel' : 'Close'),
        existing && existing.score_snapshot != null ? el('span', { class: 'ml-auto text-[11px]', style: muted }, 'Score when this review was saved: ' + fmtScore(Number(existing.score_snapshot), 1)) : null)].filter(Boolean));
  };
  render();
  document.body.append(overlay);
  // The year's scorecards are only loaded by the Annual view (per Isaac, Dec 14 2026: the review opened from the monthly
  // table showed no scores although the Annual view had them). Opened from anywhere else, load them and draw again
  // when they land. What has been typed is kept: the boxes write to N and m as they are typed.
  if ((state._scorecardYearData || {})[year] == null) { try { loadScorecardYearCloud(year); } catch (e) { /* drawn without scores */ }
    let _tries = 0; const _t = setInterval(() => { if (!document.body.contains(overlay) || ++_tries > 100) { clearInterval(_t); return; }
      if ((state._scorecardYearData || {})[year] != null) { clearInterval(_t); render(); } }, 300); }
}
