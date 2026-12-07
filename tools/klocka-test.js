// Klockan med olästa notiser (Carl 2026-12-07, efter Haris: "en röd prick när jag har skickat meddelande … när man läst
// infon så går pricken bort"): siffran på klockan, listan, rätt sida för varje notis, tryck på en notis i telefonen,
// och siffran på appikonen (badge i varje push, tyst push med 0 när föräldern läst). Testfamilj Sara och Vera Holm.
// Kör lokalt: wrangler dev för cap-api (TEST_LAGE:1, PUSH_BASE:http://127.0.0.1:8799) och serve.py 8808.
// Med cap-push på 8798 (wrangler dev --local, .dev.vars med ADMIN_HEMLIG=testhemlig, en APNS_KEY och
// APNS_HOST=http://127.0.0.1:8797) provas också själva iPhone-notisen mot en låtsas-Apple. UT=<mapp> för skärmbilder.
const { chromium, devices } = require('playwright');
const http = require('http');
const path = require('path');
const UT = process.env.UT || __dirname;
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787', PUSH = 'http://127.0.0.1:8798';
const TEL = '070-444 55 90', TELN = '+46704445590';
const j = (m, p, d, t, bas = API) => fetch(bas + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
let fel = 0;
const koll = (namn, ok, info = '') => { if (!ok) fel++; console.log(`${ok ? '✓' : '✗'} ${namn}${info ? ` | ${info}` : ''}`); };
const lyssna = (port, logg, svar = '{"ok":true,"skickade":1}') => new Promise(r => http.createServer((req, res) => {
  let body = ''; req.on('data', c => { body += c; });
  req.on('end', () => { if (req.method === 'POST') { try { logg.push({ vag: req.url, ...JSON.parse(body) }); } catch { /* ok */ } } res.setHeader('content-type', 'application/json'); res.end(svar); });
}).listen(port, '127.0.0.1', r));
const pushLogg = [], apple = [];
const vanta = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = await f(); if (x) return x; await new Promise(r => setTimeout(r, 150)); } return null; };
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };

