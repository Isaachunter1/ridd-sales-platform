// ┌─ src/66-scorecards.js ─────────────────────────────────────────────────────
// │ Scorecards and the 1:1 meeting log.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
function viewScorecards() {
  const isAdmin = isAdminRole(state.profile?.role);
  const isLead = typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(state.profile?.role);
  const canScoreRoster = isAdmin || isLead;
  // Department scope (per Isaac): everyone DEFAULTS to their own
  // department; admins switch with the dropdown, leads + reps are pinned.
  const myDept = scorecardDeptOf(state.profile);
  // Admins default to ALL departments, segmented (per Isaac); leads and
  // reps are pinned to their own.
  if (isAdmin && !state._scorecardDept) state._scorecardDept = 'all';
  const dept = isAdmin ? (state._scorecardDept || 'all') : myDept;
  const isAllDepts = dept === 'all';
  const deptLabel = isAllDepts ? 'All departments' : ((SCORECARD_DEPTS.find(d => d.id === dept) || {}).label || dept);
  // Template: the selected department's; in All view each card uses ITS
  // department's template (tplFor below) and the header shows none.
  const tpl = getScorecardTemplate(isAllDepts ? myDept : dept);
  const tplFor = (p) => getScorecardTemplate(scorecardDeptOf(p));
  if (!state._scorecardData) state._scorecardData = {};
  if (!state._scorecardPeriod) {
    const opts = scorecardPeriodOptions();
    const _n = new Date(), _cur = _n.getFullYear() + '-' + String(_n.getMonth() + 1).padStart(2, '0');
    state._scorecardPeriod = (opts.find(o => o.key === _cur) || opts[0] || {}).key || _cur;   // opens on this month; next month is one up the list
  }
  const period = state._scorecardPeriod;
  loadScorecardCloud(period);   // hydrate cards + call audits from Supabase (no-op in demo)
  if (typeof reviewScoreMonth === 'function' && reviewScoreMonth(period) !== period) loadScorecardCloud(reviewScoreMonth(period));   // and the month this month's review scores
  loadScorecardMeetingsCloud();  // 1:1 meeting log (all agents, once per session)
  const periodOpts = scorecardPeriodOptions();
  if (period && !periodOpts.some(o => o.key === period)) periodOpts.push({ key: period, label: period });
  // Storage key uses the profile.id (stable across renames / email
  // changes) rather than a display name from the CSV, so a rep editing
  // their name in the user editor doesn't orphan their scorecard
  // history.
  const cardKey = (profileId) => profileId + '|' + period;
  const getCard = (profileId) => state._scorecardData[cardKey(profileId)] || null;
  const upsertCard = (profileId, patch) => {
    const k = cardKey(profileId);
    const cur = state._scorecardData[k] || { metrics: {}, attendance: {}, notes: '' };
    state._scorecardData[k] = {
      metrics:    { ...(cur.metrics || {}),    ...(patch.metrics || {}) },
      attendance: { ...(cur.attendance || {}), ...(patch.attendance || {}) },
      notes:      patch.notes != null ? patch.notes : (cur.notes || ''),
      // Stamps (per Isaac): finalized = locked; reviewed = the 1:1
      // actually happened. `undefined` leaves a stamp alone, `null` clears.
      finalized:  patch.finalized !== undefined ? patch.finalized : (cur.finalized || null),
      reviewed:   patch.reviewed  !== undefined ? patch.reviewed  : (cur.reviewed  || null),
    };
    saveDemoData();
    const _p = (state.allProfiles || []).find(x => x.id === profileId);
    const _d = _p ? scorecardDeptOf(_p) : (isAllDepts ? myDept : dept);
    saveScorecardCardCloud(profileId, period, _d, getScorecardTemplate(_d));
  };

  // Roster — every active app user (profile). Scorecards are
  // intentionally NOT keyed off CSV rep names: only people who actually
  // sign into the app get scored, since the scorecard is a manager's
  // monthly review of THIS user. Anyone you don't want to see should be
  // flipped to inactive in the user editor.
  //
  // Reps only see their OWN card — same data, same modal, just scoped
  // to one row. They can read scores their manager has set and the
  // coaching notes, but the template editor is admin-only (gated below).
  // Office team leads run their department's monthly reviews (per
  // Isaac): full dept roster, score entry + notes. Template editor stays
  // admin-only, and a lead's OWN card is admin-scored.
  const allProfiles = (state.allProfiles || []).filter(p => p && p.is_active !== false);
  const roster = canScoreRoster
    ? allProfiles.filter(p => !isAdminRole(p.role) && !isAuditorRole(p.role)
        && typeof isOfficeStaffProfile === 'function' && isOfficeStaffProfile(p)
        && scorecardEligible(p)   // Inside Sales + Loyalty reps only — "Office Staff - Office" users don't get a card (per Isaac, Oct 6)
        && (isAllDepts || scorecardDeptOf(p) === dept))
        .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
    : allProfiles.filter(p => p.id === state.profile?.id && scorecardEligible(p));
  // Reps who have gone inactive: off the roster, but the boards still show them in the months they have work saved.
  const former = canScoreRoster ? (state.allProfiles || []).filter(p => p && p.is_active === false && !isAdminRole(p.role) && !isAuditorRole(p.role)
    && typeof isOfficeStaffProfile === 'function' && isOfficeStaffProfile(p) && scorecardEligible(p) && (isAllDepts || scorecardDeptOf(p) === dept)) : [];

  // ── Header strip ──────────────────────────────────────────────────
  const container = el('div', { class: 'flex flex-col gap-4' });

  // The title card is gone (per Isaac, Dec 3 — the tab already says Scorecards): the department and period pickers
  // sit at the right end of the board's summary strip.
  const momView = state._scorecardView === 'mom';
  const header = (
    el('div', { class: 'flex items-center gap-2 flex-wrap' },
      // Meetings | Month over month (per Isaac, Dec 4): the same spot shows either the meeting log tables or each rep's
      // scores month by month for the year of the month picked. (The earlier Monthly | Annual switch went the same day;
      // the annual review itself is December's coaching column.)
      el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)', height: '30px', boxSizing: 'border-box' } },
        ...[['log', 'Meetings'], ['mom', 'Scores']].map(([k2, l2]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', 'aria-pressed': momView === (k2 === 'mom') ? 'true' : 'false',
          style: momView === (k2 === 'mom') ? { background: 'var(--text)', color: 'var(--bg)' } : { color: 'var(--text-muted)' }, onclick: () => { state._scorecardView = k2; if (k2 === 'mom') state._scorecardYearData = {}; mountApp(); } }, l2))),
      // Department scope — admins switch between departments; leads and
      // reps see a pinned pill for their own.
      isAdmin ? el('select', {
        class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer',
        style: { borderColor: 'var(--border-2)', height: '30px', boxSizing: 'border-box', width: '150px' },
        title: 'Which department\u2019s scorecards (and template) to show',
        onchange: (e) => { state._scorecardDept = e.target.value; mountApp(); },
      }, el('option', { value: 'all', selected: isAllDepts }, 'All departments'), ...SCORECARD_DEPTS.map(d => el('option', { value: d.id, selected: d.id === dept }, d.label)))
      : el('span', {
          class: 'rounded-full border px-2.5 py-1 text-[11px] font-semibold',
          style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', height: '30px', boxSizing: 'border-box', width: '150px', display: 'inline-flex', alignItems: 'center' },
        }, deptLabel),
      el('select', {
        class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer',
        style: { borderColor: 'var(--border-2)', height: '30px', boxSizing: 'border-box', width: '150px' },
        title: 'Month',
        onchange: (e) => { state._scorecardPeriod = e.target.value; state._scorecardYearData = {}; state._scorecardCloudFor = null; mountApp(); },   // the year table under December reloads fresh
      },
        ...periodOpts.map(p => el('option', { value: p.key, selected: p.key === period }, p.label)),
      ),
      // (The Template button moved to Settings → Scorecards per Isaac, Dec 3 — it is set up once, not worked from here.)
    )
  );

  if (roster.length === 0) {
    container.append(el('div', { class: 'px-1 pb-2 flex justify-end border-b', style: { borderColor: 'var(--border)' } }, header),
      el('div', { class: 'card p-8 text-center' },
        el('div', { class: 'text-3xl mb-3' }, '📋'),
        el('h3', { class: 'text-base font-bold mb-1' }, 'No app users yet'),
        el('p', { class: 'text-xs text-muted- max-w-md mx-auto' },
          'Scorecards cover the people who sign into the app — not CSV-only rep names. ' +
          'Invite team members through Settings → Users, then come back here to start scoring.'),
      ),
    );
    return container;
  }

  // The 1:1 accountability board (per Isaac, Nov 9) — src/admin/scorecard-board.js. Meetings first; each row opens
  // its scorecard (the Review's content) and its meeting history.
  // One or the other, switched at the top (the year table no longer stacks under December's board).
  if (momView && typeof scorecardAnnualBoard === 'function') container.append(scorecardAnnualBoard({ roster, isAdmin, canScoreRoster, isAllDepts, dept, allProfiles, controls: header, year: String(period).slice(0, 4), former }));
  else container.append(scorecardBoard({ roster, isAdmin, canScoreRoster, isAllDepts, dept, period, tplFor, upsertCard, allProfiles, controls: header, former }));
  return container;
}

function scorecardSummaryCard(label, value, subtitle, color) {
  return el('div', { class: 'card p-4' },
    el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, label),
    el('div', {
      class: 'text-xl font-black tabular-nums mt-1',
      style: color ? { color } : {},
    }, value),
    el('div', { class: 'text-xs text-muted- mt-1' }, subtitle),
  );
}

function scorecardAgentCard({ profile, card, score, tpl, trend, onOpen, onMeetings }) {
  const composite = score && score.coverage > 0 ? score.final : null;
  const band = scorecardBand(composite);
  const isEmpty = !card || score.coverage === 0;
  const officeName = (state.offices || []).find(o => o.id === profile.office_id)?.name || '';
  const subtitle = [officeName, roleLabel ? roleLabel(profile.role) : profile.role]
    .filter(Boolean).join(' · ') || '—';

  const head = el('div', { class: 'flex items-start justify-between gap-3 mb-3' },
    el('div', { class: 'flex items-center gap-3 min-w-0 flex-1' },
      (() => {
        const av = avatarNode(profile.avatar_url, profile.initials || (profile.full_name || '?').slice(0, 2), 'w-10 h-10 text-sm');
        av.style.flexShrink = '0';
        return av;
      })(),
      el('div', { class: 'min-w-0' },
        el('div', { class: 'font-bold text-sm truncate' }, profile.full_name || 'Unnamed'),
        el('div', { class: 'text-[10px] text-muted- mt-0.5 truncate' }, subtitle),
      ),
    ),
    el('div', {
      class: 'rounded-lg px-3 py-1.5 text-center shrink-0',
      style: { background: band.bg, minWidth: '70px' },
    },
      el('div', {
        class: 'text-xl font-black tabular-nums leading-none',
        style: { color: band.color },
      }, composite != null ? fmtScore(composite) : '—'),
      el('div', {
        class: 'text-[9px] uppercase tracking-widest font-bold mt-0.5',
        style: { color: band.color },
      }, band.label),
    ),
  );

  // Per-metric mini-bars so the user can scan strengths/weaknesses
  // without opening the detail modal. Each bar fills proportional to
  // the metric's score; gray when missing.
  const bars = el('div', { class: 'flex flex-col gap-1.5' },
    ...tpl.metrics.map(m => {
      const v = score && score.breakdown[m.id];
      const has = Number.isFinite(v);
      const b = scorecardBand(v);
      return el('div', {},
        // Sheet order (per Isaac): item · weight · score (out of 100).
        el('div', { class: 'flex items-center justify-between text-[10px] mb-0.5 gap-2' },
          el('span', { class: 'text-muted- truncate' }, m.label),
          el('span', { class: 'flex items-center gap-2 shrink-0' },
            el('span', { class: 'tabular-nums text-muted-', title: 'Weight — share of the final score' }, Math.round(m.weight * 100) + '%'),
            el('span', {
              class: 'tabular-nums font-semibold text-right',
              style: Object.assign({ minWidth: '34px' }, has ? { color: b.color } : { color: 'var(--text-muted)' }),
            }, has ? fmtScore(v) : '—')),
        ),
        el('div', { style: { height: '5px', borderRadius: '0', background: 'var(--card-2)', overflow: 'hidden' } },
          has && el('div', {
            style: {
              width: Math.min(100, Math.max(0, v)) + '%',
              height: '100%',
              background: b.color,
              transition: 'width .25s',
            },
          }),
        ),
      );
    }),
  );

  // \u2500 Trend sparkline (per Isaac): composite over the last 6 periods,
  // fixed 0\u2013100 scale so months are comparable card-to-card. Hidden
  // until an agent has 2+ scored months.
  const spark = (() => {
    if (!Array.isArray(trend)) return null;
    const pts = trend.map((t, i) => ({ i, key: t && t.key, val: t && Number.isFinite(t.val) ? t.val : null }));
    if (pts.filter(p => p.val != null).length < 2) return null;
    const W = 120, H = 30, PAD = 4;
    const x = (i) => PAD + i * ((W - PAD * 2) / Math.max(1, pts.length - 1));
    const y = (v) => H - PAD - (Math.min(100, Math.max(0, v)) / 100) * (H - PAD * 2);
    const latest = [...pts].reverse().find(p => p.val != null);
    const first  = pts.find(p => p.val != null);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.style.width = '100%'; svg.style.height = '30px'; svg.style.display = 'block';
    let d = '', started = false;
    for (const p of pts) {
      if (p.val == null) { started = false; continue; }
      d += (started ? ' L ' : ' M ') + x(p.i).toFixed(1) + ' ' + y(p.val).toFixed(1);
      started = true;
    }
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d.trim());
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', scorecardBand(latest.val).color);
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    for (const p of pts) {
      if (p.val == null) continue;
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', x(p.i).toFixed(1)); c.setAttribute('cy', y(p.val).toFixed(1)); c.setAttribute('r', '2.4');
      c.setAttribute('fill', scorecardBand(p.val).color);
      const t = document.createElementNS(NS, 'title');
      t.textContent = p.key + ' \u00b7 ' + fmtScore(p.val, 1);
      c.append(t);
      svg.append(c);
    }
    const mo = (k) => { const m = String(k || '').split('-')[1]; return m ? new Date(2000, Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'short' }) : ''; };
    return el('div', { class: 'mt-3' },
      el('div', { class: 'flex items-center justify-between text-[9px] text-muted- mb-0.5' },
        el('span', { class: 'uppercase tracking-widest font-semibold' }, 'Trend'),
        el('span', { class: 'tabular-nums' }, mo(first.key) + ' \u2013 ' + mo(latest.key))),
      svg);
  })();

  const stampChips = [];
  if (card && card.finalized) stampChips.push(el('span', {
    class: 'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider',
    style: { background: 'rgba(223,100,58,.12)', color: '#DF643A' },
    title: 'Finalized & locked' + (card.finalized.by ? ' by ' + card.finalized.by : '') + (card.finalized.on ? ' \u00b7 ' + fmt.dateShort(card.finalized.on) : ''),
  }, '\ud83d\udd12 Final'));
  if (card && card.reviewed) stampChips.push(el('span', {
    class: 'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider',
    style: { background: 'rgba(169,68,31,.12)', color: '#A9441F' },
    title: 'Reviewed with the agent' + (card.reviewed.by ? ' by ' + card.reviewed.by : ''),
  }, '\u2713 Reviewed' + (card.reviewed.on ? ' ' + fmt.dateShort(card.reviewed.on) : '')));

  // 1:1 cadence (per Isaac): last meeting + what's due, and a button into
  // the meeting log. Red = overdue (14+ days) or never met.
  const cad = (typeof meetingCadence === 'function') ? meetingCadence(profile.id) : null;
  const footer = el('div', { class: 'mt-3 flex items-center justify-between text-[10px] gap-2' },
    stampChips.length
      ? el('span', { class: 'flex items-center gap-1.5 flex-wrap' }, ...stampChips)
      : el('span', { class: 'text-muted-' },
          isEmpty ? 'No score this period' : (cad && cad.last ? cad.label : 'Scored')),
    // One button (per Isaac): + Log Meeting — red until this month's
    // coaching 1:1 is logged, green after. The performance review (with
    // the score) and the coaching session both live inside it.
    // The card itself is STATIC (per Isaac) — scoring, the full scorecard
    // (audits / notes) and the 1:1 log all live behind this one button.
    el('button', {
      class: 'rounded-lg px-2 py-1 text-[10px] font-bold border transition hover:brightness-95 whitespace-nowrap shrink-0',
      style: { borderColor: cad && cad.coachingThisMonth ? '#5F6C5B' : '#DC2626', color: cad && cad.coachingThisMonth ? '#5F6C5B' : '#DC2626' },
      title: (cad && cad.coachingThisMonth ? 'Coaching 1:1 logged this month' : 'No coaching 1:1 logged this month') + ' \u2014 log a performance review (score) or coaching session',
      onclick: (e) => { e.stopPropagation(); if (onMeetings) onMeetings(); else if (onOpen) onOpen(); },
    }, '+ Log Meeting'),
  );

  return el('div', {
    class: 'card p-4',
    style: composite != null ? { borderLeft: '4px solid ' + band.color } : {},
  }, head, bars, spark, footer);
}

