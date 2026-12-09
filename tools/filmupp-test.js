// Filmer som ligger kvar i appen (Haris 2026-12-08: "går inte att spela upp videon i efterhand", R2 var avslaget).
// I passet: "väntar på uppladdning" + knappen Ladda upp, sedan går filmen att spela. På klienten: "Ladda upp väntande"
// skriver in adressen i passet också (servern). Kör lokalt som passkvar-test.js (wrangler.test.toml har R2 lokalt).
const { chromium } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  const vantaToast = t => a.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').includes(t), t, { timeout: 20000 }).then(() => true, () => false);

  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]');
  await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 15000 });
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46705553322')) await adm('DELETE', `/admin/klient/${k.id}`);
  const kid = (await adm('POST', '/admin/klient', { foralder: 'Eva', telefon: '070-555 33 22', barn: 'Leo', fodd: 2017 })).klient.id;
  const media = id => ({ id, typ: 'video', url: '', namn: `Avslut ${id}.mp4`, t: new Date().toISOString(), lokal: true });
  const pl = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Leo', titel: 'Testpass', datum: '2026-12-08', block: [{ id: 'blk1', typ: 'film', titel: 'Dagens moment. Avslut', media: [media('mtestett'), media('mtesttva')] }] })).plan;
  koll('passet med två filmer utan adress är sparat', pl?.block?.[0]?.media?.length === 2);

  // Filmerna "ligger i appen": samma post i IndexedDB som sparaInspelning lägger dit
  await a.evaluate(async ({ kid, pid }) => {
    const blob = await (await fetch('media/small/koordination.mp4')).blob();
    const db = await new Promise((res, rej) => { const r = indexedDB.open('cap-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('blobs', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise((res, rej) => { const t = db.transaction('blobs', 'readwrite'); for (const id of ['mtestett', 'mtesttva']) t.objectStore('blobs').put({ id, blob, t: Date.now(), meta: { klientId: kid, typ: 'video', mime: 'video/mp4', filnamn: `Avslut ${id}.mp4`, titel: 'Avslut', planId: pid, blockId: 'blk1', t: new Date().toISOString() } }); t.oncomplete = res; t.onerror = () => rej(t.error); });
    db.close();
  }, { kid, pid: pl.id });

  await a.goto(base + `index.html#/admin/pass/${pl.id}/kor`); await a.reload({ waitUntil: 'load' });
  await a.waitForSelector('.media-rad', { timeout: 15000 });
  const rader = await a.$$eval('.media-rad', es => es.map(e => e.textContent.replace(/\s+/g, ' ')));
  koll('passet säger väntar på uppladdning', rader.every(t => t.includes('väntar på uppladdning')) && !rader.some(t => t.includes('på den här telefonen')), rader.join(' | '));
  koll('varje film har knappen Ladda upp', (await a.$$('[data-action=pass-ladda-upp]')).length === 2);
  await a.screenshot({ path: path.join(UT, 'filmupp-1-vantar.png'), fullPage: true });
  await a.click('[data-action=pass-ladda-upp][data-mid=mtestett]');
  koll('Ladda upp ger Uppladdad', await vantaToast('Uppladdad, nu går den att spela'));
  await a.waitForTimeout(600);
  koll('filmen står som uppladdad', (await a.$eval('.media-rad[data-mid=mtestett]', e => e.textContent)).includes('uppladdad'));
  await a.click('.media-rad[data-mid=mtestett] [data-action=pass-spela]');
  const src = await a.$eval('.media-rad[data-mid=mtestett] video', v => v.src).catch(() => '');
  koll('Spela spelar den uppladdade filmen', src.includes('/media/klient/'), src);
  const pl2 = (await adm('GET', '/admin/planer')).planer.find(x => x.id === pl.id);
  koll('passet på servern har adressen', pl2.block[0].media.find(m => m.id === 'mtestett')?.url?.includes('/media/'));
  await a.screenshot({ path: path.join(UT, 'filmupp-2-uppladdad.png'), fullPage: true });

  // Den andra laddas upp från klientsidan (Ladda upp väntande): servern skriver in adressen i passet
  await a.goto(base + `index.html#/admin/klient/${kid}`); await a.waitForSelector('[data-action=klient-media-upp]', { timeout: 15000 });
  koll('klientsidan visar Ladda upp 1 väntande', (await a.$eval('[data-action=klient-media-upp]', e => e.textContent)).includes('1 väntande'));
  await a.click('[data-action=klient-media-upp]');
  await a.waitForFunction(() => /1 av 1 uppladdade/.test(document.body.textContent), null, { timeout: 20000 }).catch(() => {});
  const pl3 = (await adm('GET', '/admin/planer')).planer.find(x => x.id === pl.id);
  koll('servern skrev in adressen i passet', pl3.block[0].media.find(m => m.id === 'mtesttva')?.url?.includes('/media/'), JSON.stringify(pl3.block[0].media.map(m => m.url)));
  await a.goto(base + `index.html#/admin/pass/${pl.id}/kor`); await a.waitForSelector('.media-rad', { timeout: 15000 });
  const rader2 = await a.$$eval('.media-rad', es => es.map(e => e.textContent.replace(/\s+/g, ' ')));
  koll('passet visar båda som uppladdade', rader2.every(t => t.includes('uppladdad') && !t.includes('väntar')), rader2.join(' | '));

  // Haris 2026-12-09: passet sparades från ett gammalt formulär utan filmerna, och tappade dem
  const gammalKopia = { ...pl, block: pl.block.map(b => ({ ...b, media: [] })), media: [] };
  const sparad = (await adm('PUT', `/admin/plan/${pl.id}`, gammalKopia)).plan;
  koll('spara från en gammal kopia tar inte bort filmerna', sparad.block[0].media.length === 2 && sparad.block[0].media.every(m => m.url), JSON.stringify(sparad.block[0].media.map(m => m.id)));
  // tappade filmer (redan borttagna ur passet) kommer tillbaka från klientens filmlista
  const pl4 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Leo', titel: 'Pass utan filmlista', datum: '2026-12-08', block: [{ id: 'blk9', typ: 'ovning', titel: 'Avslut', media: [] }] })).plan;
  for (const id of ['mtappad1', 'mtappad2']) await adm('POST', `/admin/klient/${kid}/media`, { id, typ: 'video', url: `${API}/media/klient/${kid}/${id}.mp4`, key: `klient/${kid}/${id}.mp4`, namn: `${id}.mp4`, planId: pl4.id, blockId: 'blk9', t: new Date().toISOString() });
  const lista = (await adm('GET', '/admin/planer')).planer.find(x => x.id === pl4.id);
  koll('passlistan fyller i filmer som tappats', lista.block[0].media.length === 2, JSON.stringify(lista.block[0].media.map(m => m.id)));
  const en = (await adm('GET', `/admin/plan/${pl4.id}`)).plan;
  koll('ett enskilt pass fyller också i dem', en.block[0].media.length === 2);
  const kl = await adm('GET', `/admin/klient/${kid}`);
  koll('klientsidans pass fyller också i dem', kl.planer.find(x => x.id === pl4.id)?.block[0].media.length === 2);
  await a.goto(base + `index.html#/admin/pass/${pl4.id}/kor`); await a.reload({ waitUntil: 'load' }); await a.waitForSelector('.media-rad', { timeout: 15000 });
  koll('kör-läget visar de tappade filmerna igen', (await a.$$('.media-rad')).length === 2);

  // Mappar per pass (Haris 2026-12-09: "dagens datum - tema"): passet "Pass 8 dec" utan eget namn får temat från
  // momentet med flest filmer; inne i mappen ligger filmerna per moment, numrerade
  const pl5 = (await adm('POST', '/admin/plan', { uid: kid, barn: 'Leo', titel: 'Pass 8 dec', datum: '2026-12-08', block: [{ id: 'blkf', typ: 'samtal', titel: 'Samtal före' }, { id: 'blka', typ: 'ovning', titel: 'Dagens moment. Avslut.' }] })).plan;
  const regM = (id, blockId, typ = 'video', min = 0) => adm('POST', `/admin/klient/${kid}/media`, { id, typ, url: `${API}/media/klient/${kid}/${id}.mp4`, key: `klient/${kid}/${id}.mp4`, namn: 'Dagens moment. Avslut. 2026-12-08.mp4', planId: pl5.id, blockId, t: new Date(Date.UTC(2026, 11, 8, 16, min)).toISOString() });
  for (const [i, id] of ['mmappa1', 'mmappa2', 'mmappa3'].entries()) await regM(id, 'blka', 'video', 40 + i);
  await regM('mmappf1', 'blkf', 'audio', 30);
  await a.goto(base + `index.html#/admin/klient/${kid}`); await a.reload({ waitUntil: 'load' }); await a.waitForSelector('.mapp-kort', { timeout: 15000 });
  const mappar = await a.$$eval('.mapp-kort', es => es.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  koll('klientsidan: mappen "tis 8 dec – Dagens moment. Avslut" med 3 filmer och 1 ljud', mappar.some(t => t.includes('tis 8 dec – Dagens moment. Avslut') && t.includes('3 filmer') && t.includes('1 ljud')), mappar.join(' | '));
  await a.click(`.mapp-kort[data-mapp="${pl5.id}"]`); await a.waitForSelector('.mapp-sida', { timeout: 5000 });
  const rubriker = await a.$$eval('.mapp-moment', es => es.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  koll('mappen visar momenten i ordning', rubriker[0]?.startsWith('Samtal före') && rubriker[1]?.startsWith('Dagens moment. Avslut'), rubriker.join(' | '));
  const mrader = await a.$$eval('.mapp-rad b', es => es.map(e => e.textContent.trim()));
  koll('filmerna är numrerade per moment', mrader.includes('🎥 Dagens moment. Avslut 1') && mrader.includes('🎥 Dagens moment. Avslut 3') && mrader.includes('🎙 Samtal före'), mrader.join(' | '));
  await a.click('.mapp-rad [data-action=klient-mapp-spela]');
  koll('▶ Spela lägger spelaren under raden', !!(await a.$('.mapp-spelare audio, .mapp-spelare video')));
  await a.screenshot({ path: path.join(UT, 'filmupp-3-mapp.png'), fullPage: true });
  await a.click('[data-action=klient-mapp-stang]'); await a.waitForSelector('.mapp-kort', { timeout: 5000 });
  koll('‹ Alla pass går tillbaka till mapparna', !(await a.$('.mapp-sida')));
  await a.goto(base + 'index.html#/admin/filmbank'); await a.waitForSelector(`.mapp-kort[data-mapp="${pl5.id}"]`, { timeout: 15000 });
  await a.click(`.mapp-kort[data-mapp="${pl5.id}"]`); await a.waitForSelector('.mapp-sida', { timeout: 5000 });
  koll('Filmbanken: mappen öppnas med filmkorten', (await a.$$('.mapp-sida .mapp-moment')).length === 2);
  await a.screenshot({ path: path.join(UT, 'filmupp-4-filmbank.png'), fullPage: true });

  await adm('DELETE', `/admin/klient/${kid}`);
  koll('inga sidfel', !errs.length, errs.join(' | '));
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
