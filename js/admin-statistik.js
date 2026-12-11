// Admin → Statistik (Carl 2026-12-08: "en statistiksida för haris … där han kan se dagar veckor månader, nya kunder
// bokade pass osv"). Servern ger råa händelser med datum (/admin/statistik), här räknas de ihop per dag, vecka eller
// månad. Siffrorna för vald period jämförs med perioden före, och staplarna visar pass per period bakåt i tiden.
import { api } from './api.js?v=1f44ff4';
import { kr } from './swish.js?v=1f44ff4';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MANAD = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const ANTAL = { dag: 14, vecka: 12, manad: 12 }; // staplar bakåt från vald period
const FRAM = { dag: 14, vecka: 8, manad: 2 };    // hur långt fram man kan bläddra (bokade pass framåt)
let st = { data: null, hamtat: 0, hamtar: false, per: 'vecka', steg: 0 };
let ui = null;
export function statistikInit(deps) { ui = deps; }
export function statistikGlom() { st.hamtat = 0; }

function hamta() {
  if (st.hamtar) return;
  st.hamtar = true;
  api.admin.get('/admin/statistik').then(r => { if (r.ok) { st.data = r; st.hamtat = Date.now(); } else st.fel = r.fel || 'Gick inte att hämta'; })
    .finally(() => { st.hamtar = false; if (location.hash === '#/admin/statistik') ui.route(); });
}