function openScorecardDetailModal(profile, period, tpl, upsertCard, canEdit = true) {
  tpl = scorecardTplFor(tpl, period);   // the template that month is scored with (Indicators from Jan 2027)
  const overlay = el('div', { class: 'modal-overlay' });
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  const modal = el('div', {
    class: 'card w-full max-w-2xl p-6 my-8 overflow-y-auto',
    style: { maxHeight: 'calc(100vh - 64px)' },
  });
  overlay.append(modal);
  // Unlocked from this pop-up to make an edit: it locks again on the way out, as long as the review's meeting date is
  // still on the table (that date is what locks a scorecard in the first place).
  let _unlockedHere = false;
  const close = () => {
    try { if (_unlockedHere && canEdit && !draft.finalized) {
      const bm = typeof reviewBoardMonth === 'function' ? reviewBoardMonth({ kind: 'review', period, created_at: new Date().toISOString() }) : period;
      if (typeof _meetingMetOn === 'function' && _meetingMetOn(profileId, bm, 'review')) { draft.finalized = { on: new Date().toISOString().slice(0, 10), by: (state.profile && state.profile.full_name) || '' }; upsertCard(profileId, { finalized: draft.finalized }); }
    } } catch (e) { /* leave it unlocked */ }
    overlay.remove(); mountApp(); };

  const profileId = profile.id;
  const name = profile.full_name || 'Unnamed';
  const officeName = (state.offices || []).find(o => o.id === profile.office_id)?.name || '';
  // Local draft so the user can tweak inputs before saving. Loaded from
  // existing card or empty defaults. We save on each input change so
  // there's no "did I save?" anxiety — the modal Close button just
  // dismisses.
  const cardKey = profileId + '|' + period;
  const initial = state._scorecardData[cardKey] || { metrics: {}, attendance: {}, notes: '' };
  const draft = {
    metrics:    { ...initial.metrics },
    attendance: { ...initial.attendance },
    notes:      initial.notes || '',
    finalized:  initial.finalized || null,
    reviewed:   initial.reviewed  || null,
  };

  const periodLabel = (() => {
    const [y, m] = period.split('-');
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  })();

  let attOpen = false;   // attendance counts shown under the Attendance row
  const openM = {};      // metric rows opened to show what is behind them (per Isaac, Dec 9: "allow us to click into the options and see the details for each metric")
  const render = () => {
    modal.innerHTML = '';
    const score = computeScorecardScore(draft, tpl, period, profileId);
    const band  = scorecardBand(score.final);
    // Finalize & lock (per Isaac): a finalized card is read-only for
    // EVERYONE; only an admin can unlock it for edits.
    const _isAdminHere = isAdminRole(state.profile?.role);
    const locked = !!draft.finalized;
    const canEditNow = canEdit && !locked;

    // ── Header
    modal.append(
      el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
        el('div', { class: 'flex items-center gap-3 min-w-0' },
          (() => {
            const av = avatarNode(profile.avatar_url, profile.initials || name.slice(0, 2), 'w-12 h-12 text-base');
            av.style.flexShrink = '0';
            return av;
          })(),
          el('div', { class: 'min-w-0' },
            el('h2', { class: 'text-xl font-bold truncate' }, name),
            el('div', { class: 'text-xs text-muted- mt-1 truncate' },
              tpl.name + ' Scorecard · ' + periodLabel
                + (officeName ? ' · ' + officeName : '')),
          ),
        ),
        el('div', { class: 'flex items-center gap-3 shrink-0' },
          // The month's score sits here, top right (per Isaac, Dec 4), where the "1:1 history" button was. A rep looking at
          // their own card does not get the "Intervene" label; team leads and admins still do.
          el('div', { class: 'font-display tabular-nums', 'data-sc-score': '1', style: { fontSize: '48px', color: band.color, lineHeight: '1' }, title: periodLabel + ' score' }, score.coverage > 0 ? fmtScore(score.final) : '\u2014'),
          score.coverage > 0 && (canEdit || band.label !== 'Intervene') ? el('span', { class: 'text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded', style: { background: band.bg, color: band.color } }, band.label) : null,
          el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: close }, '×')),
      ),
    );

    if (locked) modal.append(
      el('div', { class: 'px-1 py-2 text-[11px] mb-4', style: { borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' } },   // a quiet line, not a banner (scorecard mockup A)
        '\ud83d\udd12 Locked' + (draft.finalized.by ? ' by ' + draft.finalized.by : '') + (draft.finalized.on ? ' \u00b7 ' + fmt.dateShort(draft.finalized.on) : '') + (canEdit ? ' \u2014 unlock below to edit.' : ' \u2014 this scorecard is locked.')));
    else if (!canEdit) modal.append(
      el('div', { class: 'rounded-lg border px-3 py-2 text-[11px] mb-4', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)', color: 'var(--text-muted)' } },
        'Read-only \u2014 scores on this card are entered by your team lead or an admin.'));

    // ── The scorecard as one table (per Isaac, Dec 3 — "a simpler way… cleaner"): the score on one line, then a row
    // per metric: what it is based on, the number, its weight and the points it adds, and the total. The attendance
    // counts open under their row. Same numbers and the same saving as before; only the layout changed.
    // (The score moved up beside the close button.) Only a part-filled or empty card says so here.
    if (score.coverage < 0.999) modal.append(el('div', { class: 'text-[11px] text-muted- mb-3' }, score.coverage <= 0 ? 'Nothing scored yet' : Math.round(score.coverage * 100) + '% of the scorecard is filled in'));

    const attTpl = tpl.attendance || { penalties: [] };
    const attScore = computeAttendanceScore(draft.attendance, attTpl, period, profileId);
    const workingDays = resolveWorkingDays(draft.attendance, attTpl, period, profileId);
    const autoWorkingDays = workingDaysForPeriod(period, typeof roleStartForProfileId === 'function' ? roleStartForProfileId(profileId) : '');
    const usingOverride = draft.attendance.workingDays != null && draft.attendance.workingDays !== '' && draft.attendance.workingDays !== autoWorkingDays;
    const roll = typeof callAuditRollup === 'function' ? callAuditRollup(profileId, period) : { nCall: 0, nAcc: 0 };
    const COLS = 'minmax(104px, 1.1fr) minmax(130px, 2.2fr) 92px 44px 52px';
    const quiet = { color: 'var(--text-muted)' };
    const num = (attrs) => el('input', Object.assign({ type: 'number', min: '0', disabled: canEditNow ? null : true,
      class: 'rounded-lg border px-2 py-1 text-[12px] tabular-nums text-right w-full', style: { borderColor: 'var(--border-2)', background: 'var(--card)' } }, attrs));
    const tag = (b) => !canEdit && b.label === 'Intervene' ? null : el('span', { class: 'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded whitespace-nowrap', style: { background: b.bg, color: b.color } }, b.label);
    const TILES = [];
    const line = (label, basis, control, weight, v, b, key) => { TILES.push({ label, control, weight: Number(weight) || 0, v, b, key }); return _line(label, basis, control, weight, v, b, key); };
    const _line = (label, basis, control, weight, v, b, key) => el('div', { class: 'grid items-center gap-3 px-3 py-2 border-t' + (key ? ' cursor-pointer' : ''), 'data-sc-metric': key || null, 'aria-expanded': key ? (openM[key] ? 'true' : 'false') : null, title: key ? 'Click for what is behind this number' : '',
      onclick: key ? (e) => { if (e.target.closest('button, input, select, a')) return; openM[key] = !openM[key]; if (key === 'attendance') attOpen = !!openM[key]; render(); } : null, style: { gridTemplateColumns: COLS, borderColor: 'var(--border)' } },
      el('div', { class: 'min-w-0' }, el('div', { class: 'text-xs font-bold' }, key ? el('span', { style: { display: 'inline-block', width: '12px', color: 'var(--text-muted)' } }, openM[key] ? '\u25be' : '\u25b8') : null, label), b ? el('div', { class: 'mt-0.5', style: { marginLeft: key ? '12px' : '0' } }, tag(b)) : null),
      el('div', { class: 'text-[11px] min-w-0', style: quiet }, basis),
      control,
      el('div', { class: 'text-[11px] tabular-nums text-right', style: quiet }, Math.round(weight * 100) + '%'),
      el('div', { class: 'text-xs font-bold tabular-nums text-right' }, Number.isFinite(v) ? (v * weight).toFixed(1) : '—'));
    const me1 = (state.profile && state.profile.full_name) || 'someone';
    // What is behind a metric, drawn under its row when the row is clicked. Read-only: it shows the same numbers the score was worked out from.
    const dBox = (...kids) => el('div', { 'data-sc-detail': '1', class: 'px-3 py-2.5 flex flex-col gap-1.5', style: { background: 'var(--card-2)', borderTop: '1px solid var(--border)' } }, ...kids.filter(Boolean));
    const dKV = (pairs) => el('div', { class: 'grid gap-x-4 gap-y-1.5', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' } }, ...pairs.filter(Boolean).map(([l, v, c]) => el('div', {}, el('div', { class: 'text-[10px]', style: quiet }, l), el('div', { class: 'text-xs font-bold tabular-nums', style: c ? { color: c } : {} }, v))));
    const dNote = (t) => el('div', { class: 'text-[11px]', style: quiet }, t);
    const dTable = (cols, heads, rows) => el('div', { class: 'overflow-x-auto' }, el('div', { style: { minWidth: '420px' } },
      el('div', { class: 'grid gap-3 pb-1', style: { gridTemplateColumns: cols } }, ...heads.map((h, i) => el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold' + (h.r ? ' text-right' : ''), style: quiet }, h.t || h))),
      ...rows.map(r => el('div', { class: 'grid gap-3 py-1 items-baseline', style: { gridTemplateColumns: cols, borderTop: '1px solid var(--border)' } }, ...r.map((c, i) => el('div', { class: 'text-[11px] min-w-0' + (heads[i] && heads[i].r ? ' text-right tabular-nums font-bold' : ''), style: { overflowWrap: 'anywhere' } }, c))))));
    const audits = ((state._scorecardAudits || {})[profileId + '|' + period]) || [];
    const dDay = (a) => { const v = String(a.call_date || a.date || a.created_at || '').slice(0, 10), d = v ? new Date(v + 'T00:00') : null; return d && !isNaN(d) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '\u2014'; };
    const dSc = (v) => v == null || !Number.isFinite(Number(v)) ? '\u2014' : fmtScore(Number(v), 1);
    const auditDetail = (kind) => { const both = kind === 'both', rows = audits.filter(a => both ? (a.call_score != null || a.accuracy_score != null) : kind === 'audit' ? a.call_score != null : a.accuracy_score != null);
      if (!rows.length) return dBox(dNote(kind === 'accuracy' ? 'No accounts checked this month yet.' : 'No calls audited this month yet.'));
      const withCall = audits.filter(a => a.call_score != null && a.grades), dept0 = (typeof scorecardDeptOf === 'function' && profile) ? scorecardDeptOf(profile) : 'inside_sales';
      const rail = kind !== 'accuracy' && withCall.length && typeof callAuditRail === 'function' ? el('div', { class: 'mb-1' }, dNote('The call process, across the ' + withCall.length + ' call' + (withCall.length === 1 ? '' : 's') + ' audited'), el('div', { class: 'mt-1.5' }, callAuditRail(callAuditStepScores(withCall, dept0)))) : null;
      const heads = ['Date', kind === 'accuracy' ? 'Account' : 'Call', ...(both ? [{ t: 'Call', r: true }, { t: 'Accuracy', r: true }] : [{ t: 'Score', r: true }]), 'Notes'];
      return dBox(rail, dTable('64px minmax(90px, 1fr) ' + (both ? '56px 64px ' : '56px ') + 'minmax(120px, 2fr)', heads,
        rows.map(a => [dDay(a), el('button', { type: 'button', class: 'text-left font-semibold', style: { color: 'var(--accent)', background: 'transparent' }, title: 'Open this audit', onclick: (e) => { e.stopPropagation(); if (typeof openCallAuditModal === 'function') openCallAuditModal(profile, period, dept0, null, a, true, kind === 'accuracy' ? 'accuracy' : 'call'); } },
          String((kind === 'accuracy' ? (a.customer_ref || a.call_ref) : (a.call_ref || a.customer_ref)) || a.label || 'Open') + (a.flagged ? ' \u00b7 flagged' : '')), ...(both ? [dSc(a.call_score), dSc(a.accuracy_score)] : [dSc(kind === 'audit' ? a.call_score : a.accuracy_score)]), String(a.notes || '')]))); };
    const metricRows = tpl.metrics.flatMap(m => {
      if (m.source === 'attendance') {
        const counts = (attTpl.penalties || []).map(p => { const n = Number(draft.attendance[p.id] || 0); return n ? n + ' ' + String(p.label).toLowerCase() : null; }).filter(Boolean);
        const out = [line(m.label, el('span', {}, (counts.length ? counts.join(' · ') : 'Nothing counted against attendance') + ' · ',
            el('button', { class: 'font-semibold', style: { color: 'var(--accent)', background: 'transparent' }, onclick: () => { attOpen = !attOpen; render(); } }, attOpen ? 'Hide counts' : 'Show counts')),
          el('div', { class: 'text-sm font-black tabular-nums text-right', style: { color: scorecardBand(attScore).color } }, fmtScore(attScore, 1)), m.weight, attScore, scorecardBand(attScore), 'attendance')];
        openM.attendance = attOpen;
        if (attOpen) {
          const sub = (label, hintTxt, control) => el('div', { class: 'grid items-center gap-3 px-3 py-1.5', style: { gridTemplateColumns: COLS, background: 'var(--card-2)' } },
            el('div', {}), el('div', { class: 'min-w-0' }, el('div', { class: 'text-[11px] font-semibold' }, label), el('div', { class: 'text-[10px]', style: quiet }, hintTxt)), control, el('div', {}), el('div', {}));
          out.push(sub('Working days in ' + periodLabel, usingOverride ? 'Typed · ' + autoWorkingDays + ' by the calendar (Mon–Sat)' : 'Counted from the calendar (Mon–Sat)',
            el('div', { class: 'text-[12px] font-bold tabular-nums text-right' }, String(workingDays))));
          (attTpl.penalties || []).map(p0 => attendancePenaltyAt(p0, period)).forEach(p => { const n = Number(draft.attendance[p.id] || 0);
            const each = p.unit === 'percent' ? Number(p.weight || 0) : (workingDays > 0 ? Number(p.weightDays || 0) / workingDays * 100 : 0);
            out.push(sub(p.label, '−' + (Math.round(each * 10) / 10) + ' each' + (n ? ' · −' + (Math.round(n * each * 10) / 10) + ' this month' : ''),
              el('div', { class: 'text-[12px] font-bold tabular-nums text-right' }, String(n)))); });
        }
        return out;
      }
      const manual = draft.metrics[m.id];
      const auto = (typeof scorecardAutoMetric === 'function') ? scorecardAutoMetric(profileId, m.id, period) : null;
      // Close / save rate (Dec 2026 on): the box holds the RATE and the zones give the score; a calculated rate wins unless overridden.
      const isRate = scorecardIsRateMetric(m.id, period);
      const ov = isRate ? scorecardRateOverride({ metrics: draft.metrics }, m.id) : null;
      const raw = isRate ? (ov != null ? ov : auto != null ? auto : (Number.isFinite(manual) ? manual : NaN)) : (Number.isFinite(manual) ? manual : (auto != null ? auto : NaN));
      const v = isRate ? (Number.isFinite(raw) ? scorecardRateScore(raw) : NaN) : raw;
      const b = Number.isFinite(v) ? ((isRate ? scorecardRateZone(raw) : null) || scorecardBand(v)) : null;
      const fromCalls = m.id === 'audit' || m.id === 'accuracy';
      let basis;
      if (isRate) {
        const pb = m.id === 'close_pct' ? scorecardPlaibookRate(profileId, period) : null, sv = m.id === 'save_pct' ? scorecardRevhawkSaveRate(profileId, period) : null;
        basis = (ov != null ? 'Typed over the calculated ' + auto + '%' + (draft.metrics[m.id + '_override_by'] ? ' by ' + draft.metrics[m.id + '_override_by'] : '')
          : pb ? 'Plaibook · ' + pb.sold + ' sold of ' + pb.qualified + ' qualified' : sv ? 'RevHawk · ' + sv.saves + ' saves, ' + sv.cancels + ' cancels' : 'No calculated rate — enter it in the review')
          + (Number.isFinite(v) ? ' · score ' + v : '');
      } else if (m.source === 'indicators') {
        const I = scorecardIndicators(profileId, period), f = (x) => x.unit === '$' ? '$' + Math.round(x.value).toLocaleString('en-US') : (Math.round(x.value * 10) / 10) + '%';
        basis = I && I.loyalty ? (!I.loaded ? 'RevHawk saves are still loading' : I.items.filter(x => x.value != null).map(x => x.label + ' ' + (Math.round(x.value * 10) / 10) + '%').join(' \u00b7 ') || 'No RevHawk data for this month yet') : !I || !I.loaded ? 'Sales are still loading' : !I.n ? 'No sales this month yet' : I.items.filter(x => x.value != null).map(x => x.label + ' ' + f(x)).join(' \u00b7 ');
      } else if (m.id === 'audit' && scorecardUsesIndicators(period)) {
        basis = roll.nCall + ' of ' + SCORECARD_AUDITS_PER_MONTH + ' calls audited \u00b7 ' + roll.nAcc + ' of ' + SCORECARD_AUDITS_PER_MONTH + ' accounts checked'
          + (Number.isFinite(manual) && auto != null ? ' \u00b7 typed over the ' + auto + ' average' : '') + (roll.flags ? ' \u00b7 ' + roll.flags + ' flagged for compliance' : '');
      } else if (fromCalls) {
        const n = m.id === 'audit' ? roll.nCall : roll.nAcc;
        basis = n + ' of ' + SCORECARD_AUDITS_PER_MONTH + (m.id === 'audit' ? ' calls audited' : ' accounts checked') + (Number.isFinite(manual) && auto != null ? ' · typed over the ' + auto + ' average' : auto != null ? ' · the average of those' : '')
          + (m.id === 'audit' && roll.flags ? ' · ' + roll.flags + ' flagged for compliance' : '');
      } else basis = 'Score 0 to 100';
      // The scorecard is the result, not the form (per Isaac, Dec 3): numbers are entered in the review's steps.
      const control = el('div', { class: 'text-sm font-black tabular-nums text-right' }, isRate ? (Number.isFinite(raw) ? raw + '%' : '\u2014') : (Number.isFinite(v) ? fmtScore(v, 1) : '\u2014'));
      const out = [line(m.label, basis, control, m.weight, v, b, m.id)];
      if (openM[m.id]) {
        if (isRate) { const pb = m.id === 'close_pct' ? scorecardPlaibookRate(profileId, period) : null, sv = m.id === 'save_pct' ? scorecardRevhawkSaveRate(profileId, period) : null, z = Number.isFinite(raw) ? scorecardRateZone(raw) : null;
          out.push(dBox(dKV([pb ? ['Sold', String(pb.sold)] : null, pb ? ['Qualified opportunities', String(pb.qualified)] : null, sv ? ['Saves', String(sv.saves)] : null, sv ? ['Cancels', String(sv.cancels)] : null,
              ['Calculated rate', auto != null ? auto + '%' : '\u2014'], ov != null ? ['Typed over', ov + '%' + (draft.metrics[m.id + '_override_by'] ? ' \u00b7 ' + draft.metrics[m.id + '_override_by'] : '')] : null,
              ['Zone', z ? z.label : '\u2014', z ? z.color : null], ['Score', Number.isFinite(v) ? String(v) : '\u2014']]),
            dNote('Zones: Platinum 60% and up = 100 \u00b7 Green 50 to 59.9% = 90 to 99.9 \u00b7 Yellow 40 to 49.9% = 75 to 89.9 \u00b7 Red under 40% = rate \u00d7 1.875'),
            dNote(pb ? 'Source: Plaibook, sold \u00f7 qualified opportunities for the month.' : sv ? 'Source: RevHawk, saves \u00f7 (saves + cancels) for the month.' : 'No calculated rate for this month; the number was entered in the review.'))); }
        else if (m.source === 'indicators') { const I = scorecardIndicators(profileId, period), fv = (x, val) => val == null ? '\u2014' : x.unit === '$' ? '$' + Math.round(val).toLocaleString('en-US') : (Math.round(val * 10) / 10) + '%';
          out.push(I && I.loyalty ? (!I.loaded ? dBox(dNote('RevHawk saves are still loading.')) : dBox(dNote('From RevHawk \u00b7 the score is the average of the indicators with data'),
            dTable('minmax(110px, 1.2fr) minmax(130px, 1.6fr) 80px 56px', ['Indicator', 'Target', { t: 'This month', r: true }, { t: 'Score', r: true }],
              I.items.map(x => [x.label, 'green at ' + x.green + '% \u00b7 red under ' + x.red + '%', x.value == null ? '\u2014' : (Math.round(x.value * 10) / 10) + '%', x.score != null ? fmtScore(x.score, 1) : '\u2014'])),
            dNote('90-day retention reads saves made three months earlier (their 90 days have passed): ' + (I.loyaltyStats && I.loyaltyStats.ret90Of ? I.loyaltyStats.ret90Of + ' saves from ' + I.loyaltyStats.ret90Cohort : 'no cohort found yet') + '. A subscription cancelled as a renewal is not a loss.'))) : !I || !I.loaded ? dBox(dNote('Sales are still loading.')) : dBox(dNote(I.n + ' new sale' + (I.n === 1 ? '' : 's') + ' this month \u00b7 the score is the average of the indicators with data'),
            dTable('minmax(110px, 1.2fr) minmax(130px, 1.6fr) 80px 56px', ['Indicator', 'Target', { t: 'This month', r: true }, { t: 'Score', r: true }],
              I.items.map(x => [x.label, x.red === x.green ? fv(x, x.green) : 'green ' + (x.strict ? 'above ' : 'at ') + fv(x, x.green) + ' \u00b7 red under ' + fv(x, x.red), fv(x, x.value), x.score != null ? fmtScore(x.score, 1) : '\u2014'])),
            (I.renewal && I.renewal.n) ? dNote('Renewals, not scored: ' + I.renewal.n + ' \u00b7 ACV ' + fv({ unit: '$' }, I.renewal.acv) + ' \u00b7 multi-year ' + fv({}, I.renewal.multiPct)) : null)); }
        else if (m.id === 'audit' && scorecardUsesIndicators(period)) out.push(auditDetail('both'));
        else if (fromCalls) out.push(auditDetail(m.id));
        else out.push(dBox(dNote(Number.isFinite(manual) ? 'A score typed in the review. There is nothing else behind it.' : 'Nothing entered yet.')));
      }
      return out;
    });
    // Four metric tiles above the table (per Isaac, Dec 12 2026, scorecard mockup A: "i like scorecard a"): each
    // metric's value, its zone, and a bar of the points it earned out of its weight. A tile opens the same detail its
    // row does. The table stays under them: it carries the "based on" lines, the drill-downs and the boxes that are
    // typed into when the card is unlocked. Same numbers as the rows (points = score × weight).
    modal.append(el('div', { 'data-sc-tiles': String(TILES.length), class: 'mb-4', style: { display: 'grid', gridTemplateColumns: 'repeat(' + ((() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })() ? 2 : Math.max(1, Math.min(TILES.length, 4))) + ', minmax(0, 1fr))', gap: '10px' } }, ...TILES.map(t => { const ok = Number.isFinite(t.v), of = t.weight * 100, pts = ok ? t.v * t.weight : 0, col = t.b ? t.b.color : 'var(--text-muted)';
      const shown = (t.control && t.control.querySelector && !t.control.querySelector('input, select') && String(t.control.textContent || '').trim()) || (ok ? fmtScore(t.v, 1) : '—');
      return el(t.key ? 'button' : 'div', Object.assign({ 'data-sc-tile': t.key || t.label, class: 'rounded-xl border text-left', style: { borderColor: 'var(--border)', borderTop: '4px solid ' + col, background: 'var(--card)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '5px', minWidth: '0', cursor: t.key ? 'pointer' : 'default' } },
          t.key ? { type: 'button', title: 'Click for what is behind this number', onclick: () => { openM[t.key] = !openM[t.key]; if (t.key === 'attendance') attOpen = !!openM[t.key]; render(); } } : {}),
        el('div', { class: 'flex items-center justify-between gap-2 min-w-0' }, el('span', { class: 'text-xs font-bold truncate' }, t.label), t.b ? tag(t.b) : null),
        el('div', { class: 'font-display tabular-nums', style: { fontSize: '30px', lineHeight: '1' } }, shown),
        el('div', { style: { height: '7px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden' } }, el('div', { style: { width: (of > 0 ? Math.max(0, Math.min(100, Math.round(pts / of * 100))) : 0) + '%', height: '100%', borderRadius: '999px', background: col } })),
        el('div', { class: 'text-[10px] tabular-nums', style: quiet }, el('b', { style: { color: 'var(--text)' } }, ok ? pts.toFixed(1) : '—'), ' of ' + Math.round(of) + ' points')); })));
    modal.append(el('div', { class: 'mb-5 rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'grid items-center gap-3 px-3 py-1.5', style: { gridTemplateColumns: COLS, background: 'var(--card-2)' } },
        ...['Metric', 'Based on', '', 'Weight', 'Points'].map((t, i) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold' + (i >= 3 ? ' text-right' : ''), style: quiet }, t))),
      ...metricRows,
      el('div', { class: 'grid items-center gap-3 px-3 py-2 border-t', style: { gridTemplateColumns: COLS, borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('div', { class: 'text-xs font-black' }, 'Total'), el('div', {}), el('div', {}),
        el('div', { class: 'text-[11px] tabular-nums text-right', style: quiet }, Math.round(tpl.metrics.reduce((t, m) => t + (Number(m.weight) || 0), 0) * 100) + '%'),
        el('div', { class: 'text-sm font-black tabular-nums text-right', style: { color: band.color } }, score.coverage > 0 ? fmtScore(score.final) : '—'))));

    // ── Edit, audits and notes all live in the review now (per Isaac, Dec 3). The scorecard shows the counts in its
    // table and carries the review's notes over, read-only. One button opens the review's steps for this month.
    const openReview = () => { close(); openMeetingLogModal(profile, scorecardDeptOf(profile), tpl, canEdit, { editReview: period }); };
    const rv = (typeof meetingsFor === 'function' ? meetingsFor(profileId) : []).find(x => x.kind === 'review' && String(x.period || x.meeting_date || '').slice(0, 7) === period) || null;
    const noteLab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-0.5' }, t);
    const rvItems = rv ? (rv.action_items || []).filter(a => a && String(a.text || '').trim()) : [];
    modal.append(el('div', { class: 'mb-4' },
      el('div', { class: 'flex items-center justify-between gap-2 mb-2' },
        el('h3', { class: 'text-xs font-bold uppercase tracking-widest text-muted-' }, 'Coaching Notes' + (rv ? ' \u00b7 from the review on ' + _mtgFmt(rv.meeting_date) : '')),
        canEditNow && typeof openMeetingLogModal === 'function' ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)', border: 'none', cursor: 'pointer' },
          title: 'Numbers, call audits, accuracy checks and notes are all entered in the review', onclick: openReview }, rv ? 'Edit in the review \u2192' : 'Start the review \u2192') : null),
      rv ? el('div', { class: 'rounded-lg border p-3 flex flex-col gap-2', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
          (rv.focus || []).length ? el('div', {}, noteLab('Focus areas'), el('div', { class: 'flex flex-wrap gap-1.5' }, ...rv.focus.map(f => el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold', style: { background: 'rgba(223,100,58,.12)', color: '#DF643A' } }, f)))) : null,
          rv.notes ? el('div', {}, noteLab('Overview by metric'), el('div', { class: 'text-xs whitespace-pre-wrap' }, rv.notes)) : null,
          rv.wins ? el('div', {}, noteLab('Wins'), el('div', { class: 'text-xs whitespace-pre-wrap' }, rv.wins)) : null,
          rvItems.length ? el('div', {}, noteLab('Action items'), ...rvItems.map(a => el('div', { class: 'text-xs', style: { color: a.done ? 'var(--text-muted)' : 'var(--text)', textDecoration: a.done ? 'line-through' : 'none' } }, (a.done ? '\u2713 ' : '\u2022 ') + (a.focus ? a.focus + ': ' : '') + a.text))) : null,
          !(rv.focus || []).length && !rv.notes && !rv.wins && !rvItems.length ? el('div', { class: 'text-[11px] text-muted-' }, 'The review was logged with no notes.') : null)
        : el('div', { class: 'text-[11px] text-muted-' }, 'No performance review is logged for this month yet. Its notes show here once it is.'),
      // Notes typed on the scorecard before this change stay readable.
      draft.notes ? el('div', { class: 'mt-2' }, noteLab('Notes typed on the scorecard earlier'), el('div', { class: 'text-xs whitespace-pre-wrap' }, draft.notes)) : null));

    // ── Footer — stamps on the left, actions on the right.
    const _me = (state.profile && state.profile.full_name) || 'Admin';
    const _today = new Date().toISOString().slice(0, 10);
    modal.append(
      el('div', { class: 'flex items-center justify-between gap-2 flex-wrap' },
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          // "Reviewed with agent" is ticked on the board's table now (per Isaac, Dec 3); here it only reads back.
          draft.reviewed && (draft.reviewed.on || draft.reviewed.coaching) ? el('span', { class: 'text-[11px] font-semibold', style: { color: '#3E5A3A' } }, '\u2611 Reviewed with agent \u00b7 '
            + [draft.reviewed.on ? 'review ' + fmt.dateShort(draft.reviewed.on) : '', draft.reviewed.coaching && draft.reviewed.coaching.on ? 'coaching ' + fmt.dateShort(draft.reviewed.coaching.on) : ''].filter(Boolean).join(' \u00b7 ')) : null,
          // No Finalize & Lock button (per Isaac, Dec 4): the scorecard locks by itself when the review's meeting date is
          // entered on the Scorecards table. Anyone who can score it (team lead or admin) can unlock it to make an edit;
          // it locks again when this pop-up is closed.
          locked && canEdit ? el('button', {
            class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition hover:brightness-95',
            style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
            title: 'Reopen this scorecard to change something. It locks again when you close it.',
            onclick: () => { draft.finalized = null; _unlockedHere = true; upsertCard(profileId, { finalized: null }); render(); },
          }, 'Unlock to edit') : null,
        ),
        el('div', { class: 'flex gap-2' },
          canEditNow ? el('button', {
            class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border',
            style: { borderColor: '#DC2626', color: '#DC2626' },
            title: 'Clear all entries for this agent + period',
            onclick: () => {
              if (!confirm('Clear ' + name + '\'s scorecard for ' + periodLabel + '?')) return;
              delete state._scorecardData[cardKey];
              saveDemoData();
              close();
            },
          }, 'Clear Scorecard') : null,
          el('button', {
            class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold',
            style: { background: 'var(--accent)', color: 'var(--accent-text)' },
            onclick: close,
          }, 'Done'),
        ),
      ),
    );
  };

  render();
  document.body.append(overlay);
}

// Template editor — edit metric weights + attendance penalty weights.
// Phase-1 single-template editor; Phase-2 would extend to multi-template.
// ════════════════════════════════════════════════════════════════════════
// SCORECARDS — 1:1 MEETING LOG (per Isaac, Sep 2026)
// Team leads meet every agent twice a month: the first is the performance
// / metric review (start of month), the second is coaching — training and
// what to actively work on. Each meeting is logged against the agent, open
// action items carry forward into the next one, and the timeline reads as
// a story: what was asked, what changed, what the scorecard did next.
// Table: public.scorecard_meetings (scorecard_meetings.sql).
// ════════════════════════════════════════════════════════════════════════
const MEETING_KINDS = {
  review:   { label: 'Performance review', short: 'Review',   color: '#DF643A', desc: 'Start of month — scorecard + metric review' },
  coaching: { label: 'Coaching session',   short: 'Coaching', color: '#1F6F84', desc: 'Mid-month review — training + what to actively work on' },
};
const MEETING_CADENCE_DAYS = 14;
function _mtgAll() { return Array.isArray(state._scorecardMeetings) ? state._scorecardMeetings : (state._scorecardMeetings = []); }
function meetingsFor(profileId) {
  return _mtgAll().filter(m => m.profile_id === profileId && m.kind !== 'annual')   // the annual review (kind 'annual') is its own thing: scorecard-board.js
    .sort((a, b) => String(b.meeting_date || '').localeCompare(String(a.meeting_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}
async function loadScorecardMeetingsCloud(force) {
  if (typeof DEMO !== 'undefined' && DEMO) return;
  if (typeof supabase === 'undefined' || !supabase) return;
  if (state._scorecardMeetingsLoaded && !force) return;
  state._scorecardMeetingsLoaded = true;
  try {
    const { data, error } = await supabase.from('scorecard_meetings').select('*').order('meeting_date', { ascending: false });
    if (error) { if (/scorecard_meetings/i.test(error.message || '')) state._scorecardMeetingsMissing = true; else console.warn('meetings load', error); return; }
    state._scorecardMeetings = data || [];
    state._scorecardMeetingsMissing = false;
    if (state.view === 'scorecards') mountApp();
  } catch (e) { console.warn('meetings load failed', e); }
}
async function saveScorecardMeeting(m) {
  const all = _mtgAll();
  const local = (row) => { const i = all.findIndex(x => x.id === row.id); if (i >= 0) all[i] = row; else all.unshift(row); saveDemoData(); };
  if ((typeof DEMO !== 'undefined' && DEMO) || state._scorecardMeetingsMissing || typeof supabase === 'undefined' || !supabase) {
    local({ ...m, id: m.id || ('local-' + Date.now()), created_at: m.created_at || new Date().toISOString() });
    return true;
  }
  const payload = { ...m, updated_at: new Date().toISOString() };
  if (!payload.id) delete payload.id;
  const { data, error } = await supabase.from('scorecard_meetings').upsert(payload).select().single();
  if (error) { toast('Meeting save failed: ' + error.message, 'error'); return false; }
  local(data);
  return true;
}
async function deleteScorecardMeeting(id) {
  const all = _mtgAll();
  const i = all.findIndex(x => x.id === id); if (i >= 0) all.splice(i, 1);
  saveDemoData();
  if ((typeof DEMO !== 'undefined' && DEMO) || String(id).startsWith('local-') || typeof supabase === 'undefined' || !supabase) return;
  const { error } = await supabase.from('scorecard_meetings').delete().eq('id', id);
  if (error) toast('Delete failed: ' + error.message, 'error');
}
// A review's notes are one text field. The stepped review keeps a note per metric in it as headed paragraphs
// ("Close %:" on its own line, then the note); anything not under a known heading is "other".
function _mtgNotesParse(txt, labels) {
  const buf = { _other: [] }; let cur = '_other';
  const OLD = { 'Audit Score (Calls):': 'Call Audits', 'Accuracy Score:': 'Accuracy' };   // headings saved before a metric was renamed
  String(txt || '').split('\n').forEach(line => { const t = line.trim(); const hit = labels.find(l => t === l + ':') || (OLD[t] && labels.includes(OLD[t]) ? OLD[t] : null); if (hit) { cur = hit; buf[cur] = buf[cur] || []; } else (buf[cur] = buf[cur] || []).push(line); });
  const out = {}; for (const k of Object.keys(buf)) out[k] = buf[k].join('\n').trim(); return out;
}
function _mtgNotesCompose(N, labels) {
  // "Other" goes first, above every heading, so it reads back as other and not as part of the last metric's note.
  return [String(N._other || '').trim(), ...labels.filter(l => String(N[l] || '').trim()).map(l => l + ':\n' + String(N[l]).trim())].filter(Boolean).join('\n\n');
}
const _mtgIso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const _mtgDays = (iso) => iso ? Math.floor((Date.now() - new Date(String(iso).slice(0, 10) + 'T12:00').getTime()) / 86400000) : null;
const _mtgFmt = (iso) => iso ? new Date(String(iso).slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
// Cadence status for an agent: last meeting, days since, what's due.
function meetingCadence(profileId) {
  const ms = meetingsFor(profileId);
  const last = ms[0] || null;
  const days = last ? _mtgDays(last.meeting_date) : null;
  const ym = _mtgIso(new Date()).slice(0, 7);
  const reviewThisMonth = ms.some(m => m.kind === 'review' && (typeof reviewBoardMonth === 'function' ? reviewBoardMonth(m) : String(m.period || m.meeting_date || '').slice(0, 7)) === ym);
  const coachingThisMonth = ms.some(m => m.kind === 'coaching' && String(m.period || m.meeting_date || '').slice(0, 7) === ym);
  const dayOfMonth = new Date().getDate();
  let status, color, label;
  if (!last) { status = 'never'; color = '#DC2626'; label = 'No 1:1 logged'; }
  else if (days > MEETING_CADENCE_DAYS) { status = 'overdue'; color = '#DC2626'; label = days + 'd since last 1:1 — overdue'; }
  else if (!reviewThisMonth && dayOfMonth > 10) { status = 'review_due'; color = '#A9441F'; label = 'Monthly review not logged'; }
  else { status = 'ok'; color = '#5F6C5B'; label = 'Last 1:1 ' + days + 'd ago'; }
  const openItems = ms.length ? (ms[0].action_items || []).filter(a => a && !a.done).length : 0;
  return { last, days, status, color, label, reviewThisMonth, coachingThisMonth, openItems, count: ms.length, nextKind: reviewThisMonth ? 'coaching' : 'review' };
}
// Plain-English insights built from the meeting history + scorecards.
function meetingInsights(profile, tpl) {
  const ms = meetingsFor(profile.id).slice().reverse();   // oldest → newest
  const out = [];
  if (!ms.length) return ['No meetings logged yet — the story starts with the first one.'];
  const scoreFor = (period) => { const c = (state._scorecardData || {})[profile.id + '|' + period]; const s = c ? computeScorecardScore(c, tpl, period, profile.id) : null; return (s && s.coverage > 0) ? s.final : null; };
  const periods = [...new Set(ms.map(m => String(m.period || m.meeting_date || '').slice(0, 7)))].filter(Boolean).sort();
  const scored = periods.map(p => ({ p, s: scoreFor(p) })).filter(x => x.s != null);
  if (scored.length >= 2) {
    const a = scored[0].s, b = scored[scored.length - 1].s, d = b - a;
    out.push('Composite ' + (d >= 0 ? 'up' : 'down') + ' ' + Math.abs(d).toFixed(1) + ' pts across ' + scored.length + ' reviewed months (' + a.toFixed(0) + '% → ' + b.toFixed(0) + '%)' + (d >= 5 ? ' — the coaching is landing.' : d <= -5 ? ' — worth a harder look at what changed.' : '.'));
    let streak = 0; for (let i = scored.length - 1; i > 0 && scored[i].s >= scored[i - 1].s; i--) streak++;
    if (streak >= 2) out.push(streak + ' straight months of improvement.');
  }
  const gaps = []; for (let i = 1; i < ms.length; i++) { const g = (new Date(ms[i].meeting_date) - new Date(ms[i - 1].meeting_date)) / 86400000; if (g > 0) gaps.push(g); }
  if (gaps.length) { const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length; out.push('Meeting every ' + Math.round(avg) + ' days on average' + (avg > MEETING_CADENCE_DAYS + 4 ? ' — behind the 2-week cadence.' : ' — on cadence.')); }
  let asked = 0, done = 0, carriedTwice = 0;
  ms.forEach(m => (m.action_items || []).forEach(a => { asked++; if (a.done) done++; if (a.carried_from && a.carried_count >= 2) carriedTwice++; }));
  if (asked) out.push(done + ' of ' + asked + ' action items closed (' + Math.round(done / asked * 100) + '%)' + (carriedTwice ? ' · ' + carriedTwice + ' item' + (carriedTwice === 1 ? '' : 's') + ' carried 2+ meetings — stuck.' : '.'));
  const fc = new Map(); ms.forEach(m => (m.focus || []).forEach(f => { const k = String(f).trim(); if (k) fc.set(k, (fc.get(k) || 0) + 1); }));
  const rec = [...fc.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (rec.length) out.push('Keeps coming up: ' + rec.map(([k, n]) => k + ' (' + n + '×)').join(', ') + '.');
  const lastM = ms[ms.length - 1];
  if (lastM && lastM.kind === 'coaching' && (lastM.focus || []).length) out.push('Currently working on: ' + lastM.focus.join(', ') + '.');
  return out;
}

function openMeetingLogModal(profile, dept, tpl, canEdit, opts) {
  opts = opts || {};
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  const modal = el('div', { class: 'card w-full max-w-3xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);
  let editing = null;
  let rvOvOpen = null;   // the rate metric whose manual-override box is open
  let rvStep = 0, rvNotes = {}, rvFor = null;   // the stepped performance review: which step, its per-metric notes, and the meeting they belong to

  const scoreFor = (period) => { const c = (state._scorecardData || {})[profile.id + '|' + period]; const s = c ? computeScorecardScore(c, tpl, period, profile.id) : null; return (s && s.coverage > 0) ? s : null; };
  const chip = (kind) => { const k = MEETING_KINDS[kind] || MEETING_KINDS.coaching; return el('span', { class: 'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider', style: { background: k.color + '22', color: k.color } }, k.short); };

  // The review a coaching session follows up on (per Isaac, Dec 3): the same month's performance review if there is
  // one, else the latest review before the session. Looked up when the form draws; nothing extra is stored.
  const reviewBehind = (m) => {
    const rs = meetingsFor(profile.id).filter(x => x.kind === 'review' && x.id !== m.id && String(x.meeting_date || '').slice(0, 10) <= String(m.meeting_date || '9999').slice(0, 10));
    // The review this coaching session follows up on: the one held in the same month (which scores the month before).
    return rs.find(x => (typeof reviewBoardMonth === 'function' ? reviewBoardMonth(x) : String(x.period || x.meeting_date || '').slice(0, 7)) === String(m.period || '').slice(0, 7)) || rs[0] || null;
  };
  const startNew = (kind, forPeriod) => {
    const ms = meetingsFor(profile.id);
    const prev = ms[0];
    const carried = prev ? (prev.action_items || []).filter(a => a && !a.done).map(a => Object.assign({ text: a.text, done: false, carried_from: prev.meeting_date, carried_count: (a.carried_count || 0) + 1 }, a.focus ? { focus: a.focus } : {})) : [];
    // Logged from the board for another month (per Isaac, Nov 9): the meeting lands in that month (its first day).
    const now = _mtgIso(new Date());
    // A review scores the month BEFORE the one it is held in (per Isaac, Dec 4). Started without a month (the
    // "+ Performance review" button), it is this month's review, so it scores last month.
    if (kind === 'review' && !forPeriod && typeof reviewScoreMonth === 'function') forPeriod = reviewScoreMonth(now.slice(0, 7));
    const heldNow = kind === 'review' && typeof reviewBoardMonth === 'function' && reviewBoardMonth({ kind: 'review', period: forPeriod, created_at: now }) === now.slice(0, 7);
    const today = forPeriod && forPeriod !== now.slice(0, 7) && !heldNow ? forPeriod + '-01' : now;
    editing = { profile_id: profile.id, dept, period: forPeriod || today.slice(0, 7), kind, meeting_date: today,
      lead_id: state.profile?.id || null, lead_name: state.profile?.full_name || '', notes: '', wins: '', focus: [], action_items: carried };
    // A coaching session starts from the review's focus areas, so the lead follows up on what was agreed there.
    if (kind === 'coaching') { const rv = reviewBehind(editing); if (rv && Array.isArray(rv.focus)) editing.focus = rv.focus.slice(); }
    render();
  };

  const form = () => {
    const m = editing;
    const inp = (key, ph, rows) => el(rows ? 'textarea' : 'input', Object.assign({
      class: 'w-full rounded-lg border px-2.5 py-1.5 text-xs', style: { borderColor: 'var(--border-2)', background: 'var(--card)' },
      placeholder: ph, value: m[key] || '', oninput: (e) => { m[key] = e.target.value; },
    }, rows ? { rows } : { type: 'text' }));
    const focusSuggest = [...new Set([...(tpl.metrics || []).map(x => x.label), ...meetingsFor(profile.id).flatMap(x => x.focus || [])])];
    // Focus areas and action items are one thing (per Isaac, Dec 3): each focus area is a heading with the action items
    // that serve it underneath. An action item remembers its focus area (a.focus); ones with none — carried over from
    // before this, or added loose — sit under "Other action items". The meeting still saves `focus` and `action_items`.
    const planBox = el('div', { class: 'flex flex-col gap-2' });
    const drawPlan = () => {
      planBox.innerHTML = '';
      m.focus = m.focus || []; m.action_items = m.action_items || [];
      const itemRow = (a) => el('div', { class: 'flex items-center gap-2' },
        el('input', { type: 'checkbox', checked: !!a.done, title: 'Done', style: { accentColor: 'var(--accent)' }, onchange: (e) => { a.done = e.target.checked; } }),
        el('input', { type: 'text', value: a.text || '', placeholder: 'What the rep will do, in a way you can check\u2026', class: 'flex-1 rounded-lg border px-2.5 py-1 text-xs', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, oninput: (e) => { a.text = e.target.value; } }),
        a.carried_from ? el('span', { class: 'text-[9px] uppercase tracking-wider font-bold whitespace-nowrap', style: { color: '#A9441F' }, title: 'Open item carried from the ' + _mtgFmt(a.carried_from) + ' meeting' }, 'carried' + (a.carried_count >= 2 ? ' \u00d7' + a.carried_count : '')) : null,
        el('button', { class: 'text-xs text-muted-', title: 'Remove this action item', onclick: () => { const i = m.action_items.indexOf(a); if (i >= 0) m.action_items.splice(i, 1); drawPlan(); } }, '\u00d7'));
      const addBtn = (f) => el('button', { class: 'self-start text-[11px] font-semibold', style: { color: 'var(--accent)' },
        onclick: () => { const a = { text: '', done: false }; if (f) a.focus = f; m.action_items.push(a); drawPlan(); setTimeout(() => { const box = planBox.querySelector('[data-focus="' + (f || '') + '"]'); const t = box ? box.querySelectorAll('input[type=text]') : []; if (t.length) t[t.length - 1].focus(); }, 0); } }, '+ Action item');
      const group = (f, title, removable) => { const items = m.action_items.filter(a => f ? a.focus === f : (!a.focus || !m.focus.includes(a.focus)));
        return el('div', { class: 'rounded-lg border p-2 flex flex-col gap-1.5', 'data-focus': f || '', style: { borderColor: 'var(--border)', background: 'var(--card)' } },
          el('div', { class: 'flex items-center gap-2' },
            f ? el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-bold', style: { background: 'rgba(223,100,58,.12)', color: '#DF643A' } }, title) : el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, title),
            el('span', { class: 'text-[10px] text-muted-' }, items.length ? items.filter(a => !a.done).length + ' open' : 'no action items yet'),
            removable ? el('button', { class: 'ml-auto text-xs text-muted-', title: 'Remove this focus area (its action items move to Other)', onclick: () => { m.focus = m.focus.filter(x => x !== f); drawPlan(); } }, '\u00d7') : null),
          ...items.map(itemRow), addBtn(f)); };
      m.focus.forEach(f => planBox.append(group(f, f, true)));
      const loose = m.action_items.filter(a => !a.focus || !m.focus.includes(a.focus));
      if (loose.length || !m.focus.length) planBox.append(group('', m.focus.length ? 'Other action items' : 'Action items', false));
      // Add a focus area: the scorecard's metrics and anything used before (no free typing, per Isaac Dec 3: the rest goes under Anything else).
      planBox.append(el('div', { class: 'flex flex-wrap gap-1.5 items-center' },
        el('span', { class: 'text-[10px] text-muted-' }, 'Add a focus area:'),
        ...focusSuggest.filter(x => !m.focus.includes(x)).slice(0, 8).map(x => el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { m.focus.push(x); drawPlan(); } }, '+ ' + x))));
    };
    drawPlan();
    // ── Performance review: the SCORE lives here (per Isaac). Period
    // defaults to the meeting's month; any prior / future month can be
    // picked. Inputs write straight to that month's scorecard.
    // Coaching only: what the performance review said, read-only, so the session picks up where the review left off.
    const fromReview = () => {
      if (m.kind !== 'coaching') return null;
      const rv = reviewBehind(m);
      const lab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-0.5' }, t);
      if (!rv) return el('div', { class: 'rounded-lg border px-3 py-2 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text-muted)' } },
        'No performance review is logged for this rep yet, so there is nothing to carry over. Log the review first and what was agreed in it shows up here.');
      // The whole review, read-only (per Isaac, Dec 4: the coaching session is "just a touching base on those things so
      // most of this pop up box should just pull over from the review card"): the month's scores, the focus areas, the
      // specifics and the rep's goals, then each metric's overview note and the wins.
      const ymR = String(rv.period || rv.meeting_date || '').slice(0, 7);
      const live = (state._scorecardData || {})[profile.id + '|' + ymR], liveSc = live ? computeScorecardScore(live, tpl, ymR, profile.id) : null, on = !!(liveSc && liveSc.coverage > 0);
      const saved = (state._scorecardPrevM || {})[profile.id + '|' + ymR];
      if (!on && saved === undefined && /^\d{4}-\d{2}$/.test(ymR) && typeof loadScorecardMonthOf === 'function') loadScorecardMonthOf(profile.id, ymR, () => { if (overlay.isConnected) render(); });
      const secScore = (id) => on ? liveSc.breakdown[id] : (saved && saved.sec && saved.sec[id] ? saved.sec[id].score : null);
      const total = on ? liveSc.final : (saved && saved.score != null ? saved.score : (rv.score_snapshot != null ? Number(rv.score_snapshot) : null));
      const box = (label, v, solid) => el('span', { class: 'rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap ' + (solid ? 'font-black' : 'font-semibold'),
        style: !Number.isFinite(v) ? { background: 'var(--card-2)', color: 'var(--text-muted)' } : solid ? { background: scorecardBand(v).color, color: '#FFFFFF' } : { background: scorecardBand(v).bg, color: scorecardBand(v).color } },
        label + ' · ' + (Number.isFinite(v) ? fmtScore(v, 1) : '—'));
      const metricLabels = [...(scorecardTplFor(tpl, ymR).metrics || []).filter(x => x.source === 'manual' || x.source === 'indicators').map(x => x.label), 'Attendance'];
      const N = _mtgNotesParse(rv.notes, [...metricLabels, 'Rep Goals']);
      const text = (t) => el('div', { class: 'text-xs whitespace-pre-wrap' }, t);
      const items = (rv.action_items || []).filter(a => a && String(a.text || '').trim());
      const perMetric = metricLabels.filter(l => String(N[l] || '').trim());
      return el('div', { class: 'rounded-lg border p-3 flex flex-col gap-2.5', style: { borderColor: 'var(--border-2)', background: 'var(--card)' } },
        el('div', { class: 'flex items-center justify-between gap-2 flex-wrap' },
          el('div', { class: 'text-xs font-bold' }, 'From the performance review · ' + _mtgFmt(rv.meeting_date) + (rv.lead_name ? ' · ' + rv.lead_name : '')),
          el('span', { class: 'flex items-center gap-1 flex-wrap justify-end', title: 'Scorecard for ' + ymR }, ...(scorecardTplFor(tpl, ymR).metrics || []).map(x => box(String(x.label).replace(/ Score$/, ''), secScore(x.id))), box('Total', total, true))),
        (rv.focus || []).length ? el('div', {}, lab('Focus areas'), el('div', { class: 'flex flex-wrap gap-1.5' }, ...rv.focus.map(f => el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold', style: { background: 'rgba(223,100,58,.12)', color: '#A9441F' } }, f)))) : null,
        String(N._other || '').trim() ? el('div', {}, lab('Focus Area Specifics'), text(N._other)) : null,
        String(N['Rep Goals'] || '').trim() ? el('div', {}, lab('Rep Goals'), text(N['Rep Goals'])) : null,
        ...perMetric.map(l => el('div', {}, lab(l), text(N[l]))),
        rv.wins ? el('div', {}, lab('Wins'), text(rv.wins)) : null,
        items.length ? el('div', {}, lab('Action items from the review'), ...items.map(a => el('div', { class: 'text-xs', style: { color: a.done ? 'var(--text-muted)' : 'var(--text)', textDecoration: a.done ? 'line-through' : 'none' } }, (a.done ? '✓ ' : '• ') + (a.focus ? a.focus + ': ' : '') + a.text))) : null,
        !(rv.focus || []).length && !String(rv.notes || '').trim() && !rv.wins && !items.length ? el('div', { class: 'text-[11px] text-muted-' }, 'The review was saved with nothing written in it.') : null);
    };
    const saveBtn = () => el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
      onclick: async () => {
        if (!m.meeting_date) { toast('Pick a date', 'warn'); return; }
        m.action_items = (m.action_items || []).filter(a => a && String(a.text || '').trim());
        const sc = scoreFor(m.period); m.score_snapshot = sc ? sc.final : null;
        const kind0 = m.kind, period0 = m.period;
        if (await saveScorecardMeeting(m)) {
          editing = null;
          // Saving a performance review goes straight to the scorecard for one last look; the lead locks it from there
          // (per Isaac, Dec 4). A coaching write-up stays on this pop-up as before.
          if (kind0 === 'review') { toast('Review saved \u2014 the scorecard locks when you enter the meeting date', 'success'); overlay.remove(); if (state.view === 'scorecards') mountApp();
            openScorecardDetailModal(profile, period0, tpl, (pid, patch) => scorecardUpsertCard(pid, period0, patch), canEdit); return; }
          toast('Coaching notes saved', 'success'); render(); if (state.view === 'scorecards') mountApp();
        }
      } }, m.id ? 'Save changes' : m.kind === 'coaching' ? 'Save coaching notes' : 'Save review');
    // (The meeting date and the Reviewed with agent tick are on the Scorecards table now, per Isaac Dec 3: the lead
    // writes the review up first and meets the rep later, so the date belongs to the meeting, not to the write-up.)
    const cancelBtn = () => el('span', { class: 'inline-flex items-center gap-2' },
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { editing = null; render(); } }, 'Cancel'),
      m.id && canEdit ? el('button', { class: 'text-[11px] font-semibold', style: { color: '#DC2626', background: 'transparent' }, title: 'Delete this saved ' + (m.kind === 'coaching' ? 'coaching session' : 'review'),
        onclick: async () => { if (!confirm('Delete this meeting?')) return; await deleteScorecardMeeting(m.id); editing = null; render(); if (state.view === 'scorecards') mountApp(); } }, 'Delete') : null);
    const k = MEETING_KINDS[m.kind];
    // ── Performance review, in steps (per Isaac, Dec 3): one bar per scorecard metric across the top (Close %, Audit
    // Score, Accuracy, Attendance — whatever the department's template has), then Plan. Click a bar or use Back /
    // Next. Each metric step holds its number and a note on what drove it; the notes are saved together in the
    // meeting's one notes field, a headed paragraph per metric, so nothing new is stored.
    const reviewSteps = () => reviewStepsWith(scorecardTplFor(tpl, m.period));   // the month's own template (Indicators from Jan 2027)
    const reviewStepsWith = (tpl) => {
      const merged = scorecardUsesIndicators(m.period) && !(tpl.metrics || []).some(x => x.id === 'accuracy');
      const now = new Date();
      const opts = [];
      for (let i = -12; i <= 2; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        opts.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) });
      }
      if (!opts.some(o => o.key === m.period)) opts.push({ key: m.period, label: m.period });
      opts.sort((a, b) => b.key.localeCompare(a.key));
      const card = (state._scorecardData || {})[profile.id + '|' + m.period] || { metrics: {}, attendance: {} };
      const sc = computeScorecardScore(card, tpl, m.period, profile.id);
      const band = scorecardBand(sc && sc.coverage > 0 ? sc.final : null);
      const att = tpl.attendance || {}, hasAtt = (att.penalties || []).length > 0;
      const attScore = hasAtt ? computeAttendanceScore(card.attendance || {}, att, m.period, profile && profile.id) : null;
      const attW = ((tpl.metrics || []).find(x => x.source === 'attendance') || {}).weight;
      const steps = [...(tpl.metrics || []).filter(x => x.source === 'manual' || x.source === 'indicators').map(x => ({ key: x.id, label: x.label, w: x.weight, rate: scorecardIsRateMetric(x.id, m.period), ind: x.source === 'indicators' })),
        ...(hasAtt ? [{ key: 'attendance', label: 'Attendance', w: attW, att: true }] : []), { key: 'plan', label: 'Overview', plan: true }];   // was "Plan" (renamed per Isaac, Dec 3)
      const labels = [...steps.filter(s => !s.plan).map(s => s.label), 'Rep Goals'];   // 'Rep Goals' is the Overview step's goals box (per Isaac, Dec 4), saved under its own heading like the metric notes
      if (rvFor !== m) { rvFor = m; rvStep = 0; rvNotes = _mtgNotesParse(m.notes, labels); }
      if (rvStep >= steps.length) rvStep = steps.length - 1;
      const S = steps[rvStep], last = rvStep === steps.length - 1;
      const metricVal = (s) => { const v = card.metrics ? card.metrics[s.key] : undefined; return Number.isFinite(v) ? v : null; };
      const autoOf = (s) => (typeof scorecardAutoMetric === 'function' ? scorecardAutoMetric(profile.id, s.key, m.period) : null);
      const rateOf = (s) => { const o = scorecardRateOverride(card, s.key); if (o != null) return o; const a = autoOf(s); return a != null ? a : metricVal(s); };   // override, else calculated, else typed
      const setOverride = (key, n) => { const mm = { ...(card.metrics || {}) }; mm[key + '_override'] = n == null ? null : n;
        mm[key + '_override_by'] = n == null ? null : ((state.profile && state.profile.full_name) || 'someone') + ' \u00b7 ' + new Date().toISOString().slice(0, 10);
        scorecardUpsertCard(profile.id, m.period, { metrics: mm }); };
      const setMetric = (key, n) => { const mm = { ...(card.metrics || {}) }; if (n == null) delete mm[key]; else mm[key] = n; scorecardUpsertCard(profile.id, m.period, { metrics: mm }); };
      const shown = (s) => s.plan ? ((m.focus || []).length ? m.focus.length + ' focus' : '') : s.att ? (attScore != null ? fmtScore(attScore, 1) : '') : s.ind ? (autoOf(s) != null ? fmtScore(autoOf(s), 1) : '') : (s.rate ? (rateOf(s) != null ? rateOf(s) + '%' : '') : metricVal(s) != null ? String(metricVal(s)) : autoOf(s) != null ? String(autoOf(s)) : '');
      const lab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-1' }, t);
      const noteBox = (key, ph, rows) => el('textarea', { rows: rows || 4, placeholder: ph, class: 'w-full rounded-lg border px-2.5 py-1.5 text-xs', style: { borderColor: 'var(--border-2)', background: 'var(--card)' },
        value: rvNotes[key] || '', oninput: (e) => { rvNotes[key] = e.target.value; m.notes = _mtgNotesCompose(rvNotes, labels); } }, rvNotes[key] || '');
      const numBox = (value, attrs) => el('input', Object.assign({ type: 'number', min: '0', value, class: 'rounded-lg border px-2.5 py-1.5 text-sm font-bold tabular-nums', style: { borderColor: 'var(--border-2)', width: '96px', background: 'var(--card)' } }, attrs));
      const bars = el('div', { class: 'grid gap-1.5', style: { gridTemplateColumns: 'repeat(' + steps.length + ', minmax(0, 1fr))' } },
        ...steps.map((s, i) => { const on = i === rvStep, v = shown(s), noted = !s.plan && String(rvNotes[s.label] || '').trim();
          return el('button', { class: 'text-left rounded-lg px-2.5 py-1.5 transition min-w-0', 'aria-pressed': on ? 'true' : 'false', title: s.label + (s.w != null ? ' · ' + Math.round(s.w * 100) + '% of the scorecard' : ''),
            style: { background: on ? 'var(--card)' : 'transparent', border: '1px solid ' + (on ? k.color : 'var(--border-2)'), boxShadow: on ? 'inset 0 -3px 0 ' + k.color : 'none' }, onclick: () => { rvStep = i; render(); } },
            el('div', { class: 'text-[10px] uppercase tracking-wider font-bold truncate', style: { color: on ? 'var(--text)' : 'var(--text-muted)' } }, (i + 1) + ' · ' + s.label),
            el('div', { class: 'flex items-baseline gap-1.5' },
              el('span', { class: 'text-sm font-black tabular-nums', style: { color: v ? 'var(--text)' : 'var(--text-subtle)' } }, v || '—'),
              noted ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, 'noted') : null)); }));
      // What goes into the step (per Isaac, Dec 3 — like the zones on close rate): a row of chips under each number.
      const pill = (t, tone, tip) => el('span', { class: 'rounded px-1.5 py-0.5 font-semibold shrink-0', title: tip || '', style: tone === 'bad' ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' } : tone === 'good' ? { background: 'rgba(62,90,58,.14)', color: '#3E5A3A' } : { background: 'var(--card-2)', color: 'var(--text)' } }, t);
      const inputs = (...kids) => el('div', { class: 'flex items-center gap-1.5 flex-wrap text-[10px]' }, ...kids.filter(Boolean));
      const hint = (t) => el('span', { class: 'text-muted-' }, t);
      // One row when it fits; when it does not, it wraps to a second line. It never scrolls sideways (per Isaac, Dec 4).
      const oneRow = (...kids) => el('div', { class: 'flex items-center gap-1 text-[10px] whitespace-nowrap flex-wrap' }, ...kids.filter(Boolean));
      const rub = (typeof SCORECARD_CALL_RUBRICS !== 'undefined' && (SCORECARD_CALL_RUBRICS[dept] || SCORECARD_CALL_RUBRICS.inside_sales)) || { call: [], accuracy: [] };
      const audits = ((state._scorecardAudits || {})[profile.id + '|' + m.period]) || [];
      // A rubric section's average across the month's audited calls (Yes 2 · Half 1 · No 0; N/A left out), or null.
      const secAvg = (sec) => { let e = 0, pp = 0; for (const a of audits) for (const c of sec.criteria) { const g = (a.grades || {})[callAuditKey(sec, c)]; if (g == null) continue; pp += 2; e += Number(g) || 0; } return pp ? Math.round(e / pp * 100) : null; };
      const critAvg = (sec, c) => { let e = 0, pp = 0; for (const a of audits) { const g = (a.grades || {})[callAuditKey(sec, c)]; if (g == null) continue; pp += 2; e += Number(g) || 0; } return pp ? Math.round(e / pp * 100) : null; };
      const toneOf = (v) => v == null ? '' : v >= 90 ? 'good' : v < 75 ? 'bad' : '';
      // Five rows each for Call Audits and Accuracy (per Isaac, Dec 3). They are separate sets: an accuracy check needs an
      // account, so a call that never became one is audited as a call only. A filled row opens its sheet; an empty one
      // starts the next audit. More than five are all listed.
      const auditRows = (kd) => {
        const isAcc = kd === 'accuracy';
        const list = audits.filter(a => isAcc ? a.accuracy_score != null : a.call_score != null).slice().sort((x, y) => String(x.call_date || '').localeCompare(String(y.call_date || '')));
        const lines = isAcc ? rub.accuracy.flatMap(sec => sec.criteria.map(c => ({ sec, c }))) : [];
        const cols = '20px 52px minmax(76px, 1fr) ' + (isAcc ? lines.map(() => 'minmax(40px, .7fr)').join(' ') : 'minmax(80px, 1.3fr) minmax(80px, 1.2fr)') + ' 44px 104px';
        const hd = (t, tip) => el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold truncate text-muted-', title: tip || t }, t);
        const mark = (g) => g == null ? el('span', { class: 'text-muted-' }, '\u2014') : Number(g) === 2 ? el('span', { style: { color: '#3E5A3A', fontWeight: '800' } }, '\u2713') : Number(g) === 1 ? el('span', { style: { color: '#A9441F', fontWeight: '700' } }, 'half') : el('span', { style: { color: '#DC2626', fontWeight: '800' } }, '\u2717');
        const open = (a) => openCallAuditModal(profile, m.period, dept, () => render(), a || undefined, a ? !canEdit : false, kd);
        const n = Math.max(SCORECARD_AUDITS_PER_MONTH, list.length);
        const rowsEl = [];
        for (let i = 0; i < n; i++) { const a = list[i] || null; const sc1 = a ? Number(isAcc ? a.accuracy_score : (merged && typeof scorecardAuditRowScore === 'function' ? scorecardAuditRowScore(a) : a.call_score)) : null;   // Indicators months: the audit's own score, 80% call + 20% accuracy (call alone when N/A)
          rowsEl.push(el('div', { class: 'grid items-center gap-2 px-2 py-1.5 border-t text-[11px]' + (a ? ' cursor-pointer transition hover:brightness-95' : ''), style: { gridTemplateColumns: cols, borderColor: 'var(--border)', background: 'var(--card)' }, onclick: a ? () => open(a) : null },
            el('div', { class: 'tabular-nums text-muted-' }, String(i + 1)),
            el('div', { class: 'tabular-nums' }, a ? (String(a.call_date || '').slice(5, 10).replace('-', '/') || '\u2014') : ''),
            el('div', { class: 'tabular-nums font-semibold truncate' }, a ? String(a.call_ref || (a.customer_ref ? '#' + a.customer_ref : '\u2014')).replace(/^https?:\/\/(www\.)?/i, '') : ''),   // phone # is the identifier since Dec 4; an older audit falls back to its FieldRoutes #
            ...(isAcc ? lines.map(({ sec, c }) => el('div', {}, a ? mark((a.grades || {})[callAuditKey(sec, c)]) : ''))
              : [el('div', { class: 'truncate' }, a ? (a.call_type || '\u2014') : ''), el('div', { class: 'truncate text-muted-' }, a ? (a.outcome || '\u2014') : '')]),
            el('div', { class: 'tabular-nums font-bold text-right', style: a && Number.isFinite(sc1) ? { color: scorecardBand(sc1).color } : {} }, a && Number.isFinite(sc1) ? Math.round(sc1) + '%' : ''),
            a ? el('div', { class: 'text-right font-semibold', style: { color: 'var(--accent)' } }, (a.flagged && !isAcc ? '\u2691 ' : '') + 'Open \u2192')
              : canEdit ? el('button', { class: 'rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', background: 'transparent', justifySelf: 'end' }, onclick: () => open(null) }, isAcc ? '+ Check account' : '+ Audit call')
              : el('div', {})));
        }
        return el('div', { style: { overflowX: 'auto' } }, el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)', minWidth: '560px' } },
          el('div', { class: 'grid items-center gap-2 px-2 py-1', style: { gridTemplateColumns: cols, background: 'var(--card-2)' } },
            hd('#'), hd('Date'), hd('Customer', 'Customer identifier: phone #, customer ID or Plaibook URL'),
            ...(isAcc ? lines.map(({ c }) => hd(String(c.label).split(' \u2014')[0], c.label)) : [hd('Call type'), hd('Outcome')]), el('div', { class: 'text-right' }, hd('Score')), hd('')),
          ...rowsEl));
      };
      let body;
      if (S.plan) body = [
        // The total sits at the right end of the row, here and on last month's row (per Isaac, Dec 4).
        el('div', {}, lab('How the score adds up'), el('div', { class: 'flex items-center gap-2' }, el('div', { class: 'flex-1 min-w-0' }, oneRow(
          ...(tpl.metrics || []).map(x => { const v = sc && sc.breakdown ? sc.breakdown[x.id] : null; return pill(x.label + ' ' + Math.round(x.weight * 100) + '%' + (Number.isFinite(v) ? ' \u00b7 ' + fmtScore(v, 1) : ' \u00b7 not scored'), Number.isFinite(v) ? toneOf(v) : ''); }))),
          el('div', { class: 'text-[10px] shrink-0' }, pill('Total \u00b7 ' + (sc && sc.coverage > 0 ? fmtScore(sc.final, 1) : 'not scored'), sc && sc.coverage > 0 ? toneOf(sc.final) : '')))),
        // Last month beside it, to see the trend (per Isaac, Dec 4). Read from what was saved for that month.
        (() => { const prevYm = _scbShift(m.period, -1), prevName = new Date(Number(prevYm.slice(0, 4)), Number(prevYm.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long' });
          const P = (state._scorecardPrevM || {})[profile.id + '|' + prevYm];
          if (P === undefined && typeof loadScorecardMonthOf === 'function') loadScorecardMonthOf(profile.id, prevYm, () => { if (overlay.isConnected) render(); });
          if (P == null) return el('div', {}, lab('Last month \u00b7 ' + prevName), el('div', { class: 'text-[11px] text-muted-' }, 'Loading\u2026'));
          if (P.score == null && !Object.keys(P.sec || {}).length) return el('div', {}, lab('Last month \u00b7 ' + prevName), el('div', { class: 'text-[11px] text-muted-' }, 'No scorecard saved for ' + prevName + '.'));
          const arrow = (now, was) => Number.isFinite(now) && Number.isFinite(was) && Math.abs(now - was) >= 0.05 ? (now > was ? ' \u25b2 ' : ' \u25bc ') + fmtScore(Math.abs(now - was), 1) : '';
          return el('div', {}, lab('Last month \u00b7 ' + prevName), el('div', { class: 'flex items-center gap-2' }, el('div', { class: 'flex-1 min-w-0' }, oneRow(
            ...(tpl.metrics || []).map(x => { const was = P.sec && P.sec[x.id] ? P.sec[x.id].score : null, now = sc && sc.breakdown ? sc.breakdown[x.id] : null, up = Number.isFinite(now) && Number.isFinite(was) ? now - was : 0;
              return pill(x.label + ' \u00b7 ' + (Number.isFinite(was) ? fmtScore(was, 1) : 'no score') + arrow(now, was), up > 0.05 ? 'good' : up < -0.05 ? 'bad' : '', Number.isFinite(was) && Number.isFinite(now) ? 'Was ' + fmtScore(was, 1) + ' in ' + prevName + ', now ' + fmtScore(now, 1) : ''); }),
            )),
            el('div', { class: 'text-[10px] shrink-0' }, pill('Total \u00b7 ' + (P.score != null ? fmtScore(P.score, 1) + arrow(sc ? sc.final : NaN, P.score) : 'no score'), P.score == null ? '' : sc && sc.final - P.score > 0.05 ? 'good' : sc && sc.final - P.score < -0.05 ? 'bad' : '')))); })(),
        el('div', {}, lab('Wins since last time'), inp('wins', 'What improved, what they nailed…', 2)),
        // The action-item list is gone from the review (per Isaac, Dec 4): action items, advice and notes all go in the
        // one box below. The focus-area pick stays, because the Scorecards table and the coaching session read it.
        el('div', {}, lab('Focus areas'), el('div', { class: 'flex flex-wrap gap-1.5 items-center' },
          ...m.focus.map(f => el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold', title: 'Remove', style: { background: 'rgba(223,100,58,.12)', color: '#A9441F' }, onclick: () => { m.focus = m.focus.filter(x => x !== f); render(); } }, f + ' \u00d7')),
          ...focusSuggest.filter(x => !m.focus.includes(x)).slice(0, 8).map(x => el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { m.focus.push(x); render(); } }, '+ ' + x)))),
        // Renamed from "Anything else" (per Isaac, Dec 4). Still the same saved note, so what was written there before shows here.
        el('div', {}, lab('Focus Area Specifics'), noteBox('_other', 'Contract Values, Multi Year Percentages, Quality Assurance, Tonality, etc.', 4)),
        // The goals set at last year's annual review (per Isaac, Dec 17 2026: carry the annual review's goals onto the monthly cards).
        // Tick one off here and it saves back onto the annual review.
        (() => { const Y = Number(String(m.period || '').slice(0, 4)); if (!Y || typeof scorecardGoalsFor !== 'function') return null;
          const G = scorecardGoalsFor(profile, String(Y - 1)); if (!G) return null;
          const done = G.items.filter(g => g.done).length;
          return el('div', { 'data-annual-goals-ro': '1' },
            el('div', { class: 'flex items-baseline gap-2' }, lab(Y + ' goals \u00b7 from the annual review'), el('span', { class: 'ml-auto text-[11px] font-bold tabular-nums text-muted-' }, done + ' of ' + G.items.length + ' done')),
            el('div', { class: 'flex flex-col gap-1.5' }, ...G.items.map((g, i) => el('div', { class: 'flex items-start gap-2' },
              el('button', { type: 'button', disabled: canEdit ? null : true, 'aria-label': g.done ? 'Done' : 'Not done', title: canEdit ? (g.done ? 'Done \u2014 click to undo' : 'Click when they hit it') : (g.done ? 'Done' : 'Not done yet'),
                style: { width: '20px', height: '20px', flexShrink: '0', border: '1.5px solid ' + (g.done ? '#16A34A' : 'var(--border-2)'), background: g.done ? '#16A34A' : 'transparent', color: '#fff', fontSize: '12px', fontWeight: '900', lineHeight: '1', borderRadius: '4px', cursor: canEdit ? 'pointer' : 'default' },
                onclick: async () => { if (await scorecardToggleAnnualGoal(profile, String(Y - 1), i, !g.done)) render(); } }, g.done ? '\u2713' : ''),
              el('div', { class: 'text-xs', style: { lineHeight: '1.4', textDecoration: g.done ? 'line-through' : 'none', opacity: g.done ? '.7' : '1' } }, g.t)))));
        })(),
        el('div', {}, lab('Rep Goals'), noteBox('Rep Goals', 'Specific goals for the rep to hit before the next review\u2026', 3))];
      else if (S.ind) { const I = scorecardIndicators(profile.id, m.period) || { items: [], score: null, n: 0, loaded: false };
        const TONE = { green: '#3E5A3A', yellow: '#A9441F', red: '#DC2626' };
        const fv = (x, v) => v == null ? '\u2014' : x.unit === '$' ? '$' + Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10) + '%';
        const cols = 'minmax(0, 1.4fr) minmax(0, 1.6fr) 84px 56px';
        const hd = (t, r) => el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold text-muted-' + (r ? ' text-right' : '') }, t);
        body = [
        el('div', { class: 'flex items-center gap-3', 'data-sc-indicators': '1' },
          el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, S.label), el('div', { class: 'text-[11px] text-muted-' }, Math.round(S.w * 100) + '% of the scorecard \u00b7 '
            + (!I.loaded ? 'sales are still loading' : I.n + ' new sale' + (I.n === 1 ? '' : 's') + ' this month'))),
          I.score != null ? el('div', { class: 'text-right' }, el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-bold' }, 'Score'), el('div', { class: 'text-lg font-black tabular-nums', style: { color: scorecardBand(I.score).color } }, fmtScore(I.score, 1))) : null),
        el('div', { class: 'flex flex-col' },
          el('div', { class: 'grid items-center gap-2 pb-1', style: { gridTemplateColumns: cols } }, hd('Indicator'), hd('Target'), hd('This month', true), hd('Score', true)),
          ...I.items.map(x => el('div', { class: 'grid items-center gap-2 py-1.5 border-t', style: { gridTemplateColumns: cols, borderColor: 'var(--border)' } },
            el('div', { class: 'text-xs font-semibold truncate' }, x.label),
            el('div', { class: 'text-[11px] text-muted- truncate' }, x.red === x.green ? fv(x, x.green) : 'green ' + (x.strict ? 'above ' : 'at ') + fv(x, x.green) + ' \u00b7 red under ' + fv(x, x.red)),
            el('div', { class: 'text-right' }, x.value == null ? el('span', { class: 'text-xs text-muted-' }, '\u2014')
              : el('span', { class: 'rounded px-1.5 py-0.5 text-xs font-black tabular-nums', 'data-tone': x.tone, style: { background: TONE[x.tone], color: '#FFFFFF' } }, fv(x, x.value))),
            el('div', { class: 'text-xs font-bold tabular-nums text-right' }, x.score != null ? fmtScore(x.score, 1) : '\u2014')))),
        // Renewals: their own numbers, not part of the score.
        (I.renewal && I.renewal.n) ? (() => { const R = I.renewal, usd = (v) => v == null ? '\u2014' : '$' + Math.round(v).toLocaleString('en-US'), pc = (v) => v == null ? '\u2014' : (Math.round(v * 10) / 10) + '%';
          return el('div', { 'data-sc-renewals': '1' }, lab('Renewals \u00b7 not scored'),
            el('div', { class: 'grid gap-x-4 gap-y-1 text-xs', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' } },
              ...[['Renewals', String(R.n)], ['Renewal revenue', usd(R.revenue)], ['Renewal ACV', usd(R.acv)], ['Renewal multi-year %', pc(R.multiPct)], ['Avg recurring', usd(R.avgMonthly)], ['Signed agreement', pc(R.signedPct)], ['Auto Pay %', pc(R.autoPayPct)]]
                .map(([l, v]) => el('div', {}, el('div', { class: 'text-[10px] text-muted-' }, l), el('div', { class: 'font-bold tabular-nums' }, v))))); })() : null,
        el('div', {}, lab('Overview'), noteBox(S.label, 'Where the indicators landed against the targets, what drove them, what we agreed to change\u2026'))]; }
      else if (S.att) body = [
        el('div', { class: 'flex items-center gap-3' },
          el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, 'Attendance Score'), el('div', { class: 'text-[11px] text-muted-' }, (attW != null ? Math.round(attW * 100) + '% of the scorecard · ' : '') + 'starts at 100, less the deductions below')),
          el('div', { class: 'text-lg font-black tabular-nums', style: { color: scorecardBand(attScore).color } }, fmtScore(attScore, 1))),
        // What each one costs sits right of its name, beside the count (per Isaac, Dec 4; the row of boxes above is gone).
        ...(() => { const wd = typeof resolveWorkingDays === 'function' ? resolveWorkingDays(card.attendance || {}, att, m.period, profile.id) : 0;
          return (att.penalties || []).map(pn0 => attendancePenaltyAt(pn0, m.period)).map(pn => { const v = card.attendance ? card.attendance[pn.id] : undefined, n = Number(v || 0);
            const each = pn.unit === 'percent' ? Number(pn.weight || 0) : (wd ? Number(pn.weightDays || 0) / wd * 100 : 0), r1 = (x) => Math.round(x * 10) / 10;
            return el('div', { class: 'flex items-center gap-3' }, el('span', { class: 'flex-1 text-xs' }, pn.label),
              el('span', { class: 'text-[11px] tabular-nums whitespace-nowrap', style: n ? { color: '#DC2626', fontWeight: '700' } : { color: 'var(--text-muted)' } }, '\u2212' + r1(each) + ' each' + (n ? ' \u00b7 \u2212' + r1(each * n) + ' this month' : '')),
              numBox(Number.isFinite(Number(v)) && v !== '' && v != null ? String(v) : '', { step: '1', placeholder: '0',
                onchange: (e) => { const a2 = { ...(card.attendance || {}) }; a2[pn.id] = e.target.value === '' ? 0 : Number(e.target.value); scorecardUpsertCard(profile.id, m.period, { attendance: a2 }); render(); } })); }); })(),
        // Days worked: counted from the calendar (Mon-Sat). The lead changes it when the rep's month really was different:
        // lower for days taken off, higher for extra days worked (per Isaac, Dec 4). It only moves what a tardy costs
        // (one day's share of the month); the flat deductions do not use it.
        (() => { const a0 = card.attendance || {}, wdNow = typeof resolveWorkingDays === 'function' ? resolveWorkingDays(a0, att, m.period, profile.id) : 0;
          const cal = typeof resolveWorkingDays === 'function' ? resolveWorkingDays(Object.assign({}, a0, { workingDays: null }), att, m.period, profile.id) : 0, typed = Number(a0.workingDays) > 0 && Number(a0.workingDays) !== cal;
          return el('div', { class: 'flex items-center gap-3' },
            el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-xs' }, 'Days worked this month'),
              el('div', { class: 'text-[10px] text-muted-' }, (() => { const sched = typeof scorecardCalendarDays === 'function' && String(m.period) >= SCORECARD_CAL_DAYS_FROM ? scorecardCalendarDays(profile.id, m.period) : 0;
                return (sched > 0 ? 'The Calendar has ' + sched + ' day' + (sched === 1 ? '' : 's') + ' scheduled for ' + String(profile.full_name || 'this rep').split(' ')[0] + ' this month.' : 'Nothing on the Calendar for this rep and month, so this is the Mon-Sat count (' + cal + ').')
                  + ((att.penalties || []).some(x => attendancePenaltyAt(x, m.period).unit !== 'percent') ? ' Lower it for days taken off, raise it for extra days worked.' : ' For the conversation only: it does not change the score.') + (typed ? ' Changed from ' + cal + '.' : ''); })())),
            typed ? el('button', { class: 'text-[11px] font-semibold whitespace-nowrap', style: { color: 'var(--accent)', background: 'transparent' }, onclick: () => { const a2 = { ...a0 }; a2.workingDays = null; scorecardUpsertCard(profile.id, m.period, { attendance: a2 }); render(); } }, 'Back to ' + cal) : null,
            numBox(String(wdNow || ''), { min: '1', step: '1', onchange: (e) => { const a2 = { ...(card.attendance || {}) }; a2.workingDays = e.target.value === '' ? null : (Number(e.target.value) || 0); scorecardUpsertCard(profile.id, m.period, { attendance: a2 }); render(); } })); })(),
        el('div', {}, lab('Overview'), noteBox(S.label, 'Why the tardies or call-outs happened, and what changes…'))];
      else if (S.rate) {
        // Close rate / save rate: the rate goes in, the zones give the score. Inside Sales close rate comes from Plaibook
        // and cannot be typed over; where there is no calculated rate (Loyalty saves, no Plaibook seat) the lead enters it.
        const auto = autoOf(S), pb = S.key === 'close_pct' ? scorecardPlaibookRate(profile.id, m.period) : null, sv = S.key === 'save_pct' ? scorecardRevhawkSaveRate(profile.id, m.period) : null;
        const ov = scorecardRateOverride(card, S.key), ovBy = ov != null && card.metrics ? card.metrics[S.key + '_override_by'] : '';
        const rate = rateOf(S), zone = scorecardRateZone(rate), score = scorecardRateScore(rate);
        // Keep the calculated rate on the card, so the month still reads the same after the source's window moves on.
        if (canEdit && !card.finalized && auto != null && metricVal(S) !== auto) setMetric(S.key, auto);   // never on a finalized (locked) card
        const what = S.key === 'close_pct' ? 'Close rate' : 'Save rate';
        const overriding = auto != null && (ov != null || rvOvOpen === S.key);
        const linkBtn = (t, fn, tip) => el('button', { class: 'text-[11px] font-semibold whitespace-nowrap', title: tip || '', style: { color: 'var(--accent)', background: 'transparent' }, onclick: fn }, t);
        body = [
          el('div', { class: 'flex items-center gap-3 flex-wrap' },
            el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, what), el('div', { class: 'text-[11px] text-muted-' }, Math.round(S.w * 100) + '% of the scorecard · '
              + (pb ? 'Plaibook: ' + pb.sold + ' sold of ' + pb.qualified + ' qualified leads' : sv ? 'RevHawk: ' + sv.saves + ' saves, ' + sv.cancels + ' cancels' : S.key === 'close_pct' ? 'No Plaibook close rate for this rep and month — enter it' : 'No calculated save rate for this rep and month — enter it (saves ÷ saves + cancels)')),
              ov != null ? el('div', { class: 'text-[11px] font-semibold', style: { color: '#A9441F' } }, 'Manual override' + (ovBy ? ' by ' + ovBy : '') + ' \u00b7 calculated is ' + auto + '%') : null),
            // Manual override sits left of the rate (per Isaac, Dec 3), for when the calculated number is off or behind.
            auto != null && canEdit ? (overriding ? linkBtn('Use the calculated ' + auto + '%', () => { if (ov != null) setOverride(S.key, null); rvOvOpen = null; render(); })
              : linkBtn('Override this number', () => { rvOvOpen = S.key; render(); }, 'For when the calculated rate is off or not up to date')) : null,
            auto == null ? el('div', { class: 'flex items-center gap-1' }, numBox(metricVal(S) != null ? String(metricVal(S)) : '', { max: '100', step: '0.1', placeholder: 'Rate %',
                  onchange: (e) => { setMetric(S.key, e.target.value === '' ? null : Number(e.target.value)); render(); } }), el('span', { class: 'text-sm font-bold' }, '%'))
              : overriding ? el('div', { class: 'flex items-center gap-1' }, numBox(ov != null ? String(ov) : '', { max: '100', step: '0.1', placeholder: String(auto),
                  onchange: (e) => { setOverride(S.key, e.target.value === '' ? null : Number(e.target.value)); render(); } }), el('span', { class: 'text-sm font-bold' }, '%'))
              : el('div', { class: 'text-lg font-black tabular-nums' }, auto + '%'),
            // (The zone chip that sat right of the rate is gone, per Isaac Dec 4: the zone row under it already says where they fall.)
            score != null ? el('div', { class: 'text-right' }, el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-bold' }, 'Score'), el('div', { class: 'text-lg font-black tabular-nums' }, fmtScore(score, 1))) : null),
          el('div', { class: 'flex items-center gap-1 text-[10px] whitespace-nowrap', style: { overflowX: 'auto' } },
            ...SCORECARD_ZONES.slice().reverse().map((z, i, all) => { const hi = all[i + 1] ? all[i + 1].min : null, lo = Number.isFinite(z.min) ? z.min : 0;
              const on = !!(zone && zone.label === z.label);
              // The zone they fall in is filled solid with white text; the others are faded back. (It was a thin outline, which the
              // row's scroll box clipped on two sides.)
              return el('span', { class: 'rounded px-1.5 py-0.5 shrink-0 ' + (on ? 'font-black' : 'font-semibold'), 'aria-current': on ? 'true' : null, title: on ? 'This is where they are' : '',
                style: on ? { background: z.color, color: '#FFFFFF' } : { background: z.bg, color: z.color, opacity: zone ? '.55' : '1' } },
                z.label + ' ' + (hi == null ? lo + '%+' : (Number.isFinite(z.min) ? lo + '–' + hi + '%' : 'under ' + hi + '%')) + ' · ' + (hi == null ? '100' : scorecardRateScore(lo) + '–' + scorecardRateScore(hi))); }),
            ),
          el('div', {}, lab('Overview'), noteBox(S.label, 'Plaibook AI Overview')   /* the same hint for save rate as for close rate (per Isaac, Dec 4) */)];
      } else {
        // Audit Score and Accuracy come from the month's audited calls (5 per rep per month); a typed number overrides.
        const auto = autoOf(S), fromCalls = S.key === 'audit' || S.key === 'accuracy';
        const _roll = fromCalls && typeof callAuditRollup === 'function' ? callAuditRollup(profile.id, m.period) : null;
        const nAud = _roll ? (S.key === 'accuracy' ? _roll.nAcc : _roll.nCall) : 0;
        body = [
        el('div', { class: 'flex items-center gap-3' },
          el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, S.label), el('div', { class: 'text-[11px]', style: { color: fromCalls && nAud < SCORECARD_AUDITS_PER_MONTH ? '#A9441F' : 'var(--text-muted)' } }, Math.round(S.w * 100) + '% of the scorecard · '
            + (fromCalls ? nAud + ' of ' + SCORECARD_AUDITS_PER_MONTH + (S.key === 'accuracy' ? ' accounts checked this month' : ' calls audited this month') + (merged && S.key === 'audit' && _roll ? ' \u00b7 ' + _roll.nAcc + ' with the account checked' : '') + (auto != null ? ' · average ' + auto : '') : 'score 0 to 100'))),
          numBox(metricVal(S) != null ? String(metricVal(S)) : '', { max: '100', step: '0.1', placeholder: auto != null ? String(auto) : '0–100',
            onchange: (e) => { setMetric(S.key, e.target.value === '' ? null : Number(e.target.value)); render(); } })),
        // The stages sit right under the number, on one row, like the zones on close rate (per Isaac, Dec 3); the rows follow.
        fromCalls ? (S.key === 'audit'
          ? (() => {
            // Once calls are logged: a thin bar, one segment per call section in the order of the call, coloured by its score
            // (per Isaac, Dec 17 2026, "option A"). Hover a segment for its name, weight and score. Before any call is
            // logged the same bar shows empty grey (per Isaac, Dec 17 2026: "this should be a bar"); hover a segment for its weight.
            const secs = rub.call.map(sec => ({ sec, v: secAvg(sec), name: String(sec.label).replace(/\s*\(if necessary\)/i, '') }));
            const colr = (v) => v == null ? 'var(--border)' : scorecardBand(v).color;   // the app's score colours (Dec 11): 100 platinum, 90+ green, 80s yellow, 70s orange, under 70 red
            const lg = (c, t) => el('span', { class: 'inline-flex items-center gap-1' }, el('span', { style: { width: '8px', height: '8px', background: c, display: 'inline-block' } }), t);
            const mutedS = { color: 'var(--text-muted)' };
            return el('div', { 'data-call-bar': '1' },
              el('div', { class: 'flex', style: { gap: '2px', height: '10px' } }, ...secs.map(x => el('div', { style: { flex: '1 1 0', background: colr(x.v) }, title: x.name + ' \u00b7 ' + x.sec.weight + '% of the call score \u00b7 ' + (x.v != null ? x.v : 'not scored') }))),
              el('div', { class: 'flex justify-between mt-1 text-[9px] uppercase tracking-widest font-semibold', style: mutedS }, el('span', {}, 'Start of call'), el('span', {}, 'End of call')),
              el('div', { class: 'flex gap-3 mt-1 text-[10px]', style: mutedS }, lg(scorecardBand(100).color, '100'), lg(scorecardBand(95).color, '90\u201399'), lg(scorecardBand(85).color, '80\u201389'), lg(scorecardBand(75).color, '70\u201379'), lg(scorecardBand(50).color, 'under 70'), lg('var(--border)', 'not scored')));
          })()
          : oneRow(...rub.accuracy.flatMap(sec => sec.criteria.map(c => { const v = critAvg(sec, c); return pill(String(c.label).split(' \u2014')[0] + (v != null ? ' \u00b7 ' + v : ''), toneOf(v), c.label); })))) : null,
        fromCalls ? auditRows(S.key === 'accuracy' ? 'accuracy' : 'call') : null,
        // Jan 2027 on: the accuracy check is part of Call Audits, so its lines and rows sit under the calls.
        merged && S.key === 'audit' ? oneRow(...rub.accuracy.flatMap(sec => sec.criteria.map(c => { const v = critAvg(sec, c); return pill(String(c.label).split(' \u2014')[0] + (v != null ? ' \u00b7 ' + v : ''), toneOf(v), c.label); }))) : null,
        el('div', {}, lab('Overview'), noteBox(S.label, 'Where ' + S.label + ' landed against the target, what drove it, what we agreed to change…'))];
      }
      return el('div', { class: 'card p-4 flex flex-col gap-3', style: { borderLeft: '4px solid ' + k.color, background: 'var(--card-2)' } },
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('span', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: k.color, color: '#fff' } }, k.label),
          el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { color: 'var(--text)', borderColor: 'var(--border-2)' }, title: 'Open ' + (profile.full_name || 'this rep') + '’s player card', onclick: () => openDashboardPlayerCard(profile.id) }, 'Player card'),
          // Says which month's meeting this is when it scores the month before (e.g. "December's review of" [November 2026]).
          el('span', { class: 'ml-auto text-[11px] text-muted- whitespace-nowrap' }, (() => { const bm = typeof reviewBoardMonth === 'function' ? reviewBoardMonth(m.id ? m : { kind: 'review', period: m.period, created_at: _mtgIso(new Date()) }) : m.period;
            return bm !== m.period && /^\d{4}-\d{2}$/.test(bm) ? new Date(Number(bm.slice(0, 4)), Number(bm.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long' }) + '\u2019s review of' : 'Scorecard month'; })()),
          el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer font-semibold', title: 'The month this review scores', style: { borderColor: 'var(--border-2)' }, onchange: (e) => { m.period = e.target.value; render(); } },
            ...opts.map(o => el('option', { value: o.key, selected: o.key === m.period }, o.label)))),
        bars,
        el('div', { class: 'rounded-lg border p-3 flex flex-col gap-3', style: { borderColor: 'var(--border)', background: 'var(--card)' } }, ...body),
        el('div', { class: 'flex items-center gap-2 pt-1 flex-wrap' },
          rvStep > 0 ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => { rvStep--; render(); } }, '← Back') : null,
          last ? null : el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => { rvStep++; render(); } }, 'Next: ' + steps[rvStep + 1].label + ' →'),
          cancelBtn(),
          // Save review sits bottom right, where the "Full scorecard" link was (per Isaac, Dec 4); saving opens the scorecard.
          el('div', { class: 'ml-auto' }, saveBtn())));
    };
    if (m.kind === 'review') return reviewSteps();
    return el('div', { class: 'card p-4 flex flex-col gap-3', style: { borderLeft: '4px solid ' + k.color, background: 'var(--card-2)' } },
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        // No Review | Coaching switch here (per Isaac, Dec 3): the board has a column for each, so the meeting is the
        // one that was clicked. The label says which.
        el('span', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: k.color, color: '#fff' } }, k.label),
        // Player card (per Isaac): the same Indicators card the dashboards
        // open — sales, records, calendar, trends — right from the 1:1.
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { color: 'var(--text)', borderColor: 'var(--border-2)' },
          title: 'Open ' + (profile.full_name || 'this rep') + '\u2019s player card',
          onclick: () => openDashboardPlayerCard(profile.id) }, 'Player card'),
        el('span', { class: 'text-[11px] text-muted-' }, k.desc)),
      fromReview(),
      // One box (per Isaac, Dec 4): the session is a touch-base on what the review set out above. The wins box and the
      // focus-area / action-item list are gone from this form; what an earlier coaching session saved in them is kept.
      el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-1' }, 'Touch-base notes'), inp('notes', 'How they are doing on the focus areas and goals from the review, and what happens before the next review\u2026', 5)),
      el('div', { class: 'flex items-center gap-2 pt-1 flex-wrap' }, saveBtn(), cancelBtn()));
  };

  const timeline = () => {
    const ms = meetingsFor(profile.id);
    if (!ms.length) return el('div', { class: 'card p-6 text-center text-sm text-muted-' }, 'No meetings logged yet.');
    return el('div', { class: 'flex flex-col gap-3' }, ...ms.map((m, i) => {
      const k = MEETING_KINDS[m.kind] || MEETING_KINDS.coaching;
      const sc = m.score_snapshot != null ? Number(m.score_snapshot) : (scoreFor(m.period)?.final ?? null);
      const prevReview = ms.slice(i + 1).find(x => x.kind === 'review');
      const prevScore = prevReview ? (prevReview.score_snapshot != null ? Number(prevReview.score_snapshot) : (scoreFor(prevReview.period)?.final ?? null)) : null;
      const delta = (m.kind === 'review' && sc != null && prevScore != null) ? sc - prevScore : null;
      const items = m.action_items || [];
      // The month's scorecard on each past meeting (per Isaac, Dec 4): a box per metric with its score, then the total,
      // where Edit and Delete used to be. A lead opens a past meeting by clicking its card; Delete is on the form it opens.
      const ym0 = String(m.period || m.meeting_date || '').slice(0, 7);
      const live = (state._scorecardData || {})[profile.id + '|' + ym0], liveSc = live ? computeScorecardScore(live, tpl, ym0, profile.id) : null;
      const saved = (state._scorecardPrevM || {})[profile.id + '|' + ym0];
      if (!(liveSc && liveSc.coverage > 0) && saved === undefined && /^\d{4}-\d{2}$/.test(ym0) && typeof loadScorecardMonthOf === 'function') loadScorecardMonthOf(profile.id, ym0, () => { if (overlay.isConnected) render(); });
      const secScore = (id) => liveSc && liveSc.coverage > 0 ? liveSc.breakdown[id] : (saved && saved.sec && saved.sec[id] ? saved.sec[id].score : null);
      const total = liveSc && liveSc.coverage > 0 ? liveSc.final : (saved && saved.score != null ? saved.score : sc);
      const box = (label, v) => el('span', { class: 'rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap', style: Number.isFinite(v) ? { background: scorecardBand(v).bg, color: scorecardBand(v).color } : { background: 'var(--card-2)', color: 'var(--text-muted)' } }, label + ' \u00b7 ' + (Number.isFinite(v) ? fmtScore(v, 1) : '\u2014'));
      return el('div', { class: 'card p-4' + (canEdit ? ' cursor-pointer transition hover:brightness-95' : ''), style: { borderLeft: '4px solid ' + k.color }, title: canEdit ? 'Open to read or edit' : '',
        onclick: canEdit ? () => { editing = JSON.parse(JSON.stringify(m)); render(); } : null },
        el('div', { class: 'flex items-center gap-2 flex-wrap mb-2' },
          chip(m.kind),
          el('span', { class: 'text-sm font-bold' }, _mtgFmt(m.meeting_date)),
          el('span', { class: 'text-[11px] text-muted-' }, 'with ' + (m.lead_name || 'team lead')),
          el('span', { class: 'ml-auto flex items-center gap-1 flex-wrap justify-end', title: 'Scorecard for ' + ym0 },
            ...(scorecardTplFor(tpl, ym0).metrics || []).map(x => box(String(x.label).replace(/ Score$/, ''), secScore(x.id))),
            el('span', { class: 'rounded px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap', style: Number.isFinite(total) ? { background: scorecardBand(total).color, color: '#FFFFFF' } : { background: 'var(--card-2)', color: 'var(--text-muted)' } },
              'Total \u00b7 ' + (Number.isFinite(total) ? fmtScore(total, 1) : '\u2014') + (delta != null ? ' (' + (delta >= 0 ? '+' : '') + delta.toFixed(1) + ')' : '')))),
        m.notes ? el('div', { class: 'text-xs leading-relaxed whitespace-pre-wrap mb-2' }, m.notes) : null,
        m.wins ? el('div', { class: 'text-xs mb-2' }, el('span', { class: 'font-bold', style: { color: '#5F6C5B' } }, 'Wins: '), m.wins) : null,
        (m.focus || []).length ? el('div', { class: 'flex items-center gap-1.5 flex-wrap mb-2' }, el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Focus'), ...m.focus.map(f => el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold', style: { background: 'rgba(223,100,58,.12)', color: '#DF643A' } }, f))) : null,
        items.length ? el('div', { class: 'flex flex-col gap-1' }, el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Action items'),
          ...items.map(a => el('label', { class: 'flex items-center gap-2 text-xs' + (canEdit ? ' cursor-pointer' : ''), onclick: (e) => e.stopPropagation() },
            el('input', { type: 'checkbox', checked: !!a.done, disabled: !canEdit, style: { accentColor: 'var(--accent)' }, onchange: async (e) => { a.done = e.target.checked; await saveScorecardMeeting(m); render(); } }),
            el('span', { style: a.done ? { textDecoration: 'line-through', color: 'var(--text-muted)' } : {} }, a.text),
            a.carried_from ? el('span', { class: 'text-[9px] uppercase tracking-wider font-bold', style: { color: '#A9441F' } }, 'carried from ' + _mtgFmt(a.carried_from)) : null))) : null);
    }));
  };

  const render = () => {
    modal.innerHTML = '';
    const cad = meetingCadence(profile.id);
    // DOM append() stringifies null — filter skipped conditional blocks out.
    modal.append(...[
      el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
        el('div', { class: 'flex items-center gap-3' },
          avatarNode(profile.avatar_url, profile.initials || (profile.full_name || '?').slice(0, 2), 'w-10 h-10 text-sm'),
          el('div', {}, el('h2', { class: 'text-xl font-bold' }, profile.full_name), el('div', { class: 'text-[11px] font-semibold', style: { color: cad.color } }, cad.label + ' · ' + cad.count + ' meeting' + (cad.count === 1 ? '' : 's') + (cad.openItems ? ' · ' + cad.openItems + ' open item' + (cad.openItems === 1 ? '' : 's') : '')))),
        el('div', { class: 'flex items-center gap-2.5 shrink-0' },
          // While a performance review is being logged, its scorecard score sits here, left of the close button (per Isaac, Dec 3).
          ...(() => { if (!editing || editing.kind !== 'review') return [];
            const c0 = (state._scorecardData || {})[profile.id + '|' + editing.period] || { metrics: {}, attendance: {} };
            const s0 = computeScorecardScore(c0, tpl, editing.period, profile.id), on0 = s0 && s0.coverage > 0, b0 = scorecardBand(on0 ? s0.final : null);
            return [el('span', { class: 'text-lg font-black tabular-nums', style: { color: b0.color } }, on0 ? fmtScore(s0.final) : '\u2014'),
              on0 && s0.coverage < 0.999 ? el('span', { class: 'text-[10px] text-muted-' }, Math.round(s0.coverage * 100) + '% filled') : null,
              el('span', { class: 'text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded', style: { background: b0.bg, color: b0.color } }, on0 ? b0.label : 'not scored')]; })(),
          el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×'))),
      state._scorecardMeetingsMissing ? el('div', { class: 'card p-3 text-xs mb-3', style: { background: 'rgba(220,38,38,.08)', color: '#DC2626' } }, 'The scorecard_meetings table isn’t in Supabase yet — run scorecard_meetings.sql. Meetings logged now stay on this device only.') : null,
      canEdit && !editing ? el('div', { class: 'flex items-center gap-2 flex-wrap mb-4' },
        ...Object.entries(MEETING_KINDS).map(([kk, kv]) => el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: cad.nextKind === kk ? { background: kv.color, color: '#fff' } : { border: '1px solid var(--border-2)', color: 'var(--text)' },
          title: kv.desc, onclick: () => startNew(kk) }, '+ ' + kv.label)),
        el('span', { class: 'text-[11px] text-muted-' }, cad.coachingThisMonth ? 'Coaching 1:1 done for this month.' : 'This month\u2019s coaching 1:1 hasn\u2019t been logged yet.')) : null,
      editing ? el('div', { class: 'mb-4' }, form()) : null,
      // ("The story so far" was removed per Isaac, Dec 3.)
      timeline()].filter(Boolean));
  };
  // Open straight into the form (per Isaac): review by default, coaching
  // once this month's review is already logged. The picker row still shows
  // after a save / cancel.
  // From the board: a chip opens straight into that meeting; History / a logged chip opens the list (startKind: null).
  if (canEdit && opts.editReview) {
    const ex = meetingsFor(profile.id).find(x => x.kind === 'review' && String(x.period || x.meeting_date || '').slice(0, 7) === opts.editReview);
    if (ex) { editing = JSON.parse(JSON.stringify(ex)); render(); } else startNew('review', opts.editReview);
  } else if (canEdit && opts.startKind !== null) startNew(opts.startKind || meetingCadence(profile.id).nextKind, opts.period); else render();
  document.body.append(overlay);
}

