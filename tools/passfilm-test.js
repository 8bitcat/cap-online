// Passen med film (Carl 2026-11-24): Idag med bokningarna → passet för bokningen, filma (komprimerat i appen 1.4),
// bedömning med tid, känslan från passet, dela, kommentarer åt båda håll med notiser, tiden ovanpå filmen, jämförelse
// med första gången, filmbanken med ⭐ och lagringstaket.
// Kör lokalt: wrangler dev -c wrangler.test.toml (R2 påslaget lokalt) med TEST_LAGE:1 och PUSH_BASE:http://127.0.0.1:8799,
// och python tools/serve.py 8808.
const { chromium, devices } = require('playwright');
const http = require('http');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = process.env.API || 'http://127.0.0.1:8787'; // API=… om 8787 är upptagen
const UT = process.env.UT || __dirname;
const TEL = '070-444 55 61', TELN = '+46704445561';

const pushLogg = [];
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    if (req.method === 'POST') { try { pushLogg.push({ path: req.url, ...JSON.parse(body) }); } catch { /* ok */ } }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(req.method === 'POST' ? { ok: true, skickade: 1 } : { ok: true, telefoner: 1, inloggade: 1, haris: 0 }));
  });
});
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };

(async () => {
  await new Promise(r => mock.listen(+process.env.PUSH_PORT || 8799, '127.0.0.1', r)); // PUSH_PORT om 8799 är upptagen
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim();
  const vantaToast = (p, t) => p.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').replace(/\s+/g, ' ').includes(t), t, { timeout: 12000 }).then(() => true, () => false);
  const toast = p => p.$eval('#toast', e => e.textContent).then(norm).catch(() => '');
  const tomToast = p => p.evaluate(() => { const t = document.querySelector('#toast'); if (t) t.textContent = ''; });

  // ---- Haris i appen 1.4: CapFilm "filmar" och laddar upp en liten fil på riktigt till den lokala R2 ----
  const ctxH = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE', permissions: ['microphone'] });
  await ctxH.addInitScript(api => {
    try { localStorage.setItem('cap_api', api); } catch { /* ok */ }
    const lyss = [];
    window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: n => ['App', 'CapFilm'].includes(n), Plugins: {
      App: { getInfo: async () => ({ version: '1.4' }), addListener: () => ({ catch() {} }), getLaunchUrl: async () => ({}) },
      CapFilm: {
        addListener: async (h, f) => { lyss.push(f); return { remove() {} }; },
        filma: async ({ id }) => { for (const a of [0.3, 0.7, 1]) lyss.forEach(f => f({ steg: 'komprimerar', andel: a })); window.__filmat = (window.__filmat || 0) + 1; return { id, sek: 12.3, fore: 52428800, efter: 9437184 }; },
        laddaUpp: async ({ api, token, klientId, filnamn }) => {
          const j = (m, p, d, typ) => fetch(api + p, { method: m, headers: { authorization: 'Bearer ' + token, ...(typ ? {} : { 'content-type': 'application/json' }) }, body: typ ? d : JSON.stringify(d) }).then(r => r.json());
          const st = await j('POST', '/admin/upload/start', { klientId, filnamn, typ: 'video/mp4', storlek: 2048 });
          if (!st.ok) return st;
          const del = await j('PUT', `/admin/upload/part?key=${encodeURIComponent(st.key)}&uploadId=${encodeURIComponent(st.uploadId)}&part=1`, new Uint8Array(2048), true);
          lyss.forEach(f => f({ steg: 'laddar', andel: 1 }));
          const k = await j('POST', '/admin/upload/complete', { key: st.key, uploadId: st.uploadId, parts: [{ partNumber: 1, etag: del.etag }] });
          return k.ok ? { ok: true, url: k.url, key: k.key, storlek: k.storlek } : k;
        },
        taBort: async () => ({ ok: true }), vantande: async () => ({ filer: [] }),
      },
    } };
  }, API);
  await ctxH.route(/itunes\.apple\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"resultCount":0,"results":[]}' }));
  const a = await ctxH.newPage(); a.on('pageerror', e => errs.push('haris: ' + e.message));
  await a.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]'); await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 8000 }).catch(() => {}); }
  koll('Haris landar på Idag', /#\/admin\/idag$/.test(a.url()), a.url());
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
  await adm('PUT', '/admin/notiser', {});
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Vide', efternamn: 'Exempel', fodd: 2016, position: 'anf' });
  const vide = ny.klient.id;

  // en bokning i dag
  const V = veckaOm(0), dag = ((new Date().getDay() + 6) % 7) + 1;
  await adm('PUT', `/admin/vecka/${V}`, { oppen: false, slots: [] });
  const auto = await adm('POST', `/admin/vecka/${V}/auto`, { schema: [{ dag, pa: true, start: '20:00', slut: '22:00' }], langd: 60, plats: 'Hisings Backa', ersatt: true });
  await adm('PUT', `/admin/vecka/${V}`, { oppen: true, slots: auto.vecka.slots, notis: false });
  const slot = auto.vecka.slots.find(s => s.start === '20:00').id;
  const bok = await adm('POST', `/admin/klient/${vide}/boka`, { v: V, slot });
  koll('Vide bokad i dag 20:00', bok.ok, bok.fel || '');

  // ett tidigare pass med konbanan och en film (för jämförelsen)
  const fore = await adm('POST', '/admin/plan', { uid: vide, barn: 'Vide', titel: 'Pass 10 nov', datum: '2026-11-10', block: [{ id: 'kon001', typ: 'bedomning', titel: 'Konbana', varv: 3 }], delad: true });
  await adm('POST', `/admin/klient/${vide}/bedomning`, { namn: 'Konbana', varv: [31.2, 30.4, 30.8], datum: '2026-11-10', planId: fore.plan.id, blockId: 'kon001' });
  const st0 = await adm('POST', '/admin/upload/start', { klientId: vide, filnamn: 'konbana.mp4', typ: 'video/mp4', storlek: 1024 });
  const del0 = await fetch(`${API}/admin/upload/part?key=${encodeURIComponent(st0.key)}&uploadId=${encodeURIComponent(st0.uploadId)}&part=1`, { method: 'PUT', headers: { authorization: 'Bearer ' + tok }, body: new Uint8Array(1024) }).then(r => r.json());
  const k0 = await adm('POST', '/admin/upload/complete', { key: st0.key, uploadId: st0.uploadId, parts: [{ partNumber: 1, etag: del0.etag }] });
  await adm('POST', `/admin/klient/${vide}/media`, { id: 'mfore01', typ: 'video', url: k0.url, key: k0.key, namn: 'konbana.mp4', planId: fore.plan.id, blockId: 'kon001', storlek: 1024 });
  koll('tidigare pass med konbana och film', fore.ok && k0.ok, k0.fel || '');

  // ---- Idag: bokningen med Kör direkt ----
  await a.goto(base + 'index.html#/admin/klienter'); await a.waitForTimeout(300); await a.goto(base + 'index.html#/admin/idag'); await a.waitForSelector(`[data-action=idag-kor][data-uid="${vide}"]`, { timeout: 10000 }).catch(() => {});
  const idagText = norm(await a.textContent('main'));
  koll('Idag: I dag, 20:00, Vide med Planera och Kör direkt', idagText.includes('I dag') && idagText.includes('20:00') && idagText.includes('Vide Exempel') && !!(await a.$(`[data-action=idag-planera][data-uid="${vide}"]`)), idagText.slice(0, 160));
  await a.screenshot({ path: path.join(UT, 'passfilm-1-idag.png'), fullPage: true });
  await a.click(`[data-action=idag-kor][data-uid="${vide}"]`);
  await a.waitForURL(/#\/admin\/pass\/[a-z0-9]+\/kor$/, { timeout: 10000 }).catch(() => {});
  const planId = (a.url().match(/pass\/([a-z0-9]+)\/kor/) || [])[1];
  const plan0 = (await adm('GET', `/admin/plan/${planId}`)).plan;
  koll('passet hör till bokningen', plan0?.bokning?.v === V && plan0?.bokning?.slot === slot && plan0.uid === vide, JSON.stringify(plan0?.bokning));
  // standardmallen (17 dec) har ingen konbana längre: lägg in den som fjärde moment, som Haris gör i appen
  Object.assign(plan0.block[2], { typ: 'bedomning', titel: 'Konbana', varv: 3, ovningId: '' });
  await adm('PUT', `/admin/plan/${planId}`, plan0); await a.reload();
  const konId = plan0.block[2].id;

  // ---- Kör: filma samtalet (komprimerat), mät konbanan, filma den ----
  await a.waitForSelector('[data-action=pass-filma][data-kalla=kamera]', { timeout: 10000 });
  koll('kör-läget: Filma (appen) + Välj från telefonen', !!(await a.$('[data-action=pass-filma][data-kalla=bibliotek]')) && !(await a.$('#passfilm')));
  await a.click('[data-action=pass-filma][data-kalla=kamera]');
  koll('filmen uppladdad, med storleken före och efter', await vantaToast(a, 'Filmen är uppladdad (50 MB → 9 MB)'), await toast(a));
  await a.click('[data-action=pass-steg][data-d="1"]'); await a.waitForTimeout(500);
  await a.click('[data-action=pass-steg][data-d="1"]'); await a.waitForSelector('.stopur[data-lage=varv]', { timeout: 8000 });
  for (let i = 0; i < 2; i++) { await a.click('#stopurKnapp'); await a.waitForTimeout(350); await a.click('#stopurKnapp'); await a.waitForTimeout(400); }
  await a.click('[data-action=pass-bed-las]');
  await vantaToast(a, 'Bedömning sparad'); await a.waitForTimeout(500);
  const jmf = (await adm('GET', `/admin/plan/${planId}`)).plan.block.find(x => x.id === konId).resultat?.jamfor || '';
  koll('konbanan låst, jämförd med förra gången', /förra gången/.test(jmf) && norm(await a.textContent('main')).includes('förra gången'), jmf);
  await tomToast(a); await a.click('[data-action=pass-filma][data-kalla=kamera]'); await vantaToast(a, 'Filmen är uppladdad');
  // ljud på momentet av misstag, raderas direkt (Haris 2026-12-11)
  await a.waitForTimeout(1500); await tomToast(a); await a.click('[data-action=pass-ljud]'); await a.waitForSelector('[data-action=pass-ljud].rec', { timeout: 8000 }).catch(() => console.log('  inspelningen startade inte')); await a.waitForTimeout(1200); await a.click('[data-action=pass-ljud]');
  await vantaToast(a, 'Ljudet är uppladdat'); await a.waitForTimeout(300);
  const ljudId = (await adm('GET', `/admin/plan/${planId}`)).plan.block.find(x => x.id === konId).media.find(m => m.typ === 'audio')?.id;
  await tomToast(a);
  await a.click(`[data-action=pass-media-bort][data-mid="${ljudId}"]`);
  await a.click(`[data-action=pass-media-bort][data-mid="${ljudId}"]`);
  const raderat = await vantaToast(a, 'Inspelningen är borttagen');
  const konEfter = (await adm('GET', `/admin/plan/${planId}`)).plan.block.find(x => x.id === konId).media;
  koll('kör-läget: ljudet raderat, filmerna kvar', raderat && !!ljudId && !konEfter.some(m => m.id === ljudId) && konEfter.filter(m => m.typ === 'video').length === 1, konEfter.map(m => m.typ).join(','));
  await a.screenshot({ path: path.join(UT, 'passfilm-2-kor.png'), fullPage: true });

  // ---- passets sida: känslan från passet, kommentar, dela ----
  await a.goto(base + `index.html#/admin/pass/${planId}`); await a.waitForSelector('[data-action=pass-kansla]', { timeout: 10000 });
  await a.click('[data-action=pass-kansla]'); await a.waitForSelector('[data-action=pass-kansla] .rec-dot', { timeout: 8000 }).catch(() => {});
  await a.waitForTimeout(1500);
  await a.click('[data-action=pass-kansla]');
  koll('känslan från passet inspelad och uppladdad', await vantaToast(a, 'Inspelningen är sparad på passet'), await toast(a));
  // en till som inte blev bra: radera med två tryck (Haris 2026-12-11)
  await a.waitForTimeout(400); await tomToast(a);
  await a.click('[data-action=pass-kansla]'); await a.waitForTimeout(1200); await a.click('[data-action=pass-kansla]');
  await vantaToast(a, 'Inspelningen är sparad på passet'); await a.waitForTimeout(500);
  const fore2 = (await adm('GET', `/admin/plan/${planId}`)).plan.media;
  const fel2 = fore2.at(-1), medFore = (await adm('GET', `/admin/klient/${vide}`)).media || [];
  const keyFel = medFore.find(m => m.id === fel2?.id)?.key;
  koll('två känslor inspelade, båda i filmlistan', fore2.length === 2 && !!keyFel, `${fore2.length} st, key ${keyFel || '-'}`);
  const knapp = `.panel.brand [data-action=pass-media-bort][data-mid="${fel2.id}"]`;
  await a.click(knapp); await a.waitForTimeout(200);
  koll('första trycket frågar bara', norm(await a.textContent(knapp)) === 'Tryck igen' && (await adm('GET', `/admin/plan/${planId}`)).plan.media.length === 2);
  await a.screenshot({ path: path.join(UT, 'passfilm-2b-radera.png'), fullPage: true });
  await tomToast(a); await a.click(knapp);
  koll('andra trycket raderar', await vantaToast(a, 'Inspelningen är borttagen'), await toast(a));
  const efter2 = (await adm('GET', `/admin/plan/${planId}`)).plan.media, medEfter = (await adm('GET', `/admin/klient/${vide}`)).media || [];
  const r2Svar = await fetch(`${API}/media/${keyFel}`).then(r => r.status);
  koll('borta ur passet, filmlistan och lagringen, den första kvar', efter2.length === 1 && efter2[0].id === fore2[0].id && !medEfter.some(m => m.id === fel2.id) && r2Svar === 404, `pass ${efter2.length}, R2 ${r2Svar}`);
  koll('rutan visar en inspelning', (await a.$$('.panel.brand .media-rad')).length === 1);
  await a.screenshot({ path: path.join(UT, 'passfilm-2c-raderad.png'), fullPage: true });
  // sedan 17 dec visas kommentarsrutan först när momentet har en kommentar: den första läggs in direkt på servern
  koll('Haris kommentar sparad', (await adm('POST', `/admin/plan/${planId}/svar`, { blockId: konId, text: 'Snabbare fötter i dag!' })).ok); await a.reload(); await a.waitForSelector('input[name=delad]');
  await a.waitForTimeout(1500); await a.check('input[name=delad]'); await a.click('form[data-form=pass-spara] button[type=submit]');
  await a.click('[data-svar="1"]', { timeout: 4000 }).catch(() => {}); // frågan om tomma moment
  await vantaToast(a, 'delat med föräldern'); await a.waitForTimeout(800);
  koll('Spara tar inte tillbaka den raderade', (await adm('GET', `/admin/plan/${planId}`)).plan.media.length === 1);
  koll('föräldern får notis när passet delas', pushLogg.some(x => /Passet från Haris/.test(x.title || '')), pushLogg.map(x => x.title).join(' | '));

  // ---- föräldern ----
  const inl = await fetch(API + '/auth/kod', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kod: ny.kod }) }).then(r => r.json());
  await fetch(API + '/auth/pin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + inl.token }, body: JSON.stringify({ losen: 'hemligt1' }) });
  const ctxF = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE' });
  await ctxF.addInitScript(([api, ses]) => {
    try {
      localStorage.setItem('cap_api', api);
      const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}');
      d.session = ses; d.proto = 'app'; d.notiser = { intro: true, introVer: '1.3', fragat: true };
      d.profile = { name: 'Vide', efternamn: 'Exempel', fodd: '2016', age: '10', position: 'anf', foot: 'Höger', experience: 'Spelat 1–2 år', drom: '', difficulties: [], freq: '2', mer: false };
      localStorage.setItem('caponline.v3', JSON.stringify(d));
    } catch { /* ok */ }
  }, [API, { token: inl.token, user: inl.user, t: Date.now(), nyttLosen: false }]);
  const f = await ctxF.newPage(); f.on('pageerror', e => errs.push('förälder: ' + e.message));
  await f.goto(base + `index.html#/med-haris/${planId}`, { waitUntil: 'networkidle' }); await f.waitForSelector('.pf-tid', { timeout: 12000 }).catch(() => {});
  const tider = await f.$$eval('.pf-tid', r => r.map(x => x.textContent));
  koll('tiden ovanpå konbanefilmen', tider.some(t => /^Konbana · \d+,\d s$/.test(t)), tider.join(' | '));
  koll('jämförelse med första gången', !!(await f.$('.pf-jamfor')) && (await f.$$('.pf-jamfor video')).length === 2);
  koll('Haris om passet (ljudet) överst, bara det som är kvar', (await f.$$('.panel.brand audio')).length === 1, `${(await f.$$('.panel.brand audio')).length} ljud`);
  koll('Haris kommentar på momentet', norm(await f.textContent('main')).includes('Snabbare fötter i dag!'));
  await f.fill(`#svar-${konId}`, 'Han har tränat hemma varje dag!'); await f.click(`[data-action=boka-svar][data-block="${konId}"]`);
  koll('förälderns kommentar skickad', await vantaToast(f, 'Skickat till Haris'), await toast(f));
  await f.waitForTimeout(600);
  koll('Haris får notis om förälderns kommentar', pushLogg.some(x => /svarade på passet/.test(x.title || '') && /Konbana: Han har tränat/.test(x.text || '')), pushLogg.map(x => x.title).join(' | '));
  await f.screenshot({ path: path.join(UT, 'passfilm-3-foralder.png'), fullPage: true });
  await f.goto(base + 'index.html#/utveckling', { waitUntil: 'networkidle' }); await f.waitForSelector('.bed-typ', { timeout: 10000 }).catch(() => {});
  koll('Utveckling: jämför första och senaste filmen', !!(await f.$('.bed-typ .pf-jamfor')));

  // ---- Haris svarar → notis till föräldern ----
  await a.goto(base + 'index.html#/admin/idag'); await a.waitForTimeout(300);
  await a.goto(base + `index.html#/admin/pass/${planId}`); await a.waitForSelector('.blockhuvud[data-i="2"]'); await a.waitForTimeout(2500); await a.click('.blockhuvud[data-i="2"]'); await a.waitForSelector(`#svar-${konId}`);
  koll('Haris ser förälderns kommentar', await a.waitForFunction(() => document.querySelector('main').textContent.includes('Han har tränat hemma varje dag!'), null, { timeout: 8000 }).then(() => true, () => false));
  await a.fill(`#svar-${konId}`, 'Det syns!'); await a.click(`[data-action=pass-svar][data-block="${konId}"]`);
  await vantaToast(a, 'Skickat till föräldern'); await a.waitForTimeout(500);
  koll('föräldern får notis när Haris svarar', pushLogg.some(x => /Haris svarade/.test(x.title || '')));

  // ---- filmbanken ----
  await a.goto(base + 'index.html#/admin/filmbank'); await a.waitForSelector('[data-action=fb-vy][data-vy=lista]', { timeout: 12000 }).catch(() => {});
  await a.click('[data-action=fb-vy][data-vy=lista]').catch(() => {}); await a.waitForSelector('.fb-kort', { timeout: 12000 }).catch(() => {});
  const fbText = norm(await a.textContent('main'));
  const kort = (await a.$$('.fb-kort')).length;
  koll('filmbanken: mätaren och filmerna', fbText.includes('av 10 GB') && kort >= 4, `${kort} kort`);
  await a.click('.fb-kort [data-action=fb-marknad]'); await a.waitForTimeout(800);
  await a.click('[data-action=fb-filter][data-f=marknad]'); await a.waitForTimeout(500);
  koll('⭐ till marknadsföring + filtret', (await a.$$('.fb-kort')).length === 1 && !!(await a.$('.fb-kort.marknad')));
  await a.click('[data-action=fb-filter][data-f=bed]'); await a.waitForTimeout(400);
  await a.click('[data-action=fb-jamfor]'); await a.waitForSelector('.pf-jamfor', { timeout: 5000 }).catch(() => {});
  koll('filmbanken: jämför konbanan', !!(await a.$('.pf-jamfor')));
  await a.screenshot({ path: path.join(UT, 'passfilm-4-jamfor.png'), fullPage: true });
  await a.click('[data-action=fb-jamfor-stang]'); await a.click('[data-action=fb-filter][data-f=alla]'); await a.waitForTimeout(400);
  await a.screenshot({ path: path.join(UT, 'passfilm-5-filmbank.png'), fullPage: true });

  // ---- Filmbankens Ta bort tar också bort filmen ur passet ----
  await adm('DELETE', `/admin/klient/${vide}/media/mfore01`);
  const foreEfter = (await adm('GET', `/admin/plan/${fore.plan.id}`)).plan;
  koll('Filmbanken: borttagen film försvinner ur passet', !foreEfter.block[0].media?.some(m => m.id === 'mfore01'), JSON.stringify(foreEfter.block[0].media || []));

  // ---- en passfilm som blivit övningens film: raden försvinner ur passet, filen ligger kvar ----
  const passNu = (await adm('GET', `/admin/plan/${planId}`)).plan;
  const samtal = passNu.block.flatMap(x => x.media || []).find(m => m.typ === 'video' && m.url);
  await adm('PUT', '/admin/ovningsbank/testradera', { namn: 'Testövning radera', film: { url: samtal.url, namn: 'samtal' }, egen: true });
  const bortOv = await adm('DELETE', `/admin/plan/${planId}/media/${samtal.id}`);
  const filKvar = await fetch(samtal.url.replace(/^https?:\/\/[^/]+/, API)).then(r => r.status);
  koll('övningens film: borta ur passet, filen kvar', bortOv.ok && !bortOv.plan.block.some(x => (x.media || []).some(m => m.id === samtal.id)) && filKvar === 200, `R2 ${filKvar}`);
  await adm('DELETE', '/admin/ovningsbank/testradera?egen=1');

  // ---- taket ----
  const full = await adm('POST', '/admin/upload/start', { klientId: vide, filnamn: 'stor.mp4', typ: 'video/mp4', storlek: 10e9 });
  koll('taket: en fil som skulle gå över 9,5 GB stoppas', !full.ok && /Lagringen är full/.test(full.fel || ''), full.fel || '');

  // ---- städa ----
  await adm('POST', `/admin/klient/${vide}/avboka`, { v: V, slot });
  await adm('PUT', `/admin/vecka/${V}`, { oppen: false, slots: [] });
  for (const pl of (await adm('GET', '/admin/planer')).planer.filter(x => x.uid === vide)) await adm('DELETE', `/admin/plan/${pl.id}`);
  await adm('DELETE', `/admin/klient/${vide}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close(); mock.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
