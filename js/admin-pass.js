// Admin → Pass: Haris pass för en klient. Block med övningar, samtal, filmning, tidtagning och bedömningar
// (flera försök med stoppur, medeltiden sparas på spelaren). I kör-läget kan varje block filmas eller spelas
// in som ljud direkt från appen. Passet delas med föräldern. Filmer kan bli delar i Träna själv.
import { api, laddaUppFil } from './api.js?v=8716f6d';
import { bekrafta } from './dialog.js?v=8716f6d';
import { sparaInspelning, startaLjud, kanSpelaInLjud, lokalUrl, r2Pa, sattR2, kanKomprimera, filmaKomprimerat, mb, laddaUppEn, taBortLokal } from './media.js?v=8716f6d';
import { sattMal, ovning, bankNu, hamtaBank, klippHtml, bankLaddaOm, bankNy } from './ovningsbank.js?v=8716f6d';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
// Träningskategorier: frivilliga, flera per block (Haris 2026-12-16). Skilda från blocktypen och färdighetstaggen.
export const KATEGORIER = ['Samtal', 'Uppvärmning', 'Bollkontroll', 'Teknik', 'Koordination', 'Fysik', 'Avslut'];
const kategoriVal = b => `<div class="kat-val" role="group" aria-label="Kategorier (frivilligt)"><span class="muted small">Kategorier (frivilligt, välj en eller flera)</span><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${KATEGORIER.map(k => { const pa = (b.kategorier || []).includes(k); return `<label class="chip kat ${pa ? 'on' : ''}" style="cursor:pointer;position:relative"><input type="checkbox" data-kat="${k}" ${pa ? 'checked' : ''} style="position:absolute;opacity:0;pointer-events:none"><span class="kat-bock">${pa ? '✓ ' : ''}</span>${k}</label>`; }).join('')}</div></div>`;
// Kryssa i och ur direkt, utan att formuläret ritas om (det som skrivits i andra rutor ligger kvar).
if (typeof document !== 'undefined') document.addEventListener('change', e => {
  const cb = e.target.closest?.('input[data-kat]'); if (!cb) return;
  const l = cb.closest('label'); if (!l) return;
  l.classList.toggle('on', cb.checked); const bock = l.querySelector('.kat-bock'); if (bock) bock.textContent = cb.checked ? '✓ ' : '';
});
// Sökförslag under momentets namn (Haris 2026-12-23). Väljs ett förslag återanvänds den övningens fasta id. Skriver
// Haris klart utan att välja blir det en ny övning när passet sparas, även om namnet redan finns. Ett kopplat moment
// behåller sin koppling när namnet ändras, tills han trycker «Byt övning» eller väljer ett annat förslag.
const OVNINGSTYPER = ['ovning', 'film', 'tid', 'bedomning'];
let anv = null, anvHamtar = null, anvTid = 0, anvForsok = 0;
function hamtaAnvandning() {
  if (anv && Date.now() - anvTid < 60000) return Promise.resolve(anv); // äldre än en minut: räkna om, pass kan ha körts
  if (!anvHamtar) anvForsok = Date.now();
  return anvHamtar ||= api.admin.get('/admin/ovningsbank/anvandning').then(r => { anvHamtar = null; if (r.ok) { anv = new Map(r.ovningar.map(o => [o.id, o])); anvTid = Date.now(); } return anv || new Map(); });
}
// «genomförd 13 gånger · senast 22/12», samma ord i sökförslagen och i övningsbanken
const antalText = a => a?.genomforda ? `genomförd ${a.genomforda} ${a.genomforda === 1 ? 'gång' : 'gånger'}${a.senast ? ` · senast ${dagText(a.senast)}` : ''}` : '';
export const anvandningText = id => anv ? antalText(anv.get(id)) || 'inte genomförd än' : '';
export const anvandningLadda = () => hamtaAnvandning();
// gick hämtningen inte fram (dåligt nät) görs ett nytt försök tidigast efter 30 s, annars ritades sidan om i en slinga
export const anvandningGammal = () => !!anvHamtar || ((!anv || Date.now() - anvTid >= 60000) && Date.now() - anvForsok >= 30000);
const enkel = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function forslagFor(text) {
  const q = enkel(text);
  if (q.length < 2) return [];
  const poang = n => n.startsWith(q) ? 0 : n.split(/[ (+-]/).some(o => o.startsWith(q)) ? 1 : n.includes(q) ? 2 : 9;
  return (bankNu() || []).map(o => ({ o, p: Math.min(poang(enkel(o.namn)), ...(o.alias || []).map(a => poang(enkel(a)) + .5)), a: anv?.get(o.id) }))
    .filter(x => x.p < 9).sort((x, y) => x.p - y.p || (y.a?.genomforda || 0) - (x.a?.genomforda || 0) || x.o.namn.localeCompare(y.o.namn, 'sv')).slice(0, 5);
}
const dagText = d => d ? `${+d.slice(8, 10)}/${+d.slice(5, 7)}` : '';
function visaForslag(row) {
  const ruta = row.querySelector('.forslag'), inp = row.querySelector('[data-b=titel]');
  if (!ruta || !inp) return;
  const lista = document.activeElement === inp && OVNINGSTYPER.includes(row.dataset.typ) ? forslagFor(inp.value).filter(x => x.o.id !== row.dataset.ov) : [];
  ruta.hidden = !lista.length;
  ruta.innerHTML = lista.map(({ o, a }) => `<button type="button" class="forslag-rad" data-forslag="${esc(o.id)}"><b>${esc(o.namn)}</b><span class="small muted">${antalText(a) || (anv ? 'inte genomförd än' : 'hämtar antal…')}</span></button>`).join('')
    + (lista.length && !row.dataset.ov ? '<div class="forslag-not small muted">Väljer du inget blir det en ny övning.</div>' : '');
}
function ritaKoppling(row) {
  const el = row.querySelector('.koppling'); if (!el) return;
  const { ov, forra } = row.dataset, o = ov && ovning(ov);
  const knapp = (vad, text) => `<button type="button" class="koppling-knapp" data-koppling="${vad}">${text}</button>`;
  el.innerHTML = ov ? `<span>${o ? `Övning: <b>${esc(o.namn)}</b>` : 'Kopplad till en övning'}</span>${knapp('byt', 'Byt övning')}`
    : forra ? `<span>Kopplingen är borttagen.</span>${knapp('angra', 'Ångra')}` : '';
}
if (typeof document !== 'undefined') {
  const radFor = e => e.target.closest?.('#passform .blockrad');
  ['input', 'focusin'].forEach(h => document.addEventListener(h, e => {
    if (!e.target.matches?.('#passform [data-b=titel]')) return;
    const row = radFor(e); visaForslag(row);
    hamtaBank().then(() => { visaForslag(row); ritaKoppling(row); });
    hamtaAnvandning().then(() => visaForslag(row));
  }));
  document.addEventListener('focusout', e => {
    if (!e.target.matches?.('#passform [data-b=titel]')) return;
    const inp = e.target, ruta = radFor(e)?.querySelector('.forslag'); setTimeout(() => { if (ruta && document.activeElement !== inp) ruta.hidden = true; }, 200);
  });
  // tangentbordet ska ligga kvar när man trycker på ett förslag
  document.addEventListener('pointerdown', e => { if (e.target.closest?.('#passform [data-forslag]')) e.preventDefault(); });
  document.addEventListener('click', e => {
    const row = radFor(e); if (!row) return;
    const val = e.target.closest('[data-forslag]'), k = e.target.closest('[data-koppling]')?.dataset.koppling;
    if (!val && !k) return;
    const inp = row.querySelector('[data-b=titel]');
    if (val) {
      const o = ovning(val.dataset.forslag); if (!o) return;
      row.dataset.ov = o.id; row.dataset.byt = ''; row.dataset.forra = '';
      inp.value = o.namn; inp.blur(); row.querySelector('.forslag').hidden = true; passUppdateraRad(row);
    } else if (k === 'byt') {
      row.dataset.forra = row.dataset.ov; row.dataset.ov = ''; row.dataset.byt = '1'; inp.focus(); inp.select();
    } else { row.dataset.ov = row.dataset.forra; row.dataset.forra = ''; row.dataset.byt = ''; row.querySelector('.forslag').hidden = true; }
    ritaKoppling(row);
  });
}
// Planerad tid och ihopfällda blockets rad följer det som skrivs, utan att formuläret ritas om
function passUppdateraRad(row) {
  if (!row) return;
  const t = row.querySelector('[data-b=titel]')?.value.trim(), m = +row.querySelector('[data-b=minuter]')?.value || 0;
  const bt = row.querySelector('.bh-titel'); if (bt) { bt.textContent = t || 'Individuellt moment'; bt.classList.toggle('muted', !t); }
  const bm = row.querySelector('.bh-min'); if (bm) bm.textContent = m ? `${m} min` : '– min';
  const bk = row.querySelector('.bh-kat'); if (bk) bk.textContent = [...row.querySelectorAll('input[data-kat]:checked')].map(c => c.dataset.kat).join(' · ');
}
function passUppdateraTid() {
  const f = document.querySelector('#passform'), el = document.querySelector('#plantid'); if (!f || !el) return;
  const summa = [...f.querySelectorAll('#blocklista [data-b=minuter]')].reduce((n, i) => n + (+i.value || 0), 0);
  el.innerHTML = planTidHtml(summa, +f.elements.langd?.value || 60);
}
if (typeof document !== 'undefined') ['input', 'change'].forEach(h => document.addEventListener(h, e => {
  if (!e.target.closest?.('#passform')) return;
  passUppdateraRad(e.target.closest('.blockrad')); passUppdateraTid();
}));
export const TYP = { samtal: ['💬', 'Samtal på film'], bedomning: ['📊', 'Bedömning med tid'], film: ['🎥', 'Filma momentet'], tid: ['⏱', 'Tidtagning'], ovning: ['⚽', 'Övning'], text: ['📘', 'Anteckning'] };
const fmtSek = s => `${Number(s).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
const fmtKlocka = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

let st = { mall: null, oppetI: -1, planer: [], anvandare: [], klienter: [], laddat: false, redigerar: null, kor: null, varv: {}, verktyg: {}, rec: null };
let ui = null;
let tick = null;
export function passInit(deps) { ui = deps; }
export const passLaddat = () => st.laddat;

export async function passLadda(tvinga = false) {
  if (st.laddat && !tvinga) return;
  const r = await api.admin.get('/admin/planer');
  if (r.ok) { st.planer = r.planer; st.anvandare = r.anvandare || []; st.klienter = r.klienter || []; }
  const f = await api.admin.get('/admin/filmer'); if (f.ok) sattR2(!!f.r2);
  const m = await api.admin.get('/admin/config/passmall'); if (m.ok) st.mall = m.mall;
  if (r.ok) st.laddat = true; // först när mallen finns: annars börjar ett nytt pass med fel mall
}
export function passGlom() { st.laddat = false; anv = null; }
const plan = id => st.planer.find(p => p.id === id);
const klient = uid => st.klienter.find(k => k.id === uid);

// Standardmallen för nya pass (Haris 2026-12-17). Den sparade mallen (Spara som standardmall) går före den inbyggda.
const STANDARD_MALL = [
  { typ: 'samtal', titel: 'Inledande samtal', desc: '', minuter: 2, kategorier: ['Samtal'] },
  { typ: 'ovning', titel: 'Ball Mastery', desc: '', minuter: 10, kategorier: ['Uppvärmning', 'Bollkontroll'], ovningId: 'mall-uppvarmning' },
  { typ: 'ovning', titel: 'Koordinationsstege', desc: '', minuter: 10, kategorier: ['Koordination'], ovningId: 'ndedg2sghkn' },
  { typ: 'ovning', titel: '', desc: '', minuter: 10, kategorier: [] },
  { typ: 'ovning', titel: '', desc: '', minuter: 0, kategorier: [] },
  { typ: 'ovning', titel: '', desc: '', minuter: 0, kategorier: [] },
  { typ: 'samtal', titel: 'Avslutande samtal', desc: '', minuter: 2, kategorier: ['Samtal', 'Avslut'] },
];
const mall = () => JSON.parse(JSON.stringify(st.mall?.block?.length ? st.mall.block : STANDARD_MALL)).map(b => ({ ...b, id: nyttBlockId() }));
// Övningsbankens pass (oförändrat): samtal före och efter runt de valda övningarna
function bankMall(barn) {
  const b = barn || 'barnet';
  return [
    { typ: 'samtal', titel: 'Samtal före', desc: `Filma när du pratar med ${b}: hur känns det, vad ska vi jobba på i dag?`, minuter: 3 },
    { typ: 'ovning', titel: 'Uppvärmning med boll', desc: 'Touch på stället, driv, vändningar.', minuter: 10 },
    { typ: 'bedomning', titel: 'Konbana', desc: 'Fem koner, en meter mellan. Tur och retur. Tre försök, medeltiden sparas.', minuter: 6, varv: 3, fardighet: 'Dribbling & finter' },
    { typ: 'film', titel: 'Dagens moment', desc: 'Filma momentet ni jobbar med, så föräldern kan fortsätta hemma.', minuter: 20, fardighet: 'Första touch' },
    { typ: 'ovning', titel: 'Spel med moment', desc: 'Använd dagens moment i spelform.', minuter: 12 },
    { typ: 'samtal', titel: 'Samtal efter', desc: 'Filma: vad gick bra, vad tränar ni på hemma till nästa gång?', minuter: 3 },
  ];
}

// Från övningsbanken: ett nytt pass med de valda övningarna mellan samtalen före och efter, eller fler block i
// passet som redigeras. Passet sparas först när Haris trycker Spara.
export function passMedOvningar({ uid, barn, block }) {
  const m = bankMall(barn);
  st.redigerar = { titel: 'Pass med Haris', datum: new Date().toISOString().slice(0, 10), uid, barn, block: [m[0], ...block, m.at(-1)], delad: false, anteckning: '' };
}
export function passLaggTill(block) { if (st.redigerar) st.redigerar.block.push(...block); }
// Från Idag: ett pass som hör till en bokning (Carl 2026-11-24)
const MANK = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const bokPass = ({ uid, barn, datum, bokning, langd, fler = [] }) => ({ fler, titel: `Pass ${+datum.slice(8, 10)} ${MANK[+datum.slice(5, 7) - 1]}`, datum, uid, barn, bokning, langd: +langd || 60, block: mall(), delad: false, anteckning: '' });
export function passFranBokning(b) { st.redigerar = bokPass(b); }
export async function passSkapaFranBokning(b) {
  await passLadda(); // namnen på de andra spelarna
  const r = await sparaMedFler(bokPass(b));
  if (r.ok) { st.kor = { id: r.plan.id, i: 0 }; }
  return r;
}

export function passView(id, lage) {
  if (!st.laddat) { const rita = ui.kvar(); passLadda().then(() => { if (!document.querySelector('#passform')) rita(); }); return `<section class="panel"><p class="muted" style="margin:0">Hämtar pass…</p></section>`; }
  if (id === 'ny') {
    const k = lage ? klient(lage) : null;
    const forslag = { titel: 'Pass med Haris', datum: new Date().toISOString().slice(0, 10), uid: k?.id || '', barn: k?.barn || '', block: mall(), langd: 60, delad: false, anteckning: '' };
    return passForm(st.redigerar && !st.redigerar.id && (!lage || st.redigerar.uid === lage) ? st.redigerar : forslag);
  }
  if (id) {
    if (lage !== 'kor' && id !== 'ny') farskt(id); // inte i kör-läget: stoppuret får inte ritas om
    const p = plan(id);
    if (!p) return `<section><p class="muted">Passet hittades inte.</p><a class="btn secondary" href="#/admin/pass">Alla pass</a></section>`;
    return lage === 'kor' ? passKor(p) : passForm(st.redigerar?.id === id ? st.redigerar : JSON.parse(JSON.stringify(p)));
  }
  return `
  <section>
    <div class="section-head"><h2>Alla pass</h2><a class="btn" href="#/admin/pass/ny">+ Nytt pass</a></div>
    <p class="small muted">Ett pass per träningstillfälle. Enklast: gå in på klienten under Klienter och tryck Planera nytt pass.</p>
    ${st.planer.length ? `<ul class="list">${st.planer.map(p => `<li class="row"><a class="grow" href="#/admin/pass/${p.id}"><b>${esc(p.titel)}</b> · ${esc(p.barn || spelareNamn(p.uid))}<div class="small muted">${esc(p.datum)} · ${p.block.length} block · ${p.block.filter(b => b.klar).length} klara${p.delad ? ' · <span style="color:var(--brand)">delat</span>' : ''}</div></a><a class="film" href="#/admin/pass/${p.id}/kor">▶ Kör</a></li>`).join('')}</ul>` : '<p class="muted">Inga pass än.</p>'}
  </section>`;
}
// passet hämtas om när sidan öppnas (högst var 5:e sekund), så att förälderns kommentarer syns direkt
const hamtadNar = {};
let ritarOm = false;
function farskt(id) {
  if (ritarOm || Date.now() - (hamtadNar[id] || 0) < 1500) return;
  hamtadNar[id] = Date.now();
  api.admin.get(`/admin/plan/${id}`).then(r => {
    if (!r.ok) return;
    const i = st.planer.findIndex(x => x.id === id);
    const gammal = i >= 0 ? st.planer[i] : null;
    if (gammal && JSON.stringify(gammal.svar || []) === JSON.stringify(r.plan.svar || []) && gammal.uppdaterad === r.plan.uppdaterad) return;
    if (gammal && String(r.plan.uppdaterad) < String(gammal.uppdaterad)) return; // vår kopia är nyare (sparad efter hämtningen)
    if (i >= 0) st.planer[i] = r.plan; else st.planer.unshift(r.plan);
    if (st.redigerar?.id === id) st.redigerar.svar = r.plan.svar;
    if (location.hash.startsWith(`#/admin/pass/${id}`) && !st.rec && !document.activeElement?.matches?.('input,textarea')) { if (document.querySelector('#passform')) st.redigerar = lasForm(); ritarOm = true; try { ui.route(); } finally { ritarOm = false; } }
  });
}
const spelareNamn = uid => { const k = klient(uid); if (k) return k.barn; const u = st.anvandare.find(x => x.uid === uid); return u ? (u.barn || u.namn || u.email) : ''; };

