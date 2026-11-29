// Föräldern önskar en stående tid, Haris godkänner eller nekar (Carl 2026-11-29: "gör samma om föräldrarna vill boka
// sådana tider"). Tar också bilderna till guiderna (UT=<mapp>): t1-valj, t4-onskan, f1-onska, f2-vantar, f3-godkand.
// Testfamilj Sara och Alva Lind, inga riktiga kunder. Kör lokalt som staende-test.js (wrangler dev med TEST_LAGE:1,
// PUSH_BASE:http://127.0.0.1:8799, serve.py 8808).
const { chromium, devices } = require('playwright');
const http = require('http');
const path = require('path');
const UT = process.env.UT || __dirname;
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const TEL = '070-444 55 71', TELN = '+46704445571';
const pushLogg = [];
const mock = http.createServer((req, res) => {
  let body = ''; req.on('data', c => { body += c; });
  req.on('end', () => { if (req.method === 'POST') { try { pushLogg.push(JSON.parse(body)); } catch { /* ok */ } } res.setHeader('content-type', 'application/json'); res.end('{"ok":true,"skickade":1}'); });
});
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };
const j = (m, p, d, t) => fetch(API + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
let fel = 0;
const koll = (namn, ok, info = '') => { if (!ok) fel++; console.log(`${ok ? '✓' : '✗'} ${namn}${info ? ` | ${info}` : ''}`); };
const SCHEMA = [{ dag: 4, pa: true, start: '16:30', slut: '19:30' }];
const par = v => (Number(v.split('-W')[1]) % 2 ? 'udda' : 'jamna');

(async () => {
  await new Promise(r => mock.listen(8799, '127.0.0.1', r));
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  const tok = (await j('POST', '/auth/login', { anvandare: 'haris@test.se', losen: 'testlosen' })).admin;
  const adm = (m, p, d) => j(m, p, d, tok);
  await adm('PUT', '/admin/notiser', {});
  const stada = async () => { for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`); };
  await stada();
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Alva', efternamn: 'Lind', fodd: 2016, position: 'mitt' });
  const kid = ny.klient.id;
  await adm('POST', `/admin/klient/${kid}/paket`, { namn: '10 pass', antal: 10, pris: 6900, betald: true });
  // tre veckor ute, torsdag 16:30–19:30
  const VV = [veckaOm(2), veckaOm(3), veckaOm(4)];
  for (const v of VV) await adm('PUT', `/admin/vecka/${v}`, { oppen: false, slots: [], notis: false });
  for (const v of VV) { const r = await adm('POST', `/admin/vecka/${v}/auto`, { schema: SCHEMA, langd: 60, plats: 'Backavallen', ersatt: true }); await adm('PUT', `/admin/vecka/${v}`, { oppen: true, slots: r.vecka.slots, notis: false }); }
  const tid = async (v, start) => (await adm('GET', '/admin/veckor')).veckor.find(w => w.v === v)?.slots.find(s => s.dag === 4 && s.start === start);
  const inl = await j('POST', '/auth/kod', { kod: ny.kod }); await j('POST', '/auth/pin', { losen: 'hemligt1' }, inl.token);
  const ftok = inl.token;

  const stil = p => p.addStyleTag({ content: '.guide-ram{outline:4px solid #ffd166 !important;outline-offset:4px;border-radius:12px} #toast{display:none!important}' });
  const ram = (p, sel) => p.evaluate(s => { document.querySelectorAll('.guide-ram').forEach(e => e.classList.remove('guide-ram')); const e = document.querySelector(s); if (e) e.classList.add('guide-ram'); }, sel);
  const mitt = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (e) window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + e.offsetHeight / 2); }, sel);
  const bild = async (p, namn) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(UT, namn), type: 'jpeg', quality: 82 }); };
  const enhet = { ...devices['iPhone 13'], deviceScaleFactor: 2, locale: 'sv-SE' };

  // ---- Haris: rutan med Veckor (bild t1) ----
  const hc = await b.newContext(enhet);
  await hc.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const h = await hc.newPage(); h.on('pageerror', e => errs.push(e.message));
  await h.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await h.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(h.url()); i++) { await h.fill('#anv', 'haris@test.se'); await h.fill('#losen', 'testlosen'); await h.click('form[data-form=login] button[type=submit]'); await h.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 8000 }).catch(() => {}); }
  const kundsida = async () => { await h.goto(base + `index.html#/admin/klient/${kid}`, { waitUntil: 'networkidle' }); await h.reload({ waitUntil: 'networkidle' }); await h.waitForSelector('#staende', { timeout: 15000 }); await h.waitForTimeout(800); await stil(h); };
  await kundsida();
  await h.selectOption('form[data-form=klient-staende] select[name=dag]', '4');
  await h.fill('form[data-form=klient-staende] input[name=start]', '17:30');
  await h.selectOption('form[data-form=klient-staende] select[name=veckor]', 'udda');
  await h.evaluate(() => document.activeElement?.blur());
  await mitt(h, 'form[data-form=klient-staende]'); await ram(h, 'form[data-form=klient-staende]'); await bild(h, 't1-valj.jpg');

  // ---- föräldern önskar varannan torsdag 17:30 (bild f1, f2) ----
  const valt = par(VV[0]);
  const fc = await b.newContext(enhet);
  await fc.addInitScript(([api, ses]) => {
    try { localStorage.setItem('cap_api', api); const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); d.session = ses; d.notiser = { intro: true, introVer: '1.4', fragat: true }; d.profile = { name: 'Alva', efternamn: 'Lind', fodd: '2016', age: '10', position: 'mitt', foot: 'Höger', experience: 'Spelat 1–2 år', drom: '', difficulties: [], freq: '2', mer: false }; localStorage.setItem('caponline.v3', JSON.stringify(d)); } catch { /* ok */ }
  }, [API, { token: ftok, user: inl.user, t: Date.now(), nyttLosen: false }]);
  const f = await fc.newPage(); f.on('pageerror', e => errs.push(e.message));
  const bokasida = async () => { await f.goto(base + 'index.html#/boka', { waitUntil: 'networkidle' }); await f.reload({ waitUntil: 'networkidle' }); await f.waitForSelector('.staende-onska', { timeout: 15000 }); await f.waitForTimeout(800); await stil(f); };
  await bokasida();
  koll('föräldern: rutan «Önska en stående tid» under Boka', !!await f.$('.staende-onska[open]'));
  await f.selectOption('#onskDag', '4'); await f.fill('#onskTid', '17:30'); await f.selectOption('#onskVeckor', valt);
  await f.evaluate(() => document.activeElement?.blur());
  await mitt(f, '.staende-onska'); await ram(f, '.staende-onska'); await bild(f, 'f1-onska.jpg');
  pushLogg.length = 0;
  await f.click('[data-action=boka-staende-onska]');
  await f.waitForFunction(() => /Väntar på att Haris godkänner/.test(document.querySelector('#mina')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await stil(f);
  const vantText = `Varannan torsdag 17:30 (${valt === 'udda' ? 'udda' : 'jämna'} veckor)`;
  const fText = (await f.textContent('#mina')).replace(/\s+/g, ' ');
  koll(`föräldern ser «${vantText}» som väntar på Haris`, fText.includes(vantText) && fText.includes('Väntar på att Haris godkänner'), fText.slice(fText.indexOf('Stående tid'), fText.indexOf('Stående tid') + 160));
  await mitt(f, '#mina .list:last-of-type'); await ram(f, '.staende-onska'); await f.evaluate(() => { const l = [...document.querySelectorAll('#mina li')].find(x => /Väntar på att Haris/.test(x.textContent)); document.querySelectorAll('.guide-ram').forEach(e => e.classList.remove('guide-ram')); l?.classList.add('guide-ram'); l?.scrollIntoView({ block: 'center' }); });
  await bild(f, 'f2-vantar.jpg');
  koll('Haris får notisen «Önskar en stående tid»', pushLogg.some(x => x.title === 'Önskar en stående tid' && /Alva vill ha varannan torsdag 17:30/.test(x.text)), pushLogg.map(x => `${x.title}: ${x.text}`).join(' | '));
  const dubbel = await j('POST', '/mina/staende', { dag: 4, start: '17:30', veckor: valt }, ftok);
  koll('samma önskemål två gånger stoppas', !dubbel.ok, dubbel.fel);
  koll('inget bokat än', !(await tid(VV[0], '17:30'))?.bokad);

  // ---- Haris godkänner (bild t4) ----
  await kundsida();
  const hText = (await h.textContent('#staende')).replace(/\s+/g, ' ');
  koll('Haris ser «Föräldern önskar» med Godkänn och Neka', hText.includes('Föräldern önskar') && hText.includes(vantText) && !!await h.$('[data-action=klient-onskan-ja]'), hText.slice(0, 200));
  await mitt(h, '#staende .note'); await ram(h, '[data-action=klient-onskan-ja]'); await bild(h, 't4-onskan.jpg');
  pushLogg.length = 0;
  await h.click('[data-action=klient-onskan-ja]');
  await h.waitForFunction(() => /Varannan torsdag 17:30/.test(document.querySelector('#staende .list')?.textContent || '') && !document.querySelector('[data-action=klient-onskan-ja]'), null, { timeout: 10000 }).catch(() => {});
  const bokade = await Promise.all(VV.map(async v => `${v}:${(await tid(v, '17:30'))?.bokad?.uid === kid ? 'bokad' : '-'}`));
  koll(`godkänd: bara ${valt === 'udda' ? 'udda' : 'jämna'} veckor bokade`, bokade.join(' ') === VV.map(v => `${v}:${par(v) === valt ? 'bokad' : '-'}`).join(' '), bokade.join(' '));
  koll('föräldern får «Er stående tid är godkänd»', pushLogg.some(x => x.title === 'Er stående tid är godkänd'), pushLogg.map(x => x.title).join(' | '));
  const mina = await j('GET', '/mina', null, ftok);
  koll('/mina: en stående tid, inga önskemål kvar', mina.staende?.length === 1 && mina.staende[0].veckor === valt && !mina.onskningar?.length, JSON.stringify({ s: mina.staende, o: mina.onskningar }).slice(0, 200));

  // ---- föräldern ser den godkända tiden (bild f3) ----
  await bokasida();
  const f3 = (await f.textContent('#mina')).replace(/\s+/g, ' ');
  koll('föräldern ser «Bokas åt er av sig själv»', f3.includes(vantText) && f3.includes('Bokas åt er av sig själv'));
  await f.evaluate(() => { const l = [...document.querySelectorAll('#mina li')].find(x => /Bokas åt er av sig själv/.test(x.textContent)); l?.classList.add('guide-ram'); l?.scrollIntoView({ block: 'center' }); });
  await bild(f, 'f3-godkand.jpg');

  // ---- Haris nekar ett önskemål, föräldern tar tillbaka ett annat ----
  const o2 = await j('POST', '/mina/staende', { dag: 5, start: '17:00' }, ftok);
  pushLogg.length = 0;
  const nej = await adm('DELETE', `/admin/klient/${kid}/staende/${o2.onskningar?.[0]?.id}`);
  koll('nekad: borta, och föräldern får en notis', nej.ok && !nej.onskningar.length && pushLogg.some(x => x.title === 'Önskad stående tid' && /kan tyvärr inte/.test(x.text)), pushLogg.map(x => x.title).join(' | '));
  koll('nekad: den godkända stående tiden ligger kvar', nej.staende?.length === 1);
  const o3 = await j('POST', '/mina/staende', { dag: 1, start: '18:00' }, ftok);
  const tb = await j('DELETE', `/mina/staende/${o3.onskningar?.[0]?.id}`, null, ftok);
  koll('föräldern tar tillbaka sitt önskemål', o3.ok && tb.ok && !tb.onskningar.length);

  // ---- att spara kundens uppgifter tar inte bort stående tider eller föräldrar ----
  await adm('POST', `/admin/klient/${kid}/foralder`, { namn: 'Ali', telefon: '070-444 55 72' });
  const fore = (await adm('GET', `/admin/klient/${kid}`)).klient;
  const sp = await adm('PUT', `/admin/klient/${kid}`, { foralder: fore.foralder, telefon: fore.telefon, barn: fore.barn, efternamn: fore.efternamn, fodd: fore.fodd, position: fore.position, niva: 2, anteckning: 'Testar' });
  const efter = (await adm('GET', `/admin/klient/${kid}`)).klient;
  koll('spara kunden: stående tid och förälder Ali ligger kvar', sp.ok && efter.niva === 2 && efter.staende?.length === 1 && efter.foraldrar?.length === (fore.foraldrar || []).length && (fore.foraldrar || []).length >= 1, `${sp.fel || ''} staende ${efter.staende?.length} foraldrar ${fore.foraldrar?.length}→${efter.foraldrar?.length}`);

  for (const v of VV) await adm('PUT', `/admin/vecka/${v}`, { oppen: false, slots: [], notis: false });
  await stada();
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close(); mock.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
