// Saldo i pass (Haris 2026-12-09: "jag bara fyller på med pass och för varje gång en träning har tagit plats går ett
// pass bort … resten med summa osv kan tas bort"). Haris fyller på, ett kört pass dras, "Blev inte av" lägger
// tillbaka det, och föräldern ser bara saldot (ingen Swish, inga kronor). Kör mot API:t lokalt:
//   cd server/cap-api && npx wrangler dev -c wrangler.test.toml --local --port 8787 --var ADMIN_LOSEN:testlosen --var ADMIN_EPOST:haris@test.se --var APP_BASE:http://127.0.0.1:8808/ --var LANK_BASE:http://127.0.0.1:8787
//   python tools/serve.py 8808
//   NODE_PATH=<node_modules med playwright> node tools/saldo-test.js
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const TEL = '070-555 44 33';
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };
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
  const vantaToast = (p, t) => p.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').includes(t), t, { timeout: 10000 }).then(() => true, () => false);

  // ---- Haris: en ny kund ----
  const a = await nyFlik('haris', { viewport: { width: 1280, height: 900 } });
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 });
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  await adm('PUT', '/admin/config/betalning', { swish: '1232852762', pris: 850, paket: [{ namn: '10 pass', antal: 10, pris: 6900 }] });
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705554433')) await adm('DELETE', `/admin/klient/${k.id}`);
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Hugo', efternamn: 'Lind', fodd: 2018 });
  const kid = ny.klient.id, kod = ny.kod;
  const k0 = await adm('GET', `/admin/klient/${kid}`);
  koll('ny kund: saldoläge och 0 pass', k0.saldoLage && k0.saldo?.kvar === 0, JSON.stringify(k0.saldo && { kvar: k0.saldo.kvar }));

  // ---- föräldern loggar in: Inga pass kvar, ingen Swish ----
  const f = await nyFlik('förälder', devices['iPhone 13']);
  await f.goto(base + 'index.html#/k/' + kod, { waitUntil: 'load' }); await f.waitForSelector('#losen1', { timeout: 15000 });
  await f.fill('#losen1', 'hemligt1'); await f.fill('#losen2', 'hemligt1'); await f.click('form[data-form=losen] button[type=submit]');
  await f.waitForFunction(() => document.querySelector('#name') || document.querySelector('.greet'), null, { timeout: 15000 });
  if (await f.$('#name')) { await f.selectOption('#fodd', '2018'); await f.click('form[data-form=wiz1] button'); await f.waitForURL(/kom-igang/, { timeout: 10000 }).catch(() => {}); if (/kom-igang/.test(f.url())) await f.click('button[data-action=inst-klar]'); }
  await f.waitForSelector('.greet', { timeout: 15000 });
  koll('startsidan: Inga pass kvar hos Haris', await vantaText(f, '.saldo-ruta', 'Inga pass kvar hos Haris'), await text(f, '.saldo-ruta'));

  // ---- Haris fyller på 10 på kundens sida ----
  await a.goto(base + `index.html#/admin/klient/${kid}`); await a.waitForSelector('#saldo', { timeout: 15000 });
  koll('klientsidan har panelen Pass kvar och inga paket eller pott', !(await a.$('#pott')) && !(await a.$('form[data-form=klient-utanfor]')) && (await text(a, '#saldo .saldo-tal')).startsWith('0'));
  await a.click('[data-action=klient-saldo][data-antal="10"]');
  koll('+10 pass ger 10 kvar', await vantaText(a, '#saldo .saldo-tal', '10 pass'), await text(a, '#saldo .saldo-tal'));
  await a.screenshot({ path: path.join(UT, 'saldo-1-haris.png'), fullPage: true });
  await f.reload({ waitUntil: 'load' });
  koll('föräldern ser 10 pass kvar hos Haris', await vantaText(f, '.saldo-ruta', '10 pass kvar hos Haris'), await text(f, '.saldo-ruta'));
  koll('föräldern fick en notis om påfyllningen', await f.waitForFunction(() => document.querySelector('.bell-antal')?.textContent.trim() === '1', null, { timeout: 8000 }).then(() => true, () => false));

  // ---- ett pass i dag som redan har körts dras, ett framåt är bokat ----
  const V = veckaOm(0), idagDag = ((new Date().getDay() + 6) % 7) + 1;
  const w0 = (await adm('GET', '/admin/veckor')).veckor.find(x => x.v === V);
  await adm('PUT', `/admin/vecka/${V}`, { oppen: w0?.oppen || false, slots: [...(w0?.slots || []), { dag: idagDag, start: '00:01', slut: '00:02' }], notis: false });
  const sKord = (await adm('GET', '/admin/veckor')).veckor.find(x => x.v === V).slots.find(s => s.dag === idagDag && s.start === '00:01' && !s.bokad);
  const bk = await adm('POST', `/admin/klient/${kid}/boka`, { v: V, slot: sKord.id });
  koll('Haris bokade ett pass som redan körts i dag', bk.ok, bk.fel);
  const VF = veckaOm(2);
  await adm('PUT', `/admin/vecka/${VF}`, { oppen: false, slots: [{ dag: 2, start: '17:00', slut: '18:00' }], notis: false });
  const sFram = (await adm('GET', '/admin/veckor')).veckor.find(x => x.v === VF).slots[0];
  await adm('POST', `/admin/klient/${kid}/boka`, { v: VF, slot: sFram.id });
  const k1 = await adm('GET', `/admin/klient/${kid}`);
  koll('kört pass dras: 9 kvar och 1 bokat', k1.saldo.kvar === 9 && k1.saldo.bokade === 1, JSON.stringify({ kvar: k1.saldo.kvar, bokade: k1.saldo.bokade }));
  koll('bokningen har inget pris', k1.bokningar.every(x => !x.pris), JSON.stringify(k1.bokningar.map(x => x.pris)));

  // ---- Blev inte av, på Idag ----
  await a.goto(base + 'index.html#/admin/idag'); await a.waitForSelector(`[data-action=idag-inteav][data-slot="${sKord.id}"]`, { timeout: 15000 });
  await a.click(`[data-action=idag-inteav][data-slot="${sKord.id}"]`);
  koll('Blev inte av ger toast', await vantaToast(a, 'dras inte'));
  koll('saldot tillbaka till 10', (await adm('GET', `/admin/klient/${kid}`)).saldo.kvar === 10);
  await a.screenshot({ path: path.join(UT, 'saldo-2-idag.png'), fullPage: true });
  await a.goto(base + `index.html#/admin/klient/${kid}`); await a.waitForSelector('[data-action=klient-inteav]', { timeout: 15000 });
  koll('klientsidan visar Ångra, blev av', (await text(a, '[data-action=klient-inteav]')).includes('Ångra'));
  await a.click('[data-action=klient-inteav]'); await vantaToast(a, 'dras igen');
  koll('Ångra: 9 igen', (await adm('GET', `/admin/klient/${kid}`)).saldo.kvar === 9);

  // ---- Ändra saldot till 1 (som Hektor) ----
  await a.waitForSelector('form[data-form=klient-saldo-satt] input[name=satt]');
  await a.fill('form[data-form=klient-saldo-satt] input[name=satt]', '1'); await a.click('form[data-form=klient-saldo-satt] button[type=submit]');
  koll('Ändra saldot till 1', await vantaText(a, '#saldo .saldo-tal', '1 pass'), await text(a, '#saldo .saldo-tal'));
  await a.goto(base + 'index.html#/admin/klienter'); await a.waitForSelector('.klient-card', { timeout: 15000 });
  const kort = await a.$$eval('.klient-card', es => es.map(e => e.textContent.replace(/\s+/g, ' ')));
  koll('klientlistan visar 1 pass kvar', kort.some(t => t.includes('Hugo') && t.includes('1 pass kvar')), kort.find(t => t.includes('Hugo')));

  // ---- föräldern: Mina pass och bokningssidan ----
  await f.goto(base + 'index.html#/mina-pass'); await f.reload({ waitUntil: 'load' });
  koll('Mina pass: 1 pass kvar', await vantaText(f, 'h1', '1 pass kvar'), await text(f, 'h1'));
  const hist = await text(f, '.logg');
  koll('historiken: påfyllning, kört pass, blev inte av och ändringen', hist.includes('fyllde på 10') && hist.includes('ändrade saldot till 1') && /Pass .*00:01/.test(hist), hist.slice(0, 200));
  koll('Mina pass visar det bokade passet', (await text(f, 'body')).includes('dras när passet körts'));
  await f.screenshot({ path: path.join(UT, 'saldo-3-mina-pass.png'), fullPage: true });
  await f.goto(base + `index.html#/boka/${VF}`); await f.waitForSelector('.vecka-titel', { timeout: 10000 });
  const bokaText = await text(f, 'main, body');
  koll('bokningssidan: saldot och ingen Swish', bokaText.includes('1 pass kvar hos Haris') && !/Swish/.test(bokaText), bokaText.match(/.{0,40}Swish.{0,40}/)?.[0] || '');

  // ---- statistiken räknar påfyllda pass ----
  const stat = await adm('GET', '/admin/statistik');
  koll('statistiken har påfyllningen', stat.saldoLage && stat.pafyllt.some(x => x.antal === 10));

  await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