// Planerad och återstående tid högst upp (Haris 2026-12-17)
const planTidHtml = (summa, langd) => {
  const kvar = langd - summa;
  return `<span>Planerat <b>${summa} min</b></span><span>${kvar >= 0 ? `Kvar <b>${kvar} min</b>` : `<b class="over">Över med ${-kvar} min</b>`}</span><span class="muted">av ${langd} min</span>`;
};
const IK = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IK_FLUPP = IK('<path d="M12 19V5M6 11l6-6 6 6"/>'), IK_FLNER = IK('<path d="M12 5v14M6 13l6 6 6-6"/>'), IK_NER = IK('<path d="M6 9l6 6 6-6"/>'), IK_BORT = IK('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>');
const harData = b => !!(b.tider?.length || b.resultat || b.media?.length || b.film || b.kommentar || b.klar);
const erTom = b => !String(b.titel || '').trim() && !harData(b);
const kommentarer = (p, b) => !p.id ? [] : (plan(p.id)?.svar || p.svar || []).filter(x => (x.blockId || '') === (b.id || ''));
// Dokumentationen från ett genomfört pass (Haris 2026-12-18): film, ljud, bilder, tider och resultat visas när momentet
// öppnas, så att passet går att granska utan att köra det igen. Bara visning, inget ändras.
const dokRad = m => {
  const namn = esc(m.namn || (m.typ === 'audio' ? 'Ljud' : m.typ === 'image' ? 'Bild' : 'Film'));
  const nar = esc((m.t || '').slice(0, 16).replace('T', ' '));
  const spelare = !m.url ? '<p class="small muted" style="margin:4px 0 0">Filen ligger inte på servern (laddades aldrig upp).</p>'
    : m.typ === 'audio' ? `<audio controls preload="none" src="${esc(m.url)}" style="width:100%;margin-top:6px"></audio>`
    : m.typ === 'image' ? `<img src="${esc(m.url)}" alt="${namn}" loading="lazy" style="width:100%;max-height:50vh;object-fit:contain;border-radius:10px;margin-top:6px">`
    : `<video controls playsinline preload="none" src="${esc(m.url)}" ${m.poster ? `poster="${esc(m.poster)}"` : ''} style="width:100%;max-height:50vh;border-radius:10px;margin-top:6px;background:#000"></video>`;
  return `<li class="dok-rad"><div class="small"><b>${m.typ === 'audio' ? '🎙' : m.typ === 'image' ? '📷' : '🎥'} ${namn}</b>${nar ? ` <span class="muted">· ${nar}</span>` : ''}</div>${spelare}</li>`;
};
function dokHtml(b) {
  const media = blockMedia(b);
  const tider = b.tider?.length ? `<p class="small" style="margin:6px 0 0">⏱ Tider: ${b.tider.map(t => `<b>${fmtSek(t.sek)}</b>`).join(', ')}</p>` : '';
  const res = b.resultat ? `<p class="small" style="margin:6px 0 0">📊 <b>${esc(b.resultat.namn || 'Bedömning')}</b>: medel <b>${fmtSek(b.resultat.medel)}</b>, bäst ${fmtSek(b.resultat.bast)}<br><span class="muted">${(b.resultat.varv || []).map(fmtSek).join(' · ')}${b.resultat.jamfor ? ` · ${esc(b.resultat.jamfor)}` : ''}</span></p>` : '';
  if (!media.length && !tider && !res) return '';
  return `<div class="dok"><div class="small muted" style="margin-top:4px">Dokumentation</div>${tider}${res}${media.length ? `<ul class="list dok-lista" style="margin:0">${media.map(dokRad).join('')}</ul>` : ''}</div>`;
}
const passDok = p => {
  const media = p.id ? (plan(p.id)?.media || p.media || []) : [];
  return media.length ? `<details class="panel pant-ruta" style="margin-top:14px"><summary><b>Inspelningar från hela passet</b> <span class="small muted">· ${media.length}</span><span class="bh-pil" aria-hidden="true">${IK_NER}</span></summary><ul class="list dok-lista" style="margin:8px 0 0">${media.map(dokRad).join('')}</ul></details>` : '';
};
// Ett block: ihopfällt visas nummer, namn, kategorier, minuter och en kommentarsikon. Öppet visas fyra fält.
// Gamla blocktyper, färdighetstaggen, mål och försök ligger kvar osynliga i det sparade blocket.
function blockRad(p, b, i) {
  const open = st.oppetI === i, kom = kommentarer(p, b), nyast = kom.at(-1);
  const kat = (b.kategorier || []).join(' · ');
  return `<div class="bl blockrad ${open ? 'open' : ''}" data-i="${i}" data-typ="${esc(b.typ)}" data-ov="${esc(b.ovningId || '')}" data-byt="${b.nyKoppling ? '1' : ''}" data-forra="${esc(b.forraOvning || '')}">
    <div class="bl-rad">
      <button type="button" class="blockhuvud" data-action="pass-oppna" data-i="${i}" aria-expanded="${open}">
        <span class="num">${i + 1}</span>
        <span class="bh-text"><b class="bh-titel ${b.titel ? '' : 'muted'}">${esc(b.titel || 'Individuellt moment')}</b><span class="small muted bh-kat">${esc(kat)}</span></span>
        <span class="bh-min small muted">${+b.minuter ? `${+b.minuter} min` : '– min'}</span>
        ${blockMedia(b).length ? `<span class="bh-kom" title="Inspelningar på momentet">🎞${blockMedia(b).length}</span>` : ''}
        ${kom.length ? `<span class="bh-kom ${nyast?.av === 'foralder' ? 'ny' : ''}" title="Kommentarer på momentet">💬${kom.length}</span>` : ''}
        <span class="bh-pil" aria-hidden="true">${IK_NER}</span>
      </button>
      <div class="bh-knappar"><button type="button" class="ikonknapp" data-action="pass-upp" data-i="${i}" aria-label="Flytta upp">${IK_FLUPP}</button><button type="button" class="ikonknapp" data-action="pass-ner" data-i="${i}" aria-label="Flytta ner">${IK_FLNER}</button>${erTom(b) ? `<button type="button" class="ikonknapp" data-action="pass-bort" data-i="${i}" aria-label="Ta bort blocket">${IK_BORT}</button>` : ''}</div>
    </div>
    <div class="blockkropp" ${open ? '' : 'hidden'}>
      <div class="field"><label>Momentets namn</label><input type="text" data-b="titel" value="${esc(b.titel || '')}" placeholder="Individuellt moment" maxlength="80" autocomplete="off">
        <div class="forslag" hidden></div>${OVNINGSTYPER.includes(b.typ) ? '<div class="koppling small muted"></div>' : ''}</div>
      ${kategoriVal(b)}
      <div class="field"><label>Tid, minuter</label><input type="number" data-b="minuter" value="${+b.minuter || ''}" placeholder="0" min="0" max="120" inputmode="numeric" style="max-width:120px"></div>
      <div class="field"><label>Beskrivning (frivilligt)</label><textarea data-b="desc" rows="2">${esc(b.desc || '')}</textarea></div>
      ${dokHtml(b)}
      ${kom.length ? trad(p, b.id) : ''}
      ${erTom(b) ? '' : `<button type="button" class="ikonknapp text" style="justify-self:start" data-action="pass-bort" data-i="${i}">${IK_BORT}<span>Ta bort blocket</span></button>`}
    </div>
  </div>`;
}

