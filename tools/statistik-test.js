// Admin → Statistik (Carl 2026-12-08): pass, nya kunder, intäkter och beläggning per dag, vecka och månad.
// Kör lokalt som passkvar-test.js.
const { chromium } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  const text = sel => a.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
  const tal = s => Number(String(s).replace(/[^\d]/g, '')) || 0;

  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 });
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());

  const VT = veckaOm(3);
  const fore = await adm('GET', '/admin/statistik');
  koll('API:t ger statistiken', fore.ok && Array.isArray(fore.pass) && Array.isArray(fore.kunder), fore.fel);
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705551199')) await adm('DELETE', `/admin/klient/${k.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Nora', telefon: '070-555 11 99', barn: 'Statistikbarn', fodd: 2016 })).klient.id;
  await adm('PUT', `/admin/vecka/${VT}`, { oppen: false, slots: [1, 2, 3, 4, 5].map(dag => ({ dag, start: '08:00', slut: '09:00' })), notis: false });
  const w = (await adm('GET', '/admin/veckor')).veckor.find(x => x.v === VT);
  await adm('PUT', `/admin/vecka/${VT}`, { oppen: true, slots: w.slots, notis: false });
  const lediga = w.slots.filter(s => !s.bokad);
  for (const s of lediga.slice(0, 2)) { const r = await adm('POST', `/admin/klient/${kid}/boka`, { v: VT, slot: s.id }); koll(`bokade ${s.dag}/${s.start}`, r.ok, r.fel); }
  await adm('POST', `/admin/klient/${kid}/pott`, { typ: 'in', belopp: 1000, text: 'Test' });
  const efter = await adm('GET', '/admin/statistik');
  koll('API:t räknar den nya kunden i dag', efter.kunder.some(k => k.id === kid && k.dag === efter.idag));
  koll('API:t har insättningen i potten', efter.pott.length === fore.pott.length + 1);
  koll('API:t har två pass till', efter.pass.length === fore.pass.length + 2, `${fore.pass.length} → ${efter.pass.length}`);

  await a.goto(base + 'index.html#/admin/statistik'); await a.waitForSelector('.st-rutor', { timeout: 15000 });
  koll('fliken Statistik finns överst', !!(await a.$('.chips a[href="#/admin/statistik"].on')));
  const lista = await text('.st-lista');
  koll('denna vecka: den nya kunden syns', lista.includes('Statistikbarn'), lista.slice(0, 160));
  koll('denna vecka: insättningen syns i intäkterna', (await text('.st-rutor .stat:nth-child(3) b')).length > 0);
  koll('12 staplar för veckor', (await a.$$('.st-stapel')).length === 12);
  await a.screenshot({ path: path.join(UT, 'statistik-1-vecka.png'), fullPage: true });
  for (let i = 0; i < 3; i++) { await a.click('[data-action=stat-steg][data-d="1"]'); await a.waitForTimeout(150); }
  const rubrik = await text('.vecka-titel b');
  koll('tre veckor fram visar rätt vecka', rubrik.startsWith(`Vecka ${+VT.split('-W')[1]}`), rubrik);
  const passRuta = tal(await text('.st-rutor .stat:nth-child(1) b'));
  koll('veckan fram har minst de två bokade passen', passRuta >= 2, String(passRuta));
  const bel = await text('.st-rutor .stat:nth-child(4) b');
  koll('beläggningen visas i procent', /%/.test(bel), bel);
  await a.screenshot({ path: path.join(UT, 'statistik-2-fram.png'), fullPage: true });
  await a.click('[data-action=stat-per][data-per=dag]'); await a.waitForTimeout(200);
  koll('Dag: 14 staplar och dagens namn', (await a.$$('.st-stapel')).length === 14 && (await text('.vecka-titel .small')).includes('I dag'));
  await a.click('[data-action=stat-per][data-per=manad]'); await a.waitForTimeout(200);
  koll('Månad: 12 staplar', (await a.$$('.st-stapel')).length === 12);
  await a.click('.st-stapel:nth-child(11)'); await a.waitForTimeout(200);
  koll('en stapel väljer perioden', (await text('.vecka-titel .small')).includes('Till denna månad'));
  await a.click('.st-tabell summary'); await a.waitForTimeout(150);
  koll('tabellen har 12 rader', (await a.$$('.st-tabell tbody tr')).length === 12);
  await a.screenshot({ path: path.join(UT, 'statistik-3-manad.png'), fullPage: true });
  await a.setViewportSize({ width: 390, height: 844 }); await a.click('[data-action=stat-per][data-per=vecka]'); await a.waitForTimeout(300);
  await a.screenshot({ path: path.join(UT, 'statistik-4-mobil.png'), fullPage: true });

  await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
