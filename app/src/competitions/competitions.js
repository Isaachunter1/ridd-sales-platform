// ┌─ src/54-competitions.js ─────────────────────────────────────────────────────
// │ Competitions view (rules engine, bingo/royalty comps).
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// VIEW: COMPETITIONS
// ──────────────────────────────────────────────────────────────────────────
function viewCompetitions() {
  const active = state.competitions.filter(c => c.is_active && isCompActive(c));
  const upcoming = state.competitions.filter(c => c.is_active && new Date(c.start_date) > new Date());
  const past = state.competitions.filter(c => !c.is_active || new Date(c.end_date) < new Date());

  const container = el('div', { class: 'flex flex-col gap-6 w-full' });

  // The "Competitions / Live progress on your active competitions." heading is gone for Office Staff and admins (per
  // Isaac, Dec 10); the page already says where you are. Door-to-door and technician roles keep it.
  const _ocRole = String((state.profile && state.profile.role) || ''), _ocHead = !((typeof isAdminRole === 'function' && isAdminRole(_ocRole)) || /^rep_(office|loyalty)/.test(_ocRole) || isOfficeOfficeRole(_ocRole));
  if (_ocHead) container.append(
    el('div', {},
      el('h1', { class: 'text-3xl font-bold' }, 'Competitions'),
      el('p', { class: 'text-muted- text-sm mt-1' }, 'Live progress on your active competitions.'),
    ),
  );

  // The Office Staff competition calendar (per Isaac, Dec 1): the year's set competitions, shown to office and loyalty
  // roles and to admins, above whatever is live in the rules engine.
  const _ocShow = (() => { const r = String((state.profile && state.profile.role) || ''); return (typeof isAdminRole === 'function' && isAdminRole(r)) || /^rep_(office|loyalty)/.test(r) || isOfficeOfficeRole(r); })();
  if (_ocShow) { try { container.append(officeCompsCalendar()); } catch (e) { console.warn('[competitions] office calendar', e); } }

  if (active.length === 0 && upcoming.length === 0) {
    if (_ocShow) return container;
    container.append(el('div', { class: 'card p-10 text-center' },
      el('div', { class: 'text-muted- text-sm mb-2' }, 'No competitions yet.'),
      isAdminRole(state.profile?.role) && el('button', {
        class: 'mt-2 px-2.5 py-1 rounded-xl font-semibold text-[11px]', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
        onclick: () => { state.view = 'admin'; history.replaceState(null, '', VIEW_TO_HASH['admin'] || '#admin'); mountApp(); },
      }, 'Create one \u2192'),
    ));
    return container;
  }

  active.forEach(c => container.append(competitionCard(c)));
  if (upcoming.length) {
    container.append(el('h2', { class: 'text-lg font-semibold mt-4' }, 'Upcoming'));
    upcoming.forEach(c => container.append(competitionCard(c, { compact: true })));
  }
  if (past.length) {
    container.append(el('h2', { class: 'text-lg font-semibold mt-4' }, 'Past'));
    past.slice(0, 5).forEach(c => container.append(competitionCard(c, { compact: true })));
  }
  return container;
}

