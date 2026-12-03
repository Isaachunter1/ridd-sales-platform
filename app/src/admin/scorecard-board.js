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
function meetingMonthStatus(profileId, ym) {
  const ms = meetingsFor(profileId);
  const today = new Date(), curYm = _scbYm(today), dom = today.getDate();
  const inMonth = (m) => String(m.period || m.meeting_date || '').slice(0, 7) === ym;
  const out = {};
  for (const kind of ['review', 'coaching']) {
    const hit = ms.filter(m => m.kind === kind && inMonth(m)).sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date)))[0] || null;
    const due = MEETING_DUE_DAY[kind];
    let st;
    if (hit) st = 'done';
    else if (ym < curYm) st = 'missed';
    else if (ym > curYm) st = 'upcoming';
    else st = dom > due ? 'late' : 'due';
    out[kind] = { st, m: hit, due, daysLate: st === 'late' ? dom - due : 0 };
  }
  const last = ms[0] || null;
  out.last = last; out.daysSince = last ? _mtgDays(last.meeting_date) : null;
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
function scorecardBoard({ roster, isAdmin, canScoreRoster, isAllDepts, dept, period, tplFor, upsertCard, allProfiles, controls }) {
  const ym = period, curYm = _scbYm(new Date());
  const muted = { color: 'var(--text-muted)' };
  const depts = isAllDepts ? SCORECARD_DEPTS : SCORECARD_DEPTS.filter(d => d.id === dept);
  const leadsOf = (d) => (allProfiles || []).filter(p => p.is_active !== false && typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role) && scorecardDeptOf(p) === d);
  const C = { done: '#3E5A3A', late: '#B91C1C', missed: '#B91C1C', due: '#B45309', upcoming: 'var(--text-muted)' };
  const COLS = 'minmax(170px, 1.6fr) minmax(104px, 1fr) minmax(104px, 1fr) minmax(104px, 1fr) minmax(80px, .7fr) 60px';
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  // One meeting cell: logged ✓ with its date, late / missed in red, and while it is still coming a quiet "Log".
  const cell = (kind, s, profile, d) => {
    const k = MEETING_KINDS[kind]; const x = s[kind];
    const can = canScoreRoster && x.st !== 'upcoming';
    const open = () => openMeetingLogModal(profile, d, tplFor(profile), canScoreRoster, x.st === 'done' ? { startKind: null } : { startKind: kind, period: ym });
    if (x.st === 'done') return el('button', { class: 'text-[11px] font-bold whitespace-nowrap text-left', style: { color: C.done, background: 'transparent', justifySelf: 'start' }, title: k.label + ' logged · open to read' + (canScoreRoster ? ' or edit' : ''), onclick: stop(open) },
      '✓ ' + new Date(String(x.m.meeting_date).slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }));
    if (x.st === 'late' || x.st === 'missed') return el('button', { class: 'rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap' + (can ? '' : ' cursor-default'), style: { background: 'rgba(185,28,28,.12)', color: C.late, justifySelf: 'start' },
      title: can ? 'Log the ' + k.label.toLowerCase() + ' now' : k.desc, onclick: can ? stop(open) : (e) => e.stopPropagation() }, x.st === 'late' ? x.daysLate + 'd late' : 'Missed');
    if (x.st === 'upcoming') return el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, '—');
    return can ? el('button', { class: 'rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', background: 'transparent', justifySelf: 'start' }, title: 'Log the ' + k.label.toLowerCase(), onclick: stop(open) }, '+ Log')
      : el('span', { class: 'text-[11px]', style: muted }, 'Not yet');
  };
  const streak = (ids) => {
    // Six months ending at the selected one: full dot = every meeting logged, half = at least half, hollow = less.
    const months = []; for (let i = 5; i >= 0; i--) months.push(_scbShift(ym, -i));
    return el('div', { class: 'flex items-center gap-1', title: 'Last six months — filled = every 1:1 logged, half = at least half, empty = less than half' },
      ...months.map(m => { const c = meetingCompletion(ids, m); const future = m > curYm; const full = c.pct != null && c.pct >= 0.999, half = c.pct != null && c.pct >= 0.5;
        return el('span', { title: _scbLbl(m) + ': ' + c.done + ' of ' + c.owed, class: 'inline-flex flex-col items-center gap-0.5' },
          el('span', { class: 'inline-block rounded-full', style: { width: '10px', height: '10px', border: '2px solid ' + (future ? 'var(--border-2)' : full ? C.done : half ? C.due : C.late), background: future ? 'transparent' : full ? C.done : half ? 'linear-gradient(90deg, ' + C.due + ' 50%, transparent 50%)' : 'transparent' } }),
          el('span', { class: 'text-[8px] uppercase', style: muted }, _scbLbl(m))); }));
  };
  const scoreOf = (profile) => { const c = (state._scorecardData || {})[profile.id + '|' + ym]; const s = c ? computeScorecardScore(c, tplFor(profile), ym, profile.id) : null; return s && s.coverage > 0 ? s.final : null; };
  // Reviewed with the rep (per Isaac, Dec 3 — moved here from the scorecard's footer): a box to tick once the scorecard
  // has been gone over with the rep. It stamps the date of the month's review meeting when one is logged, else today,
  // and who ticked it. Same stamp as before (the card's `reviewed`); click the date to clear a mis-tick.
  const reviewedCell = (profile, s) => {
    const card = (state._scorecardData || {})[profile.id + '|' + ym] || null, r = card && card.reviewed ? card.reviewed : null;
    const md = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' });
    const tick = (on) => { const day = s.review.st === 'done' && s.review.m ? String(s.review.m.meeting_date).slice(0, 10) : new Date().toISOString().slice(0, 10);
      upsertCard(profile.id, { reviewed: on ? { on: day, by: (state.profile && state.profile.full_name) || '' } : null }); mountApp(); };
    if (r) return el('button', { class: 'text-[11px] font-bold whitespace-nowrap text-left' + (canScoreRoster ? '' : ' cursor-default'), style: { color: C.done, background: 'transparent', justifySelf: 'start' },
      title: 'Reviewed with ' + (profile.full_name || 'the rep') + ' on ' + md(r.on) + (r.by ? ' by ' + r.by : '') + (canScoreRoster ? ' \u00b7 click to clear' : ''), onclick: canScoreRoster ? stop(() => tick(false)) : (e) => e.stopPropagation() }, '\u2611 ' + md(r.on));
    return canScoreRoster ? el('input', { type: 'checkbox', title: 'Tick once the scorecard has been reviewed with ' + (profile.full_name || 'the rep'), style: { width: '15px', height: '15px', accentColor: 'var(--accent)', cursor: 'pointer', justifySelf: 'start' },
        onclick: (e) => e.stopPropagation(), onchange: () => tick(true) })
      : el('span', { class: 'text-[11px]', style: muted }, 'Not yet');
  };
  const th = (t, sub) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, t, sub ? el('span', { class: 'normal-case tracking-normal font-normal' }, ' · ' + sub) : null);
  const head = () => el('div', { class: 'grid items-center gap-3 px-4 py-1.5 border-t', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card-2)' } },
    th('Rep'), th('Review', 'due the ' + MEETING_DUE_DAY.review + 'th'), th('Coaching', 'due the ' + MEETING_DUE_DAY.coaching + 'th'), th('Reviewed with rep'), th('Open items'), el('div', { class: 'text-right' }, th('Score')));
  const row = (profile, d) => {
    const s = meetingMonthStatus(profile.id, ym);
    const sc = scoreOf(profile);
    const open = s.openItems.length;
    const stale = s.last && s.daysSince > 31;   // only said when it has been more than a month
    return el('div', { class: 'grid items-center gap-3 px-4 py-2 border-t cursor-pointer transition hover:brightness-95', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card)' },
      title: 'Open ' + (profile.full_name || 'this rep') + '’s scorecard', onclick: () => openScorecardDetailModal(profile, ym, tplFor(profile), upsertCard, canScoreRoster) },
      el('div', { class: 'flex items-center gap-2.5 min-w-0' },
        avatarNode(profile.avatar_url, profile.initials || (profile.full_name || '?').slice(0, 2), 'w-7 h-7 text-[10px]'),
        el('div', { class: 'min-w-0' },
          el('div', { class: 'text-sm font-bold truncate' }, profile.full_name || '—'),
          stale ? el('div', { class: 'text-[10px]', style: { color: C.due } }, 'No 1:1 in ' + s.daysSince + ' days') : null)),
      cell('review', s, profile, d), cell('coaching', s, profile, d), reviewedCell(profile, s),
      open ? el('button', { class: 'text-[11px] font-bold whitespace-nowrap text-left', style: { color: C.due, background: 'transparent', justifySelf: 'start' }, title: s.openItems.map(a => '• ' + a.text).join('\n'),
        onclick: stop(() => openMeetingLogModal(profile, d, tplFor(profile), canScoreRoster, { startKind: null })) }, open + ' open') : el('span', {}),
      sc != null ? el('div', { class: 'text-[12px] font-bold tabular-nums text-right', style: { color: scorecardBand(sc).color }, title: 'Scorecard composite for ' + ym }, fmtScore(sc, 1)) : el('span', {}));
  };
  const table = (reps, deptOf) => el('div', { style: { overflowX: 'auto' } }, el('div', { style: { minWidth: '720px' } }, head(), ...reps.map(p => row(p, deptOf(p)))));
  const blockHead = (title, sub, ids) => { const c = meetingCompletion(ids, ym);
    return el('div', { class: 'px-4 py-2.5 flex items-center gap-3 flex-wrap' },
      el('div', { class: 'min-w-0' }, el('div', { class: 'text-base font-bold' }, title), el('div', { class: 'text-[11px]', style: muted }, sub)),
      el('div', { class: 'ml-auto flex items-center gap-3 flex-wrap' },
        el('div', { class: 'text-[12px] font-bold tabular-nums whitespace-nowrap', style: { color: c.pct == null ? 'var(--text)' : c.pct >= 0.999 ? C.done : c.late ? C.late : C.due }, title: '1:1s logged this month, of the two each rep owes' }, c.done + ' of ' + c.owed + ' logged'),
        streak(ids))); };

  const out = el('div', { class: 'flex flex-col gap-4' });
  // ── One strip for the month: the counts on the left, the filters on the right. ──
  const ids = roster.map(p => p.id);
  const tot = meetingCompletion(ids, ym);
  const reviews = ids.filter(id => meetingMonthStatus(id, ym).review.st === 'done').length, coachings = ids.filter(id => meetingMonthStatus(id, ym).coaching.st === 'done').length;
  const openAll = ids.reduce((a, id) => a + meetingMonthStatus(id, ym).openItems.length, 0);
  const stat = (label, value, color) => el('div', { class: 'flex items-baseline gap-1.5 whitespace-nowrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: muted }, label),
    el('span', { class: 'text-sm font-black tabular-nums', style: color ? { color } : {} }, value));
  out.append(el('div', { class: 'card px-4 py-2.5 flex items-center gap-x-6 gap-y-2 flex-wrap' },
    ...(canScoreRoster ? [
      stat('Reviews', reviews + ' of ' + ids.length, reviews === ids.length && ids.length ? C.done : null),
      stat('Coaching', coachings + ' of ' + ids.length, coachings === ids.length && ids.length ? C.done : null),
      stat(ym === curYm ? 'Past due' : 'Missed', String(tot.late), tot.late ? C.late : C.done),
      openAll ? stat('Open items', String(openAll), C.due) : null] : []),
    controls ? el('div', { class: 'ml-auto' }, controls) : null));

  // ── Blocks by department (a TL's reps). ──
  const isLead = (p) => typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(p.role);
  for (const d of depts) {
    const reps = roster.filter(p => scorecardDeptOf(p) === d.id && !isLead(p));   // a TL's own 1:1 is with an admin — their block below
    if (!reps.length) continue;
    const leads = leadsOf(d.id);
    const order = (p) => { const s = meetingMonthStatus(p.id, ym); const w = (x) => x.st === 'late' || x.st === 'missed' ? 0 : x.st === 'due' ? 1 : x.st === 'done' ? 3 : 2; return Math.min(w(s.review), w(s.coaching)); };
    reps.sort((a, b) => order(a) - order(b) || String(a.full_name || '').localeCompare(String(b.full_name || '')));
    out.append(el('div', { class: 'card overflow-hidden' },
      blockHead(d.label, (leads.length ? 'TL: ' + leads.map(l => l.full_name).join(', ') : 'No team lead assigned — give someone the TL role in Settings → Users') + ' · ' + reps.length + ' rep' + (reps.length === 1 ? '' : 's'), reps.map(p => p.id)),
      table(reps, () => d.id)));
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
