// Lagringen ovanpå D1 med samma gränssnitt som KV: get, put, delete och list (Carl 2026-12-19: "kan vi göra flytten
// till d1?"). KV:s gratisnivå tillåter 1 000 list-anrop om dygnet för hela kontot, och CAP använde 780 av dem den
// 17 dec. D1 tillåter 5 miljoner lästa och 100 000 skrivna rader om dygnet.
//
// D1 tillåter bara 50 frågor per anrop till workern på gratisnivån (en batch räknas som en). Därför:
//  - get som startas i samma varv (Promise.all över många nycklar) blir EN fråga (WHERE k IN …)
//  - allt som lästs eller skrivits under anropet ligger i en cache, så samma nyckel läses bara en gång
//  - put och delete samlas och skickas som EN batch (en transaktion): när koden väntar på något annat, före list och
//    prefix, och när anropet är klart (klar(), som index.js kör innan svaret går ut). put/delete är alltså klara
//    direkt för koden; ett fel kommer från klar(), och då svarar index.js med ett fel i stället för halvsparad data.
//    Det gör att en loop som sparar en kund i taget (await sparaKlient i for-loopar) inte kostar en fråga per varv.
//  - prefix(p) hämtar alla nycklar med prefixet och deras värden i en enda fråga (ersätter list + en get per nyckel),
//    och efter det svarar get på nycklar med prefixet ur cachen utan att fråga D1.
//
// Tabellen: kv(k TEXT PRIMARY KEY, v TEXT, e INTEGER) WITHOUT ROWID. e = när nyckeln går ut, sekunder sedan 1970,
// som KV:s expiration. Utgångna rader syns inte och städas bort av stada(), som schemat kör en gång i timmen.
//
// spegel = KV-namnrymden: varje skrivning görs också där, i samma ordning, så att vi kan gå tillbaka till KV
// (LAGRING = "kv") utan att något saknas. Ett fel i spegeln (t.ex. KV:s dygnstak) stoppar aldrig anropet.

export const SCHEMA = 'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, e INTEGER) WITHOUT ROWID';
const BIT = 90;              // bundna parametrar per fråga (D1 tillåter 100)
const VARNA = 40;            // varna i loggen när ett anrop närmar sig D1:s tak på 50 frågor
const sek = () => Math.floor(Date.now() / 1000);
// första nyckeln efter alla som börjar med p. Nycklarna är ASCII; UTF-8 sorteras i kodpunktsordning.
const efter = p => p.slice(0, -1) + String.fromCharCode(p.charCodeAt(p.length - 1) + 1);

function tolka(s, typ) {
  if (s == null) return null;
  const t = typ && typeof typ === 'object' ? typ.type : typ;
  if (t === 'json') return JSON.parse(s);
  if (t === 'arrayBuffer') return new TextEncoder().encode(s).buffer;
  if (t === 'stream') return new Response(s).body;
  return s;
}
function somText(v) {
  if (v == null) throw new TypeError('d1kv: put utan värde');   // som KV
  return typeof v === 'string' ? v : v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? new TextDecoder().decode(v) : String(v);
}

