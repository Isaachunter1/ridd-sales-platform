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