function passForm(p) {
  st.redigerar = p;
  // raden «Övning: …» under namnet fylls i när sidan finns och banken är hämtad
  setTimeout(() => hamtaBank().then(() => document.querySelectorAll('#passform .blockrad').forEach(ritaKoppling)), 0);
  const langd = +p.langd || 60;
  const tillbaka = p.uid && klient(p.uid) ? `/admin/klient/${p.uid}` : '/admin/pass';
  return `
  <section>
    <a class="back" href="#${tillbaka}">‹ ${p.uid && klient(p.uid) ? esc(klient(p.uid).barn) : 'Alla pass'}</a>
    <h1>${p.id ? 'Redigera pass' : 'Nytt pass'}</h1>
    <form data-form="pass-spara" id="passform">
      <div class="panel passtopp">
        <div class="field"><label for="puid">Spelare</label>
        <select id="puid" name="uid">
          ${st.klienter.length ? st.klienter.map(k => `<option value="${k.id}" ${p.uid === k.id ? 'selected' : ''}>${esc(k.barn || '?')} · ${esc(k.foralder || '')} (nivå ${k.niva})</option>`).join('') : ''}
          ${st.anvandare.length ? `<optgroup label="Gamla konton">${st.anvandare.map(u => `<option value="${u.uid}" ${p.uid === u.uid ? 'selected' : ''}>${esc(u.barn || '?')} · ${esc(u.email)}</option>`).join('')}</optgroup>` : ''}
          ${!st.klienter.length && !st.anvandare.length ? '<option value="">Inga klienter än, lägg in en under Klienter först</option>' : ''}
        </select></div>
        ${flerSpelare(p)}
        <div class="passtopp-rad">
          <div class="field grow"><label for="ptitel">Titel</label><input type="text" id="ptitel" name="titel" value="${esc(p.titel)}"></div>
          <div class="field"><label for="pdatum">Datum</label><input type="date" id="pdatum" name="datum" value="${esc(p.datum)}"></div>
          <div class="field" style="width:92px"><label for="plangd">Längd, min</label><input type="number" id="plangd" name="langd" value="${langd}" min="10" max="480" inputmode="numeric"></div>
        </div>
        <div class="plantid" id="plantid">${planTidHtml(p.block.reduce((n, b) => n + (+b.minuter || 0), 0), langd)}</div>
      </div>
      <div class="list" id="blocklista">${p.block.map((b, i) => blockRad(p, b, i)).join('')}</div>
      ${passDok(p)}
      <div class="chips" style="margin-top:10px"><button type="button" class="chip brand" data-action="pass-nytt-block">+ Nytt block</button><button type="button" class="chip" data-action="pass-bank">+ 📚 Ur övningsbanken</button></div>
      <details class="panel pant-ruta" style="margin-top:14px"><summary><b>Anteckning till föräldern</b>${p.anteckning ? ' <span class="small muted">· ifylld</span>' : ''}<span class="bh-pil" aria-hidden="true">${IK_NER}</span></summary><div class="field" style="margin:10px 0 0"><textarea id="pant" name="anteckning" aria-label="Anteckning till föräldern" placeholder="Det här såg jag i dag, det här tränar ni på hemma…">${esc(p.anteckning || '')}</textarea></div></details>
      ${p.id ? `<details class="panel" style="margin-top:10px" ${kommentarer(p, { id: '' }).length ? 'open' : ''}><summary><b>Kommentarer om passet${kommentarer(p, { id: '' }).length ? ` (${kommentarer(p, { id: '' }).length})` : ''}</b></summary>${trad(p, '')}</details>${kanslaPanel(p)}` : ''}
      <label class="toggle"><input type="checkbox" name="delad" ${p.delad ? 'checked' : ''}><span><b>Delat med föräldern</b><small>Passet med tider, bedömningar, filmer, ljud och anteckning syns i förälderns app under Träna med Haris och Utveckling.</small></span></label>
      <details class="mall-val" style="margin-top:10px"><summary class="small muted">Standardmall för nya pass</summary>
        <p class="small muted" style="margin:6px 0">Nya pass börjar med de block som står här nu: namn, kategorier, tid och beskrivning. Resultat, filmer och kommentarer följer inte med.</p>
        <div class="chips"><button type="button" class="chip brand" data-action="pass-spara-mall">💾 Spara blocken som standardmall</button><button type="button" class="chip" data-action="pass-aterstall-mall">Återställ ursprungsmallen</button></div></details>
      <div class="btn-row two" style="margin-top:12px">
        <button class="btn grad" type="submit">Spara</button>
        ${p.id ? `<a class="btn secondary" href="#/admin/pass/${p.id}/kor">▶ Kör passet</a>` : ''}
      </div>
      ${p.id ? `<p class="small"><a data-action="pass-radera" data-id="${p.id}" href="#${tillbaka}">Ta bort passet</a></p>` : ''}
    </form>
  </section>`;
}

