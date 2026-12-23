// Användningsräknaren (punkt 4, steg 1): fasta id oberoende av namnet, kopplingen följer med vid kopiering, inget skapas
// eller slås ihop efter namn, en kommentar räknas inte, dokumentation i efterhand räknas, koppling kan ångras.
// Kör mot wrangler dev -c wrangler.test.toml (ADMIN_LOSEN testlosen, ADMIN_EPOST haris@test.se, TEST_LAGE 1) på API och
// python tools/serve.py på BASE. Testservern ska vara tom eller får tömmas: alla pass och testklienter tas bort.
const { chromium, devices } = require('playwright');
const path = require('path');
const base = process.env.BASE || 'http://127.0.0.1:8826/', API = process.env.API || 'http://127.0.0.1:8797';
const UT = process.env.UT || path.join(__dirname, '..', '.capai-ut');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('Bara mot en lokal testserver.'); process.exit(2); }
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  let fel = 0; const errs = [];
  const koll = (n, ok, x = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${x ? ` | ${x}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  await ctx.route(/itunes\.apple\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"resultCount":0,"results":[]}' }));
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message)); a.on('dialog', d => d.accept());
  const ga = async h => { await a.goto(base + 'index.html#' + h, { waitUntil: 'commit' }); await a.waitForTimeout(1500); };
  await ga('/login'); await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form button[type=submit]'); await a.waitForTimeout(2000); }
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());

  // rent bord
  for (const p of (await adm('GET', '/admin/planer')).planer) await adm('DELETE', `/admin/plan/${p.id}`);
  for (const k of (await adm('GET', '/admin/klienter')).klienter) await adm('DELETE', `/admin/klient/${k.id}`);
  const bank0 = await adm('GET', '/admin/ovningsbank');
  for (const id of Object.keys(bank0.ovningar)) await adm('DELETE', `/admin/ovningsbank/${id}?egen=1`);
  await adm('PUT', '/admin/config/passmall', { block: [] });

  const klient = async (barn, tel) => (await adm('POST', '/admin/klient', { foralder: 'Test', telefon: tel, barn, efternamn: 'Prov', fodd: 2016, position: 'anf' })).klient.id;
  const kid = await klient('Ture', '070-444 55 01'), kid2 = await klient('Maja', '070-444 55 02');
  const blk = (id, titel, typ = 'ovning', extra = {}) => ({ id, typ, titel, minuter: 6, kategorier: ['Teknik'], ...extra });
  const OV = 'nprov123';
  await adm('PUT', `/admin/ovningsbank/${OV}`, { namn: 'Konbana', egen: true });
  const p1 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'OB 1', datum: '2026-12-10', delad: true, block: [
    blk('k1aaaa', 'Konbana', 'bedomning', { klar: true, ovningId: OV }),
    blk('k2aaaa', 'Konbana extra snabb', 'ovning', { klar: true, ovningId: OV }),
    blk('k3aaaa', 'Konbana', 'ovning', { klar: true }),
    blk('d1aaaa', 'Dagens moment', 'film', { klar: true }),
    blk('c1aaaa', 'Bara kommentar', 'ovning', { kommentar: 'Bra jobbat' }),
    blk('m1aaaa', 'Film i efterhand'), blk('r1aaaa', 'Bedömning i efterhand', 'bedomning'),
    blk('s1aaaa', 'Inledande samtal', 'samtal', { klar: true }) ] })).plan;
  const rakna = () => adm('GET', '/admin/ovningsbank/anvandning');
  const ov = (r, id = OV) => r.ovningar.find(o => o.id === id);
  const lost = (r, n) => r.okopplade.find(o => o.namn === n);

  let r = await rakna();
  koll('räknas på id: egen rubrik på ett kopplat moment hör till samma övning', ov(r).forekomster === 2 && ov(r).genomforda === 2 && r.ovningar.length === 1, JSON.stringify(ov(r).rubriker));
  koll('samma namn utan id slås inte ihop automatiskt', lost(r, 'Konbana')?.forekomster === 1);
  koll('inga övningar skapas av sig själva', Object.keys((await adm('GET', '/admin/ovningsbank')).ovningar).join() === OV);
  koll('«Dagens moment» markeras som allmän rubrik', lost(r, 'Dagens moment')?.rubrik === true);
  koll('en kommentar räcker inte', lost(r, 'Bara kommentar').genomforda === 0);
  await adm('POST', `/admin/plan/${p1.id}/svar`, { text: 'Hej', blockId: 'c1aaaa' });
  koll('inte heller en kommentar i tråden', lost(await rakna(), 'Bara kommentar').genomforda === 0);

  // dokumentation i efterhand
  koll('före efterhand: 0 genomförda', lost(r, 'Film i efterhand').genomforda === 0 && lost(r, 'Bedömning i efterhand').genomforda === 0);
  const med = await adm('POST', `/admin/klient/${kid}/media`, { id: 'efter1', typ: 'video', url: 'https://cap-api.8bitcat.io/film/prov.mp4', planId: p1.id, blockId: 'm1aaaa' });
  const bed = await adm('POST', `/admin/klient/${kid}/bedomning`, { namn: 'Sprint', varv: [3.1, 3.3], planId: p1.id, blockId: 'r1aaaa' });
  r = await rakna();
  koll('film som lagts till i efterhand räknas', med.ok && lost(r, 'Film i efterhand').genomforda === 1);
  koll('bedömning som lagts till i efterhand räknas', bed.ok && lost(r, 'Bedömning i efterhand').genomforda === 1);

  // döp om i banken
  await adm('PUT', `/admin/ovningsbank/${OV}`, { namn: 'Slalom med boll', egen: true });
  r = await rakna();
  koll('omdöpt i banken: samma id, samma historik', ov(r).forekomster === 2 && ov(r).genomforda === 2);
  const hamta = async id => (await adm('GET', `/admin/plan/${id}`)).plan;
  koll('omdöpt i banken: passens rubriker och koppling orörda', (await hamta(p1.id)).block.slice(0, 2).map(x => `${x.titel}/${x.ovningId}`).join() === `Konbana/${OV},Konbana extra snabb/${OV}`);

  // rubriken ändras i passet, i appen
  await ga(`/admin/pass/${p1.id}`);
  await a.click('.blockhuvud[data-i="0"]'); await a.fill('.blockrad[data-i="0"] [data-b=titel]', 'Ture egen variant');
  await a.click('.mall-val summary'); await a.click('[data-action=pass-spara-mall]'); await a.waitForTimeout(1500);
  const mall = (await adm('GET', '/admin/config/passmall')).mall;
  koll('standardmallen behåller övnings-id', mall?.block[0]?.ovningId === OV, mall?.block[0]?.titel);
  await a.click('.fler-spelare summary'); await a.check(`input[name=fler][value="${kid2}"]`);
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(3000);
  const s1 = await hamta(p1.id);
  koll('ändrad rubrik i passet: kopplingen bevaras', s1.block[0].titel === 'Ture egen variant' && s1.block[0].ovningId === OV);
  koll('ändrad rubrik skapar ingen ny övning', Object.keys((await adm('GET', '/admin/ovningsbank')).ovningar).join() === OV);
  const kopia = (await adm('GET', '/admin/planer')).planer.find(p => p.uid === kid2);
  koll('kopia till en annan spelare får med övnings-id', kopia?.block[0]?.ovningId === OV && kopia.block[1].ovningId === OV);
  const nytt = (await adm('POST', '/admin/plan', { uid: kid2, barn: 'Maja', titel: 'Ur mallen', datum: '2026-12-20', block: mall.block })).plan;
  koll('nytt pass ur mallen får med övnings-id', nytt.block[0].ovningId === OV);

  // gammal app sparar utan id, och flera omsparningar
  const fore = ov(await rakna());
  for (let i = 0; i < 5; i++) { const p = await hamta(p1.id); await adm('PUT', `/admin/plan/${p1.id}`, { ...p, block: p.block.map(({ ovningId, ...x }) => x) }); }
  const efter = ov(await rakna());
  koll('sparat utan id (gammal version): kopplingen tappas inte', (await hamta(p1.id)).block[0].ovningId === OV);
  koll('5 omsparningar ökar inte räknaren', fore.forekomster === efter.forekomster && fore.genomforda === efter.genomforda, `${efter.genomforda}/${efter.forekomster}`);

  // koppla efter godkännande, och ångra
  const utanTid = p => JSON.stringify({ ...p, uppdaterad: 0 });
  const innan = utanTid(await hamta(p1.id)), bedInnan = JSON.stringify((await adm('GET', `/admin/klient/${kid}`)).bedomningar);
  const k = await adm('POST', '/admin/ovningsbank/koppla', { kopplingar: [
    { planId: p1.id, blockId: 'k3aaaa', ovningId: OV }, { planId: p1.id, blockId: 'r1aaaa', ovningId: OV }, { planId: p1.id, blockId: 'k1aaaa', ovningId: 'annan' }] });
  const kopplat = await hamta(p1.id);
  koll('koppling sätter bara id där det saknas', k.antal === 2 && kopplat.block[0].ovningId === OV && kopplat.block[2].ovningId === OV, `${k.antal} satta`);
  const nollad = { ...kopplat, block: kopplat.block.map(x => ['k3aaaa', 'r1aaaa'].includes(x.id) ? { ...x, ovningId: '' } : x) };
  koll('koppling ändrar inget annat i passet', utanTid(nollad) === innan);
  koll('bedömningarna är oförändrade', JSON.stringify((await adm('GET', `/admin/klient/${kid}`)).bedomningar) === bedInnan);
  const an = await adm('POST', '/admin/ovningsbank/koppla/angra', { angraId: k.angraId });
  koll('ångra ger exakt passet som före', an.antal === 2 && utanTid(await hamta(p1.id)) === innan);

  // bilder
  await ga('/admin/fragor'); await a.click('.chip[data-flik=anvandning]'); await a.waitForSelector('li.panel', { timeout: 15000 });
  const txt = await a.evaluate(() => document.body.innerText);
  koll('sidan visar kopplade, inte kopplade och allmän rubrik', /Slalom med boll/.test(txt) && /Inte kopplade/.test(txt) && /Allmän rubrik/.test(txt));
  await a.screenshot({ path: path.join(UT, 'ovbank-anvandning.png'), fullPage: true });
  koll('inga sidfel', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fel ? `\n${fel} FEL` : '\nAlla prov godkända'); process.exit(fel ? 1 : 0);
})().catch(e => { console.error('TESTFEL', e.message); process.exit(1); });
