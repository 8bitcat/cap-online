// Haris 2026-12-11 (röstmeddelanden): tiderna syns bredvid filmerna, och föräldern ser filmer, ljud och tider i mappar
// per pass och moment i stället för en lång lista. Kör mot API:t lokalt (samma som haris-1213-test.js).
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const TEL = '070-555 12 21';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const nyFlik = async (namn, enhet) => {
    const ctx = await b.newContext({ ...enhet, locale: 'sv-SE' });
    await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(namn + ': ' + e.message)); return p;
  };
  const text = (p, sel) => p.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');

  const a = await nyFlik('haris', { viewport: { width: 1280, height: 900 } });
  await a.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 }); await a.waitForTimeout(800);
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705551221')) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Leo', efternamn: 'Holm', fodd: 2015 });
  const kid = ny.klient.id, kod = ny.kod;

  // ett delat pass: samtal (ljud), konbana (bedömning + film), sprint (bara tider, ingen film)
  const datum = new Date().toISOString().slice(0, 10);
  const pl = (await adm('POST', '/admin/plan', { titel: 'Pass med Haris', datum, uid: kid, barn: 'Leo', delad: true, anteckning: '', block: [
    { id: 'blsam1', typ: 'samtal', titel: 'Samtal före', minuter: 3 },
    { id: 'blkon1', typ: 'bedomning', titel: 'Konbana', minuter: 6, varv: 3, klar: true, resultat: { varv: [30.1, 28.2, 27.9], medel: 28.7, bast: 27.9, jamfor: 'första mätningen' } },
    { id: 'blspr1', typ: 'tid', titel: 'Sprint 20 m', minuter: 5, mal: 4, klar: true, tider: [{ sek: 4.2, t: datum }, { sek: 3.9, t: datum }] },
  ] })).plan;
  const film = 'http://127.0.0.1:8808/media/uppvarmning-bollkontroll.mp4';
  await adm('POST', `/admin/klient/${kid}/media`, { id: 'mfilm1', typ: 'video', url: film, namn: 'Konbana.mp4', titel: `Konbana · Leo ${datum}`, t: `${datum}T10:05:00`, planId: pl.id, blockId: 'blkon1', delad: true });
  await adm('POST', `/admin/klient/${kid}/media`, { id: 'mljud1', typ: 'audio', url: film, namn: 'Samtal.m4a', titel: `Samtal före · Leo ${datum}`, t: `${datum}T10:00:00`, planId: pl.id, blockId: 'blsam1', delad: true });
  // passet behöver blockens inspelningar också (som när Haris filmar)
  const pl2 = (await adm('GET', `/admin/plan/${pl.id}`)).plan;
  pl2.block[0].media = [{ id: 'mljud1', typ: 'audio', url: film, namn: 'Samtal.m4a', t: `${datum}T10:00:00` }];
  pl2.block[1].media = [{ id: 'mfilm1', typ: 'video', url: film, namn: 'Konbana.mp4', t: `${datum}T10:05:00` }];
  await adm('PUT', `/admin/plan/${pl.id}`, pl2);

  // ---- Haris: klientsidan, mappen visar tiderna under momenten ----
  await a.goto(base + `index.html#/admin/klient/${kid}`); await a.reload({ waitUntil: 'networkidle' });
  await a.waitForSelector('.mapp-kort', { timeout: 15000 });
  koll('Haris: mappkortet räknar tiderna', (await text(a, '.mapp-kort')).includes('2 tider'), await text(a, '.mapp-kort'));
  await a.click('.mapp-kort'); await a.waitForSelector('.mapp-sida', { timeout: 5000 });
  const hm = await a.$$eval('.mapp-sida .mapp-moment', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  const ht = await a.$$eval('.mapp-sida .mapp-tid', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  koll('Haris: momenten i passets ordning, sprinten med fast den inte filmades', hm.join('|') === 'Samtal före 1|Konbana 1|Sprint 20 m', hm.join('|'));
  koll('Haris: tiderna syns', ht.length === 2 && ht[0].includes('Medel 28,7 s') && ht[1].includes('4,2 s, 3,9 s') && ht[1].includes('mål 4 s'), ht.join(' | '));
  await a.screenshot({ path: path.join(UT, 'tider-haris.png'), fullPage: true });

  // ---- Filmbanken: samma tid under momentet ----
  await a.click('a[href="#/admin/filmbank"], [data-tab="/admin/filmbank"]');
  const fb = await a.waitForSelector(`.mapp-kort[data-mapp="${pl.id}"]`, { timeout: 15000 }).then(() => true, () => false);
  if (fb) { await a.click(`.mapp-kort[data-mapp="${pl.id}"]`); await a.waitForSelector('.mapp-sida', { timeout: 5000 }); }
  const fbt = await a.$$eval('.mapp-sida .mapp-tid', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim())).catch(() => []);
  const fbApi = (await adm('GET', '/admin/passfilmer')).filmer.find(x => x.id === 'mfilm1');
  koll('Filmbanken: tiden under Konbana', fbt.some(x => x.includes('Medel 28,7 s')), `kort=${fb} ${fbt.join(' | ')} api=${JSON.stringify(fbApi?.plan || null).slice(0, 200)}`);

  // ---- föräldern: Utveckling har mappar per pass ----
  const f = await nyFlik('förälder', devices['iPhone 13']);
  await f.goto(base + 'index.html#/k/' + kod, { waitUntil: 'networkidle' }); await f.waitForSelector('#losen1', { timeout: 15000 }); await f.fill('#losen1', 'hemligt1'); await f.fill('#losen2', 'hemligt1'); await f.click('form[data-form=losen] button[type=submit]');
  await f.waitForFunction(() => document.querySelector('#name') || document.querySelector('.greet'), null, { timeout: 15000 });
  if (await f.$('#name')) { await f.selectOption('#fodd', '2015'); await f.click('form[data-form=wiz1] button'); await f.waitForURL(/kom-igang/, { timeout: 10000 }).catch(() => {}); if (/kom-igang/.test(f.url())) await f.click('button[data-action=inst-klar]'); }
  await f.waitForSelector('.greet', { timeout: 15000 });
  await f.goto(base + 'index.html#/utveckling'); await f.waitForSelector('#utv-pass', { timeout: 10000 });
  await f.waitForSelector('#utv-pass .mapp-kort', { timeout: 10000 }).catch(() => {});
  const kort = await text(f, '#utv-pass .mapp-kort');
  koll('föräldern: en mapp för passet i stället för en lista', !!kort && !(await f.$('#utv-pass .media-lista')), kort);
  await f.screenshot({ path: path.join(UT, 'tider-foralder-mappar.png') });
  await f.click('#utv-pass .mapp-kort'); await f.waitForSelector('.mapp-sida', { timeout: 5000 });
  const fm = await f.$$eval('.mapp-sida .mapp-moment', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  const ft = await f.$$eval('.mapp-sida .mapp-tid', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  koll('föräldern: momenten med tider', fm.join('|') === 'Samtal före 1|Konbana 1|Sprint 20 m' && ft.length === 2, `${fm.join('|')} / ${ft.join(' | ')}`);
  const lank = await f.$eval('.mapp-sida a[href^="#/med-haris/"]', e => e.getAttribute('href')).catch(() => '');
  koll('föräldern: Öppna passet leder till passet', lank === `#/med-haris/${pl.id}`, lank);
  await f.click('.mapp-sida .mapp-rad:has-text("Konbana") [data-action=utv-mapp-spela]');
  koll('föräldern: Spela visar filmen', await f.waitForSelector('.mapp-spelare video', { timeout: 5000 }).then(() => true, () => false));
  await f.screenshot({ path: path.join(UT, 'tider-foralder-mapp.png'), fullPage: true });
  await f.click('.mapp-sida a.back'); await f.waitForTimeout(300);
  koll('föräldern: tillbaka till mapparna', !(await f.$('.mapp-sida')) && !!(await f.$('#utv-pass .mapp-kort')));

  await adm('DELETE', `/admin/plan/${pl.id}`); await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close();
  console.log(fel ? `${fel} fel` : 'allt grönt');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
