// Dokumentationen i ett genomfört pass (Haris 2026-12-18): film, ljud, bild, tider och resultat syns när momentet öppnas,
// och inspelningar på hela passet finns kvar. Kör mot wrangler dev (TEST_LAGE, ADMIN_EPOST haris@test.se, ADMIN_LOSEN testlosen)
// på API (standard 8791) och python tools/serve.py 8811. Skärmbilder hamnar i UT (standard .capai-ut).
const { chromium, devices } = require('playwright');
const path = require('path');
const base = process.env.BASE || 'http://127.0.0.1:8811/', API = process.env.API || 'http://127.0.0.1:8791';
const UT = process.env.UT || path.join(__dirname, '..', '.capai-ut');
const TEL = '070-444 55 88', TELN = '+46704445588';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  let fel = 0; const errs = [];
  const koll = (n, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  await ctx.route(/itunes\.apple\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"resultCount":0,"results":[]}' }));
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form button[type=submit]'); await a.waitForURL(/admin\/(idag|klienter)/, { timeout: 20000 }).catch(() => {}); }
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Ture', efternamn: 'Prov', fodd: 2016, position: 'anf' })).klient.id;
  const mp4 = base + '.capai-ut/test.mp4', m4a = base + '.capai-ut/test.m4a', bild = base + 'assets/cap-logo.png';
  const r = await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Genomfört pass', datum: '2026-12-10', delad: true, media: [{ id: 'mpass1', typ: 'audio', url: m4a, namn: 'Känslan 2026-12-10.m4a', t: '2026-12-10T17:00:00' }], block: [
    { id: 'sam001', typ: 'samtal', titel: 'Inledande samtal', minuter: 2, kategorier: ['Samtal'], klar: true, media: [{ id: 'mlj1', typ: 'audio', url: m4a, namn: 'Inledande samtal 00:13.m4a', t: '2026-12-10T16:00:00' }] },
    { id: 'ova001', typ: 'ovning', titel: 'Ball Mastery', minuter: 10, kategorier: ['Uppvärmning', 'Bollkontroll'], klar: true, media: [{ id: 'mfi1', typ: 'video', url: mp4, namn: 'Ball Mastery 2026-12-10.mp4', t: '2026-12-10T16:10:00' }, { id: 'mbi1', typ: 'image', url: bild, namn: 'Banan 2026-12-10.jpg', t: '2026-12-10T16:12:00' }] },
    { id: 'kon001', typ: 'bedomning', titel: 'Konbana', minuter: 6, kategorier: ['Teknik'], varv: 3, klar: true, tider: [{ sek: 12.4, t: '2026-12-10T16:20:00' }], resultat: { varv: [31.2, 30.4, 30.8], medel: 30.8, bast: 30.4, namn: 'Konbana', bedId: 'bed001', t: '2026-12-10T16:20:00', jamfor: 'första mätningen' } },
    { id: 'tom001', typ: 'ovning', titel: 'Utan inspelning', minuter: 5, kategorier: ['Fysik'] } ] });
  const pid = r.plan.id;
  const fore = JSON.stringify((await adm('GET', `/admin/plan/${pid}`)).plan);
  await a.goto(base + `index.html#/admin/pass/${pid}`, { waitUntil: 'load' }); await a.waitForSelector('.blockrad', { timeout: 15000 });
  const st = () => a.evaluate(() => [...document.querySelectorAll('.blockrad')].map(r => ({ oppen: r.classList.contains('open'), synlig: !r.querySelector('.blockkropp').hidden, video: r.querySelectorAll('.blockkropp:not([hidden]) video').length, audio: r.querySelectorAll('.blockkropp:not([hidden]) audio').length, bild: r.querySelectorAll('.blockkropp:not([hidden]) .dok img').length, dok: !!r.querySelector('.blockkropp:not([hidden]) .dok'), markering: r.querySelector('.bh-kom')?.textContent || '' })));
  let s = await st();
  koll('ihopfällda block visar ingen dokumentation', s.every(x => !x.oppen && !x.dok) && s.length === 4, JSON.stringify(s.map(x => x.markering)));
  koll('markering med antal på moment som har inspelningar', s[0].markering.includes('1') && s[1].markering.includes('2') && s[3].markering === '');
  await a.screenshot({ path: path.join(UT, 'dok-1-hopfallt.png'), fullPage: true });
  await a.click('.blockrad:nth-child(1) .blockhuvud'); s = await st();
  koll('samtalet: ljudspelare syns när momentet öppnas', s[0].oppen && s[0].audio === 1);
  await a.click('.blockrad:nth-child(2) .blockhuvud'); s = await st();
  koll('övningen: film och bild syns', s[1].oppen && s[1].video === 1 && s[1].bild === 1);
  const spelar = await a.evaluate(() => new Promise(res => { const v = document.querySelector('.blockrad.open video'); v.preload = 'auto'; v.load(); v.addEventListener('loadedmetadata', () => res(v.duration > 1)); setTimeout(() => res(false), 8000); }));
  koll('filmen går att ladda (har längd)', spelar);
  await a.screenshot({ path: path.join(UT, 'dok-2-film-bild.png'), fullPage: true });
  await a.click('.blockrad:nth-child(3) .blockhuvud'); s = await st();
  const txt = await a.textContent('.blockrad.open .dok');
  koll('bedömningen: tid och resultat med alla försök', /12,4/.test(txt) && /30,8/.test(txt) && /31,2/.test(txt) && /första mätningen/.test(txt), txt.replace(/\s+/g, ' ').slice(0, 120));
  await a.screenshot({ path: path.join(UT, 'dok-3-resultat.png'), fullPage: true });
  await a.click('.blockrad:nth-child(4) .blockhuvud'); s = await st();
  koll('moment utan inspelning visar ingen dokumentationsruta', s[3].oppen && !s[3].dok);
  const pd = a.locator('details:has-text("Inspelningar från hela passet")');
  koll('inspelning på hela passet finns kvar', await pd.count() === 1);
  await pd.locator('summary').click();
  koll('…och spelas upp med ljudspelare', await pd.locator('audio').count() === 1);
  await a.screenshot({ path: path.join(UT, 'dok-4-hela-passet.png'), fullPage: true });
  const efter = JSON.stringify((await adm('GET', `/admin/plan/${pid}`)).plan);
  koll('inget ändrades i passets uppgifter', fore === efter);
  // spara passet utan ändringar ska inte tappa något
  await a.click('button[type=submit]:has-text("Spara")'); await a.waitForTimeout(1500);
  const sparad = (await adm('GET', `/admin/plan/${pid}`)).plan;
  koll('Spara tappar ingen dokumentation', sparad.block.reduce((n, x) => n + (x.media || []).length, 0) === 3 && (sparad.media || []).length === 1 && sparad.block[2].resultat?.medel === 30.8 && sparad.block[2].tider.length === 1);
  koll('inga sidfel', errs.length === 0, errs.slice(0, 2).join(' | '));
  await adm('DELETE', `/admin/plan/${pid}`); await adm('DELETE', `/admin/klient/${kid}`);
  await b.close(); console.log(fel ? `\n${fel} FEL` : '\nAlla prov gick igenom'); process.exit(fel ? 1 : 0);
})();
