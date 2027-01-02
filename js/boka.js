// Träna med Haris (Carl 2026-10-22): veckokalender med tider som Haris satt i admin. Man kan gå framåt i
// veckorna men inte bakåt. Bokning som på bio: tryck på tiden så hålls platsen i 60 sekunder, bekräfta
// innan tiden går ut, annars släpps den. Här finns också mina bokningar och pass som Haris delat.
// Betalning (Carl 2026-10-27): efter bokningen öppnar "Betala med Swish" Swish med Haris nummer, priset och ett
// meddelande ifyllt. Föräldern kan trycka "Jag har swishat", och Haris bockar av betalningen i admin.
// Paket (Carl 2026-10-28): föräldern köper t.ex. 10 pass i appen och betalar med Swish. Så länge paketet har pass
// kvar dras bokningarna från det, och en avbokning ger tillbaka passet.
// Pott (Carl 2026-11-13): Haris sätter in pengar på barnet (eget avtal). Varje bokning kan betalas ur potten; beloppet
// dras när passet körts. Pass kvar = potten delad med barnets pris just nu.
import { store } from './store.js?v=8716f6d';
import { api, API } from './api.js?v=8716f6d';
import { swishLank, visaSwish, bokningsMeddelande, paketMeddelande, kr } from './swish.js?v=8716f6d';
import { notisStod, pushStod, pushSatt } from './notiser.js?v=8716f6d';
import { kalSynk, kalStod, kalLage, kalAv, sattRestid } from './kalender.js?v=8716f6d';
import { blockFranMina } from './block.js?v=8716f6d';
import { filmMedTid, serieJamfor, fmtDag } from './passfilm.js?v=8716f6d';
import { saldoRuta, saldoHistorik, saldoRubrik, saldoForklaring } from './saldo.js?v=8716f6d';
import { bekrafta } from './dialog.js?v=8716f6d';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAG = ['', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

let data = { nu: null, veckor: [], betalning: null, hamtat: 0 };
let mina = { bokningar: [], planer: [], betalning: null, hamtat: 0 };
let hall = null;      // { v, slot, tills }
let klar = null;      // { v, slot } nyss bokad: visar Swish-knappen under tiderna
let betala = null;    // { v, slot } rutan Betala passet direkt efter bokningen
let tick = null;
let ui = null;
// Syskon (tvillingar, 2026-11-22): vilka barn som kommer på tiden. Alla från början, en bokning och ett pris.
let barnVal = null;
const familj = () => data.familj || [];
const valdaBarn = () => (barnVal || familj().map(x => x.id)).filter(id => familj().some(x => x.id === id));
const valdaNamn = () => { const n = familj().filter(x => valdaBarn().includes(x.id)).map(x => x.barn); return n.length <= 1 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} och ${n.at(-1)}`; };

export function bokaInit(deps) {
  ui = deps;
  // appen tillbaka i förgrunden: hämta bokningarna, så att kalendern CAP hänger med (Haris kan ha bokat eller avbokat)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && kalStod() && token()) hamtaMina(true, true); });
  // om larmen ligger i kalendern sparas på kontot (servern skickar notiserna ändå, sedan 2026-11-29)
  document.addEventListener('cap:kalender', e => {
    const larm = !!e.detail?.larm, k = mina.klient;
    if (!token() || !k || !!k.installningar?.kalender === larm) return;
    api.put('/mina/installningar', { kalender: larm }, token()).then(r => { if (r.ok && mina.klient) mina.klient.installningar = r.installningar; });
  });
}
// Passen i telefonens kalender (app 1.2): efter varje hämtning av bokningarna. Första gången med ett bokat pass frågar
// telefonen om lov. Ändrades något ritas bokningssidan om, så att raden om kalendern stämmer.
function synkaKalender() {
  if (!kalStod() || !mina.klient) return;
  kalSynk(mina.bokningar, { fraga: true }).then(r => { if (r && location.hash.startsWith('#/boka')) ritaKvar(); });
}
// Carl 2026-10-28: "när man trycker boka scrollas man högst upp i stället för längst ner till tiden".
// Bokningens knappar ritar om sidan utan att hoppa upp; platsen som hålls ligger kvar längst ner på skärmen.
function ritaKvar() { const y = window.scrollY; ui.route(); window.scrollTo(0, y); requestAnimationFrame(() => window.scrollTo(0, y)); }
const token = () => store.session?.token;

// bakgrund: svaret kastas om föräldern hann boka, avboka eller köpa under tiden (annars skrev den gamla kopian
// över bokningen, t.ex. "9 pass kvar" fast det var 8)
let andrad = 0;
// Avbokar man mindre än 24 timmar före räknas passet (Carl 2026-11-24). Ångrar man en bokning inom 15 minuter går man fri.
function senAvbokning(v, slot) {
  const b = (mina.bokningar || []).find(x => x.v === v && x.id === slot);
  if (!b?.datum) return false;
  const start = new Date(`${b.datum}T${b.start}:00`).getTime(), bokat = b.bokadT ? Date.parse(b.bokadT) : 0;
  return start - Date.now() < 864e5 && Date.now() - bokat > 15 * 60e3;
}
export async function hamtaVeckor(tvinga = false, bakgrund = false) {
  if (!token()) return data;
  if (!tvinga && Date.now() - data.hamtat < 15000) return data;
  const start = Date.now();
  const r = await api.get('/veckor', token());
  if (bakgrund && andrad >= start) return data;
  if (r.ok) data = { nu: r.nu, veckor: r.veckor, betalning: r.betalning || null, paket: r.paket || [], pott: r.pott || null, saldo: r.saldo || null, familj: r.familj || [], hamtat: Date.now() };
  return data;
}
export async function hamtaMina(tvinga = false, bakgrund = false) {
  if (!token()) return mina;
  if (!tvinga && Date.now() - mina.hamtat < 15000) return mina;
  const start = Date.now();
  const r = await api.get('/mina', token());
  if (bakgrund && andrad >= start) return mina;
  if (r.ok) mina = { foraldrar: r.foraldrar || [], bokningar: r.bokningar, planer: r.planer, klient: r.klient || null, bedomningar: r.bedomningar || [], media: r.media || [], familj: r.familj || [], kalFeed: r.kalFeed || null, betalning: r.betalning || null, paket: r.paket || [], pott: r.pott || null, saldo: r.saldo || null, staende: r.staende || [], onskningar: r.onskningar || [], notisSett: r.notisSett || '', hamtat: Date.now() };
  // förälder/spelare kan ha bytts på en annan telefon
  if (r.ok && r.klient && store.session?.user && (store.session.user.roll || '') !== (r.klient.roll || '')) store.session = { ...store.session, user: { ...store.session.user, roll: r.klient.roll || '' } };
  if (r.ok) { sattRestid(r.klient?.installningar?.restid); synkaKalender(); blockFranMina(r); document.dispatchEvent(new CustomEvent('cap:mina')); }
  return mina;
}
export const minaNu = () => mina;
// Pass kvar hos Haris, som ruta på startsidan och spelarkortet (Haris 2026-12-08: en klient hittade inte hur många
// pass han hade kvar, och tittade på "pass loggade" som är egna träningar). Bara för familjer med paket eller pott.
export function passKvarRuta() {
  const m = mina;
  if (m.hamtat && m.saldo) return saldoRuta(m.saldo); // saldo i pass (Haris 2026-12-09)
  if (!m.hamtat || (!m.paket?.length && !m.pott)) return '';
  const paketKvar = (m.paket || []).reduce((n, p) => n + (p.kvar || 0), 0);
  const bokade = (m.paket || []).reduce((n, p) => n + (p.bokade || 0), 0);
  const pott = m.pott;
  const kvar = paketKvar + (pott?.passKvar || 0);
  if (!kvar) return `<a class="saldo-ruta slut" href="#/mina-pass"><span><b>Inga pass kvar</b> hos Haris</span><span class="small">${m.betalning?.paket?.length ? 'Köp nya ›' : 'Mina pass ›'}</span></a>`;
  const text = pott && !paketKvar ? `<b>${esc(kr(pott.saldo))}</b> i potten · ${pott.passKvar} pass kvar hos Haris` : `<b>${kvar}</b> ${kvar === 1 ? 'pass' : 'pass'} kvar hos Haris${bokade ? ` · ${bokade} redan ${bokade === 1 ? 'bokat' : 'bokade'}` : ''}`;
  return `<a class="saldo-ruta" href="#/mina-pass"><span>${text}</span><span class="small">Mina pass ›</span></a>`;
}
// ⇄ till föräldern: hämta tiderna och bokningarna på nytt, Haris kan just ha öppnat en vecka
export function veckorGlom() { data.hamtat = 0; mina.hamtat = 0; }

// Paketet som bokningarna dras från just nu (det första med pass kvar)
const aktivtPaket = () => (data.paket || []).find(p => (p.ledigt ?? p.kvar) > 0) || null; // pass som inte redan är bokade
// Potten om den räcker till ett pass till
const pottRacker = () => { const p = data.pott, pris = data.betalning?.pris || p?.pris; return p && pris && p.ledigt >= pris ? p : null; };
const barnNamn = () => [mina.klient?.barn || store.profile?.name, mina.klient?.efternamn || store.profile?.efternamn];

// Carl 2026-11-22: "så att vi lägger det i kalender". Länken öppnas i Safari, som visar "Lägg till i kalendern".
const kalKnapp = b => b?.kal ? `<a class="film kal-knapp" href="${esc(API + b.kal)}" target="_blank" rel="noopener">📅 Lägg i kalendern</a>` : '';
// Betalraden under en bokning: Swish-knappen, "Jag har swishat", eller Betald ✓ när Haris bockat av
function betalRad(b) {
  if (b.paket) { const p = [...(mina.paket || []), ...(data.paket || [])].find(x => x.id === b.paket); return `<div class="betalrad"><span class="i-paket">Ingår i paketet${p ? ` ${esc(p.namn)}` : ''}</span></div>`; }
  if (b.pott) return `<div class="betalrad"><span class="i-paket">Ur potten${b.pris ? ` · ${esc(kr(b.pris))}` : ''}</span></div>`;
  const bet = mina.betalning || data.betalning;
  if (b.betald) return `<div class="betalrad"><span class="betald">Betald ✓</span></div>`;
  if (!bet) return '';
  const pris = b.pris || bet.pris;
  const msg = bokningsMeddelande(b, mina.klient?.efternamn || store.profile?.efternamn || '');
  if (b.swishad) return `<div class="betalrad"><span class="small"><span class="swishad">Swishad</span> · Haris bekräftar när pengarna kommit.</span> <button class="film" data-action="boka-swishad" data-v="${b.v}" data-slot="${b.id}" data-angra="1">Ångra</button></div>`;
  return `<div class="betalrad">
    <a class="btn swish" href="${esc(swishLank(bet.swish, pris, msg))}">Betala ${esc(kr(pris))} med Swish</a>
    <button class="film" data-action="boka-swishad" data-v="${b.v}" data-slot="${b.id}">Jag har swishat</button>
    <div class="small muted">Swish ${esc(visaSwish(bet.swish))} · meddelande "${esc(msg)}"</div>
  </div>`;
}

// ISO-vecka → måndagens datum (lokalt), för rubrikerna
function mandag(v) {
  const [ar, w] = v.split('-W').map(Number);
  const j4 = new Date(ar, 0, 4);
  const m = new Date(j4); m.setDate(j4.getDate() - ((j4.getDay() + 6) % 7) + (w - 1) * 7);
  return m;
}
const datumFor = (v, dag) => { const d = new Date(mandag(v)); d.setDate(d.getDate() + dag - 1); return d; };
const fmtDatum = d => `${d.getDate()} ${MAN[d.getMonth()]}`;
function veckaPlus(v, n) {
  const d = new Date(mandag(v)); d.setDate(d.getDate() + n * 7 + 3);
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const forsta = new Date(Date.UTC(x.getUTCFullYear(), 0, 4));
  const vn = 1 + Math.round(((x - forsta) / 864e5 - 3 + ((forsta.getUTCDay() + 6) % 7)) / 7);
  return `${x.getUTCFullYear()}-W${String(vn).padStart(2, '0')}`;
}

export function bokaPage(v) {
  if (!token()) return `
  <section class="hero" style="padding-top:30px"><div class="eyebrow">Träna med Haris</div><h1>Boka en tid</h1>
    <p class="lead">Bokningen kräver ett konto hos Haris. Logga in med ditt mobilnummer.</p>
    <a class="btn grad" href="#/login">Logga in</a></section>`;
  if (!data.nu) { hamtaVeckor().then(ui.kvar()); return `<section class="empty"><p class="muted">Hämtar Haris tider…</p></section>`; }
  // Carl 2026-10-28: Haris öppnade veckan, men efter ⇄ såg föräldern den gamla kopian. Hämta om i bakgrunden
  // när kopian är äldre än 15 s, och rita om bara om något ändrats.
  if (Date.now() - data.hamtat > 15000) {
    const fore = JSON.stringify([data.veckor, data.betalning]), om = ui.kvar();
    data.hamtat = Date.now();
    hamtaVeckor(true, true).then(d => { if (JSON.stringify([d.veckor, d.betalning]) !== fore) { const y = window.scrollY; om(); window.scrollTo(0, y); } });
  }
  const oppna = data.veckor.map(w => w.v);
  const nu = data.nu;
  v = v && v >= nu ? v : (oppna.find(x => x >= nu) || nu);
  const vecka = data.veckor.find(w => w.v === v);
  const foreg = veckaPlus(v, -1), nasta = veckaPlus(v, 1);
  const kanBak = v > nu;
  const m = mandag(v), s = datumFor(v, 7);
  const barn = store.profile?.name || store.session?.user?.barn || '';
  let dagar = '';
  if (vecka && vecka.slots.length) {
    for (let d = 1; d <= 7; d++) {
      const slots = vecka.slots.filter(x => x.dag === d);
      if (!slots.length) continue;
      const datum = datumFor(v, d);
      const passerad = datum < new Date(new Date().toDateString());
      dagar += `<div class="dag"><div class="dag-rubrik"><b>${DAG[d]}</b> <span class="muted small">${fmtDatum(datum)}</span></div>
        <div class="tider">${slots.map(x => slotKnapp(v, x, passerad)).join('')}</div></div>`;
    }
  }
  const h = hall && hall.v === v ? hall : null;
  const bet = data.betalning;
  const nyss = klar && mina.bokningar.find(b => b.v === klar.v && b.id === klar.slot);
  return `
  <section>
    <div class="eyebrow">Träna med Haris</div>
    <h1>Boka en tid</h1>
    ${pushStod() && !store.notiser.push && !store.notiser.bokaNej && !(typeof Notification !== 'undefined' && !notisStod() && Notification.permission === 'denied') ? `<div class="panel notis-fraga">
      <b>🔔 Få en notis när Haris öppnar nya tider</b>
      <p class="small muted" style="margin:2px 0 10px">Då ser du direkt när det går att boka, och du får en påminnelse dagen före och när det är dags att åka.</p>
      <div class="btn-row two" style="margin:0"><button class="btn grad" data-action="boka-notis">Slå på notiser</button><button class="btn secondary" data-action="boka-notis-nej">Inte nu</button></div>
    </div>` : ''}
    ${data.saldo ? saldoRuta(data.saldo) : ''}
    ${data.pott ? `<a class="saldo-ruta" href="#/mina-pass"><span><b>${esc(kr(data.pott.saldo))}</b> i potten · ${data.pott.passKvar} pass kvar</span><span class="small">Historik ›</span></a>` : ''}
    ${(data.paket || []).length ? `<a class="saldo-ruta" href="#/mina-pass"><span><b>${(data.paket || []).reduce((n, p) => n + p.kvar, 0)}</b> pass kvar</span><span class="small">Mina pass och historik ›</span></a>` : ''}
    <p class="muted small">Tryck på en ledig tid så hålls den i 60 sekunder åt dig. Bekräfta innan tiden går ut. Röda tider är redan bokade. Avboka senast 24 timmar före, annars räknas passet.${aktivtPaket() || pottRacker() ? ` När du bokar väljer du om passet ${aktivtPaket() ? 'tas från dina pass' : 'betalas ur potten'} eller med Swish.` : bet ? ` Ett pass kostar ${esc(kr(bet.pris))} och betalas med Swish.${bet.paket?.length ? ' Paket med fler pass finns längre ner.' : ''}` : ''}</p>
    <div class="vecka-nav">
      <a class="btn secondary ${kanBak ? '' : 'disabled'}" href="#/boka/${foreg}" ${kanBak ? '' : 'aria-disabled="true" tabindex="-1"'}>‹</a>
      <div class="vecka-titel"><b>Vecka ${Number(v.split('-W')[1])}</b><div class="small muted">${fmtDatum(m)} – ${fmtDatum(s)}${v === nu ? ' · denna vecka' : ''}</div></div>
      <a class="btn secondary" href="#/boka/${nasta}">›</a>
    </div>
    ${vecka && vecka.slots.length ? dagar : `<div class="panel empty"><h3>Inga tider den här veckan</h3><p class="small muted" style="margin:0">${oppna.length ? `Öppna veckor: ${oppna.map(x => `<a href="#/boka/${x}">v. ${Number(x.split('-W')[1])}</a>`).join(', ')}.` : 'Haris har inte öppnat några tider än. Titta igen snart, eller fråga honom.'}</p></div>`}
  </section>
  ${nyss ? `<section class="panel brand nyss-bokad">
    <div class="section-head"><div class="eyebrow">Tiden är bokad</div><button class="film" data-action="boka-klar-stang" aria-label="Stäng">✕</button></div>
    <h3 style="margin:0 0 4px">${esc(DAG[nyss.dag])} ${fmtDatum(datumFor(nyss.v, nyss.dag))} · ${esc(nyss.start)}–${esc(nyss.slut)}</h3>
    <p class="small muted" style="margin:0">${nyss.plats ? `${esc(nyss.plats)} · ` : ''}${esc(nyss.barn || barn)}${nyss.paket ? `. Passet dras från paketet när det körts. Vi ses!` : nyss.pott ? `. ${esc(kr(nyss.pris || 0))} dras ur potten när passet körts${data.pott ? `, sedan räcker den till ${data.pott.passKvar} pass` : ''}. Vi ses!` : nyss.betald ? '' : bet ? '. Betala med Swish, så är allt klart.' : '. Vi ses!'}</p>
    ${betalRad(nyss)}
    <div class="kal-rad">${kalKnapp(nyss)}</div>
  </section>` : ''}
  ${h ? `<section class="panel brand hall" data-tills="${h.tills}">
    <div class="eyebrow">Platsen hålls åt dig</div>
    <h3 style="margin:0">${esc(DAG[h.dag])} ${esc(h.start)}–${esc(h.slut)}${h.plats ? ` · ${esc(h.plats)}` : ''}</h3>
    <div class="xp-row" style="margin-top:8px"><span class="small muted">Bekräfta inom <b id="hallSek">60</b> s${aktivtPaket() || pottRacker() ? ' · välj hur passet betalas' : bet ? ` · ${esc(kr(bet.pris))}, betalas med Swish efter bokningen` : ''}</span></div>
    <div class="progress" style="margin-top:6px"><i id="hallBar" style="width:100%"></i></div>
    ${familj().length > 1 ? `<div class="barn-val-ruta"><b class="small">Vem tränar?</b>
      <div class="chips barn-val">${familj().map(x => { const on = valdaBarn().includes(x.id); return `<button type="button" class="chip ${on ? 'on' : ''}" data-action="boka-barn" data-id="${x.id}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(x.barn)}</button>`; }).join('')}</div>
      <p class="small muted" style="margin:0">Syskonen tränar tillsammans på tiden. Passet kostar samma oavsett hur många som kommer.</p></div>` : ''}
    ${aktivtPaket() || pottRacker() ? `<div class="val-knappar">
      ${aktivtPaket() ? `<button class="btn grad" data-action="boka-bekrafta" data-betalning="paket">Använd ett av dina pass (${aktivtPaket().ledigt ?? aktivtPaket().kvar} kvar att boka)</button>` : ''}
      ${pottRacker() ? `<button class="btn ${aktivtPaket() ? 'secondary' : 'grad'}" data-action="boka-bekrafta" data-betalning="pott">Betala ${esc(kr(bet?.pris || pottRacker().pris))} ur potten (${esc(kr(pottRacker().ledigt))} kvar)</button>` : ''}
      ${bet ? `<button class="btn secondary" data-action="boka-bekrafta" data-betalning="swish">Swisha ${esc(kr(bet.pris))} i stället${aktivtPaket() ? ', spara passen' : ', spara potten'}</button>` : ''}
      <button class="film" data-action="boka-slapp">Ångra</button>
    </div>` : `<div class="btn-row two"><button class="btn grad" data-action="boka-bekrafta">Boka för ${esc((familj().length > 1 ? valdaNamn() : '') || barn || 'oss')}</button><button class="btn secondary" data-action="boka-slapp">Ångra</button></div>`}
  </section>` : ''}
  <section id="mina"></section>
  ${betalArk()}`;
}

function slotKnapp(v, x, passerad) {
  const cls = { ledig: '', min: 'min', upptagen: 'upptagen', hall: 'upptagen', haller: 'haller' }[x.status] || '';
  const text = { ledig: 'Ledig', min: 'Din tid', upptagen: 'Upptagen', hall: 'Hålls', haller: 'Hålls åt dig' }[x.status];
  const dis = passerad || x.status === 'upptagen' || x.status === 'hall';
  return `<button class="tid ${cls}" ${dis ? 'disabled' : ''} data-action="${x.status === 'min' ? 'boka-avboka' : 'boka-hall'}" data-v="${v}" data-slot="${x.id}" data-dag="${x.dag}" data-start="${x.start}" data-slut="${x.slut}" data-plats="${esc(x.plats || '')}">
    <b>${esc(x.start)}–${esc(x.slut)}</b><small>${esc(text)}${x.plats ? ` · ${esc(x.plats)}` : ''}</small></button>`;
}

// Mina bokningar + pass Haris delat (fylls på efter att kalendern ritats)
export async function fyllMina(el) {
  if (!el) return;
  const m = await hamtaMina();
  const idag = new Date().toISOString().slice(0, 10);
  // kommande tider, plus tidigare som inte är betalda än
  const bok = m.bokningar.filter(b => !b.datum || b.datum >= idag || (m.betalning && !b.betald && !b.paket && !b.pott)).map(b => `<li class="row bokning"><span class="grow"><b>${esc(DAG[b.dag])} ${fmtDatum(datumFor(b.v, b.dag))}</b> · ${esc(b.start)}–${esc(b.slut)}${b.plats ? ` · ${esc(b.plats)}` : ''}<div class="small muted">v. ${Number(b.v.split('-W')[1])}${b.barn ? ` · ${esc(b.barn)}` : ''}${b.av === 'haris' ? ' · bokad av Haris' : ''}</div>${betalRad(b)}${b.datum >= idag ? `<div class="kal-rad">${kalKnapp(b)}</div>` : ''}</span>${b.datum >= idag ? `<button class="film" data-action="boka-avboka" data-v="${b.v}" data-slot="${b.id}">Avboka</button>` : ''}</li>`).join('');
  const planer = m.planer.map(p => `<a class="card" href="#/med-haris/${p.id}"><div class="card-body"><div class="eyebrow">${esc(p.datum)}</div><h3>${esc(p.titel)}</h3><p class="desc">${p.block.length} moment · ${p.block.filter(b => b.resultat || b.tider?.length).length} ${p.block.filter(b => b.resultat).length ? 'bedömningar' : 'tidtagningar'} · ${p.block.reduce((n, b) => n + (b.media?.length || 0) + (b.film ? 1 : 0), 0)} inspelningar</p></div></a>`).join('');
  const paket = (m.paket || []).filter(p => p.kvar > 0 || !p.betald).reverse();
  el.innerHTML = `
    ${m.pott ? `<h2>Din pott</h2>${pottKort(m.pott)}` : ''}
    ${paket.length ? `<h2 ${m.pott ? 'style="margin-top:22px"' : ''}>Ditt paket</h2>${paket.map(paketKort).join('')}` : ''}
    <h2 ${paket.length || m.pott ? 'style="margin-top:22px"' : ''}>Mina bokningar</h2>
    ${bok ? `<ul class="list">${bok}</ul><p class="small muted" style="margin:6px 0 0">${store.notiser.push ? '🔔 Du får en påminnelse 24 timmar och en timme före varje pass.' : '🔔 Slå på notiser för CAP, så får du en påminnelse 24 timmar och en timme före varje pass.'}</p>` : '<p class="muted small">Inga bokade tider än.</p>'}
    ${kalRuta(m)}
    ${m.klient ? staendeRuta(m) : ''}
    ${kopPaket(m)}
    <h2 style="margin-top:22px">Pass med Haris</h2>
    ${planer ? `<div class="cards">${planer}</div>` : '<p class="muted small">När Haris delat ett pass med er syns det här, med tider, filmer och hans kommentarer.</p>'}
    ${m.klient ? `<p class="small" style="margin-top:14px"><a href="#/utveckling">📈 ${esc(m.klient.barn || 'Spelaren')}s utveckling: nivå, bedömningar och filmer ›</a></p>` : ''}`;
  el.querySelectorAll('[data-action]').forEach(b => b.addEventListener('click', ui.onAction));
}

// Stående tid (Carl 2026-11-29: "gör samma om föräldrarna vill boka sådana tider"). Föräldern önskar dag, tid och
// varje/udda/jämna veckor. Haris godkänner på kundens sida, sedan bokas tiden av sig själv innan veckan öppnas.
const DAGLANG = ['', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const staendeText = e => `${e.veckor ? 'Varannan' : 'Varje'} ${DAGLANG[e.dag]} ${e.start}${e.veckor ? ` (${e.veckor === 'udda' ? 'udda' : 'jämna'} veckor)` : ''}`;
function staendeRuta(m) {
  const fam = (m.familj || []).map(x => x.klient);
  const namn = ids => fam.length > 1 ? fam.filter(x => ids?.includes(x.id)).map(x => x.barn).join(' och ') : '';
  const rad = (e, vantar) => `<li class="row"><span class="grow"><b>${esc(staendeText(e))}</b>${namn(e.barnIds) ? ` · ${esc(namn(e.barnIds))}` : ''}
    <div class="small muted">${vantar ? '⏳ Väntar på att Haris godkänner' : '✓ Bokas åt er av sig själv'}</div></span>
    ${vantar ? `<button class="film" data-action="boka-staende-bort" data-id="${e.id}">Ta tillbaka</button>` : ''}</li>`;
  const lista = [...(m.staende || []).map(e => rad(e, false)), ...(m.onskningar || []).map(e => rad(e, true))];
  return `<h2 style="margin-top:22px">Stående tid</h2>
    ${lista.length ? `<ul class="list">${lista.join('')}</ul>` : ''}
    <details class="panel staende-onska" ${lista.length ? '' : 'open'}><summary><b>Önska en stående tid</b></summary>
      <p class="small muted" style="margin:8px 0 10px">Samma tid varje vecka, eller varannan. Haris får ditt önskemål och godkänner det. Sedan bokas tiden åt er av sig själv, innan veckan öppnas för andra. En vecka ni inte kan avbokar ni som vanligt.</p>
      <div class="rad-form">
        <label>Dag <select id="onskDag">${DAGLANG.slice(1).map((n, i) => `<option value="${i + 1}">${n[0].toUpperCase() + n.slice(1)}</option>`).join('')}</select></label>
        <label>Tid <input type="time" id="onskTid" step="300"></label>
        <label>Veckor <select id="onskVeckor"><option value="">Varje vecka</option><option value="udda">Udda veckor</option><option value="jamna">Jämna veckor</option></select></label>
      </div>
      ${fam.length > 1 ? `<div class="chips" style="margin:10px 0 0">${fam.map(x => `<label class="check"><input type="checkbox" class="onsk-barn" value="${x.id}" checked><span>${esc(x.barn)}</span></label>`).join('')}</div>` : ''}
      <button type="button" class="btn grad block" style="margin-top:12px" data-action="boka-staende-onska">Skicka önskemålet till Haris</button>
    </details>`;
}

// Kalendern under Mina bokningar. I app 1.2 skriver appen själv i kalendern CAP; annars länken till prenumerationen.
function kalRuta(m) {
  const lank = m.kalFeed ? `<a class="btn secondary block" href="${esc((API + m.kalFeed).replace(/^https?:\/\//, 'webcal://'))}">📅 Alla era pass i kalendern automatiskt</a>
      <p class="small muted" style="margin:6px 0 0">Tryck Prenumerera och stäng av «Ta bort varningar». Sedan kommer varje pass ni bokar in i kalendern av sig självt, på Backavallen och med en påminnelse en timme före.</p>` : '';
  const lage = kalLage();
  if (lage === 'saknas') return lank ? `<div class="kal-feed">${lank}</div>` : '';
  if (lage === 'pa') return `<div class="kal-feed"><p class="small" style="margin:0">📅 Passen läggs in i kalendern <b>CAP</b> på telefonen av sig själva, på Backavallen och med en påminnelse en timme före. <button class="film" data-action="boka-kal-av">Stäng av</button></p></div>`;
  if (lage === 'nekad') return `<div class="kal-feed"><p class="small" style="margin:0 0 8px">📅 CAP får inte använda kalendern. Öppna Inställningar → CAP → Kalendrar och välj Full åtkomst, så läggs passen in av sig själva.</p><button class="btn secondary block" data-action="boka-kal-pa">Försök igen</button></div>`;
  return `<div class="kal-feed"><button class="btn secondary block" data-action="boka-kal-pa">📅 Lägg in alla pass i kalendern automatiskt</button>
      <p class="small muted" style="margin:6px 0 0">Appen lägger passen i en egen kalender, CAP, på Backavallen och med en påminnelse en timme före. Avbokade pass försvinner.</p></div>`;
}

// Carl 2026-10-28: "när man bokat så skulle man hamna direkt i Swish-appen eller få upp en ruta betala för passet".
// Rutan kommer upp direkt efter bokningen när passet ska betalas; Betala senare stänger den och Swish-knappen finns
// kvar under Mina bokningar.
function betalArk() {
  const b = betala && mina.bokningar.find(x => x.v === betala.v && x.id === betala.slot);
  const bet = mina.betalning || data.betalning;
  if (!b || b.paket || b.pott || b.betald || b.swishad || !bet) return '';
  const pris = b.pris || bet.pris;
  const msg = bokningsMeddelande(b, mina.klient?.efternamn || store.profile?.efternamn || '');
  return `<div class="betal-ark" role="dialog" aria-modal="true" aria-labelledby="betalArkRubrik">
    <div class="betal-ark-box">
      <div class="eyebrow" style="color:var(--ok)">✓ Tiden är bokad</div>
      <h2 id="betalArkRubrik" style="margin:6px 0 2px">Betala passet</h2>
      <p class="small muted" style="margin:0 0 14px">${esc(DAG[b.dag])} ${fmtDatum(datumFor(b.v, b.dag))} · ${esc(b.start)}–${esc(b.slut)}${b.plats ? ` · ${esc(b.plats)}` : ''}${b.barn ? ` · ${esc(b.barn)}` : ''}</p>
      <a class="btn swish block stor" href="${esc(swishLank(bet.swish, pris, msg))}">Betala ${esc(kr(pris))} med Swish</a>
      <p class="small muted" style="margin:10px 0 14px">Swish öppnas med Haris nummer ${esc(visaSwish(bet.swish))}, ${esc(kr(pris))} och meddelandet "${esc(msg)}" ifyllt. Kom sedan tillbaka hit och tryck Jag har swishat.</p>
      <div class="btn-row two" style="margin:0"><button class="btn grad" data-action="boka-swishad" data-v="${b.v}" data-slot="${b.id}">Jag har swishat</button><button class="btn secondary" data-action="boka-ark-stang">Betala senare</button></div>
      ${b.kal ? `<p style="margin:14px 0 0;text-align:center">${kalKnapp(b)}</p>` : ''}
    </div>
  </div>`;
}

// Ett paket på barnet: hur många pass som är kvar (fyllda prickar), Swish tills Haris bockat av
function paketKort(p) {
  const bet = mina.betalning;
  const [barn, efter] = barnNamn();
  const prickar = p.antal <= 24 ? `<div class="hal" aria-hidden="true">${Array.from({ length: p.antal }, (_, i) => `<i class="${i < p.anvanda ? 'anv' : ''}"></i>`).join('')}</div>` : '';
  const kopt = new Date(p.kopt);
  let rad = '';
  if (p.betald) rad = '<span class="betald">Betald ✓</span>';
  else if (p.swishad) rad = `<span class="small"><span class="swishad">Swishad</span> · Haris bekräftar när pengarna kommit.</span> <button class="film" data-action="boka-paket-swishad" data-id="${p.id}" data-angra="1">Ångra</button>`;
  else if (bet) {
    const msg = paketMeddelande(p, barn, efter);
    rad = `<a class="btn swish" href="${esc(swishLank(bet.swish, p.pris, msg))}">Betala ${esc(kr(p.pris))} med Swish</a>
      <button class="film" data-action="boka-paket-swishad" data-id="${p.id}">Jag har swishat</button>
      ${p.av === 'foralder' ? `<button class="film" data-action="boka-paket-angra" data-id="${p.id}">Ångra köpet</button>` : ''}
      <div class="small muted">Swish ${esc(visaSwish(bet.swish))} · meddelande "${esc(msg)}"</div>`;
  }
  return `<div class="paket-kort ${p.betald ? '' : 'obetalt'}" id="paket-${p.id}">
    <div class="pk-rad"><b>${esc(p.namn)}</b><span class="pk-kvar">${p.kvar} av ${p.antal} pass kvar${p.bokade ? ` · ${p.bokade} bokade` : ''}</span></div>
    ${prickar}
    <div class="small muted">${p.av === 'foralder' ? 'Köpt' : 'Från Haris'} ${kopt.getDate()} ${MAN[kopt.getMonth()]} · ${p.utanfor ? `betalda utanför appen, ${p.tidigare || 0} använda innan` : esc(kr(p.pris))}</div>
    <div class="betalrad">${rad}</div>
  </div>`;
}
// Potten: saldot, hur många pass den räcker till på dagens pris, och det som är bokat men inte kört än
export function pottKort(p, { lank = true } = {}) {
  const pris = p.pris;
  return `<div class="paket-kort pott-kort ${p.ledigt < (pris || 0) ? 'obetalt' : ''}">
    <div class="pk-rad"><b>Potten</b><span class="pk-kvar">${esc(kr(p.saldo))}</span></div>
    <div class="pott-pass"><b>${p.passKvar}</b> ${p.passKvar === 1 ? 'pass' : 'pass'} kvar${pris ? ` à ${esc(kr(pris))}` : ''}</div>
    <div class="small muted">${p.bokade?.length ? `${esc(kr(p.bokat))} är bokat för ${p.bokade.length} ${p.bokade.length === 1 ? 'kommande pass' : 'kommande pass'} och dras när ${p.bokade.length === 1 ? 'passet' : 'passen'} körts. ` : ''}${p.antalKorda ? `${p.antalKorda} ${p.antalKorda === 1 ? 'pass' : 'pass'} har dragits hittills.` : 'Varje pass dras från potten när det körts.'}</div>
    ${p.ledigt < (pris || 0) ? `<div class="small" style="color:var(--warn);margin-top:6px">Potten räcker inte till ett pass till. Prata med Haris, eller betala nästa pass med Swish.</div>` : ''}
    ${lank ? '<a class="small" href="#/mina-pass" style="display:inline-block;margin-top:6px">Historik ›</a>' : ''}
  </div>`;
}
const fmtNar = n => { const [d, t] = String(n || '').split('T'); const [, mm, dd] = (d || '').split('-').map(Number); return mm ? `${dd} ${MAN[mm - 1]} ${t || ''}`.trim() : ''; };
export const pottLista = rader => `<ul class="logg pott-logg">${rader.map(r => `<li><span class="logg-dat">${fmtNar(r.nar)}</span><span class="logg-text">${esc(r.text)}<small class="muted"> · saldo ${esc(kr(r.saldo))}</small></span><span class="logg-antal ${r.belopp > 0 ? 'plus' : 'minus'}">${r.belopp > 0 ? '+' : '−'}${esc(kr(Math.abs(r.belopp)))}</span></li>`).join('')}</ul>`;
// Paketen Haris säljer, med pris per pass jämfört med enstaka pass
function kopPaket(m) {
  const bet = m.betalning, mallar = bet?.paket || [];
  if (!mallar.length || !m.klient) return '';
  return `<h2 style="margin-top:22px">Köp ett paket</h2>
    <p class="small muted">Betala en gång med Swish. Sedan dras varje bokning från paketet, och avbokar du får du tillbaka passet.</p>
    <div class="kop-lista">${mallar.map(x => { const spar = bet.pris * x.antal - x.pris; return `<div class="kop">
      <div><b>${esc(x.namn)}</b><div class="small muted">${esc(kr(Math.round(x.pris / x.antal)))} per pass${spar > 0 ? ` · ${esc(kr(spar))} billigare än ${x.antal} enstaka pass` : ''}</div></div>
      <div class="kop-pris">${esc(kr(x.pris))}</div>
      <button class="btn secondary block" data-action="boka-paket-kop" data-mall="${x.id}" data-namn="${esc(x.namn)}">Köp ${esc(x.namn)}</button></div>`; }).join('')}</div>`;
}

export function startHallTimer() {
  clearInterval(tick);
  const box = document.querySelector('.hall');
  if (!box) return;
  const tills = Number(box.dataset.tills);
  const draw = () => {
    const kvar = Math.max(0, Math.ceil((tills - Date.now()) / 1000));
    const sek = document.getElementById('hallSek'), bar = document.getElementById('hallBar');
    if (sek) sek.textContent = kvar;
    if (bar) bar.style.width = (kvar / 60 * 100) + '%';
    if (kvar <= 0) { clearInterval(tick); hall = null; ui.toast('Tiden gick ut, platsen är släppt'); hamtaVeckor(true).then(() => { if (location.hash.startsWith('#/boka')) ritaKvar(); }); }
  };
  draw();
  tick = setInterval(draw, 500);
}
export function stoppaHallTimer() { clearInterval(tick); }

export async function bokaAction(action, el) {
  andrad = Date.now();
  try { return await bokaActionNu(action, el); } finally { andrad = Date.now(); }
}
async function bokaActionNu(action, el) {
  const { toast, route } = ui;
  const { v, slot } = el.dataset;
  if (action === 'boka-svar') {
    const inp = document.getElementById(`svar-${el.dataset.block || 'pass'}`), text = inp?.value.trim();
    if (!text) { inp?.focus(); return; }
    el.disabled = true;
    const r = await api.post(`/mina/plan/${el.dataset.plan}/svar`, { blockId: el.dataset.block || '', text }, token());
    el.disabled = false;
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return; }
    const pl = mina.planer.find(x => x.id === el.dataset.plan); if (pl) pl.svar = r.svar;
    toast('Skickat till Haris'); ritaKvar(); return;
  }
  if (action === 'boka-hall') {
    const r = await api.post('/boka/hall', { v, slot }, token());
    if (!r.ok) { toast(r.fel || 'Gick inte att hålla platsen'); await hamtaVeckor(true); ritaKvar(); return true; }
    hall = { v, slot, tills: r.tills, dag: Number(el.dataset.dag), start: el.dataset.start, slut: el.dataset.slut, plats: el.dataset.plats };
    await hamtaVeckor(true); ritaKvar(); return true;
  }
  if (action === 'boka-bekrafta') {
    if (!hall) return true;
    if (familj().length > 1 && !valdaBarn().length) { ui.toast('Välj vilka barn som kommer'); return true; }
    const r = await api.post('/boka/bekrafta', { v: hall.v, slot: hall.slot, barn: store.profile?.name || '', betalning: el.dataset.betalning || undefined, barnIds: familj().length > 1 ? valdaBarn() : undefined }, token());
    klar = r.ok ? { v: hall.v, slot: hall.slot } : null;
    hall = null; clearInterval(tick);
    await Promise.all([hamtaVeckor(true), hamtaMina(true)]);
    const b = klar && mina.bokningar.find(x => x.v === klar.v && x.id === klar.slot);
    const pk = b?.paket && (data.paket || []).find(x => x.id === b.paket);
    // ska passet betalas kommer rutan Betala passet upp direkt, annars ett kort besked
    betala = b && !b.paket && !b.pott && !b.betald && (mina.betalning || data.betalning) ? klar : null;
    if (!r.ok) toast(r.fel || 'Gick inte att boka');
    else if (!betala) toast(pk ? 'Tiden är bokad. Passet dras från paketet när det körts.' : b?.pott ? `Tiden är bokad. ${kr(b.pris || 0)} dras ur potten när passet körts.` : 'Tiden är bokad. Vi ses!');
    ritaKvar();
    if (klar && !betala) document.querySelector('.nyss-bokad')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return true;
  }
  if (action === 'boka-barn') {
    const val = new Set(valdaBarn());
    if (val.has(el.dataset.id)) val.delete(el.dataset.id); else val.add(el.dataset.id);
    barnVal = [...val]; ritaKvar(); return true;
  }
  if (action === 'boka-kal-pa') {
    const r = await kalSynk(mina.bokningar, { tvinga: true });
    toast(r?.ok ? `Klart! ${r.skapade ? `${r.skapade} ${r.skapade === 1 ? 'pass ligger' : 'pass ligger'} nu` : 'Passen läggs'} i kalendern CAP.` : r?.behorighet === 'nej' || r?.behorighet === 'skriv' ? 'Tillåt CAP i Inställningar → CAP → Kalendrar' : `Gick inte: ${r?.fel || 'okänt fel'}`);
    ritaKvar(); return true;
  }
  if (action === 'boka-kal-av') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen: kalendern CAP tas bort'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = 'Stäng av'; el.classList.remove('armed'); }, 4000); return true; }
    await kalAv(); toast('Kalendern CAP är borttagen från telefonen'); ritaKvar(); return true;
  }
  if (action === 'boka-klar-stang') { klar = null; ritaKvar(); return true; }
  if (action === 'boka-staende-onska') {
    const tid = document.getElementById('onskTid')?.value || '';
    if (!tid) { toast('Välj vilken tid'); document.getElementById('onskTid')?.focus(); return true; }
    const barnIds = [...document.querySelectorAll('.onsk-barn:checked')].map(x => x.value);
    if (document.querySelector('.onsk-barn') && !barnIds.length) { toast('Välj vilka barn som ska ha tiden'); return true; }
    el.disabled = true;
    const r = await api.post('/mina/staende', { dag: +document.getElementById('onskDag').value, start: tid, veckor: document.getElementById('onskVeckor').value, barnIds }, token());
    el.disabled = false;
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    await hamtaMina(true); toast('Skickat till Haris. Du får en notis när han svarat.'); ritaKvar(); return true;
  }
  if (action === 'boka-staende-bort') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Ta tillbaka?'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta tillbaka'; }, 4000); return true; }
    const r = await api.del(`/mina/staende/${el.dataset.id}`, token());
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    await hamtaMina(true); toast('Önskemålet är borttaget'); ritaKvar(); return true;
  }
  if (action === 'boka-ark-stang') { betala = null; ritaKvar(); toast('Du kan betala senare under Mina bokningar.'); return true; }
  // Carl 2026-10-28: notisen när Haris öppnar en vecka når bara telefoner med notiser på
  if (action === 'boka-notis') {
    const r = await pushSatt(true);
    toast(r.ok ? 'Klart! Du får en notis när Haris öppnar nya tider.' : r.fel === 'nekad' ? 'Tillåt notiser för CAP i Inställningar' : `Gick inte: ${r.fel}`);
    route(); return true;
  }
  if (action === 'boka-notis-nej') { store.notiser = { ...store.notiser, bokaNej: true }; route(); return true; }
  if (action === 'boka-swishad') {
    const r = await api.post('/boka/swishad', { v, slot, angra: !!el.dataset.angra }, token());
    toast(r.ok ? (el.dataset.angra ? 'Ångrat' : 'Tack! Haris bekräftar när pengarna kommit.') : (r.fel || 'Gick inte'));
    if (r.ok && betala?.v === v && betala?.slot === slot) betala = null;
    await hamtaMina(true); ritaKvar(); return true;
  }
  // Paket: köp (tryck två gånger), Jag har swishat, ångra köpet
  if (action === 'boka-paket-kop') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; const t = el.textContent; el.textContent = 'Tryck igen för att köpa'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = t; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.post('/mina/paket', { mall: el.dataset.mall }, token());
    toast(r.ok ? `${el.dataset.namn} är ert. Betala med Swish i rutan Ditt paket.${r.flyttade ? ` ${r.flyttade === 1 ? 'En bokad tid' : `${r.flyttade} bokade tider`} ingår nu i paketet.` : ''}` : (r.fel || 'Gick inte'));
    await Promise.all([hamtaVeckor(true), hamtaMina(true)]); ritaKvar();
    if (r.ok) document.getElementById(`paket-${r.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  }
  if (action === 'boka-paket-swishad') {
    const r = await api.post('/mina/paket/swishad', { id: el.dataset.id, angra: !!el.dataset.angra }, token());
    toast(r.ok ? (el.dataset.angra ? 'Ångrat' : 'Tack! Haris bekräftar när pengarna kommit.') : (r.fel || 'Gick inte'));
    await hamtaMina(true); ritaKvar(); return true;
  }
  if (action === 'boka-paket-angra') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; const t = el.textContent; el.textContent = 'Tryck igen för att ångra'; el.classList.add('armed'); setTimeout(() => { delete el.dataset.armed; el.textContent = t; el.classList.remove('armed'); }, 4000); return true; }
    const r = await api.post('/mina/paket/angra', { id: el.dataset.id }, token());
    toast(r.ok ? 'Köpet är ångrat' : (r.fel || 'Gick inte'));
    await Promise.all([hamtaVeckor(true), hamtaMina(true)]); ritaKvar(); return true;
  }
  if (action === 'boka-slapp') {
    if (hall) await api.post('/boka/avboka', { v: hall.v, slot: hall.slot }, token());
    hall = null; clearInterval(tick);
    await hamtaVeckor(true); ritaKvar(); return true;
  }
  if (action === 'boka-avboka') {
    // Sen avbokning: en ruta som måste godkännas med OK (Haris 2026-12-13), i stället för två tryck
    // En enda ruta direkt när man trycker Avboka (Haris 2026-12-18): frågan och varningen om saldot står tillsammans
    {
      if (el.disabled) return true;
      el.disabled = true;
      const sen = senAvbokning(v, slot);
      const ja = await bekrafta({
        titel: sen ? 'Sen avbokning' : 'Avboka passet?',
        text: sen
          ? 'Är du säker på att du vill avboka passet? Det är mindre än 24 timmar kvar, så ett pass dras från ditt saldo.'
          : 'Är du säker på att du vill avboka passet?',
        ok: 'Ja, avboka', avbryt: 'Behåll passet', fara: true,
      });
      el.disabled = false;
      if (!ja) return true;
    }
    const r = await api.post('/boka/avboka', { v, slot }, token());
    toast(!r.ok ? (r.fel || 'Gick inte') : r.sen ? `Avbokad. Mindre än 24 timmar kvar: ${r.sen}` : 'Avbokad');
    await Promise.all([hamtaVeckor(true), hamtaMina(true)]); ritaKvar(); return true;
  }
  return false;
}