// Settings → Scorecards (per Isaac, Dec 3): the template for each department — what is scored and how much each
// metric counts. Admin-only, as the button on the Scorecards tab was. Opens the same editor.
function _adminScorecardTemplates() {
  const depts = typeof SCORECARD_DEPTS !== 'undefined' ? SCORECARD_DEPTS : [];
  return el('div', { class: 'gap-4', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', alignItems: 'stretch' } },   // departments side by side at full width (per Isaac, Dec 16 2026: the page only used half the screen); a metric still sits next to its weight because each card is half the page
    el('h2', { class: 'text-lg font-bold', style: { gridColumn: '1 / -1' } }, 'Scorecard templates'),   // (the description lines under this and under each department are gone, per Isaac Dec 4)
    ...depts.map(d => { const tpl = getScorecardTemplate(d.id) || {}; const ms = Array.isArray(tpl.metrics) ? tpl.metrics : []; const tot = ms.reduce((t, m) => t + (Number(m.weight) || 0), 0);
      return el('div', { class: 'card p-4' },
        el('div', { class: 'flex items-center justify-between gap-3 mb-2' },
          el('div', {}, el('div', { class: 'text-sm font-bold' }, d.label),
            // Only speaks up when the weights are off: they should add to 100%.
            Math.abs(tot - 1) > 0.005 && Math.abs(tot - 100) > 0.5 ? el('div', { class: 'text-[11px] font-semibold', style: { color: '#DC2626' } }, 'Weights do not add to 100%') : null),
          el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => openScorecardTemplateModal(d.id) }, 'Edit template')),
        ms.length ? el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } }, el('tbody', {}, ...ms.map(m => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'py-1.5 pr-3' }, m.label || m.id), el('td', { class: 'py-1.5 text-right tabular-nums font-semibold', style: { width: '70px' } }, (() => { const w = Number(m.weight) || 0; return (Math.round((tot <= 1.5 ? w * 100 : w) * 100) / 100) + '%'; })()))))) : null); }));   // weights are stored as shares of 1 (0.35 = 35%); a template saved in whole percents still reads right
}
function _scMonthLabel(ym) { const m = String(ym || '').match(/^(\d{4})-(\d{2})$/); return m ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[2]) - 1] + ' ' + m[1] : String(ym || ''); }

