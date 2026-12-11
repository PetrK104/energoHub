// Našeptávač adres (Mapy.cz). Klíč zůstává na serveru v proměnné MAPY_API_KEY, prohlížeč ho nikdy nevidí.
// Když klíč chybí nebo služba selže, vrací prázdný seznam, formulář pak funguje jako obyčejné pole.
const json = (items, status = 200) => ({
  statusCode: status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  body: JSON.stringify({ items }),
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return json([], 405);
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
