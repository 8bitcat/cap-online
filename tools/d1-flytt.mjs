// Flyttar cap-api:s data från KV till D1 (2026-12-19).
//   node tools/d1-flytt.mjs ogonblick <ut.json>                 läser alla nycklar + värden + expiration ur KV
//   node tools/d1-flytt.mjs skriv <db-id> <ny.json> [<forra.json>]  skriver till D1: allt, eller bara skillnaden mot förra
//                                                        ögonblicksbilden (ändrade, nya och borttagna nycklar)
//   node tools/d1-flytt.mjs jamfor <db-id> <snap.json>          räknar och jämför D1 mot ögonblicksbilden
// Token: wranglers OAuth-token (kör `npx wrangler whoami` först så att den förnyas). Skrivs aldrig ut.
import fs from 'node:fs';
import path from 'node:path';

const ACC = '4c4468f15d6997b937c3bab0b625a085';
const NS = '82d710ec9f334606ac2fc8ab2f0aaca5';
const cfg = fs.readFileSync(path.join(process.env.APPDATA, 'xdg.config/.wrangler/config/default.toml'), 'utf8');
const TOK = /oauth_token = "([^"]+)"/.exec(cfg)[1];
const API = `https://api.cloudflare.com/client/v4/accounts/${ACC}`;

async function cf(url, opt = {}) {
  for (let f = 0; ; f++) {
    const r = await fetch(API + url, { ...opt, headers: { authorization: `Bearer ${TOK}`, 'content-type': 'application/json', ...opt.headers } });
    const t = await r.text();
    let d; try { d = JSON.parse(t); } catch { d = null; }
    if (r.ok && (d?.success !== false)) return d;
    if (f < 3 && (r.status === 429 || r.status >= 500)) { await new Promise(s => setTimeout(s, 1500 * (f + 1))); continue; }
    throw new Error(`${r.status} ${url}: ${t.slice(0, 300)}`);
  }
}

async function ogonblick(ut) {
  const nycklar = []; let cursor = '';
  do {
    const d = await cf(`/storage/kv/namespaces/${NS}/keys?limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    nycklar.push(...d.result); cursor = d.result_info?.cursor || '';
  } while (cursor);
  const data = {};
  for (let i = 0; i < nycklar.length; i += 100) {
    const del = nycklar.slice(i, i + 100);
    let varden;
    try {
      const d = await cf(`/storage/kv/namespaces/${NS}/bulk/get`, { method: 'POST', body: JSON.stringify({ keys: del.map(k => k.name), type: 'text' }) });
      varden = d.result.values;
    } catch (e) {
      // reserv: en och en
      console.error('bulk/get gick inte, läser en och en:', String(e.message).slice(0, 120));
      varden = {};
      for (const k of del) {
        const r = await fetch(`${API}/storage/kv/namespaces/${NS}/values/${encodeURIComponent(k.name)}`, { headers: { authorization: `Bearer ${TOK}` } });
        varden[k.name] = r.status === 404 ? null : await r.text();
      }
    }
    for (const k of del) if (varden[k.name] != null) data[k.name] = { v: varden[k.name], e: k.expiration || null };
  }
  fs.writeFileSync(ut, JSON.stringify(data));
  const storst = Object.entries(data).sort((a, b) => b[1].v.length - a[1].v.length)[0];
  console.log(`ögonblick: ${Object.keys(data).length} nycklar, ${Object.values(data).reduce((s, x) => s + x.v.length, 0)} tecken, störst ${storst?.[0]} ${storst?.[1].v.length}`);
}

async function d1(db, sql, params = []) {
  const d = await cf(`/d1/database/${db}/query`, { method: 'POST', body: JSON.stringify({ sql, params }) });
  return d.result?.[0]?.results || [];
}

async function skriv(db, nyF, forraF) {
  const ny = JSON.parse(fs.readFileSync(nyF, 'utf8'));
  const forra = forraF ? JSON.parse(fs.readFileSync(forraF, 'utf8')) : null;
  const upsert = Object.entries(ny).filter(([k, x]) => !forra || !forra[k] || forra[k].v !== x.v || forra[k].e !== x.e);
  const bort = forra ? Object.keys(forra).filter(k => !(k in ny)) : [];
  // 33 rader per fråga (99 bundna parametrar, taket är 100); stora värden får en egen fråga
  let i = 0;
  while (i < upsert.length) {
    const del = []; let storlek = 0;
    while (i < upsert.length && del.length < 33 && (del.length === 0 || storlek + upsert[i][1].v.length < 400_000)) { storlek += upsert[i][1].v.length; del.push(upsert[i++]); }
    await d1(db, `INSERT INTO kv (k, v, e) VALUES ${del.map(() => '(?, ?, ?)').join(', ')} ON CONFLICT(k) DO UPDATE SET v = excluded.v, e = excluded.e`,
      del.flatMap(([k, x]) => [k, x.v, x.e]));
  }
  for (let j = 0; j < bort.length; j += 90) {
    const del = bort.slice(j, j + 90);
    await d1(db, `DELETE FROM kv WHERE k IN (${del.map(() => '?').join(', ')})`, del);
  }
  console.log(`skrivet: ${upsert.length} nycklar${forra ? ` (skillnad mot ${path.basename(forraF)})` : ''}, borttagna: ${bort.length}${bort.length ? ' ' + bort.join(', ') : ''}`);
}

async function jamfor(db, snapF) {
  const snap = JSON.parse(fs.readFileSync(snapF, 'utf8'));
  const rader = await d1(db, 'SELECT k, v, e FROM kv');
  const m = new Map(rader.map(r => [r.k, r]));
  const saknas = Object.keys(snap).filter(k => !m.has(k));
  const olika = Object.keys(snap).filter(k => m.has(k) && m.get(k).v !== snap[k].v);
  const extra = rader.filter(r => !(r.k in snap)).map(r => r.k);
  console.log(`D1: ${rader.length} rader, ögonblick: ${Object.keys(snap).length}. saknas i D1: ${saknas.length}${saknas.length ? ' ' + saknas.slice(0, 10).join(', ') : ''}; olika värde: ${olika.length}${olika.length ? ' ' + olika.slice(0, 10).join(', ') : ''}; bara i D1: ${extra.length}${extra.length ? ' ' + extra.slice(0, 10).join(', ') : ''}`);
}

const [, , cmd, a, b, c] = process.argv;
if (cmd === 'ogonblick') await ogonblick(a);
else if (cmd === 'skriv') await skriv(a, b, c);
else if (cmd === 'jamfor') await jamfor(a, b);
else console.log('node tools/d1-flytt.mjs ogonblick <ut.json> | skriv <db-id> <ny.json> [<forra.json>] | jamfor <db-id> <snap.json>');