// Settings → Scorecards: how a scorecard is scored and where each rule is changed (Dec 2026, per Isaac: "should we add
// more information here so we know how to change scorecards"). The numbers that live in code are read from the same
// constants the scoring uses, so this card cannot drift from them. The two score lookups (rate score, colours) are
// written out here by hand: keep them in step with scorecardRateScore and scorecardBand in indicators.js.
function scorecardHowCard() {
  const open = state._scHowOpen === true;
  const pctW = (w) => Math.round(w * 100) + '%';
  const sect = (title, where, ...lines) => el('div', { class: 'flex flex-col gap-1 pt-3 border-t', style: { borderColor: 'var(--border)' } },
    el('div', { class: 'flex items-baseline justify-between gap-2 flex-wrap' }, el('div', { class: 'text-xs font-bold' }, title),
      el('span', { class: 'text-[10px] font-semibold px-2 py-0.5 rounded-full', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } }, where)),
    ...lines.map(l => el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, l)));
  const bands = SCORECARD_INDICATOR_BANDS.map(b => {
    const u = b.unit === '$' ? (v) => '$' + v : (v) => v + '%';
    return b.red === b.green ? b.label + ': red under ' + u(b.green) + ', green at ' + u(b.green) : b.label + ': red under ' + u(b.red) + ', green ' + (b.strict ? 'above ' : 'at ') + u(b.green);
  });
  const body = open ? el('div', { class: 'flex flex-col gap-3 mt-3' },
    sect('Which weights a month uses', 'Settings + code',
      'Months before ' + _scMonthLabel(SCORECARD_INDICATORS_FROM) + ': the template above. Edit template changes these. Loyalty from ' + _scMonthLabel(SCORECARD_INDICATORS_FROM) + ': the same weights; Indicators are In-contract save % (green 70, red under 60), Out-of-contract save % (40 / 30), Save % (60 / 50) and 90-day retention (80 / 70), from RevHawk.',
      'Inside Sales from ' + _scMonthLabel(SCORECARD_INDICATORS_FROM) + ': Close % ' + pctW(SCORECARD_INDICATOR_WEIGHTS.close_pct) + ', Call Audits ' + pctW(SCORECARD_INDICATOR_WEIGHTS.audit) + ', Indicators ' + pctW(SCORECARD_INDICATOR_WEIGHTS.indicators) + ', Attendance ' + pctW(SCORECARD_INDICATOR_WEIGHTS.attendance) + '. Indicators takes the place of Accuracy. These weights are SCORECARD_INDICATOR_WEIGHTS in code.'),
    sect('Close % and Save %', 'Code',
      'The rate comes from Plaibook (close, sold ÷ qualified) or RevHawk saves (Loyalty); a typed override on the card beats it.',
      'Rate to points: 60% and up scores 100. 50 to 60 scores 90 to 100. 40 to 50 scores 75 to 90. Under 40 scores the rate × 1.875. (scorecardRateScore)'),
    sect('Indicators', 'Code',
      'Each indicator scores 100 at green, 75 at the red line, a straight line between, and rate ÷ red line × 75 below. The Indicators score is the plain average of the indicators the rep has sales behind.',
      ...bands, 'Renewals, add-on sales and 6 Brothers are out of every number; one-time services are out of the plan averages. (SCORECARD_INDICATOR_BANDS)'),
    sect('Call Audits', 'Audits + code',
      'From ' + _scMonthLabel(SCORECARD_INDICATORS_FROM) + ' the score is ' + pctW(SCORECARD_AUDIT_CALL_SHARE) + ' call audit and ' + pctW(1 - SCORECARD_AUDIT_CALL_SHARE) + ' accuracy check, worked out for each audit; an audit with no account to check (accuracy N/A) is scored on the call alone. Each call is graded against the call-audit rubric; the section weights are in SCORECARD_CALL_RUBRICS.'),
    sect('Attendance', 'Settings',
      'Starts at 100 and loses the penalties in the template (Edit template): tardy, same-day call-out, left or late over an hour. A tardy is a flat -2 from ' + _scMonthLabel(TARDY_FLAT_FROM) + '; earlier months keep one day’s share.',
      'Days scheduled come from the Calendar from ' + _scMonthLabel(SCORECARD_CAL_DAYS_FROM) + ', unless the card has a typed override.'),
    sect('Score colours', 'Code',
      '100 Perfect. 90 to 99 green (Strong). 80 to 89 yellow. 70 to 79 orange. Under 70 red (Intervene). (scorecardBand)'),
    el('div', { class: 'text-[11px] pt-3 border-t', style: { borderColor: 'var(--border)', color: 'var(--text-muted)' } },
      'Anything marked Code is changed in the app’s source, not on this page: ask before changing one, since it moves every score for the months it covers.')) : null;
  return el('div', { class: 'card p-4', style: { gridColumn: '1 / -1' } },
    el('button', { class: 'w-full flex items-center justify-between gap-3 text-left', onclick: () => { state._scHowOpen = !open; mountApp(); } },
      el('div', { class: 'text-sm font-bold' }, 'How scorecards are scored'), el('span', { class: 'text-[11px] text-muted-' }, open ? '▲' : '▼')),
    body);
}
function adminScorecardTemplates() {
  const base = _adminScorecardTemplates();
  try { base.append(scorecardHowCard()); } catch (e) { console.warn('[scorecards] how card', e); }
  return base;
}
function openScorecardTemplateModal(dept = 'inside_sales') {
  const overlay = el('div', { class: 'modal-overlay' });
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  const modal = el('div', {
    class: 'card w-full max-w-xl p-6 my-8 overflow-y-auto',
    style: { maxHeight: 'calc(100vh - 64px)' },
  });
  overlay.append(modal);
  const close = () => { overlay.remove(); mountApp(); };

  const tpl = JSON.parse(JSON.stringify(getScorecardTemplate(dept))); // deep-clone draft
  const deptLabel = (SCORECARD_DEPTS.find(d => d.id === dept) || {}).label || dept;

  const persist = () => {
    if (!state._scorecardTemplates || typeof state._scorecardTemplates !== 'object') state._scorecardTemplates = {};
    state._scorecardTemplates[dept] = tpl;
    if (dept === 'inside_sales') state._scorecardTemplate = tpl; // legacy key kept in sync
    saveDemoData();
  };

  const render = () => {
    modal.innerHTML = '';
    const totalWeight = tpl.metrics.reduce((a, m) => a + Number(m.weight || 0), 0);
    const weightWarn  = Math.abs(totalWeight - 1) > 0.001;

    modal.append(
      el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
        el('div', {},
          el('h2', { class: 'text-xl font-bold' }, '⚙ Scorecard Template'),
          el('div', { class: 'text-xs text-muted- mt-1' },
            'Configure the metrics + weights every ' + deptLabel + ' scorecard uses.'),
        ),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: close }, '×'),
      ),
      // Template name
      el('div', { class: 'mb-4' },
        el('label', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Template Name'),
        el('input', {
          type: 'text', value: tpl.name,
          class: 'mt-1 w-full rounded-lg border px-2.5 py-1 text-[11px]',
          style: { borderColor: 'var(--border-2)' },
          oninput: (e) => { tpl.name = e.target.value; persist(); },
        }),
      ),
      // Metrics
      el('div', { class: 'mb-4' },
        el('div', { class: 'flex items-baseline gap-3 mb-2' },
          el('h3', { class: 'text-xs font-bold uppercase tracking-widest text-muted-' }, 'Metrics'),
          el('span', {
            class: 'text-[11px] tabular-nums font-semibold',
            style: { color: weightWarn ? '#DC2626' : '#DF643A' },
          }, 'Weights total ' + Math.round(totalWeight * 100) + '%' + (weightWarn ? ' (should equal 100%)' : ' ✓')),
        ),
        ...tpl.metrics.map(m => el('div', { class: 'flex items-center gap-2 mb-2' },
          el('input', {
            type: 'text', value: m.label,
            class: 'rounded-lg border px-2.5 py-1 text-[11px] flex-1',
            style: { borderColor: 'var(--border-2)' },
            oninput: (e) => { m.label = e.target.value; persist(); },
          }),
          el('input', {
            type: 'number', min: '0', max: '100', step: '1',
            value: String(Math.round(m.weight * 100)),
            class: 'rounded-lg border px-2.5 py-1 text-[11px] tabular-nums text-left',
            style: { borderColor: 'var(--border-2)', width: '80px' },
            title: 'Weight (percent)',
            oninput: (e) => { m.weight = (Number(e.target.value) || 0) / 100; persist(); render(); },
          }),
          el('span', { class: 'text-[10px] text-muted- w-12' }, m.source === 'attendance' ? 'auto' : 'manual'),
        )),
      ),
      // Attendance penalties
      el('div', { class: 'mb-4' },
        el('h3', { class: 'text-xs font-bold uppercase tracking-widest text-muted- mb-2' }, 'Attendance Penalties'),
        el('div', { class: 'text-[10px] text-muted- mb-2' },
          'How it works: every agent starts the month at 100%. Each occurrence below takes points off — a "days" penalty costs that many working days (1 day out of a 26-day month = 3.8%), a "%" penalty is a flat deduction (10% per same-day call out). Score = 100 − total deductions, floored at 0.'),
        el('div', { class: 'flex items-center gap-2 mb-2' },
          el('div', { class: 'flex-1' },
            el('label', { class: 'text-xs font-semibold' }, 'Default Working Days'),
            el('div', { class: 'text-[10px] text-muted- mt-0.5' }, (() => {
              const now = new Date();
              const key = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
              const n = workingDaysForPeriod(key);
              return 'Auto: ' + n + ' working days (Mon–Sat) in ' + now.toLocaleString('en-US', { month: 'long', year: 'numeric' }) + '. Each scorecard uses its own month; type a number only to override.';
            })()),
          ),
          el('input', {
            type: 'number', min: '0', step: '1',
            value: String(tpl.attendance.workingDays || ''),
            placeholder: 'auto · ' + workingDaysForPeriod(new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0')),
            class: 'rounded-lg border px-2.5 py-1 text-[11px] tabular-nums text-left',
            style: { borderColor: 'var(--border-2)', width: '80px' },
            oninput: (e) => {
              const raw = e.target.value;
              tpl.attendance.workingDays = raw === '' ? null : (Number(raw) || null);
              persist();
            },
          }),
        ),
        ...tpl.attendance.penalties.map(p => {
          // Default the unit field so legacy templates (no `unit`) get
          // 'days' behavior, matching what computeAttendanceScore does.
          if (!p.unit) p.unit = 'days';
          const weightVal = p.unit === 'percent'
            ? Number(p.weight || 0)
            : Number(p.weightDays || 0);
          return el('div', { class: 'flex items-center gap-2 mb-2' },
            el('input', {
              type: 'text', value: p.label,
              class: 'rounded-lg border px-2.5 py-1 text-[11px] flex-1',
              style: { borderColor: 'var(--border-2)' },
              oninput: (e) => { p.label = e.target.value; persist(); },
            }),
            el('input', {
              type: 'number', min: '0', step: '0.5',
              value: String(weightVal),
              class: 'rounded-lg border px-2.5 py-1 text-[11px] tabular-nums text-left',
              style: { borderColor: 'var(--border-2)', width: '80px' },
              title: p.unit === 'percent'
                ? 'Flat % deduction per occurrence'
                : 'Working days lost per occurrence (scales with month length)',
              oninput: (e) => {
                const v = Number(e.target.value) || 0;
                if (p.unit === 'percent') p.weight = v;
                else                       p.weightDays = v;
                persist(); render();
              },
            }),
            el('select', {
              class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer',
              style: { borderColor: 'var(--border-2)' },
              title: 'Unit — fixed % per occurrence, or working-days lost (scales with month)',
              onchange: (e) => {
                const u = e.target.value;
                // Carry the numeric value over when the unit flips so
                // toggling doesn't silently zero-out the field.
                const prev = p.unit === 'percent' ? Number(p.weight || 0) : Number(p.weightDays || 0);
                p.unit = u;
                if (u === 'percent') { p.weight = prev; delete p.weightDays; }
                else                  { p.weightDays = prev; delete p.weight; }
                persist(); render();
              },
            },
              el('option', { value: 'percent', selected: p.unit === 'percent' }, '%'),
              el('option', { value: 'days',    selected: p.unit === 'days'    }, 'days'),
            ),
          );
        }),
      ),
      el('div', { class: 'flex gap-2 mt-5' },
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border',
          style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
          title: 'Reset template to defaults (does not clear saved scorecards)',
          onclick: () => {
            if (!confirm('Reset the ' + deptLabel + ' template to defaults? Existing scorecards are kept.')) return;
            if (state._scorecardTemplates) delete state._scorecardTemplates[dept];
            if (dept === 'inside_sales') state._scorecardTemplate = null;
            saveDemoData();
            close();
          },
        }, 'Reset Template'),
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold',
          style: { background: 'var(--accent)', color: 'var(--accent-text)' },
          onclick: close,
        }, 'Done'),
      ),
    );
  };

  render();
  document.body.append(overlay);
}