// Samma pass för flera spelare (Haris 2026-12-13: "planera pass för två pers men kan ej välja båda"). Varje spelare
// får ett eget pass med samma block när Haris trycker Spara, så att filmer, tider och bedömningar hamnar på rätt spelare.
function flerSpelare(p) {
  const andra = st.klienter.filter(k => k.id !== p.uid);
  if (!andra.length) return '';
  const valda = p.fler || [];
  return `<details class="field fler-spelare" ${valda.length ? 'open' : ''}>
    <summary>👥 ${p.id ? 'Samma pass för fler spelare' : 'Fler spelare i passet'}${valda.length ? ` (${valda.length} vald${valda.length > 1 ? 'a' : ''})` : ''}</summary>
    <p class="small muted" style="margin:6px 0">Varje spelare får ett eget pass med samma block när du sparar. Då hamnar filmer, tider och bedömningar på rätt spelare.</p>
    <div class="fler-lista">${andra.map(k => `<label class="chip"><input type="checkbox" name="fler" value="${k.id}" ${valda.includes(k.id) ? 'checked' : ''}> ${esc(k.barn || '?')}</label>`).join('')}</div>
  </details>`;
}
// Kopian till en annan spelare: blocken utan det som hör till ett genomfört pass
const nyttBlockId = () => Math.random().toString(36).slice(2, 8);
function kopiaFor(p, uid) {
  const block = p.block.map(({ id, klar, tider, resultat, media, film, kommentar, nyKoppling, forraOvning, ...b }) => ({ ...b, id: nyttBlockId() }));
  return { titel: p.titel, datum: p.datum, bokning: p.bokning, langd: p.langd, uid, barn: klient(uid)?.barn || spelareNamn(uid), block, delad: p.delad, anteckning: p.anteckning, grupp: p.grupp };
}
// De andra spelarnas pass i samma grupp (eller, för pass utan grupp, samma dag och rubrik), så att Haris kan ta tid
// på alla i samma övning utan att gå ur Kör-läget (Haris 2026-12-13: "Skulle ta tid på båda idag men blev sådär")
function syskon(p) {
  // utan grupp räknas bara pass på samma bokade tid: Majken har ett eget pass samma dag med samma rubrik (Haris 2026-12-16)
  const tid = q => (q.bokning ? `${q.bokning.v}/${q.bokning.slot}` : '');
  return (st.planer || []).filter(x => x.id !== p.id && x.uid !== p.uid && (p.grupp ? x.grupp === p.grupp : !x.grupp && x.datum === p.datum && x.titel === p.titel && tid(x) === tid(p)));
}
function spelarVaxlare(p, i) {
  const andra = syskon(p);
  if (!andra.length) return '';
  const alla = [p, ...andra].sort((a, b) => String(a.barn || '').localeCompare(String(b.barn || ''), 'sv'));
  return `<div class="spelar-vaxlare" role="group" aria-label="Spelare">${alla.map(x => {
    const bx = x.block[i], klar = bx && (bx.tider?.length || bx.resultat || bx.klar);
    const nm = x.barn || `Spelare ${alla.indexOf(x) + 1}`;
    return x.id === p.id ? `<span class="chip on" aria-current="true">${esc(nm)}${klar ? ' ✓' : ''}</span>`
      : `<button type="button" class="chip" data-action="pass-byt-spelare" data-plan="${x.id}">${esc(nm)}${klar ? ' ✓' : ''}</button>`;
  }).join('')}</div>`;
}

