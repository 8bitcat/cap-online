// Föräldrarnas guide i appen (Carl 2026-11-29): tar bilderna p-s1-syskon, p-s2-klart, p-f1-bjud och p-f2-skicka (UT=<mapp>)
// och kollar att båda guiderna (föräldrarnas under Mer, Haris under Admin → Mer) visar alla steg med bilder.
// Testfamilj Sara, Ali, Alva och Leo Lind, inga riktiga kunder. Kör lokalt (wrangler dev med TEST_LAGE:1, serve.py 8808).
const { chromium, devices } = require('playwright');
const path = require('path');
const UT = process.env.UT || __dirname;
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const TEL = '070-444 55 73', TELN = '+46704445573', TEL_ALI = '070-444 55 74';
const j = (m, p, d, t) => fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
let fel = 0;
const koll = (namn, ok, info = '') => { if (!ok) fel++; console.log(`${ok ? '✓' : '✗'} ${namn}${info ? ` | ${info}` : ''}`); };

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  const tok = (await j('POST', '/auth/login', { anvandare: 'haris@test.se', losen: 'testlosen' })).admin;
  const adm = (m, p, d) => j(m, p, d, tok);
  const stada = async () => { for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN).sort((x, y) => (y.syskonTill ? 1 : 0) - (x.syskonTill ? 1 : 0))) await adm('DELETE', `/admin/klient/${k.id}`); };
  await stada();
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Alva', efternamn: 'Lind', fodd: 2016, position: 'mitt' });
  const inl = await j('POST', '/auth/kod', { kod: ny.kod }); await j('POST', '/auth/pin', { losen: 'hemligt1' }, inl.token);
  const enhet = { ...devices['iPhone 13'], deviceScaleFactor: 2, locale: 'sv-SE' };
  const fc = await b.newContext(enhet);
  await fc.addInitScript(([api, ses]) => {
    try { localStorage.setItem('cap_api', api); const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); d.session = ses; d.notiser = { intro: true, introVer: '1.4', fragat: true }; d.profile = { name: 'Alva', efternamn: 'Lind', fodd: '2016', age: '10', position: 'mitt', foot: 'Höger', experience: 'Spelat 1–2 år', drom: '', difficulties: [], freq: '2', mer: false }; localStorage.setItem('caponline.v3', JSON.stringify(d)); } catch { /* ok */ }
  }, [API, { token: inl.token, user: inl.user, t: Date.now(), nyttLosen: false }]);
  const f = await fc.newPage(); f.on('pageerror', e => errs.push(e.message));
  const stil = () => f.addStyleTag({ content: '.guide-ram{outline:4px solid #ffd166 !important;outline-offset:4px;border-radius:12px} #toast{display:none!important}' });
  const ram = sel => f.evaluate(s => { document.querySelectorAll('.guide-ram').forEach(e => e.classList.remove('guide-ram')); const e = document.querySelector(s); if (e) { e.classList.add('guide-ram'); e.scrollIntoView({ block: 'center' }); } }, sel);
  const bild = async namn => { await f.waitForTimeout(500); await f.screenshot({ path: path.join(UT, namn), type: 'jpeg', quality: 82 }); };

  // ---- syskon ----
  await f.goto(base + 'index.html#/installningar', { waitUntil: 'networkidle' }); await f.waitForSelector('#barnen', { timeout: 15000 }); await f.waitForTimeout(800); await stil();
  await f.click('#barnen summary'); await f.fill('#syskonBarn', 'Leo'); await f.selectOption('#syskonFodd', '2018');
  await f.evaluate(() => document.activeElement?.blur());
  await ram('#barnen'); await bild('p-s1-syskon.jpg');
  await f.click('#barnen button[type=submit]');
  await f.waitForFunction(() => /Leo/.test(document.querySelector('#barnen ul')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await f.waitForTimeout(600); await stil();
  koll('syskonet Leo står under Barn på kontot', /Leo/.test(await f.textContent('#barnen ul').catch(() => '')));
  await ram('#barnen ul'); await bild('p-s2-klart.jpg');

  // ---- bjud in en förälder ----
  await f.waitForSelector('#foraldrar', { timeout: 10000 }); await stil();
  await f.click('#foraldrar summary'); await f.fill('#forNamn', 'Ali'); await f.fill('#forTel', TEL_ALI);
  await f.evaluate(() => document.activeElement?.blur());
  await ram('#foraldrar'); await bild('p-f1-bjud.jpg');
  await f.click('#foraldrar button[type=submit]');
  await f.waitForSelector('#foraldrar .note', { timeout: 10000 }).catch(() => {});
  await f.waitForTimeout(600); await stil();
  koll('Ali är inbjuden, med Skicka inbjudan', /Ali/.test(await f.textContent('#foraldrar .note').catch(() => '')) && /Skicka inbjudan/.test(await f.textContent('#foraldrar .note').catch(() => '')));
  await ram('#foraldrar .note'); await bild('p-f2-skicka.jpg');

  // ---- föräldrarnas guide under Mer ----
  await f.goto(base + 'index.html#/mer', { waitUntil: 'networkidle' }); await f.waitForTimeout(600);
  const mer = await f.textContent('main');
  koll('Mer: «Hur gör jag?» överst med tre ämnen', /Hur gör jag\?/.test(mer) && /Stående tid/.test(mer) && /Lägg till syskon/.test(mer) && /Två föräldrar/.test(mer) && mer.indexOf('Hur gör jag') < mer.indexOf('Spelarkortet'));
  const bilder = async () => { await f.evaluate(async () => { for (const i of document.querySelectorAll('.guide-steg img')) { i.loading = 'eager'; i.scrollIntoView(); await new Promise(r => setTimeout(r, 150)); } }); await f.waitForTimeout(800); return f.$$eval('.guide-steg img', l => l.map(i => `${i.getAttribute('src').split('/').pop()}:${i.naturalWidth > 0 ? 'ok' : 'SAKNAS'}`)); };
  for (const [id, n] of [['staende', 3], ['syskon', 2], ['foralder', 2]]) {
    await f.goto(base + `index.html#/guide/${id}`, { waitUntil: 'networkidle' }); await f.waitForTimeout(400);
    const l = await bilder();
    koll(`föräldraguiden ${id}: ${n} steg med bilder`, l.length === n && l.every(x => x.endsWith(':ok')), l.join(' '));
  }
  const flik = await f.$eval('.tabbar a.active, nav a[aria-current="page"], .tabs a.on', e => e.textContent).catch(() => '');
  if (flik) koll('fliken Mer är vald i guiden', /Mer/.test(flik), flik);

  // ---- Haris guide ----
  const hc = await b.newContext(enhet);
  await hc.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const h = await hc.newPage(); h.on('pageerror', e => errs.push(e.message));
  await h.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await h.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(h.url()); i++) { await h.fill('#anv', 'haris@test.se'); await h.fill('#losen', 'testlosen'); await h.click('form[data-form=login] button[type=submit]'); await h.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 8000 }).catch(() => {}); }
  await h.goto(base + 'index.html#/admin/guide/staende', { waitUntil: 'networkidle' }); await h.waitForTimeout(500);
  await h.evaluate(async () => { for (const i of document.querySelectorAll('.guide-steg img')) { i.loading = 'eager'; i.scrollIntoView(); await new Promise(r => setTimeout(r, 150)); } }); await h.waitForTimeout(800);
  const hl = await h.$$eval('.guide-steg img', l => l.map(i => `${i.getAttribute('src').split('/').pop()}:${i.naturalWidth > 0 ? 'ok' : 'SAKNAS'}`));
  koll('Haris guide Stående tid: 5 steg med bilder, sista om önskemål', hl.length === 5 && hl.every(x => x.endsWith(':ok')) && hl[4].startsWith('t4-onskan'), hl.join(' '));
  await h.goto(base + 'index.html#/admin/mer', { waitUntil: 'networkidle' }); await h.waitForTimeout(500);
  koll('Haris Mer: guiden överst med Haris ämnen', /Lägg till förälder/.test(await h.textContent('main')) && !/Två föräldrar/.test(await h.textContent('main')));

  await stada();
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
