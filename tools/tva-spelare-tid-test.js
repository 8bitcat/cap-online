// Haris 2026-12-13: "Även när man tar tid? Skulle ta tid på båda idag men blev sådär". Ett pass för två spelare:
// i Kör-läget växlar Haris spelare på samma block och tar tid på båda utan att gå ur passet.
// Kör mot API:t lokalt, som haris-1213-test.js.
const { chromium } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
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
  await a.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 }); await a.waitForTimeout(800);
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => ['+46705551215', '+46705551216'].includes(x.telefon))) await adm('DELETE', `/admin/klient/${k.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Lisa', telefon: '070-555 12 15', barn: 'Tova', efternamn: 'Lund', fodd: 2015 })).klient.id;
  const kid2 = (await adm('POST', '/admin/klient', { foralder: 'Omar', telefon: '070-555 12 16', barn: 'Elias', efternamn: 'Ali', fodd: 2015 })).klient.id;

  // Nytt pass för två i formuläret
  await a.goto(base + 'index.html#/admin/pass/ny'); await a.reload({ waitUntil: 'networkidle' }); await a.waitForSelector('#puid', { timeout: 10000 });
  await a.selectOption('#puid', kid); await a.click('.fler-spelare summary'); await a.check(`.fler-spelare input[value="${kid2}"]`);
  await a.fill('#ptitel', 'Konbana för två');
  await a.click('#passform button[type=submit]');
  koll('Spara: två pass', await vantaToast('2 pass, ett per spelare'));
  let tva = (await adm('GET', '/admin/planer')).planer.filter(x => x.titel === 'Konbana för två');
  koll('passen delar grupp', tva.length === 2 && !!tva[0].grupp && tva[0].grupp === tva[1].grupp, tva.map(x => x.grupp).join(','));
  // ett tidtagningsblock först i båda passen
  for (const pl of tva) await adm('PUT', `/admin/plan/${pl.id}`, { ...pl, block: [{ id: 'tid' + pl.uid.slice(-4), typ: 'tid', titel: 'Konbana', mal: 12 }, ...pl.block] });
  tva = (await adm('GET', '/admin/planer')).planer.filter(x => x.titel === 'Konbana för två');
  const tova = tva.find(x => x.uid === kid), elias = tva.find(x => x.uid === kid2);

  // Kör-läget: Tova först
  await a.goto(base + `index.html#/admin/pass/${tova.id}/kor`); await a.reload({ waitUntil: 'networkidle' });
  await a.waitForSelector('.spelar-vaxlare', { timeout: 10000 }).catch(() => {});
  const chips = await a.$$eval('.spelar-vaxlare .chip', l => l.map(e => e.textContent.trim()));
  koll('växlaren visar båda spelarna', chips.join(',') === 'Elias,Tova', chips.join(','));
  const tidTa = async () => { await a.click('#stopurKnapp'); await a.waitForTimeout(1300); await a.click('#stopurKnapp'); await a.click('#stopurLas'); return a.waitForFunction(() => /Låsta:/.test(document.querySelector('.stopur')?.textContent || ''), null, { timeout: 10000 }).then(() => true, () => false); };
  koll('tid låst för Tova', await tidTa());
  await a.click('.spelar-vaxlare button[data-plan]');
  await a.waitForFunction(id => location.hash.includes(id), elias.id, { timeout: 8000 });
  await a.waitForSelector('#stopurKnapp');
  const rubrik = await a.$eval('h1', e => e.textContent);
  koll('växlat till Elias på samma block', rubrik === 'Konbana' && (await a.$eval('.spelar-vaxlare .chip.on', e => e.textContent)).includes('Elias'), rubrik);
  koll('Tova har bock i växlaren', (await a.$eval('.spelar-vaxlare button[data-plan]', e => e.textContent)).includes('✓'));
  koll('tid låst för Elias', await tidTa());
  await a.screenshot({ path: path.join(UT, 'tva-spelare-tid.png') });
  const efter = (await adm('GET', '/admin/planer')).planer.filter(x => x.titel === 'Konbana för två');
  const t1 = efter.find(x => x.uid === kid).block[0].tider || [], t2 = efter.find(x => x.uid === kid2).block[0].tider || [];
  koll('tiderna hamnade på rätt spelare', t1.length === 1 && t2.length === 1, `Tova ${t1.map(t => t.sek)} · Elias ${t2.map(t => t.sek)}`);
  // ett pass utan andra spelare har ingen växlare
  const ensam = (await adm('POST', '/admin/plan', { uid: kid, titel: 'Ensam', block: [{ id: 'x1', typ: 'tid', titel: 'Sprint' }] })).plan;
  await a.goto(base + `index.html#/admin/pass/${ensam.id}/kor`); await a.reload({ waitUntil: 'networkidle' }); await a.waitForSelector('#stopurKnapp');
  koll('ensamt pass: ingen växlare', !(await a.$('.spelar-vaxlare')));

  for (const pl of [...efter, ensam]) await adm('DELETE', `/admin/plan/${pl.id}`);
  await adm('DELETE', `/admin/klient/${kid}`); await adm('DELETE', `/admin/klient/${kid2}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close();
  console.log(fel ? `${fel} fel` : 'allt grönt');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
