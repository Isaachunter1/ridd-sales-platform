// Shapes the save-rate rows (fetchSaveRates.sql) into what the app reads — pure, tested.
//   app_settings.save_rates = { source: 'revhawk', pulled_at, months: { 'YYYY-MM': { reps: { '<name, lower-case>':
//     { name, saves, cancels, rate (0–1), user_id, match (0–1) } } } }, skipped: [...] }
// Save rate = saves ÷ (saves + cancels). A RevHawk user whose name match is weak (fewer than MIN_MATCH of their
// saves have a same-day note by the matched employee) is left out and listed in `skipped`, never guessed.
export const MIN_MATCH = 0.5;
export const repKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function shapeSaveRates(rows, pulledAt) {
  const months = {}, skipped = [];
  for (const r of rows || []) {
    const ym = String(r.ym || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    const saves = Number(r.saves) || 0, cancels = Number(r.cancels) || 0, all = Number(r.all_saves) || 0, matched = Number(r.matched) || 0;
    if (!/^\d{4}-\d{2}$/.test(ym) || !name) continue;
    const match = all > 0 ? Math.min(1, matched / all) : 0;
    if (match < MIN_MATCH) { skipped.push({ ym, user_id: r.user_id || null, rep: name, saves, match: Math.round(match * 100) / 100 }); continue; }
    const M = months[ym] || (months[ym] = { reps: {} });
    const k = repKey(name), cur = M.reps[k];
    // Two RevHawk users matched to one employee in a month: add them up (one person, two logins).
    const S = (cur ? cur.saves : 0) + saves, C = cur ? cur.cancels : cancels;
    M.reps[k] = { name, saves: S, cancels: C, rate: S + C > 0 ? Math.round(S / (S + C) * 10000) / 10000 : null, user_id: r.user_id || null, match: Math.round(match * 100) / 100 };
  }
  return { source: 'revhawk', pulled_at: pulledAt, months, skipped };
}

// 90-day retention per rep per SAVE month (fetchSaveRetention.sql), for Loyalty's Indicators (per Isaac, Dec 17 2026).
//   retention: { 'YYYY-MM': { '<name, lower-case>': { name, saved, kept } } } — saves made in that month whose 90 days have fully passed,
//   and how many of those subscriptions were not cancelled within 90 days of the save (a renewal-cancel is not a loss).
// The same weak-match rule as the months: a RevHawk user who cannot be tied to an employee with confidence is left out, never guessed.
// `prev` = what is already stored; a month pulled now replaces what was stored for it, older months stay.
export function shapeSaveRetention(rows, prev) {
  const out = {}, skipped = [];
  for (const r of rows || []) {
    const ym = String(r.ym || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    const saved = Number(r.saved) || 0, kept = Math.min(saved, Number(r.kept) || 0), all = Number(r.all_saves) || 0, matched = Number(r.matched) || 0;
    if (!/^\d{4}-\d{2}$/.test(ym) || !name || saved <= 0) continue;
    if ((all > 0 ? Math.min(1, matched / all) : 0) < MIN_MATCH) { skipped.push({ ym, user_id: r.user_id || null, rep: name, saved }); continue; }
    const M = out[ym] || (out[ym] = {}), k = repKey(name), cur = M[k];
    M[k] = { name, saved: (cur ? cur.saved : 0) + saved, kept: (cur ? cur.kept : 0) + kept };   // two logins, one person: add up
  }
  return { retention: Object.assign({}, prev || {}, out), skipped };
}

// Saves and cancels by DAY (fetchSaveDays.sql), for Loyalty's 10 Days of RIDDMAS (per Isaac, Dec 9 2026).
//   days: { 'YYYY-MM-DD': { '<name, lower-case>': { name, si, so, ai, ao, ci, co } } }
//     si / so = qualified saves in / out of contract · ai / ao = their saved ARR · ci / co = cancels in / out of contract.
// The same weak-match rule as the months: a RevHawk user who cannot be tied to an employee with confidence has their
// saves left out (never credited to a guess). A row with cancels and no saves has no match to judge and is kept.
// keep = the oldest day to hold on to; older days already stored are dropped so the setting does not grow forever.
export function shapeSaveDays(rows, prev, keep) {
  const days = {}, skipped = [];
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  for (const r of rows || []) {
    const d = String(r.d || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !name) continue;
    let si = num(r.saves_in), so = num(r.saves_out), ai = num(r.arr_in), ao = num(r.arr_out);
    const ci = num(r.cancels_in), co = num(r.cancels_out), all = num(r.all_saves), matched = num(r.matched);
    if (si + so > 0 && (all > 0 ? Math.min(1, matched / all) : 0) < MIN_MATCH) { skipped.push({ d, user_id: r.user_id || null, rep: name, saves: si + so }); si = so = ai = ao = 0; }
    if (si + so + ci + co === 0) continue;
    const D = days[d] || (days[d] = {}), k = repKey(name), cur = D[k];
    // Two RevHawk users matched to one employee on a day: add the saves up (one person, two logins); cancels are per employee already.
    D[k] = { name, si: (cur ? cur.si : 0) + si, so: (cur ? cur.so : 0) + so, ai: Math.round(((cur ? cur.ai : 0) + ai) * 100) / 100, ao: Math.round(((cur ? cur.ao : 0) + ao) * 100) / 100, ci: cur ? cur.ci : ci, co: cur ? cur.co : co };
  }
  const out = {};
  for (const [d, v] of Object.entries(prev || {})) if (!keep || d >= keep) out[d] = v;
  for (const [d, v] of Object.entries(days)) out[d] = v;   // a day pulled now replaces what was stored for it
  return { days: out, skipped };
}

