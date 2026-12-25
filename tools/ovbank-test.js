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
  const lugnt = async () => { await a.waitForTimeout(700); await a.waitForLoadState('networkidle'); await a.waitForTimeout(1500); };
  const ga = async h => { await a.goto(base + 'index.html#' + h, { waitUntil: 'commit' }); await lugnt(); };
  await ga('/login'); await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form button[type=submit]'); await a.waitForURL(/admin\/(idag|klienter)/, { timeout: 40000 }).catch(() => {}); }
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
  const p1 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'OB 1', datum: '2026-12-10', delad: true, historik: true, block: [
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
  koll('«Dagens moment» är en allmän rubrik och syns inte i statistiken', !lost(r, 'Dagens moment') && !ov(r, 'x'));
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

  // antal och senast räknas bara på genomförda (Haris 2026-12-25)
  const plan9 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Planerat', datum: '2026-12-30', block: [blk('z1aaaa', 'Konbana', 'ovning', { ovningId: OV })] })).plan;
  r = await rakna();
  koll('ett planerat pass ändrar varken antal genomförda eller senast', ov(r).genomforda === 2 && ov(r).forekomster === 3 && ov(r).senast === '2026-12-10', `${ov(r).genomforda}/${ov(r).forekomster} senast ${ov(r).senast}`);
  await adm('DELETE', `/admin/plan/${plan9.id}`);
  r = await rakna();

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
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(6000); await lugnt();
  const s1 = await hamta(p1.id);
  koll('ändrad rubrik i passet: kopplingen bevaras', s1.block[0].titel === 'Ture egen variant' && s1.block[0].ovningId === OV);
  koll('ändrad rubrik på ett kopplat moment skapar ingen ny övning', !Object.values((await adm('GET', '/admin/ovningsbank')).ovningar).some(o => o.namn === 'Ture egen variant'));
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

  // nya, fritt namngivna övningar registreras när passet sparas; namnet jämförs aldrig
  const bankNamn = async () => Object.values((await adm('GET', '/admin/ovningsbank')).ovningar);
  const antalMed = async n => (await bankNamn()).filter(o => o.namn === n).length;
  const spara = p => adm('PUT', `/admin/plan/${p.id}`, p).then(x => x.plan);
  let q = (await adm('POST', '/admin/plan', { uid: kid2, barn: 'Maja', titel: 'Fritt', datum: '2026-12-21', block: [
    blk('a1aaaa', 'Vändningsleken'), blk('a3aaaa', 'Dagens moment'), blk('a4aaaa', 'Dagens moment. Avslut.'), blk('a5aaaa', 'Avslut'),
    blk('a6aaaa', 'Stationsträning'), blk('a9aaaa', 'Spel med moment'), blk('a7aaaa', 'Inledande samtal', 'samtal'), blk('a8aaaa', '') ] })).plan;
  const id = q.block[0].ovningId;
  koll('ny övning registreras med slumpat id', await antalMed('Vändningsleken') === 1 && /^n[a-z0-9]{10}$/.test(id), id);
  koll('allmänna rubriker, samtal och tomma moment registreras inte', q.block.slice(1).every(x => !x.ovningId));
  for (let i = 0; i < 3; i++) q = await spara(q);
  koll('upprepade sparningar ger inga dubbletter', await antalMed('Vändningsleken') === 1 && q.block[0].ovningId === id);
  q = await spara({ ...q, block: q.block.map(({ ovningId, ...x }) => x) });
  koll('sparning utan id (gammal app) ger ingen dubblett', await antalMed('Vändningsleken') === 1 && q.block[0].ovningId === id);
  const q2 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Fritt 2', datum: '2026-12-22', block: [blk('b1aaaa', 'Vändningsleken')] })).plan;
  koll('samma namn skrivet på nytt blir en egen övning', q2.block[0].ovningId !== id && await antalMed('Vändningsleken') === 2);
  q.block[0].titel = 'Snurrleken för Maja'; q = await spara(q);
  koll('kopplat moment behåller id vid namnändring', q.block[0].ovningId === id);
  q.block[7].titel = 'Jonglera i fart'; q = await spara(q);
  koll('tomt moment som får ett namn registreras', !!q.block[7].ovningId && q.block[7].ovningId !== id);
  q.block[0].ovningId = ''; q.block[0].nyKoppling = true; q.block[0].titel = 'Helt ny lek'; q = await spara(q);
  koll('«Byt övning» och nytt namn ger en ny övning', !!q.block[0].ovningId && q.block[0].ovningId !== id && !('nyKoppling' in q.block[0]));
  const antal = (await bankNamn()).length;
  const orort = await hamta(p1.id); await spara(orort);
  koll('gamla okopplade moment lämnas orörda när passet sparas om', !(await hamta(p1.id)).block[2].ovningId && (await bankNamn()).length === antal);
  for (const x of [q, q2]) await adm('DELETE', `/admin/plan/${x.id}`);

  // sökförslagen i appen
  await adm('PUT', '/admin/ovningsbank/npass1', { namn: 'Passningar', egen: true });
  await adm('PUT', '/admin/ovningsbank/npass2', { namn: 'Passningsövning DUO', egen: true });
  const s0 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Ture', titel: 'Förslag', datum: '2026-12-23', block: [blk('f1aaaa', ''), blk('f2aaaa', ''), blk('f3aaaa', '')] })).plan;
  await ga(`/admin/pass/${s0.id}`); await a.reload(); await a.waitForSelector('.blockhuvud', { timeout: 60000 }); await a.waitForTimeout(3000); // banken ändrades utanför appen
  const rad = i => `.blockrad[data-i="${i}"]`, falt = i => `${rad(i)} [data-b=titel]`;
  await a.click(`.blockhuvud[data-i="0"]`); await a.locator(falt(0)).pressSequentially('Pas', { delay: 80 });
  await a.waitForSelector(`${rad(0)} .forslag-rad`, { timeout: 60000 });
  const lista = await a.$$eval(`${rad(0)} .forslag-rad b`, e => e.map(x => x.textContent));
  koll('«Pas» föreslår befintliga passningsövningar', lista.includes('Passningar') && lista.includes('Passningsövning DUO'), lista.join(', '));
  await a.locator(falt(0)).scrollIntoViewIfNeeded();
  await a.screenshot({ path: path.join(UT, 'forslag-1.png') });
  koll('en övning som bara är planerad visas som inte genomförd', /inte genomförd än/.test(await a.innerText(`${rad(0)} [data-forslag="npass1"]`)));
  await a.tap(`${rad(0)} [data-forslag="npass1"]`); await a.waitForTimeout(400);
  koll('valt förslag fyller i namnet och visar kopplingen', await a.inputValue(falt(0)) === 'Passningar' && /Övning: Passningar/.test(await a.innerText(`${rad(0)} .koppling`)));
  await a.screenshot({ path: path.join(UT, 'forslag-2.png') });
  await a.click(`.blockhuvud[data-i="1"]`); await a.fill(falt(1), 'Passningar'); await a.locator(falt(1)).blur(); await a.waitForTimeout(400);
  const antal2 = (await bankNamn()).length;
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(6000); await lugnt();
  let s1b = await hamta(s0.id);
  koll('valt förslag återanvänder övningens id', s1b.block[0].ovningId === 'npass1');
  koll('skrivet utan att välja blir en ny övning, även med samma namn', !!s1b.block[1].ovningId && s1b.block[1].ovningId !== 'npass1' && (await bankNamn()).length === antal2 + 1);
  koll('tomt moment förblir okopplat', !s1b.block[2].ovningId);
  await ga(`/admin/pass/${s0.id}`);
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(6000); await lugnt();
  koll('spara igen i appen ger ingen dubblett', (await bankNamn()).length === antal2 + 1);
  await ga(`/admin/pass/${s0.id}`);
  await a.click(`.blockhuvud[data-i="0"]`);
  if (!await a.isVisible(falt(0))) await a.click(`.blockhuvud[data-i="0"]`);
  await a.click(`${rad(0)} [data-koppling=byt]`); await a.waitForTimeout(400);
  await a.screenshot({ path: path.join(UT, 'forslag-3.png') });
  await a.click(`${rad(0)} [data-koppling=angra]`);
  koll('Ångra lägger tillbaka kopplingen', /Övning: Passningar/.test(await a.innerText(`${rad(0)} .koppling`)));
  await a.click(`${rad(0)} [data-koppling=byt]`); await a.fill(falt(0), 'Väggpass');
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(6000); await lugnt();
  s1b = await hamta(s0.id);
  koll('«Byt övning» i appen ersätter kopplingen', s1b.block[0].titel === 'Väggpass' && !!s1b.block[0].ovningId && s1b.block[0].ovningId !== 'npass1');

  // samma pass för två spelare: en ny övning, delad av båda
  await ga(`/admin/pass/${s0.id}`);
  await a.click(`.blockhuvud[data-i="2"]`);
  if (!await a.isVisible(falt(2))) await a.click(`.blockhuvud[data-i="2"]`);
  await a.fill(falt(2), 'Gemensam lek');
  await a.click('.fler-spelare summary'); await a.check(`input[name=fler][value="${kid2}"]`);
  await a.click('form#passform button[type=submit]'); await a.waitForTimeout(6000); await lugnt();
  const alla = (await adm('GET', '/admin/planer')).planer.flatMap(p => p.block).filter(x => x.titel === 'Gemensam lek');
  koll('kopian till en annan spelare delar den nya övningen', alla.length === 2 && alla[0].ovningId === alla[1].ovningId && await antalMed('Gemensam lek') === 1);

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
  koll('sidan visar kopplade och inte kopplade, utan allmänna rubriker', /Slalom med boll/.test(txt) && /Inte kopplade/.test(txt) && !/Dagens moment/.test(txt));
  await a.screenshot({ path: path.join(UT, 'ovbank-anvandning.png'), fullPage: true });
  koll('inga sidfel', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fel ? `\n${fel} FEL` : '\nAlla prov godkända'); process.exit(fel ? 1 : 0);
})().catch(async e => { console.error('TESTFEL', e.message); process.exit(1); });
