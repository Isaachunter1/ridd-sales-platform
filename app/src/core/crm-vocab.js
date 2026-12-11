// ┌─ src/12-crm-vocab.js ──────────────────────────────────────────────────────
// │ CRM vocabulary — the ONE place the app knows what a FieldRoutes label
// │ MEANS. Every rule in the app (attrition steps, ROR window, CRM
// │ reconciliation, seller-type scoping) asks these predicates instead of
// │ testing a RIDD spelling like "3 Day ROR" or "Upsell - Service Pro".
// │
// │ Generalization (Isaac, Sep 22 2026): the rules stay exactly as built;
// │ what a second company configures is the MAPPING from their FieldRoutes
// │ labels to the buckets the rules read. Nothing configured = RIDD's
// │ spellings (the defaults below), so RIDD's numbers do not move.
// │
// │ Stored in adminRules.crmVocab (same persisted store as the other
// │ Configurations rules). Shape — every key optional:
// │   { rorWindowDays: 3,
// │     reasons:     { ror: ['3 Day ROR'], combined: ['Combined Subscriptions'], renewal: ['Renewal - Outbound', …] },
// │     sellerTypes: { sales_rep: ['Sales Rep'], office_staff: ['Office Staff'], technician: ['Technician'] },
// │     sources:     { d2d: ['Door to Door'], tech_upsell: ['Upsell - Service Pro'], termite_upsell: ['Upsell - Termite Pro'], unset: ['N/A'] } }
// │ A configured list matches by normalized equality; an unconfigured key
// │ falls back to the default pattern for that bucket.
// └────────────────────────────────────────────────────────────────────────

// RIDD defaults — the patterns the app matched on before the vocabulary
// layer existed. Kept as regexes so legacy spellings keep matching.
const CRM_VOCAB_DEFAULTS = Object.freeze({
  rorWindowDays: 3,
  reasons: {
    ror:      /\bror\b|rescission|\b3[-\s]*day/i,   // same as Indicators' legacy _ROR_REASON_RE
    combined: /combined/i,
    renewal:  /renewal/i,
    sns:      /sold,?\s*not\s*started/i,   // sold, never received an initial (paperwork churn, not attrition)
  },
  sellerTypes: {
    sales_rep:    /^sales\s*rep$/i,
    office_staff: /office\s*staff/i,
    technician:   /technician/i,
  },
  sources: {
    d2d:            ['door to door'],
    tech_upsell:    ['upsell - service pro'],
    termite_upsell: ['upsell - termite pro'],
    unset:          ['n/a', ''],
  },
});
const CRM_VOCAB_BUCKETS = Object.freeze({
  reasons:     [['ror', '3-day right of rescission'], ['combined', 'Merged into another subscription on the same account'], ['renewal', 'Closed because the customer renewed onto a new subscription'], ['sns', 'Sold but never started (no initial service)']],
  sellerTypes: [['sales_rep', 'Door-to-door sales rep'], ['office_staff', 'Inside sales / office staff'], ['technician', 'Technician']],
  sources:     [['d2d', 'Door-to-door sale'], ['tech_upsell', 'Technician upsell'], ['termite_upsell', 'Termite upsell by a sales rep'], ['unset', 'Default / blank source that should have been changed']],
});