// ──────────────────────────────────────────────────────────────────────────
// VIEW: REPORTING — company-wide metrics from CSV snapshot uploads
// ──────────────────────────────────────────────────────────────────────────
// Admin-only. Each CSV upload is an "all-time" snapshot — uploads are
// appended (not merged) so admins can compare metrics across snapshot
// dates. Service-type config (is_recurring, is_hidden, category) is
// global because the same service means the same thing across snapshots.
//
// Backed by three Supabase tables (see reporting_schema.sql):
//   reporting_uploads          — snapshot metadata
//   reporting_subscriptions    — subscription rows tied to a snapshot
//   reporting_service_config   — global per-service config

// Header-based CSV parser for the all-time subscription export. Tolerant
// of column reordering and minor header variations (it does case-insensitive
// exact match first, then substring match). Throws if Customer ID or
// Subscription is missing — without those a row can't be tied to a customer
// or grouped by service.
// State as filed in the CRM. Blank / "un" / "unknown" / "??" / "n/a" all
// mean "no state" and group under ?? on the Geographic tab (waiting on a
// sync, or missing in FieldRoutes). Anything else — even junk like "AA" /
// "AC" — is kept as typed so it shows up as something to fix in the CRM.
// State from the ZIP (per Isaac, Oct 14 — #139941: ZIP 30310 Atlanta saved
// as "FL"; rows coded "AC" / "AA"). The first three digits of a US ZIP belong
// to exactly one state, so when the typed state disagrees the ZIP wins in
// reporting; the typed value is kept on state_crm and listed on Auditing.
const _ZIP3_STATE = [[5,5,'NY'],[6,9,'PR'],[10,27,'MA'],[28,29,'RI'],[30,38,'NH'],[39,49,'ME'],[50,54,'VT'],[55,55,'MA'],[56,59,'VT'],[60,69,'CT'],[70,89,'NJ'],[100,149,'NY'],[150,196,'PA'],[197,199,'DE'],[200,205,'DC'],[206,219,'MD'],[220,246,'VA'],[247,268,'WV'],[270,289,'NC'],[290,299,'SC'],[300,319,'GA'],[320,339,'FL'],[341,349,'FL'],[350,369,'AL'],[370,385,'TN'],[386,397,'MS'],[398,399,'GA'],[400,427,'KY'],[430,458,'OH'],[460,479,'IN'],[480,499,'MI'],[500,528,'IA'],[530,549,'WI'],[550,567,'MN'],[569,569,'DC'],[570,577,'SD'],[580,588,'ND'],[590,599,'MT'],[600,629,'IL'],[630,658,'MO'],[660,679,'KS'],[680,693,'NE'],[700,714,'LA'],[716,729,'AR'],[730,732,'OK'],[733,733,'TX'],[734,749,'OK'],[750,799,'TX'],[800,816,'CO'],[820,831,'WY'],[832,838,'ID'],[840,847,'UT'],[850,865,'AZ'],[870,884,'NM'],[885,885,'TX'],[889,898,'NV'],[900,961,'CA'],[967,968,'HI'],[970,979,'OR'],[980,994,'WA'],[995,999,'AK']];
function _stateFromZip(zip) {
  const m = String(zip == null ? '' : zip).trim().match(/^(\d{5})/); if (!m) return null;
  const p = Number(m[1].slice(0, 3));
  for (const [a, b, st] of _ZIP3_STATE) if (p >= a && p <= b) return st;
  return null;
}
function _normStateCode(v) {
  const t = String(v == null ? '' : v).trim().toUpperCase();
  if (!t || t === '??' || t === 'UN' || t === 'UNK' || t === 'UNKNOWN' || t === 'N/A' || t === 'NA' || t === 'NONE' || t === '-' || t === '--') return null;
  return t;
}
function parseReportingCsv(text) {
  function parseLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { inQuotes = !inQuotes; }
      else if (c === ',' && !inQuotes) { result.push(current.trim()); current = ''; }
      else { current += c; }
    }
    result.push(current.trim());
    return result;
  }
  const lines = text.replace(/^﻿/, '').replace(/\r\n/g, '\n').trim().split('\n').filter(l => l.trim());
  if (lines.length < 2) throw new Error('CSV has no data rows');

  const headers = parseLine(lines[0]).map(h => h.toLowerCase().trim());
  const find = (...names) => {
    for (const n of names) {
      const i = headers.findIndex(h => h === n.toLowerCase());
      if (i >= 0) return i;
    }
    for (const n of names) {
      const i = headers.findIndex(h => h.includes(n.toLowerCase()));
      if (i >= 0) return i;
    }
    return -1;
  };

  const cols = {
    customer_id:                      find('customer id', 'cust id', 'account id'),
    last_name:                        find('last name'),
    first_name:                       find('first name'),
    sold_date:                        find('sold date', 'date sold'),
    customer_auto_pay:                find('customer auto pay', 'auto pay', 'apay'),
    customer_flags:                   find('customer flags', 'flags'),
    annual_recurring_value:           find('annual recurring value', 'arr', 'annual recurring'),
    sold_by_id:                       find('sold by id'),
    sold_by:                          find('sold by'),
    sold_by_type:                     find('sold by type'),
    subscription_completed_services:  find('subscription completed services', 'completed services'),
    county:                           find('county'),
    subscription:                     find('subscription'),
    subscription_cancellation_reason: find('subscription cancellation reason', 'cancellation reason', 'cancel reason'),
    subscription_date_canceled:       find('subscription date canceled', 'date canceled', 'cancel date'),
    subscription_status:              find('subscription status', 'status'),
    initial_service:                  find('initial service'),
    subscription_source:              find('subscription source'),
    country:                          find('country'),
    state:                            find('state'),
    zip_code:                         find('zip code', 'zip'),
    days_past_due:                    find('days past due'),
    office_name:                      find('office name', 'office'),
    agreement_length:                 find('agreement length'),
    subscription_contract_value:      find('subscription contract value', 'contract value'),
    initial_price:                    find('initial price'),
    recurring_frequency:              find('recurring frequency', 'frequency'),
    phone:                            find('phone number', 'phone', 'cell', 'mobile'),
    email:                            find('email address', 'email', 'e-mail'),
    // Optional second source column = the lead's ORIGINAL marketing source
    // (GHL / Google / Meta), distinct from Subscription Source (the CRM tag).
    // When present, Lead Attribution compares the two straight from the snapshot.
    lead_source:                      find('lead source', 'original source', 'first source', 'attribution source', 'marketing source', 'utm source', 'ad source', 'campaign source', 'ghl source', 'gohighlevel source'),
  };
  if (cols.customer_id < 0) throw new Error('Missing required column: Customer ID');
  if (cols.subscription < 0) throw new Error('Missing required column: Subscription');

  // Accept MM/DD/YY, MM/DD/YYYY, YYYY-MM-DD. Returns ISO yyyy-mm-dd or null.
  // 2-digit years split at 1970: 70-99 → 19xx, 00-69 → 20xx.
  const parseDate = (s) => {
    const v = String(s || '').trim();
    if (!v) return null;
    let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) {
      let y = m[3];
      if (y.length === 2) y = (Number(y) >= 70 ? '19' : '20') + y;
      return y + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0');
    }
    return null;
  };
  const parseNumOrNull = (s) => {
    const v = String(s == null ? '' : s).replace(/[$%]/g, '').replace(/,/g, '').trim();
    if (!v) return null;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  };
  const parseIntOrNull = (s) => {
    const n = parseNumOrNull(s);
    return n == null ? null : Math.trunc(n);
  };
  const textOrNull = (s) => {
    const v = String(s == null ? '' : s).trim();
    return v ? v : null;
  };
  const pick = (row, idx) => (idx >= 0 ? row[idx] : '');

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const r = parseLine(lines[i]);
    if (r.every(c => !c)) continue;
    // Keep ALL subscription rows (don't drop not-yet-serviced ones) so the
    // headline metrics — Active Subscriptions, Recurring ARR, Active Customers
    // — count every active sub, matching FieldRoutes' own "Active" status.
    // (Serviced-specific views can still filter on completed services.)
    const initialService = parseDate(pick(r, cols.initial_service));
    rows.push({
      customer_id:                      textOrNull(pick(r, cols.customer_id)),
      last_name:                        textOrNull(pick(r, cols.last_name)),
      first_name:                       textOrNull(pick(r, cols.first_name)),
      sold_date:                        parseDate(pick(r, cols.sold_date)),
      customer_auto_pay:                textOrNull(pick(r, cols.customer_auto_pay)),
      customer_flags:                   textOrNull(pick(r, cols.customer_flags)),
      annual_recurring_value:           parseNumOrNull(pick(r, cols.annual_recurring_value)),
      sold_by_id:                       textOrNull(pick(r, cols.sold_by_id)),
      sold_by:                          textOrNull(pick(r, cols.sold_by)),
      sold_by_type:                     textOrNull(pick(r, cols.sold_by_type)),
      subscription_completed_services:  parseIntOrNull(pick(r, cols.subscription_completed_services)),
      county:                           textOrNull(pick(r, cols.county)),
      subscription:                     textOrNull(pick(r, cols.subscription)),
      subscription_cancellation_reason: textOrNull(pick(r, cols.subscription_cancellation_reason)),
      subscription_date_canceled:       parseDate(pick(r, cols.subscription_date_canceled)),
      subscription_status:              textOrNull(pick(r, cols.subscription_status)),
      initial_service:                  initialService,
      subscription_source:              textOrNull(pick(r, cols.subscription_source)),
      country:                          textOrNull(pick(r, cols.country)),
      state:                            _normStateCode(textOrNull(pick(r, cols.state))),
      zip_code:                         textOrNull(pick(r, cols.zip_code)),
      days_past_due:                    parseIntOrNull(pick(r, cols.days_past_due)),
      office_name:                      textOrNull(pick(r, cols.office_name)),
      agreement_length:                 parseIntOrNull(pick(r, cols.agreement_length)),
      subscription_contract_value:      parseNumOrNull(pick(r, cols.subscription_contract_value)),
      initial_price:                    parseNumOrNull(pick(r, cols.initial_price)),
      recurring_frequency:              textOrNull(pick(r, cols.recurring_frequency)),
      phone:                            textOrNull(pick(r, cols.phone)),
      email:                            textOrNull(pick(r, cols.email)),
      lead_source:                      textOrNull(pick(r, cols.lead_source)),
    });
  }
  return rows;
}

