// ┌─ shell/arrange ──────────────────────────────────────────────────────────
// │ (Dec 10 2026: the drag grips are gone. Cards are moved with arrows in the owner's edit mode, and a view is saved per
// │ user type; see VIEWS BY USER TYPE below. The notes here describe how a card is recognised, which is unchanged.)
// │ Drag to rearrange, everywhere (per Isaac, Nov 19 — "everything becomes
// │ click and draggable … a nice feature when I want to bump something up or
// │ down"). After every render, each group of sibling cards on the page gets
// │ the owner's saved order; for the OWNER only, every card shows a small grip
// │ on hover — drag it onto another card in the same group to move it there.
// │ The order is saved company-wide (adminRules.layout → app settings), so
// │ everyone who can see that page sees the owner's layout. Double-click a grip
// │ to put that page back to the built-in order.
// │
// │ How a card is recognised: a direct child of a container that has class
// │ "card", or data-section / data-arrange-id. Its id is data-arrange-id, else
// │ data-section, else its first heading's text (numbers stripped, so a title
// │ that carries a live count keeps its place). Cards without an id, or with an
// │ id repeated in the same group, simply stay where they render.
// │ Saved shape: { 'view:subtab': [id, id, …] } — one ranking per page; only
// │ the relative order of ids that share a container matters, so cards that
// │ appear conditionally never scramble the rest.
// └────────────────────────────────────────────────────────────────────────

