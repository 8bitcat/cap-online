// Övningsbanken fylls på ur passen (punkt 4, steg 1): namn utan skillnad på stora och små bokstäver, fasta id, räknare på
// genomförda moment, samtal/anteckning/tomma utesluts, banken och passen orörda. Kör mot wrangler dev (ADMIN_LOSEN testlosen,
// TEST_LAGE 1) på API (standard 8792) och python tools/serve.py 8812. Bilder i UT (standard .capai-ut).
const { chromium, devices } = require('playwright');
const path = require('path');
const base = process.env.BASE || 'http://127.0.0.1:8812/', API = process.env.API || 'http://127.0.0.1:8792';
const UT = process.env.UT || path.join(__dirname, '..', '.capai-ut');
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
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form button[type=submit]'); await a.waitForTimeout(1500); }
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46704445599')) await adm('DELETE', `/admin/klient/${k.id}`);
  for (const p of (await adm('GET', '/admin/planer')).planer.filter(x => x.titel.startsWith('OB '))) await adm('DELETE', `/admin/plan/${p.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: '070-444 55 99', barn: 'Ture', efternamn: 'Bankprov', fodd: 2016, position: 'anf' })).klient.id;
  const blk = (id, titel, typ, extra = {}) => ({ id, typ, titel, minuter: 6, kategorier: ['Teknik'], ...extra });
  const p1 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'OB 1', datum: '2026-12-10', delad: true, block: [
    blk('k1aaaa', 'Konbana', 'bedomning', { klar: true, minuter: 8, desc: 'Fem koner', kategorier: ['Teknik', 'Koordination'] }),
    blk('k2aaaa', ' konbana ', 'ovning', { klar: true }), blk('k3aaaa', 'KONBANA', 'ovning'),
    blk('s1aaaa', 'Inledande samtal', 'samtal', { klar: true }), blk('t1aaaa', 'Anteckning', 'text', { kommentar: 'x' }), blk('e1aaaa', '   ', 'ovning'),
    blk('u1aaaa', 'Bollkänsla och första driv', 'ovning', { klar: true, ovningId: 'ub1' }),
    blk('n1aaaa', 'Bollkänsla och första driv', 'ovning', { klar: true }) ] })).plan;
  const p2 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'OB 2', datum: '2026-12-17', delad: true, block: [
    blk('k1bbbb', 'Konbana', 'bedomning', { klar: true, minuter: 9 }), blk('u1bbbb', 'Bollkänsla och första driv', 'ovning', { ovningId: 'ub1' }), blk('f1bbbb', 'Frisparkar', 'ovning') ] })).plan;
  const fore = JSON.stringify([(await adm('GET', `/admin/plan/${p1.id}`)).plan, (await adm('GET', `/admin/plan/${p2.id}`)).plan]);
  const bankFore = JSON.stringify(await adm('GET', '/admin/ovningsbank'));
  const hamta = async () => { const r = await adm('GET', '/admin/ovningsbank/fran-passen'); return { r, per: n => r.ovningar.find(o => o.namn.toLowerCase().trim() === n && o.kalla === 'passen'), bank: id => r.ovningar.find(o => o.id === id) }; };
  let h = await hamta();
  const mine = h.r.ovningar.filter(o => ['konbana', 'frisparkar'].includes(o.namn.toLowerCase().trim()) || o.id === 'ub1' || /bollkänsla/i.test(o.namn));
  const kon = h.per('konbana');
  koll('«Konbana», «konbana» och «KONBANA» med mellanslag blir en övning', mine.filter(o => o.namn.toLowerCase().trim() === 'konbana').length === 1 && kon.forekomster === 4 && kon.stavningar.length === 3, JSON.stringify(kon.stavningar));
  koll('räknaren räknar bara genomförda moment (3 av 4)', kon.genomforda === 3, `${kon.genomforda}/${kon.forekomster}`);
  koll('namn, kategorier, tid och beskrivning kommer från senaste momentet', kon.namn === 'Konbana' && kon.minuter === 9 && kon.kategorier.join() === 'Teknik', JSON.stringify({ n: kon.namn, m: kon.minuter, k: kon.kategorier }));
  koll('bankövningen ub1 behåller sitt id och räknas på id', h.bank('ub1')?.kalla === 'bank' && h.bank('ub1').forekomster === 2 && h.bank('ub1').genomforda === 1);
  const lik = h.per('bollkänsla och första driv');
  koll('moment med samma namn som en bankövning men utan id hålls separat', lik && lik.id !== 'ub1' && lik.forekomster === 1 && lik.genomforda === 1);
  koll('övning som bara är planerad räknas som 0 genomförda', h.per('frisparkar').genomforda === 0 && h.per('frisparkar').forekomster === 1);
  koll('samtal, anteckningar och tomma moment räknas inte som övningar', h.r.uteslutna.samtal === 1 && h.r.uteslutna.anteckning === 1 && h.r.uteslutna.tomma === 1 && !h.r.ovningar.some(o => /samtal|anteckning/i.test(o.namn)), JSON.stringify(h.r.uteslutna));
  const idFore = kon.id;
  // spara om passen flera gånger: räknare och id ska vara desamma
  let ok = true;
  for (let i = 1; i <= 5; i++) { const pp = (await adm('GET', `/admin/plan/${p1.id}`)).plan; await adm('PUT', `/admin/plan/${p1.id}`, { ...pp, anteckning: `v${i}` }); const k2 = (await hamta()).per('konbana'); ok = ok && k2.genomforda === 3 && k2.forekomster === 4 && k2.id === idFore; }
  koll('5 omsparningar: räknare och fast id oförändrade', ok, idFore);
  // nytt genomfört moment ökar med exakt ett
  const pp = (await adm('GET', `/admin/plan/${p2.id}`)).plan;
  await adm('PUT', `/admin/plan/${p2.id}`, { ...pp, block: pp.block.map(x => x.id === 'f1bbbb' ? { ...x, klar: true } : x) });
  await adm('PUT', `/admin/plan/${p2.id}`, { ...(await adm('GET', `/admin/plan/${p2.id}`)).plan });
  koll('ett nytt genomfört moment ger +1 (och bara en gång)', (await hamta()).per('frisparkar').genomforda === 1);
  // läsning ändrar inget
  await adm('PUT', `/admin/plan/${p2.id}`, { ...(await adm('GET', `/admin/plan/${p2.id}`)).plan, block: pp.block });
  const efter = JSON.stringify([(await adm('GET', `/admin/plan/${p1.id}`)).plan, (await adm('GET', `/admin/plan/${p2.id}`)).plan]);
  const strip = t => JSON.parse(t).map(p => ({ ...p, uppdaterad: 0, anteckning: '' }));
  koll('passens block, bedömningar och inspelningar oförändrade', JSON.stringify(strip(fore)) === JSON.stringify(strip(efter)));
  koll('övningsbanken själv är oförändrad', JSON.stringify(await adm('GET', '/admin/ovningsbank')) === bankFore);
  // bilder
  await a.goto(base + 'index.html#/admin/fragor', { waitUntil: 'load' });
  await a.waitForSelector('[data-flik=passen]', { timeout: 15000 }); await a.click('[data-flik=passen]');
  await a.waitForSelector('li.panel', { timeout: 15000 });
  await a.fill('#ovfSok', 'konbana'); await a.waitForTimeout(500);
  await a.screenshot({ path: path.join(UT, 'ovbank-1-konbana.png'), fullPage: true });
  await a.fill('#ovfSok', ''); await a.waitForTimeout(500);
  await a.screenshot({ path: path.join(UT, 'ovbank-2-alla.png'), fullPage: true });
  const txt = await a.evaluate(() => document.body.innerText);
  koll('sidan visar räknare, banken-markering och separat-text', /genomförda/.test(txt) && /Ur övningsbanken/.test(txt) && /hålls separat/.test(txt));
  await a.goto(base + 'index.html#/admin/fragor', { waitUntil: 'load' }); await a.waitForSelector('.chip[data-flik=lista]'); await a.screenshot({ path: path.join(UT, 'ovbank-3-banken-som-forut.png') });
  koll('inga sidfel', errs.length === 0, errs.join(' | '));
  await adm('DELETE', `/admin/plan/${p1.id}`); await adm('DELETE', `/admin/plan/${p2.id}`); await adm('DELETE', `/admin/klient/${kid}`);
  await b.close();
  console.log(fel ? `\n${fel} FEL` : '\nAlla prov godkända'); process.exit(fel ? 1 : 0);
})();
