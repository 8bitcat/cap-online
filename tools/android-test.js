// Haris 2026-11-30: meddelandet till alla ledde ingenstans, notiser till Android, notis när en ny kund loggar in, och
// kortet «körda innan appen + i appen» (Kiandro). Tar också bilderna a1–a4 till guiden «Android: CAP på hemskärmen»
// (UT=<mapp>). Chromes meny och frågor ritas ovanpå CAP, eftersom Chrome självt inte går att ta skärmbild av.
// Testfamilj Sara och Alva Lind, inga riktiga kunder.
// Kör lokalt: wrangler dev för cap-api (TEST_LAGE:1, PUSH_BASE:http://127.0.0.1:8799), serve.py 8808 och cap-push med
// wrangler dev --local --port 8798 (server/cap-push/.dev.vars med ADMIN_HEMLIG=testhemlig och VAPID_JWK). Den sista
// delen skickar en riktig webbnotis via Googles pushtjänst till Chrome, så den kräver nätet.
const { chromium, devices } = require('playwright');
const http = require('http');
const path = require('path');
const UT = process.env.UT || __dirname;
const base = 'http://127.0.0.1:8808/';
const API = 'http://127.0.0.1:8787', PUSH = 'http://127.0.0.1:8798';
const TEL = '070-444 55 75', TELN = '+46704445575';
const j = (m, p, d, t, bas = API) => fetch(bas + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: d ? JSON.stringify(d) : undefined }).then(r => r.json());
let fel = 0;
const koll = (namn, ok, info = '') => { if (!ok) fel++; console.log(`${ok ? '✓' : '✗'} ${namn}${info ? ` | ${info}` : ''}`); };
const pushLogg = [];
const mock = http.createServer((req, res) => {
  let body = ''; req.on('data', c => { body += c; });
  req.on('end', () => { if (req.method === 'POST') { try { pushLogg.push({ vag: req.url, ...JSON.parse(body) }); } catch { /* ok */ } } res.setHeader('content-type', 'application/json'); res.end('{"ok":true,"skickade":1}'); });
});
const vanta = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = f(); if (x) return x; await new Promise(r => setTimeout(r, 150)); } return null; };

// Chromes adressfält, meny och frågor, ritade ovanpå sidan (bara för guidebilderna)
const CHROME_CSS = `
.x-bar{position:fixed;top:0;left:0;right:0;height:56px;background:#fff;display:flex;align-items:center;gap:10px;padding:0 10px;z-index:99990;box-shadow:0 1px 0 #ddd;font:15px Roboto,system-ui,sans-serif;color:#202124}
.x-url{flex:1;background:#f1f3f4;border-radius:22px;height:38px;display:flex;align-items:center;padding:0 14px;gap:8px;color:#202124}
.x-url i{font-style:normal;color:#5f6368}
.x-tab{width:22px;height:22px;border:2px solid #202124;border-radius:5px;display:grid;place-items:center;font-size:12px;font-weight:600}
.x-prick{font-size:24px;line-height:1;padding:4px 6px;border-radius:50%}
.x-meny{position:fixed;top:6px;right:6px;width:250px;background:#fff;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.35);z-index:99995;font:15px Roboto,system-ui,sans-serif;color:#202124;padding:6px 0}
.x-meny .ik{display:flex;justify-content:space-around;padding:8px 4px 10px;border-bottom:1px solid #e8eaed;font-size:19px;color:#5f6368}
.x-meny div.r{padding:12px 18px}
.x-dim{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99993}
.x-dialog{position:fixed;left:22px;right:22px;top:50%;transform:translateY(-50%);background:#fff;border-radius:26px;padding:22px;z-index:99996;font:15px Roboto,system-ui,sans-serif;color:#202124}
.x-dialog h4{margin:0 0 16px;font:500 21px Roboto,system-ui,sans-serif}
.x-app{display:flex;gap:14px;align-items:center;margin-bottom:22px}
.x-app img{width:48px;height:48px;border-radius:50%}
.x-app small{display:block;color:#5f6368}
.x-knappar{display:flex;justify-content:flex-end;gap:8px}
.x-knappar span{padding:10px 16px;border-radius:20px;color:#0b57d0;font-weight:500}
.x-knappar span.fylld{background:#0b57d0;color:#fff}
.x-fraga{text-align:center}
.x-fraga .klocka{font-size:26px;color:#0b57d0;margin-bottom:8px}
.x-fraga .rad{display:block;margin-top:10px;padding:12px;border-radius:22px;background:#d3e3fd;color:#041e49;font-weight:500}
.x-ram{outline:4px solid #ffd166 !important;outline-offset:3px;border-radius:12px}
#toast{display:none!important}`;
const BAR = '<div class="x-bar"><span style="font-size:20px">⌂</span><div class="x-url"><i>ⓘ</i>app.completeathletic.se</div><span class="x-tab">1</span><span class="x-prick" id="x-prick">⋮</span></div>';
const MENY = `<div class="x-meny"><div class="ik"><span>→</span><span>☆</span><span>⤓</span><span>ⓘ</span><span>⟳</span></div>
  ${['Ny flik', 'Ny inkognitoflik', 'Historik', 'Nedladdningar', 'Bokmärken', 'Senaste flikarna', 'Dela…', 'Hitta på sidan', 'Översätt…'].map(t => `<div class="r">${t}</div>`).join('')}
  <div class="r x-ram" style="background:#e8f0fe;font-weight:500">Lägg till på startskärmen</div><div class="r">Webbplats för datorer</div><div class="r">Inställningar</div></div>`;
