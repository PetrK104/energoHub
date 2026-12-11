// Našeptávač adres (Mapy.cz). Klíč zůstává na serveru v proměnné MAPY_API_KEY, prohlížeč ho nikdy nevidí.
// Výsledky se nesmějí cachovat (podmínky Mapy.com, čl. 4.6.2), proto no-store.
// Když klíč chybí nebo služba selže, vrací prázdný seznam, formulář pak funguje jako obyčejné pole.
const json = (items, status = 200) => ({
  statusCode: status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify({ items }),
});

// Ochrana proti zneužití klíče (čl. 4.2 podmínek Mapy.com): volat smí jen náš web a jedna IP má limit dotazů.
// Počítadlo je v paměti jedné instance funkce, takže jde o základní zábranu, ne o přesný limit.
const hits = new Map();
const LIMIT = 40, WINDOW_MS = 60 * 1000;
function limited(ip) {
  const now = Date.now();
  const rec = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  rec.push(now);
  hits.set(ip, rec);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
  return rec.length > LIMIT;
}
function fromOurSite(h) {
  const src = h.origin || h.referer || '';
  let host;
  try { host = new URL(src).host; } catch (e) { return false; }
  const own = String(h['x-forwarded-host'] || h.host || '').toLowerCase();
  return host.toLowerCase() === own || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return json([], 405);
  const h = event.headers || {};
  if (!fromOurSite(h)) return json([], 403);
  if (limited(h['x-nf-client-connection-ip'] || h['client-ip'] || 'unknown')) return json([], 429);
  const key = process.env.MAPY_API_KEY;
  const q = String((event.queryStringParameters || {}).q || '').trim().slice(0, 150);
  if (!key || q.length < 3) return json([]);

  const url = new URL('https://api.mapy.cz/v1/suggest');
  url.searchParams.set('query', q);
  url.searchParams.set('lang', 'cs');
  url.searchParams.set('limit', '6');
  url.searchParams.append('type', 'regional.address');
  url.searchParams.append('type', 'regional.street');
  url.searchParams.append('type', 'regional.municipality');
  url.searchParams.set('locality', 'cz');

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(url, { headers: { 'X-Mapy-Api-Key': key }, signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return json([]);
    const data = await r.json();
    const items = (data.items || []).map((i) => {
      const loc = String(i.location || '').replace(/,?\s*Česko$/, '');
      const text = [i.name, loc].filter(Boolean).join(', ') + (i.zip ? ', ' + i.zip : '');
      return { text };
    }).filter((i) => i.text);
    return json(items);
  } catch (e) {
    return json([]);
  }
};