export function d1kv(db, { spegel = null, varna = VARNA } = {}) {
  const cache = new Map();   // nyckel -> värdet som text, eller null om den inte finns
  const kompletta = [];      // prefix som hämtats i sin helhet med prefix()
  let lasKo = null;          // get som väntar på att skickas
  let skrivKo = [];          // put/delete som väntar på att skickas: { stmt, speg }
  let timer = null;
  let sistaSkriv = Promise.resolve();
  let skrivFel = null;
  let fragor = 0;

  // en fråga mot D1. Saknas tabellen (ny lokal testdatabas) skapas den och frågan görs om.
  async function kor(fn) {
    if (++fragor === varna) console.warn(`d1kv: ${varna} frågor i samma anrop, taket är 50`);
    try { return await fn(); } catch (e) {
      if (!/no such table/i.test(String(e?.message || e))) throw e;
      fragor++; await db.prepare(SCHEMA).run();
      return await fn();
    }
  }

  // ---------- läsa ----------
  async function lasNu(ko) {
    if (lasKo === ko) lasKo = null;
    const nycklar = [...ko.nycklar].filter(k => !cache.has(k));
    if (!nycklar.length) return;
    const nu = sek(), delar = [];
    for (let i = 0; i < nycklar.length; i += BIT) delar.push(nycklar.slice(i, i + BIT));
    const st = delar.map(d => db.prepare(`SELECT k, v FROM kv WHERE k IN (${d.map(() => '?').join(',')}) AND (e IS NULL OR e > ?)`).bind(...d, nu));
    const svar = await kor(() => st.length === 1 ? st[0].all().then(r => [r]) : db.batch(st));
    const funna = new Map();
    for (const r of svar) for (const x of r.results || []) funna.set(x.k, x.v);
    // en put under tiden vinner över det som lästes
    for (const k of nycklar) if (!cache.has(k)) cache.set(k, funna.has(k) ? funna.get(k) : null);
  }

  function get(k, typ) {
    k = String(k);
    if (!cache.has(k) && kompletta.some(p => k.startsWith(p))) cache.set(k, null);
    if (cache.has(k)) return Promise.resolve(tolka(cache.get(k), typ));
    if (!lasKo) { const ko = lasKo = { nycklar: new Set() }; ko.p = Promise.resolve().then(() => lasNu(ko)); }
    lasKo.nycklar.add(k);
    return lasKo.p.then(() => tolka(cache.has(k) ? cache.get(k) : null, typ));
  }

  // ---------- skriva ----------
  async function skrivNu(del) {
    const st = del.map(x => x.stmt());
    await kor(() => st.length === 1 ? st[0].run() : db.batch(st));
    if (spegel) for (const x of del) await x.speg().catch(e => console.warn('d1kv: spegeln till KV misslyckades', String(e?.message || e)));
  }
  // skickar det som väntar; batcharna körs i tur och ordning, så att en senare skrivning aldrig hinner före en tidigare
  function skicka() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!skrivKo.length) return sistaSkriv;
    const del = skrivKo; skrivKo = [];
    const p = sistaSkriv.then(() => skrivNu(del));
    sistaSkriv = p.catch(e => { skrivFel ||= e; });
    return p;
  }
  function koa(stmt, speg) {
    skrivKo.push({ stmt, speg });
    // skickas när koden väntar på något annat (eller av klar()/list/prefix före dess)
    if (!timer) timer = setTimeout(() => { timer = null; skicka().catch(e => console.warn('d1kv: skrivningen misslyckades', String(e?.message || e))); }, 0);
    return Promise.resolve();
  }
  // väntar in alla skrivningar; kastar om någon misslyckades under anropet
  async function klar() {
    skicka();
    await sistaSkriv;
    if (skrivFel) { const e = skrivFel; skrivFel = null; throw e; }
  }

  function put(k, v, o = {}) {
    k = String(k);
    const s = somText(v);
    const e = o?.expiration ? Math.floor(o.expiration) : o?.expirationTtl ? sek() + Math.max(60, Math.floor(o.expirationTtl)) : null;
    cache.set(k, s);
    return koa(
      () => db.prepare('INSERT INTO kv (k, v, e) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, e = excluded.e').bind(k, s, e),
      // KV vill ha minst 60 s kvar; spegeln går efter D1-skrivningen, så tiden räknas om
      () => spegel.put(k, s, e ? { expirationTtl: Math.max(60, e - sek()) } : undefined));
  }

  function del(k) {
    k = String(k);
    cache.set(k, null);
    return koa(() => db.prepare('DELETE FROM kv WHERE k = ?').bind(k), () => spegel.delete(k));
  }

  // ---------- lista ----------
  // som KV:s list: { keys: [{ name, expiration? }], list_complete, cursor }
  async function list({ prefix = '', cursor, limit = 1000 } = {}) {
    await skicka();
    const villkor = ['(e IS NULL OR e > ?)'], arg = [sek()];
    if (prefix) { villkor.push('k >= ?', 'k < ?'); arg.push(prefix, efter(prefix)); }
    if (cursor) { villkor.push('k > ?'); arg.push(cursor); }
    const n = Math.max(1, Math.min(1000, limit | 0 || 1000));
    const r = await kor(() => db.prepare(`SELECT k, e FROM kv WHERE ${villkor.join(' AND ')} ORDER BY k LIMIT ?`).bind(...arg, n + 1).all());
    const rader = r.results || [], mer = rader.length > n, keys = rader.slice(0, n);
    return {
      keys: keys.map(x => (x.e ? { name: x.k, expiration: x.e } : { name: x.k })),
      list_complete: !mer,
      ...(mer ? { cursor: keys.at(-1).k } : {}),
    };
  }

  // alla nycklar med prefixet och deras värden i en fråga: [[nyckel, värde som text], …] sorterat på nyckeln
  async function prefix(p) {
    await skicka();
    const villkor = ['(e IS NULL OR e > ?)'], arg = [sek()];
    if (p) { villkor.push('k >= ?', 'k < ?'); arg.push(p, efter(p)); }
    const r = await kor(() => db.prepare(`SELECT k, v FROM kv WHERE ${villkor.join(' AND ')} ORDER BY k`).bind(...arg).all());
    for (const x of r.results || []) if (!cache.has(x.k)) cache.set(x.k, x.v);
    if (!kompletta.includes(p)) kompletta.push(p);
    // cachen har allt med prefixet nu, och det som skrivits under anropet gäller före det som lästes
    const ut = [];
    for (const [k, v] of cache) if (k.startsWith(p) && v != null) ut.push([k, v]);
    return ut.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }

  // tar bort utgångna rader (schemat, en gång i timmen)
  const stada = () => kor(() => db.prepare('DELETE FROM kv WHERE e IS NOT NULL AND e <= ?').bind(sek()).run());

  return { get, put, delete: del, list, prefix, klar, stada, get fragor() { return fragor; } };
}