// ---------- perioder ----------
const D = s => new Date(s + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const plusDagar = (s, n) => iso(new Date(D(s).getTime() + n * 864e5));
function isoVecka(s) {
  const d = D(s); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const f = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return `${d.getUTCFullYear()}-W${String(1 + Math.round(((d - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)).padStart(2, '0')}`;
}
const nyckel = (per, dag) => !dag ? '' : per === 'dag' ? dag : per === 'vecka' ? isoVecka(dag) : dag.slice(0, 7);
// perioden n steg från den som innehåller dagen idag
function periodFran(per, idag, n) {
  if (per === 'dag') return plusDagar(idag, n);
  if (per === 'vecka') return isoVecka(plusDagar(idag, n * 7));
  const [y, m] = idag.split('-').map(Number), t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`;
}
function namn(per, k, kort = false) {
  if (per === 'dag') { const d = D(k); return kort ? `${d.getUTCDate()}/${d.getUTCMonth() + 1}` : `${DAG[d.getUTCDay()]} ${d.getUTCDate()} ${MANAD[d.getUTCMonth()]}`; }
  if (per === 'vecka') return kort ? `v${+k.split('-W')[1]}` : `Vecka ${+k.split('-W')[1]}, ${k.slice(0, 4)}`;
  const [y, m] = k.split('-'); return kort ? MAN[+m - 1] : `${MANAD[+m - 1][0].toUpperCase()}${MANAD[+m - 1].slice(1)} ${y}`;
}

// Allt för en period
function siffror(per, k) {
  const d = st.data, i = x => nyckel(per, x) === k;
  const pass = d.pass.filter(p => i(p.dag));
  const kunder = d.kunder.filter(x => i(x.dag));
  const intakter = pass.reduce((n, p) => n + p.pris, 0) + d.paket.filter(x => i(x.dag)).reduce((n, x) => n + x.pris, 0) + d.pott.filter(x => i(x.dag)).reduce((n, x) => n + x.belopp, 0);
  const lediga = d.lediga.filter(i).length;
  return {
    pass: pass.length, kord: pass.filter(p => p.dag < d.idag).length, barn: pass.reduce((n, p) => n + p.barn, 0),
    paket: pass.filter(p => p.typ === 'paket').length, pott: pass.filter(p => p.typ === 'pott').length, swish: pass.filter(p => p.typ === 'swish').length,
    obetalda: pass.filter(p => !p.betald && p.dag < d.idag).length,
    nyaKunder: kunder.length, nyaFamiljer: kunder.filter(x => x.familj).length, kundLista: kunder,
    intakter, avbokade: d.avbokade.filter(i).length, pafyllt: (d.pafyllt || []).filter(x => i(x.dag)).reduce((n, x) => n + x.antal, 0),
    belaggning: pass.length + lediga ? Math.round(100 * pass.length / (pass.length + lediga)) : null,
    aktiva: new Set(pass.map(p => p.uid)).size,
  };
}

const jamfor = (nu, fore, fmt = x => x) => {
  if (fore == null || nu == null || nu === fore) return fore == null ? '' : `<small class="st-jfr">samma som perioden före</small>`;
  const upp = nu > fore;
  return `<small class="st-jfr ${upp ? 'upp' : 'ner'}">${upp ? '▲' : '▼'} ${esc(fmt(Math.abs(nu - fore)))} mot perioden före</small>`;
};
const ruta = (varde, etikett, jfr = '') => `<div class="stat"><b>${varde}</b><span>${etikett}</span>${jfr}</div>`;

export function statistikView() {
  if (!st.data || Date.now() - st.hamtat > 60000) hamta();
  if (!st.data) return `<section class="panel"><p class="muted" style="margin:0">${st.fel ? esc(st.fel) : 'Räknar ihop…'}</p></section>`;
  const { per } = st, idag = st.data.idag;
  const vald = periodFran(per, idag, st.steg), fore = periodFran(per, idag, st.steg - 1);
  const s = siffror(per, vald), f = siffror(per, fore), sl = !!st.data.saldoLage; // saldo i pass: inga kronor (Haris 2026-12-09)
  const ar = per === 'dag' ? 'I dag' : per === 'vecka' ? 'Denna vecka' : 'Denna månad';
  const stapelNycklar = Array.from({ length: ANTAL[per] }, (_, n) => periodFran(per, idag, st.steg - ANTAL[per] + 1 + n));
  const rader = stapelNycklar.map(k => ({ k, ...siffror(per, k) }));
  const max = Math.max(1, ...rader.map(r => r.pass));
  const framtid = k => k > nyckel(per, idag); // nycklarna sorteras som text i alla tre formaten
  return `
  <section>
    <div class="st-val" role="tablist">${[['dag', 'Dag'], ['vecka', 'Vecka'], ['manad', 'Månad']].map(([k, t]) => `<button class="${per === k ? 'on' : ''}" role="tab" aria-selected="${per === k}" data-action="stat-per" data-per="${k}">${t}</button>`).join('')}</div>
    <div class="vecka-nav" style="margin-top:12px">
      <button class="btn secondary" data-action="stat-steg" data-d="-1" aria-label="Perioden före">‹</button>
      <div class="vecka-titel"><b>${esc(namn(per, vald))}</b><div class="small muted">${st.steg === 0 ? ar : st.steg > 0 ? 'framåt, bara bokade pass' : `<a href="#" data-action="stat-steg" data-d="0">Till ${ar.toLowerCase()} ›</a>`}</div></div>
      <button class="btn secondary" data-action="stat-steg" data-d="1" aria-label="Perioden efter" ${st.steg >= FRAM[per] ? 'disabled' : ''}>›</button>
    </div>
  </section>
  <section class="stats st-rutor">
    ${ruta(s.pass, `pass${s.kord && s.kord < s.pass ? ` · ${s.kord} körda` : ''}`, jamfor(s.pass, f.pass))}
    ${ruta(s.nyaKunder, 'nya kunder', jamfor(s.nyaKunder, f.nyaKunder))}
    ${sl ? ruta(s.pafyllt, 'pass påfyllda', jamfor(s.pafyllt, f.pafyllt)) : ruta(esc(kr(s.intakter)), 'intäkter', jamfor(s.intakter, f.intakter, kr))}
    ${ruta(s.belaggning == null ? '–' : `${s.belaggning} %`, 'av öppna tider bokade', s.belaggning == null || f.belaggning == null ? '' : jamfor(s.belaggning, f.belaggning, x => `${x} %-enheter`))}
  </section>
  <section class="panel">
    <div class="section-head"><h3 style="margin:0">Pass per ${per === 'dag' ? 'dag' : per === 'vecka' ? 'vecka' : 'månad'}</h3><span class="small muted">tryck på en stapel</span></div>
    <div class="st-staplar" role="img" aria-label="Pass per period, ${esc(namn(per, stapelNycklar[0]))} till ${esc(namn(per, vald))}">
      ${rader.map((r, n) => `<button class="st-stapel ${r.k === vald ? 'vald' : ''} ${framtid(r.k) ? 'fram' : ''}" data-action="stat-valj" data-steg="${st.steg - ANTAL[per] + 1 + n}" title="${esc(namn(per, r.k))}: ${r.pass} pass">
        <span class="st-tal">${r.k === vald || r.pass === max ? r.pass : ''}</span>
        <i style="height:${Math.round(100 * r.pass / max)}%"></i>
        <span class="st-namn">${esc(namn(per, r.k, true))}</span></button>`).join('')}
    </div>
    <p class="small muted" style="margin:8px 0 0">Ljusare staplar är bokade pass framåt.</p>
  </section>
  <section class="panel">
    <h3 style="margin-top:0">${esc(namn(per, vald))}</h3>
    <ul class="checks small st-lista">
      <li><b>${s.pass}</b> pass med <b>${s.barn}</b> ${s.barn === 1 ? 'barn' : 'barn'} och <b>${s.aktiva}</b> ${s.aktiva === 1 ? 'kund' : 'olika kunder'}${s.pass && !sl ? ` · ${s.paket} ur paket, ${s.pott} ur potten, ${s.swish} med Swish` : ''}</li>
      <li><b>${s.nyaKunder}</b> nya ${s.nyaKunder === 1 ? 'kund' : 'kunder'}${s.nyaKunder ? ` (${s.nyaFamiljer} nya familjer): ${s.kundLista.map(x => esc(x.barn)).join(', ')}` : ''}</li>
      ${sl ? `<li><b>${s.pafyllt}</b> pass påfyllda hos kunderna</li>` : `<li><b>${esc(kr(s.intakter))}</b> in: Swish-pass, paket köpta i appen och insättningar i potten</li>`}
      <li><b>${s.avbokade}</b> ${s.avbokade === 1 ? 'avbokning' : 'avbokningar'}${s.obetalda && !sl ? ` · <span style="color:var(--warn)">${s.obetalda} körda pass inte markerade som betalda</span>` : ''}</li>
    </ul>
  </section>
  <details class="panel st-tabell"><summary>Visa som tabell</summary>
    <table><thead><tr><th>Period</th><th>Pass</th><th>Nya kunder</th><th>${sl ? 'Påfyllda' : 'Intäkter'}</th><th>Bokat</th></tr></thead>
    <tbody>${rader.slice().reverse().map(r => `<tr${r.k === vald ? ' class="vald"' : ''}><td>${esc(namn(per, r.k))}</td><td>${r.pass}</td><td>${r.nyaKunder}</td><td>${sl ? r.pafyllt : esc(kr(r.intakter))}</td><td>${r.belaggning == null ? '–' : r.belaggning + ' %'}</td></tr>`).join('')}</tbody></table>
  </details>`;
}

export function statistikAction(action, el, e) {
  e?.preventDefault?.();
  if (action === 'stat-per') { st.per = el.dataset.per; st.steg = 0; }
  else if (action === 'stat-steg') st.steg = el.dataset.d === '0' ? 0 : Math.min(FRAM[st.per], st.steg + +el.dataset.d);
  else if (action === 'stat-valj') st.steg = Math.min(FRAM[st.per], +el.dataset.steg);
  else return false;
  ui.route(); return true;
}
