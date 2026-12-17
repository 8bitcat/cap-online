// Nya planeringsvyn och standardmallen (Haris 2026-12-17). Kör lokalt: wrangler dev -c wrangler.test.toml --local med
// TEST_LAGE:1 på port 8787, och python tools/serve.py 8808. Skärmbilder hamnar i UT (standard .capai-ut).
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/', API = process.env.API || 'http://127.0.0.1:8787';
const UT = process.env.UT || path.join(__dirname, '..', '.capai-ut');
const TEL = '070-444 55 77', TELN = '+46704445577';
const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const j = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); const w = 1 + Math.round(((x - j) / 864e5 - 3 + ((j.getUTCDay() + 6) % 7)) / 7); return `${x.getUTCFullYear()}-W${String(w).padStart(2, '0')}`; };

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = []; let fel = 0;
  const koll = (n, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  await ctx.route(/itunes\.apple\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"resultCount":0,"results":[]}' }));
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' });
  await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]'); await a.waitForURL(/#\/admin\//, { timeout: 8000 }).catch(() => {}); }
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
  await adm('PUT', '/admin/notiser', {});
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`);
  await adm('PUT', '/admin/config/passmall', { block: [] });
  const vide = (await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Vide', efternamn: 'Exempel', fodd: 2016, position: 'anf' })).klient.id;
  const bild = async (fil, full = true) => { await a.waitForTimeout(400); await a.addStyleTag({ content: '.top{position:static!important}.tabs{position:static!important}.toast{display:none!important}' }).catch(() => {}); await a.screenshot({ path: path.join(UT, fil), fullPage: full }); };
  const rutor = async () => a.$$eval('#blocklista .blockrad', rs => rs.map(r => ({ titel: r.querySelector('.bh-titel').textContent, kat: r.querySelector('.bh-kat').textContent, min: r.querySelector('.bh-min').textContent, oppen: !r.querySelector('.blockkropp').hidden })));
  const go = async h => { await a.goto(base + 'index.html#' + h); await a.waitForSelector('#passform', { timeout: 10000 }); await a.waitForTimeout(300); };

  // 1. Ny standardmall
  await go(`/admin/pass/ny/${vide}`);
  let r = await rutor();
  koll('sju block', r.length === 7, String(r.length));
  koll('namn och minuter enligt mallen', r.map(x => `${x.titel}|${x.min}`).join(';') === 'Inledande samtal|2 min;Ball Mastery|10 min;Koordinationsstege|10 min;Individuellt moment|10 min;Individuellt moment|– min;Individuellt moment|– min;Avslutande samtal|2 min;'.replace(/;$/, ''), r.map(x => `${x.titel}|${x.min}`).join(';'));
  koll('kategorier enligt mallen', r[0].kat === 'Samtal' && r[1].kat === 'Uppvärmning · Bollkontroll' && r[2].kat === 'Koordination' && r[3].kat === '' && r[6].kat === 'Samtal · Avslut', r.map(x => x.kat).join(' / '));
  koll('alla block ihopfällda', r.every(x => !x.oppen));
  const tid0 = (await a.textContent('#plantid')).replace(/\s+/g, ' ');
  koll('planerad 34 min, kvar 26 av 60', /Planerat 34 min/.test(tid0) && /Kvar 26 min/.test(tid0) && /av 60 min/.test(tid0), tid0);
  koll('instruktionstexten är borta', !/Ordna med pilarna/.test(await a.textContent('main')));
  koll('rullgardinen med blocktyper är borta', (await a.$$('#blocklista select')).length === 0);
  await bild('plan-1-ny-hopfallt.png');

  // 2. Öppna ett block: fyra fält, bara ett öppet åt gången
  await a.click('[data-action=pass-oppna][data-i="1"]');
  r = await rutor();
  koll('ett block öppet', r.filter(x => x.oppen).length === 1 && r[1].oppen);
  const falt = await a.$$eval('.blockrad:nth-child(2) .blockkropp :is(input:not([type=checkbox]),textarea,select)', e => e.filter(x => x.offsetParent).map(x => x.dataset.b));
  koll('öppet block visar namn, tid och beskrivning + kategorier', falt.join(',') === 'titel,minuter,desc', falt.join(','));
  koll('kategorierna går att välja', (await a.$$('.blockrad:nth-child(2) input[data-kat]')).length === 7);
  await bild('plan-2-ny-oppet.png');
  await a.click('[data-action=pass-oppna][data-i="3"]');
  r = await rutor();
  koll('byter man block stängs det förra', r.filter(x => x.oppen).length === 1 && r[3].oppen);
  await a.fill('.blockrad:nth-child(4) [data-b=titel]', 'Passningar i par');
  await a.fill('.blockrad:nth-child(4) [data-b=minuter]', '15');
  await a.click('.blockrad:nth-child(4) label.kat:has-text("Teknik")');
  r = await rutor();
  koll('raden uppdateras medan man skriver', r[3].titel === 'Passningar i par' && r[3].min === '15 min', JSON.stringify(r[3]));
  const tid1 = (await a.textContent('#plantid')).replace(/\s+/g, ' ');
  koll('tiden räknas om (39 min, kvar 21)', /Planerat 39 min/.test(tid1) && /Kvar 21 min/.test(tid1), tid1);
  await a.fill('#plangd', '30');
  koll('över längden visas tydligt', /Över med 9 min/.test(await a.textContent('#plantid')));
  await a.fill('#plangd', '60');

  // 3. Lägga till, flytta, ta bort
  await a.click('[data-action=pass-nytt-block]'); await a.waitForTimeout(200);
  r = await rutor(); koll('nytt block läggs till och öppnas', r.length === 8 && r[7].oppen && r[7].titel === 'Individuellt moment');
  await a.click('.blockrad:nth-child(8) [data-action=pass-upp]'); await a.waitForTimeout(200);
  r = await rutor(); koll('pil upp flyttar blocket', r[6].titel === 'Individuellt moment' && r[7].titel === 'Avslutande samtal' && r[6].oppen);
  await a.click('.blockrad:nth-child(7) .bl-rad [data-action=pass-bort]'); await a.waitForTimeout(200);
  r = await rutor(); koll('tomt block tas bort direkt', r.length === 7 && r[6].titel === 'Avslutande samtal');
  await a.click('.blockrad:nth-child(7) [data-action=pass-ner]'); await a.waitForTimeout(100);
  await bild('plan-3-flytt.png');

  koll('ikonknappar i turkos, inga grå fyrkanter', await a.$$eval('.bh-knappar .ikonknapp svg', e => e.length >= 14) && (await a.$$('.bh-knappar .film')).length === 0);
  if (!(await a.$('.blockrad.open'))) await a.click('[data-action=pass-oppna][data-i="0"]');
  koll('pil visar ihopfälld/öppen', await a.$eval('.blockrad.open .bh-pil', e => getComputedStyle(e).transform !== 'none') && await a.$eval('.blockrad:not(.open) .bh-pil', e => getComputedStyle(e).transform === 'none'));
  koll('anteckning till föräldern är ihopfälld', await a.$eval('.pant-ruta', e => !e.open));
  await a.click('.pant-ruta summary'); await a.fill('#pant', 'Test anteckning');
  await bild('plan-3b-anteckning-oppen.png');
  await a.click('.pant-ruta summary');

  // 4. Spara: allt landar i passet, längd 60
  await a.click('#passform button[type=submit]'); await a.waitForURL(/#\/admin\/pass\/[a-z0-9]+$/, { timeout: 10000 }).catch(() => {});
  const nyId = (a.url().match(/pass\/([a-z0-9]+)$/) || [])[1];
  let pl = (await adm('GET', `/admin/plan/${nyId}`)).plan;
  koll('sparat pass: 7 block, längd 60, ändringarna med', pl.block.length === 7 && pl.langd === 60 && pl.block[3].titel === 'Passningar i par' && pl.block[3].minuter === 15 && pl.block[3].kategorier.includes('Teknik') && pl.anteckning === 'Test anteckning', `${pl.block.length} ${pl.langd} ${pl.block[3]?.titel}`);

  // 5. Standardmall: spara och återställ
  await a.click('summary:has-text("Standardmall")'); await a.click('[data-action=pass-spara-mall]'); await a.waitForTimeout(500);
  let m = (await adm('GET', '/admin/config/passmall')).mall;
  koll('standardmallen sparas', m?.block?.length === 7 && m.block[3].titel === 'Passningar i par' && m.block[3].minuter === 15 && !m.block[3].id, m ? m.block[3].titel : 'ingen');
  await a.goto(base + 'index.html#/admin/klienter'); await a.reload(); await go(`/admin/pass/ny/${vide}`);
  r = await rutor(); koll('nytt pass börjar med den sparade mallen', r[3].titel === 'Passningar i par' && r[3].min === '15 min');
  await a.click('summary:has-text("Standardmall")'); await a.click('[data-action=pass-aterstall-mall]'); await a.click('[data-svar="1"]'); await a.waitForTimeout(500);
  koll('ursprungsmallen återställs', (await adm('GET', '/admin/config/passmall')).mall === null);
  await go(`/admin/pass/ny/${vide}`); r = await rutor(); await a.reload(); await a.waitForSelector('#passform');
  r = await rutor(); koll('nytt pass har ursprungsmallen igen', r[3].titel === 'Individuellt moment' && r[1].titel === 'Ball Mastery');

  // 6. Gammalt pass: inget går förlorat
  const gammal = await adm('POST', '/admin/plan', { uid: vide, barn: 'Vide', titel: 'Pass 10 nov', datum: '2026-11-10', delad: true, block: [
    { id: 'kon001', typ: 'bedomning', titel: 'Konbana', desc: 'Fem koner', minuter: 6, fardighet: 'Dribbling & finter', varv: 4, mal: 0, kategorier: ['Teknik'], resultat: { varv: [31.2, 30.4, 30.8], medel: 30.8, bast: 30.4, namn: 'Konbana', bedId: 'bed001', t: '2026-11-10T16:00:00' } },
    { id: 'tid001', typ: 'tid', titel: 'Sprint', minuter: 5, mal: 12, fardighet: 'Fart', tider: [{ sek: 12.4, t: '2026-11-10T16:00:00' }] },
    { id: 'sam001', typ: 'samtal', titel: 'Samtal före', minuter: 3, kommentar: 'Ska jobba på första touchen', klar: true } ] });
  const gid = gammal.plan.id;
  await adm('POST', `/admin/klient/${vide}/bedomning`, { namn: 'Konbana', varv: [31.2, 30.4, 30.8], datum: '2026-11-10', planId: gid, blockId: 'kon001' });
  await adm('POST', `/admin/plan/${gid}/svar`, { blockId: 'kon001', text: 'Bra jobbat Vide' });
  const fore = (await adm('GET', `/admin/plan/${gid}`)).plan;
  await go(`/admin/pass/${gid}`);
  r = await rutor(); koll('gammalt pass visas ihopfällt med sina block', r.length === 3 && r.every(x => !x.oppen) && r[0].titel === 'Konbana');
  koll('kommentarsikon på blocket med kommentar', (await a.textContent('.blockrad:nth-child(1) .bh-kom')).includes('1') && !(await a.$('.blockrad:nth-child(2) .bh-kom')));
  await a.click('[data-action=pass-oppna][data-i="0"]');
  koll('kommentaren kan läsas och besvaras i öppet block', !!(await a.$('.blockrad:nth-child(1) .svar-lista')) && !!(await a.$('.blockrad:nth-child(1) .svar-form')));
  await bild('plan-4-gammalt-pass.png');
  await a.click('.blockrad:nth-child(1) .svar-form button'); // tomt svar ska inte göra något dåligt
  await a.fill('.blockrad:nth-child(1) [data-b=titel]', 'Konbana 5 koner');
  await a.click('#passform button[type=submit]'); await a.waitForTimeout(1200);
  const efter = (await adm('GET', `/admin/plan/${gid}`)).plan;
  const [k0, t0, s0] = [fore.block[0], fore.block[1], fore.block[2]], [k1, t1, s1] = efter.block;
  koll('typer, färdighetstagg, mål och försök bevaras', k1.typ === 'bedomning' && k1.fardighet === 'Dribbling & finter' && k1.varv === 4 && t1.typ === 'tid' && t1.fardighet === 'Fart' && t1.mal === 12, JSON.stringify([k1.typ, k1.fardighet, k1.varv, t1.mal]));
  koll('bedömning, tider och anteckning bevaras', !!k0.resultat && JSON.stringify(k1.resultat) === JSON.stringify(k0.resultat) && JSON.stringify(t1.tider) === JSON.stringify(t0.tider) && s1.kommentar === s0.kommentar && s1.klar === true, JSON.stringify(k1.resultat));
  koll('byte av rubrik: bedömningen behåller sitt namn "Konbana"', k1.titel === 'Konbana 5 koner' && (k1.bedNamn === 'Konbana' || k1.resultat?.namn === 'Konbana') && k1.resultat?.namn === 'Konbana', `${k1.bedNamn}/${k1.resultat?.namn}`);
  koll('kommentarerna bevaras', (efter.svar || []).length === (fore.svar || []).length && efter.svar.length === 1);
  const bed = (await adm('GET', `/admin/klient/${vide}`)); const bl = (bed.klient?.bedomningar || bed.bedomningar || []);
  koll('bedömningen finns kvar på spelaren med namnet Konbana', bl.some(x => x.namn === 'Konbana'), JSON.stringify(bl.map(x => x.namn)));

  // 7. Delat pass med tomma block: varning
  await go(`/admin/pass/ny/${vide}`);
  await a.check('input[name=delad]');
  await a.click('#passform button[type=submit]'); await a.waitForSelector('.dlg', { timeout: 4000 }).catch(() => {});
  koll('varning vid delat pass med tomma block', !!(await a.$('.dlg')), (await a.textContent('.dlg').catch(() => '')).replace(/\s+/g, ' '));
  await a.screenshot({ path: path.join(UT, 'plan-5-varning.png') });
  await a.click('[data-svar="0"]'); await a.waitForTimeout(300);
  koll('Gå tillbaka sparar inget', /pass\/ny/.test(a.url()));
  await a.click('#passform button[type=submit]'); await a.waitForSelector('.dlg'); await a.click('[data-svar="1"]');
  await a.waitForURL(/#\/admin\/pass\/[a-z0-9]+$/, { timeout: 10000 }).catch(() => {});
  const did = (a.url().match(/pass\/([a-z0-9]+)$/) || [])[1];
  pl = (await adm('GET', `/admin/plan/${did}`)).plan;
  koll('tomma block togs bort vid sparning (4 kvar)', pl.block.length === 4 && pl.block.every(x => x.titel) && pl.delad === true, pl.block.map(x => x.titel).join(','));

  // 8. Bokningens längd
  const V = veckaOm(0), dag = ((new Date().getDay() + 6) % 7) + 1;
  await adm('PUT', `/admin/vecka/${V}`, { oppen: false, slots: [] });
  const auto = await adm('POST', `/admin/vecka/${V}/auto`, { schema: [{ dag, pa: true, start: '20:00', slut: '21:30' }], langd: 90, plats: 'Hisings Backa', ersatt: true });
  await adm('PUT', `/admin/vecka/${V}`, { oppen: true, slots: auto.vecka.slots, notis: false });
  const slot = auto.vecka.slots.find(s => s.start === '20:00').id;
  await adm('POST', `/admin/klient/${vide}/boka`, { v: V, slot });
  await a.goto(base + 'index.html#/admin/klienter'); await a.waitForTimeout(300); await a.goto(base + 'index.html#/admin/idag');
  await a.waitForSelector(`[data-action=idag-planera][data-uid="${vide}"]`, { timeout: 10000 });
  await a.click(`[data-action=idag-planera][data-uid="${vide}"]`); await a.waitForSelector('#passform');
  koll('pass från bokning på 90 min får längden 90', (await a.inputValue('#plangd')) === '90' && /av 90 min/.test(await a.textContent('#plantid')));
  await bild('plan-6-bokning.png');

  // 9. Kör-läget och föräldravyn är oförändrade (öppnas utan fel)
  await a.goto(base + 'index.html#/admin/pass/' + gid + '/kor'); await a.waitForTimeout(600);
  koll('Kör-läget öppnas med verktygen', !!(await a.$('.verktyg')));
  await bild('plan-7-kor.png');
  koll('inga sidfel', errs.length === 0, errs.join(' | '));
  console.log(fel ? `\n${fel} FEL` : '\nALLT OK');
  await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