function competitionCard(comp, { compact = false } = {}) {
  const rules = state.compRules.filter(r => r.competition_id === comp.id);
  const myProgress = state.compProgress.filter(p => p.competition_id === comp.id && p.rep_id === state.profile.id);
  const progressByRuleId = Object.fromEntries(myProgress.map(p => [p.rule_id, p]));

  // Bingo grid vs list
  const isBingo = comp.type === 'bingo';
  const gridRules = isBingo
    ? rules.filter(r => r.bingo_row != null && r.bingo_col != null).sort((a, b) => a.bingo_row - b.bingo_row || a.bingo_col - b.bingo_col)
    : rules;

  const cols = isBingo ? Math.max(...rules.map(r => r.bingo_col || 0), 0) + 1 : 0;

  const card = el('div', { class: 'card p-5 sm:p-6' },
    // Header
    el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
      el('div', {},
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted-' },
          comp.category.replace('_', ' ') + ' · ' + comp.type + ' · ' + fmt.dateShort(comp.start_date) + ' → ' + fmt.dateShort(comp.end_date)),
        el('h2', { class: 'text-2xl font-bold mt-1' }, comp.name),
        comp.description && el('p', { class: 'text-sm text-muted- mt-1 max-w-2xl' }, comp.description),
      ),
      el('div', { class: 'text-right shrink-0' },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted-' }, 'Prize'),
        el('div', { class: 'text-lg font-bold', style: { color: 'var(--accent)' } }, comp.prize_text || '—'),
      ),
    ),

    compact ? null :
    // Bingo card grid
    isBingo && gridRules.length > 0
      ? el('div', {
          class: 'grid gap-2',
          style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` },
        },
          gridRules.map(rule => {
            const p = progressByRuleId[rule.id];
            const met = p?.met || false;
            const cv = p ? Number(p.current_value) : 0;
            return el('div', {
              class: 'bingo-square',
              'data-met': met,
              title: `${rule.label} — current: ${cv}/${rule.threshold}`,
            },
              el('div', { class: 'font-semibold' }, rule.label),
              el('div', { class: 'text-[10px] text-muted- mt-1 tabular-nums' }, `${cv} / ${rule.threshold}`),
              el('div', { class: 'check mt-1' }, '✓'),
            );
          })
        )
      : !isBingo && rules.length > 0
        ? el('div', { class: 'flex flex-col gap-2' },
            rules.map(rule => {
              const p = progressByRuleId[rule.id];
              const met = p?.met || false;
              const cv = p ? Number(p.current_value) : 0;
              return el('div', {
                class: 'flex items-center justify-between p-3 rounded-lg border',
                style: met ? { borderColor: '#DF643A', background: 'rgba(223,100,58,.08)' } : { borderColor: 'var(--border)', background: 'var(--card-2)' },
              },
                el('div', {},
                  el('div', { class: 'text-sm font-medium' }, rule.label),
                  el('div', { class: 'text-xs text-muted-' }, `${metricLabel(rule.metric)} · ${rule.window}`),
                ),
                el('div', { class: 'text-right' },
                  el('div', { class: 'text-sm font-semibold tabular-nums', style: met ? { color: 'var(--accent)' } : {} }, `${cv} / ${rule.threshold}`),
                  met ? el('div', { class: 'text-[10px] uppercase tracking-widest', style: { color: 'var(--accent)' } }, 'Qualified') : null,
                ),
              );
            }))
        : el('div', { class: 'text-sm text-muted- italic' }, 'No rules defined for this competition yet.'),

    // Compact stats
    compact && el('div', { class: 'text-xs text-muted- mt-1' }, comp.prize_text || ''),
  );

  return card;
}

// ──────────────────────────────────────────────────────────────────────────
// VIEW: HISTORY
// ──────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// VIEW: CALENDAR — one bar per slot (hours of operation), many reps per bar
// ──────────────────────────────────────────────────────────────────────────
// Slots are now derived from actual shifts — admins build the schedule. Every
// shift on a given day with the same (slot_start, slot_end) renders together
// as one block. `slot_id` is the canonical "HH:MM-HH:MM" string.
// Shifts are scoped per-department (inside_sales | loyalty) via state.calendarDepartment.
const DEPARTMENTS = [
  { id: 'inside_sales', name: 'Inside Sales' },
  { id: 'loyalty',      name: 'Loyalty' },
];
function currentDepartment() { return state.calendarDepartment || 'inside_sales'; }
function shiftDept(s) { return s.department || 'inside_sales'; }
function deptShifts() {
  const d = currentDepartment();
  return state.shifts.filter(s => shiftDept(s) === d);
}
function slotIdFor(slotStart, slotEnd) { return slotStart + '-' + slotEnd; }
// On a company holiday the default is NO reps working — pre-existing /
// recurring shifts are suppressed; only shifts explicitly created on the
// holiday itself (holiday_ok) show (per Isaac: "if I manually want to add
// them back, I will").
function _shiftVisibleOn(iso) {
  const hol = companyHolidayFor(iso);
  return (s) => !hol || !!s.holiday_ok;
}
function shiftSlotsForDate(iso) {
  const groups = {};
  const vis = _shiftVisibleOn(iso);
  deptShifts().filter(s => s.date === iso && vis(s)).forEach(s => {
    const key = slotIdFor(s.slot_start, s.slot_end);
    if (!groups[key]) {
      groups[key] = {
        slot_id: key,
        slot_start: s.slot_start,
        slot_end: s.slot_end,
        label: `${fmtTime(s.slot_start)} – ${fmtTime(s.slot_end)}`,
      };
    }
  });
  return Object.values(groups).sort((a, b) => a.slot_start.localeCompare(b.slot_start));
}
function slotTemplate(iso, slotId) {
  const existing = shiftSlotsForDate(iso).find(s => s.slot_id === slotId);
  if (existing) return existing;
  // Synthesize from the slotId (covers the case where the last rep was just removed)
  const [start, end] = (slotId || '').split('-');
  if (!start || !end) return null;
  return { slot_id: slotId, slot_start: start, slot_end: end, label: `${fmtTime(start)} – ${fmtTime(end)}` };
}
function assignmentsForSlot(iso, slotId) {
  const vis = _shiftVisibleOn(iso);
  return deptShifts()
    .filter(s => s.date === iso && s.slot_id === slotId && vis(s))
    .sort((a, b) => a.start.localeCompare(b.start));
}

// Date helpers
function isoDate(d) { return d.toISOString().slice(0, 10); }
function startOfWeek(d) { const x = new Date(d); x.setHours(0,0,0,0); x.setDate(x.getDate() - x.getDay()); return x; }
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function shiftAnchor(anchor, view, dir) {
  const x = new Date(anchor);
  if (view === 'week') x.setDate(x.getDate() + 7 * dir);
  else x.setMonth(x.getMonth() + dir);
  return view === 'week' ? startOfWeek(x) : startOfMonth(x);
}
function calendarWindowLabel(anchor, view) {
  if (view === 'week') {
    const end = new Date(anchor); end.setDate(anchor.getDate() + 6);
    const fmtShort = fmt.dateMed;
    return `${fmtShort(anchor)} – ${fmtShort(end)}, ${end.getFullYear()}`;
  }
  return anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
function legendDot(color, label) {
  return el('div', { class: 'flex items-center gap-1.5' },
    el('span', { class: 'inline-block rounded-full', style: { width: '8px', height: '8px', background: color } }),
    el('span', {}, label),
  );
}
function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return m ? `${h12}:${String(m).padStart(2,'0')} ${ampm}` : `${h12} ${ampm}`;
}
function repInitials(rep) {
  return (rep?.full_name || '').split(/\s+/).filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';
}

// ── COMPANY HOLIDAYS (per Isaac) — New Year's, Memorial Day, July 4th,
// Labor Day, Thanksgiving, Black Friday, Christmas Eve, Christmas. Weekend
// holidays observe on the nearest weekday (Sat → Friday before, Sun →
// Monday after). Calendar marks these as Holiday and skips them when
// fanning out recurring shifts.
const _holidayCache = {};
function _companyHolidays(year) {
  if (_holidayCache[year]) return _holidayCache[year];
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const nthWeekday = (month, weekday, n) => {   // n-th <weekday> of month (0-based month)
    const d = new Date(year, month, 1);
    let count = 0;
    while (true) { if (d.getDay() === weekday) { count++; if (count === n) return d; } d.setDate(d.getDate() + 1); }
  };
  const lastWeekday = (month, weekday) => {
    const d = new Date(year, month + 1, 0);
    while (d.getDay() !== weekday) d.setDate(d.getDate() - 1);
    return d;
  };
  const observe = (d) => {   // Sat → Friday before · Sun → Monday after
    const o = new Date(d);
    if (o.getDay() === 6) o.setDate(o.getDate() - 1);
    else if (o.getDay() === 0) o.setDate(o.getDate() + 1);
    return o;
  };
  const thanksgiving = nthWeekday(10, 4, 4);   // 4th Thursday of November
  const blackFriday = new Date(thanksgiving); blackFriday.setDate(thanksgiving.getDate() + 1);
  const list = [
    ["New Year's Day", observe(new Date(year, 0, 1))],
    ['Memorial Day', lastWeekday(4, 1)],                    // last Monday of May
    ['Independence Day', observe(new Date(year, 6, 4))],
    ['Labor Day', nthWeekday(8, 1, 1)],                     // 1st Monday of September
    ['Thanksgiving', thanksgiving],
    ['Black Friday', blackFriday],
    ['Christmas Eve', observe(new Date(year, 11, 24))],
    ['Christmas Day', observe(new Date(year, 11, 25))],
  ];
  const map = {};
  // Christmas Eve/Day can observe onto the same weekday (e.g. 24th = Sat →
  // Fri 23rd while 25th = Sun → Mon 26th is fine; but 25th = Sat → Fri 24th
  // collides with Eve). Nudge a collision one weekday earlier.
  list.forEach(([name, d]) => {
    let k = iso(d);
    while (map[k]) { const nd = new Date(d); nd.setDate(nd.getDate() - (nd.getDay() === 1 ? 3 : 1)); d = nd; k = iso(d); }
    map[k] = name;
  });
  _holidayCache[year] = map;
  return map;
}
function companyHolidayFor(isoStr) {
  const y = Number(String(isoStr).slice(0, 4));
  if (!y) return null;
  // Jan 1 can observe into the prior year (Dec 31) — check neighbors too.
  return _companyHolidays(y)[isoStr] || _companyHolidays(y + 1)[isoStr] || null;
}

// The calendar is an Inside Sales scheduling tool — ACTIVE OFFICE STAFF
// only (per Isaac). D2D reps and technicians never appear on shifts.
// Who can build / edit the schedule and approve swaps: admins plus the
// office team leads (Inside Sales + Loyalty leads) — per Isaac, team
// leads get the calendar. Reps only request swaps on their own shifts.
function calendarCanManage(role) {
  return isAdminRole(role) || isOfficeLeadRole(role);
}
// A swap request that is still in flight: waiting on the other rep, or
// accepted by them and now waiting on a team lead / admin.
function swapOpen(r) { return r && (r.status === 'pending' || r.status === 'awaiting_lead'); }
// Calendar → Settings (per Isaac, Oct 13), shared through calendar_store:
//   roster[profileId] = { on: true|false, dept: 'inside_sales'|'loyalty' }  — who is on the calendar and where
//   templates = [{ id, name, start, end }]                                  — named shifts for the schedule builder
//   swapNeedsLead = true|false                                              — a lead signs off on accepted swaps
function calendarSettings() {
  const c = state.calendarSettings && typeof state.calendarSettings === 'object' ? state.calendarSettings : (state.calendarSettings = {});
  if (!c.roster || typeof c.roster !== 'object') c.roster = {};
  if (!Array.isArray(c.templates)) c.templates = [];
  if (typeof c.swapNeedsLead !== 'boolean') c.swapNeedsLead = true;
  return c;
}
function calendarRosterOf(p) { return (p && calendarSettings().roster[p.id]) || {}; }
function calendarEligibleProfiles(fallback) {
  const all = state.allProfiles.length ? state.allProfiles : [fallback].filter(Boolean);
  // Settings override the default (active office staff): "on" adds anyone active, "off" takes someone off.
  const staff = all.filter(p => { if (!p || p.is_active === false) return false; const ro = calendarRosterOf(p);
    if (ro.on === false) return false; if (ro.on === true) return true; return isSellerRole(p.role) && isOfficeStaffProfile(p); });
  return staff.length ? staff : all.filter(p => p && p.is_active !== false && calendarRosterOf(p).on !== false);
}
// ── AGENT LAYER — the calendar is built around individual agents now ─────
// Department is derived from the PROFILE (per Isaac: "based on user type"),
// not chosen per shift: Loyalty-typed reps file under Loyalty, every other
// office-staff profile under Inside Sales. The dropdown up top is a view
// scope, not a filing decision.
function calendarAgentDept(p) {
  const _ov = calendarRosterOf(p).dept; if (_ov === 'inside_sales' || _ov === 'loyalty') return _ov;   // Calendar → Settings override
  // Same loyalty rule everywhere (Pay, Scorecards, Calendar): CRM rep_type or the loyalty access roles.
  return (typeof scorecardDeptOf === 'function' ? scorecardDeptOf(p) : ((p && p.rep_type === 'loyalty_rep') ? 'loyalty' : 'inside_sales'));
}
function calendarDeptAgents() {
  return calendarEligibleProfiles(state.profile)
    .filter(p => calendarAgentDept(p) === currentDepartment())
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
}
// Stable per-agent color (Google-Calendar style). Hash on the profile id so
// an agent keeps their color across sessions and devices.
const CAL_AGENT_COLORS = ['#DF643A', '#5F6C5B', '#323230', '#A78256', '#9C3F1E', '#8E9C8A', '#FFB899', '#C9B98A', '#3F4A3C', '#E8A06B', '#7C857A', '#6B2A12'];
function calendarAgentColor(repId) {
  let h = 0; const s = String(repId || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return CAL_AGENT_COLORS[Math.abs(h) % CAL_AGENT_COLORS.length];
}
// Visibility: a focused agent shows alone; otherwise everyone not unchecked
// in the sidebar. Session-only on purpose - a hidden agent who stays hidden
// is how a shift gets missed.
function calendarAssignVisible(a) {
  // Someone taken off the calendar (Settings → Calendar → Remove) disappears from it entirely — past weeks too
  // (per Isaac, Oct 16). Their history stays in the store; it just isn't drawn.
  const _ro = a && calendarSettings().roster[a.rep_id];
  if (_ro && _ro.on === false) return false;
  if (state._calFocus) return a.rep_id === state._calFocus;
  return !(state._calAgentHidden instanceof Set && state._calAgentHidden.has(a.rep_id));
}
// Name lookup that cannot come back as the bare "Rep" filler: repById only
// carries CALENDAR-ELIGIBLE profiles, so an agent whose role shifted (or an
// admin who grabbed a shift) fell out of it and rendered as "Rep" with no
// times. Fall back to the full profile list before giving up.
function calendarRepShort(repId, repById) {
  const p = (repById && repById[repId]) || (state.allProfiles || []).find(x => x.id === repId);
  return (p && p.full_name ? p.full_name.split(' ')[0] : '') || '(removed)';
}
// A legacy or hand-synced shift row can be missing start/end/slot_id - the
// demo data never is, but the shared calendar_store has months of rows.
// Normalize before display so one malformed row cannot take down the tab.
function calShiftTimes(a) {
  const st = a.start || a.slot_start || '00:00';
  const en = a.end || a.slot_end || st;
  return { st, en, slotId: a.slot_id || slotIdFor(st, en) };
}
// Compact time for narrow month cells: "7AM", "6:30AM", "12PM".
function calShortTime(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h)) return String(hhmm || '');
  const ap = h < 12 ? 'AM' : 'PM';
  const hr = (h % 12) || 12;
  return hr + (m ? ':' + String(m).padStart(2, '0') : '') + ap;
}

// ── WEEKLY SCHEDULE BUILDER — one agent, one repeating week ──────────────
// Sets the agent's standing week (e.g. Mon-Fri 9-5) and materializes it as
// ordinary shift rows through the horizon - the SAME rows the grid, slot
// modal, swaps and holiday logic already speak, so nothing downstream
// changes. One-off edits stay exactly that: click a day on the grid.
// "HH:MM" (24h) ⇄ "9:00 AM". The parser takes what people type or paste: 9 · 9a · 9:30 · 930 · 9:30pm · 15:00 · 3 PM.
// Without AM/PM, 1–6 reads as PM (an office shift) and 7–11 as AM.
function calTimeLabel(hhmm) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '')); if (!m) return ''; let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + m[2] + ' ' + ap; }
function calParseTime(txt) {
  const t = String(txt || '').trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ''); if (!t) return null;
  const m = /^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/.exec(t); if (!m) return null;
  let h = +m[1], mi = m[2] ? +m[2] : 0; const ap = m[3] ? m[3][0] : null;
  if (mi > 59 || h > 23) return null;
  if (ap) { if (h < 1 || h > 12) return null; if (ap === 'p' && h !== 12) h += 12; if (ap === 'a' && h === 12) h = 0; }
  else if (h >= 1 && h <= 6) h += 12;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}
function openAgentScheduleModal(rep) {
  if (!calendarCanManage(state.profile?.role) || !rep) return;
  const dept = calendarAgentDept(rep);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  // Seed from the agent's shifts over the NEXT 7 days so editing an
  // existing schedule starts from what is already on the books.
  const _seed = {};
  {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const d = new Date(t0); d.setDate(t0.getDate() + i);
      const iso = isoDate(d);
      const row = (state.shifts || []).find(s => s.rep_id === rep.id && s.date === iso && shiftDept(s) === dept);
      if (row) { const { st, en } = calShiftTimes(row); _seed[d.getDay()] = { start: st, end: en }; }
    }
  }
  const days = dayNames.map((name, dow) => ({
    dow, name,
    on: !!_seed[dow],
    start: (_seed[dow] && _seed[dow].start) || '09:00',
    end: (_seed[dow] && _seed[dow].end) || '17:00',
  }));
  let horizonWeeks = 12;

  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const card = el('div', { class: 'card w-full max-w-md my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(card);

  const body = el('div', { class: 'flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-2' });
  // Live weekly-hours readout - recomputed on every checkbox/time change so
  // the admin sees the load they are building before they save it.
  const fmtHrs = (h) => (h % 1 ? h.toFixed(1) : String(h)) + 'h';
  const hoursEl = el('span', { class: 'font-display text-lg tabular-nums' });
  const updHours = () => {
    const total = days.reduce((t, d) => {
      if (!d.on || !d.start || !d.end || d.start >= d.end) return t;
      return t + (_toMin(d.end) - _toMin(d.start)) / 60;
    }, 0);
    hoursEl.textContent = fmtHrs(Math.round(total * 10) / 10);
    hoursEl.style.color = total > 0 ? 'var(--text)' : 'var(--text-subtle)';
  };
  // Typed times (per Isaac, Oct 13): plain text boxes instead of the browser's time wheel (which had no Done
  // button), so a time can be typed or pasted — "9", "9:30a", "3pm", "15:00" all work — with a dropdown of
  // half-hour times to pick from. ⧉ copies a day's times to every other ticked day.
  const dl = el('datalist', { id: 'cal-time-opts' }, ...[...Array(48)].map((_, i) => el('option', { value: calTimeLabel(String(Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00')) })));
  const timeIn = (v) => el('input', { type: 'text', list: 'cal-time-opts', value: calTimeLabel(v), placeholder: '9:00 AM', autocomplete: 'off', spellcheck: 'false',
    class: 'rounded-lg border px-2 py-1 text-xs tabular-nums', style: { borderColor: 'var(--border-2)', width: '96px' } });
  const rowEls = days.map(d => {
    const cb = el('input', { type: 'checkbox', style: { cursor: 'pointer' } }); cb.checked = d.on;
    const st = timeIn(d.start), en = timeIn(d.end);
    d._st = st; d._en = en;
    const read = (inp, key) => { const v = calParseTime(inp.value); if (v) { d[key] = v; inp.value = calTimeLabel(v); inp.style.borderColor = 'var(--border-2)'; } else if (inp.value.trim()) inp.style.borderColor = '#DC2626'; else inp.value = calTimeLabel(d[key]); };
    const sync = () => { d.on = cb.checked; read(st, 'start'); read(en, 'end'); st.disabled = en.disabled = !d.on; st.style.opacity = en.style.opacity = d.on ? '1' : '.4'; updHours(); };
    cb.onchange = sync; st.onchange = sync; en.onchange = sync; st.onblur = sync; en.onblur = sync;
    const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
    st.onkeydown = onEnter; en.onkeydown = onEnter;
    const copy = el('button', { class: 'rounded-md border px-1.5 py-0.5 text-[11px]', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, title: 'Copy these times to every other ticked day',
      onclick: () => { sync(); days.forEach(o => { if (o === d || !o.on) return; o.start = d.start; o.end = d.end; if (o._st) o._st.value = calTimeLabel(d.start); if (o._en) o._en.value = calTimeLabel(d.end); }); updHours(); toast('Copied ' + calTimeLabel(d.start) + ' – ' + calTimeLabel(d.end) + ' to the ticked days', 'success'); } }, '⧉');
    setTimeout(sync, 0);
    return el('div', { class: 'flex items-center gap-2' },
      el('label', { class: 'flex items-center gap-2 text-sm font-medium cursor-pointer', style: { width: '120px' } }, cb, d.name),
      st, el('span', { class: 'text-xs text-muted-' }, '→'), en, copy);
  });
  rowEls.unshift(dl);
  const _tpls = [];   // "Use shift" template buttons retired with the Shift templates section (per Isaac, Dec 15 2026)
  const tplRow = _tpls.length ? el('div', { class: 'flex items-center gap-1.5 flex-wrap mb-1' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-muted)' } }, 'Use shift'),
    ..._tpls.map(t => el('button', { class: 'rounded-lg border px-2 py-0.5 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, title: 'Set every ticked day to ' + fmtTime(t.start) + ' – ' + fmtTime(t.end),
      onclick: () => { days.forEach(d => { if (!d.on) return; d.start = t.start; d.end = t.end; if (d._st) d._st.value = calTimeLabel(t.start); if (d._en) d._en.value = calTimeLabel(t.end); }); updHours(); } }, t.name || (fmtTime(t.start) + '–' + fmtTime(t.end))))) : null;
  body.append(...(tplRow ? [tplRow] : []), ...rowEls,
    el('div', { class: 'flex items-center justify-between gap-2 mt-2 px-1 py-2 rounded-lg', style: { background: 'var(--card-2)' } },
      el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-bold', style: { paddingLeft: '4px' } }, 'Hours / week'),
      hoursEl),
    el('div', { class: 'flex items-center gap-2 mt-1' },
      el('span', { class: 'text-xs font-bold uppercase tracking-wider text-muted-' }, 'Build ahead'),
      el('select', {
        class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer', style: { borderColor: 'var(--border-2)' },
        onchange: (e) => { horizonWeeks = Number(e.target.value) || 12; },
      }, ...[[4, '4 weeks'], [8, '8 weeks'], [12, '12 weeks'], [26, '26 weeks'], [52, '52 weeks']].map(([v, l]) => el('option', { value: String(v), selected: v === 12 }, l)))),
    el('div', { class: 'text-[11px] text-muted-' },
      'Saving writes these as normal shifts from today through the horizon (company holidays skipped, days already scheduled left alone). Adjust single days straight on the calendar afterward.'));

  const footer = el('div', { class: 'px-5 py-4 border-t flex items-center justify-between gap-2 flex-wrap', style: { borderColor: 'var(--border)' } },
    el('button', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95',
      style: { borderColor: '#DC2626', color: '#DC2626' },
      title: 'Delete every one of this agent’s shifts from today forward (past shifts are kept). One-offs included.',
      onclick: () => {
        const t0 = isoDate(new Date());
        const mine = (state.shifts || []).filter(s => s.rep_id === rep.id && shiftDept(s) === dept && s.date >= t0);
        if (!mine.length) { toast('No upcoming shifts to clear', 'info'); return; }
        if (!confirm('Delete all ' + mine.length + ' upcoming shift' + (mine.length === 1 ? '' : 's') + ' for ' + rep.full_name + '? Past shifts are kept.')) return;
        const ids = new Set(mine.map(s => s.id));
        state.shifts = state.shifts.filter(s => !ids.has(s.id));
        saveDemoData();
        toast('Cleared ' + ids.size + ' upcoming shift' + (ids.size === 1 ? '' : 's'), 'success');
        overlay.remove(); mountApp();
      },
    }, 'Clear upcoming'),
    el('div', { class: 'flex items-center gap-2' },
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => overlay.remove() }, 'Cancel'),
      el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
        style: { background: 'var(--accent)', color: 'var(--accent-text)' },
        onclick: () => {
          const active = days.filter(d => d.on && d.start && d.end && d.start < d.end);
          if (!active.length) { toast('Turn on at least one day (with start before end)', 'warn'); return; }
          const byDow = Object.fromEntries(active.map(d => [d.dow, d]));
          const t0 = new Date(); t0.setHours(0, 0, 0, 0);
          let added = 0;
          for (let i = 0; i < horizonWeeks * 7; i++) {
            const d = new Date(t0); d.setDate(t0.getDate() + i);
            const tpl = byDow[d.getDay()];
            if (!tpl) continue;
            const iso = isoDate(d);
            if (companyHolidayFor(iso)) continue;                               // company holiday - day off
            const slotId = slotIdFor(tpl.start, tpl.end);
            // A day that already has ANY shift for this agent in this dept is
            // left alone - a one-off edit an admin made must survive a
            // template re-save.
            if (state.shifts.some(s => s.rep_id === rep.id && s.date === iso && shiftDept(s) === dept)) continue;
            state.shifts.push({
              id: 'shift-' + iso + '-' + slotId + '-' + rep.id + '-' + Date.now() + '-' + added,
              date: iso, slot_id: slotId, slot_start: tpl.start, slot_end: tpl.end,
              rep_id: rep.id, start: tpl.start, end: tpl.end,
              note: '', recurring: true, holiday_ok: false,
              department: dept,
            });
            added++;
          }
          saveDemoData();
          toast(added ? ('Scheduled ' + added + ' shift' + (added === 1 ? '' : 's') + ' for ' + (rep.full_name || 'agent')) : 'Nothing to add - those days are already scheduled', added ? 'success' : 'info');
          overlay.remove(); mountApp();
        },
      }, 'Save schedule')));

  card.append(
    el('div', { class: 'px-5 py-4 border-b flex items-center justify-between', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex items-center gap-2' },
        el('span', { style: { width: '10px', height: '10px', borderRadius: 'var(--r-ctl)', background: calendarAgentColor(rep.id), display: 'inline-block' } }),
        el('div', {},
          el('h2', { class: 'text-base font-bold leading-none' }, rep.full_name || 'Agent'),
          el('div', { class: 'text-[10px] text-muted- mt-1 uppercase tracking-wider font-semibold' }, (DEPARTMENTS.find(x => x.id === dept) || {}).name || dept))),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×')),
    body, footer);
  document.body.append(overlay);
}

// ── AGENT SIDEBAR — the Google-Calendar "calendars" list ─────────────────
function calendarAgentSidebar(meId, isAdmin, anchor) {
  const agents = calendarDeptAgents();
  const focus = state._calFocus;
  // Hours each agent works in the VISIBLE window (the week or month on
  // screen), holiday-suppressed like the grid, so the number beside a name
  // always matches the blocks you can see.
  const view = state.calendarView === 'month' ? 'month' : 'week';
  const a0 = view === 'week' ? startOfWeek(anchor || new Date()) : startOfMonth(anchor || new Date());
  const a1 = new Date(a0);
  if (view === 'week') a1.setDate(a0.getDate() + 7); else a1.setMonth(a0.getMonth() + 1);
  const isoA = isoDate(a0), isoB = isoDate(a1);
  const dept = currentDepartment();
  const hoursFor = (repId) => (state.shifts || []).reduce((t, sh) => {
    if (!sh || sh.rep_id !== repId || shiftDept(sh) !== dept) return t;
    if (!sh.date || sh.date < isoA || sh.date >= isoB) return t;
    if (!_shiftVisibleOn(sh.date)(sh)) return t;
    const { st, en } = calShiftTimes(sh);
    const mins = _toMin(en) - _toMin(st);
    return t + (Number.isFinite(mins) ? Math.max(0, mins) / 60 : 0);
  }, 0);
  const fmtHrs = (h) => { const r = Math.round(h * 10) / 10; return (r % 1 ? r.toFixed(1) : String(r)) + 'h'; };
  return el('div', { class: 'cal-sidebar card p-3 flex flex-col gap-1 shrink-0', style: { width: '210px', maxHeight: '70vh', overflowY: 'auto' } },
    el('div', { class: 'cal-sidebar-head flex items-center justify-between px-1 pb-1' },
      el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-bold' }, 'Agents'),
      focus ? el('button', {
        class: 'text-[10px] font-bold', style: { color: 'var(--accent)', background: 'transparent' },
        onclick: () => { state._calFocus = null; mountApp(); },
      }, 'Show all') : null),
    agents.length === 0
      ? el('div', { class: 'text-[11px] text-muted- px-1 py-2' }, 'No agents of this type yet - agents file here by their user type (Loyalty reps under Loyalty, other office staff under Inside Sales).')
      : el('div', { class: 'cal-agent-list flex flex-col' }, ...agents.map(p => {
          const c = calendarAgentColor(p.id);
          const hidden = state._calAgentHidden.has(p.id);
          const isFocus = focus === p.id;
          const cb = el('input', { type: 'checkbox', style: { cursor: 'pointer', accentColor: c, flexShrink: '0' } });
          cb.checked = !hidden;
          cb.onclick = (e) => { e.stopPropagation(); };
          cb.onchange = () => { if (cb.checked) state._calAgentHidden.delete(p.id); else state._calAgentHidden.add(p.id); mountApp(); };
          return el('div', {
            class: 'cal-agent-row flex items-center gap-2 px-1.5 py-1.5 rounded-lg cursor-pointer transition',
            style: isFocus ? { background: 'var(--card-2)', '--agent-color': c } : { '--agent-color': c },
            title: isFocus ? 'Showing only ' + (p.full_name || 'this agent') + ' - click to show everyone' : 'Click to view only ' + (p.full_name || 'this agent'),
            onclick: () => { state._calFocus = isFocus ? null : p.id; mountApp(); },
          },
            cb,
            el('span', { style: { width: '9px', height: '9px', borderRadius: 'var(--r-ctl)', background: c, display: 'inline-block', flexShrink: '0' } }),
            el('span', { class: 'text-xs font-medium truncate flex-1 min-w-0' + (p.id === meId ? ' font-bold' : '') }, (p.full_name || '(no name)') + (p.id === meId ? ' · you' : '')),
            (() => {
              const h = hoursFor(p.id);
              return el('span', {
                class: 'cal-agent-hours text-[10px] tabular-nums shrink-0' + (h > 0 ? ' font-semibold' : ''),
                style: { color: h > 0 ? 'var(--text-muted)' : 'var(--text-subtle)' },
                title: (h > 0 ? fmtHrs(h) : 'No hours') + ' scheduled this ' + view,
              }, h > 0 ? fmtHrs(h) : '—');
            })(),
            isAdmin ? el('button', {
              class: 'cal-agent-edit text-[11px] shrink-0 rounded px-1 transition hover:brightness-95',
              style: { background: 'transparent', color: 'var(--text-muted)' },
              title: 'Build ' + (p.full_name || 'this agent') + '’s weekly schedule',
              onclick: (e) => { e.stopPropagation(); openAgentScheduleModal(p); },
            }, '✎') : null);
        })));
}


// ────────────────────────────────────────────────────────────────────────
// OFFICE STAFF COMPETITION CALENDAR (per Isaac, Dec 1 2026)
// The set competitions Inside Sales and Loyalty run every year, from the "Inside Sales Competitions" and "Loyalty
// Competitions" sheets as corrected that day, in the sheets' own colours. This is the calendar, the rules and the
// prizes; nothing here is scored yet (RIDDTOPIA's bingo squares are ticked by hand, per Isaac). Rules:
//   · every competition starts the first Monday of its month;
//   · RIDDMANIA is Jun–Jul for Inside Sales and Jul–Aug for Loyalty, with a seed round the week before it starts and
//     a bracket sized to the active reps in the app (next power of two, byes to the top seeds);
//   · prizes are RIDDCOIN at 1,000 RC = $1; the annual prize is a $300 a month stipend paid over the following year.
// The Media Plan projects incentives from the same schedule (MKP_COMPS in marketing-plan.js) — keep the two in step.
// ────────────────────────────────────────────────────────────────────────
const OFFICE_BINGO = {
  is: [['5 Accounts Sold In A Day', '1 Inbound Resign Sold', '2 RIDD Packages Sold On The Week', '1 Sentricon Sold', '$3500 Revenue Sold In A Day', '4 Multi-Years Sold In A Day', '1 PCI Initial > $189', '20 Subscriptions Sold On The Week', '2 One Time Services Sold on the Week', '2 Follow Up Sales Closed On The Week', '1 Pest 6 Sold', '1 Contract > $1200', 'FREE', 'ACV > $850 On The Week', 'Close % > 30% On The Week', '30 Accounts Sold On The Week', '3 One-Time Services Sold On The Week', '1 German Roach Initial > $369', '2 Rodent Accounts Sold On the Week', '2 Paid in Fulls On The Week', '$15,000 Revenue Sold On The Week', 'Avg Initial > $149 On The Week', '1 Contract > $1000', '2 Office/D2D Upsells On The Week', '3 Inbound Resigns On The Week'],
       ['5 Accounts Sold In A Day', '4 Multi-Years Sold In A Day', '1 Pest 6 Sold', '30 Accounts Sold On The Week', '$15,000 Revenue Sold On The Week', '2 RIDD Packages Sold On The Week', '20 Subscriptions Sold On The Week', 'Avg Initial > $149 On The Week', '1 German Roach Initial > $369', '1 Contract > $1000', '1 Inbound Resign Sold', '1 PCI Initial > $189', 'FREE', '1 Contract > $1200', '3 One-Time Services Sold On The Week', '2 Follow Up Sales Closed On The Week', '2 Rodent Accounts Sold On the Week', '$3500 Revenue Sold In A Day', '2 One Time Services Sold on the Week', '2 Paid in Fulls On The Week', '2 Office/D2D Upsells On The Week', '3 Inbound Resigns On The Week', 'ACV > $850 On The Week', 'Close % > 30% On The Week', '1 Sentricon Sold']],
  loy: [['3 Out of Contract Saves In A Day', 'Save 1 Moved Account In A Day', '> 40% OOC Save % On The Week', '> 5 Loyalty Resigns on the week', 'Avg ARR Change < $200 On The Week', 'Save 3 Finances Cancellations In A Day', '> 60% Save % On The Week', 'All Saveable Accounts Are Also Payable', '> 70% True Save % on the Week', '> $20,000 Saved ARR On The Week', '20 In Contract Saves On The Week', '2 Loyalty Resigns In A day', 'FREE', '1 Loyalty Resign > $550 ACV', '$1,000 in Loyalty Resigns in a day', '> 20 Loyalty Calls In A Day', '12 Out of Contract Saves On The Week', 'Save 1 Sales Rep Error In a Day', '$3,500 saved ARR in a day', '1 Inside Sale Sold On The Week', '1 Office Upsell On The Week', '< 3% of Avg Allowance Given On The Week', '5 In Contract Saves In A day', '$2,000 in Loyalty Resigns on the week', '$2,000 Loyalty Resign Revenue On The Week'],
        ['Save 1 Sales Rep Error In a Day', '5 In Contract Saves In A day', '> 5 Loyalty Resigns on the week', 'Save 1 Moved Account In A Day', '3 Out of Contract Saves In A Day', '12 Out of Contract Saves On The Week', '> 40% OOC Save % On The Week', '1 Office Upsell On The Week', 'Save 3 Finances Cancellations In A Day', '> 70% True Save % on the Week', 'All Saveable Accounts Are Also Payable', '> 60% Save % On The Week', 'FREE', '< 3% of Avg Allowance Given On The Week', '1 Loyalty Resign > $550 ACV', '2 Loyalty Resigns In A day', '20 In Contract Saves On The Week', '$2,000 in Loyalty Resigns on the week', '$2,000 Loyalty Resign Revenue On The Week', '$3,500 saved ARR in a day', '> 20 Loyalty Calls In A Day', 'Avg ARR Change < $200 On The Week', '$1,000 in Loyalty Resigns in a day', '1 Inside Sale Sold On The Week', '> $20,000 Saved ARR On The Week']],
};
// Wording (per Isaac, Dec 10: "can you clean up the description where you can?"): blurbs are one short line, and three
// kinds of rule lines came off the cards because the page already says them: the trailing week (every competition now
// shows TRAILING WEEK and its final date), RIDDMANIA's seed round and bracket size (both printed on its card), and
// lines that only restated the blurb. No scoring rule, limit or prize was changed or removed.
// Colours (per Isaac, Dec 10: "can you think of a better color palette for these competitions?"). They were the
// sheets' own (Dec 1): a grey-brown, two near-identical ambers and a pink too dark for the black lettering on it.
// Now one hue each, walked round the colour wheel in calendar order so neighbours never look alike, all at a similar
// strength so the black lettering reads the same on every card:
//   RIDDTOPIA violet · RIDD MADNESS blue · LAS RIDDAS teal · RIDDMANIA coral · RIDDTOBER FEST orange · RIDDMAS green
//   · Golden Phone gold · Loyalty Royalty pink.
const OFFICE_COMPS = [
  { k: 'riddtopia', n: 'RIDDTOPIA', color: '#8B5E3C', mo: { is: 0, loy: 0 }, weeks: 2,
    // A team unlock from January 2027 (per Isaac, Dec 9 2026: "i like team unlock lets keep the name RIDDTOPIA and the team is
    // working towards utopia ... Saved % is what we should do for loyalty and then new revenue for inside sales to kick
    // off the new year"). The bingo cards are retired (OFFICE_BINGO is kept for the record, no longer drawn). The tiers
    // and what each pays are riddtopiaTiers(); the prize lines on the card are written from them.
    blurb: 'The whole team works toward Utopia. Every tier the team unlocks pays everyone on it.',
    rules: { both: ['Everyone active on the team is paid the same for each tier the team unlocks.'], is: ['Inside Sales: the team\u2019s close rate over the two weeks: sold \u00f7 qualified leads.'], loy: ['Loyalty: the team\u2019s save % over the two weeks: saves \u00f7 (saves + cancels).'] },
    prizes: [], max: 300 },
  { k: 'madness', n: 'RIDD MADNESS', color: '#1D5FB8', mo: { is: 2, loy: 2 }, weeks: 5,
    blurb: 'Five weeks, in teams of two picked on year-to-date performance.',
    rules: { both: ['Teams may change with hire timing.'], is: ['Scored on new revenue and close %.'], loy: ['Scored on saved ARR, save % and renewal revenue.'] },
    prizes: [['1st place team', '300,000 RC each'], ['2nd place team', '150,000 RC each']], max: 300, pool: 900 },
  { k: 'lasriddas', n: 'LAS RIDDAS', color: '#B3202A', mo: { is: 4, loy: 4 }, weeks: 2,
    blurb: 'You start with 40,000 RC. Keep it, or bet it on yourself each week.',
    rules: { both: ['Miss the metric and you keep what you wagered. Hit it and the multiplier applies.'],
      is: ['ACV > $850 on the week: 2x', '> $25,000 new revenue sold on the week: 4x', '> 60% close % on the week: 3x', '> 10 outbound renewals on the week: 2x', '> 3 Sentricon + Pest bundles on new customer accounts: 3x'],
      loy: ['> 60% save % on the week: 2x', '> 75% in-contract save % on the week: 3x', '> 30% out-of-contract save % on the week: 2x', '> 10 outbound renewals on the week: 2x', '> 6 loyalty renewals on the week: 4x', '> $50,000 saved ARR on the week: 2x', 'Upsell a Sentricon on a retention call: 4x'] },
    prizes: [['Starting stake', '40,000 RC']], max: 640 },
  { k: 'riddmania', n: 'RIDDMANIA', color: '#566579', colorLoy: '#566579', mo: { is: 5, loy: 6 }, months: 2, bracket: true,
    blurb: 'Two-month bracket.',
    rules: { both: [],
      is: ['Only new revenue counts.', 'Every account is audited and must be payable and above Inside Sales limits.'],
      loy: ['Highest save % moves on.', 'Every account is audited and must be within the save limit, not just payable.'] },
    prizes: { is: [['Winner', 'Company trip']], loy: [['Winner', 'Weekend getaway']] }, max: { is: 2200, loy: 1500 } },
  { k: 'riddtober', n: 'RIDDTOBER FEST', color: '#C47A14', mo: { is: 9, loy: 9 }, weeks: 4,
    blurb: 'Top rep each week, for four weeks.',
    rules: { both: [], is: ['New revenue counts.'], loy: ['Highest save % each week.'] },
    prizes: [['1st place', '200,000 RC'], ['2nd place', '100,000 RC'], ['3rd place', '50,000 RC']], prizeNote: 'per week', max: 800, pool: 1400 },
  { k: 'riddmas', n: 'RIDDMAS', color: '#1E6B45', mo: { is: 11, loy: 11 }, days: 10,
    blurb: 'A new target every working day for ten days.',
    rules: { both: [],   // "Send the accounts and dates..." came off Inside Sales (per Isaac, Dec 9: "we are automating this"); Loyalty keeps it until its days are read automatically
      is: ['Day 1 · 5 sales on the day · 25,000 RC', 'Day 2 · Sell a Sentricon · 25,000 RC', 'Day 3 · 2 multi-year agreements · 25,000 RC', 'Day 4 · 1 new sale > $1,000 ACV · 25,000 RC', 'Day 5 · Sell a Pest or Rodent + Mosquito plan · 25,000 RC', 'Day 6 · 2 add-ons · 50,000 RC', 'Day 7 · 2 sales > $850 ACV · 50,000 RC', 'Day 8 · PCI initial > $179 · 50,000 RC', 'Day 9 · 5 sales on the day · 50,000 RC', 'Day 10 · $4,000 in total revenue · 50,000 RC'],
      loy: ['Day 1 · Save % > 60% · 25,000 RC', 'Day 2 · 6 in-contract saves · 25,000 RC', 'Day 3 · 1 loyalty renewal · 25,000 RC', 'Day 4 · 1 upsell / new sale · 25,000 RC', 'Day 5 · 3 outbound renewals · 25,000 RC', 'Day 6 · Out-of-contract save % > 40% · 50,000 RC', 'Day 7 · > $4,000 saved ARR · 50,000 RC', 'Day 8 · > $2,000 in outbound renewal revenue · 50,000 RC', 'Day 9 · 4 out-of-contract saves · 50,000 RC', 'Day 10 · 1 upsell / new sale · 50,000 RC'] },   // "Send the accounts and dates" came off Loyalty too: its days are read automatically now (Dec 9)
    prizes: [['Days 1–5', '25,000 RC a day'], ['Days 6–10', '50,000 RC a day']], max: 375 },
];
const OFFICE_COMP_ANNUAL = {
  is: { n: 'GOLDEN PHONE', color: '#B8922E', top: '$300 a month', line: '$300 a month for 12 months', blurb: 'Every Inside Sales rep who reaches the revenue minimum for the year, on new revenue sold.', rules: ['Every Inside Sales rep who reaches $750,000 in new revenue for the year earns it.', '$300 a month car-payment stipend for the following 12 months, while employed by RIDD.', 'It has to be earned again each year.'] },
  loy: { n: 'LOYALTY ROYALTY', color: '#5B3F9E', top: '$300 a month', line: '$300 a month for 12 months', blurb: 'Every Loyalty rep who reaches the saved ARR minimum for the year, on annual recurring revenue saved.', rules: ['Every Loyalty rep who reaches $1,200,000 in saved ARR for the year earns it.', 'Counts loyalty resign revenue plus saved ARR (a saved customer pays an invoice after the cancel call).', '$300 a month car-payment stipend for the following 12 months, while employed by RIDD.', 'It has to be earned again each year.'] },
};
// ── Competition wording, typed in Settings (per Isaac, Dec 17 2026: "descriptions here should update as we change
// numbers in the settings ... maybe we have a spot in settings where we type out the descriptions") ─────────────────
// Each competition's one-line description, its rule lines and its prize lines (and the annual prizes' headline and
// prize line) can be typed in Settings → Competitions → Office Staff. What is typed is kept in
// state._compExtras.comp_text (synced for everyone) and laid over the built-in wording by compTextApply(), which every
// page that draws a competition calls first, so a card, the live card, the pace caption and the Settings tables all say
// the same thing. Blank / reset puts the built-in wording back. RIDDTOPIA and RIDDMAS keep their rules and prizes
// generated from their own editors (tiers, days); only their description line is typed. The "up to $X a rep" and pool
// totals are still worked out from the built-in prizes, and the scoring minimums are not changed by this wording.
// ── RIDDMANIA: who is competing (per Isaac, Dec 18 2026) ─────────────────────────────────────────────────────────────
// "Select the reps within each department that are competing. Based on the amount of reps competing, it's a bracket style
// competition so the bracket will change each year." The roster is chosen per year and department and kept in
// state._compExtras.riddmania_roster[year][dept] = [profile ids]. No roster saved for a year and department = every
// active rep in that department competes, as before. The bracket is the next power of two above the number competing.
const RIDDMANIA_ROLES = { is: ['rep_office', 'rep_office_lead'], loy: ['rep_loyalty', 'rep_loyalty_lead'] };
function riddmaniaActiveReps(dept) {
  return (state.allProfiles || []).filter(p => p && p.is_active !== false && RIDDMANIA_ROLES[dept === 'loy' ? 'loy' : 'is'].includes(String(p.role || '')))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
}
function riddmaniaRosterIds(dept, year) {
  const R = (state._compExtras && state._compExtras.riddmania_roster) || {}, y = R[String(year)] || {}, v = y[dept === 'loy' ? 'loy' : 'is'];
  return Array.isArray(v) ? v.map(String) : null;
}
function riddmaniaRoster(dept, year) {
  const ids = riddmaniaRosterIds(dept, year), all = riddmaniaActiveReps(dept);
  return ids ? all.filter(p => ids.includes(String(p.id))) : all;
}
function riddmaniaBracket(n) { if (!(n > 1)) return null; let size = 1; while (size < n) size *= 2; return { size, byes: size - n, rounds: Math.log2(size) }; }
function riddmaniaRosterEditor() {
  const NOWY = new Date().getFullYear(), years = []; for (let y = 2026; y <= NOWY + 2; y++) years.push(y);
  const Y = years.includes(Number(state._rmRosterYear)) ? Number(state._rmRosterYear) : (years.includes(NOWY + 1) && new Date().getMonth() >= 9 ? NOWY + 1 : NOWY);
  const dept = state._rmRosterDept === 'loy' ? 'loy' : 'is';
  const all = riddmaniaActiveReps(dept), saved = riddmaniaRosterIds(dept, Y), on = new Set(saved ? saved : all.map(p => String(p.id)));
  const set = (ids, why) => { state._compExtras = state._compExtras || {}; const R = state._compExtras.riddmania_roster = Object.assign({}, state._compExtras.riddmania_roster || {});
    R[String(Y)] = Object.assign({}, R[String(Y)] || {}, { [dept]: ids });
    if (typeof logActivity === 'function') logActivity('comp_change', { detail: 'RIDDMANIA ' + Y + ' ' + (dept === 'loy' ? 'Loyalty' : 'Inside Sales') + ' roster: ' + why });
    if (typeof saveDemoData === 'function') saveDemoData(); if (typeof saveIndicatorState === 'function') saveIndicatorState(); mountApp(); };
  const n = all.filter(p => on.has(String(p.id))).length, br = riddmaniaBracket(n);
  const pick = (opts, cur, fn) => el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([k, l]) => el('button', { type: 'button', class: 'px-3 py-1 text-[11px] font-bold whitespace-nowrap',
    style: cur === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => fn(k) }, l)));
  return el('div', { class: 'card p-4 flex flex-col gap-3', 'data-riddmania-roster': dept },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('div', { class: 'text-sm font-bold' }, 'RIDDMANIA \u00b7 who is competing'),
      pick([['is', 'Inside Sales'], ['loy', 'Loyalty']], dept, (k) => { state._rmRosterDept = k; mountApp(); }),
      el('select', { 'data-rmr-year': String(Y), 'aria-label': 'Year', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { minWidth: '84px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._rmRosterYear = Number(e.target.value); mountApp(); } },
        ...years.map(y => { const o = el('option', { value: String(y) }, String(y)); if (y === Y) o.selected = true; return o; })),
      el('span', { class: 'flex-1' }),
      el('button', { type: 'button', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => set(all.map(p => String(p.id)), 'everyone') }, 'Select all'),
      el('button', { type: 'button', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => set([], 'no one') }, 'Clear')),
    el('div', { class: 'text-[12px]' }, el('b', {}, n + ' competing'), br ? ' \u2192 a ' + br.size + '-rep bracket, ' + br.rounds + ' round' + (br.rounds === 1 ? '' : 's') + (br.byes ? ', ' + br.byes + ' bye' + (br.byes === 1 ? '' : 's') + ' for the top seed' + (br.byes === 1 ? '' : 's') : '') : ' (a bracket needs at least 2)'),
    all.length ? el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '6px 16px' } },
      ...all.map(p => el('label', { class: 'flex items-center gap-2 text-[12px] cursor-pointer', style: { minHeight: '28px' } },
        el('input', { type: 'checkbox', 'data-rmr-rep': String(p.id), checked: on.has(String(p.id)), onchange: (e) => { const next = new Set(on); if (e.target.checked) next.add(String(p.id)); else next.delete(String(p.id)); set(all.filter(x => next.has(String(x.id))).map(x => String(x.id)), (p.full_name || 'rep') + (e.target.checked ? ' in' : ' out')); } }), p.full_name || 'Rep'))) :
      el('div', { class: 'text-[12px] text-muted-' }, 'No active reps in this department.'));
}
const _OC_PRISTINE = JSON.stringify({ c: OFFICE_COMPS.map(c => ({ blurb: c.blurb, rules: c.rules, prizes: c.prizes })), a: OFFICE_COMP_ANNUAL });
const OC_TEXT_GENERATED = { riddtopia: true, riddmas: true };
function compTextApply(yr) {
  const AY = Number(yr) || Number(typeof state !== 'undefined' && state && state._ocYear) || new Date().getFullYear();   // the annual prize's wording is kept per year (per Isaac, Dec 18 2026: the 2027 prize line changes)
  let P; try { P = JSON.parse(_OC_PRISTINE); } catch (e) { return; }
  const T = (typeof state !== 'undefined' && state && state._compExtras && state._compExtras.comp_text) || {};
  const ok = (v) => typeof v === 'string' && v.trim();
  OFFICE_COMPS.forEach((c, i) => {
    const p = P.c[i]; c.blurb = p.blurb; c.rules = p.rules; c.prizes = p.prizes;
    const o = T[c.k]; if (!o) return;
    if (ok(o.blurb)) c.blurb = o.blurb.trim();
    if (OC_TEXT_GENERATED[c.k]) return;
    const rd = ['is', 'loy'].filter(d => o[d] && Array.isArray(o[d].rules));
    if (rd.length) { const both = c.rules.both || [], R = { both: [], is: [...both, ...(c.rules.is || [])], loy: [...both, ...(c.rules.loy || [])] };
      rd.forEach(d => { R[d] = o[d].rules.map(String).map(x => x.trim()).filter(Boolean); }); c.rules = R; }
    const pd = ['is', 'loy'].filter(d => o[d] && Array.isArray(o[d].prizes));
    if (pd.length) { const base = (d) => Array.isArray(c.prizes) ? c.prizes : ((c.prizes || {})[d] || []), Z = { is: base('is'), loy: base('loy') };
      pd.forEach(d => { Z[d] = o[d].prizes.filter(x => Array.isArray(x) && String(x[0] || '').trim()).map(x => [String(x[0]).trim(), String(x[1] || '').trim()]); }); c.prizes = Z; }
  });
  ['is', 'loy'].forEach(d => {
    const a = OFFICE_COMP_ANNUAL[d], p = P.a[d]; a.blurb = p.blurb; a.rules = p.rules; a.top = p.top; a.line = p.line;
    const o0 = (T.annual || {})[d], oy = ((T.annualY || {})[AY] || {})[d], o = (o0 || oy) ? Object.assign({}, o0 || {}, oy || {}) : null; if (!o) return;
    if (ok(o.blurb)) a.blurb = o.blurb.trim();
    if (Array.isArray(o.rules)) a.rules = o.rules.map(String).map(x => x.trim()).filter(Boolean);
    if (ok(o.top)) a.top = o.top.trim();
    if (ok(o.line)) a.line = o.line.trim();
  });
}
function compTextEditor(k) {
  const isAnn = k === 'annual';
  const NOWYA = new Date().getFullYear(), EY = Number(state._annEditYear) || Number(state._ocYear) || NOWYA, annYears = []; for (let y = 2026; y <= NOWYA + 2; y++) annYears.push(y);
  compTextApply(isAnn ? EY : undefined);
  const _unused = null, c = isAnn ? null : OFFICE_COMPS.find(x => x.k === k);
  if (!isAnn && !c) return null;
  const gen = !isAnn && !!OC_TEXT_GENERATED[k];
  const inS = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const root = () => { state._compExtras = state._compExtras || {}; const t = state._compExtras.comp_text = state._compExtras.comp_text || {}; if (isAnn) { t.annualY = t.annualY || {}; return t.annualY[EY] = t.annualY[EY] || {}; } return t[k] = t[k] || {}; };
  const push = (why) => { if (typeof logActivity === 'function') logActivity('comp_change', { detail: 'Competition wording: ' + k + ' ' + why }); if (typeof saveDemoData === 'function') saveDemoData(); if (typeof saveIndicatorState === 'function') saveIndicatorState(); mountApp(); };
  const put = (d, field, val) => { const r = root(); const tgt = d ? (r[d] = r[d] || {}) : r; tgt[field] = val; push(field); };
  const lines = (v) => String(v || '').split('\n').map(x => x.trim()).filter(Boolean);
  const area = (label, value, rows, onSave) => el('label', { class: 'flex flex-col gap-1' }, el('span', { class: 'text-[9px] uppercase tracking-wider font-semibold text-muted-' }, label),
    el('textarea', { rows: String(rows), class: 'rounded border px-2 py-1 text-[12px] w-full', style: inS, onchange: (e) => onSave(e.target.value) }, value));
  const edited = isAnn ? !!(state._compExtras && state._compExtras.comp_text && state._compExtras.comp_text.annualY && state._compExtras.comp_text.annualY[EY]) : !!(state._compExtras && state._compExtras.comp_text && state._compExtras.comp_text[k]);
  const dept = (d, title) => {
    if (isAnn) { const a = OFFICE_COMP_ANNUAL[d];
      return el('div', { class: 'flex flex-col gap-2' }, el('div', { class: 'text-xs font-bold' }, a.n),
        area('Description', a.blurb, 2, (v) => put(d, 'blurb', v)), area('Rules, one per line', a.rules.join('\n'), 4, (v) => put(d, 'rules', lines(v))),
        area('Headline on the card', a.top, 1, (v) => put(d, 'top', v)), area('Prize line', a.line, 1, (v) => put(d, 'line', v))); }
    const rl = [...(c.rules.both || []), ...(c.rules[d] || [])], pz = (Array.isArray(c.prizes) ? c.prizes : (c.prizes || {})[d] || []).map(x => x[0] + ' | ' + x[1]);
    return el('div', { class: 'flex flex-col gap-2' }, el('div', { class: 'text-xs font-bold' }, title),
      area('Rules, one per line', rl.join('\n'), Math.max(3, rl.length + 1), (v) => put(d, 'rules', lines(v))),
      area('Prizes, one per line as  Label | Prize', pz.join('\n'), Math.max(2, pz.length + 1), (v) => put(d, 'prizes', lines(v).map(x => { const i = x.indexOf('|'); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; }))));
  };
  return el('div', { class: 'card p-4 flex flex-col gap-3', 'data-comp-text-editor': k },
    el('div', { class: 'flex items-center gap-2 flex-wrap' }, el('div', { class: 'text-sm font-bold flex-1' }, 'Wording on the cards'),
      isAnn ? el('select', { 'data-ann-year': String(EY), 'aria-label': 'Year', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { minWidth: '84px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._annEditYear = Number(e.target.value); mountApp(); } },
        ...annYears.map(y => { const o = el('option', { value: String(y) }, String(y)); if (y === EY) o.selected = true; return o; })) : null,
      edited ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { if (!confirm(isAnn ? 'Put the ' + EY + ' wording back?' : 'Put the built-in wording back?')) return; if (isAnn) delete state._compExtras.comp_text.annualY[EY]; else delete state._compExtras.comp_text[k]; push('reset'); } }, 'Reset wording') : null),
    isAnn ? null : area('Description (both teams)', c.blurb, 2, (v) => put(null, 'blurb', v)),
    gen ? null : el('div', { class: 'grid gap-6', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' } }, ...(isAnn ? [dept('is'), dept('loy')] : [dept('is', 'Inside Sales'), dept('loy', 'Loyalty')])));
}
const OFFICE_COMP_TRAIL_DAYS = 7;   // the trailing week after a competition ends, for its accounts to be serviced
const officeCompIso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const officeCompDay = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(NaN); };
function officeCompFirstMonday(year, mo) { const d = new Date(year, mo, 1); d.setDate(1 + ((8 - d.getDay()) % 7)); return d; }
// Start, end and seed week for one competition in one department and year.
function officeCompDates(c, dept, year) {
  const start = officeCompFirstMonday(year, c.mo[dept]); let end;
  if (c.months) end = new Date(start.getFullYear(), start.getMonth() + c.months, 0);                       // through the last day of its second month
  else if (c.days) end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.ceil(c.days / 5) * 7 - 3);   // ten working days = two Mon–Fri weeks
  else end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + c.weeks * 7 - 1);
  const seed = c.bracket ? new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7) : null;
  return { start, end, seed };
}
// ── RIDDMAS, Inside Sales: who hit each day (per Isaac, Dec 9 2026) ──────────────────────────────────────────────
// "we need a way for RIDDMAS specifically to show what reps are actually hitting these metrics each day ... add a
// third table with the leaderboard for each day." Day 5 changed the same day: "sell a pest or rodent + Mosquito plan
// which would be a pest or rodent base with a mosquito ticket item add on."
// His standing rule: "everything is based on accounts that get serviced", with a trailing week to get them serviced.
// So a day is HIT once the sales that meet its target have been serviced, and PENDING while they are sold but not
// serviced yet. Sales are the rep's own, by the day they were created, initial pending or serviced, with cancelled /
// NSF / not payable / reschedule / rejected out (the TV board's pool).
// HOW EACH TARGET IS READ — Claude's reading of the card wording, flagged to Isaac, not confirmed by him:
//   1, 9  "5 sales on the day"          every sale: new, renewal, one-time, and upsells (add-on tickets) — Isaac, Dec 9
//   2     "Sell a Sentricon"            a sale whose service name has "Sentricon"
//   3     "2 multi-year agreements"     plans of 18 months or more
//   4     "1 new sale > $1,000 ACV"     a non-renewal sale with contract value over $1,000
//   5     pest or rodent + mosquito     a recurring plan named Pest or Rodent, with a Mosquito add-on (ticket item) on
//                                       the same customer dated the same day
//   6     "2 add-ons"                   two add-ons (ticket items) on the day (was "Sell a RIDD Package" until Dec 10 2026)
//   7     "2 sales > $850 ACV"          contract value over $850, any sale
//   8     "PCI initial > $179"          read as a pest initial: a non-renewal, non-one-time sale that is not one of the
//                                       high-ticket services left out of Avg Pest Initial, with an initial over $179
//   10    "$4,000 in total revenue"     contract value of every sale that day, renewals and add-ons included
// Loyalty's days run on saves, which this does not read yet, so Loyalty has no table.
// hit(s) = this sale counts toward the day's target. A money day adds up contract value instead of counting sales.
const RIDDMAS_IS_TARGETS = riddmasDayDefaults().map(riddmasBuildTarget);
// The days as data, so an admin can change them in Settings → Competitions (per Isaac, Dec 9: "under competition
// settings can i edit the day metrics? i need a way to change these if we need to update them"). The defaults are the
// card as it stood, read exactly as before. Whether renewals count is set per day (Isaac: "its day specific. some we
// include renewals, others we dont").
//   kind      what is counted                                        fields
//   sales     sales (over a contract value, when `over` is set)       need, over, renewals
//   service   sales whose service name contains `match`               need, match, renewals
//   multiyear plans of `months` months or more                        need, months, renewals
//   combo     a pest or rodent plan with a mosquito add-on same day   need
//   pest_initial  a pest initial over `over` (never a renewal)        need, over
//   revenue   contract value added up for the day (need = dollars)    need, renewals
//   addons    add-ons the rep is credited with that day                 need
function riddmasDayDefaults() { return [
  { label: '5 sales on the day', kind: 'sales', need: 5, renewals: true, rc: 25000 },
  { label: 'Sell a Sentricon', kind: 'service', match: 'Sentricon', need: 1, renewals: true, rc: 25000 },
  { label: '2 multi-year agreements', kind: 'multiyear', months: 18, need: 2, renewals: true, rc: 25000 },
  { label: '1 new sale > $1,000 ACV', kind: 'sales', over: 1000, need: 1, renewals: false, rc: 25000 },
  { label: 'Sell a Pest or Rodent + Mosquito plan', kind: 'combo', need: 1, renewals: true, rc: 25000 },
  { label: '2 add-ons', kind: 'addons', need: 2, renewals: true, rc: 50000 },   // was 'Sell a RIDD Package' (per Isaac, Dec 10 2026: "we need to change day 6, its essentially the same as day 5" → "you can do the 2 add ons for day 6")
  { label: '2 sales > $850 ACV', kind: 'sales', over: 850, need: 2, renewals: true, rc: 50000 },
  { label: 'PCI initial > $179', kind: 'pest_initial', over: 179, need: 1, renewals: false, rc: 50000 },
  { label: '5 sales on the day', kind: 'sales', need: 5, renewals: true, rc: 50000 },
  { label: '$4,000 in total revenue', kind: 'revenue', need: 4000, renewals: true, rc: 50000 },
]; }
const RIDDMAS_KINDS = [['sales', 'Sales'], ['service', 'Service sold'], ['multiyear', 'Multi-year plans'], ['combo', 'Pest or Rodent + Mosquito'], ['pest_initial', 'Pest initial over'], ['revenue', 'Revenue for the day'], ['addons', 'Add-ons sold']];
function riddmasBuildTarget(d) {
  d = d || {}; const num = (v, z) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : z; };
  const ren = (s) => d.renewals !== false || !s.ren, over = num(d.over, 0);
  const words = String(d.match || '').trim().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), re = words.length ? new RegExp(words.join('\\s*'), 'i') : null;
  const hit = d.kind === 'service' ? (s) => !!re && re.test(s.svc) && ren(s)
    : d.kind === 'multiyear' ? (s) => !s.ots && s.months >= num(d.months, 18) && ren(s)
    : d.kind === 'combo' ? (s) => !!s.combo && ren(s)
    : d.kind === 'pest_initial' ? (s) => !!s.pest && s.init > over
    : d.kind === 'revenue' ? (s) => ren(s)
    : d.kind === 'addons' ? (s) => !!s.addon   /* an add-on ticket credited to the rep (the portal's are already left out) */
    : (s) => ren(s) && (!over || s.rev > over);
  return { need: num(d.need, 1), money: d.kind === 'revenue', hit, label: String(d.label || ''), rc: num(d.rc, 0), kind: d.kind || 'sales' };
}
// The saved days (ten of them), or the defaults.
// Each year keeps its own ten days (per Isaac, Dec 14 2026: "in the settings, i want to be able to adjust metrics up or
// down OR edit so i can change them from year over year"). A year reads its own saved days; a year with none starts
// from the last year before it that has them, then the days saved before years existed (2026's), then the defaults.
// So changing next year's targets never rewrites a year that is finished.
function _riddmasYear(year) { const y = Number(year); return Number.isFinite(y) && y > 2000 ? y : new Date().getFullYear(); }
function _riddmasSaved(dept, year) {
  const X = (typeof state !== 'undefined' && state && state._compExtras) || null; if (!X) return null;
  const L = dept === 'loy', BY = X[L ? 'riddmas_days_loy_y' : 'riddmas_days_y'] || {}, y = _riddmasYear(year);
  if (Array.isArray(BY[y])) return BY[y];
  const prev = Object.keys(BY).map(Number).filter(k => k < y && Array.isArray(BY[k])).sort((a, b) => b - a)[0];
  if (prev) return BY[prev];
  const legacy = X[L ? 'riddmas_days_loy' : 'riddmas_days']; return Array.isArray(legacy) ? legacy : null;
}
function riddmasDayConfig(year) { const x = _riddmasSaved('is', year), def = riddmasDayDefaults();
  return Array.isArray(x) && x.length === def.length ? x.map((d, i) => Object.assign({}, def[i], d || {})) : def; }
function riddmasTargets(year) { const x = _riddmasSaved('is', year); return Array.isArray(x) ? riddmasDayConfig(year).map(riddmasBuildTarget) : RIDDMAS_IS_TARGETS; }
function riddmasRuleLines(year) { return riddmasTargets(year).map((T, i) => 'Day ' + (i + 1) + ' · ' + (T.label || riddmasDayDefaults()[i].label) + ' · ' + Math.round(T.rc).toLocaleString('en-US') + ' RC'); }
// A day's target stays hidden until that day (per Isaac, Dec 14 2026: "We want to hide the next days metric until the
// day of, just so reps dont sand bag to hit a day"). How many of the ten days this viewer may see: all ten for an
// admin; for everyone else the days that have started, on their own ten days when their schedule differs.
function riddmasShownDays(dept, year, now) {
  const me = (typeof state !== 'undefined' && state && state.profile) || null;
  if (me && typeof isAdminRole === 'function' && isAdminRole(String(me.role || ''))) return 10;
  const c = OFFICE_COMPS.find(x => x.k === 'riddmas'); if (!c) return 10;
  const D = officeCompDates(c, dept === 'loy' ? 'loy' : 'is', _riddmasYear(year)), today = officeCompIso(now || new Date());
  let days = riddmasDays(D.start); try { if (me && me.id && typeof riddmasDaysFor === 'function') days = riddmasDaysFor(me.id, D.start) || days; } catch (e) { /* the shared ten days */ }
  return days.filter(d => d <= today).length;
}
const RIDDMAS_HIDDEN = 'Revealed on the day';
function riddmasMaskLines(lines, dept, year, now) { const n = riddmasShownDays(dept, year, now);
  return lines.map((t, i) => i < n ? t : String(t).replace(/^(Day \d+ · ).* · ([\d,]+ RC)$/, '$1' + RIDDMAS_HIDDEN + ' · $2')); }
// The short name over a day's column, from the day as it is set (it was a fixed list, so an edited day kept its old name).
function riddmasShortOf(d) { d = d || {}; const n = Number(d.need) || 1, o = Number(d.over) || 0, k$ = (v) => v >= 1000 ? '$' + (Math.round(v / 100) / 10) + 'k' : '$' + v;
  return d.kind === 'service' ? (n > 1 ? n + ' ' : '') + (String(d.match || '').trim() || 'Service') : d.kind === 'multiyear' ? n + ' multi-year' : d.kind === 'combo' ? 'Pest/Rodent + Mosq.'
    : d.kind === 'pest_initial' ? 'PCI over $' + o : d.kind === 'revenue' ? k$(n) + ' revenue' : d.kind === 'addons' ? n + ' add-on' + (n === 1 ? '' : 's')
    : o ? (n > 1 ? n + ' over ' + k$(o) : k$(o) + ' ACV') : n + ' sale' + (n === 1 ? '' : 's'); }
// What a day's sales add up to: the sales that count, or on a money day their contract value. An upsell (an add-on
// ticket) IS a sale (per Isaac, Dec 9: "Upsells count too for a sale" — Jason Borup's upsell on #158225 read 0/5), so
// it counts on any day whose target it meets.
function riddmasValue(T, all) { const xs = all.filter(s => T.hit(s)); return T.money ? xs.reduce((t, s) => t + s.rev, 0) : xs.length; }
// The ten working days of the competition: Monday to Friday, two weeks, from its start.
function riddmasDays(start) { const out = []; for (const k of [0, 1, 2, 3, 4, 7, 8, 9, 10, 11]) out.push(officeCompIso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + k))); return out; }
// A rep on a different schedule gets their own ten days (per Isaac, Dec 10 2026: "mckay hansen works saturdays and
// sundays instead of monday through friday ... Everyone deserves a shot even if their calendars and schedules are
// different", then "can you just use the calendar to decide their days based on their schedule?"). When the Calendar
// has a rep on a Saturday or Sunday inside the competition's two weeks (its Monday through the second Sunday), that
// rep's Day N is the Nth day they are scheduled in those two weeks, the same ten targets in the same order. Everyone
// else keeps Monday to Friday, exactly as before, so nobody's past days move because a weekday shift is missing from
// the Calendar. A shift on a company holiday counts only when it was put there on purpose (officeCalDaysOf).
function riddmasWindowEnd(start) { return officeCompIso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 13)); }
// A day locks once its trailing week has passed (per Isaac, Dec 29 2026: "once a trailing week passes the competitions
// lock" — "Im just going to pay out on the pending accounts cause a week has passed"). From then a day met on sold
// accounts counts as earned whether or not they were serviced, and its RIDDCOIN can be applied to the ledger.
function riddmasDayLocked(dayIso, todayIso) { if (!dayIso || !todayIso) return false; const d = new Date(dayIso + 'T00:00'); if (isNaN(d)) return false;
  return officeCompIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + OFFICE_COMP_TRAIL_DAYS)) <= todayIso; }
function riddmasDaysFor(repId, start) {
  const def = riddmasDays(start);
  if (!repId || typeof officeCalDaysOf !== 'function') return def;
  const lo = officeCompIso(start), hi = riddmasWindowEnd(start), mine = [...officeCalDaysOf(repId)].filter(d => d >= lo && d <= hi).sort();
  const weekend = mine.some(d => { const w = new Date(d + 'T00:00').getDay(); return w === 0 || w === 6; });
  return weekend ? mine.slice(0, 10) : def;
}
// rows: [{ rep, day, svc, months, rev, init, ren, ots, pest, combo, serviced, addon }] → per rep, per day:
// { v, vS, need, money, st } with st 'hit' (met on serviced accounts) | 'pending' (met on sold, waiting on service)
// | 'open' (today, not met yet) | 'miss' | 'future'. rcOf(n) = that day's RIDDCOIN.
function riddmasScore(rows, repIds, days, todayIso, rcOf, year) {
  const by = new Map(); for (const r of rows) { const k = r.rep + '|' + r.day; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const TS = riddmasTargets(year);
  return repIds.map(rep => { let rc = 0, rcPending = 0, hits = 0, rcLocked = 0; const lockedDays = [];
    const mine = typeof days === 'function' ? days(rep) : days;   // a function gives each rep their own days (riddmasDaysFor)
    const cells = TS.map((T, i) => { const day = mine[i], all = day ? (by.get(rep + '|' + day) || []) : [];
      if (!day || day > todayIso) return { need: T.need, money: !!T.money, v: 0, vS: 0, st: 'future', day: day || null };
      const v = riddmasValue(T, all), vS = riddmasValue(T, all.filter(s => s.serviced));
      const locked = riddmasDayLocked(day, todayIso); let st = vS >= T.need ? 'hit' : v >= T.need ? 'pending' : day === todayIso ? 'open' : 'miss';
      const lockedPending = locked && st === 'pending'; if (lockedPending) st = 'hit';   // the trailing week is over: sold counts
      if (st === 'hit') { rc += rcOf(i + 1); hits++; if (locked) { rcLocked += rcOf(i + 1); lockedDays.push(i + 1); } } else if (st === 'pending') rcPending += rcOf(i + 1);
      return { need: T.need, money: !!T.money, v, vS, st, day, locked, lockedPending }; });
    return { rep, cells, rc, rcPending, hits, rcLocked, lockedDays }; });
}
// Every board's sales: the Office Staff pool (FieldRoutes sales + add-on tickets), by created day inside the window,
// initial pending or serviced, cancelled / NSF / not payable / reschedule / rejected out. One record per sale:
// { rep, day, svc, src, cust, months, rev, init, ren, ots, addon, pest, combo, serviced }. loaded false until the
// FieldRoutes sales set is in, so a board is never drawn from half the data.
// An upsell only counts for a rep when it is theirs (per Isaac, Dec 9 2026: #161462 on Sean Hernandez's RIDDMAS Day 1
// "was not sold by sean, this was an add on from the pest booker portal ... lets make sure we are only flagging
// upsells if they are assigned to the rep"). What was found on that account: the customer bought Rodent through the
// PestBooker portal on Dec 7 (FieldRoutes subscription sold by "Pest Booker"), and the add-ons sync logged the add-on
// that came with it on Sean's June plan as his upsell. So: an upsell on a customer who has a FieldRoutes sale by
// PestBooker or another system account (FR_SYSTEM_NAME_RE) within a day of it is the portal's, not the rep's.
// raw: the FieldRoutes sales feed rows ({ rep, customerId, dateSold }). → Set of "customer|day".
function compPortalSaleKeys(raw, isSystem, toIso) {
  const out = new Set(), pad = (n) => String(n).padStart(2, '0');
  for (const r of (raw || [])) { if (!r || r.customerId == null) continue; const nm = String(r.rep || ''); if (!nm) continue;
    const flipped = nm.includes(',') ? nm.split(',').map(x => x.trim()).reverse().join(' ') : nm; if (!isSystem(nm) && !isSystem(flipped)) continue;
    const iso = toIso(r.dateSold); if (!iso) continue; const d = new Date(iso + 'T00:00'); if (isNaN(d)) continue;
    for (const k of [-1, 0, 1]) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); out.add(String(r.customerId) + '|' + x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate())); } }
  return out;
}
function officeCompSales(fromIso, toIso) {
  if (typeof warRoomCrmSales !== 'function' || typeof dashboardSales !== 'function') return { loaded: false, rows: [] };
  const pool = dashboardSales() || []; if (!warRoomCrmSales().length) return { loaded: false, rows: [] };
  const EXCL = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const dayOf = (s) => { const d = s.created_at ? new Date(s.created_at) : null; return d && !isNaN(d) ? officeCompIso(d) : String(s.sold_date || '').slice(0, 10); };
  const svcOf = (s) => String(s._crmService || s.crm_subscription || (s.service_type_id != null && typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, s.service_type_id) : '') || '');
  const srcOf = (s) => { const o = s.source_id != null ? (state.sources || []).find(x => x.id === s.source_id) : null; return String((o && o.name) || s._crmSource || s.source || ''); };
  const pestOut = typeof pestInitialExclRe === 'function' ? pestInitialExclRe() : /sentricon|german roach|interior flea/i;
  // Mosquito add-ons by customer and day: the add_ons table, and the upsell sales rows the add-ons sync logs.
  const mosq = new Set();
  for (const a of ((Array.isArray(state.addOns) && state.addOns.length) ? state.addOns : (state._tvAddOns || []))) if (a && /mosquito/i.test(String(a.service_name || '')) && a.customer_id != null) mosq.add(String(a.customer_id) + '|' + String(a.added_at || '').slice(0, 10));
  const portal = compPortalSaleKeys(state._indicatorRawSales, (n) => typeof FR_SYSTEM_NAME_RE !== 'undefined' && FR_SYSTEM_NAME_RE.test(n), (v) => (typeof dateSoldToIso === 'function' ? dateSoldToIso(v) : '') || '');
  const kept = pool.filter(s => { if (!s || !s.rep_id || EXCL.has(s.audit_status) || (typeof saleHasAppt === 'function' && !saleHasAppt(s))) return false; const d = dayOf(s); if (d < fromIso || d > toIso) return false;
    return !(s.sale_kind === 'upsell' && s.customer_number != null && portal.has(String(s.customer_number) + '|' + d)); });   // a portal add-on is not the rep's upsell
  for (const s of kept) if (s.sale_kind === 'upsell' && /mosquito/i.test(svcOf(s)) && s.customer_number != null) mosq.add(String(s.customer_number) + '|' + dayOf(s));
  const rows = kept.map(s => { const svc = svcOf(s), day = dayOf(s), addon = s.sale_kind === 'upsell', ren = s._crm ? !!s._crmRenewal : (typeof metricIsRenewal === 'function' && metricIsRenewal(s));
    const ots = s._crm ? (!/sentricon/i.test(svc) && !(Number(s.contract_months) > 1)) : new Set([4, 5]).has(Number(s.contract_type_id));
    return { rep: s.rep_id, day, svc, src: srcOf(s), cust: s.customer_number != null ? String(s.customer_number) : '', custName: String(s.customer_name || ''), addon, ren, ots, months: Number(s.contract_months) || 0, rev: Number(s.revenue_amount) || 0, init: Number(s.initial_amount) || 0,
      pest: !addon && !ren && !ots && !pestOut.test(svc),   // one-time services are out of the PCI initial day (per Isaac, Dec 16 2026) combo: !addon && !ots && /pest|rodent/i.test(svc) && s.customer_number != null && mosq.has(String(s.customer_number) + '|' + day),
      // An add-on ticket goes on an account that is already a customer, so it is not waiting on a first service.
      serviced: s._crm ? !!s._crmServiced : !!(addon || s.crm_serviced_at || /^completed$/i.test(String(s.crm_initial_status || '').trim())),
      // The initial service's date and where it stands, for the day drill-downs (per Isaac, Dec 15 2026: "i also need to
      // see initial service date and status"): the day it was serviced, else the day it is booked for, and
      // FieldRoutes' own status for that appointment when the sync has it.
      // A sale read straight from FieldRoutes (s._crm) carries servicedDate / initialStatus instead; with neither it reads
      // "Pending", not "Not scheduled", because that row does not say whether an appointment is booked.
      initDate: s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : (s._crm && String(s.servicedDate || '').trim()) ? ((typeof dateSoldToIso === 'function' && dateSoldToIso(s.servicedDate)) || String(s.servicedDate).slice(0, 10)) : s.crm_initial_appt_at ? String(s.crm_initial_appt_at).slice(0, 10) : '',
      initStatus: (() => { const raw = String(s.crm_initial_status || (s._crm ? s.initialStatus : '') || '').trim(), cap = (t) => t.replace(/^./, c => c.toUpperCase());
        return addon ? 'Add-on' : (s.crm_serviced_at || (s._crm && s._crmServiced)) ? 'Completed' : raw ? cap(raw) : s.crm_initial_appt_at ? 'Scheduled' : s._crm ? 'Pending' : 'Not scheduled'; })() }; });
  return { loaded: true, rows };
}
// The two cells every day drill-down shows for a sale's initial service: its date and its status.
function officeCompInitCells(v) {
  const done = /^completed$/i.test(v.initStatus || ''), none = /^not scheduled$/i.test(v.initStatus || '');
  const d = v.initDate ? (typeof fmt !== 'undefined' && fmt.dateShort ? fmt.dateShort(v.initDate) : v.initDate) : '\u2014';
  return { date: v.addon ? '\u2014' : d, status: v.initStatus || '\u2014', color: done ? '#1E6B45' : none ? '#DC2626' : v.addon ? 'var(--text-muted)' : '#B45309' };
}
// Inside Sales reps on a board: everyone active now, plus anyone with an office role who sold inside the window.
function officeCompReps(rows) { const sold = new Set((rows || []).map(r => r.rep));
  return (state.allProfiles || []).filter(p => p && ['rep_office', 'rep_office_lead'].includes(String(p.role || '')) && (p.is_active !== false || sold.has(p.id))); }
// ── A leaderboard for each of the other competitions (per Isaac, Dec 9: "try to wire up a leaderboard for each
// competition as best as you can and ill take a look at each"; RIDDTOPIA is left alone, it is being replaced) ──
// Inside Sales only. Everything is read from the sales above; nothing here pays anyone. What each one shows is
// Claude's reading of the card, for Isaac to check:
//   RIDD MADNESS    new revenue by week and in all, rep by rep. Teams of two and close % are not in it.
//   LAS RIDDAS      each week's multiplier metrics, met or not: ACV over $850 (new recurring plans), new revenue over
//                   $25,000, more than 10 outbound renewals (source "Renewal - Outbound"), more than 3 Sentricon + Pest
//                   bundles (customers sold both that week). Close % and the wagers themselves are not in it.
//   RIDDMANIA       new revenue in the seed week (with the seed it gives), each month, and in all. No bracket.
//   RIDDTOBER FEST  new revenue by week; 1st / 2nd / 3rd each week and the RIDDCOIN that pays.
//   GOLDEN PHONE    new revenue for the year against the $750,000 minimum.
// "New revenue" = contract value of non-renewal sales, add-ons in (his rule, Dec 9). The number is what has been
// serviced; revenue sold and still waiting on service is shown under it as pending.
// → { loaded, cols: [label], rows: [{ name, cells: [{ t, sub, tone }], total, totalSub }], totalLabel } | null
// ── LOYALTY ROYALTY (per Isaac, Dec 16 2026: "loyalty royalty needs a board just like we have one for golden phone for
// the loyalty reps") ── every Loyalty rep who reaches $1,200,000 for the calendar year earns it. The year's number is
// the card's own: saved ARR (the save job's daily rows, app_settings.save_rates.days, in and out of contract together)
// plus loyalty resign revenue (renewal sales whose source is "Renewal - Loyalty"). Claude's reading of "resign", to be
// confirmed. The saved-ARR days are only as old as the save job has kept them (days_since): a year that started before
// that says so on each row rather than showing a short total as the full one.
function loyRoyaltyBoard(year, now) {
  const MIN = 1200000, from = year + '-01-01', to = year + '-12-31', S = officeCompSales(from, to), store = typeof _saveRatesStore === 'function' ? _saveRatesStore() : null;
  if (!S.loaded || store == null) return { loaded: false };
  const usd = (n) => '$' + Math.round(n || 0).toLocaleString('en-US'), days = store.days || {}, dayKeys = Object.keys(days).filter(d => d >= from && d <= to).sort();
  const since = store.days_since && store.days_since > from ? store.days_since : (!store.days_since && dayKeys.length && dayKeys[0] > from ? dayKeys[0] : null);
  const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && typeof scorecardDeptOf === 'function' && scorecardDeptOf(p) === 'loyalty' && (typeof scorecardEligible !== 'function' || scorecardEligible(p) || p.rep_type === 'loyalty_rep'));
  const n0 = now || new Date(), y0 = new Date(year, 0, 1), y1 = new Date(year + 1, 0, 1);
  const frac = Math.max(0, Math.min(1, (new Date(n0.getFullYear(), n0.getMonth(), n0.getDate() + 1) - y0) / (y1 - y0))), paceAt = MIN * frac;
  const rows = reps.map(p => { let saved = 0;
    for (const d of dayKeys) { const M = days[d]; if (!M) continue; const k = typeof _crMatchKey === 'function' ? _crMatchKey(M, {}, p.full_name) : null; if (k && M[k]) saved += (Number(M[k].ai) || 0) + (Number(M[k].ao) || 0); }
    const resign = S.rows.filter(r => r.rep === p.id && r.ren && /renewal\s*-\s*loyalty/i.test(String(r.src || ''))).reduce((t, r) => t + r.rev, 0), v = saved + resign, gap = v - paceAt;
    const sub = [v >= MIN ? '' : (gap >= 0 ? usd(gap) + ' ahead of pace' : usd(-gap) + ' behind pace'), usd(saved) + ' saved + ' + usd(resign) + ' resigns', since ? 'saves counted from ' + since : ''].filter(Boolean).join(' \u00b7 ');
    return { name: p.full_name || 'Rep', cells: [{ t: v >= MIN ? 'Qualified' : usd(MIN - v) + ' to go', tone: v >= MIN ? 'good' : '', sub, bar: { pct: Math.max(0, Math.min(1, v / MIN)), pace: frac, ok: gap >= 0 } }], total: usd(v), totalSub: '', sort: v }; })
    .sort((a, b) => b.sort - a.sort || String(a.name).localeCompare(String(b.name)));
  return { loaded: true, cols: ['Pace to the $1,200,000 minimum'], wide: true, rows, totalLabel: 'Saved ARR + resigns' };
}
function officeCompBoard(k, dept, year, now) {
  if (k === 'annual' && dept === 'loy') return loyRoyaltyBoard(year, now);
  if (dept !== 'is' || k === 'riddtopia' || k === 'riddmas') return null;
  const c = OFFICE_COMPS.find(x => x.k === k); if (!c && k !== 'annual') return null;
  const D = c ? officeCompDates(c, dept, year) : { start: new Date(year, 0, 1), end: new Date(year, 11, 31), seed: null };
  const from = officeCompIso(D.seed || D.start), to = officeCompIso(D.end), S = officeCompSales(from, to);
  if (!S.loaded) return { loaded: false };
  const usd = (n) => '$' + Math.round(n || 0).toLocaleString('en-US'), reps = officeCompReps(S.rows), isNew = (r) => !r.ren;
  const sum = (xs) => xs.reduce((t, r) => t + r.rev, 0), of = (rep, a, b) => S.rows.filter(r => r.rep === rep && r.day >= a && r.day <= b);
  const money = (xs) => { const done = sum(xs.filter(r => r.serviced)), all = sum(xs); return { v: done, t: usd(done), sub: all - done > 0.5 ? '+' + usd(all - done) + ' pending' : '' }; };
  const weeks = c && c.weeks ? Array.from({ length: c.weeks }, (_, i) => [officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() + i * 7)), officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() + i * 7 + 6))]) : [];
  const named = (p, o) => Object.assign({ name: p.full_name || 'Rep' }, o), byTotal = (a, b) => b.sort - a.sort || String(a.name).localeCompare(String(b.name));
  if (k === 'madness') { const rows = reps.map(p => { const all = money(of(p.id, from, to).filter(isNew)); return named(p, { cells: weeks.map(([a, b]) => money(of(p.id, a, b).filter(isNew))), total: all.t, totalSub: all.sub, sort: all.v }); }).sort(byTotal);
    return { loaded: true, cols: weeks.map((_, i) => 'Week ' + (i + 1)), rows, totalLabel: 'New revenue' }; }
  if (k === 'riddtober') { const PAY = [200000, 100000, 50000];
    const per = reps.map(p => ({ p, w: weeks.map(([a, b]) => money(of(p.id, a, b).filter(isNew))) }));
    weeks.forEach((_, i) => { per.filter(x => x.w[i].v > 0).sort((a, b) => b.w[i].v - a.w[i].v).slice(0, 3).forEach((x, n) => { x.w[i].tone = n === 0 ? 'good' : 'place'; x.w[i].sub = ['1st', '2nd', '3rd'][n] + (x.w[i].sub ? ' · ' + x.w[i].sub : ''); x.w[i].rc = PAY[n]; }); });
    const rows = per.map(x => { const rc = x.w.reduce((t, w) => t + (w.rc || 0), 0); return named(x.p, { cells: x.w, total: rc.toLocaleString('en-US'), totalSub: '', sort: rc * 1e9 + x.w.reduce((t, w) => t + w.v, 0) }); }).sort(byTotal);
    return { loaded: true, cols: weeks.map((_, i) => 'Week ' + (i + 1)), rows, totalLabel: 'RC won' }; }
  if (k === 'lasriddas') { const cols = [], make = [];
    weeks.forEach(([a, b], i) => { for (const [h, fn] of [['Recurring ACV', (xs) => { const s = xs.filter(r => isNew(r) && !r.ots && !r.addon); return { v: s.length ? sum(s) / s.length : 0, need: 850, f: usd }; }],
        ['New rev', (xs) => ({ v: sum(xs.filter(isNew)), need: 25000, f: usd })], ['Outbound', (xs) => ({ v: xs.filter(r => /renewal\s*-\s*outbound/i.test(r.src)).length, need: 10, f: String })],
        ['Sent. + Pest', (xs) => { const a2 = new Set(xs.filter(r => /sentricon/i.test(r.svc)).map(r => r.cust)), b2 = new Set(xs.filter(r => /pest/i.test(r.svc)).map(r => r.cust)); return { v: [...a2].filter(x => x && b2.has(x)).length, need: 3, f: String }; }]]) {
      cols.push('Wk ' + (i + 1) + ' · ' + h); make.push((rep) => { const all = of(rep, a, b), m = fn(all), mS = fn(all.filter(r => r.serviced)); return { v: m.v, t: m.f(m.v), tone: mS.v > m.need ? 'good' : m.v > m.need ? 'wait' : '', hit: mS.v > m.need }; }); } });
    const rows = reps.map(p => { const cells = make.map(f => f(p.id)), n = cells.filter(x => x.hit).length; return named(p, { cells, total: String(n), totalSub: '', sort: n * 1e9 + cells.reduce((t, x, i) => t + (i % 4 === 1 ? x.v : 0), 0) }); }).sort(byTotal);
    return { loaded: true, cols, rows, totalLabel: 'Metrics hit', noPodium: !rows.some(r => r.total !== '0') }; }
  if (k === 'riddmania') { const seedTo = officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() - 1)), s0 = officeCompIso(D.start);
    const m1End = officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth() + 1, 0)), m2Start = officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth() + 1, 1));
    const mName = (d) => d.toLocaleDateString('en-US', { month: 'long' });
    const rIds = riddmaniaRosterIds('is', D.start.getFullYear());   // only the reps chosen as competing (none chosen = every active rep)
    const per = reps.filter(p => !rIds || rIds.includes(String(p.id))).map(p => ({ p, seed: money(of(p.id, from, seedTo).filter(isNew)), a: money(of(p.id, s0, m1End).filter(isNew)), b: money(of(p.id, m2Start, to).filter(isNew)), all: money(of(p.id, s0, to).filter(isNew)) }));
    if (per.some(x => x.seed.v > 0)) per.slice().sort((x, y) => y.seed.v - x.seed.v).forEach((x, i) => { x.seed.sub = 'seed ' + (i + 1) + (x.seed.sub ? ' · ' + x.seed.sub : ''); });
    const rows = per.map(x => named(x.p, { cells: [x.seed, x.a, x.b], total: x.all.t, totalSub: x.all.sub, sort: x.all.v })).sort(byTotal);
    return { loaded: true, cols: ['Seed round', mName(D.start), mName(new Date(D.start.getFullYear(), D.start.getMonth() + 1, 1))], rows, totalLabel: 'New revenue' }; }
  if (k === 'annual') { const MIN = 750000;
    // Pacer (per Isaac, Dec 9: "on golden phone can you include a pacer bar?"): the bar is serviced new revenue against
    // the $750,000 minimum; the tick is where an even pace through the year puts a rep today (minimum x share of the
    // year gone). Even pace is Claude's reading, not a target Isaac set; a past year's tick sits at the end.
    const n0 = now || new Date(), y0 = new Date(year, 0, 1), y1 = new Date(year + 1, 0, 1);
    const frac = Math.max(0, Math.min(1, (new Date(n0.getFullYear(), n0.getMonth(), n0.getDate() + 1) - y0) / (y1 - y0))), paceAt = MIN * frac;
    const rows = reps.map(p => { const all = money(of(p.id, from, to).filter(isNew)), gap = all.v - paceAt;
      return named(p, { cells: [{ t: all.v >= MIN ? 'Qualified' : usd(MIN - all.v) + ' to go', tone: all.v >= MIN ? 'good' : '',
        sub: all.v >= MIN ? '' : (gap >= 0 ? usd(gap) + ' ahead of pace' : usd(-gap) + ' behind pace'), bar: { pct: Math.max(0, Math.min(1, all.v / MIN)), pace: frac, ok: gap >= 0 } }], total: all.t, totalSub: all.sub, sort: all.v }); }).sort(byTotal);
    return { loaded: true, cols: ['Pace to the $750,000 minimum'], wide: true, rows, totalLabel: 'New revenue' }; }
  return null;
}
// ── RIDDTOPIA: the team unlock (per Isaac, Dec 9 2026) ───────────────────────────────────────────────────────────
// One number for the whole department, a ladder of tiers, and every tier reached pays every active rep the same.
// Inside Sales climbs on new revenue (serviced accounts; sold and not yet serviced shows as pending). Loyalty climbs
// on save %: every qualified RevHawk save ÷ (saves + the subscriptions those reps cancelled), over the two weeks.
// THE DEFAULT TIERS come from history pulled Dec 9 2026 (RevHawk), and are Isaac's to change in Settings → Competitions:
//   Inside Sales, new revenue by week: Jan 5–18 2026 was $33.7K for the two weeks, but the team has grown since
//     (Oct 5 – Nov 22 2026 averaged $73.6K a week; Nov 30 $45.9K; the best two weeks back to back were $170K). The
//     ladder starts near two weeks at the December pace and ends just under that best fortnight.
//   Loyalty, team save % by week: 58.6% to 66.2% over the ten weeks to Dec 6 2026, about 62% overall. (January 2026
//     read about 44%, when fewer saves were being logged in RevHawk; it is not used as the baseline.)
// Each tier's RIDDCOIN is paid on top of the ones under it; all five add up to 300,000 RC ($300) a rep, the old cap.
function riddtopiaTierDefaults() { return {
  // Inside Sales is a team CLOSE RATE ladder from January 2027 (per Isaac, Dec 15 2026). Starting ladder, his to change in
  // Settings: Plaibook's team close rate by week ran 40.7% to 51.5% over the eight weeks from Oct 18 to Dec 12 2026, about
  // 47% overall (the two weeks before that, in season, were about 65%). It starts just under that pace and climbs in
  // 2-point steps, the way the Loyalty ladder was set from its own history. Was a new-revenue ladder in dollars.
  is:  [{ need: 46, rc: 40000 }, { need: 48, rc: 50000 }, { need: 50, rc: 60000 }, { need: 52, rc: 70000 }, { need: 54, rc: 80000 }],
  loy: [{ need: 60, rc: 40000 }, { need: 62, rc: 50000 }, { need: 64, rc: 60000 }, { need: 66, rc: 70000 }, { need: 68, rc: 80000 }],
}; }
// EXPECTED REVENUE FROM THE MEDIA PLAN (per Isaac, Dec 9 2026: "this should really just be based off of our ROAS. at a
// 2.5x roas, we can just multiply our spend by the roas to get our expected amount of revenue. 2.5x should be the 100%
// of the goal, anything above that is great ... from the rep perspective and for the competition, they dont need to see
// any of that, just the expected revenue is all they need to see").
// For a window of days: the Media Plan's planned media spend for each month, spread evenly over that month's days,
// times the plan's ROAS benchmark (2.5 unless changed on the plan). → { expected, spend, roas } or null when there is
// no Media Plan for that year. CLAUDE'S READINGS, to confirm: "spend" is the plan's media dollars (Local Services in,
// the agency fee out, as the plan's own ROAS is read), and it is PLANNED spend, so the goal is known on day one and
// does not move with what was actually spent. Only `expected` is ever shown to a rep; spend and ROAS stay on the plan.
function officeCompExpectedRevenue(fromIso, toIso) {
  if (typeof mkpPlan !== 'function' || typeof mkpCalc !== 'function') return null;
  const a = officeCompDay(fromIso), b = officeCompDay(toIso); if (!a || !b || isNaN(a) || isNaN(b) || b < a) return null;
  let spend = 0, roas = null;
  for (let d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); d <= b; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    let P = null, C = null; try { P = mkpPlan(d.getFullYear()); C = P ? mkpCalc(P) : null; } catch (e) { C = null; }
    if (!P || !C || !Array.isArray(C.mediaM)) return null;
    spend += (Number(C.mediaM[d.getMonth()]) || 0) / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (roas == null) roas = typeof mkpRoasOf === 'function' ? mkpRoasOf(P) : (Number(P.roas) > 0 ? Number(P.roas) : 2.5); }
  return spend > 0 ? { expected: spend * roas, spend, roas } : null;
}
// Inside Sales climbs toward the expected revenue: the tiers are shares of it, 100% being the goal. Dollar tiers are
// rounded to the nearest $1,000 so the card reads cleanly. The shares are Claude's starting ladder (80 / 90 / 100 /
// 110 / 120%), Isaac's to change in Settings.
function riddtopiaPctDefaults() { return [{ pct: 80, rc: 40000 }, { pct: 90, rc: 50000 }, { pct: 100, rc: 60000 }, { pct: 110, rc: 70000 }, { pct: 120, rc: 80000 }]; }
function riddtopiaPctTiers() { const x = (typeof state !== 'undefined' && state && state._compExtras && state._compExtras.riddtopia_tiers && state._compExtras.riddtopia_tiers.isPct) || null;
  const t = Array.isArray(x) && x.length ? x.map(r => ({ pct: Number(r.pct) || 0, rc: Number(r.rc) || 0 })).filter(r => r.pct > 0) : riddtopiaPctDefaults();
  return t.slice().sort((p, q) => p.pct - q.pct); }
function riddtopiaGoalTiers(expected, pctTiers) { return (pctTiers || []).map(t => ({ need: Math.round(expected * t.pct / 100 / 1000) * 1000, rc: t.rc, pct: t.pct, goal: t.pct === 100 })); }
// win (optional, Inside Sales): { from, to } — with a Media Plan for those days the ladder is the expected revenue's;
// without one it falls back to the dollar ladder from history above.
function riddtopiaTiers(dept, win) { const def = riddtopiaTierDefaults()[dept === 'loy' ? 'loy' : 'is'];
  // Both ladders are percents now. Inside Sales reads its own key (isClose): tiers saved while it was a revenue
  // competition (is = dollars, isPct = shares of the expected revenue) are left stored and no longer read.
  const x = (typeof state !== 'undefined' && state && state._compExtras && state._compExtras.riddtopia_tiers && state._compExtras.riddtopia_tiers[dept === 'loy' ? 'loy' : 'isClose']) || null;
  const t = Array.isArray(x) && x.length ? x.map(r => ({ need: Number(r.need) || 0, rc: Number(r.rc) || 0 })).filter(r => r.need > 0) : def;
  return t.slice().sort((a, b) => a.need - b.need); }
// value against the ladder → { tiers: [{ need, rc, hit }], rc (earned per rep so far), next (the next tier or null) }
function riddtopiaClimb(tiers, value) { const v = Number(value); const out = tiers.map(t => ({ need: t.need, rc: t.rc, goal: !!t.goal, hit: value != null && Number.isFinite(v) && v >= t.need }));
  return { tiers: out, rc: out.filter(t => t.hit).reduce((n, t) => n + t.rc, 0), next: out.find(t => !t.hit) || null }; }
function riddtopiaPrizeLines(dept, win) { const pct = dept === 'loy'; return riddtopiaTiers(dept, win).map((t, i, a) => [(i === a.length - 1 ? 'Utopia · ' : t.goal ? 'The goal · ' : 'Tier ' + (i + 1) + ' · ') + (pct ? t.need + '% saved' : t.need + '% close rate'), Math.round(t.rc).toLocaleString('en-US') + ' RC each']); }
// The live numbers. { loaded: false } until the sales set (and, for Loyalty, the save job's days) are in.
function riddtopiaBoard(dept, year, now) {
  const c = OFFICE_COMPS.find(x => x.k === 'riddtopia'); if (!c) return null;
  const D = officeCompDates(c, dept, year), from = officeCompIso(D.start), to = officeCompIso(D.end), tiers = riddtopiaTiers(dept, { from, to });
  if (dept === 'loy') { const store = typeof _saveRatesStore === 'function' ? _saveRatesStore() : null; if (store == null) return { loaded: false };
    const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && typeof scorecardDeptOf === 'function' && scorecardDeptOf(p) === 'loyalty' && (typeof scorecardEligible !== 'function' || scorecardEligible(p) || p.rep_type === 'loyalty_rep'));
    const days = store.days || null, per = new Map(reps.map(p => [p.id, { name: p.full_name || 'Rep', saves: 0, cancels: 0 }])); let any = false;
    if (days) for (const d of Object.keys(days)) { if (d < from || d > to) continue; const M = days[d];
      for (const p of reps) { const k = typeof _crMatchKey === 'function' ? _crMatchKey(M, {}, p.full_name) : null, r = k ? M[k] : null; if (!r) continue; const o = per.get(p.id); o.saves += (r.si || 0) + (r.so || 0); o.cancels += (r.ci || 0) + (r.co || 0); any = true; } }
    const rows = [...per.values()].map(o => Object.assign(o, { v: o.saves + o.cancels > 0 ? o.saves / (o.saves + o.cancels) * 100 : null })).sort((a, b) => (b.v == null ? -1 : b.v) - (a.v == null ? -1 : a.v) || b.saves - a.saves);
    const S = rows.reduce((n, o) => n + o.saves, 0), C = rows.reduce((n, o) => n + o.cancels, 0), value = S + C > 0 ? S / (S + C) * 100 : null;
    return Object.assign({ loaded: true, unit: 'pct', from, to, value, saves: S, cancels: C, rows, hasData: any, noJob: !days, pulledAt: store.pulled_at || null }, riddtopiaClimb(tiers, value)); }
  // Inside Sales (per Isaac, Dec 15 2026: "swap riddtopia to a close rate competition just like loyalty is a save rate
  // competition"): the TEAM's Plaibook close rate over the two weeks, sold ÷ qualified, the same figure the close-rate
  // job writes everywhere else. The job writes this window to app_settings.close_rates_dept.comps.riddtopia; until it
  // has, the board says it is waiting rather than showing a number from somewhere else.
  const store = typeof _closeRatesDeptStore === 'function' ? _closeRatesDeptStore() : null; if (store == null) return { loaded: false };
  const blk = store.comps && store.comps.riddtopia && store.comps.riddtopia.start === from ? store.comps.riddtopia : null;
  const rows = Object.values((blk && blk.reps) || {}).map(r => ({ name: r.name || 'Rep', sold: Number(r.sold) || 0, qualified: Number(r.qualified) || 0 })).map(o => Object.assign(o, { v: o.qualified > 0 ? o.sold / o.qualified * 100 : null })).sort((p, q) => (q.v == null ? -1 : q.v) - (p.v == null ? -1 : p.v) || q.sold - p.sold);
  const sold = blk ? Number(blk.sold) || 0 : 0, qualified = blk ? Number(blk.qualified) || 0 : 0;
  const value = qualified > 0 ? sold / qualified * 100 : (blk && Number.isFinite(Number(blk.rate)) && blk.rate != null ? Number(blk.rate) * 100 : null);
  return Object.assign({ loaded: true, unit: 'pct', from, to, value, sold, qualified, rows, hasData: !!blk, noJob: !blk, pulledAt: store.pulled_at || null }, riddtopiaClimb(tiers, value)); }
// Settings → Competitions: both ladders, editable.
function riddtopiaTiersEditor() {
  const cur = { is: riddtopiaTiers('is').map(t => Object.assign({}, t)), loy: riddtopiaTiers('loy').map(t => Object.assign({}, t)) }, edited = !!(state._compExtras && state._compExtras.riddtopia_tiers);
  // Next RIDDTOPIA's expected revenue, for the admin setting the shares (never shown to reps with the spend or ROAS behind it).
  const _rtC = OFFICE_COMPS.find(x => x.k === 'riddtopia'), _rtNow = new Date(), _rtY = (() => { const D0 = officeCompDates(_rtC, 'is', _rtNow.getFullYear()); return _rtNow > D0.end ? _rtNow.getFullYear() + 1 : _rtNow.getFullYear(); })();
  const _rtD = officeCompDates(_rtC, 'is', _rtY), _rtE = officeCompExpectedRevenue(officeCompIso(_rtD.start), officeCompIso(_rtD.end));
  const push = (why) => { if (typeof logActivity === 'function') logActivity('comp_change', { detail: 'RIDDTOPIA tiers: ' + why }); if (typeof saveDemoData === 'function') saveDemoData(); if (typeof saveIndicatorState === 'function') saveIndicatorState(); mountApp(); };
  const save = (why) => { state._compExtras = state._compExtras || {}; state._compExtras.riddtopia_tiers = Object.assign({}, state._compExtras.riddtopia_tiers || {}, { isClose: cur.is.map(t => ({ need: Number(t.need) || 0, rc: Number(t.rc) || 0 })), loy: cur.loy.map(t => ({ need: Number(t.need) || 0, rc: Number(t.rc) || 0 })) }); push(why); };
  const inS = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const num = (t, k, d) => el('input', { type: 'number', min: '0', step: k === 'need' ? '0.5' : '1', value: String(t[k]), class: 'rounded border px-2 py-1 text-[12px] tabular-nums', style: Object.assign({ width: '120px' }, inS), onchange: (e) => { t[k] = Number(e.target.value) || 0; save((d === 'loy' ? 'Loyalty' : 'Inside Sales') + ' ' + k); } });
  const hd = (t) => el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold text-muted-' }, t), cols = '70px minmax(130px, 1fr) 130px';
  const block = (d, title, unit) => el('div', { class: 'flex flex-col gap-1' }, el('div', { class: 'text-xs font-bold' }, title),
    el('div', { class: 'grid items-center gap-2', style: { gridTemplateColumns: cols } }, hd('Tier'), hd(unit), hd('RIDDCOIN each')),
    ...cur[d].map((t, i, a) => el('div', { class: 'grid items-center gap-2', style: { gridTemplateColumns: cols } }, el('div', { class: 'text-xs font-bold' }, i === a.length - 1 ? 'Utopia' : 'Tier ' + (i + 1)), el('div', { class: 'flex items-center gap-2' }, num(t, 'need', d)), num(t, 'rc', d))),
    el('div', { class: 'text-[11px] text-muted- tabular-nums' }, 'All tiers: ' + cur[d].reduce((n, t) => n + (Number(t.rc) || 0), 0).toLocaleString('en-US') + ' RC a rep'));
  return el('div', { class: 'card p-4 flex flex-col gap-3', 'data-riddtopia-editor': '1' },
    el('div', { class: 'flex items-center gap-2 flex-wrap' }, el('div', { class: 'text-sm font-bold flex-1' }, 'RIDDTOPIA · team tiers'),
      edited ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { if (!confirm('Put both ladders back to the starting tiers?')) return; delete state._compExtras.riddtopia_tiers; push('reset'); } }, 'Reset to the starting tiers') : null),
    el('div', { class: 'grid gap-6', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' } }, block('is', 'Inside Sales · team close rate', 'Close rate %'), block('loy', 'Loyalty · team save %', 'Save %')));
}
// ── RIDDMAS, Loyalty: who hit each day (per Isaac, Dec 9 2026) ───────────────────────────────────────────────────
// "lets take a look at the riddmas competition for loyalty and lets build the table out for that. We should be able
// to pull in the metrics from either rev hawk or or field routes."
// What he ruled, asked the same day:
//   a save        every RevHawk save marked qualified, on the day of the call ("every qualified save. I can raise the
//                 metrics if needed which i should be able to edit in settings for competitions");
//   save %        the scorecard's math, for the one day: saves ÷ (saves + subscriptions that rep cancelled that day);
//                 out-of-contract save % uses out-of-contract saves and out-of-contract cancels only;
//   upsell day    "inside sales needs to renamed to new sale so its just an add on or a new sale".
// Saves, saved ARR and cancels by day come from the server job (app_settings.save_rates.days — loyalty-save-rates,
// fetchSaveDays.sql). Renewals, add-ons and new sales are the rep's own sales (officeCompSales), by created day.
// CLAUDE'S READINGS, to be confirmed: "> 60%" / "> $4,000" are strict (more than), counts are "at least"; a renewal
// is found by its source name ("Renewal - Loyalty", "Renewal - Outbound"); saved ARR is the saved plan's annual
// recurring value, in and out of contract together; a renewal or an add-on counts when sold (the customer is already
// being serviced), a new sale once it is serviced, as on the Inside Sales board.
function riddmasLoyDefaults() { return [
  { label: 'Save % > 60%', kind: 'save_pct', need: 60, rc: 25000 },
  { label: '6 in-contract saves', kind: 'saves_in', need: 6, rc: 25000 },
  { label: '1 loyalty renewal', kind: 'renewals', match: 'Renewal - Loyalty', need: 1, rc: 25000 },
  { label: '1 upsell / new sale', kind: 'upsell_new', need: 1, rc: 25000 },
  { label: '3 outbound renewals', kind: 'renewals', match: 'Renewal - Outbound', need: 3, rc: 25000 },
  { label: 'Out-of-contract save % > 40%', kind: 'save_pct_out', need: 40, rc: 50000 },
  { label: '> $4,000 saved ARR', kind: 'saved_arr', need: 4000, rc: 50000 },
  { label: '> $2,000 in outbound renewal revenue', kind: 'renewal_rev', match: 'Renewal - Outbound', need: 2000, rc: 50000 },
  { label: '4 out-of-contract saves', kind: 'saves_out', need: 4, rc: 50000 },
  { label: '1 upsell / new sale', kind: 'upsell_new', need: 1, rc: 50000 },
]; }
const RIDDMAS_LOY_KINDS = [['save_pct', 'Save % over'], ['save_pct_out', 'Out-of-contract save % over'], ['saves_in', 'In-contract saves'], ['saves_out', 'Out-of-contract saves'], ['saved_arr', 'Saved ARR over'],
  ['renewals', 'Renewals (by source)'], ['renewal_rev', 'Renewal revenue over (by source)'], ['upsell_new', 'Add-on or new sale']];
const RIDDMAS_LOY_SAVE_KINDS = new Set(['save_pct', 'save_pct_out', 'saves_in', 'saves_out', 'saved_arr']);
const RIDDMAS_LOY_STRICT = new Set(['save_pct', 'save_pct_out', 'saved_arr', 'renewal_rev']);   // "more than"; the rest are "at least"
function riddmasLoyConfig(year) { const x = _riddmasSaved('loy', year), def = riddmasLoyDefaults();
  return Array.isArray(x) && x.length === def.length ? x.map((d, i) => Object.assign({}, def[i], d || {})) : def; }
function riddmasLoyRuleLines(year) { return riddmasLoyConfig(year).map((d, i) => 'Day ' + (i + 1) + ' · ' + d.label + ' · ' + Math.round(Number(d.rc) || 0).toLocaleString('en-US') + ' RC'); }
// d: one day's target · rec: that rep's { si, so, ai, ao, ci, co } for the day (null = none) · sales: the rep's sales that day.
// → { v, vS } the day's value on everything sold, and on what counts already (null = nothing to work a rate out from).
function riddmasLoyValue(d, rec, sales) {
  const r = rec || { si: 0, so: 0, ai: 0, ao: 0, ci: 0, co: 0 }, k = d.kind, same = (v) => ({ v, vS: v });
  if (k === 'save_pct') { const sv = r.si + r.so, den = sv + r.ci + r.co; return same(den > 0 ? sv / den * 100 : null); }
  if (k === 'save_pct_out') { const den = r.so + r.co; return same(den > 0 ? r.so / den * 100 : null); }
  if (k === 'saves_in') return same(r.si);
  if (k === 'saves_out') return same(r.so);
  if (k === 'saved_arr') return same(r.ai + r.ao);
  const want = String(d.match || '').trim().toLowerCase(), src = (s) => !want || String(s.src || '').toLowerCase().includes(want);
  const xs = (sales || []).filter(s => k === 'upsell_new' ? (s.addon || !s.ren) : (s.ren && src(s))), done = xs.filter(s => s.serviced || s.ren || s.addon);
  const of = (a) => k === 'renewal_rev' ? a.reduce((t, s) => t + s.rev, 0) : a.length;
  return { v: of(xs), vS: of(done) };
}
function riddmasLoyMet(d, v) { const need = Number(d.need) || 0; return v != null && (RIDDMAS_LOY_STRICT.has(d.kind) ? v > need : v >= need); }
// byDay: { 'YYYY-MM-DD': { repId: rec } } (null = the save job has not written days yet) · salesBy: Map 'rep|day' → sales.
function riddmasLoyScore(cfg, repIds, days, todayIso, byDay, salesBy) {
  return repIds.map(rep => { let rc = 0, rcPending = 0, hits = 0, rcLocked = 0; const lockedDays = [];
    const mine = typeof days === 'function' ? days(rep) : days;
    const cells = cfg.map((d, i) => { const day = mine[i], save = RIDDMAS_LOY_SAVE_KINDS.has(d.kind);
      if (!day || day > todayIso) return { st: 'future', kind: d.kind, need: d.need, v: null, vS: null, day: day || null };
      if (save && !byDay) return { st: 'nodata', kind: d.kind, need: d.need, v: null, vS: null, day };
      const rec = byDay && byDay[day] ? (byDay[day][rep] || null) : null, V = riddmasLoyValue(d, rec, salesBy.get(rep + '|' + day) || []);
      const locked = riddmasDayLocked(day, todayIso); let st = riddmasLoyMet(d, V.vS) ? 'hit' : riddmasLoyMet(d, V.v) ? 'pending' : day === todayIso ? 'open' : 'miss';
      const lockedPending = locked && st === 'pending'; if (lockedPending) st = 'hit';   // the trailing week is over: sold counts
      if (st === 'hit') { rc += Number(d.rc) || 0; hits++; if (locked) { rcLocked += Number(d.rc) || 0; lockedDays.push(i + 1); } } else if (st === 'pending') rcPending += Number(d.rc) || 0;
      return { st, kind: d.kind, need: d.need, v: V.v, vS: V.vS, rec, day, locked, lockedPending }; });
    return { rep, cells, rc, rcPending, hits, rcLocked, lockedDays }; });
}
// Apply the RIDDCOIN a board's locked days have earned to the ledger (per Isaac, Dec 29 2026: "can you give me an
// option to automatically apply the ridd coin earned?"). Admin only, one click, a confirm first. It pays each rep what
// their locked days earned minus what RIDDMAS has already granted them that year for that department (found by the
// reason it writes), so clicking again, or again after more days lock, never pays a day twice. A day still inside its
// trailing week is never applied.
function riddmasLedgerKey(dept, year) { return 'RIDDMAS ' + _riddmasYear(year) + ' \u00b7 ' + (dept === 'loy' ? 'Loyalty' : 'Inside Sales'); }
function riddmasOwed(rows, paidBy) { return (rows || []).map(r => ({ rep: r.rep, name: r.name, days: r.lockedDays || [], earned: Number(r.rcLocked) || 0, paid: Number((paidBy || {})[r.rep]) || 0 }))
  .map(x => Object.assign(x, { owed: Math.max(0, Math.round(x.earned - x.paid)) })).filter(x => x.owed > 0); }
async function riddmasApplyRc(dept, year, rows, btn) {
  if (typeof supabase === 'undefined' || !supabase) return;
  const key = riddmasLedgerKey(dept, year);
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await supabase.from('riddcoin_ledger').select('user_id, delta, reason').like('reason', key + '%');
    if (error) { toast('Could not read the RIDDCOIN ledger: ' + error.message, 'error'); return; }
    const paidBy = {}; for (const r of (data || [])) paidBy[r.user_id] = (paidBy[r.user_id] || 0) + (Number(r.delta) || 0);
    const owed = riddmasOwed(rows, paidBy);
    if (!owed.length) { toast('Nothing to apply: every locked day is already in the ledger', 'success'); return; }
    const total = owed.reduce((n, x) => n + x.owed, 0);
    if (!confirm('Apply ' + key + ' RIDDCOIN for locked days?\n\n' + owed.map(x => x.name + ': ' + x.owed.toLocaleString('en-US') + ' RC' + (x.paid ? ' (' + x.paid.toLocaleString('en-US') + ' already applied)' : '')).join('\n') + '\n\nTotal ' + total.toLocaleString('en-US') + ' RC')) return;
    let paid = 0; const failed = [];
    for (const x of owed) { const { error: gErr } = await supabase.rpc('riddcoin_grant', { p_user: x.rep, p_amount: x.owed, p_reason: key + ' \u00b7 locked days ' + x.days.join(', ') });
      if (gErr) failed.push(x.name + ' (' + gErr.message + ')'); else paid++; }
    state._rcLoadedAt = 0; if (typeof loadRiddcoin === 'function') await loadRiddcoin(true);
    if (typeof mountApp === 'function') mountApp();   // flips the button to the Applied chip
    toast('Applied RIDDCOIN to ' + paid + ' rep' + (paid === 1 ? '' : 's') + (failed.length ? ' \u00b7 failed: ' + failed.join(', ') : ''), failed.length ? 'warn' : 'success');
  } finally { if (btn) btn.disabled = false; }
}
function riddmasLoyBoard(year, now) {
  const c = OFFICE_COMPS.find(x => x.k === 'riddmas'); if (!c) return null;
  const D = officeCompDates(c, 'loy', year), days = riddmasDays(D.start), today = officeCompIso(now || new Date()), cfg = riddmasLoyConfig(year);
  const hi14 = riddmasWindowEnd(D.start), all14 = Array.from({ length: 14 }, (_, k) => officeCompIso(new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() + k)));
  const S = officeCompSales(days[0], hi14), store = typeof _saveRatesStore === 'function' ? _saveRatesStore() : null;
  if (!S.loaded || store == null) return { loaded: false, days, cfg };
  const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && typeof scorecardDeptOf === 'function' && scorecardDeptOf(p) === 'loyalty' && (typeof scorecardEligible !== 'function' || scorecardEligible(p) || p.rep_type === 'loyalty_rep'));
  // The job keys a day's rows by FieldRoutes name; tie each to the app user the way save rates are.
  let byDay = null;
  if (store.days && Object.keys(store.days).length) { byDay = {};
    for (const day of all14) { const M = store.days[day]; if (!M) continue; const out = (byDay[day] = {});
      for (const p of reps) { const k = typeof _crMatchKey === 'function' ? _crMatchKey(M, {}, p.full_name) : null; if (k && M[k]) out[p.id] = M[k]; } } }
  const salesBy = new Map(); for (const r of S.rows) { const k = r.rep + '|' + r.day; if (!salesBy.has(k)) salesBy.set(k, []); salesBy.get(k).push(r); }
  const rows = riddmasLoyScore(cfg, reps.map(p => p.id), (id) => riddmasDaysFor(id, D.start), today, byDay, salesBy).map(r => Object.assign(r, { name: (reps.find(p => p.id === r.rep) || {}).full_name || 'Rep' }))
    .sort((a, b) => b.rc - a.rc || b.rcPending - a.rcPending || String(a.name).localeCompare(String(b.name)));
  return { loaded: true, days, today, cfg, rows, hasSaves: !!byDay, pulledAt: store.pulled_at || null, salesBy };
}
// The live numbers for the page. null when it is not Inside Sales; { loaded: false } until the FieldRoutes sales set is in.
// Settings → Competitions (Office Staff): RIDDMAS's ten days, editable, one department at a time (per Isaac, Dec 10:
// "turn that table into a toggle between inside sales and loyalty for RIDDMAS", and "clean up this table it isnt super
// aligned well"). Every box fills its column, every row has the same seven cells, and a cell with nothing to set shows
// a dash, so the columns line up down the page. Saved with the shared competition config, as before.
function riddmasDaysEditor() {
  const L = state._rmEditDept === 'loy', KEY = L ? 'riddmas_days_loy' : 'riddmas_days', YKEY = KEY + '_y';
  // One year at a time (per Isaac, Dec 14 2026). A save goes to that year only; a year with nothing saved shows the
  // days it would run on (the last year before it). The days saved before years existed stay where they are.
  const NOWY = new Date().getFullYear(), Y = _riddmasYear(state._rmEditYear || NOWY), BY0 = (state._compExtras && state._compExtras[YKEY]) || {};
  const prevY = Object.keys(BY0).map(Number).filter(k => k < Y && Array.isArray(BY0[k])).sort((a, b) => b - a)[0] || null, legacyOn = !!(state._compExtras && Array.isArray(state._compExtras[KEY]));
  const years = [...new Set([NOWY, NOWY + 1, Y, ...Object.keys(BY0).map(Number).filter(k => Array.isArray(BY0[k]))])].sort((a, b) => a - b);
  const cfg = (L ? riddmasLoyConfig(Y) : riddmasDayConfig(Y)).map(d => Object.assign({}, d)), edited = Array.isArray(BY0[Y]) || (!prevY && legacyOn);
  const push = (why) => { if (typeof logActivity === 'function') logActivity('comp_change', { detail: 'RIDDMAS ' + Y + ' ' + (L ? 'Loyalty ' : '') + 'days: ' + why }); if (typeof saveDemoData === 'function') saveDemoData(); if (typeof saveIndicatorState === 'function') saveIndicatorState(); mountApp(); };
  const save = (why) => { state._compExtras = state._compExtras || {};
    state._compExtras[YKEY] = Object.assign({}, state._compExtras[YKEY]);
    state._compExtras[YKEY][Y] = cfg.map(d => L ? { label: d.label, kind: d.kind, need: Number(d.need) || 0, match: d.match || '', rc: Number(d.rc) || 0 }
      : { label: d.label, kind: d.kind, need: Number(d.need) || 1, over: Number(d.over) || 0, match: d.match || '', months: Number(d.months) || 18, renewals: d.renewals !== false, rc: Number(d.rc) || 0 }); push(why); };
  const BOX = { width: '100%', height: '32px', boxSizing: 'border-box', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const dayN = (d) => 'day ' + (cfg.indexOf(d) + 1);
  const txt = (d, k, ph) => el('input', { type: 'text', value: d[k] == null ? '' : String(d[k]), placeholder: ph || '', 'aria-label': k, class: 'rounded border px-2 text-[12px]', style: BOX, onchange: (e) => { d[k] = e.target.value; save(dayN(d) + ' ' + k); } });
  const num = (d, k) => el('input', { type: 'number', min: '0', value: d[k] == null || d[k] === 0 && k === 'over' ? '' : String(d[k]), placeholder: k === 'over' ? 'any' : '', 'aria-label': k, class: 'rounded border px-2 text-[12px] tabular-nums', style: BOX, onchange: (e) => { d[k] = Number(e.target.value) || 0; save(dayN(d) + ' ' + k); } });
  const dash = () => el('div', { class: 'text-[12px]', style: { color: 'var(--text-subtle)', lineHeight: '32px' } }, '\u2014');
  // Need, with a step down and up beside the box: 1 on a count, 5 on a percent, 250 on a dollar target.
  const stepOf = (d) => ['revenue', 'saved_arr', 'renewal_rev'].includes(d.kind) ? 250 : ['save_pct', 'save_pct_out'].includes(d.kind) ? 5 : 1;
  const nudge = (d, dir) => el('button', { type: 'button', 'data-rm-nudge': dir > 0 ? 'up' : 'down', 'aria-label': (dir > 0 ? 'Raise' : 'Lower') + ' the need', class: 'rounded border text-[13px] font-bold', style: { width: '26px', height: '32px', flex: '0 0 auto', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    onclick: () => { const v = Number(d.need) || 0, st = stepOf(d), nv = Math.max(L ? 0 : 1, v + dir * st); if (nv === v) return; d.need = nv; save(dayN(d) + ' need ' + v + ' to ' + nv); } }, dir > 0 ? '+' : '\u2212');
  const need = (d) => el('div', { class: 'flex items-center', style: { gap: '4px' } }, nudge(d, -1), el('div', { style: { flex: '1 1 0', minWidth: '0' } }, num(d, 'need')), nudge(d, 1));
  // A detail cell: a short label in a fixed slot, then the box, so the boxes line up whatever the label says.
  const withLabel = (label, node) => el('div', { class: 'grid items-center', style: { gridTemplateColumns: '58px minmax(0, 1fr)', columnGap: '6px' } }, el('div', { class: 'text-[11px] text-muted- whitespace-nowrap' }, label), node);
  const detail = (d) => L ? ((d.kind === 'renewals' || d.kind === 'renewal_rev') ? withLabel('source has', txt(d, 'match', 'Renewal - Outbound')) : dash())
    : d.kind === 'sales' ? withLabel('over $', num(d, 'over')) : d.kind === 'pest_initial' ? withLabel('over $', num(d, 'over'))
    : d.kind === 'service' ? withLabel('name has', txt(d, 'match', 'Sentricon')) : d.kind === 'multiyear' ? withLabel('months +', num(d, 'months')) : dash();
  const renew = (d, i) => L || d.kind === 'pest_initial' ? dash()
    : el('label', { class: 'flex items-center gap-1.5 text-[12px] cursor-pointer', style: { height: '32px' } }, el('input', { type: 'checkbox', checked: d.renewals !== false, onchange: (e) => { d.renewals = !!e.target.checked; save('day ' + (i + 1) + ' renewals ' + (d.renewals ? 'in' : 'out')); } }), 'Count');
  const KINDS = L ? RIDDMAS_LOY_KINDS : RIDDMAS_KINDS;
  const cols = '52px minmax(200px, 1.7fr) 210px 132px minmax(190px, 1fr) 84px 110px', hd = (t) => el('div', { class: 'text-[9px] uppercase tracking-wider font-semibold text-muted-' }, t);
  const tog = el('div', { 'data-comp-seg': '1', class: 'inline-flex border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...[['is', 'Inside Sales'], ['loy', 'Loyalty']].map(([k, l]) => el('button', { type: 'button', 'aria-pressed': (L ? 'loy' : 'is') === k ? 'true' : 'false', class: 'px-3 py-1 text-[11px] font-bold whitespace-nowrap',
    style: (L ? 'loy' : 'is') === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._rmEditDept = k; mountApp(); } }, l)));
  return el('div', { class: 'card p-4 flex flex-col gap-3', 'data-riddmas-editor': L ? 'loy' : 'is' },
    el('div', { class: 'flex items-center gap-3 flex-wrap' }, el('div', { class: 'text-sm font-bold' }, 'RIDDMAS \u00b7 day targets'), tog,
      el('select', { 'data-rm-year': String(Y), 'aria-label': 'Year', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { minWidth: '84px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._rmEditYear = Number(e.target.value); mountApp(); } },
        ...years.map(y => { const o = el('option', { value: String(y) }, String(y)); if (y === Y) o.selected = true; return o; })),
      el('span', { class: 'flex-1' }),
      null),
    el('div', { class: 'overflow-x-auto' }, el('div', { style: { minWidth: '1020px' } },
      el('div', { class: 'grid items-center pb-2', style: { gridTemplateColumns: cols, columnGap: '12px' } }, hd('Day'), hd('Shown as'), hd('Counts'), hd('Need'), hd('Detail'), hd('Renewals'), hd('RIDDCOIN')),
      ...cfg.map((d, i) => el('div', { class: 'grid items-center border-t', style: { gridTemplateColumns: cols, columnGap: '12px', padding: '7px 0', borderColor: 'var(--border)' } },
        el('div', { class: 'text-xs font-bold tabular-nums whitespace-nowrap' }, 'Day ' + (i + 1)), txt(d, 'label'),
        el('select', { 'aria-label': 'Counts', class: 'rounded border px-2 text-[12px]', style: Object.assign({}, BOX, { paddingTop: '0', paddingBottom: '0', lineHeight: '30px' }), onchange: (e) => { d.kind = e.target.value; if (!L && d.kind === 'multiyear' && !d.months) d.months = 18; save('day ' + (i + 1) + ' counts ' + d.kind); } },
          ...KINDS.map(([v, l]) => { const o = el('option', { value: v }, l); if (v === d.kind) o.selected = true; return o; })),
        need(d), detail(d), renew(d, i), num(d, 'rc'))))));
}
function riddmasBoard(dept, year, now) {
  if (dept !== 'is') return null;
  const c = OFFICE_COMPS.find(x => x.k === 'riddmas'); if (!c) return null;
  const D = officeCompDates(c, dept, year), days = riddmasDays(D.start), today = officeCompIso(now || new Date());
  const S = officeCompSales(days[0], riddmasWindowEnd(D.start)); if (!S.loaded) return { loaded: false, days };
  const rows = S.rows;
  const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && ['rep_office', 'rep_office_lead'].includes(String(p.role || '')));
  const _rmT = riddmasTargets(year), rcOf = (n) => (_rmT[n - 1] || {}).rc || 0;
  const scored = riddmasScore(rows, reps.map(p => p.id), (id) => riddmasDaysFor(id, D.start), today, rcOf, year).map(r => Object.assign(r, { name: (reps.find(p => p.id === r.rep) || {}).full_name || 'Rep' }))
    .sort((a, b) => b.rc - a.rc || b.rcPending - a.rcPending || String(a.name).localeCompare(String(b.name)));
  return { loaded: true, days, today, rows: scored, sales: rows, start: D.start, end: D.end };
}
// One row of posters as a timeline (per Isaac, Dec 9: "since we can fit all the competitions in one row ... display
// like a timeline with dates above the cards"; then, of three mockups, "i like the dates on a rail but just have one
// rail across the top is all we need"). Over each poster: its start date, and a dot on one rail that runs the row.
// The rail is dark up to today and faint after it. cells: [{ label, at: 'past' | 'now' | 'next', color, node }].
// Columns for a row of cards that sits under the rail: each card as wide as the rail's (per Isaac, Dec 9: "the off
// calendar competitions should be the same size as the all competitions section").
function compRowCols(n, min) { n = Math.max(1, n || 1); return 'repeat(auto-fill, minmax(max(' + (min || 118) + 'px, calc((100% - ' + ((n - 1) * 10) + 'px) / ' + n + ')), 1fr))'; }
// ...and as tall (per Isaac, Dec 9: "the bottom cards still need to match size of the top cards"). The rail's cards
// stretch to the tallest one, so the row under it is given that height once the page is laid out, and again on resize.
function compRowMatchHeight(row, sel) {
  if (!row) return row;
  const fit = () => { const root = row.parentElement, rail = root && root.querySelector('[data-comp-timeline]'); if (!rail) return;
    let h = 0; rail.querySelectorAll(sel).forEach(n => { h = Math.max(h, n.getBoundingClientRect().height); });
    if (h > 0) row.querySelectorAll(sel).forEach(n => { n.style.minHeight = Math.round(h) + 'px'; }); };
  requestAnimationFrame(() => { fit(); setTimeout(fit, 400); });   // again once the display font has loaded
  const onR = () => { if (!row.isConnected) { window.removeEventListener('resize', onR); return; } fit(); }; window.addEventListener('resize', onR);
  return row;
}
function compTimelineRow(cells, min, attrs, now) {
  const MONOF = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" }, GAP = 10;
  // Where today falls on the rail (per Isaac, Dec 9: "put a star of 'Where we are at today' in the year"): in the
  // stretch that starts at the last card already begun, as far along it as today is between that card's start and the
  // next card's start (for the last card, its own end). The rail is dark up to the star. Before the first card it sits at the start of the rail.
  const off = now === false;   // another year is on screen: no star; finished cards are dark, the rest faint
  const n0 = now || new Date(), today = new Date(n0.getFullYear(), n0.getMonth(), n0.getDate()).getTime();
  let at = -1; if (!off) cells.forEach((c, i) => { if (c.start != null && +c.start <= today) at = i; });
  const frac = at < 0 ? 0 : (() => { const a = +cells[at].start, nx = cells.slice(at + 1).find(c => c.start != null), b = nx ? +nx.start : (cells[at].end != null ? +cells[at].end + 864e5 : a + 864e5);
    return Math.max(0, Math.min(1, b > a ? (today - a) / (b - a) : 1)); })();
  // Today is before the first card (Sales Reps out of season): the star sits at the very start of the rail, and the
  // first card's dot moves in beside it, so the star is always on the rail (per Isaac, Dec 9).
  const before = !off && at < 0 && cells.some(c => c.start != null);
  const star = () => { const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('viewBox', '0 0 20 20'); sv.setAttribute('width', 24); sv.setAttribute('height', 24); sv.setAttribute('aria-hidden', 'true');
    const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', 'M10 1.6l2.5 5.3 5.8.7-4.3 4 1.1 5.8L10 14.6 4.9 17.4 6 11.6 1.7 7.6l5.8-.7z'); pa.setAttribute('fill', 'var(--accent)'); pa.setAttribute('stroke', 'var(--bg, #fff)'); pa.setAttribute('stroke-width', '1.5'); pa.setAttribute('stroke-linejoin', 'round'); sv.append(pa); return sv; };
  return el('div', Object.assign({ 'data-comp-timeline': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(' + (min || 118) + 'px, 100%), 1fr))', columnGap: GAP + 'px', rowGap: '18px', minWidth: '0' } }, attrs || {}),
    ...cells.map((c, i) => { const fill = off ? (c.at === 'next' ? 0 : 1) : at < 0 ? 0 : i < at ? 1 : i === at ? frac : 0;
      return el('div', { class: 'flex flex-col', 'data-at': c.at, style: { minWidth: '0' } },
        el('div', { class: 'uppercase tabular-nums truncate', style: Object.assign({ fontSize: '10px', letterSpacing: '.14em', color: c.at === 'now' ? 'var(--text)' : 'var(--text-muted)', fontWeight: c.at === 'now' ? '700' : '400', marginBottom: '6px' }, MONOF) }, c.label || ' '),
        el('div', { style: { position: 'relative', height: '10px', marginBottom: '8px', marginRight: i === cells.length - 1 ? '0' : '-' + GAP + 'px' } },
          el('div', { 'aria-hidden': 'true', style: { position: 'absolute', left: '0', right: '0', top: '4px', height: '2px', background: 'var(--border-2)' } }),
          fill > 0 ? el('div', { 'aria-hidden': 'true', style: { position: 'absolute', left: '0', width: (fill * 100) + '%', top: '4px', height: '2px', background: 'var(--text)' } }) : null,
          el('div', { 'aria-hidden': 'true', style: { position: 'absolute', left: before && i === 0 ? '30px' : '0', top: '0', width: '10px', height: '10px', borderRadius: '50%', boxSizing: 'border-box', border: '2px solid ' + c.color, background: c.at === 'next' ? 'var(--bg, #fff)' : c.color } }),
          i === at || (before && i === 0) ? el('div', { 'data-comp-today': '1', role: 'img', 'aria-label': 'Today', title: 'Today · ' + new Date(today).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            style: { position: 'absolute', top: '-7px', left: before ? '0' : 'max(14px, calc(' + (frac * 100) + '% - 12px))', width: '24px', height: '24px', zIndex: '1' } }, star()) : null),
        c.node); }));
}
function officeCompsCalendar() {
  compTextApply();
  const me = state.profile || {}, role = String(me.role || '');
  const admin = typeof isAdminRole === 'function' && isAdminRole(role);
  if (admin && !state._ocDept) { try { const d = localStorage.getItem('ridd_comps_dept'); if (d === 'loy' || d === 'is') state._ocDept = d; } catch (e) { /* private mode */ } }   // remembered across a refresh, like the tab
  const dept = admin ? (state._ocDept === 'loy' ? 'loy' : 'is') : /loyalty/.test(role) ? 'loy' : 'is';
  const focus = String(state._ocFocus || '');
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const year = Number(state._ocYear) || now.getFullYear();
  const muted = { color: 'var(--text-muted)' };
  const fmtD = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const repsN = (state.allProfiles || []).filter(p => p && p.is_active !== false && (dept === 'loy' ? ['rep_loyalty', 'rep_loyalty_lead'] : ['rep_office', 'rep_office_lead']).includes(String(p.role || ''))).length;
  const seg = (opts, cur, set) => el('div', { 'data-comp-seg': '1', class: 'inline-flex border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([k, l]) => el('button', { class: 'px-3 py-1 text-[11px] font-bold whitespace-nowrap', style: cur === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : muted, onclick: () => { if (cur !== k) { set(k); mountApp(); } } }, l)));
  const chip = (t, bg, fg) => el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-black whitespace-nowrap', style: { background: bg, color: fg } }, t);
  const list = (items) => items.length ? el('ul', { class: 'text-[12px] flex flex-col gap-0.5', style: { paddingLeft: '16px', listStyle: 'disc' } }, ...items.map(t => el('li', {}, t))) : null;
  // After a competition ends (per Isaac, Dec 10): "we generally give a trailing week on everything from the competition
  // ending to get accounts serviced to hit the metrics", then "once a competition finalizes, we need to lock the
  // information for that competition." So: ended → TRAILING WEEK for OFFICE_COMP_TRAIL_DAYS days → FINAL. When one
  // goes final its name, dates, rules and prizes are saved as they stood (admin rule "officeCompFinal", by year and
  // department), and the card is drawn from that copy from then on, so a later change to the competition (a rename,
  // new prizes, new rules for next year) never rewrites a year that is finished. The copy is written the first time
  // an admin opens the page after it goes final.
  const finalStore = ((typeof _adminRules === 'function' && _adminRules()) || {}).officeCompFinal || {}, toLock = [];
  const card = (c0) => {
    const D0 = officeCompDates(c0, dept, year), finalOn = new Date(D0.end.getFullYear(), D0.end.getMonth(), D0.end.getDate() + OFFICE_COMP_TRAIL_DAYS);
    const isFinal = today > finalOn, lockKey = dept + ':' + c0.k, snap = isFinal ? ((finalStore[String(year)] || {})[lockKey] || null) : null;
    const flat = { n: c0.n, blurb: c0.blurb, rules: [...(c0.rules.both || []), ...((c0.k === 'riddmas' && (dept === 'is' || dept === 'loy')) ? riddmasMaskLines(dept === 'loy' ? riddmasLoyRuleLines(year) : riddmasRuleLines(year), dept, year, now) : (c0.rules[dept] || []))], prizes: c0.k === 'riddtopia' ? riddtopiaPrizeLines(dept, { from: officeCompIso(D0.start), to: officeCompIso(D0.end) }) : Array.isArray(c0.prizes) ? c0.prizes : c0.prizes[dept], prizeNote: c0.prizeNote || '', max: (c0.k === 'riddmas' && dept === 'is') ? Math.round(riddmasTargets(year).reduce((t, T) => t + T.rc, 0) / 1000) : (c0.k === 'riddmas' && dept === 'loy') ? Math.round(riddmasLoyConfig(year).reduce((t, d) => t + (Number(d.rc) || 0), 0) / 1000) : typeof c0.max === 'object' ? c0.max[dept] : c0.max, pool: c0.pool || 0, start: officeCompIso(D0.start), end: officeCompIso(D0.end) };
    if (isFinal && !snap && admin) toLock.push([lockKey, Object.assign({ at: officeCompIso(today) }, flat)]);
    const L = snap || flat, c = Object.assign({}, c0, { n: L.n, blurb: L.blurb, prizeNote: L.prizeNote, pool: L.pool });
    const D = snap ? { start: officeCompDay(snap.start), end: officeCompDay(snap.end), seed: D0.seed } : D0, color = dept === 'loy' && c.colorLoy ? c.colorLoy : c.color;
    const live = today >= D.start && today <= D.end, done = today > D.end, trailing = done && !isFinal, seeding = D.seed && today >= D.seed && today < D.start;
    const prizes = L.prizes, max = L.max;
    const rules = L.rules;
    // Bracket sized to the active reps: next power of two, byes to the top seeds.
    const rnN = c.k === 'riddmania' ? riddmaniaRoster(dept, year).length : repsN;   // RIDDMANIA: the reps chosen as competing
    const br = c.bracket ? riddmaniaBracket(rnN) : null;
    const grid = c.bingo && c.bingo[dept] ? el('details', { class: 'mt-1' }, el('summary', { class: 'text-[11px] font-bold cursor-pointer', style: { color: 'var(--accent)' } }, 'Bingo cards'),
      ...c.bingo[dept].map((sq, w) => el('div', { class: 'mt-2' }, el('div', { class: 'text-[10px] uppercase tracking-wider font-bold mb-1', style: muted }, 'Week ' + (w + 1)),
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '3px' } }, ...sq.map(t => el('div', { class: 'text-[9px] text-center rounded', style: { padding: '5px 3px', lineHeight: '1.15', background: t === 'FREE' ? color : 'var(--card-2)', color: t === 'FREE' ? '#1d1d1d' : 'var(--text)', fontWeight: t === 'FREE' ? '900' : '500', border: '1px solid var(--border)' } }, t)))))) : null;
    const dayBefore = new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() - 1);
    const status = live ? 'LIVE' : seeding ? 'SEED ROUND' : trailing ? 'TRAILING WEEK' : done ? (snap ? 'FINAL · LOCKED' : 'FINAL') : '';
    const statusTip = trailing ? 'It has ended. Accounts sold in it can still be serviced through ' + fmtD(finalOn) + ' to count.' : snap ? 'Final. Locked ' + fmtD(officeCompDay(snap.at)) + ': its name, dates, rules and prizes are kept as they stood.' : '';
    const dates = fmtD(D.start) + ' – ' + fmtD(D.end);
    const prizeBlock = () => el('div', { class: 'pt-2 border-t flex flex-col gap-0.5', style: { borderColor: 'var(--border)' } },
      ...prizes.map(([a, b]) => el('div', { class: 'flex items-baseline justify-between gap-x-3 flex-wrap text-[12px]' }, el('span', { style: muted }, a), el('b', { class: 'tabular-nums' }, b))),
      el('div', { class: 'text-[10px]', style: muted }, (c.prizeNote ? c.prizeNote + ' · ' : '') + 'up to ' + fmt.usd0(max) + ' a rep' + (c.pool ? ' · ' + fmt.usd0(c.pool) + ' in all' : '')));
    // What the card used to carry: dates, the one-line blurb, the bracket size, the rules, the bingo cards, the prizes.
    const body = (noDays) => [
      el('div', { class: 'text-[12px] font-bold tabular-nums' }, dates + ', ' + D.start.getFullYear(), trailing ? el('span', { class: 'font-normal', style: muted }, ' · final ' + fmtD(new Date(finalOn.getFullYear(), finalOn.getMonth(), finalOn.getDate() + 1))) : null, D.seed ? el('span', { class: 'font-normal', style: muted }, ' · seed round ' + fmtD(D.seed) + ' – ' + fmtD(dayBefore)) : null),
      el('div', { class: 'text-[12px]', style: muted }, c.blurb),
      br ? el('div', { class: 'text-[12px]' }, el('b', {}, rnN + (c.k === 'riddmania' ? ' competing' : ' active reps')), ' → a ' + br.size + '-rep bracket, ' + br.rounds + ' round' + (br.rounds === 1 ? '' : 's') + (br.byes ? ', ' + br.byes + ' bye' + (br.byes === 1 ? '' : 's') + ' for the top seed' + (br.byes === 1 ? '' : 's') : '')) : null,
      list(noDays ? rules.filter(t => !/^Day \d+ · /.test(t)) : rules), grid, prizeBlock()];
    return { k: c.k, n: c.n, c, color, D, dates, live, done, trailing, seeding, status, statusTip, top: c.k === 'riddtopia' ? 'Team unlock' : prizes && prizes[0] ? prizes[0][1] : '', sub: 'up to ' + fmt.usd0(max) + ' a rep', rules, body };
  };
  const A = OFFICE_COMP_ANNUAL[dept];
  const annual = { k: 'annual', n: A.n, color: A.color, dates: 'January – December', live: false, done: false, status: 'ALL YEAR', statusTip: '', top: A.top, sub: 'for 12 months', rules: A.rules,
    body: () => [el('div', { class: 'text-[12px] font-bold' }, 'January – December ' + year), el('div', { class: 'text-[12px]', style: muted }, A.blurb), list(A.rules),
      el('div', { class: 'pt-2 border-t flex items-baseline justify-between gap-x-3 flex-wrap text-[12px]', style: { borderColor: 'var(--border)' } }, el('span', { style: muted }, 'Winner'), el('b', {}, A.line + ', each rep who qualifies'))] };
  const ordered = OFFICE_COMPS.slice().sort((a, b) => a.mo[dept] - b.mo[dept]), items = [...ordered.map(card), annual];
  // ── Layout (per Isaac, Dec 9: "i actually really like the poster tiles from A but then i like the live hero. Lets
  // do that combination") ── the live competition is one big card on top (the next one up when nothing is live, this
  // year only); every competition is a small poster under it: status, name, dates, top prize. The rules, bingo cards
  // and prize table that used to fill each card open under the posters when one is clicked.
  const HEADR = { fontSize: '13px', fontWeight: '800', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text)' };   // the Revenue Pacer header style (per Isaac, Dec 17 2026)
  const HEADF = { fontFamily: 'var(--font-display)', letterSpacing: '.01em', textTransform: 'uppercase', fontWeight: '400' };
    // The look of the old "Built to break records" poster, kept (per Isaac, Dec 9: "i do like the font and the vibes
    // ... lets try to incorporate that into all the departments"): the display face set huge and tight, numbered mono
    // labels ("01 / Live now"), mono dates, square corners.
    const MONOF = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
    const eyebrow = (t) => el('div', { class: 'text-[11px] uppercase', 'data-comp-eyebrow': '1', style: Object.assign({ letterSpacing: '.22em', color: 'var(--text-muted)' }, MONOF) }, t);
  const onColor = (t, strong) => el('span', { class: 'py-0.5 font-bold whitespace-nowrap', style: Object.assign({ borderRadius: '999px', padding: '2px 8px', fontSize: '10px', letterSpacing: '.14em', background: strong ? '#FFFFFF' : 'rgba(0,0,0,.28)', color: strong ? '#1d1d1d' : '#FFFFFF' }, MONOF) }, t);
  const thisYear = year === now.getFullYear();
  const heroIt = items.find(x => x.live) || (thisYear ? items.filter(x => x.D && today < x.D.start).sort((a, b) => a.D.start - b.D.start)[0] : null) || null;
  const tile = (x) => { const on = focus === x.k, isHero = heroIt && heroIt.k === x.k;
    return el('button', { type: 'button', 'data-oc-tile': x.k, 'aria-pressed': on ? 'true' : 'false', title: x.statusTip || '', class: 'text-left flex flex-col',
      style: { minWidth: '0', minHeight: '138px', borderRadius: 'var(--r-ctl)', flex: '1 1 auto', padding: '12px', gap: '5px', background: x.color, color: '#FFFFFF', cursor: 'pointer', opacity: x.done && !on ? '.45' : '1',
        boxShadow: on ? 'inset 0 0 0 3px var(--text), inset 0 0 0 5px #FFFFFF' : x.live ? 'inset 0 0 0 3px ' + x.color + ', inset 0 0 0 5px #FFFFFF' : undefined },   /* rings drawn inside the card, so every card keeps the same left edge as the big card */
      onclick: () => { state._ocFocus = on ? '' : x.k; mountApp(); } },
      x.status ? el('span', { 'data-oc-final': x.status === 'FINAL · LOCKED' ? 'locked' : x.status === 'FINAL' ? 'open' : null, class: 'self-start' }, onColor(x.status, x.live)) : el('span', { class: 'self-start' }, onColor(isHero ? 'UP NEXT' : 'UPCOMING')),
      el('span', { style: Object.assign({ fontSize: '26px', lineHeight: '.95', overflowWrap: 'normal', wordBreak: 'keep-all' }, HEADF) }, x.n),
      el('span', { class: 'tabular-nums', style: Object.assign({ fontSize: '11px', opacity: '.85' }, MONOF) }, x.dates),
      el('span', { class: 'mt-auto font-bold', style: { fontSize: '12px', lineHeight: '1.2' } }, x.top),
      el('span', { style: { fontSize: '10px', opacity: '.85' } }, x.sub)); };
  // The Inside Sales League sits beside the annual prize (per Isaac, Dec 10 2026: "inside sales league can just go next to
  // golden phone its like a reccurring 2 week competition it doesnt need to be here" — it was a button in the header row).
  // It is not on the calendar, so the card opens the League's own page.
  const leagueTile = dept === 'is' && state.view === 'nrla' ? el('button', { type: 'button', 'data-oc-tile': 'isl', 'data-oc-league': '1', class: 'text-left flex flex-col',
    style: { minWidth: '0', minHeight: '138px', borderRadius: 'var(--r-ctl)', flex: '1 1 auto', padding: '12px', gap: '5px', background: '#1F3B8B', color: '#FFFFFF', cursor: 'pointer' },
    onclick: () => { state._compsOfficeSel = 'isl'; state._compsLanding = false; mountApp(); } },
    el('span', { class: 'self-start' }, onColor('ALL YEAR')),
    el('span', { style: Object.assign({ fontSize: '26px', lineHeight: '.95', overflowWrap: 'normal', wordBreak: 'keep-all' }, HEADF) }, 'INSIDE SALES LEAGUE'),
    el('span', { class: 'tabular-nums', style: Object.assign({ fontSize: '11px', opacity: '.85' }, MONOF) }, 'Two-week rounds')) : null;
  const hero = (() => { const x = heroIt; if (!x) return null;
    const L = x.live ? (officeCompsLive([dept], now).find(v => v.c.k === x.k) || null) : null;
    const startsIn = !x.live ? Math.round((x.D.start - today) / 864e5) : 0;
    const dayN = L && x.c.days ? Number((/(\d+) of/.exec(L.at) || [])[1]) || 0 : 0, isDayNow = !!(L && /^Day /.test(L.at));
    const days = x.c.days ? x.rules.map(t => /^Day (\d+) · (.*) · ([\d,]+ RC)$/.exec(t)).filter(Boolean) : [];
    const right = days.length ? [el('div', { class: 'text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.08em' }, muted) }, 'Daily targets'),
        el('div', { class: 'flex flex-col' }, ...days.map(m => { const n = Number(m[1]), cur = x.live && isDayNow && n === dayN, past = x.live && (n < dayN || (!isDayNow && n <= dayN));
          return el('div', { 'data-oc-day': String(n), 'aria-current': cur ? 'true' : null, class: 'flex items-baseline gap-2 text-[12px] rounded', style: { padding: '3px 6px', background: cur ? 'var(--card-2)' : 'transparent', fontWeight: cur ? '800' : '400', color: past ? 'var(--text-muted)' : 'var(--text)' } },
            el('span', { class: 'tabular-nums shrink-0', style: { width: '44px' } }, cur ? 'Today' : 'Day ' + n), el('span', { class: 'flex-1 min-w-0' }, m[2]), el('span', { class: 'tabular-nums shrink-0' }, m[3])); }))]   /* the rules line and prize table under the days are gone (per Isaac, Dec 9): the RC is on every day and the most a rep can win is on the left */
      : x.body().slice(1);
    return el('div', { 'data-oc-hero': x.k, class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', minWidth: '0' } },
      el('div', { class: 'flex flex-col', style: { background: x.color, color: '#FFFFFF', padding: '28px', gap: '12px', minHeight: '240px' } },
        el('span', { class: 'self-start' }, onColor(x.live ? 'LIVE' + (L ? ' · ' + L.at.toUpperCase() : '') : startsIn === 1 ? 'STARTS TOMORROW' : 'STARTS IN ' + startsIn + ' DAYS', true)),
        el('div', { style: Object.assign({ fontSize: 'clamp(56px, 8vw, 120px)', lineHeight: '.9', userSelect: 'none', WebkitUserSelect: 'none' }, HEADF) }, x.n),
        L && L.line ? el('div', { class: 'font-bold', style: { fontSize: '16px' } }, 'Today: ' + L.line) : el('div', { class: 'font-bold', style: { fontSize: '15px' } }, x.c.blurb),
        el('div', { class: 'tabular-nums', style: Object.assign({ fontSize: '12px', opacity: '.85' }, MONOF) }, x.dates + ', ' + x.D.start.getFullYear() + ' · ' + x.top + ' · ' + x.sub),
        x.c.days ? el('div', { class: 'flex mt-auto', style: { gap: '5px' }, 'aria-hidden': 'true' }, ...Array.from({ length: x.c.days }, (_, i) => el('i', { style: { flex: '1', height: '8px', borderRadius: '0',   /* today's dash is the orange and the dashes are square (per Isaac, Dec 15 2026) */
          background: !x.live ? 'rgba(255,255,255,.28)' : (isDayNow && i + 1 === dayN) ? '#DF643A' : i + 1 <= dayN ? '#FFFFFF' : 'rgba(255,255,255,.28)' } }))) : null),
      el('div', { class: 'flex flex-col gap-2', style: { padding: '16px 18px', minWidth: '0' } }, ...right)); })();
  // RIDDMAS day-by-day (Inside Sales): shown while it is the big card, and when its poster is open.
  const rmShow = (dept === 'is' || dept === 'loy') && ((heroIt && heroIt.k === 'riddmas' && heroIt.live) || focus === 'riddmas' || (items.find(x => x.k === 'riddmas') || {}).trailing);
  // Loyalty's day-by-day table: the board kit, one column per day, a day cell opens the numbers behind it.
  // Admins: apply the RIDDCOIN locked days have earned (riddmasApplyRc). Shown once any day has locked.
  const rmApplyBtn = (d, rows) => { const me = state.profile || {}; if (!rows || typeof isAdminRole !== 'function' || !isAdminRole(String(me.role || ''))) return null;
    const lockedRc = rows.reduce((n, r) => n + (Number(r.rcLocked) || 0), 0); if (!lockedRc) return null;
    // Shows what is already in wallets (per Isaac, Dec 31 2026: "once I apply, mark as done or something so i dont re pay these"). Reads the same
    // RIDDCOIN ledger riddmasApplyRc checks before granting, so it only ever offers what is still owed; once every locked day is paid it is a done chip.
    if (!Array.isArray(state._rcLedger)) { if (typeof loadRiddcoin === 'function' && !state._rcLoading && !state._rcLoadedAt) loadRiddcoin().then((ok) => { if (ok && Array.isArray(state._rcLedger) && typeof mountApp === 'function') mountApp(); }); }
    else {
      const key = riddmasLedgerKey(d, year), paidBy = {};
      for (const r of state._rcLedger) if (String(r.reason || '').startsWith(key)) paidBy[r.user_id] = (paidBy[r.user_id] || 0) + (Number(r.delta) || 0);
      const applied = Object.values(paidBy).reduce((n, v) => n + v, 0), owed = riddmasOwed(rows, paidBy).reduce((n, x) => n + x.owed, 0);
      if (!owed) return el('span', { 'data-oc-rcapply': d, 'data-oc-rcdone': '1', class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: { background: '#E3EBDF', color: '#2E4A2B' },
        title: 'Every locked day is already in the reps\u2019 wallets. New days show a button again once they lock.' }, '\u2713 Applied \u00b7 ' + applied.toLocaleString('en-US') + ' RC');
      if (applied) return el('button', { type: 'button', 'data-oc-rcapply': d, class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap', style: { borderColor: 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
        title: applied.toLocaleString('en-US') + ' RC already applied. This grants only the newly locked days.',
        onclick: (e) => riddmasApplyRc(d, year, rows, e.currentTarget) }, 'Apply ' + owed.toLocaleString('en-US') + ' new RC');
    }
    return el('button', { type: 'button', 'data-oc-rcapply': d, class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap', style: { borderColor: 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
      title: 'Grants each rep the RIDDCOIN their locked days earned, less anything RIDDMAS already granted them this year. Days lock a week after they happen.',
      onclick: (e) => riddmasApplyRc(d, year, rows, e.currentTarget) }, 'Apply RC to wallets'); };
  const rmLoyTable = () => { const B = riddmasLoyBoard(year, now); if (!B) return null;
    const RM = (items.find(x => x.k === 'riddmas') || {}).color || '#1E6B45', G = '#1E6B45', A = '#B45309', X = '#B91C1C';
    if (!B.loaded) return el('div', { 'data-oc-riddmas': 'loading', class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderTop: '4px solid ' + RM } },
      el('div', { class: 'px-4 py-3', style: Object.assign({ lineHeight: '1.05' }, HEADR) }, 'RIDDMAS \u00b7 day by day'), el('div', { class: 'px-4 pb-4 text-[12px]', style: muted }, 'Sales and saves are still loading.'));
    const isPct = (k) => k === 'save_pct' || k === 'save_pct_out', isUsd = (k) => k === 'saved_arr' || k === 'renewal_rev';
    const show = (k, v) => v == null ? '—' : isPct(k) ? Math.round(v) + '%' : isUsd(k) ? fmt.usd0(v) : String(v);
    const openDay = (r, i) => { const x = r.cells[i], d = B.cfg[i], rec = x.rec || { si: 0, so: 0, ai: 0, ao: 0, ci: 0, co: 0 }, sales = (B.salesBy.get(r.rep + '|' + (x.day || B.days[i])) || []).slice().sort((a, b) => b.rev - a.rev);
      const overlay = el('div', { class: 'modal-overlay', 'data-oc-drill-overlay': '1' }), shut = () => { overlay.remove(); document.removeEventListener('keydown', onKey); }, onKey = (e) => { if (e.key === 'Escape' || !overlay.isConnected) shut(); };
      overlay.addEventListener('click', (e) => { if (e.target === overlay) shut(); }); document.addEventListener('keydown', onKey);
      const kv = (l, v) => el('div', {}, el('div', { class: 'text-[10px]', style: muted }, l), el('div', { class: 'text-sm font-bold tabular-nums' }, v));
      const save = RIDDMAS_LOY_SAVE_KINDS.has(d.kind), dName = officeCompDay(B.days[i]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      overlay.append(el('div', { 'data-oc-drill': r.rep + ':' + i, role: 'dialog', 'aria-modal': 'true', class: 'card w-full max-w-4xl my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)', padding: '14px 16px 16px' } },
        el('div', { class: 'flex items-center gap-2 flex-wrap pb-3' }, el('div', { class: 'flex-1 min-w-0 text-[13px] font-bold' }, r.name + ' · Day ' + (i + 1) + ' · ' + d.label + ' · ' + dName),
          el('button', { type: 'button', class: 'rounded-lg border px-2 py-0.5 text-[11px] font-bold', 'aria-label': 'Close', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, onclick: shut }, '✕')),
        save ? el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' } },
            kv('In-contract saves', String(rec.si)), kv('Out-of-contract saves', String(rec.so)), kv('In-contract cancels', String(rec.ci)), kv('Out-of-contract cancels', String(rec.co)),
            kv('Save %', show('save_pct', riddmasLoyValue({ kind: 'save_pct' }, rec).v)), kv('Out-of-contract save %', show('save_pct_out', riddmasLoyValue({ kind: 'save_pct_out' }, rec).v)), kv('Saved ARR', fmt.usd0(rec.ai + rec.ao)), kv('This day', show(d.kind, x.v) + ' against ' + show(d.kind, Number(d.need))))
          : sales.length ? el('div', { class: 'overflow-x-auto' }, cbTable('84px minmax(130px, 1.3fr) minmax(120px, 1.1fr) 96px 104px 112px 64px', ['Customer #', 'Service', 'Source', { t: 'Contract value', align: 'r' }, 'Initial service', 'Status', 'Counts'],
              sales.map(v => { const counts = d.kind === 'upsell_new' ? (v.addon || !v.ren) : (v.ren && (!String(d.match || '').trim() || String(v.src || '').toLowerCase().includes(String(d.match).trim().toLowerCase())));
                return { dim: !counts, cells: [cbNum(v.cust || '—', { left: true }), cbName((v.svc || '—') + (v.addon ? ' · add-on' : v.ren ? ' · renewal' : '')), cbName(v.src || 'No source'), cbNum(fmt.usd0(v.rev)), (() => { const I = officeCompInitCells(v); return cbNum(I.date, { left: true }); })(), (() => { const I = officeCompInitCells(v); return cbNum(I.status, { left: true, color: I.color }); })(), cbNum(counts ? 'Yes' : 'No', { left: true, bold: counts, color: counts ? G : 'var(--text-muted)' })] }; }), 780))
          : el('div', { class: 'text-[12px]', style: muted }, 'No sales by this rep that day.'),
        save ? el('div', { class: 'text-[11px] mt-3', style: muted }, 'Saves are RevHawk saves marked qualified; cancels are the FieldRoutes subscriptions this rep cancelled that day.') : null));
      document.body.append(overlay); };
    // Drawn exactly as the Inside Sales table is (per Isaac, Dec 9: "the loyalty table should look just like the inside
    // sales table. Everything on inside sales and loyalty is essentially the same vibe just different metrics"): the
    // same header and legend, a column per day with its short name, a drawn check or x, the progress while a day is open.
    const mark = (kind, col, size) => { const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), z = size || 14; sv.setAttribute('viewBox', '0 0 16 16'); sv.setAttribute('width', z); sv.setAttribute('height', z); sv.setAttribute('aria-hidden', 'true'); sv.style.display = 'inline-block'; sv.style.verticalAlign = 'middle';
      const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', kind === 'x' ? 'M4 4l8 8M12 4l-8 8' : 'M3 8.5l3.2 3.2L13 4.8'); pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', col); pa.setAttribute('stroke-width', '2.2'); pa.setAttribute('stroke-linecap', 'round'); pa.setAttribute('stroke-linejoin', 'round'); sv.append(pa); return sv; };
    const k$ = (n) => n >= 1000 ? '$' + (Math.round(n / 100) / 10) + 'k' : '$' + n;
    const shortOf = (d) => { const n = Number(d.need) || 0, m = String(d.match || '').replace(/^renewal\s*-\s*/i, '').trim().toLowerCase();
      return d.kind === 'save_pct' ? 'Save % > ' + n : d.kind === 'save_pct_out' ? 'OOC save % > ' + n : d.kind === 'saves_in' ? n + ' in-contract' : d.kind === 'saves_out' ? n + ' out-of-contract' : d.kind === 'saved_arr' ? k$(n) + ' saved ARR'
        : d.kind === 'renewals' ? n + ' ' + (m || 'renewal') + (m && n !== 1 ? ' renewals' : m ? ' renewal' : '') : d.kind === 'renewal_rev' ? k$(n) + ' ' + (m || 'renewal') + ' rev' : 'Upsell / new sale'; };
    const prog = (x) => isPct(x.kind) || isUsd(x.kind) ? show(x.kind, x.v) : (x.v == null ? 0 : x.v) + '/' + x.need;
    const SHOWN = riddmasShownDays('loy', year, now);
    const cell = (x, isToday, r, i) => {
      if (i >= SHOWN) return el('div', { 'data-st': 'future', 'data-oc-locked': '1', class: 'text-center text-[12px]', style: { padding: '7px 2px' } }, el('span', { style: { color: 'var(--border-2)' } }, '·'));
      const inner = x.st === 'hit' ? mark('check', G) : x.st === 'pending' ? mark('check', A)
        : x.st === 'open' ? el('span', { class: 'tabular-nums', style: { color: 'var(--text)' } }, prog(x)) : x.st === 'miss' ? ((x.v || 0) > 0 ? el('span', { class: 'tabular-nums', style: { color: X } }, prog(x)) : mark('x', X, 12))
        : x.st === 'nodata' ? el('span', { style: muted, title: 'Waiting on the save job' }, '—') : el('span', { style: { color: 'var(--border-2)' } }, '·');
      if (x.st === 'future' || x.st === 'nodata') return el('div', { 'data-st': x.st, class: 'text-center text-[12px]', style: { padding: '7px 2px' } }, inner);
      return el('button', { type: 'button', 'data-st': x.st, 'data-oc-cell': r.rep + ':' + i, 'aria-haspopup': 'dialog', class: 'text-center text-[12px]', title: B.cfg[i].label + ' · ' + show(x.kind, x.v) + ' · click for the numbers',
        style: { padding: '7px 2px', cursor: 'pointer', background: isToday ? 'var(--card-2)' : 'transparent' }, onclick: () => openDay(r, i) }, inner); };
    const head = el('div', { class: 'flex items-center gap-2 flex-wrap px-4 py-3' }, el('div', { class: 'flex-1', style: Object.assign({ lineHeight: '1.05', minWidth: '190px' }, HEADR) }, 'RIDDMAS · day by day'),
      ...[['check', 'hit', G], ['check', 'sold, waiting on service', A], ['x', 'missed', X]].map(([g, t, col]) => el('span', { class: 'text-[11px] whitespace-nowrap inline-flex items-center gap-1', style: muted }, mark(g, col, 12), t)), rmApplyBtn('loy', B.loaded ? B.rows : null));
    const _ocPhone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    const cols = _ocPhone ? '112px repeat(10, minmax(50px, 1fr)) minmax(96px, .9fr)' : 'minmax(120px, 1.4fr) repeat(10, minmax(54px, 1fr)) minmax(128px, .9fr)';
    return el('div', { 'data-oc-riddmas': 'loy', class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderTop: '4px solid ' + RM } }, head,
      B.hasSaves ? null : el('div', { 'data-oc-nosaves': '1', class: 'px-4 pb-2 text-[12px]', style: { color: A } }, 'Save days are waiting on the save job: it has not written saves by day yet. Renewal and add-on days are live.',
        (typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role) && typeof _saveRatesKick === 'function') ? el('button', { type: 'button', 'data-oc-savekick': '1', class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap', style: { marginLeft: '10px', borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: (e) => _saveRatesKick(e.currentTarget) }, 'Run the save job now') : null),
      _ocDayGrid(_ocPhone, B, el('div', { style: { overflowX: 'auto' } }, el('div', { style: { minWidth: _ocPhone ? '720px' : '860px' } },
        el('div', { class: 'grid items-end', style: { gridTemplateColumns: cols, borderBottom: '1px solid var(--border)' } },
          el('div', { class: 'stick-l px-4 pb-2 text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.08em' }, muted) }, 'Rep'),
          ...B.days.map((d, i) => el('div', { class: 'text-center pb-2', title: i < SHOWN ? B.cfg[i].label : RIDDMAS_HIDDEN, style: { background: d === B.today ? 'var(--card-2)' : 'transparent', padding: '6px 2px' } },
            el('div', { class: 'text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.06em' }, d === B.today ? {} : muted) }, d === B.today ? 'Today' : 'Day ' + (i + 1)),
            el('div', { 'data-oc-daylabel': String(i + 1), class: 'text-[10px]', style: Object.assign({ lineHeight: '1.15' }, muted) }, i < SHOWN ? shortOf(B.cfg[i]) : 'Hidden'))),
          el('div', { class: 'px-4 pb-2 text-right text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.08em' }, muted) }, 'RC earned')),
        ...(B.rows.length ? B.rows.map(r => el('div', { class: 'grid items-center', style: { gridTemplateColumns: cols, borderBottom: '1px solid var(--border)' } },
          el('div', { class: 'stick-l px-4 text-[12px] font-bold truncate' }, el('span', { class: 'truncate' }, r.name)),
          ...r.cells.map((x, i) => cell(x, (x.day || B.days[i]) === B.today, r, i)),
          el('div', { class: 'px-4 text-right tabular-nums' }, el('div', { class: 'text-[12px] font-black' }, r.rc.toLocaleString('en-US')),
            r.rcPending ? el('div', { class: 'text-[10px] whitespace-nowrap', style: { color: '#B45309' }, title: 'Counts once those accounts are serviced' }, '+' + r.rcPending.toLocaleString('en-US') + ' pending') : null)))
          : [el('div', { class: 'px-4 py-3 text-[12px]', style: muted }, 'No active Loyalty reps.')]))))); };
  const rmTable = (() => { if (!rmShow) return null; if (dept === 'loy') return rmLoyTable(); const B = riddmasBoard(dept, year, now); if (!B) return null;
    const RM = (items.find(x => x.k === 'riddmas') || {}).color || '#1E6B45';
    const SHOWN = riddmasShownDays('is', year, now), short = riddmasDayConfig(year).map((d, i) => i < SHOWN ? riddmasShortOf(d) : 'Hidden');
    // The marks are drawn (per Isaac, Dec 9: the typed x "looks a little janky"), so they are the same in every font.
    const mark = (kind, col, size) => { const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), z = size || 14; sv.setAttribute('viewBox', '0 0 16 16'); sv.setAttribute('width', z); sv.setAttribute('height', z); sv.setAttribute('aria-hidden', 'true'); sv.style.display = 'inline-block'; sv.style.verticalAlign = 'middle';
      const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', kind === 'x' ? 'M4 4l8 8M12 4l-8 8' : 'M3 8.5l3.2 3.2L13 4.8'); pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', col); pa.setAttribute('stroke-width', '2.2'); pa.setAttribute('stroke-linecap', 'round'); pa.setAttribute('stroke-linejoin', 'round'); sv.append(pa); return sv; };
    const G = '#1E6B45', A = '#B45309', X = '#B91C1C';
    const head = el('div', { class: 'flex items-center gap-2 flex-wrap px-4 py-3' }, el('div', { class: 'flex-1', style: Object.assign({ lineHeight: '1.05', minWidth: '190px' }, HEADR) }, 'RIDDMAS · day by day'),
      ...[['check', 'hit and serviced', G], ['check', 'sold, waiting on service', A], ['x', 'missed', X]].map(([g, t, col]) => el('span', { class: 'text-[11px] whitespace-nowrap inline-flex items-center gap-1', style: muted }, mark(g, col, 12), t)), rmApplyBtn('is', B.loaded ? B.rows : null));
    if (!B.loaded) return el('div', { 'data-oc-riddmas': 'loading', class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderTop: '4px solid ' + RM } }, head, el('div', { class: 'px-4 pb-4 text-[12px]', style: muted }, 'Sales are still loading.'));
    const _ocPhone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    const cols = _ocPhone ? '112px repeat(10, minmax(50px, 1fr)) minmax(96px, .9fr)' : 'minmax(120px, 1.4fr) repeat(10, minmax(54px, 1fr)) minmax(128px, .9fr)';
    // Every day that has happened opens its sales (per Isaac, Dec 9: "make all of these drilldowns so we can see their
    // contributions to each day"). A day met on sold accounts that are still waiting on service is a check too, in amber.
    const cell = (x, isToday, r, i) => { const prog = x.money ? fmt.usd0(x.v) : x.v + '/' + x.need;
      if (i >= SHOWN) return el('div', { 'data-st': 'future', 'data-oc-locked': '1', class: 'text-center text-[12px]', style: { padding: '7px 2px' } }, el('span', { style: { color: 'var(--border-2)' } }, '·'));
      const inner = x.st === 'hit' ? mark('check', G) : x.st === 'pending' ? mark('check', A)
        : x.st === 'open' ? el('span', { class: 'tabular-nums', style: { color: 'var(--text)' } }, prog) : x.st === 'miss' ? (x.v > 0 ? el('span', { class: 'tabular-nums', style: { color: X } }, prog) : mark('x', X, 12)) : el('span', { style: { color: 'var(--border-2)' } }, '·');
      const tip = x.st === 'future' ? '' : (x.money ? fmt.usd0(x.v) + ' of ' + fmt.usd0(x.need) : x.v + ' of ' + x.need) + ' sold · ' + (x.money ? fmt.usd0(x.vS) : x.vS) + ' serviced' + (x.lockedPending ? ' · locked after its trailing week, so it counts' : '') + ' · click for the sales';
      if (x.st === 'future') return el('div', { 'data-st': x.st, class: 'text-center text-[12px]', style: { padding: '7px 2px' } }, inner);
      return el('button', { type: 'button', 'data-st': x.st, 'data-oc-cell': r.rep + ':' + i, 'aria-haspopup': 'dialog', class: 'text-center text-[12px]', title: tip,
        style: { padding: '7px 2px', cursor: 'pointer', background: isToday ? 'var(--card-2)' : 'transparent' }, onclick: () => openDay(r, i) }, inner); };
    // The sales behind one rep's day: which ones count toward the target, and which are serviced.
    // A pop-up box, not a table under the table (per Isaac, Dec 9). Closes on the x, a click outside it, or Esc.
    const openDay = (r, i) => { const drill = { rep: r.rep, i }, T = riddmasTargets(year)[i]; if (!T || i >= SHOWN) return;
      const overlay = el('div', { class: 'modal-overlay', 'data-oc-drill-overlay': '1' }), shut = () => { overlay.remove(); document.removeEventListener('keydown', onKey); }, onKey = (e) => { if (e.key === 'Escape' || !overlay.isConnected) shut(); };
      overlay.addEventListener('click', (e) => { if (e.target === overlay) shut(); }); document.addEventListener('keydown', onKey);
      const x = r.cells[drill.i], list = B.sales.filter(v => v.rep === drill.rep && v.day === (x.day || B.days[drill.i])).sort((a, b) => b.rev - a.rev);
      const counts = (v) => T.money ? true : T.hit(v);
      const dc = '84px minmax(120px, 1.2fr) minmax(140px, 1.6fr) 96px 80px 70px 104px 112px 64px', hd = (t, rt) => el('div', { class: 'text-[10px] uppercase font-bold' + (rt ? ' text-right' : ''), style: Object.assign({ letterSpacing: '.06em' }, muted) }, t);
      const dName = officeCompDay(B.days[drill.i]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      overlay.append(el('div', { 'data-oc-drill': drill.rep + ':' + drill.i, role: 'dialog', 'aria-modal': 'true', class: 'card w-full max-w-4xl my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)', padding: '6px 4px 8px' } },
        el('div', { class: 'flex items-center gap-2 flex-wrap px-4 pt-3 pb-2' },
          el('div', { class: 'flex-1 min-w-0 text-[13px] font-bold' }, r.name + ' · Day ' + (drill.i + 1) + ' · ' + short[drill.i] + ' · ' + dName),
          el('span', { class: 'text-[12px] tabular-nums', style: muted }, (T.money ? fmt.usd0(x.v) + ' of ' + fmt.usd0(x.need) : x.v + ' of ' + x.need) + ' sold · ' + (T.money ? fmt.usd0(x.vS) : x.vS) + ' serviced'),
          el('button', { type: 'button', class: 'rounded-lg border px-2 py-0.5 text-[11px] font-bold', 'aria-label': 'Close', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, onclick: shut }, '✕')),
        list.length ? el('div', { style: { overflowX: 'auto' } }, el('div', { class: 'px-4 pb-3', style: { minWidth: '940px' } },
          el('div', { class: 'grid gap-x-3 pb-1', style: { gridTemplateColumns: dc, borderBottom: '1px solid var(--border)' } }, hd('Customer #'), hd('Customer'), hd('Service'), hd('Contract value', true), hd('Initial', true), hd('Term', true), hd('Initial service'), hd('Status'), hd('Counts')),
          ...list.map(v => el('div', { class: 'grid gap-x-3 items-center text-[12px]', style: { gridTemplateColumns: dc, borderBottom: '1px solid var(--border)', padding: '5px 0', opacity: counts(v) ? '1' : '.6' } },
            el('div', { class: 'tabular-nums' }, v.cust || '—'), el('div', { class: 'truncate' }, v.custName || '—'),
            el('div', { class: 'truncate', title: v.svc }, (v.svc || '—') + (v.addon ? ' · add-on' : v.ren ? ' · renewal' : '') + (v.combo ? ' + Mosquito' : '')),
            el('div', { class: 'tabular-nums text-right' }, fmt.usd0(v.rev)), el('div', { class: 'tabular-nums text-right' }, v.addon ? '—' : fmt.usd0(v.init)), el('div', { class: 'tabular-nums text-right' }, v.addon ? '—' : v.months > 1 ? v.months + ' mo' : 'one-time'),
            (() => { const I = officeCompInitCells(v); return el('div', { class: 'tabular-nums whitespace-nowrap' }, I.date); })(),
            (() => { const I = officeCompInitCells(v); return el('div', { class: 'whitespace-nowrap', style: { color: v.serviced ? G : I.color, fontWeight: '700' } }, v.serviced && !/completed|add-on/i.test(I.status) ? 'Serviced' : I.status); })(),
            el('div', {}, counts(v) ? mark('check', v.serviced ? G : A, 13) : el('span', { style: muted }, '—'))))))
          : el('div', { class: 'px-4 pb-3 text-[12px]', style: muted }, 'No sales that day.')));
      document.body.append(overlay); };
    return el('div', { 'data-oc-riddmas': '1', class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderTop: '4px solid ' + RM } }, head,
      _ocDayGrid(_ocPhone, B, el('div', { style: { overflowX: 'auto' } }, el('div', { style: { minWidth: _ocPhone ? '720px' : '860px' } },
        el('div', { class: 'grid items-end', style: { gridTemplateColumns: cols, borderBottom: '1px solid var(--border)' } },
          el('div', { class: 'stick-l px-4 pb-2 text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.08em' }, muted) }, 'Rep'),
          ...B.days.map((d, i) => el('div', { class: 'text-center pb-2', style: { background: d === B.today ? 'var(--card-2)' : 'transparent', padding: '6px 2px' } },
            el('div', { class: 'text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.06em' }, d === B.today ? {} : muted) }, d === B.today ? 'Today' : 'Day ' + (i + 1)),
            el('div', { 'data-oc-daylabel': String(i + 1), class: 'text-[10px]', style: Object.assign({ lineHeight: '1.15' }, muted) }, short[i]))),
          el('div', { class: 'px-4 pb-2 text-right text-[10px] uppercase font-bold', style: Object.assign({ letterSpacing: '.08em' }, muted) }, 'RC earned')),
        ...(B.rows.length ? B.rows.map(r => el('div', { class: 'grid items-center', style: { gridTemplateColumns: cols, borderBottom: '1px solid var(--border)' } },
          el('div', { class: 'stick-l px-4 text-[12px] font-bold truncate' }, el('span', { class: 'truncate' }, r.name)),
          ...r.cells.map((x, i) => cell(x, (x.day || B.days[i]) === B.today, r, i)),
          el('div', { class: 'px-4 text-right tabular-nums' }, el('div', { class: 'text-[12px] font-black' }, r.rc.toLocaleString('en-US')),
            r.rcPending ? el('div', { class: 'text-[10px] whitespace-nowrap', style: { color: '#B45309' }, title: 'Counts once those accounts are serviced' }, '+' + r.rcPending.toLocaleString('en-US') + ' pending') : null)))
          : [el('div', { class: 'px-4 py-3 text-[12px]', style: muted }, 'No active Inside Sales reps.')]))))); })();
  // Drawn with the board kit the Sales Rep boards use (per Isaac, Dec 9: "follow a similar trend for office staff too"):
  // a podium for the top three, then the ranked list. The numbers are officeCompBoard's, unchanged.
  // RIDDTOPIA's board: the team's number, the ladder with a tick at each tier, what every rep has earned, and who brought what.
  const riddtopiaView = (x) => { if (year < 2027) return el('div', { 'data-oc-board': 'riddtopia-old', class: 'text-[12px]', style: muted }, 'RIDDTOPIA ran as bingo cards through ' + year + ', checked off by hand. The team unlock starts January 2027.');   // the format changed for 2027 (per Isaac, Dec 9); an earlier year is not re-scored on it
    const B = riddtopiaBoard(dept, year, now); if (!B) return null;
    if (!B.loaded) return el('div', { 'data-oc-board': 'loading', class: 'text-[12px]', style: muted }, dept === 'loy' ? 'Saves are still loading.' : 'Close rates are still loading.');
    const pct = B.unit === 'pct', G = '#1E6B45', A = '#B45309', show = (v) => v == null ? '—' : pct ? (Math.round(v * 10) / 10) + '%' : fmt.usd0(v);
    const top = B.tiers[B.tiers.length - 1], lo = pct ? Math.max(0, B.tiers[0].need - (top.need - B.tiers[0].need)) : 0, span = Math.max(1e-9, top.need - lo), at = (v) => Math.max(0, Math.min(1, ((Number(v) || 0) - lo) / span));
    const rail = el('div', { 'data-rt-rail': '1', style: { position: 'relative', height: '56px', marginTop: '6px' } },
      el('div', { style: { position: 'absolute', left: '0', right: '0', top: '8px', height: '14px', background: 'var(--card-2)', borderRadius: '999px', overflow: 'hidden' } }, el('div', { style: { height: '100%', width: (at(B.value) * 100) + '%', background: 'var(--cbc)' } })),
      ...B.tiers.map((t, i) => el('div', { title: (i === B.tiers.length - 1 ? 'Utopia' : 'Tier ' + (i + 1)) + ' · ' + show(t.need) + ' · ' + Math.round(t.rc).toLocaleString('en-US') + ' RC each', style: { position: 'absolute', left: (at(t.need) * 100) + '%', top: '0', transform: 'translateX(' + (i === B.tiers.length - 1 ? '-100%' : '-50%') + ')', display: 'flex', flexDirection: 'column', alignItems: i === B.tiers.length - 1 ? 'flex-end' : 'center' } },
        el('div', { style: { width: '3px', height: '30px', background: t.hit ? G : 'var(--text-muted)' } }),
        el('div', { class: 'whitespace-nowrap tabular-nums', style: Object.assign({ fontSize: '10px', marginTop: '3px', fontWeight: t.hit ? '700' : '400', color: t.hit ? G : 'var(--text-muted)' }, CB_MONO) }, (t.hit ? '✓ ' : '') + show(t.need) + (t.goal ? ' · goal' : '')))));
    const need = B.next ? (pct ? (B.value == null ? null : Math.round((B.next.need - B.value) * 10) / 10 + ' pts') : fmt.usd0(B.next.need - B.value)) : null;
    return el('div', { 'data-oc-board': 'riddtopia' }, cbWrap(x.color,
      cbEyebrow('The team · ' + (dept === 'loy' ? 'save %' : 'close rate') + (B.pulledAt && pct ? (dept === 'loy' ? ' · saves as of ' : ' · calls as of ') + new Date(B.pulledAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')),
      el('div', { class: 'flex items-end flex-wrap', style: { gap: '18px' } },
        el('div', { style: Object.assign({ fontSize: '56px', color: 'var(--cbc)' }, CB_DISP) }, show(B.value)),
        el('div', { style: Object.assign({ fontSize: '12px', color: 'var(--text-muted)', paddingBottom: '8px' }, CB_MONO) },
          dept !== 'loy' ? B.sold + ' sold · ' + B.qualified + ' qualified' : pct ? B.saves + ' saves · ' + B.cancels + ' cancels' : (B.expected ? 'of ' + fmt.usd0(B.expected) + ' expected · ' + Math.round((B.value || 0) / B.expected * 100) + '%' + (B.pending > 0.5 ? ' · ' : '') : '') + (B.pending > 0.5 ? '+' + fmt.usd0(B.pending) + ' sold, waiting on service' : B.expected ? '' : 'serviced')),
        el('span', { class: 'flex-1' }),
        el('div', { class: 'text-right', style: CB_MONO }, el('div', { style: { fontSize: '20px', fontWeight: '700', color: B.rc ? G : 'var(--text)' } }, Math.round(B.rc).toLocaleString('en-US') + ' RC'),
          el('div', { class: 'uppercase', style: { fontSize: '10px', letterSpacing: '.12em', color: 'var(--text-muted)' } }, 'unlocked for each rep' + (B.next && need ? ' · ' + need + ' to the next' : B.next ? '' : ' · Utopia reached')))),
      rail,
      B.noJob ? el('div', { class: 'text-[12px]', style: { color: A } }, (dept === 'loy' ? 'Waiting on the save job: it has not written saves by day yet.' : 'Waiting on the close-rate job: it has not written these two weeks yet.')) : null,
      B.rows.length ? cbTable(pct ? '40px minmax(140px, 1.4fr) 90px 90px 100px' : '40px minmax(140px, 1.4fr) 80px minmax(140px, 1fr) 120px',
        dept !== 'loy' ? ['#', 'Rep', { t: 'Sold', align: 'r' }, { t: 'Qualified', align: 'r' }, { t: 'Close rate', align: 'r' }] : pct ? ['#', 'Rep', { t: 'Saves', align: 'r' }, { t: 'Cancels', align: 'r' }, { t: 'Save %', align: 'r' }] : ['#', 'Rep', { t: 'Sales', align: 'r' }, { t: 'Share of the team', align: 'l' }, { t: 'New revenue', align: 'r' }],
        B.rows.map((r, i) => ({ cells: dept !== 'loy' ? [cbRank(i + 1, false), cbName(r.name), cbNum(String(r.sold)), cbNum(String(r.qualified)), cbNum(show(r.v), { bold: true })] : pct ? [cbRank(i + 1, false), cbName(r.name), cbNum(String(r.saves)), cbNum(String(r.cancels)), cbNum(show(r.v), { bold: true })]
          : [cbRank(i + 1, false), cbName(r.name), cbNum(String(r.n)), el('div', { title: B.value > 0 ? Math.round(r.v / B.value * 100) + '% of the team' : '' }, el('div', { style: { height: '8px', background: 'var(--card-2)', borderRadius: '999px', overflow: 'hidden' } }, el('div', { style: { height: '100%', width: (B.value > 0 ? r.v / B.value * 100 : 0) + '%', background: 'var(--cbc)' } }))),
            el('div', {}, cbNum(fmt.usd0(r.v), { bold: true }), r.pending > 0.5 ? el('div', { class: 'text-right whitespace-nowrap', style: Object.assign({ fontSize: '10px', color: A }, CB_MONO) }, '+' + fmt.usd0(r.pending) + ' pending') : null)] })), 520)
        : el('div', { class: 'text-[12px]', style: muted }, dept === 'loy' ? 'No active Loyalty reps.' : (B.noJob ? '' : 'No Inside Sales reps with qualified leads yet.')))); };
  const boardOf = (x) => { if (x.k === 'riddtopia') return riddtopiaView(x); const B = officeCompBoard(x.k, dept, year, now); if (!B) return null;
    if (!B.loaded) return el('div', { 'data-oc-board': 'loading', class: 'text-[12px]', style: muted }, 'Sales are still loading.');
    const TONE = { good: '#1E6B45', wait: '#B45309', place: 'var(--text)' }, n = B.cols.length, w = n > 6 ? 70 : 96;
    const cols = '40px minmax(130px, 1.3fr) repeat(' + n + ', minmax(' + (B.wide ? 240 : w) + 'px, ' + (B.wide ? '2.4fr' : '1fr') + ')) minmax(120px, 1fr)';
    const pacer = (cl) => el('div', { 'data-oc-pacer': '1', title: 'Bar: the year so far against the minimum. Tick: an even pace through the year, today.' },
      el('div', { style: { position: 'relative', height: '10px', background: 'var(--card-2)' } }, el('div', { style: { height: '100%', width: (cl.bar.pct * 100) + '%', background: cl.tone === 'good' ? TONE.good : 'var(--cbc)' } }),
        el('i', { style: { position: 'absolute', top: '-4px', bottom: '-4px', left: 'calc(' + (cl.bar.pace * 100) + '% - 1px)', width: '2px', background: 'var(--text)' } })),
      el('div', { class: 'flex justify-between whitespace-nowrap', style: Object.assign({ fontSize: '11px', marginTop: '4px', gap: '10px' }, CB_MONO) }, el('span', { style: { fontWeight: cl.tone ? '700' : '400', color: TONE[cl.tone] || 'inherit' } }, cl.t), cl.sub ? el('span', { style: { color: cl.bar.ok ? TONE.good : TONE.wait } }, cl.sub) : null));
    const lead = B.noPodium ? [] : B.rows.filter(r => (r.sort || 0) > 0).slice(0, 3);
    return el('div', { 'data-oc-board': x.k }, cbWrap(x.color,
      lead.length ? cbPodium(lead.map((r, i) => ({ rank: i + 1, name: r.name, sub: r.totalSub || '', big: r.total, label: B.totalLabel }))) : null,
      B.rows.length ? cbTable(cols, ['#', 'Rep', ...B.cols.map(t => ({ t, align: B.wide ? 'l' : 'r' })), { t: B.totalLabel, align: 'r' }],
        B.rows.map((r, i) => ({ cells: [cbRank(i + 1, i < 3 && (r.sort || 0) > 0), cbName(r.name),
          ...r.cells.map(cl => cl.bar ? pacer(cl) : el('div', { 'data-tone': cl.tone || null }, cbNum(cl.t, { bold: !!cl.tone, color: TONE[cl.tone] || 'inherit' }), cl.sub ? el('div', { class: 'text-right whitespace-nowrap', style: Object.assign({ fontSize: '10px', color: 'var(--text-muted)' }, CB_MONO) }, cl.sub) : null)),
          el('div', {}, cbNum(r.total, { bold: true, big: true }), r.totalSub ? el('div', { class: 'text-right whitespace-nowrap', style: Object.assign({ fontSize: '10px', color: '#B45309' }, CB_MONO) }, r.totalSub) : null)] })), 300 + n * (B.wide ? 240 : w))
        : el('div', { class: 'py-3 text-[12px]', style: muted }, 'No active Inside Sales reps.'))); };
  const focusIt = focus ? items.find(x => x.k === focus) : null;
  const detail = focusIt && !(heroIt && heroIt.k === focusIt.k) ? el('div', { 'data-oc-detail': focusIt.k, class: 'overflow-hidden', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderLeft: '6px solid ' + focusIt.color } },
    el('div', { class: 'flex items-center gap-2 px-4 pt-3' }, el('div', { class: 'flex-1 min-w-0', style: Object.assign({ fontSize: '20px', lineHeight: '1.05' }, HEADF) }, focusIt.n),
      el('button', { type: 'button', class: 'rounded-lg border px-2 py-0.5 text-[11px] font-bold', 'aria-label': 'Close', style: { borderColor: 'var(--border-2)' }, onclick: () => { state._ocFocus = ''; mountApp(); } }, '✕')),
    (() => { const b = boardOf(focusIt); return b ? el('div', { class: 'px-4 pt-3' }, b) : null; })(),
    el('div', { class: 'flex flex-col gap-2 px-4 pb-4 pt-3', style: { maxWidth: '760px' } }, ...focusIt.body())) : null;
  // Save the copies for anything that went final since an admin last looked (once, after the cards are drawn).
  const _lockOnce = state._ocLockTried || (state._ocLockTried = {}), _lockId = year + ':' + dept;   // one try a visit, so a copy that cannot be saved never loops the page
  if (toLock.length && !_lockOnce[_lockId] && typeof _setAdminRule === 'function') { _lockOnce[_lockId] = true; const all = Object.assign({}, finalStore), Y = Object.assign({}, all[String(year)] || {}); toLock.forEach(([k, v]) => { Y[k] = v; }); all[String(year)] = Y;
    setTimeout(() => { try { _setAdminRule('officeCompFinal', all); if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); mountApp(); } catch (e) { /* locks on the next visit */ } }, 0); }
  const years = (() => { const cy = now.getFullYear(), ys = []; for (let y = Math.min(year, 2026); y <= Math.max(year, cy + 1); y++) ys.push(y); return ys; })();
  // No horizontal slider (per Isaac, Dec 1): the block never grows past its container, and long words break.
  return el('div', { class: 'flex flex-col gap-3', style: { minWidth: '0', maxWidth: '100%', overflowX: 'hidden', overflowWrap: 'anywhere' } },
    el('div', { class: 'flex items-center gap-3 flex-wrap' },
      // Back to the dashboard (per Isaac, Dec 10: "if they click on the competition they can click back to the sales
      // dashboard"): shown when the page was opened from a live competition card, and takes them back where they were.
      state._ocBack && state._ocBack !== 'competitions' && state._ocBack !== 'nrla' ? el('button', { type: 'button', 'data-oc-back': '1', class: 'border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: { borderColor: 'var(--border-2)', borderRadius: 'var(--r-ctl)' },   /* rounded like every other button (per Isaac, Dec 10) */
        onclick: () => { const v = state._ocBack; state._ocBack = null; state._ocFocus = ''; state.view = v; mountApp(); } }, '\u2190 Dashboard') : null,
      // The "Inside Sales competitions · 2026" title is gone (per Isaac, Dec 9: the switch and the year on the right
      // already say it). The first section's label takes its place, so the row lines up with everything under it.
      eyebrow('01 / ' + (hero ? (heroIt.live ? 'Live now' : 'Up next') : 'All competitions')),
      el('span', { class: 'flex-1' }),   // the sentence that sat here is gone (per Isaac, Dec 10)
      admin ? seg([['is', 'Inside Sales'], ['loy', 'Loyalty']], dept, (k) => { state._ocDept = k; try { localStorage.setItem('ridd_comps_dept', k); } catch (e) { /* private mode */ } state._ocFocus = ''; if (/^oc:/.test(String(state._compsOfficeSel || ''))) state._compsOfficeSel = 'oc:' + k + ':'; }) : null,
      // A year dropdown in place of the two arrows (per Isaac, Dec 10): 2026, when the calendar began, through next year.
      el('select', { 'data-oc-year': '1', class: 'border px-2 py-1 text-[11px] font-bold', 'aria-label': 'Year', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._ocYear = Number(e.target.value); mountApp(); } },
        ...years.map(y => el('option', { value: String(y), selected: y === year }, String(y))))),
    // One row (per Isaac, Dec 10: "make those cards small enough so they all fit on one row ... you can just make them
    // vertically taller"): every card is narrow and as tall as it needs; on a screen too narrow for that they wrap.
    hero,
    // The ticker under the live competition: RIDDMAS standings by RIDDCOIN earned (Inside Sales). Other competitions get one when they have a standings list to read.
    (() => { try { if (heroIt && heroIt.live && heroIt.k === 'riddmas' && dept === 'is' && typeof riddmasBoard === 'function') { const B = riddmasBoard('is', year, now); if (B && B.loaded && Array.isArray(B.rows)) return compTicker(B.rows.map(r => r.name + ' ' + Math.round(r.rc).toLocaleString('en-US') + ' RC' + (r.rcPending ? ' +' + Math.round(r.rcPending).toLocaleString('en-US') + ' pending' : '')), B.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' \u2013 ' + B.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' \u00b7 RIDDCOIN earned'); } } catch (e) { /* no ticker */ } return null; })(),
    rmTable,
    (heroIt && heroIt.k === 'riddtopia' && (heroIt.live || heroIt.trailing) && focus !== 'riddtopia') ? el('div', { 'data-oc-riddtopia': '1', style: { borderRadius: 'var(--r-card)', background: 'var(--card)', border: '1px solid var(--border)', borderTop: '4px solid ' + heroIt.color, padding: '12px 14px 14px' } }, riddtopiaView(heroIt)) : null,
    hero ? eyebrow('02 / All competitions') : null,
    compTimelineRow(items.filter(x => x.k !== 'annual').map(x => ({ label: x.D ? x.D.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + (x.live ? ' \u00b7 now' : '') : 'All year', at: x.live ? 'now' : x.D && today > x.D.end ? 'past' : 'next', start: x.D ? x.D.start : null, end: x.D ? x.D.end : null, color: x.color, node: tile(x) })), 150, { 'data-oc-grid': '1' }, year === now.getFullYear() ? now : false),
    // The annual prize is not a date on the rail, so it sits on the next row down (per Isaac, Dec 9).
    eyebrow((hero ? '03' : '02') + ' / All year'),
    compRowMatchHeight(el('div', { 'data-oc-annual': '1', style: { display: 'grid', gridTemplateColumns: compRowCols(items.filter(x => x.k !== 'annual').length), gap: '10px', minWidth: '0' } }, tile(annual), leagueTile), '[data-oc-tile]'),
    detail);
}

// The calendar competitions as entries for the Competitions landing page (Office Staff tab): this year's, in calendar
// order, for the viewer's department — both departments for an admin. occ = { start, end } while one is live.
// ── Live competitions on the Office Staff dashboard (per Isaac, Dec 10 2026) ──
// "Once a competition is LIVE, those competitions make their way on to the sales dashboard so they are visible to the
// reps. So RIDDMAS would be visible right now." A competition is live from its start date through its end date on
// the calendar above. A rep sees their own department's; an admin sees both. Each one says where it is (day, week or
// month of how many), when it ends, and for a day-by-day competition today's target. Nothing is scored here.
function officeCompsLive(depts, now) {
  compTextApply();
  now = now || new Date(); const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), year = today.getFullYear(), out = [];
  const _me = (typeof state !== 'undefined' && state && state.profile) || null, _meAdmin = !!_me && typeof isAdminRole === 'function' && isAdminRole(String(_me.role || ''));
  for (const d of depts) for (const c of OFFICE_COMPS) { const D = officeCompDates(c, d, year);
    let _own = null; if (c.k === 'riddmas' && _me && !_meAdmin && typeof riddmasDaysFor === 'function') { const mine = riddmasDaysFor(_me.id, D.start), def = riddmasDays(D.start); if (mine.join() !== def.join()) _own = mine; }
    const _ownEnd = _own && _own.length ? new Date(_own[_own.length - 1] + 'T00:00') : null;
    if (today < D.start || today > (_ownEnd && _ownEnd > D.end ? _ownEnd : D.end)) continue;
    const gone = Math.round((today - D.start) / 864e5); let at = '', line = '';
    if (c.days) { let n = 0; for (let k = 0; k <= gone; k++) { const w = new Date(D.start.getFullYear(), D.start.getMonth(), D.start.getDate() + k).getDay(); if (w >= 1 && w <= 5) n++; }
      let wd = today.getDay() >= 1 && today.getDay() <= 5;
      // A rep on their own days (riddmasDaysFor) reads their own day number, and no target on a day they are off.
      if (c.k === 'riddmas' && _own) { const tI = officeCompIso(today); n = _own.filter(x => x <= tI).length; wd = _own.includes(tI); }
      at = wd ? 'Day ' + Math.min(n, c.days) + ' of ' + c.days : n + ' of ' + c.days + ' days done';
      line = wd ? String(((c.k === 'riddmas' && d === 'is') ? riddmasRuleLines(year) : (c.k === 'riddmas' && d === 'loy') ? riddmasLoyRuleLines(year) : ((c.rules && c.rules[d]) || []))[n - 1] || '').replace(/^Day \d+ \u00b7 /, '') : ''; }
    else if (c.months) at = 'Month ' + Math.min(c.months, (today.getFullYear() - D.start.getFullYear()) * 12 + today.getMonth() - D.start.getMonth() + 1) + ' of ' + c.months;
    else at = 'Week ' + Math.min(c.weeks, Math.floor(gone / 7) + 1) + ' of ' + c.weeks;
    out.push({ c, dept: d, start: D.start, end: D.end, at, line }); }
  return out;
}
// The ticker under a live competition (per Isaac, Dec 15 2026: the strip from whyridd.com's Competitions page; "lets
// add it and ill take things off if needed"). A row of mono capitals that slides sideways: the standings, one item per
// rep. It is decoration over numbers already on the page, so it is hidden from screen readers, stops on hover, and
// stands still for anyone who has asked their device for less motion. No items = no strip.
// label (optional): what the numbers cover and over which days, e.g. "Round 11 · Dec 2 – Dec 15 · passed revenue" (per
// Isaac, Dec 15 2026: "How can we tell what time period that is over though?"). It leads every pass of the strip, in orange.
function compTicker(items, label) {
  if (label == null && items && items.label) label = items.label;
  items = (items || []).filter(Boolean); if (!items.length) return null;
  const run = () => el('span', { class: 'rm-tick-run' }, label ? el('b', { class: 'rm-tick-lab' }, String(label)) : null, ...items.map(t => el('b', {}, String(t))));
  return el('div', { class: 'rm-tick', 'data-comp-ticker': String(items.length), 'aria-hidden': 'true' }, el('div', { class: 'rm-tick-track', style: { animationDuration: Math.max(24, items.length * 5) + 's' } }, run(), run()));
}
function officeCompsLiveCard() {
  compTextApply();
  const role = String((state.profile && state.profile.role) || ''), admin = typeof isAdminRole === 'function' && isAdminRole(role);
  const depts = admin ? ['is', 'loy'] : [/loyalty/.test(role) ? 'loy' : 'is'], live = officeCompsLive(depts);
  const md = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // A small poster, like the ones on the Competitions tab (per Isaac, Dec 10 2026: "we can utilize more of the poster feel
  // for the competition on the sales dashboard, like we have the poster on the competition tab"): the competition's
  // colour as the card, the name in the display face, a mono pill, the line that matters today, and a bar or one pip a
  // day. One card per department, with a picker in its corner (same day: "we have a little dropdown on the competition
  // cards on the sales dashboard so reps can choose the competition they want to view"): the Inside Sales League shows
  // first for Inside Sales ("the default that almost always shows"), then whatever is live on the calendar, then the
  // annual prize. The pick is remembered on the device.
  const DISP = { fontFamily: 'var(--font-display)', letterSpacing: '.01em', textTransform: 'uppercase', fontWeight: '400' }, MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('ridd_dash_comp') || '{}') || {}; } catch (e) { saved = {}; }
  const picks = Object.assign({}, saved, state._dashComp || {});
  const pill = (t, bg, fg) => el('span', { class: 'font-bold whitespace-nowrap', style: Object.assign({ borderRadius: '999px', padding: '2px 9px', fontSize: '10px', letterSpacing: '.14em', background: bg || '#FFFFFF', color: fg || '#1d1d1d' }, MONO) }, t);
  const go = (d, sel, landing) => { state._ocBack = state.view; state.view = 'nrla'; state._compsRepTypeTab = 'Office Staff'; state._ocDept = d; state._compsOfficeSel = sel; state._compsLanding = landing; state._compsDirect = landing === false; mountApp(); };
  // Every competition's card is the same height, so picking another one in the corner does not move the page (per
  // Isaac, Dec 11 2026: "i want to make sure theyre the same size in height. Inside sales league is larger than RIDDMAS").
  // The height is the tallest card's (the League); the last line of a shorter card sits at the foot.
  // Dec 12 2026, Isaac, from his phone: the two cards "take up the entire first screen ... you can now have the cards
  // fit to their individual sizes too". So no fixed height any more: a card is as tall as what is on it. Side by side
  // on a wide screen the two still line up, because the row stretches them to the taller one.
  const shell = (d, key, color, title, onclick, kids, picker) => { const tick = kids.tick; kids = kids.filter(Boolean); const last = kids[kids.length - 1]; if (last && kids.length > 2 && last.style) last.style.marginTop = 'auto';
    return _shell(d, key, color, title, onclick, kids, picker, tick); };
  const _shell = (d, key, color, title, onclick, kids, picker, tick) => el('div', { 'data-live-comp': d + ':' + key, style: { position: 'relative', flex: '1 1 320px', minWidth: '0', display: 'flex', flexDirection: 'column' } },
    el('button', { type: 'button', class: 'text-left flex flex-col min-w-0', title, onclick,
      style: { flex: '1 1 auto', padding: '16px 18px', gap: '8px', borderRadius: 'var(--r-card)', background: color, color: '#FFFFFF', cursor: 'pointer', border: '0', boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,.08))' } }, ...kids),
    picker, compTicker(tick));
  // (The department's name beside the pill is gone for admins: the department is the dropdown in the corner now.)
  const head = (d, ...left) => el('div', { class: 'flex items-center gap-2 flex-wrap', style: { paddingRight: '200px', minHeight: admin ? '38px' : '26px' } }, ...left);
  const name = (t) => el('span', { style: Object.assign({ fontSize: 'clamp(34px, 5vw, 52px)', lineHeight: '.92' }, DISP) }, t);
  const _head0 = (...a) => head(...a);   // the outer head, for a card that adds its own pill
  const calCard = (x, picker) => { const color = x.dept === 'loy' && x.c.colorLoy ? x.c.colorLoy : x.c.color;
    const m = /^Day (\d+) of (\d+)/.exec(String(x.at || '')), dayN = m ? Number(m[1]) : 0, days = Number(x.c.days) || (m ? Number(m[2]) : 0);
    // The click goes to 'nrla', the Competitions tab itself, so the Sales tabs are not carried along (per Isaac, Dec 10).
    let _tk = null; if (x.c.k === 'riddmas' && x.dept === 'is' && typeof riddmasBoard === 'function') { try { const B = riddmasBoard('is', new Date().getFullYear(), new Date()); if (B && B.loaded && Array.isArray(B.rows)) _tk = Object.assign(B.rows.map(r => r.name + ' ' + Math.round(r.rc).toLocaleString('en-US') + ' RC' + (r.rcPending ? ' +' + Math.round(r.rcPending).toLocaleString('en-US') + ' pending' : '')), { label: md(B.start) + ' \u2013 ' + md(B.end) + ' \u00b7 RIDDCOIN earned' }); } catch (e) { _tk = null; } }
    return shell(x.dept, x.c.k, color, x.c.blurb + ' Open it in Competitions.', () => go(x.dept, 'oc:' + x.dept + ':' + x.c.k, true), Object.assign([
      head(x.dept, pill('LIVE' + (x.at ? ' · ' + String(x.at).toUpperCase() : '')), el('span', { class: 'tabular-nums whitespace-nowrap', style: Object.assign({ fontSize: '11px', opacity: '.9' }, MONO) }, 'ends ' + md(x.end))),
      name(x.c.n),
      x.line ? el('div', { class: 'font-bold', style: { fontSize: '14px', lineHeight: '1.25' } }, 'Today: ' + x.line) : null,
      days > 1 ? el('div', { class: 'flex', 'data-live-pips': String(days), 'aria-hidden': 'true', style: { gap: '4px', marginTop: '2px' } }, ...Array.from({ length: days }, (_, i) => el('i', { style: { flex: '1', height: '6px', borderRadius: '0', background: i + 1 === dayN ? '#DF643A' : i + 1 < dayN ? '#FFFFFF' : 'rgba(255,255,255,.28)' } }))) : null], { tick: _tk }), picker); };
  // ── the game on the card (per Isaac, Dec 10 2026: "gamify the card on the sales dashboard for inside sales league and
  // for golden phone a bit more. Keep it simple but reps should have a pacer there too showing how they are pacing
  // for the comp") ── a rep sees their place set big, who they are chasing or holding off and by how much, and one
  // bar; an admin sees the top three.
  const _c01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][Math.min(n % 10, 4)] || 'th');
  const disp = (nm) => { const m = /^([^,]+),\s*(.+)$/.exec(String(nm || '')); return m ? m[2] + ' ' + m[1] : String(nm || ''); };
  const shortNm = (nm) => { const p = disp(nm).trim().split(/\s+/); return p[0] + (p.length > 1 ? ' ' + p[p.length - 1].charAt(0) + '.' : ''); };
  const pacerBar = (pct, tick, fill) => el('div', { 'data-live-pacer': String(Math.round(_c01(pct) * 100)), 'aria-hidden': 'true', style: { position: 'relative', height: '8px', borderRadius: '4px', background: 'rgba(255,255,255,.28)', marginTop: '2px' } },
    el('div', { style: { width: Math.round(_c01(pct) * 100) + '%', height: '100%', borderRadius: '4px', background: fill } }),
    tick != null ? el('i', { 'data-live-tick': String(Math.round(_c01(tick) * 100)), style: { position: 'absolute', top: '-3px', bottom: '-3px', left: 'calc(' + Math.round(_c01(tick) * 100) + '% - 1px)', width: '2px', background: '#FFFFFF' } }) : null);
  const capLine = (t) => t ? el('div', { class: 'uppercase tabular-nums', 'data-live-cap': '1', style: Object.assign({ fontSize: '10px', letterSpacing: '.12em', opacity: '.92' }, MONO) }, t) : null;
  const standing = (n, top, bottom, color) => el('div', { class: 'flex items-center', style: { gap: '12px' } },
    el('span', { 'data-live-rank': String(n), style: Object.assign({ fontSize: '44px', lineHeight: '.9', color: color || '#FFFFFF' }, DISP) }, ord(n)),
    el('div', { class: 'flex flex-col min-w-0' }, el('span', { class: 'font-bold', style: { fontSize: '14px', lineHeight: '1.2' } }, top), bottom ? el('span', { 'data-live-chase': '1', style: { fontSize: '12px', lineHeight: '1.3', opacity: '.95' } }, bottom) : null));
  const podium = (rows, color) => el('div', { class: 'flex flex-col', 'data-live-podium': '1', style: { gap: '3px' } }, ...rows.slice(0, 3).map((r, i) => el('div', { class: 'flex items-center tabular-nums', style: { gap: '8px', fontSize: '12px' } },
    el('span', { style: Object.assign({ width: '14px', fontSize: '16px', lineHeight: '1', color: i === 0 ? (color || '#FFFFFF') : '#FFFFFF' }, DISP) }, String(i + 1)),
    el('span', { class: 'truncate font-bold', style: { flex: '1 1 auto' } }, r.name), el('span', { style: MONO }, fmt.usd0(r.v)))));
  const annualCard = (d, picker) => { const A = OFFICE_COMP_ANNUAL[d], open = () => { state._ocFocus = 'annual'; go(d, 'oc:' + d + ':annual', true); };
    // Golden Phone: the year's standings on serviced new revenue, and the pace to the $750,000 minimum (the same bar
    // and tick as its board on the Competitions tab).
    const minK = d === 'is' ? '$750K' : '$1.2M', unit = d === 'is' ? 'new revenue' : 'saved ARR + resigns';
    let B = null; if (typeof officeCompBoard === 'function') { try { B = officeCompBoard('annual', d, new Date().getFullYear()); } catch (e) { console.warn('[ridd] golden phone card skipped', e); B = null; } }
    const rows = B && B.loaded && Array.isArray(B.rows) ? B.rows : null, meNm = String((state.profile && state.profile.full_name) || '').trim().toLowerCase();
    const i = rows && !admin && meNm ? rows.findIndex(r => String(r.name || '').trim().toLowerCase() === meNm) : -1;
    // LIVE \u00b7 DAY n OF 365 and the end date, like a dated competition's card (per Isaac, Dec 14 2026). The annual prize
    // runs the calendar year: day 1 is Jan 1, 366 days in a leap year.
    const _now = new Date(), _y = _now.getFullYear(), _doy = Math.round((new Date(_y, _now.getMonth(), _now.getDate()) - new Date(_y, 0, 1)) / 86400000) + 1, _diy = Math.round((new Date(_y + 1, 0, 1) - new Date(_y, 0, 1)) / 86400000);
    const head = (dd) => _head0(dd, pill('LIVE \u00b7 DAY ' + _doy + ' OF ' + _diy), el('span', { class: 'tabular-nums whitespace-nowrap', style: Object.assign({ fontSize: '11px', opacity: '.9' }, MONO) }, 'ends ' + md(new Date(_y, 11, 31))));
    let kids;
    if (rows && i >= 0) { const me = rows[i], up = rows[i - 1], dn = rows[i + 1], c = (me.cells && me.cells[0]) || {}, bar = c.bar || { pct: 0, pace: null };
      const chase = up ? (up.sort - me.sort > 0.5 ? fmt.usd0(up.sort - me.sort) + ' behind ' + shortNm(up.name) : 'Level with ' + shortNm(up.name)) : dn ? fmt.usd0(me.sort - dn.sort) + ' clear of ' + shortNm(dn.name) : '';
      kids = [head(d), name(A.n), standing(i + 1, fmt.usd0(me.sort) + ' ' + unit, chase),
        pacerBar(bar.pct, bar.pct >= 1 ? null : bar.pace, '#FFFFFF'), capLine(bar.pct >= 1 ? 'Qualified · ' + minK + ' minimum passed' : [c.t, c.sub].filter(Boolean).join(' · '))]; }
    else if (rows && rows.length && rows[0].sort > 0) kids = [head(d), name(A.n), podium(rows.map(r => ({ name: r.name, v: r.sort }))), capLine(A.line + ' · ' + minK + ' minimum')];
    else kids = [head(d), name(A.n), el('div', { class: 'font-bold', style: { fontSize: '14px', lineHeight: '1.25' } }, A.line)];
    if (rows) kids.tick = Object.assign(rows.filter(r => r.sort > 0).map(r => disp(r.name) + ' ' + fmt.usd0(r.sort)), { label: 'Jan 1 \u2013 ' + md(_now) + ', ' + _y + ' \u00b7 ' + (d === 'is' ? 'new revenue, serviced' : 'saved ARR + resigns') });
    return shell(d, 'annual', A.color, A.blurb + ' Open it in Competitions.', open, kids, picker); };
  const leagueCard = (L, picker) => { const YEL = '#F6C915', INK = '#21221F';
    let mine = null;
    if (typeof isMyRepName === 'function') L.divs.forEach((D, di) => D.rows.forEach((r, i) => { if (!mine && isMyRepName(r.nm)) mine = { D, di, r, i }; }));
    const upOf = (di) => { const D = L.divs[di]; return D ? D.rows.find(r => r.kind === 'up') : null; }, dnOf = (di) => { const D = L.divs[di]; return D ? D.rows.find(r => r.kind === 'dn') : null; };
    const pillRow = [pill((L.rolling ? 'NEXT SWAP' : 'ROUND ' + (L.idx + 1)) + ' · ' + (L.left > 0 ? L.left + ' DAY' + (L.left === 1 ? '' : 'S') + ' LEFT' : 'LAST DAY'), YEL, INK)];
    let kids;
    if (mine) { const me = mine.r, k = me.kind, rows = mine.D.rows, other = k === 'up' ? dnOf(mine.di - 1) : k === 'dn' ? upOf(mine.di + 1) : null;
      // Who decides this rep's round: the rep to catch, or the one to hold off. Going down chases the nearest rep
      // above; staying in a lower division chases the promotion spot; in the Premier League it is first place.
      const above = rows.slice(0, mine.i).reverse().find(r => r.kind !== 'lk') || rows[mine.i - 1] || null, below = rows.slice(mine.i + 1).find(r => r.kind !== 'lk') || rows[mine.i + 1] || null;
      let chase = null, guard = null, why = '';
      if (k === 'up') guard = below;
      else if (k === 'dn') { chase = above; why = ' to climb out of the drop'; }
      else if (mine.di > 0 && k !== 'lk' && upOf(mine.di)) { chase = upOf(mine.di); why = ' for promotion'; }
      else if (mine.i > 0) { chase = rows[0]; why = ' for 1st'; }
      else guard = below;
      const gapTxt = chase ? (chase.passed - me.passed > 0.5 ? fmt.usd0(chase.passed - me.passed) + ' behind ' + shortNm(chase.nm) + why : 'Level with ' + shortNm(chase.nm)) : guard ? fmt.usd0(me.passed - guard.passed) + ' clear of ' + shortNm(guard.nm) : '';
      const pct = chase ? (chase.passed > 0 ? me.passed / chase.passed : 0) : me.passed > 0 ? 1 : 0, tick = !chase && guard && me.passed > 0 ? guard.passed / me.passed : null;
      // Pace: what this round ends at if the days left go like the days so far.
      const proj = !L.rolling && me.passed > 0 && L.left > 0 ? me.passed / L.dayN * L.len : 0;   // no pace on the last-14-days format: the window moves, it does not fill
      pillRow.push(k === 'up' ? pill('▲ GOING UP', '#DCEBDD', '#14532D') : k === 'dn' ? pill('▼ GOING DOWN', '#B4443C', '#FFFFFF') : pill(k === 'lk' ? 'LOCKED' : 'STAYS', 'rgba(0,0,0,.28)', '#FFFFFF'));
      kids = [head('is', ...pillRow), name('Inside Sales League'),
        standing(mine.i + 1, mine.D.name + ' · ' + fmt.usd0(me.passed) + ' passed', [gapTxt, other ? 'swap with ' + shortNm(other.nm) : ''].filter(Boolean).join(' · '), YEL),
        pacerBar(pct, tick, YEL), capLine(proj ? 'On pace for ' + fmt.usd0(proj) + ' this round' : '')]; }
    else { const up1 = upOf(1), dn0 = dnOf(0);
      kids = [head('is', ...pillRow), name('Inside Sales League'), podium(L.divs[0].rows.map(r => ({ name: disp(r.nm), v: r.passed })), YEL),
        capLine(up1 && dn0 ? '▲ ' + shortNm(up1.nm) + ' up · ▼ ' + shortNm(dn0.nm) + ' down at the whistle' : ''),
        el('div', { 'aria-hidden': 'true', style: { height: '6px', borderRadius: '3px', background: 'rgba(255,255,255,.28)', overflow: 'hidden', marginTop: '2px' } }, el('div', { style: { width: Math.round(L.dayN / L.len * 100) + '%', height: '100%', background: YEL } }))]; }
    kids.tick = L.divs.flatMap(D => [D.name + ':', ...D.rows.map(r => disp(r.nm) + ' ' + fmt.usd0(r.passed) + (r.kind === 'up' ? ' \u25b2' : r.kind === 'dn' ? ' \u25bc' : ''))]);
    { const dOf = (v) => v instanceof Date ? v : (typeof officeCompDay === 'function' ? officeCompDay(v) : new Date(v)), a = dOf(L.rS), b = dOf(L.rE), ok = (d) => d instanceof Date && !isNaN(d);
      kids.tick.label = (L.rolling ? 'Last 14 days' : 'Round ' + (L.idx + 1)) + (ok(a) && ok(b) ? ' \u00b7 ' + md(a) + ' \u2013 ' + md(b) : '') + ' \u00b7 passed revenue'; }
    return shell('is', 'isl', '#1F3B8B', 'Open the Inside Sales League', () => go('is', 'isl', false), kids, picker); };
  // One department at a time for an admin (per Isaac, Dec 14 2026: "for admins instead of displaying both departments
  // for office staff, lets do a dropdown ... above the dropdown for the comp selector, a department selector"). The
  // pick is remembered on the device. A rep still sees only their own department, with no department dropdown.
  const DEPT_LBL = { is: 'Inside Sales', loy: 'Loyalty' };
  let deptPick = state._dashDept; if (!deptPick) { try { deptPick = localStorage.getItem('ridd_dash_dept') || ''; } catch (e) { deptPick = ''; } }
  deptPick = deptPick === 'loy' ? 'loy' : 'is';
  const pickRow = (attr, d, label, selEl) => el('div', { [attr]: d, style: { position: 'relative', maxWidth: '200px', display: 'flex', alignItems: 'center', gap: '6px' } },
    el('span', { class: 'truncate uppercase font-bold', style: Object.assign({ fontSize: '10px', letterSpacing: '.14em' }, MONO) }, label),
    el('span', { 'aria-hidden': 'true', style: { fontSize: '10px', lineHeight: '1' } }, '\u25be'), selEl);
  const SEL_ST = { position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '0', cursor: 'pointer', margin: '0', padding: '0', border: '0' };
  const cardFor = (d) => {
    let L = null; if (d === 'is' && typeof islLiveStandings === 'function') { try { L = islLiveStandings(); } catch (e) { console.warn('[ridd] league card skipped', e); L = null; } }
    // A dated competition that is live comes first and is what the card shows (per Isaac, Dec 12 2026: "if theres a
    // date calendar comp, lets just have that supercede the annual or recurring comps like inside sales or golden
    // phone but lets still have the dropdown"). Then the League, then the annual prize. A pick from the dropdown is
    // remembered only for the dated competition it was made under ('pick@riddmas'), so the next dated competition
    // shows by itself when it starts, and a pick made while nothing dated was live does not hide one.
    const opts = [], mine = live.filter(v => v.dept === d), liveKey = mine.map(x => x.c.k).join('+');
    for (const x of mine) opts.push({ k: 'oc:' + x.c.k, label: x.c.n, build: (pk) => calCard(x, pk) });
    if (L) opts.push({ k: 'isl', label: 'Inside Sales League', build: (pk) => leagueCard(L, pk) });
    if (!opts.length) return null;   // nothing running for this department: no card, as before
    opts.push({ k: 'annual', label: OFFICE_COMP_ANNUAL[d].n, build: (pk) => annualCard(d, pk) });
    const _pk = String(picks[d] || '').split('@'), picked = (_pk[1] || '') === liveKey ? _pk[0] : '';
    const cur = opts.find(o => o.k === picked) || opts[0];
    // The picker is the shown competition's name with a small arrow, no box (per Isaac, Dec 10 2026: "instead of these
    // white cards you can just have a little arrow with the names"). The real select sits invisibly over it, so it
    // still opens the device's own list and works from the keyboard.
    const sel = el('select', { 'data-dash-comp': d, 'aria-label': 'Competition shown on this card', title: 'Show another competition here',
      style: { position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '0', cursor: 'pointer', margin: '0', padding: '0', border: '0' },
      onchange: (e) => { const next = Object.assign({}, picks, { [d]: e.target.value + '@' + liveKey }); state._dashComp = next; try { localStorage.setItem('ridd_dash_comp', JSON.stringify(next)); } catch (err) { /* private mode */ } mountApp(); } },
      ...opts.map(o => el('option', { value: o.k, selected: o.k === cur.k }, o.label)));
    const deptSel = admin ? el('select', { 'data-dash-dept-sel': '1', 'aria-label': 'Department shown on this card', title: 'Show the other department', style: SEL_ST,
      onchange: (e) => { state._dashDept = e.target.value; try { localStorage.setItem('ridd_dash_dept', e.target.value); } catch (err) { /* private mode */ } mountApp(); } },
      ...depts.map(x => el('option', { value: x, selected: x === d }, DEPT_LBL[x]))) : null;
    const picker = el('div', { 'data-dash-pick': d, style: { position: 'absolute', top: admin ? '12px' : '16px', right: '18px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', color: '#FFFFFF' } },
      admin ? pickRow('data-dash-dept', d, DEPT_LBL[d], deptSel) : null, pickRow('data-dash-comp-row', d, cur.label, sel));
    return cur.build(picker);
  };
  // An admin's pick with nothing running falls back to the other department, so the card never just disappears.
  const cards = (admin ? [cardFor(deptPick) || cardFor(deptPick === 'loy' ? 'is' : 'loy')] : depts.map(cardFor)).filter(Boolean);
  return cards.length ? el('div', { class: 'flex flex-wrap', style: { gap: '12px' } }, ...cards) : null;
}
function officeCompsLanding() {
  const role = String((state.profile && state.profile.role) || ''), admin = typeof isAdminRole === 'function' && isAdminRole(role);
  const depts = admin ? ['is', 'loy'] : [/loyalty/.test(role) ? 'loy' : 'is'];
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), year = now.getFullYear(), out = [];
  for (const d of depts) {
    const tag = depts.length > 1 ? ' \u00b7 ' + (d === 'loy' ? 'Loyalty' : 'Inside Sales') : '';
    OFFICE_COMPS.slice().sort((a, b) => a.mo[d] - b.mo[d]).forEach(c => { const D = officeCompDates(c, d, year);
      out.push({ id: 'oc:' + d + ':' + c.k, name: c.n + tag, base: c.n, dept: d, oc: true, occ: today >= D.start && today <= D.end ? { start: D.start, end: D.end } : null }); });
    out.push({ id: 'oc:' + d + ':annual', name: OFFICE_COMP_ANNUAL[d].n + tag, base: OFFICE_COMP_ANNUAL[d].n, dept: d, oc: true, occ: null });
  }
  return out;
}

// RIDDMAS day by day on a phone (per Isaac, Dec 11 2026: "on mobile we shouldnt be able to scroll horizontally"): one
// block per rep, the name and RC on top and the ten days five across under it. The cells are the ones the wide grid
// draws (same marks, same click for the numbers); only where they sit changes.
function _ocDayGrid(phone, B, box) {
  if (!phone) return box;
  const inner = box.firstChild; if (!inner) return box;
  box.style.overflowX = 'visible'; inner.style.minWidth = '0';
  const kids = [...inner.children]; if (kids.length < 2) return box;
  kids[0].remove();   // the heading row: each day's target is in the Daily targets list above
  kids.slice(1).forEach(row => { const cs = [...row.children]; if (cs.length < 3) return;
    const name = cs[0], rc = cs[cs.length - 1], cells = cs.slice(1, -1);
    row.className = ''; row.style.cssText = 'display:block;padding:10px 14px;border-bottom:1px solid var(--border)';
    name.className = 'text-[13px] font-bold truncate'; name.style.cssText = 'flex:1 1 0;min-width:0'; rc.className = 'text-right tabular-nums';
    const top = el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, name, rc);
    const grid = el('div', { 'data-oc-phone-days': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '6px', marginTop: '8px' } }, ...cells.map((c, i) => { const today = B.days[i] === B.today;
      c.style.width = '100%'; c.style.minHeight = '32px'; c.style.borderRadius = 'var(--r-ctl)'; c.style.border = '1px solid ' + (today ? 'var(--text-muted)' : 'var(--border)'); c.style.boxSizing = 'border-box';
      return el('div', { class: 'min-w-0' }, el('div', { class: 'text-center', style: { fontSize: '10px', fontWeight: '700', letterSpacing: '.04em', textTransform: 'uppercase', color: today ? 'var(--text)' : 'var(--text-muted)', marginBottom: '2px' } }, today ? 'Today' : 'Day ' + (i + 1)), c); }));
    row.replaceChildren(top, grid); });
  return box;
}