// Kommentarerna på ett moment (blockId '' = passet i stort): Haris och föräldern (Carl 2026-11-24)
function trad(p, blockId) {
  const lista = (plan(p.id)?.svar || p.svar || []).filter(x => (x.blockId || '') === blockId);
  return `<div class="trad">${lista.length ? `<ul class="svar-lista small">${lista.map(x => `<li class="${x.av}"><b>${esc(x.namn)}</b> <span class="muted">${esc(fmtIso(x.t?.slice(0, 10)))}</span><div>${esc(x.text)}</div>${x.av === 'haris' ? `<a class="small muted" href="#" data-action="pass-svar-bort" data-plan="${p.id}" data-sid="${x.id}">Ta bort</a>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="svar-form"><input type="text" id="svar-${blockId || 'pass'}" placeholder="${lista.some(x => x.av === 'foralder') ? 'Svara föräldern…' : blockId ? 'Kommentar på momentet…' : 'Kommentar om passet…'}" maxlength="1000"><button type="button" class="film" data-action="pass-svar" data-plan="${p.id}" data-block="${blockId}">Skicka</button></div></div>`;
}
// Känslan från passet: Haris röst om hur passet kändes, sparas på passet (Carl 2026-11-24: "bara att Haris samlar en
// voiceover för en känsla han vill ha från passet")
function kanslaPanel(p) {
  const rec = st.rec?.blockId === 'kansla' ? st.rec : null;
  const media = plan(p.id)?.media || [];
  return `<div class="panel brand" style="margin-top:10px">
    <div class="section-head"><h3 style="margin:0">🎙 Känslan från passet</h3><span class="small muted">${media.length ? `${media.length} inspelad${media.length > 1 ? 'e' : ''}` : ''}</span></div>
    <p class="small muted" style="margin:4px 0 8px">Säg med egna ord hur passet kändes. Föräldern hör det överst i passet när du delat det.</p>
    <button type="button" class="btn ${rec ? 'rec on' : 'secondary'} block" data-action="pass-kansla" data-plan="${p.id}" ${kanSpelaInLjud() ? '' : 'disabled'}>${rec ? `<i class="rec-dot"></i> Stoppa <span id="recTid">0:00</span>` : '🎙 Spela in'}</button>
    ${media.length ? `<ul class="list small" style="margin-top:8px">${media.map(m => `<li class="row media-rad" data-mid="${m.id}"><span class="grow">${m.typ === 'audio' ? '🎙' : '🎥'} ${esc(m.namn || 'Inspelning')}<div class="muted">${m.url ? 'uppladdad' : 'väntar på uppladdning'}</div></span>${uppKnapp(m, p.id, '')}<button type="button" class="film" data-action="pass-spela" data-mid="${m.id}" data-typ="${m.typ}" data-url="${esc(m.url || '')}">Spela</button>${bortKnapp(m, p.id, '')}</li>`).join('')}</ul>` : ''}
  </div>`;
}

function lasForm() {
  const p = st.redigerar;
  const fd = new FormData($('#passform'));
  const block = $$('#blocklista .blockrad').map(row => {
    const i = +row.dataset.i, g = p.block[i] || {};
    const v = k => row.querySelector(`[data-b=${k}]`)?.value;
    // Bara de fyra synliga fälten läses. Typ, färdighetstagg, mål, försök, resultat och inspelningar ligger kvar som de var.
    const titel = v('titel') ?? g.titel ?? '';
    const ut = { ...g, titel, desc: v('desc') ?? g.desc ?? '', minuter: +v('minuter') || 0,
      kategorier: KATEGORIER.filter(k => row.querySelector(`input[data-kat="${k}"]`)?.checked),
      ovningId: row.dataset.ov || '', nyKoppling: !!row.dataset.byt, forraOvning: row.dataset.forra || '' };
    // En bedömning följer sitt eget namn ("Vad mäts?"), inte blockets rubrik: byts rubriken låses det gamla namnet
    if (g.titel && titel !== g.titel && !g.bedNamn && (g.resultat || g.typ === 'bedomning')) ut.bedNamn = g.resultat?.namn || g.titel;
    return ut;
  });
  const uid = fd.get('uid') || p.uid;
  const fler = fd.getAll('fler').filter(x => x && x !== uid);
  return { ...p, uid, fler, barn: klient(uid)?.barn || spelareNamn(uid) || p.barn, titel: fd.get('titel'), datum: fd.get('datum'), langd: +fd.get('langd') || 60, anteckning: fd.get('anteckning'), delad: fd.get('delad') === 'on', block };
}

/* ---------- kör-läget ---------- */

// Ett block i taget med stora knappar. Fem verktyg i en rad på varje block (Haris 2026-12-16): Filma, Ljud, Tid,
// Bedöm och Notera. Man behöver inte välja i förväg hur ett moment ska dokumenteras.
function passKor(p) {
  const i = Math.min(st.kor?.id === p.id ? st.kor.i : 0, p.block.length - 1);
  st.kor = { id: p.id, i };
  const b = p.block[i];
  if (!b) return `<section><p class="muted">Passet har inga block.</p></section>`;
  const [ic, typ] = TYP[b.typ] || ['', ''];
  // gamla block av typen Tidtagning/Bedömning öppnar sitt stoppur direkt, som förut
  const aktiv = st.verktyg[b.id] ?? (b.typ === 'tid' ? 'tid' : b.typ === 'bedomning' ? 'bed' : '');
  const rec = st.rec?.blockId === b.id ? st.rec : null;
  const media = blockMedia(b);
  const antal = { film: media.filter(m => m.typ === 'video').length, ljud: media.filter(m => m.typ === 'audio').length, bild: media.filter(m => m.typ === 'image').length, tid: b.tider?.length || 0, bed: b.resultat ? 1 : 0, text: b.kommentar ? 1 : 0 };
  const vk = (v, ikon, namn, n, atr = '', klass = '') => `<button type="button" class="vk ${klass}" ${atr}><span class="vk-ik">${ikon}</span><span class="vk-namn">${namn}</span>${n ? `<i class="vk-n">${v === 'bed' || v === 'text' ? '✓' : n}</i>` : ''}</button>`;
  const vv = (v, ikon, namn, n) => vk(v, ikon, namn, n, `data-action="pass-verktyg" data-v="${v}" data-block="${b.id}"`, aktiv === v ? 'on' : '');
  const verktyg = `<div class="verktyg">
    ${kanKomprimera()
      ? vk('film', '🎥', 'Filma', antal.film, `data-action="pass-filma" data-kalla="kamera" data-block="${b.id}"`)
      : `<label class="vk" for="passfilm"><span class="vk-ik">🎥</span><span class="vk-namn">Filma</span>${antal.film ? `<i class="vk-n">${antal.film}</i>` : ''}</label>`}
    <label class="vk" for="passbild"><span class="vk-ik">📷</span><span class="vk-namn">Bild</span>${antal.bild ? `<i class="vk-n">${antal.bild}</i>` : ''}</label>
    ${vk('ljud', '🎙', rec ? '<span id="recTid">0:00</span>' : 'Ljud', rec ? 0 : antal.ljud, `data-action="pass-ljud" data-block="${b.id}" ${kanSpelaInLjud() ? '' : 'disabled title="Mikrofonen stöds inte här"'}`, rec ? 'on rec' : '')}
    ${vv('tid', '⏱', 'Tid', antal.tid)}
    ${vv('bed', '📊', 'Bedöm', antal.bed)}
    ${vv('text', '📝', 'Notera', antal.text)}
  </div><input type="file" id="passbild" accept="image/*" hidden data-plan="${p.id}" data-block="${b.id}">${kanKomprimera() ? '' : `<input type="file" id="passfilm" accept="video/*" capture="environment" hidden data-plan="${p.id}" data-block="${b.id}">`}`;
  let kropp = '';
  if (aktiv === 'tid') {
    const bast = b.tider?.length ? Math.min(...b.tider.map(t => t.sek)) : null;
    kropp += `<div class="panel stopur" data-id="${b.id}" data-lage="en">
      <div class="stopur-topp"><b>⏱ Tidtagning</b><label class="small">mål <input type="number" id="stopmal" value="${b.mal || ''}" placeholder="0" min="0" inputmode="numeric"> s</label></div>
      <div class="stopur-klocka" id="stopurKlocka">0.0</div>
      <div class="btn-row two"><button class="btn grad" id="stopurKnapp">Starta</button><button class="btn secondary" id="stopurLas" disabled>Lås tiden</button></div>
      ${b.tider?.length ? `<p class="small" style="margin:10px 0 0">Låsta: ${b.tider.map(t => `<b>${fmtSek(t.sek)}</b>`).join(', ')}${bast != null && b.mal && bast <= b.mal ? ' ⭐' : ''}</p>` : ''}
    </div>`;
  } else if (b.tider?.length) {
    kropp += `<p class="small" style="margin:0 0 8px">⏱ Låsta tider: ${b.tider.map(t => `<b>${fmtSek(t.sek)}</b>`).join(', ')}</p>`;
  }
  const bedNamn = b.bedNamn || b.titel;
  if (b.resultat) {
    kropp += `<div class="panel brand">
      <div class="eyebrow">Låst bedömning · ${esc(b.resultat.namn || bedNamn)}</div>
      <div class="bed-resultat"><b>${fmtSek(b.resultat.medel)}</b><span>medel av ${b.resultat.varv.length} försök · bäst ${fmtSek(b.resultat.bast)}</span></div>
      <p class="small muted" style="margin:6px 0 10px">${b.resultat.varv.map(fmtSek).join(' · ')}${b.resultat.jamfor ? ` · ${esc(b.resultat.jamfor)}` : ''}</p>
      <button class="btn secondary block" data-action="pass-bed-igen" data-block="${b.id}">Mät igen</button>
    </div>`;
  } else if (aktiv === 'bed' || (st.varv[b.id] || []).length) {
    const varv = st.varv[b.id] || [];
    const medel = varv.length ? varv.reduce((a, x) => a + x, 0) / varv.length : 0;
    // namnen på det som mätts förut på samma spelare, så att samma moment får samma namn
    const namnen = [...new Set(st.planer.filter(x => x.uid === p.uid).flatMap(x => x.block.filter(y => y.resultat).map(y => y.resultat.namn || y.bedNamn || y.titel)))];
    kropp += `<div class="panel stopur" data-id="${b.id}" data-lage="varv">
      <div class="stopur-topp"><label class="small grow">Vad mäts? <input type="text" id="bednamn" list="bednamnlista" value="${esc(bedNamn)}" maxlength="60"><datalist id="bednamnlista">${namnen.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label><label class="small">försök <input type="number" id="bedvarv" value="${b.varv || 3}" min="1" max="10" inputmode="numeric"></label></div>
      <div class="small muted">Försök ${Math.min(varv.length + 1, b.varv || 3)} av ${b.varv || 3}. Starta när ${esc(p.barn || 'spelaren')} går, stoppa i mål. Varje stopp blir ett försök. Jämförelsen går på namnet ovan.</div>
      <div class="stopur-klocka" id="stopurKlocka">0.0</div>
      <div class="btn-row two"><button class="btn grad" id="stopurKnapp">Starta</button><button class="btn secondary" id="stopurNoll">Nollställ</button></div>
      <div class="varv-lista">${varv.map((v, n) => `<span class="chip">${n + 1}: ${fmtSek(v)}</span>`).join('') || '<span class="small muted">Inga försök än.</span>'}</div>
      ${varv.length ? `<p class="small" style="margin:6px 0 10px">Medel så länge: <b>${fmtSek(medel)}</b> · bäst ${fmtSek(Math.min(...varv))}</p>` : ''}
      <div class="btn-row two"><button class="btn secondary" data-action="pass-varv-bort" data-block="${b.id}" ${varv.length ? '' : 'disabled'}>Ta bort sista</button><button class="btn grad" data-action="pass-bed-las" data-block="${b.id}" ${varv.length ? '' : 'disabled'}>Lås bedömningen</button></div>
    </div>`;
  }
  if (b.typ === 'ovning' || b.typ === 'text') {
    if (b.ovningId && !bankNu()) hamtaBank().then(ui.kvar());
    const o = b.ovningId && ovning(b.ovningId);
    kropp = `<div class="panel"><p class="small muted" style="margin:0">${esc(b.desc || 'Kör övningen och bocka av när ni är klara.')}</p>${o?.film ? `<div style="margin-top:10px">${klippHtml(o)}</div>` : ''}</div>` + kropp;
  }
  return `
  <a class="back" href="#/admin/pass/${p.id}">‹ ${esc(p.titel)}</a>
  <section>
    <div class="eyebrow">${ic} ${typ} · block ${i + 1} av ${p.block.length}${p.barn ? ` · ${esc(p.barn)}` : ''}</div>
    <h1>${esc(b.titel)}</h1>
    ${b.desc && b.typ !== 'ovning' && b.typ !== 'text' ? `<p class="muted">${esc(b.desc)}</p>` : ''}
    <div class="progress"><i style="width:${Math.round((i + 1) / p.block.length * 100)}%"></i></div>
    ${spelarVaxlare(p, i)}
  </section>
  <section>${verktyg}</section>
  ${kropp ? `<section>${kropp}</section>` : ''}
  <section>${inspelningar(p, b, rec, media)}</section>
  ${aktiv === 'text' || b.kommentar ? `<section class="panel"><div class="field" style="margin:0"><label for="pkom">Kommentar till föräldern</label><textarea id="pkom" data-block="${b.id}" placeholder="Vad såg du?">${esc(b.kommentar || '')}</textarea></div></section>` : ''}
  <section class="btn-row two">
    <button class="btn secondary" data-action="pass-steg" data-d="-1" ${i === 0 ? 'disabled' : ''}>‹ Förra</button>
    ${i < p.block.length - 1 ? `<button class="btn grad" data-action="pass-steg" data-d="1">${b.klar ? 'Nästa ›' : 'Klar, nästa ›'}</button>` : `<button class="btn grad" data-action="pass-avsluta">Avsluta passet</button>`}
  </section>`;
}

// Det som redan spelats in på blocket (även den gamla enkla filmen)
function blockMedia(b) {
  const media = (b.media || []).slice();
  if (b.film && !media.some(m => m.id === b.film.filmId)) media.unshift({ id: 'film', typ: 'video', namn: b.film.namn, t: b.film.t, url: b.film.url, gammal: true, filmId: b.film.filmId });
  return media;
}

// Ta bort en inspelning direkt efteråt (Haris 2026-12-11). Två tryck, som Ta bort passet. Inte den gamla b.film.
// Servern låter filen ligga kvar om Träna själv eller en övning använder den.
const bortKnapp = (m, planId, blockId) => m.id === 'film' ? '' : `<button type="button" class="film" data-action="pass-media-bort" data-plan="${planId}" data-block="${blockId}" data-mid="${m.id}">Ta bort</button>`;
// Ladda upp en inspelning som ligger kvar i appen (t.ex. filmad innan lagringen var på)
const uppKnapp = (m, planId, blockId) => !m.url && r2Pa() ? `<button type="button" class="film" data-action="pass-ladda-upp" data-plan="${planId}" data-block="${blockId}" data-mid="${m.id}">Ladda upp</button>` : '';

// Förloppet och listan över det som spelats in på blocket. Knapparna sitter i verktygsraden högst upp.
function inspelningar(p, b, rec, media) {
  const forsta = b.typ === 'samtal' || b.typ === 'film';
  const hint = rec ? 'Spelar in… prata på, tryck Stoppa (mikrofonknappen) när ni är klara.' : forsta && !media.length ? 'Tryck Filma så öppnas kameran direkt. Filmen sparas på spelaren och delas med föräldern.' : '';
  return `<div class="progress" hidden id="passbar"><i style="width:0%"></i></div>
    <p class="small muted" id="passhint" style="margin:0 0 6px">${hint}</p>
    ${kanKomprimera() ? `<p class="small" style="margin:0 0 6px"><a href="#" data-action="pass-filma" data-kalla="bibliotek" data-block="${b.id}">Välj en film från telefonen i stället ›</a></p>` : ''}
    ${media.length ? `<ul class="list small">${media.map(m => `<li class="row media-rad" data-mid="${m.id}"><span class="grow"><b>${m.typ === 'audio' ? '🎙' : m.typ === 'image' ? '📷' : '🎥'} ${esc(m.namn || m.typ)}</b><div class="muted">${esc((m.t || '').slice(0, 16).replace('T', ' '))} · ${m.url ? 'uppladdad' : 'väntar på uppladdning'}</div></span>
      ${m.id !== 'film' && m.typ !== 'image' ? uppKnapp(m, p.id, b.id) : ''}
      ${m.typ === 'image' && m.url ? `<img src="${esc(m.url)}" alt="" style="grid-column:1/-1;width:100%;max-height:40vh;object-fit:contain;border-radius:10px;margin-top:6px">` : ''}
      ${m.typ === 'image' ? '' : m.url || m.id !== 'film' ? `<button class="film" data-action="pass-spela" data-mid="${m.id}" data-typ="${m.typ}" data-url="${esc(m.url || '')}">Spela</button>` : ''}
      ${bortKnapp(m, p.id, b.id)}
      ${m.typ === 'video' && m.url && !m.filmId ? `<button class="film" data-action="pass-till-bibliotek" data-block="${b.id}" data-mid="${m.id}">Till Träna själv</button>` : m.filmId ? '<span class="small muted">i biblioteket</span>' : ''}</li>`).join('')}</ul>` : ''}`;
}

async function sparaPlan(p) {
  const r = p.id ? await api.admin.put(`/admin/plan/${p.id}`, p) : await api.admin.post('/admin/plan', p);
  // en ny övning kan ha registrerats när passet sparades
  if (r.ok) { anv = null; anvForsok = 0; }
  const nya = r.ok ? r.plan.block.filter(b => b.ovningId && !ovning(b.ovningId)) : [];
  if (nya.length) { for (const b of nya) bankNy(b.ovningId, b.titel.trim()); bankLaddaOm(); }
  if (r.ok) { const i = st.planer.findIndex(x => x.id === r.plan.id); if (i >= 0) st.planer[i] = r.plan; else st.planer.unshift(r.plan); }
  return r;
}

// Ett pass per spelare: det första sparas, sedan en kopia till var och en av de övriga (p.fler)
async function sparaMedFler(p) {
  const { fler = [], ...plan1 } = p;
  if (fler.length && !plan1.grupp) plan1.grupp = 'g' + nyttBlockId();
  const r = await sparaPlan(plan1);
  if (!r.ok) return r;
  const fel = [];
  // kopiorna får samma övnings-id som det första passet fick när det sparades
  const kalla = { ...plan1, block: plan1.block.map((b, i) => ({ ...b, ovningId: r.plan.block[i]?.ovningId || '' })) };
  for (const uid of fler) { const k = await sparaPlan(kopiaFor(kalla, uid)); if (!k.ok) fel.push(klient(uid)?.barn || uid); }
  return { ...r, fler, fel };
}

// Stoppuret: läge "en" låser en tid (tidtagning), läge "varv" samlar försök till en bedömning.
export function passStopur() {
  clearInterval(tick);
  if (st.rec) { const t = $('#recTid'); if (t) st.rec.h = setInterval(() => { t.textContent = fmtKlocka(Date.now() - st.rec.start); }, 500); }
  const box = $('.stopur'), klocka = $('#stopurKlocka'), knapp = $('#stopurKnapp');
  if (!box || !knapp) return;
  const varvLage = box.dataset.lage === 'varv';
  const las = $('#stopurLas'), noll = $('#stopurNoll');
  let running = false, start = 0, acc = 0;
  const draw = () => { const t = (acc + (running ? Date.now() - start : 0)) / 1000; klocka.textContent = t.toFixed(1); };
  knapp.onclick = () => {
    if (running) {
      acc += Date.now() - start; running = false;
      if (varvLage) {
        const id = box.dataset.id; (st.varv[id] = st.varv[id] || []).push(Math.round(acc / 100) / 10); acc = 0;
        ui.route(); return;
      }
      knapp.textContent = 'Fortsätt'; if (las) las.disabled = acc < 500;
    } else { start = Date.now(); running = true; knapp.textContent = 'Stoppa'; if (las) las.disabled = true; }
    draw();
  };
  if (noll) noll.onclick = () => { running = false; acc = 0; knapp.textContent = 'Starta'; draw(); };
  if (las) las.onclick = async () => {
    if (running || acc < 500) return;
    const p = plan(st.kor.id), b = p.block.find(x => x.id === box.dataset.id);
    taKommentar(b);
    (b.tider = b.tider || []).push({ sek: Math.round(acc / 100) / 10, t: new Date().toISOString() }); b.klar = true;
    const r = await sparaPlan(p); ui.toast(r.ok ? `Tiden ${fmtSek(b.tider.at(-1).sek)} är låst` : `Gick inte: ${r.fel}`); ui.route();
  };
  tick = setInterval(draw, 100);
  // mål, försök och vad som mäts hålls i blocket medan man skriver, så inget försvinner när sidan ritas om
  const blk = () => plan(st.kor?.id)?.block.find(x => x.id === box.dataset.id);
  const bind = (id, fn) => { const e = $(id); if (e) e.oninput = () => { const b = blk(); if (b) fn(b, e.value); }; };
  bind('#stopmal', (b, v) => { b.mal = Math.max(0, Math.round(+v || 0)); });
  bind('#bedvarv', (b, v) => { b.varv = Math.max(1, Math.min(10, Math.round(+v || 3))); });
  bind('#bednamn', (b, v) => { b.bedNamn = v; });
}
// Det som skrivits i kommentarsrutan följer med innan sidan ritas om
const taKommentar = b => { const k = $('#pkom'); if (b && k && k.dataset.block === b.id) b.kommentar = k.value; };
export function passStoppa() { clearInterval(tick); if (st.rec?.h) clearInterval(st.rec.h); }

// Filmen från kameran: sparas lokalt, laddas upp om R2 är på, hamnar på blocket och på spelaren.
export async function passFilVald(input) {
  const file = input.files?.[0]; if (!file) return;
  const p = plan(input.dataset.plan), b = p.block.find(x => x.id === input.dataset.block);
  const bar = $('#passbar'), hint = $('#passhint'); if (bar) bar.hidden = false; if (hint) hint.textContent = 'Sparar filmen…';
  const m = await sparaInspelning(file, { klientId: p.uid, typ: 'video', namn: file.name.slice(0, 60), titel: `${b.titel} · ${p.barn || ''} ${p.datum}`.trim(), planId: p.id, blockId: b.id }, k => { if (bar) bar.firstElementChild.style.width = Math.round(k * 100) + '%'; });
  (b.media = b.media || []).push({ id: m.id, typ: 'video', url: m.url, namn: m.namn, t: m.t, lokal: m.lokal }); b.klar = true;
  const r = await sparaPlan(p);
  ui.toast(!r.ok ? `Gick inte: ${r.fel}` : m.url ? 'Filmen är uppladdad och sparad på spelaren' : `Filmen är sparad på telefonen${m.fel && r2Pa() ? ` (uppladdningen misslyckades: ${m.fel})` : ''}`);
  ui.route();
}

// Bilden på momentet (Haris 2026-12-17): görs om till en JPEG (högst 1600 px), laddas upp och läggs på blocket. Föräldern ser den i passet.
const jpegAv = file => new Promise((ok, nej) => {
  const u = URL.createObjectURL(file), im = new Image();
  im.onload = () => {
    const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
    c.toBlob(b => b ? ok(b) : nej(new Error('bilden gick inte att göra om')), 'image/jpeg', 0.85);
  };
  im.onerror = () => { URL.revokeObjectURL(u); nej(new Error('bilden gick inte att läsa')); };
  im.src = u;
});
export async function passBildVald(input) {
  const file = input.files?.[0]; if (!file) return;
  const p = plan(input.dataset.plan), b = p.block.find(x => x.id === input.dataset.block);
  input.value = '';
  if (!r2Pa()) { ui.toast('Lagringen är inte på, så bilden kan inte sparas'); return; }
  const hint = $('#passhint'); if (hint) hint.textContent = 'Sparar bilden…';
  taKommentar(b);
  try {
    const blob = await jpegAv(file);
    const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), namn = `${b.titel.slice(0, 40)} ${p.datum}.jpg`;
    const u = await laddaUppFil({ klientId: p.uid, filnamn: `${id}.jpg`, typ: 'image/jpeg' }, blob);
    if (!u.ok) { ui.toast(`Gick inte: ${u.fel}`); ui.route(); return; }
    (b.media = b.media || []).push({ id, typ: 'image', url: u.url, namn, t: new Date().toISOString() }); b.klar = true;
    const r = await sparaPlan(p);
    ui.toast(r.ok ? 'Bilden är sparad' : `Gick inte: ${r.fel}`);
  } catch (e) { ui.toast(`Gick inte: ${e?.message || e}`); }
  ui.route();
}

export async function passAction(action, el, e) {
  const { toast, route, go } = ui;
  if (action === 'pass-svar') {
    const inp = document.getElementById(`svar-${el.dataset.block || 'pass'}`), text = inp?.value.trim();
    if (!text) { inp?.focus(); return true; }
    el.disabled = true;
    const r = await api.admin.post(`/admin/plan/${el.dataset.plan}/svar`, { blockId: el.dataset.block || '', text });
    el.disabled = false;
    if (!r.ok) { toast(`Gick inte: ${r.fel}`); return true; }
    const pl = plan(el.dataset.plan); if (pl) pl.svar = r.svar;
    if (st.redigerar?.id === el.dataset.plan) { const p = lasForm(); p.svar = r.svar; st.redigerar = p; }
    toast(pl?.delad ? 'Skickat till föräldern' : 'Sparat. Föräldern ser det när passet är delat.'); route(); return true;
  }
  if (action === 'pass-svar-bort') {
    e?.preventDefault?.();
    const r = await api.admin.del(`/admin/plan/${el.dataset.plan}/svar/${el.dataset.sid}`);
    if (r.ok) { const pl = plan(el.dataset.plan); if (pl) pl.svar = r.svar; if (st.redigerar?.id === el.dataset.plan) { const p = lasForm(); p.svar = r.svar; st.redigerar = p; } }
    route(); return true;
  }
  if (action === 'pass-kansla') {
    const pl = plan(el.dataset.plan); if (!pl) return true;
    if (st.rec?.blockId === 'kansla') {
      const rec = st.rec; st.rec = null; clearInterval(rec.h); el.disabled = true;
      const blob = await rec.stop();
      const m = await sparaInspelning(blob, { klientId: pl.uid, typ: 'audio', namn: `Känslan ${pl.datum}.${/webm/.test(blob.type) ? 'webm' : 'm4a'}`, titel: `Känslan från passet · ${pl.barn || ''} ${pl.datum}`.trim(), planId: pl.id, blockId: '' });
      const rad = { id: m.id, typ: 'audio', url: m.url, namn: m.namn, t: m.t, lokal: m.lokal };
      pl.media = [...(pl.media || []), rad];
      const utkast = st.redigerar?.id === pl.id ? lasForm() : null;
      const r = await sparaPlan(pl);
      if (utkast) { utkast.media = pl.media; st.redigerar = utkast; }
      toast(!r.ok ? `Gick inte: ${r.fel}` : m.url ? 'Inspelningen är sparad på passet' : 'Inspelningen är sparad på telefonen');
      route(); return true;
    }
    if (st.redigerar?.id === pl.id) st.redigerar = lasForm();
    try { st.rec = { blockId: 'kansla', ...(await startaLjud()) }; route(); }
    catch (err) { toast(/denied|NotAllowed/i.test(String(err)) ? 'Tillåt mikrofonen för CAP i Inställningar' : `Kunde inte starta mikrofonen: ${err?.message || err}`); }
    return true;
  }
  if (action === 'pass-filma') {
    e?.preventDefault?.();
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block);
    taKommentar(b);
    const bar = $('#passbar'), hint = $('#passhint');
    const m = await filmaKomprimerat(el.dataset.kalla, { klientId: p.uid, namn: `${b.titel.slice(0, 40)} ${p.datum}.mp4`, titel: `${b.titel} · ${p.barn || ''} ${p.datum}`.trim(), planId: p.id, blockId: b.id },
      ({ steg, andel }) => { if (bar) { bar.hidden = false; bar.firstElementChild.style.width = Math.round(andel * 100) + '%'; } if (hint) hint.textContent = steg === 'laddar' ? `Laddar upp… ${Math.round(andel * 100)} %` : `Gör filmen mindre… ${Math.round(andel * 100)} %`; });
    if (m.avbrutet) { route(); return true; }
    if (!m.ok) { toast(`Gick inte: ${m.fel}`); route(); return true; }
    (b.media = b.media || []).push({ id: m.id, typ: 'video', url: m.url, namn: m.namn, t: m.t, lokal: m.lokal }); b.klar = true;
    const r = await sparaPlan(p);
    const krymp = m.fore ? ` (${mb(m.fore)} → ${mb(m.efter)})` : '';
    toast(!r.ok ? `Gick inte: ${r.fel}` : m.url ? `Filmen är uppladdad${krymp}` : `Filmen är sparad i appen${krymp}${m.fel ? `, uppladdningen väntar: ${m.fel}` : ''}`);
    route(); return true;
  }
  if (action === 'pass-nytt-block') {
    const p = lasForm(); p.block.push({ typ: 'ovning', titel: '', desc: '', minuter: 0, kategorier: [] });
    st.oppetI = p.block.length - 1; st.redigerar = p; route();
    setTimeout(() => document.querySelector('.blockrad.open')?.scrollIntoView({ block: 'center' }), 60); return true;
  }
  if (action === 'pass-oppna') {
    const i = +el.dataset.i, stang = st.oppetI === i;
    $$('#blocklista .blockrad').forEach((r, k) => { const o = !stang && k === i; r.classList.toggle('open', o); r.querySelector('.blockkropp').hidden = !o; r.querySelector('.blockhuvud').setAttribute('aria-expanded', String(o)); });
    st.oppetI = stang ? -1 : i;
    if (!stang) $$('#blocklista .blockrad')[i]?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  if (action === 'pass-spara-mall') {
    const p = lasForm();
    const block = p.block.map(({ typ, titel, desc, minuter, kategorier, ovningId }) => ({ typ, titel, desc, minuter, kategorier, ovningId }));
    const r = await api.admin.put('/admin/config/passmall', { block });
    if (r.ok) {
      st.mall = r.mall;
      // nya övningar i mallen fick id:n: ännu inte sparade moment ska använda samma. Redan sparade moment kopplas aldrig så här.
      const sparade = plan(p.id)?.block || [];
      $$('#blocklista .blockrad').forEach((row, i) => {
        const b = p.block[i], id = r.mall?.block[i]?.ovningId;
        if (row.dataset.ov || !id || sparade.some(x => x.id === b.id && x.titel === b.titel)) return;
        row.dataset.ov = id; row.dataset.byt = '';
      });
      bankLaddaOm().then(() => $$('#blocklista .blockrad').forEach(ritaKoppling));
    }
    toast(r.ok ? 'Standardmallen är sparad. Nya pass börjar med de här blocken.' : `Gick inte: ${r.fel}`); return true;
  }
  if (action === 'pass-aterstall-mall') {
    if (!await bekrafta({ titel: 'Återställa mallen?', text: 'Nya pass börjar då med den ursprungliga mallen igen. Redan sparade pass ändras inte.', ok: 'Återställ' })) return true;
    const r = await api.admin.put('/admin/config/passmall', { block: [] });
    if (r.ok) st.mall = null; toast(r.ok ? 'Ursprungsmallen gäller igen för nya pass' : `Gick inte: ${r.fel}`); return true;
  }
  if (action === 'pass-bank') {
    const p = lasForm(); st.redigerar = p;
    sattMal({ passId: p.id || null, uid: p.uid, titel: p.titel, barn: klient(p.uid)?.barn || p.barn });
    go('/admin/ovningar'); return true;
  }
  if (action === 'pass-bort') {
    const p = lasForm(), i = +el.dataset.i, bl = p.block[i];
    if (harData(bl) && !await bekrafta({ titel: 'Ta bort blocket?', text: `"${bl.titel || 'Individuellt moment'}" har tider, bedömningar eller inspelningar. Tas blocket bort försvinner de från passet.`, ok: 'Ta bort', fara: true })) return true;
    p.block.splice(i, 1); st.oppetI = st.oppetI === i ? -1 : st.oppetI > i ? st.oppetI - 1 : st.oppetI; st.redigerar = p; route(); return true;
  }
  if (action === 'pass-upp' || action === 'pass-ner') {
    const p = lasForm(); const i = +el.dataset.i, j = action === 'pass-upp' ? i - 1 : i + 1;
    if (p.block[j]) { [p.block[i], p.block[j]] = [p.block[j], p.block[i]]; st.oppetI = st.oppetI === i ? j : st.oppetI === j ? i : st.oppetI; }
    st.redigerar = p; route(); return true;
  }
  if (action === 'pass-radera') {
    e.preventDefault();
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen för att ta bort'; setTimeout(() => { delete el.dataset.armed; el.textContent = 'Ta bort passet'; }, 4000); return true; }
    const p = plan(el.dataset.id);
    const r = await api.admin.del(`/admin/plan/${el.dataset.id}`); if (r.ok) st.planer = st.planer.filter(x => x.id !== el.dataset.id);
    st.redigerar = null; toast(r.ok ? 'Passet är borttaget' : `Gick inte: ${r.fel}`); ui.klientAndrad?.(); go(p?.uid && klient(p.uid) ? `/admin/klient/${p.uid}` : '/admin/pass'); return true;
  }
  if (action === 'pass-steg') {
    const p = plan(st.kor.id), b = p.block[st.kor.i];
    const kom = $('#pkom')?.value; if (kom !== undefined && kom !== (b.kommentar || '')) b.kommentar = kom;
    if (Number(el.dataset.d) > 0 && !b.klar) b.klar = true;
    await sparaPlan(p);
    st.kor.i = Math.max(0, Math.min(p.block.length - 1, st.kor.i + Number(el.dataset.d))); route(); return true;
  }
  if (action === 'pass-byt-spelare') {
    // samma block hos nästa spelare; kommentaren sparas först så den inte försvinner
    const p = plan(st.kor.id), b = p?.block[st.kor.i];
    const kom = $('#pkom')?.value;
    if (b && kom !== undefined && kom !== (b.kommentar || '')) { b.kommentar = kom; await sparaPlan(p); }
    const mal = plan(el.dataset.plan); if (!mal) return true;
    st.kor = { id: mal.id, i: Math.min(st.kor.i, mal.block.length - 1) };
    go(`/admin/pass/${mal.id}/kor`); return true;
  }
  if (action === 'pass-avsluta') {
    const p = plan(st.kor.id), b = p.block[st.kor.i];
    const kom = $('#pkom')?.value; if (kom !== undefined) b.kommentar = kom; b.klar = true;
    await sparaPlan(p); ui.klientAndrad?.(); toast('Passet är klart. Dela det med föräldern i formuläret.'); go(`/admin/pass/${p.id}`); return true;
  }
  if (action === 'pass-verktyg') {
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block); if (!b) return true;
    taKommentar(b);
    const v = el.dataset.v, nu = st.verktyg[b.id] ?? (b.typ === 'tid' ? 'tid' : b.typ === 'bedomning' ? 'bed' : '');
    st.verktyg[b.id] = nu === v ? '' : v; route();
    if (st.verktyg[b.id] === 'text') setTimeout(() => $('#pkom')?.focus(), 50);
    return true;
  }
  if (action === 'pass-varv-bort') { (st.varv[el.dataset.block] || []).pop(); route(); return true; }
  if (action === 'pass-bed-las') {
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block);
    const varv = st.varv[b.id] || []; if (!varv.length) return true;
    el.disabled = true;
    const film = (b.media || []).find(m => m.typ === 'video');
    taKommentar(b);
    const namn = ($('#bednamn')?.value || b.bedNamn || b.titel || '').trim() || b.titel;
    b.bedNamn = namn;
    const r = await api.admin.post(`/admin/klient/${p.uid}/bedomning`, { namn, varv, datum: p.datum, kommentar: b.kommentar || '', planId: p.id, blockId: b.id, mediaId: film?.id || '' });
    if (!r.ok) { el.disabled = false; toast(`Gick inte: ${r.fel}${r.fel?.includes('finns inte') ? ' (passet måste höra till en klient i registret)' : ''}`); return true; }
    const bd = r.bedomning;
    const jamfor = r.tidigare ? `${bd.namn}: förra gången ${fmtSek(r.tidigare.medel)} (${fmtIso(r.tidigare.datum)}), ${bd.medel < r.tidigare.medel ? `${fmtSek(r.tidigare.medel - bd.medel)} bättre 🎉` : bd.medel > r.tidigare.medel ? `${fmtSek(bd.medel - r.tidigare.medel)} långsammare` : 'samma tid'}` : 'första mätningen';
    b.resultat = { varv: bd.varv, medel: bd.medel, bast: bd.bast, bedId: bd.id, t: bd.t, namn: bd.namn, jamfor }; b.klar = true;
    delete st.varv[b.id];
    await sparaPlan(p); ui.klientAndrad?.();
    toast('Bedömning sparad', true); route(); return true;
  }
  if (action === 'pass-bed-igen') {
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block);
    if (b.resultat?.bedId) await api.admin.del(`/admin/klient/${p.uid}/bedomning/${b.resultat.bedId}`);
    b.resultat = null; await sparaPlan(p); ui.klientAndrad?.(); route(); return true;
  }
  if (action === 'pass-ljud') {
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block);
    taKommentar(b);
    if (st.rec) {
      const rec = st.rec; st.rec = null; clearInterval(rec.h); el.disabled = true;
      const blob = await rec.stop();
      const m = await sparaInspelning(blob, { klientId: p.uid, typ: 'audio', namn: `${b.titel.slice(0, 30)} ${new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}.${/webm/.test(blob.type) ? 'webm' : 'm4a'}`, titel: `${b.titel} · ${p.barn || ''} ${p.datum}`.trim(), planId: p.id, blockId: b.id });
      (b.media = b.media || []).push({ id: m.id, typ: 'audio', url: m.url, namn: m.namn, t: m.t, lokal: m.lokal }); b.klar = true;
      const r = await sparaPlan(p); toast(!r.ok ? `Gick inte: ${r.fel}` : m.url ? 'Ljudet är uppladdat och sparat på spelaren' : 'Ljudet är sparat på telefonen');
      route(); return true;
    }
    try { st.rec = { blockId: b.id, ...(await startaLjud()) }; route(); }
    catch (err) { toast(/denied|NotAllowed/i.test(String(err)) ? 'Tillåt mikrofonen för CAP i Inställningar' : `Kunde inte starta mikrofonen: ${err?.message || err}`); }
    return true;
  }
  if (action === 'pass-spela') {
    const url = el.dataset.url || await lokalUrl(el.dataset.mid);
    if (!url) { toast(r2Pa() ? 'Filmen ligger kvar i appen. Tryck på Ladda upp, sedan går den att spela.' : 'Filmen ligger kvar i appen och går att spela när den är uppladdad'); return true; }
    const rad = el.closest('.media-rad');
    const m = document.createElement(el.dataset.typ === 'audio' ? 'audio' : 'video');
    m.controls = true; m.playsInline = true; m.src = url; m.autoplay = true; m.style.cssText = 'grid-column:1/-1;width:100%;max-height:50vh;margin-top:8px;border-radius:10px;background:#000';
    rad.style.display = 'grid'; rad.appendChild(m); el.remove(); return true;
  }
  if (action === 'pass-media-bort') {
    const sluta = () => { delete el.dataset.armed; el.textContent = 'Ta bort'; el.classList.remove('armed'); };
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tryck igen'; el.classList.add('armed'); setTimeout(() => { if (el.isConnected && !el.disabled) sluta(); }, 4000); return true; }
    const pl = plan(el.dataset.plan); if (!pl) return true;
    el.disabled = true; el.textContent = 'Tar bort…';
    const utkast = st.redigerar?.id === pl.id ? ($('#passform') ? lasForm() : st.redigerar) : null;
    const r = await api.admin.del(`/admin/plan/${pl.id}/media/${el.dataset.mid}`);
    if (!r.ok) { el.disabled = false; sluta(); toast(`Gick inte: ${r.fel}`); return true; }
    taBortLokal(el.dataset.mid);
    const i = st.planer.findIndex(x => x.id === pl.id); if (i >= 0) st.planer[i] = r.plan;
    // utkastet i formuläret får samma inspelningar, så att Spara inte skickar tillbaka raden
    if (utkast) { utkast.media = r.plan.media; utkast.block.forEach(b => { const n = r.plan.block.find(x => x.id === b.id); if (n) b.media = n.media; }); st.redigerar = utkast; }
    ui.klientAndrad?.(); toast('Inspelningen är borttagen'); route(); return true;
  }
  if (action === 'pass-ladda-upp') {
    const p = plan(el.dataset.plan); if (!p) return true;
    const lista = el.dataset.block ? p.block.find(x => x.id === el.dataset.block)?.media : p.media;
    const m = (lista || []).find(x => x.id === el.dataset.mid); if (!m) return true;
    el.disabled = true; el.textContent = 'Laddar upp…';
    const r = await laddaUppEn(m.id);
    if (!r.ok) { el.disabled = false; el.textContent = 'Ladda upp'; toast(`Gick inte: ${r.fel}`); return true; }
    m.url = r.url; delete m.lokal;
    const s = await sparaPlan(p); ui.klientAndrad?.();
    toast(s.ok ? 'Uppladdad, nu går den att spela' : `Uppladdad, men passet sparades inte: ${s.fel}`); route(); return true;
  }
  if (action === 'pass-till-bibliotek') {
    const p = plan(st.kor.id), b = p.block.find(x => x.id === el.dataset.block);
    const m = el.dataset.mid === 'film' ? b.film : (b.media || []).find(x => x.id === el.dataset.mid);
    if (!m?.url) { toast('Filmen är inte uppladdad än'); return true; }
    const tags = { fardighet: b.fardighet ? [b.fardighet] : [], typ: ['Specifik färdighet'], position: ['Alla'], alder: ['Alla'], niva: ['Alla'] };
    const r = await api.admin.post('/admin/film', { titel: `${b.titel} (${p.barn || 'pass'} ${p.datum})`, beskrivning: b.desc || '', traningMin: b.minuter || 10, status: 'utkast', tags, moment: [], video: { typ: 'r2', url: m.url, poster: m.poster || '', sek: 0 } });
    if (r.ok) { m.filmId = r.film.id; await sparaPlan(p); toast('Sparad som utkast under Filmer'); } else toast(`Gick inte: ${r.fel}`);
    route(); return true;
  }
  return false;
}
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const fmtIso = iso => { const [, m, d] = String(iso || '').split('-'); return m ? `${+d} ${MAN[+m - 1]}` : ''; };

export async function passSubmit(kind, f, fd) {
  if (kind !== 'pass-spara') return false;
  const p = lasForm();
  if (!p.uid) { ui.toast('Välj en spelare. Lägg in klienten under Klienter först om den saknas.'); return true; }
  if (p.delad) {
    const tomma = p.block.filter(erTom).length;
    if (tomma) {
      if (!await bekrafta({ titel: 'Tomma block i ett delat pass', text: `${tomma === 1 ? 'Ett block saknar' : `${tomma} block saknar`} namn och ${tomma === 1 ? 'syns' : 'syns'} som tomt för föräldern. Ta bort ${tomma === 1 ? 'det' : 'dem'} och spara?`, ok: 'Ta bort och spara', avbryt: 'Gå tillbaka' })) return true;
      p.block = p.block.filter(b => !erTom(b)); st.oppetI = -1;
    }
  }
  const r = await sparaMedFler(p), { fler = [], fel = [] } = r;
  if (!r.ok) { ui.toast(`Gick inte att spara: ${r.fel}`); return true; }
  const delat = p.delad ? ' och delat med föräldern' : '';
  st.redigerar = null; ui.klientAndrad?.();
  ui.toast(fel.length ? `Sparat, men inte för ${fel.join(', ')}` : fler.length ? `Sparat${delat}: ${fler.length + 1} pass, ett per spelare` : `Sparat${delat}`);
  // står man redan på passet byts ingen sida: rita om, annars gick det inte att spara en gång till
  const mal = `/admin/pass/${r.plan.id}`;
  if (location.hash === '#' + mal) ui.route(); else ui.go(mal);
  return true;
}
