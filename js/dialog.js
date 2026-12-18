// En ruta mitt på skärmen som måste besvaras (Haris 2026-12-13: "en varningsruta … att man måste acceptera det
// genom att klicka ok"). confirm() finns inte i alla miljöer, så rutan ritas själv. Svarar true för OK.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function bekrafta({ titel, text, ok = 'OK', avbryt = 'Avbryt', fara = false }) {
  return new Promise(svara => {
    const bg = document.createElement('div');
    bg.className = 'dlg-bg';
    bg.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgTitel" aria-describedby="dlgText">
      <h2 id="dlgTitel">${esc(titel)}</h2>
      <p id="dlgText">${esc(text)}</p>
      <div class="btn-row two"><button type="button" class="btn secondary" data-svar="0">${esc(avbryt)}</button><button type="button" class="btn ${fara ? 'danger armed' : 'grad'}" data-svar="1">${esc(ok)}</button></div>
    </div>`;
    const klar = v => { document.removeEventListener('keydown', tangent, true); bg.remove(); svara(v); };
    const tangent = e => { if (e.key === 'Escape') { e.stopPropagation(); klar(false); } };
    bg.addEventListener('click', e => {
      const b = e.target.closest('[data-svar]');
      if (b) { e.stopPropagation(); klar(b.dataset.svar === '1'); }
      else if (e.target === bg) klar(false);
    });
    document.addEventListener('keydown', tangent, true);
    document.body.appendChild(bg);
    bg.querySelector('[data-svar="0"]').focus();
  });
}