function _arrPageKey() {
  const v = state.view || '';
  let sub = '';
  if (v === 'reporting') sub = state.reportingSubTab || 'overview';
  else if (v === 'admin') sub = state.adminSection || state.adminSect || '';
  else if (v === 'dashp' && typeof dashpStore === 'function') { try { sub = dashpStore().tab || ''; } catch (e) { sub = ''; } }
  return v + (sub ? ':' + sub : '');
}
function _arrLayout() { const r = typeof _adminRules === 'function' ? _adminRules() : null; return (r && r.layout && typeof r.layout === 'object') ? r.layout : {}; }
function _arrSave(pageKey, list) {
  const next = Object.assign({}, _arrLayout());
  if (list && list.length) next[pageKey] = list; else delete next[pageKey];
  if (typeof _setAdminRule === 'function') _setAdminRule('layout', next);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* saved locally; syncs next save */ }
}
function _arrClean(t) { return String(t || '').replace(/[0-9$%,.·:+\-−()]+/g, ' ').replace(/[▸▾⚑ⓘ↻⬇▼⋮]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 50); }
function _arrCardId(node) {
  if (node.dataset.arrangeId) return node.dataset.arrangeId;
  if (node.dataset.section) return 's:' + node.dataset.section;
  const h = node.querySelector('h1, h2, h3, h4');
  const ht = h ? _arrClean(h.textContent) : '';
  if (ht) return 'h:' + ht;
  // No heading (stat tiles): the first line of text that has words — the tile's label.
  const line = String(node.innerText || '').split('\n').map(_arrClean).find(x => /[a-z]{3,}/.test(x));
  return line && !/loading|downloading/.test(line) ? 't:' + line : null;
}
// A ROW = a wrapper whose element children are all cards (e.g. the Overview's three-card rows). Rows move as a unit
// among their sibling rows / cards, so "bump this section up" works on screens built from rows of tiles.
function _arrIsRow(node) {
  if (!node || node.nodeType !== 1 || node.classList.contains('card') || node.closest('table')) return false;
  const kids = [...node.children].filter(c => !c.classList.contains('arr-ctl'));
  return kids.length >= 2 && kids.every(c => c.classList.contains('card') || !!c.dataset.section || !!c.dataset.arrangeId);
}
function _arrId(node) {
  if (!node || node.nodeType !== 1) return null;
  // A hidden card has no visible text to name it by, so it keeps the name it was hidden under.
  if (node.dataset.arrHid && node.dataset.arrHidId) return node.dataset.arrHidId;
  // A block the page names itself keeps that name, whatever is inside it today (a row of live competitions changes).
  if (node.dataset.arrangeId || node.dataset.section) return _arrCardId(node);
  if (_arrIsRow(node)) { const ids = [...node.children].filter(c => !c.classList.contains('arr-ctl')).map(_arrCardId).filter(Boolean).sort(); return ids.length ? 'r:' + ids.join('+').slice(0, 160) : null; }
  return _arrCardId(node);
}
function _arrIsBlock(node) {
  if (!node || node.nodeType !== 1 || node.classList.contains('no-arrange') || node.classList.contains('arr-ctl')) return false;
  if (node.getAttribute('draggable') === 'true' && node.dataset.arrGrip !== '1') return false;   // has its own drag (Marketing tiles)
  return node.classList.contains('card') || !!node.dataset.section || !!node.dataset.arrangeId || _arrIsRow(node);
}
// The movable children of one container: [{ node, id }] in DOM order (ids unique within the container).
function _arrKids(parent) {
  const seen = new Map(), out = [];
  for (const c of parent.children) {
    if (!_arrIsBlock(c)) continue;
    const id = _arrId(c); if (!id) continue;
    seen.set(id, (seen.get(id) || 0) + 1); out.push({ node: c, id });
  }
  return out.filter(k => seen.get(k.id) === 1);
}
function _arrContainers(root) {
  const set = new Set();
  for (const n of root.querySelectorAll('.card, [data-section], [data-arrange-id]')) {
    const p = n.parentElement;
    if (!p || !root.contains(p) || p.closest('table, .no-arrange, [role="dialog"]')) continue;
    set.add(p);
    if (_arrIsRow(p) && p.parentElement && root.contains(p.parentElement)) set.add(p.parentElement);   // the rows' own container
  }
  return [...set].filter(p => _arrKids(p).length >= 2);
}
// Put one container's movable cards in the saved order: the slots the ranked cards occupy are refilled in rank order;
// unranked cards keep their slots.
function _arrApply(parent, rank) {
  const kids = _arrKids(parent).filter(k => rank.has(k.id));
  if (kids.length < 2) return;
  const want = kids.slice().sort((a, b) => rank.get(a.id) - rank.get(b.id));
  if (want.every((k, i) => k === kids[i])) return;
  const marks = kids.map(k => { const m = document.createComment('arr'); parent.replaceChild(m, k.node); return m; });
  marks.forEach((m, i) => parent.replaceChild(want[i].node, m));
}
// ── VIEWS BY USER TYPE, AND THE OWNER'S EDIT MODE (per Isaac, Dec 10 2026) ───────────────────────────────────────
// "We have the ability to click and drag. Instead, lets turn that into like up/down arrows instead cause the click and
// drag is glitchy. I also want a hide option so for that user type, its hidden for their view and then at the bottom,
// give me all the options for whats possible for reps to view on a page so i can always add or take away as needed. I
// also want to be able to change the leaderboard views based on date ranges as defaults. maybe the best way to do this
// is have like an edit mode, with all these features, and then I can save the view once im done."
//
// A VIEW is one page for one user type: the order of its cards, which cards are hidden, and (on a dashboard) the date
// range the page opens on. Saved company-wide in adminRules.roleViews = { '<role>' | '*': { '<page>': { order, hidden,
// range } } }; '*' is everyone. A user type's own view of a page replaces Everyone's for that page; with neither, the
// page is as built (the order saved by the old drag, adminRules.layout, still counts as Everyone's order).
// EDIT MODE is the owner's only. It edits the view of whoever the app is being viewed as (Settings → View the app
// as…), or Everyone's when it is not. Nothing is saved until "Save view"; "Cancel" drops it.
// Hiding a card here is a LAYOUT choice (the card is not drawn). It is not a permission: what a user type is allowed
// to open is still set on the Permissions page.
function _arrRoleViews() { const r = typeof _adminRules === 'function' ? _adminRules() : null; return (r && r.roleViews && typeof r.roleViews === 'object') ? r.roleViews : {}; }
function _arrStored(target, pageKey) { const v = (_arrRoleViews()[target] || {})[pageKey];
  return v && typeof v === 'object' ? { order: Array.isArray(v.order) ? v.order.slice() : [], hidden: Array.isArray(v.hidden) ? v.hidden.slice() : [], range: String(v.range || '') } : null; }
