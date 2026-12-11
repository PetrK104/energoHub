// Nahrání vyúčtování z dotazníku JOM: soubory jdou do privátního bucketu a kontakt s odkazy do tabulky fve_vyuctovani.
// Limit těla požadavku u Netlify funkcí je 6 MB, proto celkem nejvýše 4 MB souborů (fotky zmenšuje prohlížeč).
const { adminClient } = require('./_shared');
const crypto = require('crypto');

const BUCKET = 'fve_vyuctovani';
const MAX_FILES = 3;
const MAX_TOTAL = 4 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Typ souboru se ověřuje podle obsahu, ne podle názvu
function detect(buf) {
  if (buf.length > 4 && buf.slice(0, 4).toString('latin1') === '%PDF') return { ext: 'pdf', type: 'application/pdf' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', type: 'image/png' };
  return null;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json(500, { error: 'Server není správně nastaven' });

  let p;
  try { p = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Neplatný požadavek' }); }
  if (p.website) return json(200, { ok: true });

  const jmeno = str(p.name, 200), email = str(p.email, 320), telefon = str(p.phone, 50);
  if (!jmeno || !email || !telefon) return json(400, { error: 'Vyplňte jméno, e-mail a telefon' });
  if (!EMAIL_RE.test(email)) return json(400, { error: 'Zadejte platný e-mail' });
  if (!/^(\+\d{3})?\d{9}$/.test(telefon.replace(/\s/g, ''))) return json(400, { error: 'Zadejte telefon o 9 číslicích, případně s předvolbou, např. +420 777 123 456.' });
  if (p.consent !== true) return json(400, { error: 'Je potřeba souhlas se zpracováním osobních údajů' });
  const souhlasText = str(p.consent_text, 2000);
  if (!souhlasText) return json(400, { error: 'Chybí text souhlasu' });

  const files = Array.isArray(p.files) ? p.files : [];
  if (!files.length) return json(400, { error: 'Přiložte alespoň jeden soubor' });
  if (files.length > MAX_FILES) return json(400, { error: 'Nahrát lze nejvýše ' + MAX_FILES + ' soubory' });

  const parsed = [];
  let total = 0;
  for (const f of files) {
    const buf = Buffer.from(typeof f.data === 'string' ? f.data : '', 'base64');
    const kind = detect(buf);
    if (!kind) return json(400, { error: 'Povolené jsou soubory PDF, JPG a PNG' });
    total += buf.length;
    if (total > MAX_TOTAL) return json(400, { error: 'Soubory jsou dohromady větší než 4 MB' });
    parsed.push({ buf, kind, original: str(f.name, 120) });
  }

  const db = adminClient();
  const folder = new Date().toISOString().slice(0, 7) + '/' + crypto.randomUUID();
  const stored = [];
  for (let i = 0; i < parsed.length; i++) {
    const f = parsed[i];
    const path = folder + '/vyuctovani-' + (i + 1) + '.' + f.kind.ext;
    const up = await db.storage.from(BUCKET).upload(path, f.buf, { contentType: f.kind.type, upsert: false });
    if (up.error) {
      console.error('[upload-vyuctovani] storage', up.error.message);
      return json(500, { error: 'Soubor se nepodařilo uložit' });
    }
    stored.push({ cesta: path, nazev: f.original, typ: f.kind.type, velikost: f.buf.length });
  }

  const vstupy = p.vstupy && typeof p.vstupy === 'object' ? p.vstupy : null;
  const row = {
    jmeno, email, telefon,
    souhlas: true, souhlas_text: souhlasText,
    soubory: stored, pocet_souboru: stored.length,
    vstupy: vstupy && JSON.stringify(vstupy).length <= 5000 ? vstupy : null,
    stranka_url: str(p.page_url, 500) || null
  };
  const { error } = await db.from('fve_vyuctovani').insert(row);
  if (error) {
    console.error('[upload-vyuctovani] insert', error.message);
    return json(500, { error: 'Vyúčtování se nepodařilo uložit' });
  }
  return json(200, { ok: true });
};
