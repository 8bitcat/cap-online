// Utveckling (Carl 2026-10-23): förälderns sida för spelaren. Nivån Haris satt, bedömningarna som diagram
// (konbana 32 s → 27 s …), filmerna och ljudet från passen, och passen Haris delat.
import { store } from './store.js?v=e55b0f5';
import { minaNu, hamtaMina } from './boka.js?v=e55b0f5';
import { diagram, sammanfattning } from './diagram.js?v=e55b0f5';
import { serieJamfor } from './passfilm.js?v=e55b0f5';
import { passMappar, mappKort, mappInnehall, standardRad, mappSpela } from './passmappar.js?v=e55b0f5';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const fmtIso = iso => { const [y, m, d] = String(iso || '').split('-'); return m ? `${+d} ${MAN[+m - 1]} ${y}` : ''; };
const fmtSek = s => `${Number(s).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
let ui = null, C = null;
let valdMapp = null;
export function utvecklingInit(deps) { ui = deps; C = deps.content; }
// Mapparna per pass (Haris 2026-12-11: "alla filmer och ljudinspelningar bara kommer upp utan att vara kopplade till
// något specifikt område"): samma mappar som Haris har, med momenten och tiderna bredvid filmerna.
export function utvecklingAction(action, el, e) {
  if (action === 'utv-mapp') { valdMapp = el.dataset.mapp; ui.route(); document.querySelector('.mapp-sida')?.scrollIntoView({ block: 'start' }); return true; }
  if (action === 'utv-mapp-stang') { e?.preventDefault?.(); valdMapp = null; ui.route(); document.querySelector('#utv-pass')?.scrollIntoView({ block: 'start' }); return true; }
  if (action === 'utv-mapp-spela') { mappSpela(el); return true; }
  return false;
}
function passSektion(media, planer) {
  const mappar = passMappar(media, planer, { medTider: true });
  const vald = valdMapp && mappar.find(x => x.id === valdMapp);
  if (!mappar.length) return '<p class="muted small">Det Haris filmar, spelar in och tar tid på under era pass hamnar här, en mapp per pass.</p>';
  if (vald) return mappInnehall(vald, { tillbaka: 'utv-mapp-stang', passLank: id => planer.some(pl => pl.id === id) ? `#/med-haris/${id}` : null, rad: x => standardRad(x, '', 'utv-mapp-spela') });
  return `<div class="mapp-lista-pass">${mappar.map(x => mappKort(x, 'utv-mapp')).join('')}</div>`;
}
const nivaNamn = n => C?.game?.levels?.find(l => l.n === n)?.name || `Nivå ${n}`;