function _crmNorm(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); }
// Merged vocabulary, memoized on the stored object (predicates run per row).
const _crmVocabMemo = { src: undefined, out: null };
function crmVocab() {
  const rules = (typeof _adminRules === 'function') ? _adminRules() : null;
  const src = rules && rules.crmVocab && typeof rules.crmVocab === 'object' ? rules.crmVocab : null;
  if (_crmVocabMemo.out && _crmVocabMemo.src === src) return _crmVocabMemo.out;
  const listOf = (group, key) => {
    const v = src && src[group] && Array.isArray(src[group][key]) ? src[group][key].map(_crmNorm).filter((x, i, a) => a.indexOf(x) === i) : null;
    return v && v.length ? new Set(v) : null;   // null = not configured → default pattern
  };
  const out = { rorWindowDays: src && Number(src.rorWindowDays) > 0 ? Number(src.rorWindowDays) : CRM_VOCAB_DEFAULTS.rorWindowDays, reasons: {}, sellerTypes: {}, sources: {}, configured: !!src };
  for (const g of ['reasons', 'sellerTypes', 'sources']) for (const k in CRM_VOCAB_DEFAULTS[g]) out[g][k] = listOf(g, k);
  _crmVocabMemo.src = src; _crmVocabMemo.out = out;
  return out;
}
// Answers memoized per vocabulary (speed pass, Nov 2): Reporting → Overview asked ~520k times a render over a few
// hundred distinct reasons / sources. A new vocabulary (crmVocab rebuilds `out` when the saved rules change) starts
// a fresh memo, so a Configurations edit is picked up on the next render.
const _crmMatchMemo = { vocab: null, by: new Map() };
function _crmMatch(group, key, value) {
  const v = crmVocab();
  if (_crmMatchMemo.vocab !== v) { _crmMatchMemo.vocab = v; _crmMatchMemo.by = new Map(); }
  // Nested maps (group → key → raw value) so a hit is three lookups and no string building — ~1M asks a Retention render.
  let g = _crmMatchMemo.by.get(group); if (!g) { g = new Map(); _crmMatchMemo.by.set(group, g); }
  let k = g.get(key); if (!k) { k = new Map(); g.set(key, k); }
  const hit = k.get(value); if (hit !== undefined) return hit;
  const n = _crmNorm(value);
  const set = v[group][key];
  let out;
  if (set) out = set.has(n);
  else { const d = CRM_VOCAB_DEFAULTS[group][key]; out = d instanceof RegExp ? d.test(n) : (Array.isArray(d) ? d.includes(n) : false); }
  if (k.size < 20000) k.set(value, out);
  return out;
}
// ── Predicates the rest of the app uses ──
// Cancel reasons
function crmReasonIs(kind, reason) { return _crmMatch('reasons', kind, reason); }
function crmReasonKind(reason) { for (const k of ['ror', 'combined', 'renewal', 'sns']) if (crmReasonIs(k, reason)) return k; return null; }
// Seller types (FieldRoutes employee type label on the sold-by employee)
function crmSellerRole(typeLabel) { for (const k of ['sales_rep', 'office_staff', 'technician']) if (_crmMatch('sellerTypes', k, typeLabel)) return k; return null; }
function crmSellerIs(kind, typeLabel) { return _crmMatch('sellerTypes', kind, typeLabel); }
// Lead sources
function crmSourceIs(kind, source) { return _crmMatch('sources', kind, source); }
function crmSourceChannel(source) { for (const k of ['d2d', 'tech_upsell', 'termite_upsell', 'unset']) if (crmSourceIs(k, source)) return k; return null; }
// Right-of-rescission window (days) — state law; RIDD's markets are 3.
function crmRorWindowDays() { return crmVocab().rorWindowDays; }
// Display labels for a seller role (what the app calls each seller type).
const CRM_SELLER_LABELS = Object.freeze({ sales_rep: 'Door to Door', technician: 'Technician', office_staff: 'Office Staff' });
function setCrmVocab(obj) { if (typeof _setAdminRule === 'function') _setAdminRule('crmVocab', obj && typeof obj === 'object' ? obj : null); _crmVocabMemo.src = undefined; }

// ── FieldRoutes' clock (Dec 11 2026) ─────────────────────────────────────────────────────────────────────────────
// Every FieldRoutes time stamp (dateAdded, dateUpdated, sold_at) is a wall clock in US Pacific time, daylight saving
// included: UTC-7 from the second Sunday of March to the first Sunday of November, UTC-8 the rest of the year. The app
// had it as "UTC-7 year-round" (checked on Sep 18, in daylight time), so from Nov 1 every sale time read one hour early:
// #186040 was entered at 8:42 AM Mountain and showed as 7:42 AM. Checked Dec 11 against RevHawk's load times and 43
// auto-added sales: each lands 60 to 67 minutes "late" on the old rule, 0 to 7 on this one. (The office offsets in
// _TZ_RAW_OFFSET already count from Pacific: Los Angeles is 0.)
// frClockOffsetHours = hours to ADD to a FieldRoutes wall clock to get UTC. Month is 1-12.
function frClockOffsetHours(y, mo, d, h) {
  const nthSun = (month0, n) => { const first = new Date(Date.UTC(y, month0, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + (n - 1) * 7; };
  const start = nthSun(2, 2), end = nthSun(10, 1);
  const afterStart = mo > 3 || (mo === 3 && (d > start || (d === start && h >= 2)));
  const beforeEnd = mo < 11 || (mo === 11 && (d < end || (d === end && h < 2)));
  return afterStart && beforeEnd ? 7 : 8;
}
// A FieldRoutes wall clock → the real instant (ms).
function frClockToMs(y, mo, d, h, mi, s) { return Date.UTC(y, mo - 1, d, (h || 0) + frClockOffsetHours(y, mo, d, h || 0), mi || 0, s || 0); }
// A real instant → a Date whose UTC fields read as the FieldRoutes wall clock.
function frClockFromMs(ms) {
  // By the instant itself: daylight time runs from 10:00 UTC on the second Sunday of March to 09:00 UTC on the first Sunday of November.
  const y = new Date(ms).getUTCFullYear(), nthSun = (month0, n) => { const first = new Date(Date.UTC(y, month0, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + (n - 1) * 7; };
  const dst = ms >= Date.UTC(y, 2, nthSun(2, 2), 10) && ms < Date.UTC(y, 10, nthSun(10, 1), 9);
  return new Date(ms - (dst ? 7 : 8) * 3600000);
}