// Fixed progress bar shown during a reporting upload. Call with a percent
// (0–100) + label to show/update it, or null to remove it.
function reportingUploadProgress(pct, label) {
  if (state._reportingSilent) return;   // background prefetch — no toast
  let bar = document.getElementById('rptUploadProg');
  if (pct == null) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'rptUploadProg';
    bar.className = 'card';
    bar.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;width:min(440px,92vw);padding:12px 16px;box-shadow:var(--shadow-lg)';
    document.body.appendChild(bar);
  }
  bar.innerHTML =
    '<div style="font-size:12px;font-weight:600;color:var(--text);margin-bottom:8px;display:flex;justify-content:space-between;gap:10px">'
    + '<span>' + (label || 'Uploading…') + '</span><span style="font-variant-numeric:tabular-nums">' + pct + '%</span></div>'
    + '<div style="height:8px;border-radius:6px;background:var(--card-2);overflow:hidden">'
    + '<div style="height:100%;width:' + pct + '%;background:var(--accent);transition:width .2s"></div></div>';
}

// Upload a new snapshot. Creates a reporting_uploads row, batch-inserts
// the subscription rows tied to it, seeds any new service names into
// reporting_service_config (defaulting to non-recurring so the admin
// reviews them), then reloads metadata + sets the new upload as active.
async function uploadReportingCsv(file) {
  if (!file) return;
  if (!DEMO && !isAdminRole(state.profile?.role)) { toast('Admins only', 'error'); return; }

  let rows;
  try {
    const text = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = (e) => res(e.target.result);
      r.onerror = () => rej(new Error('File read failed'));
      r.readAsText(file);
    });
    rows = parseReportingCsv(text);
  } catch (err) {
    toast('CSV parse error: ' + err.message, 'error');
    return;
  }
  if (rows.length === 0) { toast('No rows found in CSV', 'warn'); return; }

  toast('Uploading ' + rows.length.toLocaleString() + ' rows…', 'info');

  // DEMO mode: state-only, no Supabase. Subscription rows live in
  // memory for the session — refresh wipes them. Metadata + config
  // persist via saveDemoData so the snapshot list survives reload
  // (you'll just need to re-upload to see the rows again).
  if (DEMO) {
    const uploadId = (crypto.randomUUID && crypto.randomUUID()) || ('demo-' + Date.now());
    const upload = {
      id: uploadId,
      uploaded_at: new Date().toISOString(),
      uploaded_by: state.profile?.id || null,
      filename: file.name || '',
      row_count: rows.length,
      notes: null,
    };
    state.reportingUploads = [upload, ...(state.reportingUploads || [])];
    state.reportingSubscriptions = rows;
    state.reportingActiveUploadId = uploadId;
    state.reportingSubscriptionsLoadedFor = uploadId;
    _refreshRepTypeMap();

    // Seed any new service names into the config table so they appear
    // in Service Types with default (non-recurring, non-hidden) flags.
    const knownNames = new Set((state.reportingServiceConfig || []).map(c => c.service_name));
    for (const r of rows) {
      if (r.subscription && !knownNames.has(r.subscription)) {
        state.reportingServiceConfig.push({
          service_name: r.subscription,
          category: null,
          is_recurring: false,
          is_hidden: false,
        });
        knownNames.add(r.subscription);
      }
    }
    saveDemoData();
    toast('Uploaded ' + rows.length.toLocaleString() + ' rows (demo mode — rows are session-only)', 'success');
    mountApp();
    return;
  }

  // 1. FAST PATH — gzip the parsed rows and store them as ONE object in
  //    Supabase Storage (single PUT, seconds) instead of ~78 row-inserts.
  //    Falls back to the legacy chunked inserts if the bucket / column
  //    isn't set up yet (run reporting_storage.sql).
  let storagePath = null;
  try {
    if (typeof CompressionStream !== 'undefined') {
      reportingUploadProgress(8, 'Compressing ' + rows.length.toLocaleString() + ' rows…');
      const gz = new CompressionStream('gzip');
      const blob = await new Response(new Blob([JSON.stringify(rows)]).stream().pipeThrough(gz)).blob();
      const path = 'snapshots/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.json.gz';
      reportingUploadProgress(20, 'Uploading snapshot (' + (blob.size / 1048576).toFixed(1) + ' MB)…');
      const { error: stErr } = await supabase.storage.from('reporting').upload(path, blob, { contentType: 'application/gzip' });
      if (!stErr) storagePath = path;
      else console.warn('[ridd] storage upload unavailable — falling back to row inserts', stErr);
    }
  } catch (e) { console.warn('[ridd] storage fast path failed — falling back to row inserts', e); }

  // 2. Snapshot envelope (carries storage_path when the fast path worked).
  const envelope = {
    filename:    file.name || '',
    row_count:   rows.length,
    uploaded_by: state.profile?.id || null,
  };
  if (storagePath) envelope.storage_path = storagePath;
  let { data: upload, error: uploadErr } = await supabase
    .from('reporting_uploads').insert(envelope).select().single();
  if (uploadErr && storagePath) {
    // storage_path column may not exist yet — retry as a legacy upload.
    console.warn('[ridd] envelope insert with storage_path failed — retrying legacy', uploadErr);
    storagePath = null; delete envelope.storage_path;
    ({ data: upload, error: uploadErr } = await supabase
      .from('reporting_uploads').insert(envelope).select().single());
  }
  if (uploadErr) { reportingUploadProgress(null); toast('Upload failed: ' + uploadErr.message, 'error'); return; }
  if (storagePath) reportingUploadProgress(92, 'Finishing up…');
  if (!storagePath) {

  // 2. Chunked inserts, run in parallel with a capped concurrency + a live
  //    progress bar. Sequential single-file inserts were the slow part; firing
  //    several chunks at once cuts the wait to roughly (chunks / CONCURRENCY).
  //    If any chunk fails we delete the envelope so we don't leave a
  //    half-loaded snapshot behind.
  // Smaller batches (250) so each INSERT finishes well under Supabase's
  // per-statement timeout — 1000-row inserts against an indexed table were
  // tripping "canceling statement due to statement timeout".
  const CHUNK = 250, CONCURRENCY = 6;
  // Columns the DB may not have yet (added by inside_sales_schema.sql). If an
  // insert errors because they're missing, we strip them and keep going so the
  // upload NEVER hard-fails on a not-yet-run migration. Inside Sales sold-date
  // data just won't populate until that migration is run.
  const OPTIONAL_COLS = ['customer_auto_pay', 'sold_date', 'customer_flags'];
  const stripOptional = (r) => { const c = { ...r }; OPTIONAL_COLS.forEach(k => delete c[k]); return c; };
  let strip = false, strippedAny = false;
  const chunks = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    chunks.push(rows.slice(i, i + CHUNK).map(r => ({ ...r, upload_id: upload.id })));
  }
  const missingColErr = (e) => /could not find|schema cache|column .* does not exist/i.test(e?.message || '');
  const transientErr  = (e) => /timeout|timed out|temporarily|too many|503|fetch|network/i.test(e?.message || '');
  // Insert with backoff retry on transient errors (statement timeouts spike
  // under concurrent load — a short wait + retry clears them).
  const insertWithRetry = async (payload) => {
    let last = null;
    for (let t = 0; t < 4; t++) {
      const { error } = await supabase.from('reporting_subscriptions').insert(payload);
      if (!error) return null;
      last = error;
      if (!transientErr(error)) return error;
      await new Promise(r => setTimeout(r, 500 * (t + 1)));
    }
    return last;
  };
  let done = 0, failed = null, nextChunk = 0;
  reportingUploadProgress(0, 'Uploading ' + rows.length.toLocaleString() + ' rows…');

  // PROBE: insert the first chunk by itself to settle the strip decision
  // BEFORE parallelizing — otherwise parallel chunks can fail on the missing
  // column before the strip flag flips (that race was the recurring failure).
  {
    const c0 = chunks[0] || [];
    let error = await insertWithRetry(c0);
    if (error && missingColErr(error)) {
      strip = true; strippedAny = true;
      error = await insertWithRetry(c0.map(stripOptional));
    }
    if (error) {
      await supabase.from('reporting_uploads').delete().eq('id', upload.id);
      reportingUploadProgress(null);
      toast('Upload failed: ' + error.message, 'error');
      return;
    }
    done += c0.length; nextChunk = 1;
    reportingUploadProgress(Math.round(100 * done / rows.length),
      'Uploading ' + done.toLocaleString() + ' / ' + rows.length.toLocaleString() + ' rows…');
  }

  const insertWorker = async () => {
    for (;;) {
      const idx = nextChunk++;
      if (idx >= chunks.length || failed) return;
      const payload = strip ? chunks[idx].map(stripOptional) : chunks[idx];
      const error = await insertWithRetry(payload);
      if (error) { failed = error; return; }
      done += chunks[idx].length;
      reportingUploadProgress(Math.round(100 * done / rows.length),
        'Uploading ' + done.toLocaleString() + ' / ' + rows.length.toLocaleString() + ' rows…');
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, insertWorker));
  if (failed) {
    await supabase.from('reporting_uploads').delete().eq('id', upload.id);
    reportingUploadProgress(null);
    toast('Upload failed: ' + failed.message, 'error');
    return;
  }
  reportingUploadProgress(100, 'Finishing up…');
  logActivity('report_upload', { detail: (upload?.filename || 'Customer Report') + ' · ' + rows.length.toLocaleString() + ' rows' });
  if (strippedAny) {
    setTimeout(() => toast('Uploaded — but Sold Date / Auto Pay weren\'t stored (run inside_sales_schema.sql for the Inside Sales tab).', 'warn'), 800);
  }
  } // end legacy row-insert path

  // 3. Seed any new service names so the Service Type Configuration
  //    tab shows them with default flags. Existing rows are left alone
  //    (no upsert overwrite) so prior admin choices aren't reset.
  const knownNames = new Set((state.reportingServiceConfig || []).map(c => c.service_name));
  const newNames = new Set();
  for (const r of rows) {
    if (r.subscription && !knownNames.has(r.subscription)) newNames.add(r.subscription);
  }
  if (newNames.size > 0) {
    const seedRows = [...newNames].map(name => ({
      service_name: name, is_recurring: false, is_hidden: false,
      updated_by: state.profile?.id || null,
    }));
    const { error: seedErr } = await supabase
      .from('reporting_service_config')
      .insert(seedRows);
    if (seedErr) console.warn('[ridd] service config seed failed', seedErr);
  }

  // 4. Reload metadata and point at the new snapshot. We already hold every
  //    row in memory (we just parsed + inserted them), so hand them straight
  //    to the view instead of re-downloading the whole snapshot from Supabase
  //    — that round-trip was the long "Loading snapshot…" wait after upload.
  await loadReportingMetadata();
  state.reportingActiveUploadId = upload.id;
  state.reportingSubscriptions = rows;
  state.reportingSubscriptionsLoadedFor = upload.id;
  _refreshRepTypeMap();
  reportingIdbPut(upload.id, rows); // seed the local cache so refresh is instant
  reportingUploadProgress(null);
  toast('Uploaded ' + rows.length.toLocaleString() + ' rows', 'success');
  mountApp();
}

// Color palette for the Reporting tab's pies / doughnuts. Ordered so the
// first slice (which is usually the largest) lands on RIDD's brand lime.
// Cycled when there are more slices than colors.
const REPORTING_PALETTE = [
  '#DF643A', // RIDD lime
  '#1D4D4F', // dark teal
  '#A9441F', // gold
  '#5F6C5B', // blue
  '#DC2626', // red
  '#9C3F1E', // purple
  '#5F6C5B', // teal
  '#FFB899', // orange
  '#C9B98A', // green
  '#A78256', // pink
  '#06B6D4', // cyan
  '#7C857A', // gray
];

// SERVICE-LEVEL recurring resolver — the single source of truth for whether
// a subscription's SERVICE TYPE counts as recurring. Decision per service:
//   • config.recurring_override === true / false  → admin's explicit choice
//   • otherwise                                    → data guess: recurring if
//     ANY row of that service in the snapshot has Annual Recurring Value > 0
// Computed across the WHOLE snapshot (not the office-filtered scope) so the
// answer is stable no matter which office filter is applied. Returns a
// Map<serviceName, boolean>. The Configurations tab writes recurring_override.
// Per-service LIFECYCLE — the master classification that drives both the
// recurring math and the data-hygiene flags. One of:
//   'recurring' — ongoing service; being Active is expected.
//   'onetime'   — closes after it's serviced; Active + already-serviced is stale.
//   'retired'   — discontinued service; ANY Active sub is a flag.
// Resolution order per service:
//   1. config.lifecycle  ('recurring' | 'onetime' | 'retired')   — admin's choice
//   2. config.recurring_override (true → recurring, false → onetime) — legacy
//   3. default ('auto'): RECURRING for everything except services named
//      "One Time …", which default to one-time.
// Build + persist a small map of rep name-signature → "Sold By Type" from the
// Customer Report's rows. The full report doesn't survive a refresh (too big
// for localStorage), but this tiny map does, so Manage Teams can show each
// rep's type (Sales Rep / Office Staff / Technician) even when the rows aren't
// loaded. Called whenever reporting subscription rows become available.
function _refreshRepTypeMap() {
  const rows = state.reportingSubscriptions || [];
  if (!rows.length) return;
  const m = {};
  // Also accumulate the distinct cancel reasons + lead sources seen in the
  // reporting customer report. The report's rows don't persist (too big), but
  // these small lists do — so the Configurations panels can reference the
  // reporting CSV's reasons/sources even when no snapshot is loaded.
  const reasons = new Set(state._reportingCancelReasonsSeen || []);
  const sources = new Set(state._reportingSourcesSeen || []);
  for (const r of rows) {
    const t = (r.sold_by_type || '').trim();
    if (r.sold_by && t) {
      const k = _repTypeNameSig(typeof getCanonicalRepName === 'function' ? getCanonicalRepName(r.sold_by) : r.sold_by);
      if (k && !m[k]) m[k] = t;
    }
    const reason = (r.subscription_cancellation_reason || '').trim();
    if (reason) reasons.add(reason);
    const src = (r.subscription_source || '').trim();
    if (src) sources.add(src);
  }
  if (Object.keys(m).length) state._indicatorRepTypeBySig = m;
  state._reportingCancelReasonsSeen = [...reasons];
  state._reportingSourcesSeen = [...sources];
  if (typeof saveIndicatorState === 'function') saveIndicatorState();
}

// Memoized (Sep 30 fix): this used to rescan all ~100k subscriptions on EVERY
// call, and Indicators' "Exclude one-time services" calls it once per sale —
// Apply froze the page. Rebuilt only when the config / snapshot changes.
const _svcLifecycleMemo = { cfg: null, len: -1, rows: null, rev: 0, seenRev: -1, map: null, rec: null };
function reportingServiceLifecycleMap() {
  const M = _svcLifecycleMemo, cfg0 = state.reportingServiceConfig || [], rows0 = state.reportingSubscriptions || [];
  if (M.map && M.cfg === cfg0 && M.len === cfg0.length && M.rows === rows0 && M.seenRev === M.rev) return M.map;
  M.cfg = cfg0; M.len = cfg0.length; M.rows = rows0; M.seenRev = M.rev; M.rec = null;
  M.map = _buildServiceLifecycleMap();
  return M.map;
}
function _buildServiceLifecycleMap() {
  const cfg = state.reportingServiceConfig || [];
  const byName = new Map(cfg.map(c => [c.service_name, c]));
  const arvAny = new Map(); // service → does any row have ARV > 0?
  for (const r of (state.reportingSubscriptions || [])) {
    const n = r.subscription; if (!n) continue;
    if (!arvAny.has(n)) arvAny.set(n, false);
    if ((Number(r.annual_recurring_value) || 0) > 0) arvAny.set(n, true);
  }
  const names = new Set([...byName.keys(), ...arvAny.keys()]);
  const map = new Map();
  const VALID = new Set(['recurring', 'onetime', 'retired']);
  for (const n of names) {
    const c = byName.get(n) || {};
    let lc;
    if (VALID.has(c.lifecycle)) lc = c.lifecycle;
    else if (c.recurring_override === true)  lc = 'recurring';
    else if (c.recurring_override === false) lc = 'onetime';
    // Default: everything is recurring EXCEPT services named "One Time …",
    // which default to one-time. (Explicit pins above still win.)
    else lc = _ONETIME_SUB_RE.test(n) ? 'onetime' : 'recurring';
    map.set(n, lc);
  }
  return map;
}

// Recurring view of the lifecycle map (recurring iff lifecycle === 'recurring').
// Retention's recurring test (per Isaac, Oct 14 — the "Remove retired service
// types" step is gone): a RETIRED plan is one RIDD no longer sells, but the
// customers still on it (Commercial Hotel Service, Pest Control Quarterly …)
// are paying customers, so the retention book keeps them and their cancels count.
function retenRecurringMap() {
  const lc = reportingServiceLifecycleMap();
  const map = new Map();
  for (const [n, v] of lc) map.set(n, v === 'recurring' || v === 'retired');
  return map;
}
function reportingServiceRecurringMap() {
  const lc = reportingServiceLifecycleMap();
  if (_svcLifecycleMemo.rec) return _svcLifecycleMemo.rec;
  const map = new Map();
  for (const [n, v] of lc) map.set(n, v === 'recurring');
  _svcLifecycleMemo.rec = map;
  return map;
}

// How "recurring" is decided across all reporting:
//   'lifecycle' — the admin's per-service Lifecycle config (manual, can drift).
//   'arv'       — data-driven: a sub is recurring iff it carries an annual
//                 recurring value > $0 (self-maintaining, matches FieldRoutes).
// Persisted locally so it survives reloads without a Supabase column.
// ── ADMIN RULES that change COMPANY NUMBERS (attrition, retention, branch
// scoping) ride the synced config row — competitions.extras.adminRules —
// so every admin device and every rep computes the SAME totals. localStorage
// remains a per-device fallback for pre-migration devices only.
function _adminRules() { return (state._compExtras && state._compExtras.adminRules) || null; }
function _setAdminRule(key, val) {
  window._riddMutRev = (window._riddMutRev || 0) + 1;   // view cache: any saved change makes cached screens stale
  state._compExtras = state._compExtras || {};
  const r = state._compExtras.adminRules = state._compExtras.adminRules || {};
  r[key] = val;
  // Survive a save conflict (per Isaac, Nov 24 — card and column orders kept "moving back"): when another browser
  // saved the shared config first, this browser adopts the server copy, which used to drop the setting just made.
  // Queue it so the conflict handler in config-sync.js puts it back on top and saves once more.
  try { state._cfgReplay = (Array.isArray(state._cfgReplay) ? state._cfgReplay : []).filter(op => !(op[0] === 'adminRule' && op[1] === key)); state._cfgReplay.push(['adminRule', key, val]); } catch (e) { /* best effort */ }
  try { saveIndicatorState(); } catch (e) { /* localStorage fallback below still applies */ }
}

function reportingRecurringMode() {
  // ARR > $0 is the only basis (per Isaac, Sep 23) — the manual Lifecycle
  // list no longer decides what counts as recurring.
  return 'arv';
}
// (setReportingRecurringMode removed — unreferenced; settings audit, Sep 30)