// Syskon (2026-11-22): varje barn har sin egen nivå, sina bedömningar och filmer. Knapparna överst byter barn.
export function utvecklingPage(barnId) {
  const u = store.session?.user;
  const p = store.profile;
  if (!u) return `
  <section class="hero" style="padding-top:30px"><div class="eyebrow">Utveckling</div><h1>${esc(p?.name || 'Spelaren')}s utveckling</h1>
    <p class="lead">Här syns nivån Haris satt, bedömningarna över tid och filmerna från passen. Det kräver ett konto hos Haris.</p>
    <a class="btn grad" href="#/login">Logga in</a></section>`;
  const m = minaNu();
  if (!m.hamtat) { hamtaMina().then(ui.kvar()); return `<section class="empty"><p class="muted">Hämtar…</p></section>`; }
  // hämta om i bakgrunden om kopian är gammal, så nivå och bedömningar hänger med
  hamtaMina().then(ny => { if (ny.hamtat !== m.hamtat && location.hash.replace(/^#/, '').startsWith('/utveckling')) ui.route(); });
  const fam = m.familj || [];
  const vald = fam.length > 1 ? (fam.find(x => x.klient.id === barnId) || fam.find(x => x.klient.id === m.klient?.id) || fam[0]) : null;
  const k = vald ? { ...m.klient, ...vald.klient } : m.klient;
  const alla = (vald ? vald.bedomningar : m.bedomningar) || [];
  const typer = [...new Map(alla.map(b => [b.typ, b.namn])).entries()];
  const media = ((vald ? vald.media : m.media) || []).slice().sort((a, b) => (b.t || '').localeCompare(a.t || ''));
  const planer = (m.planer || []).filter(pl => !vald || !pl.uid || pl.uid === k.id);
  const namn = k?.barn || p?.name || 'Spelaren';
  return `
  <section>
    <div class="eyebrow">Utveckling</div>
    ${fam.length > 1 ? `<div class="chips barn-val">${fam.map(x => `<a class="chip ${x.klient.id === k.id ? 'on' : ''}" href="#/utveckling/${x.klient.id}">${esc(x.klient.barn || 'Barnet')}</a>`).join('')}</div>` : ''}
    <h1>${esc(namn)}</h1>
    ${k ? `<div class="panel brand">
      <div class="section-head"><h3>Nivå hos Haris</h3><span class="small muted">${k.nivaHistorik?.length > 1 ? `senast ändrad ${fmtIso(k.nivaHistorik.at(-1).t.slice(0, 10))}` : ''}</span></div>
      <div class="niva-tal" style="margin:6px 0"><b>${k.niva}</b><span>${esc(nivaNamn(k.niva))} · nivå ${k.niva} av 5</span></div>
      <div class="niva-skala">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= k.niva ? 'on' : ''}"></i>`).join('')}</div>
      ${k.nivaHistorik?.length > 1 ? `<p class="small muted" style="margin:10px 0 0">${k.nivaHistorik.slice().reverse().slice(0, 4).map(h => `${fmtIso(h.t.slice(0, 10))}: nivå ${h.niva}${h.kommentar && h.kommentar !== 'Start' ? ` – ${esc(h.kommentar)}` : ''}`).join('<br>')}</p>` : '<p class="small muted" style="margin:10px 0 0">Haris höjer nivån när han ser att det sitter.</p>'}
    </div>` : '<p class="muted small">Kontot är inte kopplat till registret än. Be Haris lägga in er med mobilnumret.</p>'}
  </section>
  <section>
    <h2>Bedömningar</h2>
    ${!alla.length ? '<p class="muted small">När Haris tar tid på en bedömning under ett pass, till exempel konbanan, syns resultatet här med en kurva över tid.</p>'
      : typer.map(([typ, namnT]) => {
        const rader = alla.filter(b => b.typ === typ).sort((a, b) => (a.datum + a.t).localeCompare(b.datum + b.t));
        const punkter = rader.map(b => ({ datum: b.datum, varde: b.medel }));
        return `<div class="panel bed-typ">
          <div class="section-head"><h3>${esc(namnT)}</h3><span class="small muted">${rader.length} ${rader.length === 1 ? 'tillfälle' : 'tillfällen'}</span></div>
          ${diagram(punkter)}
          <p class="small" style="margin:6px 0 10px">${esc(sammanfattning(punkter))}</p>
          ${serieJamfor(rader, media, null, 'Filmerna: första gången och senaste')}
          <ul class="list small">${rader.slice().reverse().map(b => `<li><b>${fmtIso(b.datum)}</b> · medel <b>${fmtSek(b.medel)}</b>${b.varv.length > 1 ? ` · bäst ${fmtSek(b.bast)} (${b.varv.map(v => fmtSek(v)).join(', ')})` : ''}${b.kommentar ? `<div class="muted">${esc(b.kommentar)}</div>` : ''}</li>`).join('')}</ul>
        </div>`;
      }).join('')}
  </section>
  <section id="utv-pass">
    <h2>Filmer, ljud och tider från passen</h2>
    ${passSektion(media, planer)}
  </section>
  <section>
    <div class="section-head"><h2>Pass med Haris</h2><a class="small" href="#/boka">Boka ›</a></div>
    ${planer.length ? `<div class="cards">${planer.map(pl => `<a class="card" href="#/med-haris/${pl.id}"><div class="card-body"><div class="eyebrow">${esc(pl.datum)}</div><h3>${esc(pl.titel)}</h3><p class="desc">${pl.block.length} moment · ${pl.block.filter(b => b.resultat).length} bedömningar · ${pl.block.reduce((n, b) => n + (b.media?.length || 0) + (b.film ? 1 : 0), 0)} inspelningar</p></div></a>`).join('')}</div>` : '<p class="muted small">När Haris delat ett pass med er syns det här.</p>'}
  </section>`;
}
