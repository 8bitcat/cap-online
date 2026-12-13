// Haris 2026-12-13: (1) sen avbokning visar en ruta som måste godkännas med OK, (2) Nytt pass kan göras för flera spelare.
// Kör mot API:t lokalt (samma som paket-test.js):
//   cd server/cap-api && npx wrangler dev -c wrangler.test.toml --local --port 8787 --var ADMIN_LOSEN:testlosen --var ADMIN_EPOST:haris@test.se --var APP_BASE:http://127.0.0.1:8808/ --var LANK_BASE:http://127.0.0.1:8787 --var TEST_LAGE:1
//   python tools/serve.py 8808
//   NODE_PATH=<node_modules med playwright> node tools/haris-1213-test.js
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const TEL = '070-555 12 13', TEL2 = '070-555 12 14';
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
  const vantaToast = (p, t) => p.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').includes(t), t, { timeout: 10000 }).then(() => true, () => false);
  const toast = p => p.$eval('#toast', e => e.textContent).catch(() => '');
  const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };

  const a = await nyFlik('haris', { viewport: { width: 1280, height: 900 } });
  await a.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 }); await a.waitForTimeout(1000);
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => ['+46705551213', '+46705551214'].includes(x.telefon))) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Lisa', telefon: TEL, barn: 'Tova', efternamn: 'Lund', fodd: 2015 });
  const ny2 = await adm('POST', '/admin/klient', { foralder: 'Omar', telefon: TEL2, barn: 'Elias', efternamn: 'Ali', fodd: 2015 });
  const kid = ny.klient.id, kid2 = ny2.klient.id, kod = ny.kod;
  const vt = veckaOm(9);
  await adm('PUT', `/admin/vecka/${vt}`, { oppen: false, slots: [{ dag: 2, start: '17:00', slut: '18:00' }], notis: false });
  await adm('PUT', `/admin/vecka/${vt}`, { oppen: true, slots: (await adm('GET', '/admin/veckor')).veckor.find(w => w.v === vt).slots, notis: false });

  // ---- 1. föräldern bokar, och avbokar "sent" ----
  const f = await nyFlik('förälder', devices['iPhone 13']);
  await f.goto(base + 'index.html#/k/' + kod, { waitUntil: 'networkidle' }); await f.waitForSelector('#losen1', { timeout: 15000 }); await f.fill('#losen1', 'hemligt1'); await f.fill('#losen2', 'hemligt1'); await f.click('form[data-form=losen] button[type=submit]');
  await f.waitForFunction(() => document.querySelector('#name') || document.querySelector('.greet'), null, { timeout: 15000 });
  if (await f.$('#name')) { await f.selectOption('#fodd', '2015'); await f.click('form[data-form=wiz1] button'); await f.waitForURL(/kom-igang/, { timeout: 10000 }).catch(() => {}); if (/kom-igang/.test(f.url())) await f.click('button[data-action=inst-klar]'); }
  await f.waitForSelector('.greet', { timeout: 15000 });
  await f.goto(base + `index.html#/boka/${vt}`); await f.waitForSelector('.tid', { timeout: 10000 });
  await (await f.$$('.tid:not([disabled]):not(.min)'))[0].click(); await f.waitForSelector('.hall', { timeout: 8000 });
  await f.click('[data-action=boka-bekrafta]'); await f.waitForSelector('.nyss-bokad', { timeout: 10000 }); await f.waitForTimeout(400);
  if (await f.$('[data-action=boka-ark-stang]')) await f.click('[data-action=boka-ark-stang]');
  await f.goto(base + `index.html#/boka/${vt}`); await f.waitForSelector('#mina li.row.bokning', { timeout: 10000 });
  // Klockan i appen flyttas fram till två timmar före passet (bokat för mer än 15 minuter sedan)
  const slot = await f.$eval('#mina [data-action=boka-avboka]', e => ({ v: e.dataset.v, slot: e.dataset.slot }));
  const bok = (await f.evaluate(() => fetch(localStorage.getItem('cap_api') + '/mina', { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('caponline.v3') || '{}').session?.token } }).then(r => r.json()))).bokningar.find(x => x.v === slot.v && x.id === slot.slot);
  koll('bokningen finns med datum', !!bok?.datum, JSON.stringify(bok || {}).slice(0, 160));
  const startMs = new Date(`${bok.datum}T${bok.start}:00`).getTime();
  await f.evaluate(ms => { Date.now = () => ms; }, startMs - 2 * 3600e3);
  await f.click('#mina [data-action=boka-avboka]');
  const dlg = await f.waitForSelector('.dlg', { timeout: 5000 }).then(() => true, () => false);
  koll('sen avbokning: rutan visas', dlg);
  const dtext = await f.$eval('.dlg', e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
  koll('rutan säger att passet debiteras', /debiteras/.test(dtext) && /OK, avboka/.test(dtext), dtext);
  await f.screenshot({ path: path.join(UT, 'haris-1213-sen-avbokning.png') });
  await f.click('.dlg [data-svar="0"]'); await f.waitForTimeout(600);
  koll('Behåll passet: rutan stängs och bokningen ligger kvar', !(await f.$('.dlg')) && !!(await f.$('#mina li.row.bokning')));
  await f.click('#mina [data-action=boka-avboka]'); await f.waitForSelector('.dlg', { timeout: 5000 });
  await f.click('.dlg [data-svar="1"]');
  koll('OK, avboka: avbokad', await vantaToast(f, 'Avbokad'), await toast(f));

  // ---- 2. Nytt pass för två spelare ----
  const fore = (await adm('GET', '/admin/planer')).planer.length;
  await a.goto(base + 'index.html#/admin/pass/ny'); await a.reload({ waitUntil: 'networkidle' }); await a.waitForSelector('#puid', { timeout: 10000 });
  await a.selectOption('#puid', kid);
  await a.click('.fler-spelare summary');
  await a.check(`.fler-spelare input[value="${kid2}"]`);
  await a.fill('#ptitel', 'Pass för två');
  await a.screenshot({ path: path.join(UT, 'haris-1213-fler-spelare.png'), fullPage: false });
  await a.click('#passform button[type=submit]');
  koll('Spara: två pass', await vantaToast(a, '2 pass, ett per spelare'), await toast(a));
  const planer = (await adm('GET', '/admin/planer')).planer;
  const tva = planer.filter(x => x.titel === 'Pass för två' && [kid, kid2].includes(x.uid));
  koll('ett pass per spelare med samma block', planer.length === fore + 2 && tva.length === 2 && tva[0].block.length === tva[1].block.length && tva.map(x => x.barn).sort().join(',') === 'Elias,Tova', tva.map(x => `${x.barn}:${x.block.length}`).join(' '));
  koll('blocken har egna id:n', !tva[0].block.some(x => tva[1].block.some(y => y.id === x.id)));

  // städa
  for (const pl of tva) await adm('DELETE', `/admin/plan/${pl.id}`);
  await adm('PUT', `/admin/vecka/${vt}`, { oppen: false, slots: [], notis: false }).catch(() => {});
  await adm('DELETE', `/admin/klient/${kid}`); await adm('DELETE', `/admin/klient/${kid2}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close();
  console.log(fel ? `${fel} fel` : 'allt grönt');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