// Ett pass Haris delat: block med tider, filmer och kommentarer
const fmtLogg = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getDate()} ${MAN[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const loggLista = rader => `<ul class="logg">${rader.map(r => `<li><span class="logg-dat">${fmtLogg(r.t)}</span><span class="logg-text">${esc(r.text)}</span>${r.antal ? `<span class="logg-antal ${r.antal > 0 ? 'plus' : 'minus'}">${r.antal > 0 ? '+' : '−'}${Math.abs(r.antal)}</span>` : '<span></span>'}</li>`).join('')}</ul>`;

// Mina pass (Carl 2026-10-28): saldot, paketen och en logg över alla pass – när Haris lagt in eller tagit bort pass,
// varje bokning och avbokning, med datum. En bokning som betalas styckvis står bara som bokningen.
export function minaPassPage() {
  if (!token()) return `<section class="empty"><p class="muted">Logga in för att se dina pass.</p><a class="btn grad" href="#/login">Logga in</a></section>`;
  if (!mina.hamtat) { hamtaMina().then(ui.kvar()); return `<section class="empty"><p class="muted">Hämtar dina pass…</p></section>`; }
  if (Date.now() - mina.hamtat > 15000) { const om = ui.kvar(); hamtaMina(true, true).then(om); }
  if (mina.saldo) return minaSaldoPage();
  const k = mina.klient, paket = mina.paket || [], logg = (k?.passLogg || []).slice().reverse(), pott = mina.pott;
  const kvar = paket.reduce((n, p) => n + p.kvar, 0) + (pott?.passKvar || 0);
  return `
  <a class="back" href="#/boka">‹ Med Haris</a>
  <section>
    <div class="eyebrow">Mina pass${k?.barn ? ` · ${esc(k.barn)}` : ''}</div>
    <h1>${pott && !paket.length ? `${esc(kr(pott.saldo))} i potten` : `${kvar} ${kvar === 1 ? 'pass' : 'pass'} kvar`}</h1>
    <p class="small muted">${mina.betalning?.pris ? `Ett pass kostar ${esc(kr(mina.betalning.pris))}${k?.pris ? ' (ditt pris hos Haris)' : ''}. ` : ''}${pott ? `Potten räcker till ${pott.passKvar} ${pott.passKvar === 1 ? 'pass' : 'pass'} på det priset. ` : ''}Här ser du passen som Haris lagt in eller som du köpt, och varje bokning och avbokning.</p>
  </section>
  ${pott ? `<section>${pottKort(pott, { lank: false })}</section>
  <section><h2>Potten</h2>${pott.bokade?.length ? `<p class="small muted" style="margin:0 0 4px">Bokat, dras när passet körts: ${pott.bokade.map(b => `${esc(b.text.replace(/^Pass /, ''))} (${esc(kr(-b.belopp))})`).join(' · ')}</p>` : ''}${pott.historik?.length ? pottLista(pott.historik) : '<p class="small muted">Inget har dragits än.</p>'}</section>` : ''}
  ${paket.length ? `<section>${paket.slice().reverse().map(paketKort).join('')}</section>` : ''}
  <section><h2>Historik</h2>${logg.length ? loggLista(logg) : '<p class="small muted">Inget har hänt än. När Haris lägger in pass eller du bokar syns det här.</p>'}</section>`;
}

// Mina pass med saldo i pass: hur många som är kvar, vilka som är bokade och allt som hänt
function minaSaldoPage() {
  const k = mina.klient, sd = mina.saldo, hist = saldoHistorik(sd);
  const kommande = (sd.pass || []).filter(p => !p.kord && !p.inteAv);
  return `
  <a class="back" href="#/boka">‹ Med Haris</a>
  <section>
    <div class="eyebrow">Mina pass${k?.barn ? ` · ${esc(k.barn)}` : ''}</div>
    <h1 class="${sd.kvar <= 0 ? 'saldo-slut' : ''}">${esc(saldoRubrik(sd.kvar))}</h1>
    <p class="small muted">${saldoForklaring}${sd.kvar <= 0 ? ' Prata med Haris när ni vill köpa fler pass.' : ''}</p>
  </section>
  ${kommande.length ? `<section><h2>Bokade</h2><ul class="list small">${kommande.map(p => `<li class="row"><span class="grow"><b>${esc(p.text.replace(/^Pass /, ''))}</b>${p.barn ? ` · ${esc(p.barn)}` : ''}<div class="muted">dras när passet körts</div></span></li>`).join('')}</ul></section>` : ''}
  <section><h2>Historik</h2>${hist.length ? loggLista(hist) : '<p class="small muted">Inget har hänt än.</p>'}</section>`;
}

export function medHarisPage(id) {
  let p = mina.planer.find(x => x.id === id);
  if (!p) {
    if (medHarisPage._forsokt === id) return `<a class="back" href="#/boka">‹ Tillbaka</a><section class="empty"><p class="muted">Passet hittades inte. Haris kanske inte delat det än.</p></section>`;
    medHarisPage._forsokt = id;
    hamtaMina(true).then(ui.kvar()); return `<a class="back" href="#/boka">‹ Tillbaka</a><section class="empty"><p class="muted">Hämtar passet…</p></section>`;
  }
  medHarisPage._forsokt = null;
  const fmtSek = s => `${Number(s).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  // barnets bedömningar och filmer (syskon: var för sig), för jämförelsen med första gången
  const barnet = (mina.familj || []).find(x => x.klient.id === p.uid);
  const bedB = (barnet ? barnet.bedomningar : mina.bedomningar) || [], medB = (barnet ? barnet.media : mina.media) || [];
  // tiden ovanpå filmen: bedömningens medel, eller den bästa låsta tiden
  const bedNamn = b => b.resultat?.namn || b.bedNamn || b.titel;
  const etikett = b => b.resultat ? `${bedNamn(b)} · ${fmtSek(b.resultat.medel)}` : b.tider?.length ? `${b.titel} · ${fmtSek(Math.min(...b.tider.map(t => t.sek)))}` : '';
  const kansla = (p.media || []).filter(m => m.url);
  // bedömningen finns sparad på barnet även om passets moment inte fått med den: då visas den ändå
  p = { ...p, block: p.block.map(b => {
    if (b.resultat) return b;
    const bd = bedB.find(x => x.planId === p.id && x.blockId === b.id);
    return bd ? { ...b, resultat: { varv: bd.varv, medel: bd.medel, bast: bd.bast, namn: bd.namn, t: bd.t } } : b;
  }) };
  return `
  <a class="back" href="#/boka">‹ Träna med Haris</a>
  <section>
    <div class="eyebrow">${esc(fmtDag(p.datum))}${p.barn ? ` · ${esc(p.barn)}` : ''}</div>
    <h1>${esc(p.titel)}</h1>
    ${p.anteckning ? `<p>${esc(p.anteckning)}</p>` : ''}
    ${kansla.length ? `<div class="panel brand"><div class="eyebrow">🎙 Haris om passet</div>${kansla.map(m => m.typ === 'audio' ? `<audio controls preload="none" src="${esc(m.url)}" style="width:100%;margin-top:6px"></audio>` : filmMedTid({ url: m.url })).join('')}</div>` : ''}
  </section>
  <section><div class="list">${p.block.map((b, i) => `<div class="step"><span class="num">${i + 1}</span><div style="min-width:0">
    <b>${{ samtal: '💬 ', film: '🎥 ', tid: '⏱ ', ovning: '⚽ ', text: '📘 ', bedomning: '📊 ' }[b.typ] || ''}${esc(b.titel)}</b>
    ${b.desc ? `<div class="small muted">${esc(b.desc)}</div>` : ''}
    ${(b.resultat?.varv?.length || b.tider?.length) ? `<div class="panel brand" style="margin:8px 0"><div class="small muted">⭐ Bästa tid</div><div style="font-size:1.6em;font-weight:700">${fmtSek(b.resultat?.varv?.length ? Math.min(...b.resultat.varv) : Math.min(...b.tider.map(t => t.sek)))}</div><a class="btn secondary" style="margin-top:8px" href="#/utveckling/${p.uid}">📈 Följ utvecklingen ›</a></div>` : ''}
    ${b.tider?.length ? `<div class="small">Tider: ${b.tider.map(t => `<b>${fmtSek(t.sek)}</b>`).join(', ')}${b.mal ? ` · mål ${b.mal} s` : ''}</div>` : ''}
    ${b.resultat ? `<div class="small">Resultat: medel <b>${fmtSek(b.resultat.medel)}</b> av ${b.resultat.varv.length} försök (${b.resultat.varv.map(fmtSek).join(', ')})${b.resultat.jamfor ? ` · ${esc(b.resultat.jamfor)}` : ''}</div>` : ''}
    ${b.film ? (b.film.url ? `<div class="player portrait" data-sid="plan:${p.id}:${b.id}" data-local="${esc(b.film.url)}" data-drive="" data-poster="${esc(b.film.poster || '')}" style="max-height:50vh;margin:8px 0"></div>` : `<div class="small">🎥 Film inspelad${b.film.t ? ` ${esc(b.film.t.slice(0, 10))}` : ''} (kommer när Haris laddat upp den)</div>`) : ''}
    ${(b.media || []).filter(m => m.typ === 'image' && m.url).map(m => `<a href="${esc(m.url)}" target="_blank" rel="noopener"><img src="${esc(m.url)}" alt="${esc(b.titel)}" loading="lazy" style="width:100%;max-height:50vh;object-fit:cover;border-radius:12px;margin:8px 0"></a>`).join('')}
    ${(b.media || []).filter(m => m.typ !== 'image').map(m => m.url ? (m.typ === 'audio' ? `<div class="small" style="margin-top:6px">🎙 ${esc(m.namn || 'Ljud')}</div><audio controls preload="none" src="${esc(m.url)}" style="width:100%"></audio>` : `<div style="margin:8px 0">${filmMedTid({ url: m.url, poster: m.poster, etikett: etikett(b) })}</div>`) : `<div class="small muted">${m.typ === 'audio' ? '🎙 Ljud' : '🎥 Film'} inspelad ${esc((m.t || '').slice(0, 10))} (kommer när Haris laddat upp den)</div>`).join('')}
    ${b.resultat ? serieJamfor(bedB, medB, bedNamn(b), 'Jämför med första gången') : ''}
    ${b.kommentar ? `<div class="note small">${esc(b.kommentar)}</div>` : ''}
    ${svarTrad(p, b.id)}
  </div><span class="min">${b.minuter ? b.minuter + ' min' : ''}</span></div>`).join('')}</div></section>
  <section class="panel"><h3 style="margin:0">Om passet</h3><p class="small muted" style="margin:4px 0 0">Fråga Haris eller berätta hur det gick hemma. Haris får en notis.</p>${svarTrad(p, '')}</section>
  <p class="small" style="text-align:center"><a href="#/utveckling">📈 Se utvecklingen över tid ›</a></p>`;
}
// Kommentarerna på ett moment, och rutan för förälderns svar (Carl 2026-11-24: "dela passet med föräldrarna och lägga
// kommentarer"). blockId '' = passet i stort.
function svarTrad(p, blockId) {
  const lista = (p.svar || []).filter(x => (x.blockId || '') === blockId);
  return `${lista.length ? `<ul class="svar-lista small">${lista.map(x => `<li class="${x.av}"><b>${esc(x.av === 'haris' ? 'Haris' : x.namn)}</b> <span class="muted">${esc(fmtDag(x.t))}</span><div>${esc(x.text)}</div></li>`).join('')}</ul>` : ''}
    <div class="svar-form"><input type="text" id="svar-${blockId || 'pass'}" placeholder="${blockId ? 'Kommentera momentet…' : 'Skriv till Haris…'}" maxlength="1000"><button class="film" data-action="boka-svar" data-plan="${p.id}" data-block="${blockId}">Skicka</button></div>`;
}