// Admins see the Admin - Owner's views (per Isaac, Dec 28 2026: "have admin views default to showing the exact same
// views i have as admin - owner"). The two full-admin roles (Admin, and Admin on an account that also sells) read and
// save ONE set of views: the one under the owner's own role. A view saved earlier for the other admin role is left in
// place but no longer read.
function _arrViewKey(role) {
  role = String(role || '');
  if (role !== 'admin' && role !== 'admin_rep') return role;
  const own = (state.allProfiles || []).find(p => p && p.is_owner), me = state._realProfile || state.profile || {};
  const r = own ? String(own.role || '') : me.is_owner ? String(me.role || '') : '';
  if (r === 'admin' || r === 'admin_rep') return r;
  const V = _arrRoleViews(); return V.admin_rep && !V.admin ? 'admin_rep' : 'admin';
}
// The view a user type gets for a page. role '' = Everyone's.
function arrViewFor(pageKey, role) {
  role = _arrViewKey(role == null ? String((state.profile && state.profile.role) || '') : role);
  const mine = role ? _arrStored(role, pageKey) : null, all = _arrStored('*', pageKey), v = mine || all || { order: [], hidden: [], range: '' };
  if (!v.order.length) v.order = ((all && all.order.length ? all.order : _arrLayout()[pageKey]) || []).slice();
  if (!v.range && all) v.range = all.range || '';
  return v;
}
function _arrTarget() { let r = ''; try { r = typeof viewAsRole === 'function' ? viewAsRole() : ''; } catch (e) { r = ''; } return _arrViewKey(r) || '*'; }
function _arrTargetLabel(t) { return t === '*' ? 'Everyone' : (typeof roleLabel === 'function' ? roleLabel(t) : t); }
function arrEditing() { return !!state._viewEdit && typeof isOwnerUser === 'function' && isOwnerUser(); }
function arrEditStart() { if (typeof isOwnerUser !== 'function' || !isOwnerUser()) return; state._viewEdit = { target: _arrTarget(), pages: {}, dirty: false }; _arrRefresh(); }
function arrEditCancel() { state._viewEdit = null; if (typeof mountApp === 'function') mountApp(); }
function _arrDraft(pageKey) { const E = state._viewEdit; if (!E.pages[pageKey]) { const base = arrViewFor(pageKey, E.target === '*' ? '' : E.target), own = _arrStored(E.target, pageKey);
    E.pages[pageKey] = { order: base.order.slice(), hidden: base.hidden.slice(), range: own ? own.range : '', touched: false }; } return E.pages[pageKey]; }
