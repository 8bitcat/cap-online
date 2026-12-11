// Klockan uppe till höger (Carl 2026-12-07, efter Haris: "en röd prick när jag har skickat meddelande … när man läst
// infon så går pricken bort"): siffran visar familjens olästa notiser, och ett tryck öppnar en lista. Varje notis leder
// till sin sida: meddelandet från Haris (#/notis/<id>), bokningssidan för veckan när nya tider öppnas, osv. Samma sida
// öppnas när man trycker på notisen i telefonen. Olästa = efter familjens notisSett (servern), som flyttas fram när
// listan, sidan Notiser eller en notis öppnas. Servern sätter då siffran på appikonen till 0 (iPhone, tyst push).
import { api } from './api.js?v=1f44ff4';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const IKON = { meddelande: '📣', vecka: '📅', bokning: '📅', paminnelse: '⏰', pass: '🎟️', betald: '✅', utveckling: '📈' };
const RUBRIK = { meddelande: 'Meddelande från Haris', vecka: 'Nya tider', bokning: 'Bokning', paminnelse: 'Påminnelse', pass: 'Pass och betalning', betald: 'Betalning', utveckling: 'Utveckling' };

let d = null, bell = null, antalEl = null, meny = null;
let lastLokalt = ''; // läst här, innan servern svarat

export const fmtNar = iso => {
  const t = new Date(iso); if (isNaN(t)) return '';
  const idag = new Date(), igar = new Date(Date.now() - 864e5);
  const kl = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  if (t.toDateString() === idag.toDateString()) return `I dag ${kl}`;
  if (t.toDateString() === igar.toDateString()) return `I går ${kl}`;
  return `${t.getDate()} ${MAN[t.getMonth()]} ${kl}`;
};
// sidan en notis leder till: meddelanden till sin egen sida, annars notisens adress
export const notisMal = x => (x.typ === 'meddelande' ? `/notis/${x.id}` : x.hash || '/notiser');
export const notisIkon = x => IKON[x.typ] || '🔔';
const lista = () => (d?.minaNu().klient?.notiser || []).slice().sort((a, b) => b.t.localeCompare(a.t));
const sett = () => { const s = d?.minaNu().notisSett || ''; return lastLokalt > s ? lastLokalt : s; };
export const olasta = () => lista().filter(x => x.t > sett());

