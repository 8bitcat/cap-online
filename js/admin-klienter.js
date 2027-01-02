// Admin → Klienter (Carl 2026-10-23): kundregistret. Haris lägger in en ny kund med mobilnummer och skickar
// länken som sms, bokar tider åt befintliga kunder, höjer och sänker nivån, planerar pass för personen och ser
// bedömningarna över tid som diagram. Samma sida på datorn och i appen.
import { api } from './api.js?v=8716f6d';
import { lugnt } from './lugnt.js?v=8716f6d';
import { BLOCK } from './block.js?v=8716f6d';
import { diagram, sammanfattning } from './diagram.js?v=8716f6d';
import { betalStatus, kr } from './swish.js?v=8716f6d';
import { vantande, lokalUrl, laddaUppVantande, taBortLokal, r2Pa, sattR2 } from './media.js?v=8716f6d';
import { saldoHistorik } from './saldo.js?v=8716f6d';
import { passMappar, mappKort, mappInnehall, standardRad, mappSpela, blockTid } from './passmappar.js?v=8716f6d';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, el = document) => el.querySelector(sel);
const DAG = ['', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];
const DAGL = ['', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const POS = { mv: 'Målvakt', back: 'Back', mitt: 'Mittfältare', anf: 'Anfallare', okand: 'Vet inte än' };
const fmtSek = s => `${Number(s).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
const fmtIso = iso => { const [, m, d] = String(iso || '').split('-'); return m ? `${+d} ${MAN[+m - 1]}` : ''; };
const idag = () => new Date().toISOString().slice(0, 10);

// +46701234567 → 070-123 45 67
export function visaTel(t) {
  if (!t) return '';
  let s = String(t);
  if (s.startsWith('+46')) s = '0' + s.slice(3);
  const m = /^(0\d{2})(\d{3})(\d{2})(\d{2})$/.exec(s) || /^(0\d{2,3})(\d{2,3})(\d{2})(\d{2})$/.exec(s);
  return m ? `${m[1]}-${m[2]} ${m[3]} ${m[4]}` : s;
}
export const smsLank = (tel, text) => `sms:${tel}?&body=${encodeURIComponent(text)}`;

let st = { klienter: [], laddat: false, sms: false, sok: '', vald: null, nyLank: null, veckor: null, nu: null, veckaVald: null, bedForm: false, lokala: [], upp: null };
let ui = null, C = null;
export function klienterInit(deps) { ui = deps; C = deps.content; }
export const klienterNu = () => st.klienter;
export const klienterLaddade = () => st.laddat;
const nivaNamn = n => C?.game?.levels?.find(l => l.n === n)?.name || `Nivå ${n}`;
const alder = fodd => fodd ? `${new Date().getFullYear() - fodd} år` : '';
const helt = k => [k.barn, k.efternamn].filter(Boolean).join(' ');
const traff = (k, q) => !q || [k.barn, k.efternamn, helt(k), k.foralder, k.telefon, visaTel(k.telefon), k.lag, k.email].some(x => (x || '').toLowerCase().includes(q));
// tidsstämplarna sparas i UTC; visa svensk tid
const fmtTid = iso => { const d = new Date(iso || ''); return isNaN(d) ? '' : `${d.getDate()} ${MAN[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const SMS_TYP = { hamta: 'Hämta appen', lank: 'Inloggningslänk', kod: 'Inloggningskod', test: 'Test' };
const SMS_ST = { levererat: '<span style="color:var(--ok)">levererat ✓</span>', skickat: 'skickat', skickas: 'skickas…', misslyckat: '<span style="color:var(--danger)">gick inte fram</span>' };

// Ritar om klientsidan utan att hoppa upp (Haris står ofta mitt på sidan när han bockar av)
function ritaKvar() { const y = window.scrollY; ui.route(); window.scrollTo(0, y); }

export async function klienterLadda(tvinga = false) {
  if (st.laddat && !tvinga) return;
  const r = await api.admin.get('/admin/klienter');
  if (r.ok) { st.klienter = r.klienter; st.sms = !!r.sms; sattR2(!!r.r2); st.laddat = true; st.hamtat = Date.now(); smsRakna(r); }
}
// bakgrund: hämtningen kastas om Haris hann ändra något under tiden (annars skrev den gamla kopian över ändringen)
async function klientLadda(id, { bakgrund = false } = {}) {
  const start = Date.now();
  const r = await api.admin.get(`/admin/klient/${id}`);
  if (bakgrund && (st.andrad || 0) >= start) return;
  if (r.ok) { st.vald = { id, ...r, hamtat: Date.now() }; st.sms = !!r.sms; sattR2(!!r.r2); st.lokala = await vantande(id); smsRakna(r); }
  else st.vald = { id, saknas: true };
}
// klientsidan hämtas om i bakgrunden när kopian är gammal: föräldern kan ha fyllt i barnets namn, sms kan ha levererats
function friska(id) {
  if (st.vald?.id !== id || st.vald.saknas || Date.now() - (st.vald.hamtat || 0) < 8000 || st.friskar) return;
  st.friskar = true;
  klientLadda(id, { bakgrund: true }).finally(() => { st.friskar = false; if (location.hash.replace(/^#/, '') === `/admin/klient/${id}`) ui.route(); });
}
// samma som tiderUppdatera: listan och kundsidan som Haris har framme
export async function klienterUppdatera() {
  const h = location.hash.replace(/^#/, ''), rita = () => { st.ritaOm = true; if (lugnt()) { st.ritaOm = false; const y = window.scrollY; ui.route(); window.scrollTo(0, y); } };
  if (h === '/admin/klienter' && st.laddat) { const fore = JSON.stringify(st.klienter); await klienterLadda(true); if ((st.ritaOm || JSON.stringify(st.klienter) !== fore) && location.hash === '#/admin/klienter') rita(); }
  const m = /^\/admin\/klient\/([a-z0-9]+)$/.exec(h);
  if (m && st.vald?.id === m[1] && !st.friskar) {
    const utan = v => JSON.stringify({ ...v, hamtat: 0, lokala: 0 });
    const fore = utan(st.vald); st.friskar = true;
    try { await klientLadda(m[1], { bakgrund: true }); } finally { st.friskar = false; }
    if ((st.ritaOm || utan(st.vald) !== fore) && location.hash === `#/admin/klient/${m[1]}`) rita();
  }
}
function smsRakna(r) { if (r && r.smsTak !== undefined) { st.smsIdag = r.smsIdag; st.smsTak = r.smsTak; st.smsFran = r.smsFran; } }
export function klientGlom() { st.vald = null; st.laddat = false; }

export function klienterView(id, lage) {
  // klientsidan som redan är hämtad visas direkt; listan hämtas om i bakgrunden (annars blinkade "Hämtar…" efter varje bockning)
  if (!st.laddat && !(id && st.vald?.id === id)) { klienterLadda().then(ui.kvar()); return `<section class="panel"><p class="muted" style="margin:0">Hämtar klienterna…</p></section>`; }
  if (!st.laddat) klienterLadda();
  if (id === 'ny') return kundForm(null);
  if (id) {
    if (st.vald?.id !== id) { st.mapp = null; klientLadda(id).then(ui.kvar()); return `<section class="panel"><p class="muted" style="margin:0">Hämtar klienten…</p></section>`; }
    if (st.vald.saknas) return `<section><a class="back" href="#/admin/klienter">‹ Klienter</a><p class="muted">Klienten hittades inte.</p></section>`;
    if (lage === 'redigera') return kundForm(st.vald.klient);
    if (lage === 'boka') return bokaVy();
    friska(id);
    return klientSida();
  }
  // listan hämtas om i bakgrunden om den är gammal (flaggor, nästa tid, senaste bedömning ändras från annat håll)
  if (Date.now() - (st.hamtat || 0) > 10000) klienterLadda(true).then(() => { if (location.hash.replace(/^#/, '') === '/admin/klienter') ui.route(); });
  return lista();
}

/* ---------- lista ---------- */

function lista() {
  const q = st.sok.trim().toLowerCase();
  const tr = st.klienter.filter(k => traff(k, q));
  const flagg = st.klienter.filter(k => k.vilLank).length;
  return `
  <section>
    <div class="section-head"><h2>Klienter <span class="muted small">${st.klienter.length}</span></h2><a class="btn" href="#/admin/klient/ny">+ Ny kund</a></div>
    <p class="small muted">Varje spelare med förälder och mobilnummer. Tryck på en klient för att boka, planera pass, sätta nivå och se bedömningarna.</p>
    ${flagg ? `<div class="note warn small">${flagg === 1 ? 'En förälder' : flagg + ' föräldrar'} har tryckt "Glömt koden" och väntar på en ny länk. Markerat med ⚠ nedan.</div>` : ''}
    <input type="search" id="klientsok" placeholder="Sök barn, förälder, lag eller nummer" value="${esc(st.sok)}" autocomplete="off">
    ${st.sms ? `<p class="small muted" style="margin:8px 0 0">📤 Sms i dag: <b>${st.smsIdag || 0}</b> av ${st.smsTak || 25} · avsändare ${esc(st.smsFran || 'CapSwe')}</p>` : ''}
    ${tr.length ? `<div class="klient-lista">${tr.map(kort).join('')}</div>` : `<p class="muted" style="margin-top:14px">${st.klienter.length ? 'Ingen träff.' : 'Inga klienter än. Lägg in den första med Ny kund.'}</p>`}
  </section>`;
}
function kort(k) {
  const n = k.nastaTid;
  // syskon: inloggning, pott och paket är familjens (huvudklientens)
  const h = k.huvud ? st.klienter.find(x => x.id === k.huvud) : null, f = h || k;
  return `<a class="klient-card ${k.vilLank ? 'flagg' : ''}" href="#/admin/klient/${k.id}">
    <span class="kc-niva" title="Nivå ${k.niva}">${k.niva}</span>
    <span class="kc-body">
      <b>${esc(helt(k) || '(namn saknas)')}${k.fodd ? ` <span class="muted small">${esc(alder(k.fodd))}</span>` : ''}</b>
      <span class="small muted">${esc(k.foralder || '')}${k.foralder ? ' · ' : ''}${esc(visaTel(k.telefon))} · ${esc(POS[k.position] || '')}${k.lag ? ` · ${esc(k.lag)}` : ''}${k.syskonTill ? ` · syskon till ${esc(k.syskonTill)}` : k.syskonNamn?.length ? ` · syskon ${esc(k.syskonNamn.join(', '))}` : ''}</span>
      <span class="small kc-rad">${n ? `📅 ${DAG[n.dag]} ${fmtIso(n.datum)} ${esc(n.start)}` : '📅 Ingen tid bokad'}${f.pottSaldo != null ? ` · 💰 ${esc(kr(f.pottSaldo))} (${f.pottPass} pass)` : ''}${f.passKvar != null ? ` · ${f.passKvar > 0 ? `🎟 ${f.passKvar} pass kvar` : `<span style="color:var(--warn)">🎟 ${f.passKvar < 0 ? `${-f.passKvar} pass att fylla på` : 'inga pass kvar'}</span>`}` : ''}${f.paketKvar ? ` · 🎟 ${f.paketKvar} pass kvar` : ''}${f.paketObetalda ? ' · <span style="color:var(--warn)">paket obetalt</span>' : ''}${k.senasteBed ? ` · 📊 ${esc(k.senasteBed.namn)} ${fmtSek(k.senasteBed.medel)}` : ''}${k.antalPass ? ` · ${k.antalPass} pass` : ''}</span>
    </span>
    <span class="kc-flagg">${f.vilLank ? '⚠ Ny länk' : f.inloggad?.app ? '<span style="color:var(--ok)">I appen ✓</span>' : !f.senast ? '<span class="muted">Ej inloggad än</span>' : '<span class="muted">Inte i appen än</span>'}${k.syskonTill ? `<br><span class="muted small">via ${esc(k.syskonTill)}</span>` : ''}</span>
  </a>`;
}

/* ---------- ny kund / redigera ---------- */

function kundForm(k) {
  const ny = !k;
  k = k || { barn: '', efternamn: '', fodd: '', position: 'okand', lag: '', foralder: '', telefon: '', email: '', niva: 1, anteckning: '', status: 'ny' };
  const ar = new Date().getFullYear();
  const tel = `<div class="field"><label for="ktel">Mobilnummer (förälderns eller spelarens)</label><input type="tel" id="ktel" name="telefon" value="${esc(ny ? '' : visaTel(k.telefon))}" required placeholder="070-123 45 67" autocomplete="tel"><span class="hint">Det enda som behövs. Används för inloggningen och för sms med länken.</span></div>`;
  const resten = `
      <h3>Spelaren</h3>
      <div class="auto-rad" style="display:flex;gap:12px;flex-wrap:wrap">
        <div class="field" style="flex:1;min-width:140px"><label for="kbarn">Barnets förnamn</label><input type="text" id="kbarn" name="barn" value="${esc(k.barn)}" placeholder="Föräldern kan fylla i"></div>
        <div class="field" style="flex:1;min-width:140px"><label for="kefter">Efternamn</label><input type="text" id="kefter" name="efternamn" value="${esc(k.efternamn || '')}" placeholder="T.ex. Andersson"></div>
      </div>
      <div class="auto-rad" style="display:flex;gap:12px;flex-wrap:wrap">
        <label class="field" style="flex:1;min-width:120px">Född år <select name="fodd"><option value="">–</option>${Array.from({ length: 66 }, (_, i) => ar - 5 - i).map(y => `<option value="${y}" ${String(k.fodd) === String(y) ? 'selected' : ''}>${y} (${ar - y} år)</option>`).join('')}</select></label>
        <label class="field" style="flex:1;min-width:140px">Position <select name="position">${Object.entries(POS).map(([v, t]) => `<option value="${v}" ${k.position === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
      <div class="field"><label for="klag">Lag/förening</label><input type="text" id="klag" name="lag" value="${esc(k.lag || '')}" placeholder="T.ex. KBK F2017"></div>
      <div class="field"><label for="kniva">Nivå</label><select id="kniva" name="niva">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${k.niva === n ? 'selected' : ''}>Nivå ${n} · ${esc(nivaNamn(n))}</option>`).join('')}</select></div>
      <h3 style="margin-top:18px">Föräldern</h3>
      <div class="field"><label for="kforalder">Förälderns namn</label><input type="text" id="kforalder" name="foralder" value="${esc(k.foralder)}" placeholder="T.ex. Anna"></div>
      ${ny ? '' : tel}
      <div class="field"><label for="kemail">E-post</label><input type="email" id="kemail" name="email" value="${esc(k.email || '')}" placeholder="namn@exempel.se"></div>
      <div class="field"><label for="kant">Anteckning</label><textarea id="kant" name="anteckning" placeholder="Styrkor, vad ni jobbar på, annat att komma ihåg…">${esc(k.anteckning || '')}</textarea></div>
      ${ny ? '' : `<div class="field"><label for="kstatus">Status</label><select id="kstatus" name="status">${[['ny', 'Ny'], ['aktiv', 'Aktiv'], ['paus', 'Paus']].map(([v, t]) => `<option value="${v}" ${k.status === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`}`;
  return `
  <section>
    <a class="back" href="#${ny ? '/admin/klienter' : '/admin/klient/' + k.id}">‹ ${ny ? 'Klienter' : esc(k.barn)}</a>
    <h1>${ny ? 'Ny kund' : 'Ändra uppgifter'}</h1>
    ${ny ? `<p class="small muted">Skriv mobilnumret till föräldern eller spelaren. Det blir användarnamnet. Sedan skickar du ett sms med en kod. Personen loggar in, väljer ett eget lösenord och väljer sedan förälder eller spelare.</p>` : ''}
    <form data-form="${ny ? 'klient-ny' : 'klient-spara'}" class="panel">
      ${ny ? `${tel}
      ${st.sms ? `<label class="toggle"><input type="checkbox" name="skicka" checked><span><b>Skicka sms:et direkt</b><small>Från ${esc(st.smsFran || 'CapSwe')} till numret ovan. ${st.smsIdag || 0} av ${st.smsTak || 25} sms använda i dag.</small></span></label>` : ''}
      <details class="mer-om"><summary>Mer om spelaren och föräldern (valfritt)</summary>${resten}</details>` : resten}
      <div class="btn-row two" style="margin-top:12px"><button class="btn grad" type="submit">${ny ? 'Lägg till kunden' : 'Spara'}</button><a class="btn secondary" href="#${ny ? '/admin/klienter' : '/admin/klient/' + k.id}">Avbryt</a></div>
    </form>
  </section>`;
}

/* ---------- klientsidan ---------- */

// Får synas på sociala medier (Haris 2027-01-02)
function someRad(k) {
  const t = k.some === 'ja' ? '✅ <b>Får synas</b> på sociala medier' : k.some === 'nej' ? '⛔ <b>Får inte synas</b> på sociala medier' : '❔ Inte svarat om sociala medier';
  return `<p class="small" id="someRad" style="margin:8px 0 0">${t}${k.some && k.someTid ? ` · svarade ${esc(k.someTid.slice(0, 10))}` : ''}${k.some === 'ja' && k.someSjalvUnder18 ? '<br><span style="color:var(--warn)">Spelaren är under 18 och svarade själv. Stäm av med en förälder.</span>' : ''}</p>`;
}

function klientSida() {
  const d = st.vald, k = d.klient;
  // saldoläget: ett pass räknas som kört när passtiden har gått (då dras det, och kan markeras "blev inte av")
  const nuL = new Date().toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16);
  const gatt = b => d.saldoLage ? `${b.datum}T${b.slut}` <= nuL : b.datum < idag();
  const kommande = d.bokningar.filter(b => !gatt(b));
  const tidigare = d.bokningar.filter(gatt);
  const obetalda = tidigare.filter(b => !b.betald && !b.paket && !b.pott).reverse();
  const harPass = (d.paket || []).some(p => (p.ledigt ?? p.kvar) > 0);
  const pottOk = !!(d.pott && d.pott.pris && d.pott.ledigt >= d.pott.pris);
  // hur tiden betalas: paket, pott eller styckvis (Swish/kontant), och knapparna för att byta
  const satt = (b, s, t) => `<button type="button" class="film" data-action="klient-tidpaket" data-v="${b.v}" data-slot="${b.id}" data-satt="${s}">${t}</button>`;
  const knappar = b => k.huvud ? '' : b.paket ? `${satt(b, 'styck', 'Betala styckvis i stället')}${pottOk ? ` ${satt(b, 'pott', 'Ur potten i stället')}` : ''}`
    : b.pott ? satt(b, 'styck', 'Betala styckvis i stället')
    : `<button type="button" class="film" data-action="klient-betald" data-v="${b.v}" data-slot="${b.id}" ${b.betald ? '' : 'data-betald="1"'}>${b.betald ? 'Ångra betald' : 'Markera betald'}</button>${harPass && !b.betald ? ` ${satt(b, 'paket', 'Dra från paketet')}` : ''}${pottOk && !b.betald ? ` ${satt(b, 'pott', 'Dra från potten')}` : ''}`;
  const sl = !!d.saldoLage;
  // saldoläget: ingen betalning per tid, men ett kört pass kan markeras "blev inte av" så det inte dras
  const inteAvKnapp = b => `<button type="button" class="film" data-action="klient-inteav" data-v="${b.v}" data-slot="${b.id}" ${b.inteAv ? '' : 'data-inte="1"'}>${b.inteAv ? 'Ångra, blev av' : 'Blev inte av'}</button>`;
  const tidRad = (b, kan) => sl ? `<li class="row bokning"><span class="grow"><b>${DAGL[b.dag]} ${fmtIso(b.datum)}</b> · ${esc(b.start)}–${esc(b.slut)}${b.plats ? ` · ${esc(b.plats)}` : ''}<div class="small muted">v. ${Number(b.v.split('-W')[1])} · bokad av ${b.av === 'haris' ? 'Haris' : 'föräldern'}${b.barnIds?.length > 1 ? ` · ${esc(b.barn)} tillsammans` : ''}${b.inteAv ? ' · <span style="color:var(--warn)">blev inte av</span>' : ''}</div>
    ${kan ? '' : `<div class="betal-rad-admin">${inteAvKnapp(b)}</div>`}</span>${kan ? `<button class="film" data-action="klient-avboka" data-v="${b.v}" data-slot="${b.id}">Avboka</button>` : ''}</li>`
    : `<li class="row bokning"><span class="grow"><b>${DAGL[b.dag]} ${fmtIso(b.datum)}</b> · ${esc(b.start)}–${esc(b.slut)}${b.plats ? ` · ${esc(b.plats)}` : ''}<div class="small muted">v. ${Number(b.v.split('-W')[1])} · bokad av ${b.av === 'haris' ? 'Haris' : 'föräldern'}${b.barnIds?.length > 1 ? ` · ${esc(b.barn)} tillsammans` : ''}</div>
    <div class="betal-rad-admin">${betalStatus(b)} ${knappar(b)}</div></span>${kan ? `<button class="film" data-action="klient-avboka" data-v="${b.v}" data-slot="${b.id}">Avboka</button>` : ''}</li>`;
  return `
  <section>
    <a class="back" href="#/admin/klienter">‹ Klienter</a>
    <div class="eyebrow">Klient · nivå ${k.niva} ${esc(nivaNamn(k.niva))}${k.status === 'paus' ? ' · paus' : ''}</div>
    <h1 style="margin-bottom:4px">${esc(helt(k) || 'Barnets namn saknas')}</h1>${k.barn ? '' : `<p class="small muted" style="margin:0 0 6px">Föräldern fyller i barnets namn och födelseår första gången hen loggar in.</p>`}
    <p class="muted small" style="margin:0">${esc(POS[k.position] || '')}${k.fodd ? ` · ${alder(k.fodd)} (${k.fodd})` : ''}${k.lag ? ` · ${esc(k.lag)}` : ''}<br>
      ${k.roll === 'spelare' ? '<b>Spelare</b>, sköter sitt eget konto' : esc(k.foralder || 'Förälder')} · <a href="tel:${esc(k.telefon)}">${esc(visaTel(k.telefon))}</a>${k.email ? ` · <a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : ''}</p>
    ${someRad(d.huvud?.klient || k)}
    <div class="btn-row two" style="margin-top:14px">
      <a class="btn grad" href="#/admin/pass/ny/${k.id}">⚽ Planera nytt pass</a>
      <a class="btn secondary" href="#/admin/klient/${k.id}/boka">📅 Boka en tid</a>
    </div>
  </section>
  <div class="admin-grid">
  <div>
  ${k.huvud ? (d.huvud ? familjNot(d) + lankPanel({ ...d, ...d.huvud }) : '') : lankPanel(d)}
  ${foraldrarPanel(d)}
  ${syskonPanel(d)}
  <section class="panel">
    <div class="section-head"><h3>Nivå</h3><span class="small muted">${k.nivaHistorik?.length > 1 ? `ändrad ${k.nivaHistorik.length - 1} ${k.nivaHistorik.length === 2 ? 'gång' : 'gånger'}` : ''}</span></div>
    <div class="niva-stepper">
      <button class="btn secondary" data-action="klient-niva" data-d="-1" ${k.niva <= 1 ? 'disabled' : ''} aria-label="Sänk nivån">−</button>
      <div class="niva-tal"><b>${k.niva}</b><span>${esc(nivaNamn(k.niva))}</span></div>
      <button class="btn secondary" data-action="klient-niva" data-d="1" ${k.niva >= 5 ? 'disabled' : ''} aria-label="Höj nivån">+</button>
    </div>
    <div class="niva-skala">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= k.niva ? 'on' : ''}"></i>`).join('')}</div>
    ${k.nivaHistorik?.length > 1 ? `<p class="small muted" style="margin:10px 0 0">${k.nivaHistorik.slice(-3).reverse().map(h => `${esc(h.t.slice(0, 10))}: nivå ${h.niva}${h.kommentar ? ` (${esc(h.kommentar)})` : ''}`).join(' · ')}</p>` : ''}
  </section>
  ${sl ? saldoPanel(d) : `${pottPanel(d)}${paketPanel(d)}`}
  ${kopPanel(k.huvud ? d.huvud?.klient || k : k)}
  ${staendePanel(d)}
  <section>
    <div class="section-head"><h2>Tider</h2><a class="small" href="#/admin/klient/${k.id}/boka">Boka ›</a></div>
    ${kommande.length ? `<ul class="list">${kommande.map(b => tidRad(b, true)).join('')}</ul>` : '<p class="muted small">Ingen kommande tid. Boka en åt familjen, så ser de den i appen.</p>'}
    ${sl ? (tidigare.length ? `<h3 style="margin:14px 0 6px">Senaste passen</h3><ul class="list">${tidigare.slice(-4).reverse().map(b => tidRad(b, false)).join('')}</ul>` : '')
    : obetalda.length ? `<h3 style="margin:14px 0 6px">Inte betalda</h3><ul class="list">${obetalda.map(b => tidRad(b, false)).join('')}</ul>` : ''}
    ${sl ? '' : tidigare.length ? `<p class="small muted" style="margin-top:8px">${tidigare.length} tidigare ${tidigare.length === 1 ? 'tillfälle' : 'tillfällen'}, senast ${fmtIso(tidigare.at(-1).datum)}${tidigare.length - obetalda.length > 0 ? ` · ${tidigare.length - obetalda.length} betalda` : ''}.</p>` : ''}
  </section>
  <section>
    <div class="section-head"><h2>Pass</h2><a class="small" href="#/admin/pass/ny/${k.id}">+ Nytt ›</a></div>
    ${d.planer.length ? `<ul class="list">${d.planer.map(p => `<li class="row"><a class="grow" href="#/admin/pass/${p.id}"><b>${esc(p.titel)}</b><div class="small muted">${esc(p.datum)} · ${p.block.length} block · ${p.block.filter(b => b.klar).length} klara${p.delad ? ' · <span style="color:var(--brand)">delat</span>' : ' · inte delat'}</div></a><a class="film" href="#/admin/pass/${p.id}/kor">▶ Kör</a></li>`).join('')}</ul>` : '<p class="muted small">Inga pass än. Planera ett med samtal, moment, bedömningar och filmning.</p>'}
  </section>
  </div>
  <div>
  ${bedomningar(d)}
  ${mediaSektion(d)}
  <section class="panel">
    <form data-form="klient-ant">
      <div class="field" style="margin:0"><label for="kant2">Anteckning</label><textarea id="kant2" name="anteckning" placeholder="Styrkor, vad ni jobbar på, annat att komma ihåg…">${esc(k.anteckning || '')}</textarea></div>
      <button class="btn secondary" type="submit" style="margin-top:10px">Spara anteckningen</button>
    </form>
  </section>
  <p class="small" style="text-align:center"><a href="#/admin/klient/${k.id}/redigera">Ändra uppgifter</a> · <a data-action="klient-radera" data-id="${k.id}" href="#/admin/klient/${k.id}">Ta bort klienten</a></p>
  </div>
  </div>`;
}

// Syskon (Haris 2026-11-22: "en klient som lämnar sina tvillingar till mig"). Varje barn har en egen sida med nivå,
// bedömningar och filmer. Föräldern loggar in en gång och bokar tider där barnen tränar tillsammans, och pris, paket och
// pott ligger på det första barnets sida (huvudklienten).
function syskonPanel(d) {
  const k = d.klient, fam = d.familj || [], h = fam.find(x => x.huvud);
  const andra = fam.filter(x => x.id !== k.id);
  return `<section class="panel" id="syskon">
    <h3>Syskon</h3>
    ${k.huvud && h ? `<p class="small" style="margin:0 0 8px">${esc(k.barn || 'Barnet')} är syskon till <a href="#/admin/klient/${h.id}">${esc(h.barn || 'huvudklienten')}</a>. Inloggning, paket och pott är familjens och syns här och på <a href="#/admin/klient/${h.id}">${esc(h.barn || 'den')}s sida</a>. Priset sätts på ${esc(h.barn || 'den')}s sida.</p>` : ''}
    ${andra.length ? `<ul class="list small">${andra.map(x => `<li class="row"><a class="grow" href="#/admin/klient/${x.id}"><b>${esc([x.barn, x.efternamn].filter(Boolean).join(' '))}</b>${x.fodd ? ` <span class="muted">${esc(alder(x.fodd))}</span>` : ''}${x.huvud ? ' <span class="muted">· inloggning och betalning</span>' : ''}</a></li>`).join('')}</ul>` : `<p class="small muted" style="margin:0 0 8px">Har föräldern fler barn som tränar, till exempel tvillingar? Lägg till dem här. De loggar in med samma mobilnummer, och föräldern kryssar i vilka barn som kommer när hen bokar. Ett pass kostar samma pris oavsett hur många barn som kommer.</p>`}
    ${st.syskonForm ? `<form data-form="klient-syskon" class="rad-form" style="margin-top:8px">
      <div class="auto-rad" style="display:flex;gap:8px;flex-wrap:wrap">
        <div class="field" style="flex:1;min-width:120px;margin:0"><label for="sysbarn">Förnamn</label><input type="text" id="sysbarn" name="barn" required></div>
        <div class="field" style="flex:1;min-width:120px;margin:0"><label for="sysefter">Efternamn</label><input type="text" id="sysefter" name="efternamn" value="${esc(k.efternamn || '')}"></div>
        <label class="field" style="flex:1;min-width:110px;margin:0">Född år <select name="fodd"><option value="">–</option>${Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 5 - i).map(y => `<option value="${y}" ${String(k.fodd) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
      </div>
      <div class="btn-row two" style="margin-top:8px"><button class="btn grad" type="submit">Lägg till syskonet</button><button class="btn secondary" type="button" data-action="klient-syskon-form">Avbryt</button></div>
    </form>` : `<button class="btn secondary block" data-action="klient-syskon-form" style="margin-top:6px">+ Lägg till syskon</button>`}
  </section>`;
}

// Pass och pris på barnet (Carl 2026-10-28): saldot, ett eget pris per pass ("olika barn ska kunna ha deals"),
// pass betalda utanför appen (från början och använda), paketen och historiken som föräldern också ser.
const MAN_K = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const loggLista = rader => `<ul class="logg">${rader.map(r => `<li><span class="logg-dat">${esc(fmtTid(r.t))}</span><span class="logg-text">${esc(r.text)}</span>${r.antal ? `<span class="logg-antal ${r.antal > 0 ? 'plus' : 'minus'}">${r.antal > 0 ? '+' : '−'}${Math.abs(r.antal)}</span>` : '<span></span>'}</li>`).join('')}</ul>`;
// Saldo i pass (Haris 2026-12-09: "jag bara fyller på med pass och för varje gång en träning har tagit plats går ett
// pass bort"). Fyll på med +10/+20 (eller annat), eller ändra saldot till ett tal. Familjens saldo (huvudklienten).
function saldoPanel(d) {
  const sd = d.saldo; if (!sd) return '';
  const hist = saldoHistorik(sd);
  return `<section class="panel brand" id="saldo">
    <div class="section-head"><h3>Pass kvar</h3>${sd.bokade ? `<span class="small muted">${sd.bokade} bokade framåt</span>` : ''}</div>
    <div class="saldo-tal ${sd.kvar <= 0 ? 'saldo-slut' : ''}"><b>${sd.kvar}</b> ${sd.kvar === 1 || sd.kvar === -1 ? 'pass' : 'pass'}${sd.kvar < 0 ? ' (fler körda än påfyllda)' : ''}</div>
    <div class="saldo-knappar">
      <button type="button" class="btn grad" data-action="klient-saldo" data-antal="10">+10 pass</button>
      <button type="button" class="btn grad" data-action="klient-saldo" data-antal="20">+20 pass</button>
      <button type="button" class="btn secondary" data-action="klient-saldo" data-antal="1">+1</button>
      <button type="button" class="btn secondary" data-action="klient-saldo" data-antal="-1">−1</button>
    </div>
    <form data-form="klient-saldo-satt" class="rad-form" style="margin-top:10px">
      <label>Ändra saldot till <input type="number" name="satt" step="1" min="-50" max="500" value="${sd.kvar}"></label>
      <button class="btn secondary" type="submit">Spara</button>
    </form>
    <p class="small muted" style="margin:8px 0 0">Fyll på med de pass familjen har betalat för. Ett pass dras när passtiden har gått. Blev ett pass inte av trycker du på "Blev inte av" under Tider.${d.klient.huvud ? ' Saldot gäller hela familjen.' : ''}</p>
    ${hist.length ? `<details class="pass-historik"><summary>Historik (${hist.length})</summary>${loggLista(hist.slice(0, 80))}</details>` : ''}
  </section>`;
}
// Potten (Carl 2026-11-13): "lägga in en pott med pengar, sen ska det dras av varje gång ett pass körs, det ska finnas
// historik hos klienten och Haris". Pass kvar räknas på barnets pris just nu, så ett höjt pris ger färre pass.
const fmtNar = n => { const [dd, t] = String(n || '').split('T'); const [, mm, dag] = (dd || '').split('-').map(Number); return mm ? `${dag} ${MAN_K[mm - 1]} ${t || ''}`.trim() : ''; };
function pottPanel(d) {
  const k = d.klient, p = d.pott, pris = p?.pris || k.pris || d.standardPris;
  const hist = p?.historik || [];
  return `
  <section class="panel ${p ? 'brand' : ''}" id="pott">
    <div class="section-head"><h3>Pott${p ? '' : ' (eget avtal)'}</h3>${p ? `<span class="pk-kvar">${esc(kr(p.saldo))}</span>` : ''}</div>
    ${p ? `<div class="pott-pass"><b>${p.passKvar}</b> ${p.passKvar === 1 ? 'pass' : 'pass'} kvar${pris ? ` à ${esc(kr(pris))}` : ''}</div>
      <p class="small muted" style="margin:0 0 8px">${p.bokade?.length ? `${esc(kr(p.bokat))} bokat för ${p.bokade.length} kommande pass. ` : ''}Insatt ${esc(kr(p.insatt))} · dragit ${esc(kr(p.dragna))} för ${p.antalKorda} ${p.antalKorda === 1 ? 'kört pass' : 'körda pass'}.${pris && p.ledigt < pris ? ' <b style="color:var(--warn)">Räcker inte till ett pass till.</b>' : ''}</p>`
      : `<p class="small muted" style="margin:0 0 8px">För ett eget avtal: sätt in ett belopp, så dras ${pris ? esc(kr(pris)) : 'priset per pass'} varje gång ett pass har körts. Föräldern ser potten och historiken i appen.</p>`}
    <form data-form="klient-pott" class="rad-form pott-form">
      <label>Belopp (kr) <input type="number" name="belopp" min="1" step="1" inputmode="numeric" placeholder="t.ex. 20000" required></label>
      ${p ? '<label>Vad <select name="typ"><option value="in">Sätt in</option><option value="ut">Dra av</option></select></label>' : '<input type="hidden" name="typ" value="in">'}
      <label style="flex-basis:100%">Notering (valfritt) <input name="text" maxlength="80" placeholder="${p ? 't.ex. Påfyllning' : 't.ex. Avtal hösten 2026'}"></label>
      <button class="btn ${p ? 'secondary' : 'grad'}" type="submit">${p ? 'Spara' : 'Starta potten'}</button>
    </form>
    ${p && pris ? `<div class="pott-snabb"><button type="button" class="film" data-action="klient-pott-snabb" data-belopp="${pris}" data-text="Pass utanför bokningen">Dra ett pass utanför bokningen (${esc(kr(pris))})</button></div>` : ''}
    ${hist.length ? `<details class="pass-historik" open><summary>Historik (${hist.length})</summary><ul class="logg pott-logg">${hist.slice(0, 60).map(r => `<li><span class="logg-dat">${esc(fmtNar(r.nar))}</span><span class="logg-text">${esc(r.text)}<small class="muted"> · saldo ${esc(kr(r.saldo))}</small>${r.id ? ` <button type="button" class="film" data-action="klient-pott-bort" data-id="${r.id}" title="Ta bort raden">✕</button>` : ''}</span><span class="logg-antal ${r.belopp > 0 ? 'plus' : 'minus'}">${r.belopp > 0 ? '+' : '−'}${esc(kr(Math.abs(r.belopp)))}</span></li>`).join('')}</ul></details>` : ''}
  </section>`;
}
// Träningsblocken familjen köpt i appen (App Store). Hemma Plus: Haris gör ett personligt hemmaprogram under Pass.
// Syskonets sida visar familjens inloggning, pott, paket och köp (de ligger på huvudklienten och gäller alla barnen)
function familjNot(d) {
  const h = (d.familj || []).find(x => x.huvud), namn = (d.familj || []).map(x => x.barn).filter(Boolean);
  return h ? `<p class="small muted" style="margin:0 0 6px">Inloggning, pott, paket och köp gäller hela familjen (${esc(namn.join(' och '))}) och ändras här eller på <a href="#/admin/klient/${h.id}">${esc(h.barn)}s sida</a>.</p>` : '';
}
// Fler föräldrar på kontot (Haris 2026-11-25: "att jag knappar in två olika telefonnummer … för de som inte är
// tekniska"). Varje förälder loggar in med sitt eget nummer, sin kod och sitt lösenord och ser samma barn.
function foraldrarPanel(d) {
  const k = d.klient, h = k.huvud ? d.huvud?.klient : k;
  if (!h) return '';
  const extra = h.foraldrar || [], ny = st.nyForalder?.klientId === k.id ? st.nyForalder : null;
  const lage = f => f.harPin ? `<span style="color:var(--ok)">✓ Har valt lösenord</span>${f.senast ? ` · inloggad ${esc(fmtTid(f.senast))}` : ''}` : f.kod ? `Kod ${esc(f.kod.slice(0, 3))}-${esc(f.kod.slice(3))} · har inte loggat in än` : 'Ingen kod';
  return `<section class="panel" id="foraldrar">
    <div class="section-head"><h3>Föräldrar på kontot</h3><span class="small muted">${1 + extra.length}</span></div>
    <p class="small muted" style="margin:0 0 8px">Varje förälder loggar in med sitt eget mobilnummer och lösenord och ser samma barn, bokningar och spelarkort. Båda får notiserna.</p>
    <ul class="list small">
      <li class="row"><span class="grow"><b>${esc(h.foralder || 'Förälder')}</b> · ${esc(visaTel(h.telefon))}<div class="muted">Kontots första nummer (inloggningen ovan)</div></span></li>
      ${extra.map(f => `<li class="row"><span class="grow"><b>${esc(f.namn || 'Förälder')}</b> · ${esc(visaTel(f.telefon))}<div class="muted">${lage(f)}${f.av === 'foralder' ? ' · inbjuden av föräldern' : ''}</div></span>
        <button type="button" class="film" data-action="klient-for-kod" data-fid="${f.id}">Ny kod</button><button type="button" class="film" data-action="klient-for-bort" data-fid="${f.id}">✕</button></li>`).join('')}
    </ul>
    ${ny ? `<div class="note" style="margin:10px 0">
      <b>${esc(ny.namn)}</b> kan logga in med ${esc(visaTel(ny.telefon))} och koden <b>${esc(ny.kod.slice(0, 3))}-${esc(ny.kod.slice(3))}</b>.
      ${ny.skickat ? '<div class="small">Sms:et är skickat.</div>' : `<a class="btn grad block" style="margin-top:8px" href="${esc(smsLank(ny.telefon, ny.text))}">💬 Skicka sms från min telefon</a>`}</div>` : ''}
    <form data-form="klient-foralder" class="rad-form" style="margin-top:10px">
      <label>Namn <input type="text" name="namn" placeholder="T.ex. Pappa Ali" maxlength="60" required></label>
      <label>Mobil <input type="tel" name="telefon" placeholder="070-123 45 67" required></label>
      <button class="btn secondary" type="submit">Lägg till förälder</button>
    </form>
  </section>`;
}
// Stående tider (Haris 2026-11-26: "kan du fixa så att jag kan ha stående tider till vissa klienter?"). Bokas varje
// vecka där tiden finns och är ledig, innan veckan öppnas för andra. Ligger på familjen (huvudklienten).
// Varannan vecka (Haris 2026-11-29): e.veckor = 'udda' | 'jamna', efter veckonumret.
const VARJE = ['', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const staendeText = e => `${e.veckor ? 'Varannan' : 'Varje'} ${VARJE[e.dag]} ${e.start}${e.veckor ? ` (${e.veckor === 'udda' ? 'udda' : 'jämna'} veckor)` : ''}`;
function staendePanel(d) {
  const k = d.klient, h = k.huvud ? d.huvud?.klient : k;
  if (!h) return '';
  const lista = (h.staende || []).slice().sort((a, b) => a.dag - b.dag || a.start.localeCompare(b.start));
  const fam = d.familj || [], namnFor = ids => fam.filter(x => ids.includes(x.id)).map(x => x.barn).join(' och ');
  const svar = st.staendeSvar?.klientId === k.id ? st.staendeSvar : null;
  // föräldern har önskat en stående tid i appen (Carl 2026-11-29): Haris godkänner eller nekar
  const onsk = h.staendeOnskan || [];
  return `<section class="panel ${onsk.length ? 'brand' : ''}" id="staende">
    <div class="section-head"><h3>Stående tider</h3><span class="small muted">${lista.length || ''}</span></div>
    ${onsk.length ? `<div class="note small" style="margin:0 0 10px"><b>Föräldern önskar:</b><ul class="list small" style="margin-top:6px">${onsk.map(o => `<li class="row"><span class="grow"><b>${esc(staendeText(o))}</b>${fam.length > 1 ? ` · ${esc(namnFor(o.barnIds))}` : ''}<div class="muted">${esc(o.av || 'Föräldern')} · ${esc(fmtTid(o.t))}</div></span>
      <button type="button" class="btn grad" data-action="klient-onskan-ja" data-oid="${o.id}">Godkänn</button> <button type="button" class="film" data-action="klient-onskan-nej" data-oid="${o.id}">Neka</button></li>`).join('')}</ul></div>` : ''}
    <p class="small muted" style="margin:0 0 8px">En stående tid bokas automatiskt varje vecka (eller varannan) där tiden finns och är ledig, innan veckan öppnas för andra. ${d.saldoLage ? 'Ett pass dras från saldot när passet har körts. Föräldern får en notis.' : 'Den betalas som när du bokar: paketet, potten eller Swish. Föräldern får en notis.'}</p>
    ${lista.length ? `<ul class="list small">${lista.map(e => `<li class="row"><span class="grow"><b>${esc(staendeText(e))}</b>${fam.length > 1 ? ` · ${esc(namnFor(e.barnIds))}` : ''}${e.undantag?.length ? `<div class="muted">Avbokad vecka ${e.undantag.map(v => Number(v.split('-W')[1])).join(', ')}</div>` : ''}</span>
      <button type="button" class="film" data-action="klient-staende-bort" data-sid="${e.id}">✕</button></li>`).join('')}</ul>` : ''}
    ${svar ? `<div class="note small" style="margin:10px 0">${svar.bokade.length ? `<b>Bokad:</b> ${svar.bokade.map(esc).join(', ')}.` : 'Inga kommande veckor med den tiden än. Den bokas när du lägger ut veckorna.'}${svar.missade.length ? `<div style="margin-top:4px"><b>Kunde inte bokas:</b> ${svar.missade.map(esc).join('; ')}.</div>` : ''}</div>` : ''}
    <form data-form="klient-staende" class="rad-form" style="margin-top:10px">
      <label>Dag <select name="dag">${VARJE.slice(1).map((n, i) => `<option value="${i + 1}">${n[0].toUpperCase() + n.slice(1)}</option>`).join('')}</select></label>
      <label>Tid <input type="time" name="start" step="300" required></label>
      <label>Veckor <select name="veckor"><option value="">Varje vecka</option><option value="udda">Udda veckor</option><option value="jamna">Jämna veckor</option></select></label>
      <button class="btn secondary" type="submit">Lägg till stående tid</button>
    </form>
  </section>`;
}
function kopPanel(k) {
  const kop = (k.kop || []).filter(x => !x.aterkallad);
  if (!kop.length) return '';
  return `<section class="panel"><h3>Köpt i appen</h3><ul class="list">${kop.map(x => { const b = BLOCK.find(y => y.id === x.id); return `<li class="row"><span class="grow">${b?.ikon || '🔓'} <b>${esc(b?.namn || x.id)}</b>${x.miljo === 'test' ? ' <span class="small muted">(test)</span>' : ''}<div class="small muted">${esc(String(x.t).slice(0, 10))} · ${x.pris} kr i App Store</div></span></li>`; }).join('')}</ul>
    ${kop.some(x => x.id === 'plus') ? `<p class="small" style="margin:8px 0 0">Hemma Plus ingår ett personligt hemmaprogram. <a href="#/admin/pass/ny/${k.id}">Gör passet ›</a></p>` : ''}</section>`;
}
function paketPanel(d) {
  const k = d.klient, lista = (d.paket || []).slice().reverse(), mallar = d.paketMallar || [], standard = d.standardPris;
  const kvar = lista.reduce((n, p) => n + p.kvar, 0);
  const utanfor = lista.find(p => p.utanfor);
  const logg = (k.passLogg || []).slice().reverse();
  const rad = p => `<li class="row"><span class="grow"><b>${esc(p.namn)}</b> · <span class="pk-kvar">${p.kvar} av ${p.antal} kvar${p.bokade ? ` · ${p.bokade} bokade` : ''}</span>
    ${p.antal <= 24 ? `<div class="hal" aria-hidden="true">${Array.from({ length: p.antal }, (_, i) => `<i class="${i < p.anvanda ? 'anv' : ''}"></i>`).join('')}</div>` : ''}
    <div class="small muted">${p.utanfor ? `${p.tidigare || 0} körda innan appen${p.anvanda > (p.tidigare || 0) ? ` + ${p.anvanda - (p.tidigare || 0)} i appen` : ''}` : p.av === 'foralder' ? 'Köpt i appen' : 'Lagt på av dig'} · ${esc(fmtTid(p.kopt))}</div>
    <div class="betal-rad-admin">${p.utanfor ? '' : `${betalStatus({ ...p, paket: null })} <button type="button" class="film" data-action="klient-paket-betald" data-id="${p.id}" ${p.betald ? '' : 'data-betald="1"'}>${p.betald ? 'Ångra betald' : 'Markera betald'}</button> `}<button type="button" class="film" data-action="klient-paket-bort" data-id="${p.id}">Ta bort</button></div></span></li>`;
  return `
  <section class="panel ${kvar ? 'brand' : ''}" id="pass">
    <div class="section-head"><h3>Pass och pris</h3><span class="pk-kvar">${kvar} ${kvar === 1 ? 'pass' : 'pass'} kvar</span></div>
    <form data-form="klient-pris" class="rad-form">
      <label>Pris per pass för ${esc(k.barn || 'barnet')} (kr) <input type="number" name="pris" min="0" step="1" value="${k.pris || ''}" placeholder="${standard ? `standard ${standard}` : 'kr'}"></label>
      <button class="btn secondary" type="submit">Spara</button>
    </form>
    <p class="small muted" style="margin:4px 0 12px">${k.pris ? `${esc(k.barn || 'Barnet')} betalar ${esc(kr(k.pris))} per pass${standard ? ` i stället för ${esc(kr(standard))}` : ''}. Töm rutan för standardpriset.` : `Tomt = standardpriset${standard ? `, ${esc(kr(standard))}` : ''}. Skriv ett eget pris för en deal.`}</p>
    <h4 style="margin:0 0 4px">Pass betalda utanför appen</h4>
    <form data-form="klient-utanfor" class="rad-form">
      <label>Från början <input type="number" name="antal" min="0" max="500" step="1" value="${utanfor?.antal ?? ''}" placeholder="t.ex. 10"></label>
      <label>Körda innan appen <input type="number" name="tidigare" min="0" step="1" value="${utanfor?.tidigare ?? ''}" placeholder="t.ex. 3"></label>
      <button class="btn secondary" type="submit">Spara</button>
    </form>
    <p class="small muted" style="margin:4px 0 12px">T.ex. 10 pass som betalats kontant, varav 3 körda innan appen. Räkna inte med pass som är bokade i appen, de dras av sig själva när de är körda.</p>
    ${lista.length ? `<ul class="list">${lista.map(rad).join('')}</ul>` : ''}
    <form data-form="klient-paket" class="lagg-paket">
      <label class="field" style="margin:12px 0 8px">Lägg på ett paket <select name="mall">${mallar.map(m => `<option value="${m.id}">${esc(m.namn)} · ${esc(kr(m.pris))}</option>`).join('')}</select></label>
      <details class="small"><summary>Eget paket i stället</summary>
        <div class="auto-rad" style="margin-top:8px"><label>Antal pass <input type="number" name="antal" min="1" max="100" step="1"></label><label>Pris (kr) <input type="number" name="pris" min="0" step="1"></label></div>
      </details>
      <label class="check" style="margin:10px 0"><input type="checkbox" name="betald"><span>Redan betalt (Swish eller kontant)</span></label>
      <button class="btn grad block" type="submit">Lägg paketet på ${esc(k.barn || 'spelaren')}</button>
    </form>
    <details class="pass-historik" ${logg.length ? '' : 'hidden'}><summary>Historik (${logg.length})</summary>${loggLista(logg.slice(0, 40))}</details>
  </section>`;
}

// Inloggning (Carl 2026-10-26): två sms. 1 = hämta appen, 2 = länken som loggar in i appen (med koden som reserv).
// Båda kan skickas från Haris telefon (Meddelanden öppnas ifyllt, gratis) eller från servern när en sms-tjänst finns.
// Inloggning (Carl 2026-11-16): ETT sms med länken till appen, mobilnumret och koden. Föräldern loggar in med
// mobilnumret och koden, och väljer sedan ett eget lösenord (då slutar koden gälla). Glömt lösenordet = ny kod.
function lankPanel(d) {
  const k = d.klient;
  const ny = st.nyLank?.klientId === k.id ? st.nyLank : null;
  const loggaText = ny?.loggaText ?? d.loggaText ?? '';
  const kod = ny?.kod || d.kod;
  const ii = k.inloggad || {};
  const senast = ii.app ? `inloggad i appen ${esc(fmtTid(ii.app))}` : k.senast ? `inloggad i webbläsaren ${esc(fmtTid(ii.webb || k.senast))}` : '';
  const logg = (k.smsLogg || []).slice(-4).reverse();
  const kvar = Math.max(0, (st.smsTak || 25) - (st.smsIdag || 0));
  const lage = k.vilLank ? `⚠ Föräldern har glömt lösenordet (${esc(fmtTid(k.vilLank))}). Skicka sms:et med koden nedan.`
    : k.harPin ? `<span style="color:var(--ok)">✓ Har valt lösenord</span>${senast ? ` · ${senast}` : ''}`
    : kod ? (senast ? `Har loggat in med koden men inte valt lösenord än · ${senast}` : 'Har inte loggat in än')
    : 'Ingen kod än';
  return `
  <section class="panel ${k.vilLank || (kod && !k.harPin) || ny ? 'brand' : ''}" id="inloggning">
    <div class="section-head"><h3>Inloggning</h3><span class="small muted">${esc(visaTel(k.telefon))}</span></div>
    <p class="small ${k.vilLank ? '' : 'muted'}" style="margin:0 0 8px">${lage}</p>
    ${ny?.sms?.skickat ? `<div class="note small">Sms:et är skickat från ${esc(st.smsFran || 'CapSwe')}.</div>` : ny?.sms?.fel && !ny.sms.av ? `<div class="note warn small">Servern kunde inte skicka sms: ${esc(ny.sms.fel)}. Skicka från telefonen i stället.</div>` : ''}
    ${kod ? `
    <p class="small muted" style="margin:0 0 4px">Skicka sms:et till föräldern. Det har länken till appen, mobilnumret och koden. Första gången loggar hen in med mobilnumret och koden och väljer sedan ett eget lösenord.</p>
    <div class="kod-stor"><span class="small muted">Koden</span><b>${esc(kod.slice(0, 3))}-${esc(kod.slice(3))}</b></div>
    <div class="btn-row two" style="margin:8px 0 6px">
      <a class="btn grad" href="${esc(smsLank(k.telefon, loggaText))}">💬 Skicka sms från min telefon</a>
      ${st.sms ? `<button class="btn secondary" data-action="klient-lank" data-typ="logga" data-skicka="1" ${kvar ? '' : 'disabled title="Dagens sms är slut"'}>📤 Skicka från servern</button>` : `<button class="btn secondary" data-action="kopiera" data-el="smsLogga">Kopiera texten</button>`}
    </div>
    <details class="sms-text"><summary class="small">Visa sms:et</summary><div class="msg" id="smsLogga">${esc(loggaText)}</div></details>
    <p class="small muted" style="margin:6px 0 0"><a data-action="klient-lank" data-typ="logga" data-ny="1" href="#/admin/klient/${k.id}">Ny kod</a> (den gamla slutar gälla)</p>`
    : `<p class="small muted" style="margin:0 0 6px">${k.harPin ? 'Föräldern loggar in med mobilnumret och sitt lösenord. Har hen glömt lösenordet: skapa en ny kod och skicka den.' : 'Skapa en kod och skicka den till föräldern.'}</p>
    <div class="btn-row" style="margin:8px 0 6px"><button class="btn ${k.harPin ? 'secondary' : 'grad'}" data-action="klient-lank" data-typ="logga" data-ny="1">🔑 ${k.harPin ? 'Ny kod (glömt lösenordet)' : 'Skapa kod'}</button></div>`}
    ${st.sms ? `<p class="small muted" style="margin:6px 0 0">${kvar} av ${st.smsTak || 25} sms kvar i dag.</p>` : ''}
    ${logg.length ? `<ul class="sms-logg small">${logg.map(e => `<li>${SMS_TYP[e.typ] || e.typ} · ${esc(fmtTid(e.t))} · ${SMS_ST[e.status] || esc(e.status)}${e.fel ? ` <span class="muted">(${esc(e.fel)})</span>` : ''}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function bedomningar(d) {
  const alla = d.bedomningar || [];
  const typer = [...new Map(alla.map(b => [b.typ, b.namn])).entries()];
  const forslag = [...new Set(['Konbana', 'Slalom 5 koner', 'Skott på mål, 10 st', ...typer.map(([, n]) => n)])];
  return `
  <section>
    <div class="section-head"><h2>Bedömningar</h2><button class="btn ${st.bedForm ? 'secondary' : ''}" data-action="klient-bed-ny">${st.bedForm ? 'Stäng' : '+ Ny'}</button></div>
    ${st.bedForm ? `<form data-form="klient-bed" class="panel brand" style="margin-bottom:12px">
      <div class="field"><label for="bnamn">Vad mättes?</label><input type="text" id="bnamn" name="namn" list="bedtyper" required placeholder="T.ex. Konbana" value="${esc(typer[0]?.[1] || '')}"><datalist id="bedtyper">${forslag.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="field"><label for="bvarv">Tider i sekunder, en per försök</label><input type="text" id="bvarv" name="varv" required placeholder="T.ex. 33,2  31,5  30,9" inputmode="decimal"><span class="hint">Medelvärdet blir resultatet. Under passet tas tiderna med stoppuret i stället.</span></div>
      <div class="auto-rad" style="display:flex;gap:12px;flex-wrap:wrap"><label class="field" style="flex:1">Datum <input type="date" name="datum" value="${idag()}"></label></div>
      <div class="field"><label for="bkom">Kommentar</label><input type="text" id="bkom" name="kommentar" placeholder="Valfritt"></div>
      <button class="btn grad block" type="submit">Spara bedömningen</button>
    </form>` : ''}
    ${!alla.length ? '<p class="muted small">Inga bedömningar än. De tas under passet (block "Bedömning med tid") eller läggs in här.</p>'
      : typer.map(([typ, namn]) => {
        const rader = alla.filter(b => b.typ === typ).sort((a, b) => (a.datum + a.t).localeCompare(b.datum + b.t));
        const punkter = rader.map(b => ({ datum: b.datum, varde: b.medel }));
        return `<div class="panel bed-typ">
          <div class="section-head"><h3>${esc(namn)}</h3><span class="small muted">${rader.length} ${rader.length === 1 ? 'tillfälle' : 'tillfällen'}</span></div>
          ${diagram(punkter)}
          <p class="small" style="margin:6px 0 10px">${esc(sammanfattning(punkter))}</p>
          <ul class="list small">${rader.slice().reverse().map(b => `<li class="row"><span class="grow"><b>${fmtIso(b.datum)} ${b.datum.slice(0, 4)}</b> · medel <b>${fmtSek(b.medel)}</b>${b.varv.length > 1 ? ` · bäst ${fmtSek(b.bast)} · ${b.varv.map(v => fmtSek(v)).join(', ')}` : ''}${b.kommentar ? `<div class="muted">${esc(b.kommentar)}</div>` : ''}${b.mediaId ? '<div class="muted">🎥 filmad</div>' : ''}</span><button class="film" data-action="klient-bed-bort" data-bid="${b.id}">✕</button></li>`).join('')}</ul>
        </div>`;
      }).join('')}
  </section>`;
}

function mediaSektion(d) {
  const m = (d.media || []).slice().sort((a, b) => (b.t || '').localeCompare(a.t || ''));
  const lok = st.lokala || [];
  const harTider = (d.planer || []).some(pl => pl.block?.some(b => blockTid(b)));
  if (!m.length && !lok.length && !harTider) return `<section><h2>Filmer, ljud och tider</h2><p class="muted small">Det du filmar, spelar in och tar tid på under passen hamnar här per pass och moment, och i förälderns app under Utveckling.</p></section>`;
  return `
  <section>
    <div class="section-head"><h2>Filmer, ljud och tider</h2>${lok.length && r2Pa() ? `<button class="btn" data-action="klient-media-upp">Ladda upp ${lok.length} väntande</button>` : ''}</div>
    ${lok.length && !r2Pa() ? `<div class="note warn small">${lok.length} ${lok.length === 1 ? 'inspelning ligger' : 'inspelningar ligger'} bara på den här enheten tills fillagringen (R2) är påslagen. Då kan de laddas upp härifrån.</div>` : ''}
    ${st.upp ? `<div class="note small">${esc(st.upp)}</div>` : ''}
    ${m.length || harTider ? mediaMappar(d, m) : ''}
    <div class="media-lista">
      ${lok.map(x => `<div class="media-item lokal" data-lokal="${x.id}"><div class="small"><b>${x.typ === 'audio' ? '🎙' : '🎥'} ${esc(x.titel || x.filnamn)}</b><div class="muted">${esc((x.t || '').slice(0, 16).replace('T', ' '))} · på den här enheten${x.storlek ? ` · ${(x.storlek / 1e6).toFixed(1)} MB` : ''}</div></div><div class="btn-row two" style="margin:8px 0 0"><button class="btn secondary" data-action="klient-media-spela" data-lokal="${x.id}" data-typ="${x.typ}">Spela upp</button><button class="film" data-action="klient-media-lokal-bort" data-lokal="${x.id}">Ta bort</button></div></div>`).join('')}
    </div>
  </section>`;
}

// Filmerna i mappar per pass (Haris 2026-12-09: "dagens datum - tema" som man klickar på)
function mediaMappar(d, m) {
  const mappar = passMappar(m, d.planer || [], { medTider: true });
  const vald = st.mapp && mappar.find(x => x.id === st.mapp);
  if (vald) return mappInnehall(vald, { tillbaka: 'klient-mapp-stang', rad: x => standardRad(x, ` <a class="small" data-action="klient-media-bort" data-mid="${esc(x.id)}" href="#/admin/klient/${d.id}">Ta bort</a>`, 'klient-mapp-spela') });
  return `<div class="mapp-lista-pass">${mappar.map(x => mappKort(x, 'klient-mapp')).join('')}</div>`;
}

/* ---------- boka åt klienten ---------- */

function mandag(v) { const [ar, w] = v.split('-W').map(Number); const j4 = new Date(ar, 0, 4); const m = new Date(j4); m.setDate(j4.getDate() - ((j4.getDay() + 6) % 7) + (w - 1) * 7); return m; }
const datumFor = (v, dag) => { const d = new Date(mandag(v)); d.setDate(d.getDate() + dag - 1); return d; };
const fmtDatum = d => `${d.getDate()} ${MAN[d.getMonth()]}`;
function veckaPlus(v, n) {
  const d = new Date(mandag(v)); d.setDate(d.getDate() + n * 7 + 3);
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const forsta = new Date(Date.UTC(x.getUTCFullYear(), 0, 4));
  return `${x.getUTCFullYear()}-W${String(1 + Math.round(((x - forsta) / 864e5 - 3 + ((forsta.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`;
}
async function veckorLadda() { const r = await api.admin.get('/admin/veckor'); if (r.ok) { st.veckor = r.veckor; st.nu = r.nu; if (!st.veckaVald || st.veckaVald < r.nu) st.veckaVald = r.nu; } }
// syskon: vilka barn Haris bokar åt (alla från början, tvillingarna tränar tillsammans)
const bokaBarn = d => (st.bokaBarn?.kid === d.klient.id ? st.bokaBarn.ids : (d.familj || []).map(x => x.id));
function bokaVy() {
  const d = st.vald, k = d.klient;
  const fam = d.familj || [], huvudId = fam.find(x => x.huvud)?.id || k.id;
  const valda = fam.length > 1 ? bokaBarn(d) : [k.id];
  const valText = fam.filter(x => valda.includes(x.id)).map(x => x.barn).join(' och ') || k.barn;
  if (!st.veckor) { veckorLadda().then(ui.kvar()); return `<section class="panel"><p class="muted" style="margin:0">Hämtar tiderna…</p></section>`; }
  const v = st.veckaVald, w = st.veckor.find(x => x.v === v) || { v, oppen: false, slots: [] };
  const idagD = new Date(new Date().toDateString());
  let dagar = '';
  for (let dag = 1; dag <= 7; dag++) {
    const slots = w.slots.filter(x => x.dag === dag); if (!slots.length) continue;
    const datum = datumFor(v, dag), passerad = datum < idagD;
    dagar += `<div class="dag"><div class="dag-rubrik"><b>${DAGL[dag]}</b> <span class="muted small">${fmtDatum(datum)}</span></div><div class="tider">${slots.map(s => {
      const ids = s.bokad ? (s.bokad.barnIds?.length ? s.bokad.barnIds : [s.bokad.uid]) : [];
      const familjens = !!s.bokad && s.bokad.uid === huvudId;
      const min = familjens && valda.every(id => ids.includes(id)), upptagen = !!s.bokad && !familjens, hall = !s.bokad && s.hall;
      return `<button class="tid ${min ? 'min' : upptagen ? 'upptagen' : hall ? 'haller' : ''}" ${passerad || upptagen || hall || min ? 'disabled' : ''} data-action="klient-boka" data-v="${v}" data-slot="${s.id}"><b>${esc(s.start)}–${esc(s.slut)}</b><small>${min ? `Bokad åt ${esc(s.bokad.barn || k.barn)}` : familjens ? `${esc(s.bokad.barn)} · lägg till` : upptagen ? `Upptagen · ${esc(s.bokad.barn || s.bokad.namn || '')}` : hall ? 'Någon håller platsen' : 'Ledig'}${s.plats ? ` · ${esc(s.plats)}` : ''}</small></button>`;
    }).join('')}</div></div>`;
  }
  return `
  <section>
    <a class="back" href="#/admin/klient/${k.id}">‹ ${esc(k.barn)}</a>
    <h1>Boka en tid åt ${esc(fam.length > 1 ? valText : k.barn)}</h1>
    ${fam.length > 1 ? `<div class="chips barn-val">${fam.map(x => `<button type="button" class="chip ${valda.includes(x.id) ? 'on' : ''}" data-action="klient-boka-barn" data-id="${x.id}" aria-pressed="${valda.includes(x.id)}">${valda.includes(x.id) ? '✓ ' : ''}${esc(x.barn)}</button>`).join('')}</div>
    <p class="muted small" style="margin-top:0">Syskonen tränar på samma tid och betalar ett pris för passet. Tryck på ett namn för att boka bara det barnet.</p>` : ''}
    <p class="muted small">Tryck på en ledig tid. Familjen ser den direkt i appen under Träna med Haris, även om veckan inte är öppnad för andra.</p>
    <div class="vecka-nav">
      <button class="btn secondary" data-action="klient-boka-vecka" data-v="${veckaPlus(v, -1)}" ${v <= st.nu ? 'disabled' : ''}>‹</button>
      <div class="vecka-titel"><b>Vecka ${Number(v.split('-W')[1])}</b><div class="small muted">${fmtDatum(mandag(v))} – ${fmtDatum(datumFor(v, 7))} · ${w.oppen ? 'öppen' : 'stängd för föräldrarna'}</div></div>
      <button class="btn secondary" data-action="klient-boka-vecka" data-v="${veckaPlus(v, 1)}">›</button>
    </div>
    ${dagar || `<div class="panel empty"><h3>Inga tider den här veckan</h3><p class="small muted" style="margin:0">Lägg till tider under <a href="#/admin/tider">Tider</a> först.</p></div>`}
  </section>`;
}

/* ---------- händelser ---------- */

export function klienterAfterRender(view) {
  const sok = view.querySelector('#klientsok');
  if (sok) sok.addEventListener('input', () => { st.sok = sok.value; const lista = view.querySelector('.klient-lista'); const q = st.sok.trim().toLowerCase(); if (lista) { lista.innerHTML = st.klienter.filter(k => traff(k, q)).map(kort).join(''); } });
}

export async function klienterAction(action, el, e) {
  st.andrad = Date.now();
  try { return await klienterActionNu(action, el, e); } finally { st.andrad = Date.now(); }
}
async function klienterActionNu(action, el, e) {
  const { toast, route, go } = ui;
  const d = st.vald, k = d?.klient;
  if (action === 'klient-onskan-ja') {
    el.disabled = true;
    const r = await api.admin.post(`/admin/klient/${k.id}/staende`, { onskan: el.dataset.oid });
    el.disabled = false;
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.staendeSvar = { klientId: k.id, bokade: r.bokade || [], missade: r.missade || [] };
    await klientLadda(k.id); toast('Godkänd. Föräldern får en notis.'); route(); return true;
  }
  if (action === 'klient-onskan-nej') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Neka?'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Neka'; }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/staende/${el.dataset.oid}`);
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    await klientLadda(k.id); toast('Nekad. Föräldern får en notis.'); route(); return true;
  }
  if (action === 'klient-staende-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Ta bort?'; setTimeout(() => { delete el.dataset.armed; el.textContent = '✕'; }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/staende/${el.dataset.sid}`);
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.staendeSvar = null; await klientLadda(k.id); toast('Den stående tiden är borttagen. Tider som redan är bokade ligger kvar.'); route(); return true;
  }
  if (action === 'klient-for-kod') {
    const r = await api.admin.post(`/admin/klient/${k.id}/foralder/${el.dataset.fid}`, { skicka: true });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    const f = (r.klient.foraldrar || []).find(x => x.id === el.dataset.fid);
    st.nyForalder = { klientId: k.id, namn: f?.namn || 'Föräldern', telefon: r.telefon, kod: r.kod, text: r.text, skickat: r.skickat };
    await klientLadda(k.id); toast(r.skickat ? 'Ny kod skickad som sms' : 'Ny kod. Skicka sms:et från din telefon.'); route(); return true;
  }
  if (action === 'klient-for-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Ta bort?'; setTimeout(() => { delete el.dataset.armed; el.textContent = '✕'; }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/foralder/${el.dataset.fid}`);
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.nyForalder = null; await klientLadda(k.id); toast('Föräldern är borttagen från kontot'); route(); return true;
  }
  const uppdatera = async () => { if (d) await klientLadda(d.id); st.laddat = false; };
  if (action === 'klient-niva') {
    const niva = k.niva + Number(el.dataset.d);
    const r = await api.admin.post(`/admin/klient/${k.id}/niva`, { niva });
    if (r.ok) { d.klient = r.klient; st.laddat = false; toast(`${k.barn} är nu på nivå ${niva} · ${nivaNamn(niva)}`); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-lank') {
    e.preventDefault();
    const typ = el.dataset.typ || 'logga';
    const r = await api.admin.post(`/admin/klient/${k.id}/lank`, { typ, skicka: !!el.dataset.skicka, ny: !!el.dataset.ny });
    if (r.ok) {
      st.nyLank = { klientId: k.id, ...r }; d.klient = r.klient; d.lank = r.lank; d.kod = r.kod; d.hamtaText = r.hamtaText; d.loggaText = r.loggaText; smsRakna(r); st.laddat = false;
      const vad = 'Sms:et med koden';
      toast(r.sms?.skickat ? `${vad} är skickat till ${visaTel(k.telefon)}` : r.sms?.tak ? 'Dagens sms är slut. Skicka från din telefon i stället.' : el.dataset.skicka ? `Sms:et gick inte iväg: ${r.sms?.fel || 'okänt fel'}` : el.dataset.ny ? 'En ny kod är skapad. Skicka sms:et till föräldern.' : 'Koden är skapad');
    } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-boka-vecka') { st.veckaVald = el.dataset.v; route(); return true; }
  if (action === 'klient-boka') {
    const barnIds = (d.familj || []).length > 1 ? bokaBarn(d) : undefined;
    const r = await api.admin.post(`/admin/klient/${k.id}/boka`, { v: el.dataset.v, slot: el.dataset.slot, barnIds });
    const vem = barnIds ? d.familj.filter(x => barnIds.includes(x.id)).map(x => x.barn).join(' och ') : k.barn;
    if (r.ok) { d.bokningar = r.bokningar; if (d.pott) await uppdatera(); st.laddat = false; st.veckor = null; toast(`Tiden är bokad åt ${vem}`); go(`/admin/klient/${k.id}`); } else { toast(`Gick inte: ${r.fel}`); st.veckor = null; route(); }
    return true;
  }
  if (action === 'klient-boka-barn') {
    const val = new Set(bokaBarn(d));
    if (val.has(el.dataset.id)) val.delete(el.dataset.id); else val.add(el.dataset.id);
    st.bokaBarn = { kid: k.id, ids: [...val] }; route(); return true;
  }
  if (action === 'klient-syskon-form') { st.syskonForm = !st.syskonForm; route(); return true; }
  if (action === 'klient-avboka') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = 'Avboka'; el.classList.remove('armed'); }, 4000); return true; }
    const fore = d.bokningar.find(x => x.v === el.dataset.v && x.id === el.dataset.slot);
    const r = await api.admin.post(`/admin/klient/${k.id}/avboka`, { v: el.dataset.v, slot: el.dataset.slot });
    if (r.ok) { d.bokningar = r.bokningar; if (d.pott) await uppdatera(); st.laddat = false; toast(fore?.barnIds?.length > 1 ? `${k.barn} är struken från tiden. Syskonen tränar som vanligt.` : 'Avbokad'); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-betald') {
    const betald = !!el.dataset.betald;
    const r = await api.admin.post(`/admin/vecka/${el.dataset.v}/betald`, { slot: el.dataset.slot, betald });
    if (r.ok) { const b = d.bokningar.find(x => x.v === el.dataset.v && x.id === el.dataset.slot); if (b) b.betald = betald ? new Date().toISOString() : null; st.laddat = false; ui.tiderAndrad?.(); toast(betald ? 'Markerad som betald' : 'Betalningen är ångrad'); }
    else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-mapp') { st.mapp = el.dataset.mapp; route(); document.querySelector('.mapp-sida')?.scrollIntoView({ block: 'start' }); return true; }
  if (action === 'klient-mapp-stang') { e?.preventDefault?.(); st.mapp = null; route(); return true; }
  if (action === 'klient-mapp-spela') { mappSpela(el); return true; }
  if (action === 'klient-saldo') {
    el.disabled = true;
    const r = await api.admin.post(`/admin/klient/${k.id}/saldo`, { antal: +el.dataset.antal });
    el.disabled = false;
    if (r.ok) { d.saldo = r.saldo; st.laddat = false; ui.klientAndrad?.(); toast(`${+el.dataset.antal > 0 ? `+${el.dataset.antal}` : el.dataset.antal} pass · ${r.saldo.kvar} kvar`); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-inteav') {
    const r = await api.admin.post('/admin/bokning/inteav', { v: el.dataset.v, slot: el.dataset.slot, inteAv: !!el.dataset.inte });
    if (r.ok) { await uppdatera(); st.laddat = false; ui.klientAndrad?.(); toast(r.inteAv ? 'Passet blev inte av och dras inte' : 'Passet dras igen'); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-tidpaket') {
    const satt = el.dataset.satt || (el.dataset.paket ? 'paket' : 'styck');
    const r = await api.admin.post(`/admin/klient/${k.id}/tidpaket`, { v: el.dataset.v, slot: el.dataset.slot, satt, paket: satt === 'paket' });
    if (r.ok) { d.bokningar = r.bokningar; d.paket = r.paket; if ('pott' in r) d.pott = r.pott; if (r.klient) d.klient = r.klient; st.laddat = false; ui.tiderAndrad?.(); toast({ paket: 'Tiden dras från paketet', pott: 'Tiden betalas ur potten', styck: 'Tiden betalas styckvis' }[satt]); } else toast(`Gick inte: ${r.fel}`);
    ritaKvar(); return true;
  }
  // potten: dra ett pass som körts utanför bokningen, eller ta bort en felskriven rad
  if (action === 'klient-pott-snabb') {
    if (!el.dataset.armed) { const t = el.textContent; el.dataset.armed = '1'; el.textContent = 'Tryck igen för att dra'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = t; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.admin.post(`/admin/klient/${k.id}/pott`, { typ: 'ut', belopp: el.dataset.belopp, text: el.dataset.text });
    if (r.ok) { d.pott = r.pott; d.klient = r.klient; st.laddat = false; toast(`${kr(+el.dataset.belopp)} dragna. ${kr(r.pott.saldo)} kvar i potten.`); } else toast(`Gick inte: ${r.fel}`);
    ritaKvar(); return true;
  }
  if (action === 'klient-pott-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Ta bort?'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = '✕'; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/pott/${el.dataset.id}`);
    if (r.ok) { d.pott = r.pott; d.klient = r.klient; st.laddat = false; toast('Raden är borttagen ur potten'); } else toast(`Gick inte: ${r.fel}`);
    ritaKvar(); return true;
  }
  if (action === 'klient-paket-betald') {
    const betald = !!el.dataset.betald;
    const r = await api.admin.put(`/admin/klient/${k.id}/paket/${el.dataset.id}`, { betald });
    if (r.ok) { d.paket = r.paket; if (r.klient) d.klient = r.klient; st.laddat = false; toast(betald ? 'Paketet är markerat betalt' : 'Betalningen är ångrad');  } else toast(`Gick inte: ${r.fel}`);
    ritaKvar(); return true;
  }
  if (action === 'klient-paket-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen för att ta bort'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta bort'; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/paket/${el.dataset.id}`);
    if (r.ok) { d.paket = r.paket; d.bokningar = r.bokningar; if (r.klient) d.klient = r.klient; st.laddat = false; ui.tiderAndrad?.(); toast('Paketet är borttaget. Tiderna i det betalas styckvis.');  } else toast(`Gick inte: ${r.fel}`);
    ritaKvar(); return true;
  }
  if (action === 'klient-bed-ny') { st.bedForm = !st.bedForm; route(); return true; }
  if (action === 'klient-bed-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Ta bort?'; setTimeout(() => { delete el.dataset.armed; el.textContent = '✕'; }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/bedomning/${el.dataset.bid}`);
    if (r.ok) { d.bedomningar = r.bedomningar; st.laddat = false; toast('Bedömningen är borttagen'); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-media-bort') {
    e.preventDefault();
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen för att ta bort'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta bort'; }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}/media/${el.dataset.mid}`);
    if (r.ok) { d.media = r.media; toast('Borttagen'); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'klient-media-lokal-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta bort'; }, 4000); return true; }
    await taBortLokal(el.dataset.lokal); st.lokala = await vantande(k.id); toast('Borttagen från enheten'); route(); return true;
  }
  if (action === 'klient-media-spela') {
    const u = await lokalUrl(el.dataset.lokal);
    if (!u) { toast('Hittar inte filen på den här enheten'); return true; }
    const box = el.closest('.media-item');
    const m = document.createElement(el.dataset.typ === 'audio' ? 'audio' : 'video');
    m.controls = true; m.playsInline = true; m.src = u; m.autoplay = true;
    if (el.dataset.typ !== 'audio') { const w = document.createElement('div'); w.className = 'player portrait manuell'; w.style.cssText = 'max-height:46vh;margin:8px 0'; w.appendChild(m); box.appendChild(w); } else box.appendChild(m);
    el.remove(); return true;
  }
  if (action === 'klient-media-upp') {
    st.upp = 'Laddar upp…'; route();
    const r = await laddaUppVantande(k.id, (id, res) => { st.upp = res.ok ? `Uppladdad: ${id}` : `Misslyckades: ${res.fel}`; });
    st.upp = r.ok ? `${r.klara} av ${r.antal} uppladdade${r.fel.length ? `. Fel: ${r.fel.join(', ')}` : ''}` : r.fel;
    ui.passAndrad?.(); await uppdatera(); route(); return true;
  }
  if (action === 'klient-radera') {
    e.preventDefault();
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen för att ta bort klienten'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta bort klienten'; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.admin.del(`/admin/klient/${k.id}`);
    if (r.ok) { st.vald = null; st.laddat = false; toast('Klienten är borttagen'); go('/admin/klienter'); } else toast(`Gick inte: ${r.fel}`);
    return true;
  }
  return false;
}

export async function klienterSubmit(kind, f, fd) {
  st.andrad = Date.now();
  try { return await klienterSubmitNu(kind, f, fd); } finally { st.andrad = Date.now(); }
}
async function klienterSubmitNu(kind, f, fd) {
  const { toast, route, go } = ui;
  if (kind === 'klient-saldo-satt') {
    const d = st.vald; if (!d) return true;
    const r = await api.admin.post(`/admin/klient/${d.klient.id}/saldo`, { satt: fd.get('satt') });
    if (r.ok) { d.saldo = r.saldo; st.laddat = false; ui.klientAndrad?.(); toast(`Saldot är ${r.saldo.kvar} pass`); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (kind === 'klient-staende') {
    const k = st.vald?.klient; if (!k) return true;
    const knapp = f.querySelector('button[type=submit]'); if (knapp) knapp.disabled = true;
    const r = await api.admin.post(`/admin/klient/${k.id}/staende`, { dag: +fd.get('dag'), start: fd.get('start'), veckor: fd.get('veckor') || '' });
    if (knapp) knapp.disabled = false;
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.staendeSvar = { klientId: k.id, bokade: r.bokade || [], missade: r.missade || [] };
    await klientLadda(k.id);
    toast(r.bokade?.length ? `Stående tid sparad och bokad ${r.bokade.length} ${r.bokade.length === 1 ? 'gång' : 'gånger'}` : 'Stående tid sparad'); route(); return true;
  }
  if (kind === 'klient-foralder') {
    const k = st.vald?.klient; if (!k) return true;
    const r = await api.admin.post(`/admin/klient/${k.id}/foralder`, { namn: fd.get('namn'), telefon: fd.get('telefon'), skicka: true });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.nyForalder = { klientId: k.id, namn: fd.get('namn'), telefon: r.telefon, kod: r.kod, text: r.text, skickat: r.skickat };
    await klientLadda(k.id); toast(`${fd.get('namn')} är tillagd på kontot`); route(); return true;
  }
  const falt = () => ({ barn: fd.get('barn'), efternamn: fd.get('efternamn'), fodd: fd.get('fodd'), position: fd.get('position'), lag: fd.get('lag'), niva: +fd.get('niva') || 1, foralder: fd.get('foralder'), telefon: fd.get('telefon'), email: fd.get('email'), anteckning: fd.get('anteckning'), status: fd.get('status') });
  if (kind === 'klient-ny') {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const r = await api.admin.post('/admin/klient', { ...falt(), skicka: fd.get('skicka') === 'on' });
    btn.disabled = false;
    // numret finns redan: oftast ett syskon (tvillingar). Öppna den klienten med formuläret Lägg till syskon framme.
    if (!r.ok && r.finns) { toast('Numret finns redan. Lägg till barnet som syskon här.'); st.syskonForm = true; st.vald = null; go(`/admin/klient/${r.finns}`); return true; }
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.nyLank = { klientId: r.klient.id, ...r }; st.laddat = false; st.vald = null; smsRakna(r);
    const vem = helt(r.klient) || r.klient.foralder || visaTel(r.klient.telefon);
    toast(r.sms?.skickat ? `${vem} är inlagd och sms:et är skickat` : `${vem} är inlagd. Skicka sms:et med koden härunder.`);
    go(`/admin/klient/${r.klient.id}`); return true;
  }
  if (kind === 'klient-syskon') {
    const k = st.vald.klient;
    const r = await api.admin.post(`/admin/klient/${k.id}/syskon`, { barn: fd.get('barn'), efternamn: fd.get('efternamn'), fodd: fd.get('fodd') });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.syskonForm = false; st.laddat = false; await klientLadda(k.id);
    toast(`${r.klient.barn} är inlagd som syskon. Föräldern loggar in som vanligt och ser båda barnen.`); route(); return true;
  }
  if (kind === 'klient-spara') {
    const k = st.vald.klient;
    const r = await api.admin.put(`/admin/klient/${k.id}`, falt());
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.vald.klient = r.klient; st.laddat = false; toast('Sparat'); go(`/admin/klient/${k.id}`); return true;
  }
  if (kind === 'klient-pris' || kind === 'klient-utanfor') {
    const k = st.vald.klient;
    const r = kind === 'klient-pris' ? await api.admin.put(`/admin/klient/${k.id}/pris`, { pris: fd.get('pris') }) : await api.admin.put(`/admin/klient/${k.id}/utanfor`, { antal: fd.get('antal'), tidigare: fd.get('tidigare') });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.vald.klient = r.klient; if (r.paket) { st.vald.paket = r.paket; st.vald.bokningar = r.bokningar; } if ('pott' in r) st.vald.pott = r.pott; st.laddat = false; ui.tiderAndrad?.();
    toast(kind === 'klient-pris' ? (r.klient.pris ? `Eget pris sparat: ${kr(r.klient.pris)} per pass${r.pott ? `. Potten räcker till ${r.pott.passKvar} pass.` : ''}` : `Standardpriset gäller${r.pott ? `. Potten räcker till ${r.pott.passKvar} pass.` : ''}`) : 'Passen betalda utanför appen är sparade');
    ritaKvar(); return true;
  }
  if (kind === 'klient-paket') {
    const k = st.vald.klient;
    const eget = String(fd.get('antal') || '').trim() && String(fd.get('pris') ?? '').trim() !== '';
    const r = await api.admin.post(`/admin/klient/${k.id}/paket`, eget ? { antal: fd.get('antal'), pris: fd.get('pris'), betald: fd.get('betald') === 'on' } : { mall: fd.get('mall'), betald: fd.get('betald') === 'on' });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.vald.paket = r.paket; st.vald.bokningar = r.bokningar; if (r.klient) st.vald.klient = r.klient; st.laddat = false; ui.tiderAndrad?.();
    const pk = r.paket.at(-1);
    toast(`${pk.namn} är lagt på ${k.barn || 'spelaren'}.${r.flyttade ? ` ${r.flyttade === 1 ? 'En bokad tid' : `${r.flyttade} bokade tider`} dras nu från paketet.` : ''}`);
    ritaKvar(); return true;
  }
  if (kind === 'klient-pott') {
    const k = st.vald.klient;
    const typ = fd.get('typ') === 'ut' ? 'ut' : 'in';
    const r = await api.admin.post(`/admin/klient/${k.id}/pott`, { typ, belopp: fd.get('belopp'), text: fd.get('text') });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.vald.pott = r.pott; st.vald.klient = r.klient; st.vald.bokningar = r.bokningar; st.laddat = false; ui.tiderAndrad?.();
    toast(`${typ === 'ut' ? 'Draget' : 'Insatt'}. ${kr(r.pott.saldo)} i potten, räcker till ${r.pott.passKvar} pass.${r.flyttade ? ` ${r.flyttade === 1 ? 'En bokad tid betalas' : `${r.flyttade} bokade tider betalas`} nu ur potten.` : ''}`);
    ritaKvar(); return true;
  }
  if (kind === 'klient-ant') {
    const k = st.vald.klient;
    const r = await api.admin.put(`/admin/klient/${k.id}`, { ...k, anteckning: fd.get('anteckning') });
    if (r.ok) { st.vald.klient = r.klient; toast('Anteckningen är sparad'); } else toast(`Gick inte: ${r.fel}`);
    return true;
  }
  if (kind === 'klient-bed') {
    const k = st.vald.klient;
    // "33,2 31,5 30,9" – mellanslag mellan försöken, decimalkomma eller punkt i tiderna
    const varv = String(fd.get('varv') || '').split(/[\s;]+/).map(x => parseFloat(x.replace(/,$/, '').replace(',', '.'))).filter(x => x > 0);
    if (!varv.length) { toast('Skriv minst en tid i sekunder, t.ex. 31,5'); return true; }
    const r = await api.admin.post(`/admin/klient/${k.id}/bedomning`, { namn: fd.get('namn'), varv, datum: fd.get('datum'), kommentar: fd.get('kommentar') });
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    st.vald.bedomningar = r.bedomningar; st.bedForm = false; st.laddat = false;
    toast(r.tidigare ? `${r.bedomning.namn}: ${fmtSek(r.bedomning.medel)} (förra gången ${fmtSek(r.tidigare.medel)})` : `${r.bedomning.namn}: ${fmtSek(r.bedomning.medel)} sparad`);
    route(); return true;
  }
  return false;
}
