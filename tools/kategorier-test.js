// Haris 2026-12-16: träningskategorier på blocken (Samtal, Uppvärmning, Bollkontroll, Teknik, Koordination, Fysik, Avslut).
// Frivilliga, flera per block, lätta att kryssa i och ur. Gamla block får inga kategorier, typ och färdighetstagg orörda.
// Kör mot API:t lokalt (som haris-1213-test.js). Portarna kan ändras med API_PORT / WEB_PORT:
//   cd server/cap-api && npx wrangler dev -c wrangler.test.toml --local --port 8787 --var ADMIN_LOSEN:testlosen --var ADMIN_EPOST:haris@test.se --var APP_BASE:http://127.0.0.1:8808/ --var LANK_BASE:http://127.0.0.1:8787 --var TEST_LAGE:1
//   python tools/serve.py 8808
//   NODE_PATH=<node_modules med playwright> node tools/kategorier-test.js
const { chromium } = require('playwright');
const path = require('path');
const base = `http://127.0.0.1:${process.env.WEB_PORT || 8808}/`;
const API = `http://127.0.0.1:${process.env.API_PORT || 8787}`;
const UT = process.env.UT || __dirname;
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  const vantaToast = t => a.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').includes(t), t, { timeout: 10000 }).then(() => true, () => false);
  // Adminlogin via API:t (samma token som inloggningssidan sparar)
  const tok = (await (await fetch(API + '/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ losen: process.env.ADMIN_LOSEN || 'testlosen' }) })).json()).token;
  await a.goto(base + 'index.html', { waitUntil: 'domcontentloaded' });
  await a.evaluate(t => { const s = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); s.admin = t; localStorage.setItem('caponline.v3', JSON.stringify(s)); }, tok);
  await a.goto(base + 'index.html#/admin/idag', { waitUntil: 'domcontentloaded' }); await a.reload({ waitUntil: 'domcontentloaded' }); await a.waitForTimeout(1500);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705551299')) await adm('DELETE', `/admin/klient/${k.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Kim', telefon: '070-555 12 99', barn: 'Alva', efternamn: 'Berg', fodd: 2015 })).klient.id;

  // ---- 1. Ett gammalt pass (sparat som förut, utan kategorier) ----
  const gammal = (await adm('POST', '/admin/plan', { uid: kid, titel: 'Gammalt pass', datum: '2026-12-01', block: [{ typ: 'samtal', titel: 'Samtal före', minuter: 5, fardighet: 'Mental' }, { typ: 'tid', titel: 'Sprint', minuter: 5, mal: 25, fardighet: 'Snabbhet' }] })).plan;
  koll('gammalt pass: blocken har inga kategorier', gammal.block.every(x => Array.isArray(x.kategorier) && x.kategorier.length === 0), JSON.stringify(gammal.block.map(x => x.kategorier)));
  // servern släpper bara igenom de sju kategorierna
  const skrap = (await adm('POST', '/admin/plan', { uid: kid, titel: 'Skräp', datum: '2026-12-02', block: [{ typ: 'ovning', titel: 'X', kategorier: ['Teknik', 'Hack', 'Fysik', 'Teknik'] }] })).plan;
  koll('servern tar bara giltiga kategorier, en gång var', JSON.stringify(skrap.block[0].kategorier) === '["Teknik","Fysik"]', JSON.stringify(skrap.block[0].kategorier));
  await adm('DELETE', `/admin/plan/${skrap.id}`);

  // ---- 2. Nytt pass i appen: kryssa i flera, avmarkera en, spara ----
  await a.goto(base + 'index.html#/admin/pass/ny'); await a.reload({ waitUntil: 'domcontentloaded' }); await a.waitForSelector('#puid', { timeout: 10000 });
  await a.selectOption('#puid', kid);
  await a.fill('#ptitel', 'Pass med kategorier');
  const rad0 = '#blocklista .blockrad:nth-child(1)';
  koll('varje block visar de sju kategorierna', (await a.$$eval(`${rad0} input[data-kat]`, x => x.map(y => y.dataset.kat).join(','))) === 'Samtal,Uppvärmning,Bollkontroll,Teknik,Koordination,Fysik,Avslut');
  koll('nytt block: inget ikryssat från början', (await a.$$(`#blocklista input[data-kat]:checked`)).length === 0);
  for (const k of ['Teknik', 'Bollkontroll', 'Fysik']) await a.click(`${rad0} label:has(input[data-kat="${k}"])`);
  await a.click(`${rad0} label:has(input[data-kat="Fysik"])`); // avmarkera igen
  const synligt = await a.$$eval(`${rad0} label.kat`, x => x.filter(l => l.classList.contains('on')).map(l => l.textContent.trim()));
  koll('ikryssade syns markerade med bock, avmarkerad släckt', synligt.join('|') === '✓ Bollkontroll|✓ Teknik', synligt.join('|'));
  const typFore = await a.$eval(`${rad0} [data-b=typ]`, x => x.value), fardFore = await a.$eval(`${rad0} [data-b=fardighet]`, x => x.value);
  await a.screenshot({ path: path.join(UT, 'kategorier-val.png'), fullPage: false });
  // lägg till ett block: det som valts i första blocket ska ligga kvar
  await a.click('[data-action="pass-nytt-block"][data-typ="ovning"]'); await a.waitForTimeout(300);
  koll('valen ligger kvar när ett block läggs till', (await a.$$eval(`${rad0} input[data-kat]:checked`, x => x.map(y => y.dataset.kat).join(','))) === 'Bollkontroll,Teknik');
  await a.click('#passform button[type=submit]');
  await vantaToast('');
  await a.waitForTimeout(1500);
  const planer = (await adm('GET', '/admin/planer')).planer;
  const ny = planer.find(x => x.titel === 'Pass med kategorier' && x.uid === kid);
  koll('sparat: första blocket har Bollkontroll och Teknik', ny && JSON.stringify(ny.block[0].kategorier) === '["Bollkontroll","Teknik"]', JSON.stringify(ny?.block?.[0]?.kategorier));
  koll('sparat: övriga block utan kategorier', ny && ny.block.slice(1).every(x => (x.kategorier || []).length === 0));
  koll('typ och färdighetstagg orörda', ny && ny.block[0].typ === typFore && ny.block[0].fardighet === fardFore, `${ny?.block?.[0]?.typ}/${ny?.block?.[0]?.fardighet}`);

  // ---- 3. Öppna igen: valen visas, avmarkera allt, spara ----
  await a.goto(base + `index.html#/admin/pass/${ny.id}`); await a.reload({ waitUntil: 'domcontentloaded' }); await a.waitForSelector('#blocklista', { timeout: 10000 });
  koll('öppnat igen: valen visas', (await a.$$eval(`${rad0} input[data-kat]:checked`, x => x.map(y => y.dataset.kat).join(','))) === 'Bollkontroll,Teknik');
  for (const k of ['Bollkontroll', 'Teknik']) await a.click(`${rad0} label:has(input[data-kat="${k}"])`);
  await a.click('#passform button[type=submit]'); await a.waitForTimeout(1500);
  const ny2 = (await adm('GET', `/admin/plan/${ny.id}`)).plan || (await adm('GET', '/admin/planer')).planer.find(x => x.id === ny.id);
  koll('allt avmarkerat sparas som inga kategorier', ny2 && (ny2.block[0].kategorier || []).length === 0, JSON.stringify(ny2?.block?.[0]?.kategorier));

  // ---- 4. Gamla passet: öppnas, sparas och körs som förut ----
  await a.goto(base + `index.html#/admin/pass/${gammal.id}`); await a.reload({ waitUntil: 'domcontentloaded' }); await a.waitForSelector('#blocklista', { timeout: 10000 });
  koll('gammalt pass öppnas utan ikryssade kategorier', (await a.$$(`#blocklista input[data-kat]:checked`)).length === 0);
  await a.click('#passform button[type=submit]'); await a.waitForTimeout(1500);
  const g2 = (await adm('GET', '/admin/planer')).planer.find(x => x.id === gammal.id);
  koll('gammalt pass sparat: typer, tider och taggar kvar', g2 && g2.block.map(x => `${x.typ}:${x.fardighet}:${x.mal}`).join(',') === 'samtal:Mental:0,tid:Snabbhet:25', g2?.block?.map(x => `${x.typ}:${x.fardighet}:${x.mal}`).join(','));
  await a.goto(base + `index.html#/admin/pass/${gammal.id}/kor`); await a.reload({ waitUntil: 'domcontentloaded' }); await a.waitForTimeout(1200);
  koll('Kör-läget öppnas för det gamla passet', /Samtal före/.test(await a.textContent('body')));
  await a.screenshot({ path: path.join(UT, 'kategorier-kor.png'), fullPage: false });

  for (const p of [gammal.id, ny.id]) await adm('DELETE', `/admin/plan/${p}`);
  await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga fel i sidan', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fel ? `\n${fel} FEL` : '\nALLT OK');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
