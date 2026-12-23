// Övningsbanken i admin + ⇄-växlingen mellan föräldravyn och Haris (Carl 2026-10-28).
// Kör mot API:t lokalt (samma som swish-test.js):
//   cd server/cap-api && npx wrangler dev --local --port 8787 --var ADMIN_LOSEN:testlosen --var APP_BASE:http://127.0.0.1:8808/ --var LANK_BASE:http://127.0.0.1:8787
//   python tools/serve.py 8808
//   NODE_PATH=<node_modules med playwright> node tools/ovningar-test.js
const { chromium, devices } = require('playwright');
const path = require('path');
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787';
const UT = process.env.UT || __dirname;
const TEL = '070-444 55 66';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  let fel = 0;
  const koll = (namn, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${namn}${extra ? ` | ${extra}` : ''}`); if (!ok) fel++; };
  const nyFlik = async (namn, enhet) => {
    const ctx = await b.newContext({ ...enhet, locale: 'sv-SE' });
    await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(namn + ': ' + e.message)); return p;
  };
  const vantaToast = (p, text) => p.waitForFunction(t => (document.querySelector('#toast')?.textContent || '').includes(t), text, { timeout: 10000 }).then(() => true, () => false);
  const url = p => p.url().split('#')[1] || '/';
  const flikar = p => p.$$eval('.tabs a span', s => s.map(x => x.textContent));
  // länken ur sms 2, sedan barnets namn och födelseår, tills startsidan syns
  let kod = '';
  const loggaInForalder = async p => {
    await p.goto(base + 'index.html#/k/' + kod, { waitUntil: 'networkidle' }); await p.waitForSelector('#losen1', { timeout: 15000 }); await p.fill('#losen1', 'hemligt1'); await p.fill('#losen2', 'hemligt1'); await p.click('form[data-form=losen] button[type=submit]');
    await p.waitForFunction(() => /^#\/(start\/1)?$/.test(location.hash) && (document.querySelector('#name') || document.querySelector('.greet')), null, { timeout: 15000 });
    if (await p.$('#name')) {
      await p.fill('#name', 'Ida'); await p.fill('#efternamn', 'Berg'); await p.selectOption('#fodd', String(new Date().getFullYear() - 9));
      await p.click('form[data-form=wiz1] button'); await p.waitForURL(/kom-igang/, { timeout: 10000 }).catch(() => {}); if (/kom-igang/.test(p.url())) await p.click('button[data-action=inst-klar]');
    }
    await p.waitForSelector('.greet', { timeout: 15000 }).catch(async () => console.log('  (startsidan kom inte:', url(p), (await p.$eval('#view', e => e.textContent)).replace(/\s+/g, ' ').slice(0, 160), ')'));
  };

  // ---- Haris loggar in på telefonen ----
  const a = await nyFlik('haris', devices['iPhone 13']);
  await a.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  if (await a.$('#anv-lage')) await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]'); await a.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 8000 }).catch(() => {}); } await a.waitForTimeout(1200);
  koll('Haris meny längst ner har Övningar', (await flikar(a)).join(',') === 'Idag,Klienter,Tider,Övningar,Filmbank,X,Mer', (await flikar(a)).join(','));
  koll('bara Haris inloggad: ingen ⇄', await a.$eval('#vaxla', e => e.hidden));

  // en klient att planera åt
  await a.goto(base + 'index.html#/admin/klienter'); await a.waitForSelector('.klient-card', { timeout: 8000 }).catch(() => {});
  for (const kort of await a.$$('.klient-card')) { if ((await kort.textContent()).includes(TEL)) { await kort.click(); await a.waitForTimeout(1000); await a.click('[data-action=klient-radera]'); await a.click('[data-action=klient-radera]'); await a.waitForTimeout(1200); break; } }
  await a.goto(base + 'index.html#/admin/klient/ny'); await a.waitForSelector('#ktel'); await a.click('.mer-om summary');
  await a.fill('#kbarn', 'Ida'); await a.fill('#kefter', 'Berg'); await a.fill('#kforalder', 'Lisa'); await a.fill('#ktel', TEL);
  await a.click('form[data-form=klient-ny] button[type=submit]');
  await a.waitForURL(/#\/admin\/klient\/k[a-z0-9]+$/, { timeout: 15000 }); await a.waitForSelector('#inloggning .kod-stor b', { timeout: 10000 });
  const kid = url(a).split('/').pop();
  kod = (await a.$eval('#inloggning .kod-stor b', e => e.textContent)).replace(/\D/g, '');

  // ---- övningsbanken ----
  await a.click('.tabs a[data-tab="/admin/ovningar"]'); await a.waitForSelector('.ov-kort', { timeout: 10000 });
  const alla = (await a.$$('.ov-kort')).length;
  koll('alla övningar visas', alla === 59, `${alla}`);
  await a.click('[data-action=ov-filter][data-falt=film]'); await a.waitForTimeout(200);
  koll('filter Med film', (await a.$$('.ov-kort')).length === 19, `${(await a.$$('.ov-kort')).length}`);
  await a.fill('#ovsok', 'passning'); await a.waitForTimeout(200);
  const sok = (await a.$$('.ov-kort')).length;
  koll('sök inom filtret', sok > 0 && sok < 19, `${sok}`);
  await a.click('[data-action=ov-nollstall]'); await a.waitForTimeout(200);
  koll('visa alla nollställer', (await a.$$('.ov-kort')).length === 59 && (await a.$eval('#ovsok', e => e.value)) === '');
  // filmklippet
  await a.click('.ov-kort [data-action=ov-film]'); await a.waitForSelector('.ov-klipp video', { timeout: 5000 }).catch(() => {});
  const klipp = await a.$eval('.ov-klipp video', v => ({ src: v.getAttribute('src'), start: v.dataset.start })).catch(() => null);
  koll('filmklippet visas med start och slut', !!klipp && /media\/.+\.mp4#t=\d+,\d+$/.test(klipp.src), klipp && klipp.src);
  // välj tre, sidan hoppar inte upp
  const namn = [], hopp = [];
  for (const i of [0, 5, 12]) {
    const knapp = (await a.$$('[data-action=ov-valj]'))[i];
    namn.push(await knapp.evaluate(e => e.closest('.ov-kort').querySelector('b').textContent));
    await knapp.scrollIntoViewIfNeeded(); const fore = await a.evaluate(() => scrollY);
    await knapp.click(); await a.waitForTimeout(150);
    hopp.push(Math.abs((await a.evaluate(() => scrollY)) - fore));
  }
  koll('sidan står kvar när man väljer', hopp.every(h => h < 60), hopp.join(', '));
  koll('raden med valda', (await a.$eval('.ov-bar', e => e.textContent)).includes('3 valda övningar'));
  await a.screenshot({ path: path.join(UT, 'ovningar-bank.png') });
  await a.selectOption('#ovkid', kid);
  await a.click('[data-action=ov-planera]'); await a.waitForURL(new RegExp(`#/admin/pass/ny/${kid}$`), { timeout: 10000 }); await a.waitForSelector('.blockrad', { timeout: 10000 });
  const titlar = await a.$$eval('.blockrad [data-b=titel]', i => i.map(x => x.value));
  koll('passet: samtal före, de tre övningarna, samtal efter', titlar.length === 5 && titlar[0] === 'Samtal före' && titlar.at(-1) === 'Samtal efter' && namn.every((n, i) => titlar[i + 1] === n), titlar.join(' | '));
  koll('spelaren är vald', await a.$eval('#puid', e => e.value) === kid);
  // fler ur banken från passet
  await a.click('[data-action=pass-bank]'); await a.waitForURL(/#\/admin\/ovningar$/); await a.waitForSelector('.ov-kort');
  koll('banken vet vilket pass', (await a.$eval('.note', e => e.textContent)).includes('Pass med Haris'));
  await (await a.$$('[data-action=ov-valj]'))[20].click(); await a.waitForTimeout(150);
  await a.click('[data-action=ov-lagg]'); await a.waitForURL(new RegExp(`#/admin/pass/ny/${kid}$`)); await a.waitForSelector('.blockrad');
  koll('övningen lades till i samma pass', (await a.$$('.blockrad')).length === 6, `${(await a.$$('.blockrad')).length}`);
  await a.click('form[data-form=pass-spara] button[type=submit]'); await a.waitForURL(/#\/admin\/pass\/p[a-z0-9]+$/, { timeout: 10000 });
  const pid = url(a).split('/').pop();
  const plan = await a.evaluate(async ({ API, pid }) => (await (await fetch(`${API}/admin/plan/${pid}`, { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin } })).json()), { API, pid }).catch(() => null);
  const ovIds = (plan?.plan?.block || []).map(x => x.ovningId).filter(Boolean);
  koll('servern sparar vilken övning blocket kom från', ovIds.length === 4, ovIds.join(','));
  // kör passet: filmklippet på övningen
  await a.goto(base + `index.html#/admin/pass/${pid}/kor`); await a.waitForSelector('[data-action=pass-steg]', { timeout: 10000 });
  await a.click('[data-action=pass-steg][data-d="1"]'); await a.waitForTimeout(800);
  koll('kör-läget visar filmklippet', !!(await a.$('.ov-klipp video')), await a.$eval('h1', e => e.textContent));
  await a.screenshot({ path: path.join(UT, 'ovningar-kor.png') });

  // ---- ⇄ mellan Haris och föräldern ----
  await a.goto(base + 'index.html#/admin/tider'); await a.waitForSelector('.vecka-titel', { timeout: 10000 });
  await loggaInForalder(a);
  koll('föräldravyn: startsidan med förälderns meny', url(a) === '/' && (await flikar(a)).join(',') === 'Hem,Träna själv,Med Haris,Mer', `${url(a)} ${(await flikar(a)).join(',')}`);
  koll('⇄ syns och leder till Haris', await a.$eval('#vaxla', e => !e.hidden && e.textContent.trim() === 'Haris'));
  await a.screenshot({ path: path.join(UT, 'ovningar-foralder.png') });
  await a.click('#vaxla'); await a.waitForTimeout(800);
  koll('⇄ tillbaka till där Haris var (Tider)', url(a) === '/admin/tider' && (await flikar(a))[0] === 'Idag', url(a));
  await a.screenshot({ path: path.join(UT, 'ovningar-haris.png') });
  await a.click('#vaxla'); await a.waitForTimeout(800);
  koll('⇄ tillbaka till föräldern', url(a) === '/' && !!(await a.$('.greet')) && (await flikar(a))[0] === 'Hem', url(a));

  // ---- ⇄ efter att Haris öppnat en vecka: föräldern ser tiderna direkt (Carl 2026-10-28) ----
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (metod, p, data) => fetch(API + p, { method: metod, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }).then(r => r.json());
  const veckaOm = n => { const d = new Date(Date.now() + n * 7 * 864e5); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`; };
  const vt = veckaOm(9);
  await adm('PUT', '/admin/config/betalning', { swish: '1232852762', pris: 850 }); // en vecka går inte att öppna utan pris
  await adm('PUT', `/admin/vecka/${vt}`, { oppen: false, slots: [{ dag: 2, start: '17:00', slut: '18:00' }, { dag: 4, start: '17:00', slut: '18:00' }], notis: false });
  await a.goto(base + `index.html#/boka/${vt}`); await a.waitForSelector('.vecka-titel', { timeout: 10000 }); await a.waitForTimeout(600);
  koll('stängd vecka: föräldern ser inga tider', !(await a.$('.tid')));
  await a.click('#vaxla'); await a.waitForURL(/#\/admin\//); await a.waitForTimeout(300);
  await a.goto(base + 'index.html#/admin/tider'); await a.waitForSelector('.vecka-titel', { timeout: 10000 });
  for (let i = 0; i < 12 && !(await a.$eval('.vecka-titel b', e => e.textContent)).endsWith(` ${Number(vt.split('-W')[1])}`); i++) { await a.click('[data-action=tid-vecka]:last-of-type'); await a.waitForTimeout(200); }
  if (await a.$('#oppnaNotis')) await a.uncheck('#oppnaNotis');
  await a.click('[data-action=tid-oppen][data-oppna="1"]'); await a.waitForSelector('[data-action=tid-oppen][data-oppna="0"]', { timeout: 10000 });
  await a.click('#vaxla'); await a.waitForSelector('.tid', { timeout: 6000 }).catch(() => {});
  koll('⇄ tillbaka: föräldern ser den öppnade veckans tider direkt', url(a) === `/boka/${vt}` && (await a.$$('.tid')).length === 2, `${url(a)}, ${(await a.$$('.tid')).length} tider`);
  await adm('PUT', `/admin/vecka/${vt}`, { oppen: false, slots: [], notis: false });

  // ---- prototyperna är borta ----
  await a.goto(base + 'index.html#/mer'); await a.waitForTimeout(800);
  const mer = await a.$eval('#view', e => e.textContent);
  koll('Mer utan prototyperna', !mer.includes('Prototyperna') && !mer.includes('byt prototyp'));
  await a.goto(base + 'index.html#/prototyper'); await a.waitForTimeout(600);
  koll('gamla adressen /prototyper går till Mer', url(a) === '/mer', url(a));

  // ---- en förälder utan admin ser ingen växling ----
  const f = await nyFlik('förälder', devices['iPhone 13']);
  // koden slutade gälla när lösenordet valdes: nu loggar föräldern in med mobilnummer och lösenord
  await f.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await f.fill('#anv', TEL); await f.fill('#losen', 'hemligt1'); await f.click('form[data-form=login] button[type=submit]');
  await f.waitForURL(/#\/(start\/1)?$/, { timeout: 10000 }).catch(() => {});
  koll('förälder loggar in med mobilnummer och lösenord', /^\/(start\/1)?$/.test(url(f)), url(f));
  await f.goto(base + 'index.html#/mer'); await f.waitForTimeout(800);
  koll('förälder utan admin: ingen ⇄', await f.$eval('#vaxla', e => e.hidden));

  console.log(fel ? `\n${fel} FEL` : '\nALLT GRÖNT');
  console.log('sidfel:', errs.length ? errs : 'inga');
  await b.close();
  process.exit(fel || errs.length ? 1 : 0);
})().catch(e => { console.error('TESTFEL', e); process.exit(1); });