(async () => {
  await lyssna(8799, pushLogg);
  await lyssna(8797, apple, '{}');
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  const tok = (await j('POST', '/auth/login', { anvandare: 'haris@test.se', losen: 'testlosen' })).admin;
  const adm = (m, p, d) => j(m, p, d, tok);
  await adm('PUT', '/admin/config/betalning', { swish: '1232852762', pris: 850 });
  await adm('PUT', '/admin/notiser', {});
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Vera', efternamn: 'Holm', fodd: 2016, position: 'mitt' });
  const kid = ny.klient.id;
  const inl = await j('POST', '/auth/kod', { kod: ny.kod });
  await j('POST', '/auth/pin', { losen: 'hemligt1' }, inl.token);
  const tokF = inl.token;

  // ---- servern: olästa räknas, varje push får familjens siffra ----
  const m0 = await j('GET', '/mina', null, tokF);
  koll('ny familj har inga olästa', !!m0.notisSett && !(m0.klient?.notiser || []).some(n => n.t > m0.notisSett), m0.notisSett);
  pushLogg.length = 0;
  const TEXT = 'Ingen träning på lördag, planen är frusen. Vi ses på söndag!';
  const med = await adm('POST', '/admin/notis', { title: 'CAP', text: TEXT });
  const p1 = await vanta(() => pushLogg.find(x => x.vag === '/skicka' && x.text === TEXT));
  koll('meddelandet leder till sin egen sida', !!p1 && p1.hash === `/notis/${med.meddelande?.id}`, p1?.hash);
  koll('meddelandets push har siffran 1 för familjen', p1?.antal?.[kid] === 1, JSON.stringify(p1?.antal?.[kid]));

  const V = veckaOm(9);
  await adm('PUT', `/admin/vecka/${V}`, { oppen: false, slots: [], notis: false });
  const a = await adm('POST', `/admin/vecka/${V}/auto`, { schema: [{ dag: 2, pa: true, start: '16:00', slut: '18:00' }], langd: 60, plats: 'Backavallen', ersatt: true });
  pushLogg.length = 0;
  await adm('PUT', `/admin/vecka/${V}`, { oppen: true, slots: a.vecka.slots, notis: true });
  const p2 = await vanta(() => pushLogg.find(x => x.vag === '/skicka' && x.title === 'Nya tider hos Haris'));
  koll('nya tider leder till bokningssidan för veckan', p2?.hash === `/boka/${V}`, p2?.hash);
  koll('nya tider: siffran 2', p2?.antal?.[kid] === 2, JSON.stringify(p2?.antal?.[kid]));

  pushLogg.length = 0;
  await adm('POST', `/admin/klient/${kid}/paket`, { namn: '10 pass', antal: 10, pris: 6900, betald: true });
  const p3 = await vanta(() => pushLogg.find(x => x.vag === '/skicka' && x.title === 'Nya pass'));
  koll('notis till familjen (nya pass): siffran 3', p3?.antal?.[kid] === 3 && p3.till?.includes(kid), JSON.stringify(p3 && { antal: p3.antal, till: p3.till }));
  const m1 = await j('GET', '/mina', null, tokF);
  const olasta1 = (m1.klient?.notiser || []).filter(n => n.t > m1.notisSett);
  koll('tre olästa i /mina: meddelandet, nya tider, nya pass', olasta1.length === 3 && ['meddelande', 'vecka', 'pass'].every(t => olasta1.some(n => n.typ === t)), olasta1.map(n => n.typ).join(','));

  // ---- appen: klockan, listan, rätt sida ----
  const enhet = { ...devices['iPhone 13'], locale: 'sv-SE' };
  const fc = await b.newContext(enhet);
  await fc.addInitScript(([api, ses]) => {
    try { localStorage.setItem('cap_api', api); const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); d.session = ses; d.notiser = { intro: true, introVer: '1.4', fragat: true, push: true }; d.profile = { name: 'Vera', efternamn: 'Holm', fodd: '2016', age: '10', position: 'mitt', foot: 'Höger', experience: 'Spelat 1–2 år', drom: '', difficulties: [], freq: '2', mer: false }; localStorage.setItem('caponline.v3', JSON.stringify(d)); } catch { /* ok */ }
  }, [API, { token: tokF, user: inl.user, t: Date.now(), nyttLosen: false }]);
  const f = await fc.newPage(); f.on('pageerror', e => errs.push(e.message));
  const bild = async namn => { await f.waitForTimeout(400); await f.screenshot({ path: path.join(UT, namn) }); };
  await f.goto(base + 'index.html#/', { waitUntil: 'load' });
  const siffra = () => f.evaluate(() => { const e = document.querySelector('#notis-knapp .bell-antal'); return e && !e.hidden ? e.textContent : ''; });
  koll('klockan visar 3', !!(await vanta(async () => (await siffra()) === '3')), await siffra());
  await bild('klocka-1-siffra.png');
  pushLogg.length = 0;
  await f.click('#notis-knapp');
  await f.waitForSelector('#notis-meny:not([hidden]) .nm-rad');
  const rader = await f.$$eval('#notis-meny .nm-rad', l => l.map(a => ({ t: a.querySelector('b').textContent, olast: a.classList.contains('olast'), href: a.getAttribute('href') })));
  koll('listan visar notiserna, nyast först, olästa markerade', rader.length === 3 && rader.every(r => r.olast) && rader[0].t === 'Nya pass', JSON.stringify(rader.map(r => r.t)));
  koll('varje notis leder rätt', rader.some(r => r.href === `#/notis/${med.meddelande.id}`) && rader.some(r => r.href === `#/boka/${V}`) && rader.some(r => r.href === '#/mina-pass'), rader.map(r => r.href).join(' '));
  await bild('klocka-2-lista.png');
  koll('siffran försvinner när listan öppnats', !!(await vanta(async () => (await siffra()) === '')));
  const nolla = await vanta(() => pushLogg.find(x => x.vag === '/badge'));
  koll('servern nollar siffran på appikonen', !!nolla && nolla.antal === 0 && nolla.till?.includes(kid), JSON.stringify(nolla));
  const m2 = await j('GET', '/mina', null, tokF);
  koll('läst sparas på servern', !(m2.klient?.notiser || []).some(n => n.t > m2.notisSett));

  await f.click(`#notis-meny a[href="#/notis/${med.meddelande.id}"]`);
  await f.waitForFunction(() => /#\/notis\//.test(location.hash));
  await f.waitForSelector('.notis-hel');
  koll('meddelandet öppnas i sin helhet', (await f.textContent('.notis-hel')) === TEXT && !(await f.isVisible('#notis-meny')));
  await bild('klocka-3-meddelande.png');

  await f.click('#notis-knapp');
  await f.click(`#notis-meny a[href="#/boka/${V}"]`);
  await f.waitForFunction(v => location.hash === `#/boka/${v}`, V);
  const vtext = `ecka ${Number(V.split('-W')[1])}`;
  koll('nya tider öppnar bokningssidan för veckan', !!(await vanta(async () => (await f.textContent('#view')).includes(vtext))), (await f.textContent('#view')).slice(0, 80));

  // ---- en ny notis medan appen är öppen, sedan ett tryck på notisen i telefonen ----
  const TEXT2 = 'Kom ihåg vattenflaskan i morgon!';
  await adm('POST', '/admin/notis', { title: 'CAP', text: TEXT2 });
  await f.evaluate(() => document.dispatchEvent(new CustomEvent('cap:push', { detail: { title: 'CAP', body: 'x' } })));
  koll('ny notis: klockan visar 1', !!(await vanta(async () => (await siffra()) === '1')), await siffra());
  pushLogg.length = 0;
  await f.evaluate(() => document.dispatchEvent(new CustomEvent('cap:notisoppnad')));
  koll('tryck på notisen i telefonen räknas som läst', !!(await vanta(async () => (await siffra()) === '')));
  koll('och siffran på appikonen nollas', !!(await vanta(() => pushLogg.find(x => x.vag === '/badge' && x.antal === 0))));

  // ---- sidan Notiser: meddelanden är länkar ----
  await f.goto(base + 'index.html#/notiser', { waitUntil: 'load' });
  await f.waitForSelector('.notis-lista a');
  const lank = await f.$$eval('.notis-lista a', l => l.map(a => a.getAttribute('href')));
  koll('Notiser: meddelandena leder till sin sida', lank.filter(h => h.startsWith('#/notis/')).length === 2, lank.join(' '));

  // ---- cap-push: badge i iPhone-notisen och den tysta nollningen (om cap-push körs lokalt) ----
  const pushUppe = await fetch(PUSH + '/').then(r => r.ok).catch(() => false);
  if (pushUppe) {
    const ip = 'ab'.repeat(32);
    await j('POST', '/registrera', { hemlig: 'testhemlig', token: ip, kid }, null, PUSH);
    apple.length = 0;
    await j('POST', '/skicka', { hemlig: 'testhemlig', title: 'CAP', text: 'Testnotis', hash: '/notiser', till: [kid], antal: { [kid]: 4 }, vanta: true }, null, PUSH);
    const a1 = apple.find(x => x.vag.includes(ip));
    koll('iPhone-notisen har siffran 4 och texten', a1?.aps?.badge === 4 && a1.aps.alert?.body === 'Testnotis' && a1.hash === '/notiser', JSON.stringify(a1));
    apple.length = 0;
    await j('POST', '/badge', { hemlig: 'testhemlig', till: [kid], antal: 0, vanta: true }, null, PUSH);
    const a2 = apple.find(x => x.vag.includes(ip));
    koll('tyst push nollar siffran utan text', !!a2 && a2.aps?.badge === 0 && !a2.aps.alert && !a2.aps.sound, JSON.stringify(a2));
    koll('badge kräver lösen', (await j('POST', '/badge', { till: [kid], antal: 0 }, null, PUSH)).ok === false);
    await j('POST', '/avregistrera', { token: ip }, null, PUSH);
  } else console.log('– cap-push körs inte på 8798, iPhone-delen hoppas över');

  koll('inga sidfel', !errs.length, errs.join(' | '));
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`);
  await adm('PUT', `/admin/vecka/${V}`, { oppen: false, slots: [], notis: false });
  await b.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