function _arrTouch(d) { d.touched = true; state._viewEdit.dirty = true; }
function arrEditSave() {
  const E = state._viewEdit; if (!E) return;
  const next = JSON.parse(JSON.stringify(_arrRoleViews())), T = next[E.target] = next[E.target] || {};
  for (const [pk, d] of Object.entries(E.pages)) { if (!d.touched) continue;   // a page only looked at keeps following Everyone's
    if (!d.order.length && !d.hidden.length && !d.range) delete T[pk]; else T[pk] = { order: d.order.slice(), hidden: d.hidden.slice(), range: d.range || '' }; }
  if (!Object.keys(T).length) delete next[E.target];
  if (typeof _setAdminRule === 'function') _setAdminRule('roleViews', next);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* saved locally; syncs next save */ }
  try { if (typeof logActivity === 'function') logActivity('view_change', { detail: 'View saved for ' + _arrTargetLabel(E.target) }); } catch (e) { /* log is best effort */ }
  const who = _arrTargetLabel(E.target); state._viewEdit = null;
  try { if (typeof toast === 'function') toast('View saved for ' + who, 'success'); } catch (e) { /* no toast */ }
  if (typeof mountApp === 'function') mountApp();
}
function _arrLabel(node, id) {
  const nice = (t) => { t = String(t || '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1, 60) : ''; };
  if (node.dataset.section && _arrIsRow(node)) return nice(node.dataset.section);
  if (_arrIsRow(node)) return [...node.children].filter(c => !c.classList.contains('arr-ctl')).map(c => _arrLabel(c, _arrCardId(c) || '')).filter(Boolean).join(' + ').slice(0, 90);
  const h = node.querySelector('h1, h2, h3, h4'); let t = h ? String(h.textContent || '') : '';
  if (!t.trim()) t = String(id || '').replace(/^[a-z]:/, '').replace(/[-_]+/g, ' ');
  t = t.replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1, 60) : 'Card';
}
// Redraw the edit controls in place (no page reload): used after every arrow / hide click.
function _arrRefresh() { try { arrangeApply(); } catch (e) { console.warn('[ridd] arrange', e); } }
// The arrows and Hide / Show on one card. Up and down move it among the cards beside it.
function _arrCtl(parent, kid, idx, n, draft, hid) {
  const node = kid.node; [...node.children].forEach(c => { if (c.classList && c.classList.contains('arr-ctl')) c.remove(); });
  try { if (getComputedStyle(node).position === 'static') node.style.position = 'relative'; } catch (e) { /* layout not ready */ }
  const btn = (txt, title, fn, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = title; b.disabled = !!off;
    b.style.cssText = 'min-width:26px;height:24px;padding:0 7px;border:0;border-radius:6px;background:var(--text);color:var(--bg,#fff);font-size:11px;font-weight:800;line-height:24px;cursor:' + (off ? 'default' : 'pointer') + ';opacity:' + (off ? '.3' : '1');
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!off) fn(); }); return b; };
  const move = (dir) => { const ids = _arrKids(parent).map(k => k.id), at = ids.indexOf(kid.id), to = at + dir; if (at < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(at, 1)[0]); const drop = new Set(ids); draft.order = draft.order.filter(x => !drop.has(x)).concat(ids); _arrTouch(draft); _arrRefresh(); };
  const flip = () => { const h = new Set(draft.hidden); if (h.has(kid.id)) h.delete(kid.id); else h.add(kid.id); draft.hidden = [...h]; _arrTouch(draft); _arrRefresh(); };
  const box = document.createElement('div'); box.className = 'arr-ctl no-arrange';
  box.style.cssText = 'position:absolute;top:6px;left:50%;transform:translateX(-50%);z-index:36;display:flex;gap:4px;box-shadow:var(--shadow-lg, 0 2px 10px rgba(0,0,0,.25));border-radius:6px';
  box.append(btn('↑', 'Move up', () => move(-1), idx === 0), btn('↓', 'Move down', () => move(1), idx === n - 1), btn(hid ? 'Show' : 'Hide', hid ? 'Show this card again' : 'Hide this card for this user type', flip));
  node.append(box);
}
// At the bottom of the page: every card this page can show, with what is on and off for this user type.
function _arrTray(root, items, draft, target) {
  const tray = el('div', { class: 'card p-4 flex flex-col gap-2 no-arrange', 'data-arr-tray': '1', style: { marginTop: '16px', marginBottom: '140px', outline: '2px dashed var(--accent)', outlineOffset: '2px' } },
    el('div', { class: 'text-sm font-bold' }, 'Everything on this page · ' + _arrTargetLabel(target)),
    items.length ? el('div', { class: 'flex flex-wrap', style: { gap: '8px' } }, ...items.map(it => el('button', { type: 'button', 'data-arr-item': it.id, 'aria-pressed': it.hid ? 'false' : 'true', title: it.hid ? 'Hidden. Click to show it' : 'Shown. Click to hide it',
        class: 'rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap', style: it.hid ? { border: '1px dashed var(--border-2)', color: 'var(--text-muted)', background: 'transparent' } : { border: '1px solid var(--accent)', color: 'var(--accent-text)', background: 'var(--accent)' },
        onclick: () => { const h = new Set(draft.hidden); if (h.has(it.id)) h.delete(it.id); else h.add(it.id); draft.hidden = [...h]; _arrTouch(draft); _arrRefresh(); } }, (it.hid ? '+ ' : '✓ ') + it.label)))
      : el('div', { class: 'text-[12px]', style: { color: 'var(--text-muted)' } }, 'This page has no cards that can be moved or hidden.'));
  root.append(tray);
}
// The bar at the bottom of the window while editing: whose view, the opening date range, Reset / Cancel / Save.
function _arrBar(pageKey, draft) {
  const old = document.getElementById('viewEditBar'); if (old) old.remove();
  const E = state._viewEdit; if (!E) return;
  const inS = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', height: '30px', lineHeight: '28px', paddingTop: '0', paddingBottom: '0' };
  const roles = (typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL) ? Object.keys(ROLE_LABEL) : [];
  const who = el('select', { 'aria-label': 'Whose view', class: 'rounded border px-2 text-[12px] font-semibold', style: inS, onchange: (e) => { const v = e.target.value; if (v === E.target) return;
      if (E.dirty && !window.confirm('Leave without saving the changes to ' + _arrTargetLabel(E.target) + '’s view?')) { e.target.value = E.target; return; }
      try { sessionStorage.setItem('ridd_view_edit', '1'); } catch (x) { /* will not resume; edit mode can be reopened */ }
      if (typeof setViewAsRole === 'function') setViewAsRole(v === '*' ? '' : v); } },
    ...[['*', 'Everyone'], ...roles.map(r => [r, _arrTargetLabel(r)])].map(([v, l]) => { const o = el('option', { value: v }, l); if (v === E.target) o.selected = true; return o; }));
  const isDash = typeof IND_WORLD !== 'undefined' && !!IND_WORLD[state.view], presets = isDash && typeof indicatorPresetOptions === 'function' ? indicatorPresetOptions().filter(p => p && p.id && p.id !== 'custom') : [];
  const range = presets.length ? el('select', { 'aria-label': 'Opens on', class: 'rounded border px-2 text-[12px]', style: inS, title: 'The date range this dashboard and its leaderboard open on for this user type. A user who has picked their own default keeps theirs.',
      onchange: (e) => { draft.range = e.target.value; _arrTouch(draft); _arrRefresh(); } },
    ...[['', 'Opens on: the usual range'], ...presets.map(p => [p.id, 'Opens on: ' + p.label])].map(([v, l]) => { const o = el('option', { value: v }, l); if (v === (draft.range || '')) o.selected = true; return o; })) : null;
  const b = (t, fn, strong) => el('button', { type: 'button', class: 'rounded-lg px-3 text-[12px] font-bold whitespace-nowrap', style: strong ? { height: '30px', background: 'var(--accent)', color: 'var(--accent-text)' } : { height: '30px', border: '1px solid var(--border-2)', color: 'var(--text)' }, onclick: fn }, t);
  document.body.append(el('div', { id: 'viewEditBar', class: 'card flex items-center flex-wrap', style: { position: 'fixed', bottom: '64px', left: '0', right: '0', margin: '0 auto', width: 'fit-content', zIndex: '9999', padding: '8px 12px', gap: '8px', maxWidth: 'calc(100vw - 24px)', boxShadow: 'var(--shadow-lg)', border: '1px solid var(--accent)' } },
    el('span', { class: 'text-[12px] font-bold whitespace-nowrap' }, 'Editing the view for'), who, range,
    b('Reset page', () => { draft.order = []; draft.hidden = []; draft.range = ''; _arrTouch(draft); if (typeof mountApp === 'function') mountApp(); }),
    b('Cancel', () => { if (E.dirty && !window.confirm('Drop the changes you have not saved?')) return; arrEditCancel(); }),
    b(E.dirty ? 'Save view' : 'Done', () => { if (E.dirty) arrEditSave(); else arrEditCancel(); }, true)));
}
function arrangeApply() {
  const root = document.querySelector('.content-wrap');
  if (!root) return;
  const pageKey = _arrPageKey();
  const owner = typeof isOwnerUser === 'function' && isOwnerUser();
  // Edit mode carries over a switch of user type (the app reloads to view as them).
  if (owner && !state._viewEdit) { let go = ''; try { go = sessionStorage.getItem('ridd_view_edit') || ''; if (go) sessionStorage.removeItem('ridd_view_edit'); } catch (e) { go = ''; } if (go) state._viewEdit = { target: _arrTarget(), pages: {}, dirty: false }; }
  const editing = arrEditing(), draft = editing ? _arrDraft(pageKey) : null, view = editing ? draft : arrViewFor(pageKey);
  const rank = new Map((view.order || []).map((id, i) => [id, i])), hidden = new Set(view.hidden || []);
  root.querySelectorAll('[data-arr-tray]').forEach(n => n.remove());
  const items = [];
  for (const p of _arrContainers(root)) {
    if (rank.size) _arrApply(p, rank);
    const kids = _arrKids(p);
    kids.forEach((k, i) => { const hid = hidden.has(k.id), n = k.node;
      if (editing) { if (n.dataset.arrHid) { delete n.dataset.arrHid; delete n.dataset.arrHidId; n.style.display = ''; } n.style.opacity = hid ? '.35' : ''; n.style.outline = '2px dashed ' + (hid ? 'var(--text-muted)' : 'var(--accent)'); n.style.outlineOffset = '2px'; n.dataset.arrEdit = '1';
        _arrCtl(p, k, i, kids.length, draft, hid); items.push({ id: k.id, label: _arrLabel(n, k.id), hid }); }
      else { if (n.dataset.arrEdit) { delete n.dataset.arrEdit; n.style.opacity = ''; n.style.outline = ''; n.style.outlineOffset = ''; [...n.children].forEach(c => { if (c.classList && c.classList.contains('arr-ctl')) c.remove(); }); }
        if (hid) { n.style.display = 'none'; n.dataset.arrHid = '1'; n.dataset.arrHidId = k.id; } else if (n.dataset.arrHid) { delete n.dataset.arrHid; delete n.dataset.arrHidId; n.style.display = ''; } } });
  }
  if (editing) { _arrTray(root, items, draft, state._viewEdit.target); _arrBar(pageKey, draft); }
  else { const bar = document.getElementById('viewEditBar'); if (bar) bar.remove(); }
}
// After every render (and once more for screens that finish building a beat later).
let _arrTimer = null;
function arrangeSchedule() {
  if (typeof document === 'undefined') return;
  requestAnimationFrame(() => { try { arrangeApply(); } catch (e) { console.warn('[ridd] arrange', e); } });
  clearTimeout(_arrTimer);
  _arrTimer = setTimeout(() => { try { arrangeApply(); } catch (e) { /* best effort */ } }, 600);
}