// ── Reporting rules (locally-persisted settings; defaults preserve behavior) ──
// Optional Active ARR step 9 (per Isaac, Sep 29) — OFF by default: leave out
// active subs carrying a balance past due >= the aging threshold (7 days).
// Optional Active ARR step 8 (per Isaac, Sep 29) — ON by default: only subs
// that completed their initial service count (sold-not-started is expected
// revenue, not captured customers yet).
function reportingArrServicedOnly() { const r = _adminRules(); return !(r && r.arrServicedOnly === false); }
function setReportingArrServicedOnly(b) { _setAdminRule('arrServicedOnly', !!b); }
function reportingExclStalePending() { const r = _adminRules(); return !(r && r.exclStalePending === false); }   // default ON
function setReportingExclStalePending(b) { _setAdminRule('exclStalePending', !!b);  if (typeof _applyLiveDataRules === 'function') _applyLiveDataRules(); }
function reportingStalePendingDays() { const r = _adminRules(); return (r && Number.isFinite(r.stalePendingDays) && r.stalePendingDays >= 1) ? r.stalePendingDays : 2; }   // per Isaac: initial appt passed ≥ 2 days
function setReportingStalePendingDays(n) { _setAdminRule('stalePendingDays', Math.max(1, parseInt(n, 10) || 2));  if (typeof _applyLiveDataRules === 'function') _applyLiveDataRules(); }
function reportingUseCrmDeletedScan() { const r = _adminRules(); return !!(r && r.useCrmDeletedScan === true); }
function setReportingUseCrmDeletedScan(b) { _setAdminRule('useCrmDeletedScan', !!b); state._crmDeletedIds = typeof _crmDeletedActive === 'function' ? _crmDeletedActive() : (b ? (state._crmDeletedIdsRaw || []) : []);  if (typeof _applyLiveDataRules === 'function') _applyLiveDataRules(); }
function reportingArrExclPastDue() { const r = _adminRules(); return !!(r && r.arrExclPastDue === true); }
function setReportingArrExclPastDue(b) { _setAdminRule('arrExclPastDue', !!b); }
function reportingAgingDays() {
  const r = _adminRules();
  if (r && Number.isFinite(r.agingDays) && r.agingDays >= 0) return r.agingDays;
  return 7; }   // company rule — no per-device fallback (settings audit, Sep 30)
function setReportingAgingDays(n) {
  const v = Math.max(0, parseInt(n, 10) || 0);
  _setAdminRule('agingDays', v); }
// Reinstatement grace (per Isaac, Sep 24): an account cancelled and turned
// back on within this many days never churned; beyond it, the cancel stands
// as churn (we missed the revenue) and the reactivation is a win-back.
function reportingReinstateGraceDays() { const r = _adminRules(); const n = r && Number(r.reinstateGraceDays); return Number.isFinite(n) && n >= 0 ? n : 30; }
function setReportingReinstateGraceDays(n) { _setAdminRule('reinstateGraceDays', Math.max(0, parseInt(n, 10) || 0)); }
// Default ON (per Isaac, Nov 7): a 3-day ROR received service but we never really acquired that customer, so it is
// not churn for retention — the same read the dashboards' attrition has always had. The Retention step and the
// Configurations switch still turn it back on to see them.
function reportingExcludeRorChurn() {
  if (state._retenWhatIf && typeof state._retenWhatIf.ror === 'boolean' && state.reportingSubTab === 'waterfall') return state._retenWhatIf.ror;
  const r = _adminRules();
  if (r && typeof r.exclRorChurn === 'boolean') return r.exclRorChurn;
  return true; }
function setReportingExcludeRorChurn(b) {
  _setAdminRule('exclRorChurn', !!b);
  try { localStorage.setItem('ridd_rpt_excl_ror', b ? '1' : '0'); } catch {} }
// ── Retention population rules — the app-side build of the workbook's manual
// Steps 4–6 (default ON so the Retention tab matches the hand report):
//   · renewal-source subs are continuations of an existing customer, not new
//     book entries — counting them double-counts the relationship AND flatters
//     retention (they're recent + overwhelmingly active)
//   · $0-paying subs aren't real book
//   · Frozen with ≤1 completed service = a quiet death: no cancel date ever
//     lands, so left in they'd count as "retained" forever
function retenExclRenewalSubs()   {
  const r = _adminRules(); if (r && typeof r.retenExclRenewals === 'boolean') return r.retenExclRenewals;
  return false; }   // default OFF since Sep 2026: the renewal IS the live book; the old sub closed "Renewal - …" is what leaves (retenPopExclReasons)
function setRetenExclRenewalSubs(b)   { _setAdminRule('retenExclRenewals', !!b); try { localStorage.setItem('ridd_reten_excl_renewals', b ? '1' : '0'); } catch {} }
// Renewal cohort year (per Isaac, Oct 12): a renewal is the SAME customer, so it counts in the year we acquired
// them — the customer's original start year (default). OFF = the renewal starts its own cohort in the year it was
// serviced, the way a raw FieldRoutes report reads.
function retenChainRenewalCohort() { return true; }   // always the year acquired (per Isaac, Oct 13 — the 'own year' option is retired)
function setRetenChainRenewalCohort(b) { _setAdminRule('retenChainRenewals', !!b); }
// The year a subscription's cohort starts — the one place that decides it.
function retenCohortStart(r) { return (retenChainRenewalCohort() && r.origin_initial_service) || r.initial_service; }
function retenExclZeroPay()       {   // on by default (per Isaac, Nov 2); the Attrition Steps toggle can switch it off for the session (Nov 24)
  if (state._retenWhatIf && typeof state._retenWhatIf.zero === 'boolean' && state.reportingSubTab === 'waterfall') return state._retenWhatIf.zero;
  return true;
  const r = _adminRules(); if (r && typeof r.retenExclZeroPay === 'boolean') return r.retenExclZeroPay;
  return true; }
function setRetenExclZeroPay(b)       { _setAdminRule('retenExclZeroPay', !!b); try { localStorage.setItem('ridd_reten_excl_zeropay', b ? '1' : '0'); } catch {} }
// Step 6 of the workbook, in full (per Isaac): "take out all subscriptions
// that have only received 1 service" - a one-visit account is not yet a
// legitimate customer, so its cancel is not legitimate attrition. Broader
// than the frozen-only rule below (which stays for when this is OFF).
// Default ON, matching the hand report like the other Steps toggles.
// RETIRED (per Isaac, Oct 13): a customer who took the initial and then
// cancelled made a real commitment and is real churn — and Sentricon (one
// visit a year) no longer needs an exemption. Both one-visit rules are off.
function retenExclOneSvc()  { return false;
  if (state._retenWhatIf && typeof state._retenWhatIf.oneSvc === 'boolean' && state.reportingSubTab === 'waterfall') return state._retenWhatIf.oneSvc;
  const r = _adminRules(); if (r && typeof r.retenExclOneSvc === 'boolean') return r.retenExclOneSvc;
  return true; }
function setRetenExclOneSvc(b)  { _setAdminRule('retenExclOneSvc', !!b); try { localStorage.setItem('ridd_reten_excl_onesvc', b ? '1' : '0'); } catch {} }
function retenExclFrozenOneSvc()  { return false;   // retired with retenExclOneSvc (per Isaac, Oct 13)
  if (state._retenWhatIf && typeof state._retenWhatIf.frozenOneSvc === 'boolean' && state.reportingSubTab === 'waterfall') return state._retenWhatIf.frozenOneSvc;
  const r = _adminRules(); if (r && typeof r.retenExclFrozenOneSvc === 'boolean') return r.retenExclFrozenOneSvc;
  return true; }
function setRetenExclFrozenOneSvc(b)  { _setAdminRule('retenExclFrozenOneSvc', !!b); try { localStorage.setItem('ridd_reten_excl_frozen1', b ? '1' : '0'); } catch {} }
// Step 1 (per Isaac, Sep 2026): subs CLOSED with one of these cancellation
// reasons leave the retention book entirely - they are not customers lost
// (3-day ROR = never really a customer; Combined = folded into another
// sub; Renewal-* = the old sub was replaced by the renewal, which stays).
// "ROR" as a WORD (3 Day ROR, ROR, right of rescission) — a bare /ror/
// also matched "Subscription ERROR" and pulled real cancels into the ROR step.
// Only a door-to-door SALES REP sale can carry a 3-day right of rescission
// (per Isaac, Oct 13) — office staff and technician sales never do. A seller
// with no employee record left (blank type) counts only when the lead source
// is Door to Door. Used by both ROR steps (coded reason and timing).
function _rorSellerOk(r) {
  const t = String((r && r.sold_by_type) || '').trim();
  // (Reverted per Isaac, Oct 13: back to the original timing rule — blank
  // seller types get the benefit of the doubt.)
  return t ? crmSellerIs('sales_rep', t) : true;
}
// Renewals are linked at the CUSTOMER level (per Isaac, Oct 13): a plan closed
// with a Renewal reason is set aside when the same customer has another
// RECURRING plan sold after it that was still running when it closed — the
// plan the customer renewed into. Renewals are often sold months before the
// old plan is closed (#98858: renewal sold Nov 5, old plan closed Feb 5), so
// there is no look-back limit. Whatever happens to the renewed plan later
// (e.g. it cancels for Finances) is counted on that plan. A Renewal-coded close
// with nothing carrying forward is a real loss and stays a cancel.
const _renLinkMemo = { src: null, idx: null };
function _renewalLinked(r) {
  const all = state.reportingSubscriptions || [];
  if (_renLinkMemo.src !== all) {
    const rec = (typeof reportingServiceRecurringMap === 'function') ? reportingServiceRecurringMap() : null;
    const idx = new Map();
    const add = (x) => {
      if (rec && !rec.get(x.subscription)) return;   // one-time / retired work never carries a customer forward
      const c = String(x.customer_id != null ? x.customer_id : ''); if (!c) return;
      const d = String(x.sold_date || x.initial_service || '').slice(0, 10); if (!d) return;
      (idx.get(c) || idx.set(c, []).get(c)).push([String(x.subscription_id), d, String(x.subscription_date_canceled || '').slice(0, 10)]);
    };
    all.forEach(add); (state._deletedSubs || []).forEach(add);
    _renLinkMemo.src = all; _renLinkMemo.idx = idx;
  }
  const c = String(r.customer_id != null ? r.customer_id : ''); const cx = String(r.subscription_date_canceled || '').slice(0, 10);
  const sold = String(r.sold_date || r.initial_service || '').slice(0, 10);
  if (!c || !cx) return false;
  const g = new Date(cx + 'T00:00'); g.setDate(g.getDate() - 7); const grace = g.toISOString().slice(0, 10);
  const me = String(r.subscription_id);
  return (_renLinkMemo.idx.get(c) || []).some(([id, d, oc]) => id !== me && d > sold && (!oc || oc >= grace));
}
// Renewal by SOURCE (per Isaac, Nov 19 — "we have way more renewals than step 9 shows"): of the 1,113 renewal-sourced
// plans sold in 2026, only 58% had the old plan closed with a Renewal reason; ~10% were closed as Combined, and ~140
// as Finances / Price Increase / Moved / Sold-Not-Started — real cancels on paper, renewed customers in fact. So a
// closed plan is also a renewal when the same customer bought a Renewal-* sourced recurring plan after it that was
// sold no later than 45 days after the close and was still running at the close (7-day grace, as _renewalLinked).
// The old plan's reason no longer decides; the "renewals entered wrong" flag keeps listing the mis-coded ones.
const _renSrcMemo = { src: null, idx: null };
function _renewalBySource(r) {
  const all = state.reportingSubscriptions || [];
  if (_renSrcMemo.src !== all) {
    const rec = (typeof reportingServiceRecurringMap === 'function') ? reportingServiceRecurringMap() : null;
    const isRen = (x) => /^renewal\b/i.test(String(x.subscription_source || '').trim()) || (typeof reportingSourceClass === 'function' && reportingSourceClass(x.subscription_source) === 'renewal');
    const idx = new Map();
    const add = (x) => {
      if (!isRen(x)) return;
      if (rec && !rec.get(x.subscription)) return;
      const c = String(x.customer_id != null ? x.customer_id : ''); if (!c) return;
      const d = String(x.sold_date || x.initial_service || '').slice(0, 10); if (!d) return;
      (idx.get(c) || idx.set(c, []).get(c)).push([String(x.subscription_id), d, String(x.subscription_date_canceled || '').slice(0, 10)]);
    };
    all.forEach(add); (state._deletedSubs || []).forEach(add);
    _renSrcMemo.src = all; _renSrcMemo.idx = idx;
  }
  const c = String(r.customer_id != null ? r.customer_id : ''); const cx = String(r.subscription_date_canceled || '').slice(0, 10);
  if (!c || !cx) return false;
  const list = _renSrcMemo.idx.get(c); if (!list || !list.length) return false;
  const sold = String(r.sold_date || r.initial_service || '').slice(0, 10);
  const g = new Date(cx + 'T00:00'); g.setDate(g.getDate() - 7); const grace = g.toISOString().slice(0, 10);
  const late = new Date(cx + 'T00:00'); late.setDate(late.getDate() + 45); const latest = late.toISOString().slice(0, 10);
  const me = String(r.subscription_id);
  return list.some(([id, d, oc]) => id !== me && d > sold && d <= latest && (!oc || oc >= grace));
}
// "Never started" cancels (per Isaac, Oct 14): a plan closed as "Sold, Not
// Started (No Initial)" or "Initial Appointment Canceled" says the customer
// never began — so it leaves the book (not kept as retained). Every one that
// reaches the population steps HAS a completed initial (step 1), so the reason
// or the appointment is wrong in FieldRoutes — the step lists them to fix.
function _isNotStartedReason(x) { return /not started|no initial|initial appointment cancel/i.test(String(x || '')); }
function retenNotStartedSub(r) { return !!r.subscription_date_canceled && _isNotStartedReason(reportingCancelReasonOf(r)); }
// Replaced within 30 days (per Isaac, Oct 14 — linked like renewals): a plan
// cancelled for a normal reason when the same customer has another RECURRING
// plan sold from 7 days before to 30 days after the cancel that was still
// running past it. The customer never left — it was an uncoded renewal or a
// re-entry. Renewal, combined and ROR reasons are handled by their own steps.
const _replLinkMemo = { src: null, idx: null, vocab: null, res: new WeakMap() };
function _replacedLinked(r) {
  if (!r.subscription_date_canceled) return false;
  const all = state.reportingSubscriptions || [];
  // Per-row answer remembered for this snapshot + vocabulary (speed pass, Nov 2 — ~300k calls a Retention render),
  // checked before the reason tests so a hit costs one lookup.
  const _v = (typeof crmVocab === 'function') ? crmVocab() : null;
  if (_replLinkMemo.src !== all || _replLinkMemo.vocab !== _v) { _replLinkMemo.res = new WeakMap(); _replLinkMemo.vocab = _v; }
  if (typeof r === 'object' && _replLinkMemo.src === all) { const h = _replLinkMemo.res.get(r); if (h !== undefined) return h; }
  const why = String(reportingCancelReasonOf(r) || '');
  if (crmReasonIs('renewal', why) || crmReasonIs('combined', why) || _isRorReason(why)) { if (typeof r === 'object' && _replLinkMemo.src === all) _replLinkMemo.res.set(r, false); return false; }
  if (_replLinkMemo.src !== all) {
    const rec = (typeof reportingServiceRecurringMap === 'function') ? reportingServiceRecurringMap() : null;
    const idx = new Map();
    for (const x of all) {
      if (rec && !rec.get(x.subscription)) continue;
      const c = String(x.customer_id != null ? x.customer_id : ''); if (!c) continue;
      const d = String(x.sold_date || x.initial_service || '').slice(0, 10); if (!d) continue;
      (idx.get(c) || idx.set(c, []).get(c)).push([String(x.subscription_id), d, String(x.subscription_date_canceled || '').slice(0, 10)]);
    }
    _replLinkMemo.src = all; _replLinkMemo.idx = idx;
  }
  const c = String(r.customer_id != null ? r.customer_id : ''); if (!c) return false;
  const cx = String(r.subscription_date_canceled).slice(0, 10);
  const sh = (days) => { const d = new Date(cx + 'T00:00'); d.setDate(d.getDate() + days); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const lo = sh(-7), hi = sh(30), me = String(r.subscription_id);
  const out = (_replLinkMemo.idx.get(c) || []).some(([id, d, oc]) => id !== me && d >= lo && d <= hi && (!oc || oc > cx));
  if (typeof r === 'object') _replLinkMemo.res.set(r, out);
  return out;
}
// ── One rule for "does this cancel count as churn?" (per Isaac, Oct 14) ──
// Renewals and combines are strung together the same way everywhere in the
// app as on Retention: a plan cancelled because the customer moved onto
// another plan was cancelled for a GOOD reason — the customer carried on.
//   · Combined Subscriptions        → never churn (merged into a plan that carries on)
//   · Renewal reason, linked        → not churn (the customer renewed into a later plan)
//   · Renewal reason, NOT linked    → churn (nothing carried forward = a real loss),
//                                     even if the reason is ticked "don't count"
//   · replaced within 30 days       → not churn (uncoded renewal / re-entry)
//   · anything else                 → the "Don't count these cancel reasons" list decides
// The Retention what-if toggles (combined / renewals / replaced) apply on that
// tab; everywhere else the official setting is used. 3-day RORs, one-time
// services and the recurring test stay with each caller, as before.
// Both answers below are remembered for ONE render tick per row (same pattern as _is3DayROR; speed pass, Nov 2 —
// Reporting → Overview asked ~150k / ~70k times a render). The rules behind them can change between renders, never
// inside one.
// Keyed on the what-if object, tab and saved rules too: the Raw → official bridge and the "official" read swap
// state._retenWhatIf mid-render, and each swap must get its own answers.
const _cancelTickMemo = { tick: 0, w: undefined, tab: undefined, rules: undefined, cc: undefined, carried: new WeakMap(), counts: new WeakMap(), popEx: new WeakMap() };
function _cancelMemo(slot, r, fn) {
  const tick = (typeof window !== 'undefined' && window._riddSeq) || 0;
  if (!tick || typeof r !== 'object') return fn(r);
  const M0 = _cancelTickMemo, w = state._retenWhatIf, tab = state.reportingSubTab, rules = _adminRules(), cc = state.reportingCancelConfig, mr = window._riddMutRev || 0;
  if (M0.tick !== tick || M0.w !== w || M0.tab !== tab || M0.rules !== rules || M0.cc !== cc || M0.mr !== mr) { Object.assign(M0, { tick, w, tab, rules, cc, mr, carried: new WeakMap(), counts: new WeakMap(), popEx: new WeakMap() }); }
  const M = _cancelTickMemo[slot]; const h = M.get(r); if (h !== undefined) return h;
  const v = fn(r); M.set(r, v); return v;
}
function reportingCancelCarriedOn(r) {
  if (!r || !r.subscription_date_canceled) return false;
  return _cancelMemo('carried', r, _reportingCancelCarriedOn);
}
function _reportingCancelCarriedOn(r) {
  const why = reportingCancelReasonOf(r);
  if (_retenWhatIf('popCombined', true) && crmReasonIs('combined', why)) return true;
  if (_retenWhatIf('popRenew', true) && crmReasonIs('renewal', why) && _renewalLinked(r)) return true;
  if (_retenWhatIf('popRenew', true) && _renewalBySource(r)) return true;   // renewed onto a Renewal-* plan, whatever the old plan's reason says (per Isaac, Nov 19)
  if (_retenWhatIf('popReplaced', true) && _replacedLinked(r)) return true;
  return false;
}
function reportingCancelCountsByReason(r) {
  if (!r || !r.subscription_date_canceled) return false;
  return _cancelMemo('counts', r, _reportingCancelCountsByReason);
}
function _reportingCancelCountsByReason(r) {
  if (reportingCancelCarriedOn(r)) return false;
  const why = reportingCancelReasonOf(r);
  if (_retenWhatIf('popRenew', true) && crmReasonIs('renewal', why)) return true;   // renewal-coded, nothing carried forward
  // Every cancel reason counts as churn (per Isaac, Dec 29 2026: "attritition is attrition no matter the reason"),
  // except on Retention: there the Attrition Steps step "Don't count these cancel reasons" is ON by default, because that
  // is the number PE groups look at (Isaac, Dec 29: "lets do that"), and it can be switched off for the session.
  // (Pay reads its own list; this does not touch it.)
  if (!_retenWhatIf('exclReasons', state.reportingSubTab === 'waterfall')) return true;
  return !reportingExcludedCancelReasons().has(_normCancelReason(why));
}
// $89 a visit, 4 visits, showed $0 ARR and fell out of the book).
// Only an "As Needed" plan (frequency -1) qualifies: a $0 plan with no
// frequency (0) and a stray few-dollar charge is one-time work (per Isaac,
// Oct 13 — #24464 Mosquito 8 Seasonal, $4.87 charge, one visit).
function _retenPaying(r) { return (Number(r.annual_recurring_value) || 0) > 0 || (String(r.recurring_frequency == null ? '' : r.recurring_frequency).trim() === '-1' && (Number(r.recurring_charge) || 0) > 0); }
// A CODED "3 Day ROR" counts when the seller could give one: a sales rep's
// sale always; an office-staff / technician sale only if sold before 2026 —
// the no-ROR rule for office sales started this year (per Isaac, Oct 13), so
// earlier ones were allowed and stay RORs.
const ROR_OFFICE_RULE_FROM = '2026-01-01';
// Reverted per Isaac, Oct 13: a coded "3 Day ROR" counts for every seller type again.
function _rorCodedOk(r) { return true; }
function _isRorReason(x) { return crmReasonIs('ror', x); }   // → src/12-crm-vocab.js (RIDD default: “3 Day ROR” / rescission)
const RETEN_POP_EXCL_REASONS_DEFAULT = ['3 Day ROR', 'Combined Subscriptions', 'Renewal - Outbound', 'Renewal - Loyalty', 'Renewal - Service Pro Upsell', 'Renewal - Inbound'];
// These three getters are called PER ROW inside 77k-row filters, so they
// memoize on (admin rules, cancel config, what-if, tab) — rebuilding a Set
// per row was the reason Attrition Steps took seconds to open.
const _retenMemo = { key: null, pop: null, terms: null, excl: null };
// The key is a JSON of the saved rules — ~57k calls a Reporting render (speed pass, Nov 2). Within one render tick
// with the same inputs (same objects, same tab) the string is reused instead of re-serialized.
const _retenKeyMemo = { tick: 0, rules: undefined, w: undefined, tab: undefined, n: -1, st: -1, key: null };
function _retenMemoKey() {
  const tick = (typeof window !== 'undefined' && window._riddSeq) || 0;
  const rules = _adminRules() || null, w = state._retenWhatIf || null, tab = state.reportingSubTab, n = (state.reportingCancelConfig || []).length, st = state._reportingCancelConfigStamp || 0;
  const M = _retenKeyMemo;
  const mr = (typeof window !== 'undefined' && window._riddMutRev) || 0;   // in-place rule edits (_setAdminRule) bump this
  if (tick && M.tick === tick && M.mr === mr && M.rules === rules && M.w === w && M.tab === tab && M.n === n && M.st === st) return M.key;
  const key = JSON.stringify([rules, w, tab, n, st]);
  Object.assign(M, { tick, mr, rules, w, tab, n, st, key });
  return key;
}
function _retenMemoGet(slot, build) {
  const k = _retenMemoKey();
  if (_retenMemo.key !== k) { _retenMemo.key = k; _retenMemo.pop = _retenMemo.terms = _retenMemo.excl = null; }
  if (_retenMemo[slot] == null) _retenMemo[slot] = build();
  return _retenMemo[slot];
}
function retenPopExclReasons() { return _retenMemoGet('pop', _retenPopExclReasonsBuild); }
function _retenPopExclReasonsBuild() {
  const r = _adminRules();
  // Default list: RIDD's reasons — or, for a company that has TAGGED its cancel
  // reasons in Configurations → CRM vocabulary, every reason it tagged as
  // ror / combined / renewal (src/12-crm-vocab.js).
  const V = crmVocab();
  const tagged = ['ror', 'combined', 'renewal'].flatMap(k => V.reasons[k] ? [...V.reasons[k]] : []);
  const v = r && Array.isArray(r.retenPopExclReasons) ? r.retenPopExclReasons : (tagged.length ? tagged : RETEN_POP_EXCL_REASONS_DEFAULT);
  let list = v.map(_normCancelReason);
  // What-if switches on the Retention tab: the 3-day ROR reason and the
  // combined / renewal reasons can be turned off separately.
  if (!_retenWhatIf('popRor', true)) list = list.filter(x => !_isRorReason(x));
  if (!_retenWhatIf('popCombined', true)) list = list.filter(x => !crmReasonIs('combined', x));
  if (!_retenWhatIf('popRenew', true)) list = list.filter(x => _isRorReason(x) || crmReasonIs('combined', x));
  return new Set(list);
}
function setRetenPopExclReasons(arr) { _setAdminRule('retenPopExclReasons', arr); }
// Step 3 exemption: one-service subs whose service name contains one of
// these terms stay in the book (Sentricon is annual - one visit a year IS
// the service).
function retenOneSvcExemptTerms() { return _retenMemoGet('terms', () => {
  const r = _adminRules(); const v = r && Array.isArray(r.retenOneSvcExempt) ? r.retenOneSvcExempt : ['sentricon'];
  return v.map(x => String(x).toLowerCase()).filter(Boolean);
}); }
function setRetenOneSvcExemptTerms(arr) { _setAdminRule('retenOneSvcExempt', arr); }
function _retenOneSvcExempt(r) {
  // The Sentricon exemption is its own toggle on the Retention tab; the
  // current-year exemption below is the sheet's Step 6 and always applies.
  const name = String(r.subscription || '').toLowerCase();
  if (_retenWhatIf('oneSvcExempt', true) && retenOneSvcExemptTerms().some(t => name.includes(t))) return true;
  // Step 4: current-year accounts are exempt - they are just young, not dead.
  const _yr = ymdYear(r.sold_date || r.initial_service);
  return _yr != null && _yr >= new Date().getFullYear();
}
// One test, shared by the Retention tab prep + its population export.
// Order = Isaac's hand method: (1) drop subs closed by ROR / combine /
// renewal, (2) drop $0 ARR, (3) drop one-service subs unless Sentricon or
// (4) current-year.
function retenIsRorSub(r) {
  // 3-day ROR at the SUBSCRIPTION level (per Isaac): the reason says so, OR
  // the door-to-door sub was cancelled within 3 days of the sale whatever
  // reason got typed.
  if (!r.subscription_date_canceled) return false;
  // Timing-based catch (cancelled within 3 days, reason miscoded) is a
  // separate toggle on the Retention tab — the hand sheet only uses the reason.
  return (_isRorReason(_normCancelReason(reportingCancelReasonOf(r))) && _rorCodedOk(r)) || (_retenWhatIf('popRorTiming', true) && _reporting3dayRor(r));
}
function retenPopulationExcluded(r) {
  return _cancelMemo('popEx', r, _retenPopulationExcluded);   // per row per render tick (Retention asked ~210k times; speed pass, Nov 2)
}
function _retenPopulationExcluded(r) {
  const popSet = retenPopExclReasons();
  if ([...popSet].some(_isRorReason) && retenIsRorSub(r)) return 'closed by 3 Day ROR';
  if (_retenWhatIf('popNoStart', true) && retenNotStartedSub(r)) return 'closed as never started';
  if (r.subscription_date_canceled && popSet.has(_normCancelReason(reportingCancelReasonOf(r))) && !_isRorReason(_normCancelReason(reportingCancelReasonOf(r))) && !(crmReasonIs('renewal', reportingCancelReasonOf(r)) && !_renewalLinked(r))) return 'closed by ' + String(reportingCancelReasonOf(r) || '').trim();
  if (_retenWhatIf('popRenew', true) && r.subscription_date_canceled && _renewalBySource(r)) return 'closed by renewal (customer bought a Renewal-source plan)';
  if (_retenWhatIf('popReplaced', true) && _replacedLinked(r)) return 'replaced by a new plan within 30 days';
  if (retenExclRenewalSubs() && reportingSourceClass(r.subscription_source) === 'renewal') return 'renewal sub';
  if (retenExclZeroPay() && !_retenPaying(r)) return '$0 paying';
  if (retenTakePayOut(r)) return 'take and pay: customer has under 2 services';
  const svc = Number(r.subscription_completed_services) || 0;
  if (retenExclOneSvc() && svc <= 1 && !_retenOneSvcExempt(r)) return 'under 2 services';
  // Frozen after a single visit is a dead-on-arrival account in ANY year
  // (per Isaac's hand method, Sep 2026): the current-year exemption above
  // only protects accounts that are still alive and just young. Sentricon
  // (annual) stays exempt.
  if (retenExclFrozenOneSvc() && /frozen/i.test(String(r.subscription_status || '')) && svc <= 1 && !retenOneSvcExemptTerms().some(t => String(r.subscription || '').toLowerCase().includes(t))) return 'frozen, 1 service';
  return null;
}
// Always off (per Isaac, Sep 30): "Subscriptions Active" is recurring only —
// one-time subs never count. No longer configurable.
function reportingActiveInclOneTime() { return false; }
// (setReportingActiveInclOneTime removed — unreferenced; settings audit, Sep 30)
function reportingExcludedBranches() {
  const r = _adminRules(); if (r && Array.isArray(r.excludedBranches)) return new Set(r.excludedBranches);
  return new Set(); }
function setReportingExcludedBranches(arr) { _setAdminRule('excludedBranches', [...arr]); try { localStorage.setItem('ridd_rpt_excl_branches', JSON.stringify([...arr])); } catch {} }
function reportingBranchRenames() {
  const r = _adminRules(); if (r && r.branchRenames && typeof r.branchRenames === 'object') return r.branchRenames;
  return {}; }
function setReportingBranchRename(from, to) { try { const m = { ...reportingBranchRenames() }; if (to && to !== from) m[from] = to; else delete m[from]; _setAdminRule('branchRenames', m); localStorage.setItem('ridd_rpt_branch_renames', JSON.stringify(m)); } catch {} }
function reportingAllBranches() { const s = new Set(); for (const r of (state.reportingSubscriptions || [])) { const o = (r.office_name || '').trim(); if (o) s.add(o); } return [...s].sort(); }
// ── Take and pay (per Isaac, Nov 2) ─────────────────────────────────────
// Retention step 11: only customers who have received 2+ completed services stay in the book. Counted per
// CUSTOMER — completed services summed across every subscription the customer has in the snapshot — so a
// renewal plan that is one visit old still carries a long-time customer. A session toggle on Attrition
// Steps (Reporting → Retention), ON by default (per Isaac, Nov 2) — part of the official retention book app-wide.
function retenTakeAndPay() { return _retenWhatIf('takePay', true); }
const _takePayMemo = { subs: null, by: null };
function retenCustomerServices(r) {
  const subs = state.reportingSubscriptions || [];
  if (_takePayMemo.subs !== subs) {
    const by = new Map();
    for (const x of subs) { const k = String(x.customer_id == null ? '' : x.customer_id); if (k) by.set(k, (by.get(k) || 0) + (Number(x.subscription_completed_services) || 0)); }
    _takePayMemo.subs = subs; _takePayMemo.by = by;
  }
  const k = String(r.customer_id == null ? '' : r.customer_id);
  return k ? (_takePayMemo.by.get(k) || 0) : (Number(r.subscription_completed_services) || 0);
}
function retenTakePayOut(r) { return retenTakeAndPay() && retenCustomerServices(r) < 2; }
function _reporting3dayRor(r) {
  if (!_reporting3dayRorByDates(r)) return false;
  // A sub with MORE THAN ONE completed appointment was really serviced (per
  // Isaac, Sep 21): whatever the CRM dates say, nobody rescinded it. Those
  // stay in the book — and if the cancel reason is a renewal, the renewals
  // step later treats them as retained. A step on Retention (default ON)
  // shows them and can switch the exemption off to see them as RORs.
  const keepServiced = (typeof _retenWhatIf === 'function') ? _retenWhatIf('popRorServiced', true) : true;
  if (keepServiced && (Number(r.subscription_completed_services) || 0) > 1) return false;
  return true;
}
// The pure dates test: door-to-door, cancelled within 3 days of the sale.
function _reporting3dayRorByDates(r) {
  if (!r.subscription_date_canceled || !r.sold_date) return false;
  // 3-day ROR is a DOOR-TO-DOOR contract right (per Isaac) - office staff
  // and technician sales don't get one, so a quick cancel there is a real
  // cancel (or a miscoded reason to fix), never an ROR exclusion. Blank
  // sold-by types keep the old behavior (legacy rows, benefit of the doubt).
  if (!_rorSellerOk(r)) return false;   // sales-rep sales only; blank seller type → Door to Door source only (per Isaac, Oct 13)
  const d = (new Date(r.subscription_date_canceled) - new Date(r.sold_date)) / 86400000;
  return d >= 0 && d <= crmRorWindowDays();   // rescission window is state law — configurable, RIDD = 3
}
// Apply branch exclusions + renames to a row set (used by every reporting scope).
function reportingApplyBranchRules(rows) {
  const excl = reportingExcludedBranches();
  const ren = reportingBranchRenames();
  const hasRen = Object.keys(ren).length > 0;
  if (!excl.size && !hasRen) return rows;
  const out = [];
  for (const r of rows) {
    const o = (r.office_name || '').trim();
    if (excl.has(o)) continue;
    out.push(hasRen && ren[o] ? { ...r, office_name: ren[o] } : r);
  }
  return out;
}

// Turn the synced reporting snapshot into the exact Sales-Report CSV shape the
// Indicators parser expects — so Indicators can run off the same RevHawk data
// (with the sale TIME, from sold_at, preserved for the time-of-day charts).
// Header names are chosen to match parseIndicatorsCsv's column detection.
function reportingSnapshotToIndicatorsCsv(rows) {
  const fmtDate = (r) => {
    const raw = r.sold_at || r.sold_date || '';
    const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/);
    if (!m) return '';
    const date = m[2] + '/' + m[3] + '/' + m[1];     // MM/DD/YYYY (parser wants slashes)
    return m[4] ? (date + ' ' + m[4]) : date;         // append 24h time when present
  };
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const headers = ['Office', 'Date Sold', 'Customer Id', 'Customer Name', 'Subscription', 'Active', 'Cancellation Reason', 'Cancellation Date', 'Age', 'Source', 'Contract', 'Contract Value', 'Initial Price', 'Annual Recurring Value', 'Completed Services', 'Status', 'Auto Pay', 'Sales Rep', 'Sales Rep Id', 'Sales Rep Type', 'Customer Flags', 'Serviced Date', 'Initial Status'];
  const lines = [headers.join(',')];
  for (const r of (rows || [])) {
    lines.push([
      r.office_name || '', fmtDate(r), r.customer_id || '', [r.last_name, r.first_name].filter(Boolean).join(', '),
      r.subscription || '', r.subscription_status || '', r.subscription_cancellation_reason || '', r.subscription_date_canceled || '',
      r.days_past_due || 0, r.subscription_source || '', r.agreement_length || 0, r.subscription_contract_value || 0, r.initial_price || 0,
      r.annual_recurring_value || 0, r.subscription_completed_services || 0, r.subscription_status || '', r.customer_auto_pay || '',
      r.sold_by || '', r.sold_by_id || '', r.sold_by_type || '', r.customer_flags || '', r.initial_serviced_date || '', r.initial_status || '',
    ].map(esc).join(','));
  }
  return lines.join('\n');
}

