// Loyalty save rates → app_settings.save_rates (scorecards' Save % and Loyalty's RIDDMAS day-by-day board).
// Kicked every hour by loyalty-save-rates-scheduled (schedule in netlify.toml). A background function: up to 15 minutes.
// Everything it does is in netlify/lib/save-rates.js. Needs the RevHawk BigQuery credentials the RevHawk sync uses.
const { createClient } = require('@supabase/supabase-js');
const { requireSyncSecret } = require('../lib/sync-gate.js');
const { runSaveRates } = require('../lib/save-rates.js');

exports.handler = async (event) => {
  const denied = requireSyncSecret(event); if (denied) return denied;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { statusCode: 500, body: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required' };
  try {
    const counts = await runSaveRates(createClient(url, key, { auth: { persistSession: false } }));
    console.log('[loyalty-save-rates] ok', JSON.stringify(counts));
    return { statusCode: 200, body: JSON.stringify(Object.assign({ ok: true }, counts)) };
  } catch (e) {
    console.error('[loyalty-save-rates] failed:', e && e.message);
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: String(e && e.message || e) }) };
  }
};
