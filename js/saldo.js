// Saldo i pass (Haris 2026-12-09: "jag bara fyller på med pass och för varje gång en träning har tagit plats går ett
// pass bort"). Servern ger { kvar, fyllt, anvanda, bokade, rader: påfyllningar och ändringar, pass: bokade pass med
// kord/inteAv }. Här blir det en text och en historik, samma för föräldern och Haris.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Historiken, nyast först: påfyllningar (+), körda pass (−1) och pass som inte blev av (0)
export function saldoHistorik(saldo) {
  if (!saldo) return [];
  const rader = (saldo.rader || []).map(r => ({ t: r.t, text: r.text, antal: r.antal }));
  for (const p of saldo.pass || []) if (p.kord) rader.push({ t: `${p.dag}T${p.slut}:00`, text: `${p.text}${p.barn ? ` (${p.barn})` : ''}${p.inteAv ? ', blev inte av' : ''}`, antal: p.inteAv ? 0 : -1, v: p.v, slot: p.slot, inteAv: p.inteAv, pass: true });
  return rader.sort((a, b) => new Date(b.t) - new Date(a.t));
}

// Rutan "N pass kvar hos Haris" (startsidan, spelarkortet, Med Haris)
export function saldoRuta(saldo) {
  if (!saldo) return '';
  const n = saldo.kvar, bok = saldo.bokade || 0;
  const bokText = bok ? ` · ${bok} ${bok === 1 ? 'bokat' : 'bokade'}` : '';
  if (n > 0) return `<a class="saldo-ruta" href="#/mina-pass"><span><b>${n}</b> pass kvar hos Haris${bokText}</span><span class="small">Mina pass ›</span></a>`;
  return `<a class="saldo-ruta slut" href="#/mina-pass"><span><b>Inga pass kvar</b> hos Haris${n < 0 ? ` · ${-n} ${-n === 1 ? 'pass' : 'pass'} att fylla på` : ''}${bokText}</span><span class="small">Mina pass ›</span></a>`;
}

export const saldoRubrik = n => n < 0 ? `${-n} pass att fylla på` : `${n} pass kvar`;
export const saldoForklaring = 'Haris fyller på med de pass ni har betalat för. Ett pass dras när passet har körts.';
export { esc as saldoEsc };