// HANDS-OFF nightly Indicators: when a fresher Reporting snapshot exists than
// the current Indicators dataset, rebuild Indicators from it automatically (and
// push to the shared cloud copy). Runs on boot for admins, so the morning after
// the nightly sync the first admin to open the app makes Indicators current for
// everyone — no clicks. Idempotent + guarded so it does the heavy work at most
// once per new snapshot per browser, and prefers a cloud copy another admin
// already derived.
async function autoDeriveIndicatorsFromSnapshot() {
  // RETIRED — the sync job derives the shared dataset server-side on every
  // run, so no browser rebuilds or uploads it anymore. One writer (the
  // server), many readers (every device pulls the same blob). This client
  // fallback predates the server derive and could race it: an admin's
  // browser doing a heavy local rebuild + push while the server had already
  // published a fresher copy — subtle inconsistency between users.
  return;
  /* eslint-disable no-unreachable */
  if ((typeof DEMO !== 'undefined' && DEMO) || !state.profile || !isAdminRole(state.profile?.role)) return;
  const up = (state.reportingUploads || [])[0];                  // newest snapshot
  if (!up || !up.uploaded_at) return;
  const snapAt = new Date(up.uploaded_at).getTime();
  const indAt  = state.indicatorsUploadedAt ? new Date(state.indicatorsUploadedAt).getTime() : 0;
  if (indAt >= snapAt) return;                                   // Indicators already ≥ snapshot
  if (state._indicatorsBuiltFromUploadId === up.id) return;      // already built from this one here
  state._indicatorsBuiltFromUploadId = up.id;                    // claim it (prevents re-entry)
  try {
    // Prefer a copy another admin already derived + shared.
    if (typeof refreshIndicatorsFromCloud === 'function') await refreshIndicatorsFromCloud(true);
    const indAt2 = state.indicatorsUploadedAt ? new Date(state.indicatorsUploadedAt).getTime() : 0;
    if (indAt2 >= snapAt) return;                                // cloud copy was fresh enough
    // Otherwise build locally from the snapshot rows.
    let rows = state.reportingSubscriptions;
    if ((!rows || !rows.length || state.reportingSubscriptionsLoadedFor !== up.id) && typeof loadReportingSubscriptions === 'function') {
      rows = await loadReportingSubscriptions(up.id);
      if (rows) { state.reportingSubscriptions = rows; state.reportingSubscriptionsLoadedFor = up.id; }
    }
    if (!rows || !rows.length) return;
    state.indicatorsData = parseIndicatorsCsv(reportingSnapshotToIndicatorsCsv(rows)); // also sets _indicatorRawSales
    state.indicatorsWeek = -1;
    state.indicatorsUploadedAt = up.uploaded_at;                 // tie freshness to the snapshot
    state.indicatorsFileName = 'RevHawk sync — ' + new Date(up.uploaded_at).toLocaleDateString();
    if (typeof captureIndicatorSnapshot === 'function') captureIndicatorSnapshot();
    saveDemoData();
    if (typeof syncIndicatorsToCloud === 'function') await syncIndicatorsToCloud();
    if (typeof isIndicatorsView === 'function' ? isIndicatorsView() : state.view === 'indicators') mountApp();
  } catch (e) { console.warn('[ridd] auto-derive indicators failed', e); state._indicatorsBuiltFromUploadId = null; }
}

// ── Home-screen install (#8) ──────────────────────────────────────────────
// Chrome/Edge/Android fire beforeinstallprompt when the app is installable;
// we stash it so ⚙ My Settings can offer a real Install button. iOS never
// fires it — the settings sheet shows Add-to-Home-Screen instructions there.
window._riddInstallEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window._riddInstallEvt = e;
});

// ── Hover tooltips ────────────────────────────────────────────────────────
// One styled bubble for the whole app. Anything carrying a title (every
// icon-only button already does) gets a proper popup on hover instead of the
// browser's plain delayed tooltip. The title is moved to data-tip on first
// hover so the native bubble never doubles up; code that re-sets .title later
// (spinners, toggles) keeps working — the next hover re-converts it.
(() => {
  let tipEl = null, showT = null, cur = null;
  const hide = () => { clearTimeout(showT); showT = null; cur = null; if (tipEl) tipEl.style.opacity = '0'; };
  const ensure = () => {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'app-tip'; document.body.appendChild(tipEl); }
    return tipEl;
  };
  document.addEventListener('pointerover', (e) => {
    const t = e.target && e.target.closest && e.target.closest('[title], [data-tip]');
    if (!t || t === cur) return;
    cur = t;
    if (t.hasAttribute('title')) { t.dataset.tip = t.getAttribute('title'); t.removeAttribute('title'); }
    const text = t.dataset.tip;
    if (!text) { cur = null; return; }
    clearTimeout(showT);
    showT = setTimeout(() => {
      if (cur !== t) return;
      const tip = ensure();
      tip.textContent = t.dataset.tip;   // re-read — may have been updated
      tip.style.display = 'block';
      const r = t.getBoundingClientRect();
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = r.left + r.width / 2 - tw / 2;
      x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
      // Tips open above by default; a block marked data-tip-below (the player card's stat tiles, per Isaac,
      // Oct 16 — the bubble was covering the tile's label) opens them underneath, flipping up only at the screen edge.
      const _below = !!(t.closest && t.closest('[data-tip-below]'));
      let y = _below ? r.bottom + 8 : r.top - th - 8;
      if (_below ? (y + th > window.innerHeight - 8) : (y < 8)) y = _below ? r.top - th - 8 : r.bottom + 8;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
      tip.style.opacity = '1';
    }, 250);
  }, true);
  document.addEventListener('pointerout', (e) => {
    if (!cur) return;
    const to = e.relatedTarget;
    if (to && cur.contains(to)) return;
    if (e.target === cur || cur.contains(e.target)) hide();
  }, true);
  document.addEventListener('pointerdown', (e) => {
    // Touch: the tap that opens a tip also fires pointerdown — keep the tip
    // when the press is on the tipped element itself; any other tap hides.
    if (cur && e.target && (e.target === cur || cur.contains(e.target))) return;
    hide();
  }, true);
  window.addEventListener('scroll', hide, true);
})();

// ── Live scoreboard freshness ───────────────────────────────────────────
// The RevHawk cron lands a fresh snapshot every 30 minutes; an OPEN app also
// checks every 10 minutes (visible tabs only) so a wallboard stays current
// without a reload. Both are cheap no-ops when nothing new has landed —
// autoDeriveIndicatorsFromSnapshot bails unless a newer snapshot exists, and
// non-admin tabs just pull the cloud copy another admin already derived.
setInterval(() => {
  try {
    if (document.hidden || (typeof DEMO !== 'undefined' && DEMO) || !state.profile) return;
    if (isAdminRole(state.profile?.role)) {
      Promise.resolve(typeof loadReportingMetadata === 'function' ? loadReportingMetadata() : null)
        .then(() => autoDeriveIndicatorsFromSnapshot())
        .catch(e => console.warn('[ridd] live refresh failed', e));
    } else if (typeof refreshIndicatorsFromCloud === 'function') {
      refreshIndicatorsFromCloud().catch(() => {});
    }
  } catch (e) { console.warn('[ridd] live refresh tick failed', e); }
}, 10 * 60 * 1000);

// PHONES: background tabs get their timers throttled or suspended, and the
// tick above deliberately skips hidden tabs — so a phone reopening the app
// could sit on numbers up to 10 minutes old. Waking the app = check NOW.
// (refreshIndicatorsFromCloud's internal 2-min throttle keeps rapid app
// switching free; a phone that was pocketed for an hour gets an instant
// refresh.) This is what makes mobile sync behave exactly like a desktop
// tab that never sleeps.
document.addEventListener('visibilitychange', () => {
  try {
    if (document.hidden || (typeof DEMO !== 'undefined' && DEMO) || !state.profile) return;
    if (typeof refreshIndicatorsFromCloud === 'function') refreshIndicatorsFromCloud().catch(() => {});
    if (isAdminRole(state.profile?.role)) {
      Promise.resolve(typeof loadReportingMetadata === 'function' ? loadReportingMetadata() : null)
        .then(() => autoDeriveIndicatorsFromSnapshot())
        .catch(() => {});
    }
  } catch (e) { /* never break the app on wake */ }
});

// ── Pull-to-refresh (installed app) ─────────────────────────────────────
// Standalone/home-screen mode has no browser chrome, so there's no native
// swipe-down refresh. This recreates it: pull down from the very top of a
// page ≥70px and release → a quick conditional sync (ETag'd — the server
// answers "unchanged" in ~100ms, or ships fresh data when there is some).
// Touch-only, standalone-only (regular Safari keeps its own native PTR),
// and inert while a modal sheet is open.
(() => {
  const isStandalone = () =>
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  let startY = 0, pulling = false, armed = false, busy = false;
  const THRESH = 70;
  let bubble = null;
  const ensureBubble = () => {
    if (bubble) return bubble;
    bubble = el('div', {
      id: 'ptr-bubble',
      style: {
        position: 'fixed', left: '50%', top: 'calc(env(safe-area-inset-top, 0px) + 64px)',
        transform: 'translateX(-50%) scale(.6)', zIndex: 4000,
        width: '38px', height: '38px', borderRadius: '0',
        background: 'var(--card)', border: '1px solid var(--border-2)',
        boxShadow: 'var(--shadow-lg)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontSize: '18px', opacity: '0',
        transition: 'opacity .12s ease, transform .12s ease', pointerEvents: 'none',
      },
    }, el('span', { id: 'ptr-glyph', style: { display: 'inline-block' } }, '↓'));
    document.body.append(bubble);
    return bubble;
  };
  const glyph = () => (ensureBubble(), document.getElementById('ptr-glyph'));
  const setBubble = (dy) => {
    const b = ensureBubble();
    const p = Math.min(dy / THRESH, 1);
    b.style.opacity = String(Math.min(p * 1.2, 1));
    b.style.transform = 'translateX(-50%) scale(' + (0.6 + p * 0.4) + ')';
    const g = glyph(); if (g) { g.textContent = '↓'; g.style.animation = ''; g.style.transform = 'rotate(' + (p * 180) + 'deg)'; }
  };
  const hideBubble = () => { if (bubble) { bubble.style.opacity = '0'; bubble.style.transform = 'translateX(-50%) scale(.6)'; } };
  const spinBubble = () => {
    const b = ensureBubble();
    b.style.opacity = '1';
    b.style.transform = 'translateX(-50%) scale(1)';
    const g = glyph(); if (g) { g.textContent = '↻'; g.style.transform = ''; g.style.animation = 'spin 0.8s linear infinite'; }
  };
  const stopSpin = () => { const g = document.getElementById('ptr-glyph'); if (g) g.style.animation = ''; hideBubble(); };

  document.addEventListener('touchstart', (e) => {
    if (!isStandalone() || busy) return;
    if (window.scrollY > 0) return;                                   // only from the very top
    if (document.querySelector('.modal-overlay')) return;             // sheets scroll themselves
    startY = e.touches[0].clientY;
    pulling = true; armed = false;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!pulling) return;
    const dy = e.touches[0].clientY - startY;
    if (window.scrollY > 0 || dy < 10) { hideBubble(); armed = false; return; }
    setBubble(dy);
    armed = dy >= THRESH;
  }, { passive: true });

  document.addEventListener('touchend', async () => {
    if (!pulling) return;
    pulling = false;
    if (!armed || busy) { hideBubble(); return; }
    armed = false; busy = true;
    const began = Date.now();
    spinBubble();
    try {
      _indCloudCheckedAt = 0;                                         // bypass the 2-min throttle — this is an explicit gesture
      const _stampBefore = state.indicatorsUploadedAt, _isRep = !!(state.profile && !isAdminRole(state.profile?.role)), _y = window.scrollY;
      await Promise.allSettled([
        (typeof refreshIndicatorsFromCloud === 'function') ? refreshIndicatorsFromCloud(true) : null,
        (typeof refreshSalesData === 'function' && state.profile && !isAdminRole(state.profile?.role)) ? refreshSalesData() : null,
      ]);
      // One redraw at most (per Isaac, Dec 17 2026: the page flashed the Trends section, then jumped back to Indicators on every pull).
      // New data already schedules its own remount inside refreshIndicatorsFromCloud, so a pull that brings nothing new draws nothing.
      if (_isRep && state.indicatorsUploadedAt === _stampBefore && typeof mountApp === 'function') mountApp();
      setTimeout(() => { try { window.scrollTo(0, _y); } catch (e) { /* ignore */ } }, 600);
    } catch (e) { console.warn('[ridd] pull-to-refresh failed', e); }
    finally {
      // keep the spinner visible ≥400ms so a 304 doesn't feel like a misfire
      setTimeout(() => { stopSpin(); busy = false; }, Math.max(0, 400 - (Date.now() - began)));
    }
  }, { passive: true });
})();

// One-click RevHawk refresh behind the header sync icon. Fires the admin-gated
// background sync, waits for the FRESH snapshot to land in Supabase, then loads
// it into Reporting AND rebuilds Indicators from it (sale times preserved). The
// passed button gets a spinner + disabled state for the whole round-trip.
async function syncFromRevHawk(btn) {
  if (state._revhawkSyncing) return;
  if (state._revhawkLandWatch) { toast('A sync is already running — it pulls in on its own when it lands', 'info'); return; }
  if (typeof DEMO !== 'undefined' && DEMO) { toast('Live sync isn’t available in demo mode', 'info'); return; }
  // FIRE-AND-FORGET: kick the server job and give the button back right
  // away. The job runs 1–2+ min in the background (BigQuery scan → snapshot
  // → derive → roster/auto-add/verify blocks) — the old blocking poll kept
  // the button spinning that whole time. A temporary watcher below pulls the
  // fresh dataset in the moment it lands; the global freshness watch is the
  // backstop after that.
  state._revhawkSyncing = true;
  if (btn) { btn.classList.add('icon-spin'); btn.disabled = true; btn.title = 'Starting sync…'; }
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session && session.access_token;
    if (!token) { toast('Sign in required', 'error'); return; }

    // Remember the newest snapshot so the watcher can spot the new one.
    const beforeTop = (state.reportingUploads || [])[0] || null;
    const beforeId = beforeTop && beforeTop.id;
    const beforeAt = beforeTop && beforeTop.uploaded_at;

    const r = await fetch('/api/revhawk-sync-now', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) { toast('Sync failed: ' + (j.error || ('HTTP ' + r.status)), 'error'); return; }
    toast('Sync started — fresh numbers land in a minute or two and pull in automatically', 'info');

    // While the CRM job cooks in the background, re-pull everything ELSE
    // the app reads — cheap direct reads, all best-effort: logged sales +
    // audit statuses, shared config (teams/tiers/comps), and the roster
    // mirror. The shared dataset check rides along (usually 304 until the
    // job lands; the watcher below catches the real thing).
    try {
      await Promise.all([
        (typeof refreshSalesData === 'function') ? refreshSalesData().catch(() => {}) : null,
        (typeof loadIndicatorConfigFromSupabase === 'function') ? loadIndicatorConfigFromSupabase().catch(() => {}) : null,
        (typeof loadFieldRoutesRoster === 'function') ? loadFieldRoutesRoster(true).catch(() => {}) : null,
        (typeof refreshIndicatorsFromCloud === 'function') ? refreshIndicatorsFromCloud(true).catch(() => {}) : null,
      ]);
      mountApp();
    } catch (e) { console.warn('inline refresh during sync failed', e); }

    // QuickBooks marketing spend is served live (not a stored snapshot) —
    // refresh it inline; it’s quick and independent. Best-effort.
    state._mkBust = Date.now();
    state._mkSpend = state._mkLeads = state._mkQbo = null;
    if (!(typeof devSampleData === 'function' && devSampleData())) try {
      const qr = await fetch('/api/qbo-spend?_=' + state._mkBust, { headers: await _apiAuthHeaders() });
      const qj = qr.ok ? await qr.json() : null;
      if (qj && qj.bySourceMonth && Object.keys(qj.bySourceMonth).length) {
        state.reportingIsSpend = qj.bySourceMonth;
        state._isSpendSource = 'QuickBooks';
        state._isSpendPulledAt = qj.pulledAt;
        state._isSpendLoading = false;
      }
    } catch (e) { console.warn('QBO refresh during sync failed', e); }

    // Landing watch — every 20s for up to 15 min, NON-blocking (the button
    // is already released). Applies the new snapshot to Reporting and pulls
    // the server-derived indicators blob the moment they exist.
    if (state._revhawkLandWatch) clearInterval(state._revhawkLandWatch);
    let tries = 0;
    state._revhawkLandWatch = setInterval(async () => {
      tries++;
      try {
        if (typeof loadReportingMetadata === 'function') await loadReportingMetadata();
        const top = (state.reportingUploads || [])[0];
        const isNew = top && top.id !== beforeId && (!beforeAt || (top.uploaded_at && top.uploaded_at > beforeAt));
        if (isNew) {
          clearInterval(state._revhawkLandWatch); state._revhawkLandWatch = null;
          state.reportingActiveUploadId = top.id;
          let rows = null;
          if (typeof loadReportingSubscriptions === 'function') {
            rows = await loadReportingSubscriptions(top.id);
            if (rows) { state.reportingSubscriptions = rows; state.reportingSubscriptionsLoadedFor = top.id; }
          }
          // Server-derived blob is the source of truth (single writer);
          // local rebuild only fires when the server’s derive is missing.
          try { if (typeof refreshIndicatorsFromCloud === 'function') await refreshIndicatorsFromCloud(true); } catch { /* fallback below */ }
          const snapAt = Date.parse(top.uploaded_at || '') || 0;
          const indAt = state.indicatorsUploadedAt ? Date.parse(state.indicatorsUploadedAt) : 0;
          if (rows && rows.length && !(snapAt && indAt >= snapAt)) {
            try {
              console.warn('[ridd] server-derived indicators blob not available — rebuilding locally (fallback)');
              state.indicatorsData = parseIndicatorsCsv(reportingSnapshotToIndicatorsCsv(rows));
              state.indicatorsWeek = -1;
              state.indicatorsUploadedAt = top.uploaded_at || new Date().toISOString();
              state.indicatorsFileName = 'RevHawk sync — ' + new Date().toLocaleDateString();
              if (typeof captureIndicatorSnapshot === 'function') captureIndicatorSnapshot();
              // NO cloud push — the server is the only writer of the shared
              // blob. This rebuild is device-local scaffolding until the
              // server's derive lands (found a client overwrite at 7:48pm
              // on 7/11 via /api/sync-status — that class of race ends here).
            } catch (e) { console.warn('Indicators rebuild after sync failed', e); }
          }
          if (typeof saveDemoData === 'function') saveDemoData();
          toast('Fresh CRM data just landed' + (rows ? ' — ' + rows.length.toLocaleString() + ' subscriptions' : ''), 'success');
          mountApp();
        } else if (tries >= 45) {
          clearInterval(state._revhawkLandWatch); state._revhawkLandWatch = null;
          toast('Sync is taking longer than usual — if the stamp doesn’t move, check the Netlify function logs', 'info');
        }
      } catch (e) {
        if (tries >= 45) { clearInterval(state._revhawkLandWatch); state._revhawkLandWatch = null; }
      }
    }, 20000);
  } catch (err) {
    toast('Sync failed: ' + (err && err.message || err), 'error');
  } finally {
    state._revhawkSyncing = false;
    if (btn) { btn.classList.remove('icon-spin'); btn.disabled = false; btn.title = 'Manual sync — refreshes everything: kicks a fresh CRM pull (lands in ~1–2 min) and re-pulls app sales, config, roster, QuickBooks + marketing feeds right away. Costs a full BigQuery scan; the hourly schedule is the normal path.'; }
  }
}

