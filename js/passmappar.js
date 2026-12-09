// Filmerna i mappar per pass (Haris 2026-12-09: "Typ "dagens datum - tema" som man klickar på och sen då kommer in på
// alla loggade inspelningar som gjordes under träningen"). En mapp per pass: datum, tema och antal. Inne i mappen
// ligger inspelningarna per moment (block), numrerade i den ordning de filmades. Används av klientsidan och Filmbanken.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const fmtMappDag = iso => { const d = new Date(String(iso || '').slice(0, 10) + 'T12:00:00'); return isNaN(d) ? '' : `${DAG[d.getDay()]} ${d.getDate()} ${MAN[d.getMonth()]}`; };
const rensa = s => String(s || '').replace(/[.\s]+$/, '').trim();
// Passets namn är temat. Har Haris inte döpt passet ("Pass 8 dec", "Pass med Haris") blir temat momentet med flest inspelningar.
const standardNamn = t => !t || /^pass( med haris)?( \d{1,2} \w+)?$/i.test(String(t).trim());

// filmer: [{ id, typ, url, t, planId, blockId, plan?: {id, titel, datum}, moment? }]
// planer (valfritt): passen med block, för titlar och momentnamn när filmen inte har dem själv
export function passMappar(filmer, planer = []) {
  const map = new Map();
  for (const f of filmer) {
    const pl = planer.find(p => p.id === f.planId);
    const id = f.planId || `dag-${f.klientId || ''}-${String(f.t || '').slice(0, 10)}`;
    if (!map.has(id)) map.set(id, { id, planId: f.planId || '', datum: f.plan?.datum || pl?.datum || String(f.t || '').slice(0, 10), titel: f.plan?.titel || pl?.titel || '', barn: f.barn || '', items: [] });
    const blk = pl?.block?.find(b => b.id === f.blockId);
    map.get(id).items.push({ ...f, moment: rensa(f.moment || blk?.titel || (f.planId && !f.blockId ? 'Känslan från passet' : '')) || 'Övrigt' });
  }
  const ut = [...map.values()];
  for (const m of ut) {
    m.items.sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));
    const per = {};
    for (const x of m.items) x.nr = per[x.moment] = (per[x.moment] || 0) + 1;
    for (const x of m.items) x.avAntal = per[x.moment];
    const flest = Object.entries(per).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    m.tema = !m.planId ? 'Utan pass' : standardNamn(m.titel) ? flest : rensa(m.titel);
    m.filmer = m.items.filter(x => x.typ !== 'audio').length; m.ljud = m.items.length - m.filmer;
    m.moment = [...new Set(m.items.map(x => x.moment))];
  }
  return ut.sort((a, b) => String(b.datum + (b.items.at(-1)?.t || '')).localeCompare(String(a.datum + (a.items.at(-1)?.t || ''))));
}

const antalText = m => [m.filmer ? `${m.filmer} ${m.filmer === 1 ? 'film' : 'filmer'}` : '', m.ljud ? `${m.ljud} ljud` : ''].filter(Boolean).join(' · ');

// Mappkortet: "Tis 8 dec – Avslut" med antal, och barnet när listan har flera barn
export const mappKort = (m, action, { visaBarn = false, extra = '' } = {}) => `<button type="button" class="mapp-kort" data-action="${action}" data-mapp="${esc(m.id)}">
  <span class="mapp-ikon" aria-hidden="true">📁</span>
  <span class="mapp-text"><b>${esc(fmtMappDag(m.datum))} – ${esc(m.tema)}</b><small>${esc(antalText(m))}${visaBarn && m.barn ? ` · ${esc(m.barn)}` : ''}${m.moment.length > 1 ? ` · ${m.moment.length} moment` : ''}${extra}</small></span>
  <span class="mapp-pil" aria-hidden="true">›</span></button>`;

// Innehållet: rubrik per moment, och inspelningarna som rader med Spela (filmen laddas först när man trycker)
export function mappInnehall(m, { tillbaka, rad } = {}) {
  const radHtml = rad || (x => standardRad(x));
  return `<section class="mapp-sida">
    ${tillbaka ? `<a class="back" href="#" data-action="${tillbaka}">‹ Alla pass</a>` : ''}
    <div class="eyebrow">${esc(fmtMappDag(m.datum))}${m.barn ? ` · ${esc(m.barn)}` : ''}</div>
    <h2 style="margin:2px 0 4px">${esc(m.tema)}</h2>
    <p class="small muted" style="margin:0 0 10px">${esc(antalText(m))}${m.planId ? ` · <a href="#/admin/pass/${esc(m.planId)}">Öppna passet ›</a>` : ''}</p>
    ${m.moment.map(mo => `<h3 class="mapp-moment">${esc(mo)} <span class="small muted">${m.items.filter(x => x.moment === mo).length}</span></h3>
      <div class="mapp-lista">${m.items.filter(x => x.moment === mo).map(radHtml).join('')}</div>`).join('')}
  </section>`;
}
export const inspelningNamn = x => `${x.typ === 'audio' ? '🎙' : '🎥'} ${x.moment}${x.avAntal > 1 ? ` ${x.nr}` : ''}`;
const tid = t => { const d = new Date(t || ''); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const standardRad = (x, knappar = '', spela = 'mapp-spela') => `<div class="mapp-rad" data-mid="${esc(x.id)}">
  <span class="grow"><b>${esc(inspelningNamn(x))}</b><small class="muted"> ${esc(tid(x.t))}</small></span>
  ${x.url ? `<button type="button" class="film" data-action="${spela}" data-url="${esc(x.url)}" data-typ="${x.typ === 'audio' ? 'audio' : 'video'}" data-poster="${esc(x.poster || '')}">▶ Spela</button>` : '<span class="small muted">väntar på uppladdning</span>'}${knappar}
</div>`;

// ▶ Spela: lägger spelaren under raden (delas av klientsidan och Filmbanken via deras action-hanterare)
export function mappSpela(el) {
  const rad = el.closest('.mapp-rad'); if (!rad) return;
  rad.parentElement.querySelectorAll('.mapp-spelare').forEach(x => x.remove());
  const m = document.createElement(el.dataset.typ === 'audio' ? 'audio' : 'video');
  m.controls = true; m.playsInline = true; m.autoplay = true; m.src = el.dataset.url; if (el.dataset.poster) m.poster = el.dataset.poster;
  const w = document.createElement('div'); w.className = `mapp-spelare ${el.dataset.typ === 'audio' ? '' : 'player portrait manuell'}`; w.appendChild(m);
  rad.after(w);
}
