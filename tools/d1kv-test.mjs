// Enhetstest av server/cap-api/src/d1kv.js mot en låtsad D1 (node:sqlite, Node 22+) som räknar frågorna.
//   node --no-warnings tools/d1kv-test.mjs
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
const { d1kv, SCHEMA } = await import(pathToFileURL(process.argv[2] || new URL('../server/cap-api/src/d1kv.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).href);

function fejkD1({ medTabell = true } = {}) {
  const s = new DatabaseSync(':memory:');
  if (medTabell) s.exec(SCHEMA);
  const d = { fragor: 0, satser: 0 };
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    _kor() { d.satser++; const p = s.prepare(sql); return /^\s*select/i.test(sql) ? { results: p.all(...args) } : (p.run(...args), { results: [] }); },
    async all() { d.fragor++; await null; return this._kor(); },
    async run() { d.fragor++; await null; return this._kor(); },
  });
  d.prepare = sql => stmt(sql);
  d.batch = async st => { d.fragor++; await null; s.exec('BEGIN'); try { const r = st.map(x => x._kor()); s.exec('COMMIT'); return r; } catch (e) { s.exec('ROLLBACK'); throw e; } };
  return d;
}
function fejkKV() { const m = new Map(); return { m, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k), get: async k => m.get(k) ?? null }; }