const DIALOG = `<div class="x-dim"></div><div class="x-dialog"><h4>Installera app</h4><div class="x-app"><img src="assets/icon-192.png" alt=""><div><b>CAP</b><small>app.completeathletic.se</small></div></div>
  <div class="x-knappar"><span>Avbryt</span><span class="fylld x-ram">Installera</span></div></div>`;
const FRAGA = `<div class="x-dim"></div><div class="x-dialog x-fraga"><div class="klocka">🔔</div><h4 style="font-size:19px">Vill du tillåta att <b>CAP</b> skickar aviseringar till dig?</h4>
  <span class="rad x-ram">Tillåt</span><span class="rad" style="background:none;color:#0b57d0">Tillåt inte</span></div>`;

(async () => {
  await new Promise(r => mock.listen(8799, '127.0.0.1', r));
  const b = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  const tok = (await j('POST', '/auth/login', { anvandare: 'haris@test.se', losen: 'testlosen' })).admin;
  const adm = (m, p, d) => j(m, p, d, tok);
  await adm('PUT', '/admin/notiser', {});
  const stada = async () => { for (const k of (await adm('GET', '/admin/klienter')).klienter.filter(x => x.telefon === TELN)) await adm('DELETE', `/admin/klient/${k.id}`); };
  await stada();

  // ---- notis till Haris när en ny kund loggar in första gången ----
  const ny = await adm('POST', '/admin/klient', { foralder: 'Sara', telefon: TEL, barn: 'Alva', efternamn: 'Lind', fodd: 2016, position: 'mitt' });
  pushLogg.length = 0;
  const inl = await j('POST', '/auth/kod', { kod: ny.kod });
  const nyKund = await vanta(() => pushLogg.find(x => x.vag === '/skicka' && x.title === 'Ny kund i appen'));
  koll('Haris får «Ny kund i appen» första gången', !!nyKund && nyKund.admin === true && /Alva Lind/.test(nyKund.text) && nyKund.hash === `/admin/klient/${ny.klient?.id || ny.id}`, nyKund ? `${nyKund.text} → ${nyKund.hash}` : 'ingen notis');
  await j('POST', '/auth/pin', { losen: 'hemligt1' }, inl.token);
  pushLogg.length = 0;
  await j('POST', '/auth/login', { anvandare: TEL, losen: 'hemligt1' });
  await new Promise(r => setTimeout(r, 1200));
  koll('ingen ny notis andra gången', !pushLogg.some(x => x.title === 'Ny kund i appen'));

  // ---- meddelande till alla ----
  pushLogg.length = 0;
  const TEXT = 'Ingen träning på lördag, planen är frusen. Vi ses på söndag!';
  const med = await adm('POST', '/admin/notis', { title: 'CAP', text: TEXT });
  const ut = await vanta(() => pushLogg.find(x => x.vag === '/skicka' && x.text === TEXT));
  koll('meddelandet går till föräldrarna och leder till meddelandet', med.ok && !!ut && ut.hash === `/notis/${med.meddelande?.id}` && ut.foraldrar === true && !ut.admin, JSON.stringify(ut && { hash: ut.hash, foraldrar: ut.foraldrar }));
  const mina = await j('GET', '/mina', null, inl.token);
  koll('meddelandet syns bland familjens notiser', (mina.klient?.notiser || []).some(n => n.typ === 'meddelande' && n.text === TEXT));
  koll('tom text nekas', (await adm('POST', '/admin/notis', { title: 'CAP', text: '' })).ok === false);

  // ---- kortet «körda innan appen» (Kiandro) ----
  const kid = ny.klient?.id || ny.id;
  const u = await adm('PUT', `/admin/klient/${kid}/utanfor`, { antal: 10, tidigare: 6 });
  koll('passen betalda utanför appen sparas', u.ok, u.fel || '');

  // ---- föräldern på en Android-telefon ----
  const enhet = { ...devices['Pixel 7'], viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, locale: 'sv-SE' };
  const fc = await b.newContext(enhet);
  await fc.addInitScript(([api, ses]) => {
    try { localStorage.setItem('cap_api', api); const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); d.session = ses; d.notiser = { intro: true, introVer: '1.4', fragat: true }; d.profile = { name: 'Alva', efternamn: 'Lind', fodd: '2016', age: '10', position: 'mitt', foot: 'Höger', experience: 'Spelat 1–2 år', drom: '', difficulties: [], freq: '2', mer: false }; localStorage.setItem('caponline.v3', JSON.stringify(d)); } catch { /* ok */ }
  }, [API, { token: inl.token, user: inl.user, t: Date.now(), nyttLosen: false }]);
  const f = await fc.newPage(); f.on('pageerror', e => errs.push(e.message));
  const rita = html => f.evaluate(([css, h]) => {
    document.querySelectorAll('.x-lager').forEach(e => e.remove());
    if (!document.getElementById('x-css')) { const s = document.createElement('style'); s.id = 'x-css'; s.textContent = css; document.head.append(s); }
    const d = document.createElement('div'); d.className = 'x-lager'; d.innerHTML = h; document.body.append(d);
  }, [CHROME_CSS, html]);
  const bild = async namn => { await f.waitForTimeout(500); await f.screenshot({ path: path.join(UT, namn), type: 'jpeg', quality: 82 }); };

  await f.goto(base + 'index.html#/', { waitUntil: 'networkidle' }); await f.waitForTimeout(1200);
  await rita(BAR); await f.evaluate(() => document.getElementById('x-prick').classList.add('x-ram')); await bild('a1-chrome.jpg');
  await rita(BAR + MENY); await bild('a2-meny.jpg');
  await rita(BAR + DIALOG); await bild('a3-installera.jpg');

  await f.goto(base + 'index.html#/notiser', { waitUntil: 'networkidle' }); await f.waitForTimeout(1200);
  const sida = await f.textContent('main');
  koll('Notiser visar Haris meddelande med hela texten', sida.includes(TEXT) && sida.includes('Till alla från Haris'));
  const pa = await f.$('input[data-action=notis-push]');
  koll('Notiser från Haris går att slå på i webbläsaren', !!pa && !(await pa.isDisabled()));
  koll('påminnelserna (bara iPhone) visas inte i webbläsaren', !(await f.$('input[data-action=notis-paminn]')));
  await f.evaluate(() => { const l = document.querySelector('input[data-action=notis-push]')?.closest('label'); l?.classList.add('x-ram'); l?.scrollIntoView({ block: 'center' }); });
  await rita(FRAGA); await bild('a4-notiser.jpg');
  await f.evaluate(() => document.querySelectorAll('.x-lager').forEach(e => e.remove()));

  // ---- en riktig webbnotis: Chrome prenumererar, cap-push krypterar och skickar via Googles pushtjänst ----
  // (Playwrights vanliga fönster är inkognito, där Chrome saknar push, så här används en riktig profil)
  const pc = await chromium.launchPersistentContext(require('fs').mkdtempSync(require('os').tmpdir() + '/cap-push-'), { channel: 'chrome', headless: true, ...enhet });
  await pc.addInitScript(([api, ses]) => {
    try { localStorage.setItem('cap_api', api); const d = JSON.parse(localStorage.getItem('caponline.v3') || '{}'); d.session = ses; d.notiser = { intro: true, introVer: '1.4', fragat: true }; d.profile = { name: 'Alva', freq: '2' }; localStorage.setItem('caponline.v3', JSON.stringify(d)); } catch { /* ok */ }
  }, [API, { token: inl.token, user: inl.user, t: Date.now(), nyttLosen: false }]);
  await pc.grantPermissions(['notifications'], { origin: base.replace(/\/$/, '') });
  const w = pc.pages()[0] || await pc.newPage(); w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (/webbnotiser/.test(m.text())) console.log('  sidan:', m.text()); });
  await w.goto(base + 'index.html#/notiser', { waitUntil: 'networkidle' }); await w.waitForSelector('input[data-action=notis-push]', { timeout: 15000 });
  await w.evaluate(() => { window.__push = []; navigator.serviceWorker.addEventListener('message', e => window.__push.push(e.data)); });
  pushLogg.length = 0;
  await w.click('input[data-action=notis-push]');
  const reg = await vanta(() => pushLogg.find(x => x.vag === '/registrera' && x.webb), 60000); // första prenumerationen i en ny profil tar en stund
  koll('telefonen registreras med webbprenumerationen och kontot', !!reg && !!reg.kid && /^https:\/\//.test(reg.webb?.endpoint || '') && /^[0-9a-f]{64}$/.test(reg.token), reg ? new URL(reg.webb.endpoint).hostname : JSON.stringify(pushLogg.slice(-2)));
  if (reg) {
    const r1 = await j('POST', '/registrera', { hemlig: 'testhemlig', token: reg.token, webb: reg.webb, kid: 'androidtest' }, null, PUSH);
    koll('cap-push tar emot prenumerationen', r1.ok, r1.fel || '');
    koll('cap-push nekar en prenumeration som inte stämmer', (await j('POST', '/registrera', { token: '0'.repeat(64), webb: reg.webb }, null, PUSH)).ok === false);
    const r2 = await j('POST', '/skicka', { hemlig: 'testhemlig', title: 'CAP', text: 'Testnotis till Android 👋', hash: '/notiser', till: ['androidtest'], vanta: true }, null, PUSH);
    koll('Googles pushtjänst tar emot den krypterade notisen', r2.ok && r2.skickade === 1 && r2.svar?.[0]?.status === 200, JSON.stringify(r2.svar));
    const fick = await w.waitForFunction(() => window.__push.find(x => x.typ === 'push'), null, { timeout: 60000 }).then(h => h.jsonValue()).catch(() => null);
    if (!fick) console.log('  FELSÖK:', JSON.stringify(await w.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); const n = r ? await r.getNotifications() : []; return { vis: document.visibilityState, aktiv: r?.active?.scriptURL, state: r?.active?.state, kontroll: !!navigator.serviceWorker.controller, visade: n.map(x => x.body), push: window.__push }; })));
    koll('Chrome dekrypterar notisen och sidan får den', !!fick && fick.body === 'Testnotis till Android 👋' && fick.hash === '/notiser', JSON.stringify(fick));
    const st = await fetch(PUSH + '/').then(r => r.json());
    koll('cap-push räknar webbläsaren', st.webb >= 1, JSON.stringify(st));
    await j('POST', '/avregistrera', { token: reg.token }, null, PUSH);
  }
  await pc.close();

  // ---- Haris: kortet och guiden ----
  const hc = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, locale: 'sv-SE' });
  await hc.addInitScript(api => { try { localStorage.setItem('cap_api', api); } catch { /* ok */ } }, API);
  const h = await hc.newPage(); h.on('pageerror', e => errs.push(e.message));
  await h.goto(base + 'index.html#/login', { waitUntil: 'networkidle' });
  await h.click('#anv-lage');
  for (let i = 0; i < 4 && !/admin\/(idag|klienter)/.test(h.url()); i++) { await h.fill('#anv', 'haris@test.se'); await h.fill('#losen', 'testlosen'); await h.click('form[data-form=login] button[type=submit]'); await h.waitForURL(/#\/admin\/(idag|klienter)/, { timeout: 8000 }).catch(() => {}); }
  await h.goto(base + `index.html#/admin/klient/${kid}`, { waitUntil: 'networkidle' }); await h.waitForSelector('#pass', { timeout: 15000 }); await h.waitForTimeout(500);
  const pass = await h.textContent('#pass');
  koll('kortet säger «6 körda innan appen»', /6 körda innan appen/.test(pass) && /Körda innan appen/.test(pass), pass.replace(/\s+/g, ' ').slice(0, 160));
  await h.close();

  // ---- guiden: öppen utan inloggning, fyra steg med bilder ----
  const gc = await b.newContext({ ...enhet });
  const g = await gc.newPage(); g.on('pageerror', e => errs.push(e.message));
  await g.goto(base + 'index.html#/guide/android', { waitUntil: 'networkidle' }); await g.waitForTimeout(600);
  koll('guiden öppnas utan inloggning', /#\/guide\/android$/.test(g.url()) && /Android: CAP på hemskärmen/.test(await g.textContent('main')), g.url());
  await g.evaluate(async () => { for (const i of document.querySelectorAll('.guide-steg img')) { i.loading = 'eager'; i.scrollIntoView(); await new Promise(r => setTimeout(r, 150)); } }); await g.waitForTimeout(800);
  const gl = await g.$$eval('.guide-steg img', l => l.map(i => `${i.getAttribute('src').split('/').pop()}:${i.naturalWidth > 0 ? 'ok' : 'SAKNAS'}`));
  koll('guiden: fyra steg med bilder', gl.length === 4 && gl.every(x => x.endsWith(':ok')), gl.join(' '));
  await g.goto(base + 'index.html#/guide/staende', { waitUntil: 'networkidle' }); await g.waitForURL(/#\/login/, { timeout: 5000 }).catch(() => {});
  koll('de andra guiderna kräver inloggning', /#\/login/.test(g.url()), g.url());

  await stada();
  koll('inga sidfel', !errs.length, errs.join(' | '));
  await b.close(); mock.close();
  console.log(fel ? `${fel} FEL` : 'ALLT GRÖNT');
  process.exit(fel ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
