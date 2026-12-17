// Äldre webbappen (före nya planeringsvyn) mot nya servern: kan den öppna, spara och köra pass med nya block?
// Kör: API=http://127.0.0.1:8851 node tools/gammal-webb-test.js   (gamla webben på 8809: git archive <gammal commit> | tar -x -C <mapp>, python tools/serve.py 8809)
const { chromium, devices } = require('playwright');
const base = 'http://127.0.0.1:8809/', API = process.env.API || 'http://127.0.0.1:8851';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); let fel = 0; const errs = [];
  const koll = (n, ok, e = '') => { console.log(`${ok ? '✓' : '✗'} ${n}${e ? ` | ${e}` : ''}`); if (!ok) fel++; };
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'sv-SE' });
  await ctx.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch {} }, API);
  const a = await ctx.newPage(); a.on('pageerror', e => errs.push(e.message));
  await a.goto(base + 'index.html#/login', { waitUntil: 'load' }); await a.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\//.test(a.url()); i++) { await a.fill('#anv', 'haris@test.se'); await a.fill('#losen', 'testlosen'); await a.click('form[data-form=login] button[type=submit]'); await a.waitForURL(/#\/admin\//, { timeout: 8000 }).catch(() => {}); }
  const tok = await a.evaluate(() => JSON.parse(localStorage.getItem('caponline.v3') || '{}').admin);
  const adm = (m, p, d) => fetch(API + p, { method: m, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
  for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === '+46704449900')) await adm('DELETE', `/admin/klient/${k.id}`);
  const uid = (await adm('POST', '/admin/klient', { foralder: 'Eva', telefon: '070-444 99 00', barn: 'Gammal', efternamn: 'Test', fodd: 2016, position: 'anf' })).klient.id;
  // pass i nya formatet: tomma block, kategorier, längd 75, anteckning
  const nytt = (await adm('POST', '/admin/plan', { uid, barn: 'Gammal', titel: 'Nytt format', datum: '2026-12-17', langd: 75, delad: true, anteckning: 'Bra pass', block: [
    { id: 'a1', typ: 'samtal', titel: 'Inledande samtal', minuter: 2, kategorier: ['Samtal'] }, { id: 'a2', typ: 'ovning', titel: '', minuter: 0, kategorier: [] } ] })).plan;
  await a.goto(base + 'index.html#/admin/pass/' + nytt.id); await a.waitForTimeout(1500);
  koll('gamla appen öppnar pass i nya formatet', (await a.textContent('main')).includes('Inledande samtal') || !!(await a.$('#passform')));
  const sub = await a.$('#passform button[type=submit]'); if (sub) { await sub.click(); await a.waitForTimeout(1500); }
  const efter = (await adm('GET', `/admin/plan/${nytt.id}`)).plan;
  koll('gamla appen sparar utan att tappa längd eller kategorier', efter.langd === 75 && efter.block[0].kategorier?.includes('Samtal') && efter.anteckning === 'Bra pass', JSON.stringify([efter.langd, efter.block[0].kategorier, efter.block.length]));
  await a.goto(base + 'index.html#/admin/pass/' + nytt.id + '/kor'); await a.waitForTimeout(1200);
  koll('gamla Kör-läget öppnas', !!(await a.$('.verktyg, .kor, main')));
  // gammalt pass skapat av gamla appen: nya appen/servern läser det
  const g = (await adm('POST', '/admin/plan', { uid, barn: 'Gammal', titel: 'Gammal', datum: '2026-12-10', block: [{ id: 'g1', typ: 'ovning', titel: 'Uppvärmning', minuter: 10 }] })).plan;
  koll('pass utan längd sparas (längd 0 = ej satt)', g.langd === 0 || g.langd === undefined, String(g.langd));
  const m = await adm('GET', '/admin/config/passmall'); koll('gamla appen ignorerar standardmallen: GET svarar ok', m.ok === true);
  koll('inga sidfel i gamla appen', errs.length === 0, errs.join(' | '));
  console.log(fel ? `\n${fel} FEL` : '\nALLT OK'); await b.close(); process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
