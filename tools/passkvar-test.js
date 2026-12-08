// Pass kvar hos Haris på startsidan och spelarkortet (Haris 2026-12-08: en klient hittade inte hur många pass han
// hade kvar och läste "pass loggade", som är egna träningar). Kör mot API:t lokalt som paket-test.js:
//   cd server/cap-api && npx wrangler dev --local --port 8787 --var ADMIN_LOSEN:testlosen --var ADMIN_EPOST:haris@test.se --var APP_BASE:http://127.0.0.1:8808/ --var LANK_BASE:http://127.0.0.1:8787
//   python tools/serve.py 8808
//   NODE_PATH=<node_modules med playwright> node tools/passkvar-test.js
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const TEL = '070-555 44 33';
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
  const vantaText = (p, sel, t) => p.waitForFunction(([s, t]) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').includes(t), [sel, t], { timeout: 10000 }).then(() => true, () => false);
  const text = (p, sel) => p.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');

  // ---- Haris: en kund med 10 pass betalda utanför appen, 7 redan använda ----
  const a = await nyFlik('haris', { viewport: { width: 1280, height: 900 } });
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 });
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  await adm('PUT', '/admin/config/betalning', { swish: '1232852762', pris: 850, paket: [] });
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705554433')) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Hugo', efternamn: 'Lind', fodd: 2018 });
  const kid = ny.klient.id, kod = ny.kod;

  // ---- föräldern utan paket: ingen ruta ----
  const f = await nyFlik('förälder', devices['iPhone 13']);
  await f.goto(base + 'index.html#/k/' + kod, { waitUntil: 'load' }); await f.waitForSelector('#losen1', { timeout: 15000 });
  await f.fill('#losen1', 'hemligt1'); await f.fill('#losen2', 'hemligt1'); await f.click('form[data-form=losen] button[type=submit]');
  await f.waitForFunction(() => document.querySelector('#name') || document.querySelector('.greet'), null, { timeout: 15000 });
  if (await f.$('#name')) { await f.selectOption('#fodd', '2018'); await f.click('form[data-form=wiz1] button'); await f.waitForURL(/kom-igang/, { timeout: 10000 }).catch(() => {}); if (/kom-igang/.test(f.url())) await f.click('button[data-action=inst-klar]'); }
  await f.waitForSelector('.greet', { timeout: 15000 }); await f.waitForTimeout(1500);
  koll('utan paket syns ingen ruta på startsidan', !(await f.$('.saldo-ruta')));

  // ---- 10 pass, 7 använda: 3 kvar ----
  const ut = await adm('PUT', `/admin/klient/${kid}/utanfor`, { antal: 10, tidigare: 7 });
  koll('Haris lade in paketet', ut.ok, ut.fel);
  await f.goto(base + 'index.html#/spelarkort'); await f.goto(base + 'index.html#/'); await f.reload({ waitUntil: 'load' });
  koll('startsidan visar 3 pass kvar hos Haris', await vantaText(f, '.saldo-ruta', '3 pass kvar hos Haris'), await text(f, '.saldo-ruta'));
  koll('rutan leder till Mina pass', (await f.$eval('.saldo-ruta', e => e.getAttribute('href')).catch(() => '')) === '#/mina-pass');
  await f.screenshot({ path: path.join(UT, 'passkvar-1-start.png') });
  await f.goto(base + 'index.html#/spelarkort'); await f.waitForSelector('.stats', { timeout: 10000 });
  koll('spelarkortet visar 3 pass kvar hos Haris', await vantaText(f, '.saldo-ruta', '3 pass kvar hos Haris'), await text(f, '.saldo-ruta'));
  const stats = await text(f, '.stats');
  koll('spelarkortet säger egna träningar och egna planer', stats.includes('egna träningar') && stats.includes('egna planer') && !stats.includes('pass loggade') && !stats.includes('planerade pass'), stats);
  await f.screenshot({ path: path.join(UT, 'passkvar-2-spelarkort.png') });
  await f.click('.saldo-ruta'); await f.waitForURL(/mina-pass/, { timeout: 8000 }).catch(() => {});
  koll('ett tryck öppnar Mina pass', /#\/mina-pass/.test(f.url()), f.url());

  // ---- paketet slut: Inga pass kvar ----
  const ut2 = await adm('PUT', `/admin/klient/${kid}/utanfor`, { antal: 10, tidigare: 10 });
  koll('Haris ändrade paketet till slut', ut2.ok, ut2.fel);
  await f.goto(base + 'index.html#/'); await f.reload({ waitUntil: 'load' });
  koll('startsidan visar Inga pass kvar', await vantaText(f, '.saldo-ruta.slut', 'Inga pass kvar hos Haris'), await text(f, '.saldo-ruta'));
  koll('utan paket att köpa i appen står det Mina pass', (await text(f, '.saldo-ruta .small')).includes('Mina pass'));
  await adm('PUT', '/admin/config/betalning', { swish: '1232852762', pris: 850, paket: [{ namn: '10 pass', antal: 10, pris: 6900 }] });
  await f.reload({ waitUntil: 'load' });
  koll('med paket att köpa står det Köp nya', await vantaText(f, '.saldo-ruta.slut', 'Köp nya'), await text(f, '.saldo-ruta'));
  await f.screenshot({ path: path.join(UT, 'passkvar-3-slut.png') });

  await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
