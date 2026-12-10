// Övningsbanken från datorn (Carl 2026-12-08: "övningsbanken in i appen och att du kan arbeta med den via datorn och
// lägga till filmer och allting som hör till en övning"): två kolumner på bred skärm, sök och "Saknar film" i listan,
// Haris inspelningar från passen som film, och rätt flik i menyn. Kör lokalt som ovfragor-test.js
// (wrangler dev -c wrangler.test.toml --port 8787 … TEST_LAGE:1, python tools/serve.py 8808).
const { chromium } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/', API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
let fel = 0;
const koll = (namn, ok, info = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${info ? ` | ${info}` : ''}`); if (!ok) fel++; };
const j = async (m, p, b, t) => (await fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();

(async () => {
  const tok = (await j('POST', '/admin/login', { losen: 'testlosen' })).token;
  // en klient med en inspelning från ett pass
  for (const k of (await j('GET', '/admin/klienter', null, tok)).klienter.filter(x => x.telefon === '+46704445598')) await j('DELETE', `/admin/klient/${k.id}`, null, tok);
  const kid = (await j('POST', '/admin/klient', { foralder: 'Test', telefon: '070-444 55 98', barn: 'Zlatan', efternamn: 'Prov', fodd: 2015 }, tok)).klient.id;
  await j('POST', `/admin/klient/${kid}/media`, { typ: 'video', url: base + 'media/dribblingar.mp4', namn: 'Dribbling i fart', titel: 'Dribbling i fart' }, tok);

  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' }); await a.waitForTimeout(1500);
  await a.click('#anv-lage');
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin/, { timeout: 15000 });
  await a.evaluate(() => { location.hash = '#/admin/ovningar'; });
  await a.waitForSelector('a[href="#/admin/fragor"]', { timeout: 20000 }); await a.click('a[href="#/admin/fragor"]');
  await a.waitForSelector('a[href^="#/admin/fragor/"]', { timeout: 20000 });
  const vald = await a.$$eval('a[href="#/admin/ovningar"]', x => x.some(e => e.classList.contains('on') || e.classList.contains('active') || e.getAttribute('aria-current')));
  koll('menyn: Övningar är vald', vald);

  await a.fill('#ovfSok', 'vänd'); await a.waitForTimeout(600);
  const traff = (await a.$$('a[href^="#/admin/fragor/"]')).length;
  koll('sök: färre träffar, rutan behåller fokus', traff > 0 && traff < 20 && await a.evaluate(() => document.activeElement?.id === 'ovfSok'), `${traff} träffar`);
  await a.screenshot({ path: path.join(UT, 'ovbank-dator-1-sok.png') });
  await a.fill('#ovfSok', ''); await a.waitForTimeout(400);
  await a.click('[data-action=ovf-filter][data-f=utanfilm]'); await a.waitForTimeout(400);
  const utan = (await a.$$('a[href^="#/admin/fragor/"]')).length;
  koll('Saknar film: bara övningar utan film', utan > 0 && !(await a.$$eval('a[href^="#/admin/fragor/"]', x => x.some(e => e.textContent.includes('🎥')))), `${utan} st`);
  await a.click('[data-action=ovf-filter][data-f=alla]'); await a.waitForTimeout(400);

  await a.click('a[href^="#/admin/fragor/"]'); await a.waitForSelector('#ovfFalt', { timeout: 20000 });
  await a.waitForFunction(() => document.querySelectorAll('#ovfFilmVal optgroup').length === 2, null, { timeout: 10000 }).catch(() => {});
  const grupper = await a.$$eval('#ovfFilmVal optgroup', x => x.map(g => g.label));
  koll('filmvalet: inspelningarna från passen finns med', grupper.includes('Dina inspelningar från passen'), grupper.join(' | '));
  const egen = await a.$eval('#ovfFilmVal optgroup:nth-of-type(2) option', o => o.value).catch(() => '');
  if (egen) { await a.selectOption('#ovfFilmVal', egen); await a.waitForTimeout(800); }
  koll('inspelning vald: varning om vems barn som syns', /visar Zlatan/.test(await a.$eval('.ovf-filmpanel .note.warn', e => e.textContent).catch(() => '')));
  const kol = await a.$eval('.ovf-redigera', e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  koll('två kolumner på datorn: filmen bredvid fälten', kol === 2, `${kol} kolumner`);
  await a.mouse.wheel(0, 900); await a.waitForTimeout(500);
  const top = await a.$eval('.ovf-filmpanel', e => e.getBoundingClientRect().top);
  koll('filmen står kvar när man skrollar', top >= 0 && top < 60, `top ${Math.round(top)}`);
  await a.screenshot({ path: path.join(UT, 'ovbank-dator-2-ovning.png') });
  koll('dra och släpp: texten finns i webbläsaren', !!(await a.$('.ovf-dra')));
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await j('DELETE', `/admin/klient/${kid}`, null, tok);
  await b.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT'); process.exit(fel ? 1 : 0);
})().catch(e => { console.error('TESTFEL', e); process.exit(1); });