let fel = 0;
const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ' | ' + extra : ''}`); if (!ok) fel++; };

// 1. put/get/json/delete, spegel
{
  const db = fejkD1(), kv = fejkKV();
  const a = d1kv(db, { spegel: kv });
  await a.put('klient:1', JSON.stringify({ namn: 'A' }));
  await a.put('tal', String(5));
  await a.klar();
  const b = d1kv(db, { spegel: kv }); // nytt anrop, tom cache
  koll('json tillbaka', (await b.get('klient:1', 'json'))?.namn === 'A');
  koll('text tillbaka', (await b.get('tal')) === '5');
  koll('{type:json}', (await b.get('klient:1', { type: 'json' }))?.namn === 'A');
  koll('saknad = null', (await b.get('finns-inte')) === null && (await b.get('finns-inte2', 'json')) === null);
  koll('spegeln fick skrivningarna', kv.m.get('tal') === '5' && kv.m.has('klient:1'));
  await b.delete('tal');
  koll('borttagen syns som null i samma anrop', (await b.get('tal')) === null);
  await b.klar();
  koll('borttagen i nytt anrop', (await d1kv(db).get('tal')) === null);
  koll('spegeln fick borttagningen', !kv.m.has('tal'));
  koll('json-objekt är nya varje gång', (await b.get('klient:1', 'json')) !== (await b.get('klient:1', 'json')));
}

// 2. många get i samma varv = en fråga; samma nyckel igen = ingen fråga
{
  const db = fejkD1();
  const a = d1kv(db);
  await Promise.all(Array.from({ length: 250 }, (_, i) => a.put(`k:${String(i).padStart(3, '0')}`, `v${i}`)));
  await a.klar();
  koll('250 put i samma varv = 1 fråga', db.fragor === 1, `frågor ${db.fragor}`);
  const b = d1kv(db); db.fragor = 0;
  const v = await Promise.all(Array.from({ length: 250 }, (_, i) => b.get(`k:${String(i).padStart(3, '0')}`)));
  koll('250 get i samma varv = 1 fråga (batch)', db.fragor === 1 && v[249] === 'v249' && v[0] === 'v0', `frågor ${db.fragor}`);
  await b.get('k:007'); await b.get('k:100');
  koll('cachen: inga nya frågor', db.fragor === 1);
  db.fragor = 0;
  const rader = await d1kv(db).prefix('k:1');
  koll('prefix = 1 fråga, rätt antal och ordning', db.fragor === 1 && rader.length === 100 && rader[0][0] === 'k:100' && rader[99][0] === 'k:199', `${db.fragor} ${rader.length}`);
}

// 3. list med prefix, cursor och limit
{
  const db = fejkD1();
  const a = d1kv(db);
  for (const k of ['vecka:2026-W50', 'vecka:2026-W51', 'vecka:2026-W52', 'veckor', 'vecka', 'plan:x']) a.put(k, '{}');
  await a.put('vecka:2026-W53', '{}');
  const l1 = await a.list({ prefix: 'vecka:', limit: 2 });
  koll('list limit 2', l1.keys.length === 2 && !l1.list_complete && l1.cursor === 'vecka:2026-W51', JSON.stringify(l1));
  const l2 = await a.list({ prefix: 'vecka:', cursor: l1.cursor, limit: 2 });
  koll('list cursor', l2.keys.map(k => k.name).join() === 'vecka:2026-W52,vecka:2026-W53' && l2.list_complete, JSON.stringify(l2));
  const l3 = await a.list({ prefix: 'vecka:' });
  koll('prefix tar inte med "veckor"/"vecka"', l3.keys.length === 4);
  const alla = await a.list();
  koll('list utan prefix', alla.keys.length === 7);
}

// 4. expiration
{
  const db = fejkD1();
  const a = d1kv(db);
  await a.put('sess:x', '1', { expirationTtl: 3600 });
  await a.put('gammal', '1');
  await a.klar();
  db.prepare("UPDATE kv SET e = 1 WHERE k = 'gammal'").run();
  await new Promise(r => setTimeout(r, 0));
  const b = d1kv(db);
  koll('ej utgången syns', (await b.get('sess:x')) === '1');
  koll('utgången syns inte i get', (await b.get('gammal')) === null);
  koll('utgången syns inte i list', (await b.list()).keys.every(k => k.name !== 'gammal'));
  const l = await b.list({ prefix: 'sess:' });
  koll('expiration följer med i list', l.keys[0].expiration > Date.now() / 1000 + 3500);
  await b.stada();
  const n = db.prepare('SELECT count(*) AS n FROM kv').bind();
  koll('stada tar bort utgångna', (await n.all()).results[0].n === 1);
}

// 5. läs-efter-skriv i samma anrop, och prefix ser det som skrivits
{
  const db = fejkD1();
  const a = d1kv(db);
  await a.put('plan:1', JSON.stringify({ id: 1 }));
  await a.klar();
  const b = d1kv(db);
  const p1 = b.put('plan:2', JSON.stringify({ id: 2 }));     // inte väntad än
  const rader = await b.prefix('plan:');
  await p1;
  koll('prefix väntar in skrivningar', rader.length === 2);
  await b.delete('plan:1');
  koll('prefix efter delete', (await b.prefix('plan:')).length === 1);
}

// 6. tabellen saknas (lokal testdatabas) → skapas
{
  const db = fejkD1({ medTabell: false });
  const a = d1kv(db);
  koll('get utan tabell = null', (await a.get('x')) === null);
  await a.put('x', 'y'); await a.klar();
  koll('put efter skapad tabell', (await d1kv(db).get('x')) === 'y');
}

// 7. spegelfel stoppar inte
{
  const db = fejkD1();
  const a = d1kv(db, { spegel: { put: async () => { throw new Error('429 KV tak'); }, delete: async () => { throw new Error('429'); } } });
  const orig = console.warn; let varn = 0; console.warn = () => varn++;
  await a.put('k', 'v'); await a.delete('k'); await a.klar();
  console.warn = orig;
  koll('spegelfel kastas inte vidare', varn === 2);
}

// 8. skrivordning mellan batchar
{
  const db = fejkD1();
  const a = d1kv(db);
  a.put('o', '1');
  await null; await null;
  a.put('o', '2');
  await new Promise(r => setTimeout(r, 5));
  await a.put('o', '3'); await a.klar();
  koll('sista skrivningen vinner', (await d1kv(db).get('o')) === '3');
}

// 9. loop med await put/get i cachen = en fråga för hela loopen (index.js: await sparaKlient i for-loopar)
{
  const db = fejkD1();
  const a = d1kv(db);
  await Promise.all([1, 2, 3].map(i => a.put(`klient:${i}`, '{}'))); await a.klar();
  const b = d1kv(db); db.fragor = 0;
  await b.prefix('klient:');
  for (let i = 0; i < 60; i++) { await b.get(`klient:${i % 3 + 1}`, 'json'); await b.put(`klient:${i % 3 + 1}`, JSON.stringify({ n: i })); await b.put(`staende:${i}`, '1'); }
  await b.klar();
  koll('60 varv med await get+put = 2 frågor (prefix + en batch)', db.fragor === 2, `frågor ${db.fragor}`);
  koll('sista värdet sparat', JSON.parse(await d1kv(db).get('klient:1')).n === 57);
}

// 10. prefix gör att saknade nycklar med prefixet inte kostar frågor
{
  const db = fejkD1();
  const a = d1kv(db);
  await a.put('pam:a', '1'); await a.klar();
  const b = d1kv(db); db.fragor = 0;
  await b.prefix('pam:');
  const v = await Promise.all([b.get('pam:a'), b.get('pam:finns-inte')]);
  await b.get('pam:annan');
  koll('get efter prefix: inga fler frågor', db.fragor === 1 && v[0] === '1' && v[1] === null, `frågor ${db.fragor}`);
}

// 11. klar() kastar när skrivningen misslyckas, och list ser väntande skrivningar
{
  const db = fejkD1();
  const a = d1kv(db);
  a.put('lista:1', 'x'); a.put('lista:2', 'y');
  const l = await a.list({ prefix: 'lista:' });
  koll('list ser skrivningar som väntar', l.keys.length === 2);
  const trasig = fejkD1(); trasig.batch = async () => { throw new Error('D1 nere'); }; const orun = trasig.prepare;
  trasig.prepare = sql => { const s = orun(sql); const b = s.bind; s.bind = (...x) => { const y = b(...x); y.run = async () => { throw new Error('D1 nere'); }; return y; }; return s; };
  const c = d1kv(trasig);
  const ow = console.warn; console.warn = () => {};
  await c.put('x', '1');
  let kastade = false; try { await c.klar(); } catch { kastade = true; }
  console.warn = ow;
  koll('klar() kastar när D1 inte tar emot', kastade);
  let kastade2 = false; try { await d1kv(db).put('x', undefined); } catch { kastade2 = true; }
  koll('put utan värde kastar (som KV)', kastade2);
}

// 12. spegeln: i ordning och med minst 60 s
{
  const db = fejkD1(), steg = [];
  const kv = { put: async (k, v, o) => { await new Promise(r => setTimeout(r, k === 'a' ? 5 : 0)); steg.push(`put ${k}=${v} ${o?.expirationTtl ?? ''}`); }, delete: async k => steg.push(`del ${k}`) };
  const a = d1kv(db, { spegel: kv });
  a.put('a', '1', { expirationTtl: 60 }); a.delete('a'); a.put('b', '2');
  await a.klar();
  koll('spegeln i samma ordning som D1', steg.join('|') === 'put a=1 60|del a|put b=2 ', steg.join('|'));
}

console.log(fel ? `${fel} FEL` : 'alla gröna');
process.exit(fel ? 1 : 0);