// ── Auto-scroll while dragging (per Isaac, Nov 19 — "is it possible for the screen to drag too?") ──
// Any drag in the app (cards here, the Marketing tiles' own drag) scrolls the page when the pointer comes within
// 90px of the top or bottom of the window — faster the closer it gets — so a card can travel past a long page.
// Scrolls the nearest scrollable ancestor of whatever is being dragged, else the page itself.
const _arrAuto = { on: false, y: 0, el: null, raf: 0 };
function _arrScrollerOf(node) {
  for (let n = node && node.parentElement; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 4) return n;
  }
  return document.scrollingElement || document.documentElement;
}
function _arrAutoTick() {
  if (!_arrAuto.on) { _arrAuto.raf = 0; return; }
  const edge = 90, h = window.innerHeight, y = _arrAuto.y;
  let v = 0;
  if (y > 0 && y < edge) v = -Math.ceil((edge - y) / edge * 24);
  else if (y > h - edge && y < h) v = Math.ceil((y - (h - edge)) / edge * 24);
  if (v && _arrAuto.el) _arrAuto.el.scrollTop += v;
  _arrAuto.raf = requestAnimationFrame(_arrAutoTick);
}
if (typeof document !== 'undefined' && !window._arrAutoWired) {
  window._arrAutoWired = true;
  document.addEventListener('dragstart', (e) => { _arrAuto.on = true; _arrAuto.y = e.clientY; _arrAuto.el = _arrScrollerOf(e.target); if (!_arrAuto.raf) _arrAuto.raf = requestAnimationFrame(_arrAutoTick); }, true);
  document.addEventListener('dragover', (e) => { if (_arrAuto.on) _arrAuto.y = e.clientY; }, true);
  const stop = () => { _arrAuto.on = false; };
  document.addEventListener('dragend', stop, true);
  document.addEventListener('drop', stop, true);
}
