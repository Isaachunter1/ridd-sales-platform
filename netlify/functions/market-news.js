// ── Market Watch: pest-control industry news, refreshed daily ───────────
// GET /api/market-news → { items: [{ t, src, url, d, k }], fetchedAt, sources }
// Per Isaac, Dec 21 2026: "can this refresh daily? ANYTHING related to pest control space that is relevant. M&A deals,
// quarterly earnings". Public feeds only, for FIXED queries (no input is taken, so this cannot fetch anything else):
// Google News search RSS for pest-control M&A, the public players' earnings and the industry, plus Rollins' SEC filings.
// Only the headline, publisher, date and link are passed on (no article text is copied); the app links out to read it.
// No secrets, no customer data, nothing stored. The CDN keeps the answer up to 12 hours, so it refreshes at least daily.
const DAYS = 45, MAX = 40, UA = 'Mozilla/5.0 (compatible; ridd-market-watch; ridd.com)';
const GN = (q) => 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:' + DAYS + 'd') + '&hl=en-US&gl=US&ceid=US:en';
const FEEDS = [
  ['news', GN('"pest control" (acquisition OR acquires OR acquired OR merger OR "private equity")')],
  ['news', GN('(Rollins OR Orkin OR Rentokil OR Terminix) (earnings OR results OR quarter OR guidance OR acquisition)')],
  ['news', GN('(Anticimex OR Aptive OR "Arrow Exterminators" OR "Massey Services" OR "Ecolab pest" OR "Truly Nolen" OR "Hawx") pest')],
  ['news', GN('"pest control industry" OR "pest control market" OR "pest management" company')],
  ['sec', 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0000084839&type=&dateb=&owner=include&count=15&output=atom'],
];
const RELEVANT = /pest|extermin|termite|mosquito|rodent|bed ?bug|rollins|orkin|rentokil|terminix|anticimex|aptive|ecolab|truly nolen|massey|hawx|lawn/i;
async function getText(url) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, text/xml' } }); if (!r.ok) throw new Error('http ' + r.status); return await r.text(); }
  finally { clearTimeout(t); }
}
const ent = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n))).replace(/\s+/g, ' ').trim();
const tag = (x, n) => { const m = new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>', 'i').exec(x); return m ? ent(m[1]) : ''; };
function parseRss(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)) { const x = m[1];
    let t = tag(x, 'title'), src = tag(x, 'source'); const url = tag(x, 'link'), d = Date.parse(tag(x, 'pubDate'));
    if (src && t.endsWith(' - ' + src)) t = t.slice(0, -(src.length + 3));
    if (t && url && d) out.push({ t, src, url, d: new Date(d).toISOString() }); }
  return out;
}
function parseSec(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) { const x = m[1];
    const form = (/<category[^>]*term="([^"]+)"/i.exec(x) || [])[1] || '', url = (/<link[^>]*href="([^"]+)"/i.exec(x) || [])[1] || '', d = Date.parse(tag(x, 'updated'));
    if (!/^(10-K|10-Q|8-K|DEF 14A|S-4|425)$/i.test(form) || !url || !d) continue;
    out.push({ t: 'Rollins filed a ' + form + (/^8-K$/i.test(form) ? ' (current report)' : /^10-Q$/i.test(form) ? ' (quarterly report)' : /^10-K$/i.test(form) ? ' (annual report)' : ''), src: 'SEC EDGAR', url: url.replace(/&amp;/g, '&'), d: new Date(d).toISOString(), k: 'filing' }); }
  return out;
}
const kindOf = (t) => /acqui|merger|merges|\bbuys\b|bought|private equity|to be sold|sells .*business|divest|deal\b/i.test(t) ? 'm&a' : /earning|quarter|\bq[1-4]\b|results|revenue|guidance|dividend|outlook|eps\b/i.test(t) ? 'earnings' : 'industry';
exports.handler = async () => {
  const got = await Promise.all(FEEDS.map(async ([kind, url]) => { try { const x = await getText(url); return { ok: true, items: kind === 'sec' ? parseSec(x) : parseRss(x) }; } catch (e) { return { ok: false, items: [] }; } }));
  const cut = Date.now() - DAYS * 86400000, seen = new Set(), items = [];
  for (const it of got.flatMap(g => g.items).sort((a, b) => b.d.localeCompare(a.d))) {
    if (Date.parse(it.d) < cut) continue;
    if (it.k !== 'filing' && !RELEVANT.test(it.t)) continue;
    const key = it.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80); if (seen.has(key)) continue; seen.add(key);
    items.push({ t: it.t.slice(0, 240), src: it.src.slice(0, 80), url: it.url, d: it.d.slice(0, 10), k: it.k || kindOf(it.t) });
    if (items.length >= MAX) break;
  }
  return { statusCode: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', 'netlify-cdn-cache-control': 'public, s-maxage=43200, stale-while-revalidate=86400' },
    body: JSON.stringify({ items, fetchedAt: new Date().toISOString(), sources: got.filter(g => g.ok).length + ' of ' + FEEDS.length }) };
};
module.exports._test = { parseRss, parseSec, kindOf };
