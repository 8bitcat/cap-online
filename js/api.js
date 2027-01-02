// Klient mot CAP API (server/cap-api): konton med kod, filmer med taggar, admin.
import { store } from './store.js?v=8716f6d';
import { kalAvsluta } from './kalender.js?v=8716f6d';
import { blockRensa } from './block.js?v=8716f6d';

// Lokalt (localhost) kan API:t pekas om till wrangler dev med localStorage cap_api, för tester utan riktiga sms
export const API = (() => {
  try { if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('cap_api')) return localStorage.getItem('cap_api'); } catch { /* ok */ }
  return 'https://cap-api.8bitcat.io';
})();

async function call(method, path, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({ ok: false, fel: `${r.status}` }));
    if (r.status === 401 && token && token === store.admin) store.admin = null;
    return j;
  } catch { return { ok: false, fel: 'ingen kontakt med servern', offline: true }; }
}
export const api = {
  get: (p, token) => call('GET', p, undefined, token),
  post: (p, b, token) => call('POST', p, b, token),
  put: (p, b, token) => call('PUT', p, b, token),
  del: (p, token) => call('DELETE', p, undefined, token),
  admin: {
    get: p => call('GET', p, undefined, store.admin),
    post: (p, b) => call('POST', p, b, store.admin),
    put: (p, b) => call('PUT', p, b, store.admin),
    patch: (p, b) => call('PATCH', p, b, store.admin),
    del: p => call('DELETE', p, undefined, store.admin),
  },
};

// Logga in med kod (länken #/k/KOD ur sms:et, eller en gammal e-postkod)
// Servern noterar om inloggningen skedde i appen eller i webbläsaren (Haris ser det på klienten)
const kalla = () => (window.Capacitor?.isNativePlatform?.() ? 'app' : 'webb');
export async function loggaInMedKod(kod) {
  const r = await api.post('/auth/kod', { kod, kalla: kalla() });
  if (r.ok) store.session = { token: r.token, user: r.user, t: Date.now(), nyttLosen: !!r.nyttLosen };
  return r;
}
// En inloggning för alla (Carl 2026-11-16): mobilnummer + lösenord (eller sms-koden första gången), e-post = Haris
export async function loggaIn(anvandare, losen) {
  const r = await api.post('/auth/login', { anvandare, losen, kalla: kalla() });
  if (r.ok && r.admin) store.admin = r.admin;
  else if (r.ok) store.session = { token: r.token, user: r.user, t: Date.now(), nyttLosen: !!r.nyttLosen };
  return r;
}
export async function sattLosen(losen) {
  const r = await api.post('/auth/pin', { losen }, store.session?.token);
  if (r.ok) store.session = { ...store.session, user: r.user, nyttLosen: false };
  return r;
}
// Logga in med mobilnummer och den kod föräldern valt
export async function loggaInMedTelefon(telefon, pin) {
  const r = await api.post('/auth/login', { telefon, pin, kalla: kalla() });
  if (r.ok) store.session = { token: r.token, user: r.user, t: Date.now() };
  return r;
}
export async function sattPin(pin) {
  const r = await api.post('/auth/pin', { pin }, store.session?.token);
  if (r.ok) store.session = { ...store.session, user: r.user };
  return r;
}
export const glomtKod = telefon => api.post('/auth/glomt', { telefon });
// Sms-inloggning: kod till numret, sedan verifiera
export const smsBeKod = telefon => api.post('/auth/sms', { telefon });
export async function smsVerifiera(telefon, kod) {
  const r = await api.post('/auth/sms/verifiera', { telefon, kod, kalla: kalla() });
  if (r.ok) store.session = { token: r.token, user: r.user, t: Date.now() };
  return r;
}
// Barnets namn och födelseår till registret
export async function sparaBarn(d) {
  if (!store.session?.token) return { ok: false };
  const r = await api.put('/mina/barn', d, store.session.token);
  if (r.ok) store.session = { ...store.session, user: r.user };
  return r;
}
// Får synas på sociala medier: 'ja' eller 'nej'
export async function sparaSome(some) {
  if (!store.session?.token) return { ok: false };
  const r = await api.put('/mina/some', { some }, store.session.token);
  // en förälder nummer två behåller sitt eget namn och nummer i sessionen
  if (r.ok) store.session = { ...store.session, user: { ...store.session.user, some: r.user.some } };
  return r;
}
// Serverns läge: sms på/av, länken till appen
let status = null;
export async function serverStatus(tvinga = false) {
  if (status && !tvinga) return status;
  const r = await api.get('/');
  if (r.ok) status = { sms: !!r.sms, appLank: r.appLank || '', r2: !!r.r2 };
  return status || { sms: false, appLank: '', r2: false };
}
export const statusNu = () => status || { sms: false, appLank: '', r2: false, okant: true };
export async function loggaUt() {
  const s = store.session;
  if (s?.token) api.post('/auth/ut', { pushToken: store.notiser.token || undefined }, s.token);
  store.session = null;
  if (store.notiser.kopplad) store.notiser = { ...store.notiser, kopplad: null };
  kalAvsluta();
  blockRensa();
}

// Publicerade filmer från servern, med en kopia i localStorage så att de syns offline.
let filmCache = null;
export async function hamtaFilmer({ tvinga = false } = {}) {
  if (filmCache && !tvinga) return filmCache;
  const r = await api.get('/filmer');
  if (r.ok) { filmCache = r.filmer; store.filmer = r.filmer; return filmCache; }
  return store.filmer || [];
}
export const filmerNu = () => filmCache || store.filmer || [];

// Ladda upp en fil i delar till R2 via API:t (admin). onProgress(0..1).
export const laddaUppFilm = (filmId, file, onProgress) => laddaUppFil({ filmId, filnamn: file.name, typ: file.type }, file, onProgress);
// meta: { filmId } (biblioteksfilm) eller { klientId } (inspelning från ett pass), plus filnamn och typ
export async function laddaUppFil(meta, file, onProgress = () => {}) {
  const start = await api.admin.post('/admin/upload/start', { ...meta, storlek: file.size || 0 }); // storleken behövs för spärren vid 9 GB
  if (!start.ok) return start;
  const DEL = 8 * 1024 * 1024;
  const parts = [];
  const antal = Math.ceil(file.size / DEL);
  for (let i = 0; i < antal; i++) {
    const blob = file.slice(i * DEL, Math.min(file.size, (i + 1) * DEL));
    const r = await fetch(`${API}/admin/upload/part?key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}&part=${i + 1}`,
      { method: 'PUT', headers: { authorization: `Bearer ${store.admin}` }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) return { ok: false, fel: `del ${i + 1} av ${antal}: ${j.fel || r.status}` };
    parts.push({ partNumber: i + 1, etag: j.etag });
    onProgress((i + 1) / antal);
  }
  return api.admin.post('/admin/upload/complete', { key: start.key, uploadId: start.uploadId, parts });
}
export async function laddaUppPoster(filmId, blob) {
  const r = await fetch(`${API}/admin/upload/poster/${filmId}`, { method: 'PUT', headers: { authorization: `Bearer ${store.admin}`, 'content-type': 'image/jpeg' }, body: blob });
  return r.json().catch(() => ({ ok: false }));
}