export function notismenyInit(deps) {
  d = deps;
  bell = document.getElementById('notis-knapp');
  if (!bell) return;
  bell.innerHTML = '<span aria-hidden="true">🔔</span><span class="bell-antal" hidden></span>';
  antalEl = bell.querySelector('.bell-antal');
  bell.setAttribute('aria-haspopup', 'true');
  bell.setAttribute('aria-expanded', 'false');
  meny = document.createElement('div');
  meny.className = 'notis-meny'; meny.id = 'notis-meny'; meny.hidden = true; meny.setAttribute('role', 'dialog'); meny.setAttribute('aria-label', 'Notiser');
  document.body.appendChild(meny);
  meny.addEventListener('click', e => { if (e.target.closest('a')) stang(); });
  bell.addEventListener('click', e => { e.stopPropagation(); meny.hidden ? oppna() : stang(); });
  document.addEventListener('click', e => { if (!meny.hidden && !meny.contains(e.target)) stang(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') stang(); });
  window.addEventListener('hashchange', stang);
  window.addEventListener('resize', placera);
  document.addEventListener('cap:mina', klockaUppdatera);
  // tryck på en notis i telefonen: hämta det nya och räkna det som läst
  document.addEventListener('cap:notisoppnad', () => d.hamtaMina(true).then(() => markeraLast()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && d.token()) d.hamtaMina(true, true); });
  // webben: öppnad från en notis när appen var stängd (sw.js lägger till ?notis=1)
  if (/[?&]notis=1/.test(location.search)) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (d.token()) d.hamtaMina(true).then(() => markeraLast());
  }
}

export function klockaUppdatera() {
  if (!bell) return;
  const n = d.token() ? olasta().length : 0;
  antalEl.textContent = n > 9 ? '9+' : String(n);
  antalEl.hidden = !n;
  bell.classList.toggle('ny', n > 0);
  bell.setAttribute('aria-label', n ? `Notiser, ${n} ${n === 1 ? 'oläst' : 'olästa'}` : 'Notiser');
  // siffran på appikonen där webbläsaren kan (installerad webbapp); iPhone-appen får den från servern
  try { if (navigator.setAppBadge && !window.Capacitor?.isNativePlatform?.()) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch { /* ok */ }
  if (meny && !meny.hidden) rita(meny.dataset.sett || '');
}

// allt som visats räknas som läst: t = den senaste notisen appen har
export async function markeraLast() {
  const senast = lista()[0]?.t || '';
  if (!senast || senast <= sett() || !d.token()) return;
  lastLokalt = senast;
  klockaUppdatera();
  const r = await api.post('/mina/notiser/sett', { t: senast }, d.token());
  if (r.ok && r.notisSett) d.minaNu().notisSett = r.notisSett;
}

function placera() {
  if (!meny || meny.hidden) return;
  const r = bell.getBoundingClientRect();
  meny.style.top = `${Math.round(r.bottom + 8)}px`;
}
function rita(fore) {
  const l = lista().slice(0, 20);
  meny.innerHTML = `<div class="nm-huvud"><b>Notiser</b><a href="#/notiser" class="small">Inställningar</a></div>
    ${l.length ? `<div class="nm-lista">${l.map(x => `<a class="nm-rad ${x.t > fore ? 'olast' : ''}" href="#${esc(notisMal(x))}">
      <span class="nm-ikon" aria-hidden="true">${notisIkon(x)}</span>
      <span class="nm-text"><b>${esc(x.title)}</b><span>${esc(x.text)}</span><small>${esc(fmtNar(x.t))}${x.typ === 'meddelande' ? ' · till alla från Haris' : ''}</small></span>
    </a>`).join('')}</div>`
    : '<p class="nm-tom">Inga notiser än. När Haris öppnar nya tider, bokar åt er eller skickar ett meddelande syns det här.</p>'}
    <a class="nm-alla" href="#/notiser">Alla notiser ›</a>`;
}
function oppna() {
  const fore = sett();
  meny.dataset.sett = fore; // det som var oläst när listan öppnades är markerat medan den är öppen
  rita(fore);
  meny.hidden = false;
  bell.setAttribute('aria-expanded', 'true');
  placera();
  markeraLast();
  d.hamtaMina(true).then(() => { if (!meny.hidden) { rita(fore); markeraLast(); } });
}
function stang() {
  if (!meny || meny.hidden) return;
  meny.hidden = true;
  bell.setAttribute('aria-expanded', 'false');
}

// #/notis/<id>: en notis i sin helhet (meddelandet från Haris), dit ett tryck på notisen i telefonen leder
export function notisPage(id) {
  const m = d.minaNu();
  const x = (m.klient?.notiser || []).find(n => n.id === id);
  if (!x) {
    if (!m.hamtat || Date.now() - m.hamtat > 3000) { const om = d.kvar(); d.hamtaMina(true).then(om); return '<a class="back" href="#/notiser">‹ Notiser</a><section class="empty"><p class="muted">Hämtar notisen…</p></section>'; }
    return '<a class="back" href="#/notiser">‹ Notiser</a><section class="empty"><p class="muted">Notisen finns inte längre.</p></section>';
  }
  setTimeout(markeraLast, 0);
  const vidare = x.typ !== 'meddelande' && x.hash && x.hash !== '/notiser' ? `<a class="btn grad block" href="#${esc(x.hash)}">Öppna ›</a>` : '';
  return `
  <a class="back" href="#/notiser">‹ Notiser</a>
  <section>
    <div class="eyebrow">${notisIkon(x)} ${esc(RUBRIK[x.typ] || 'Notis')}</div>
    <h1>${esc(x.title)}</h1>
    <p class="notis-hel">${esc(x.text)}</p>
    <p class="small muted">${esc(fmtNar(x.t))}${x.typ === 'meddelande' ? ' · till alla föräldrar från Haris' : ''}</p>
    ${vidare}
  </section>`;
}
