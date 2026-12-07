// CAP push – Cloudflare Worker (Carl 2026-10-21: "gör också så vi kan ha notiser").
// Telefonerna med appen registrerar sin pushkod, och Carl eller Haris skickar en nyhet till alla –
// även när appen är stängd. Samma APNs-upplägg som Pixelcity (snabbfilen/server/kbk-push).
//
//   POST /registrera   {token, namn}            telefonens pushkod + barnets namn (bara för räkning)
//                      {hemlig, token, kid, admin}  via cap-api: kopplar telefonen till ett konto (kid = klientens id,
//                      null kopplar loss) och/eller Haris (admin). Utan hemlig behålls en tidigare koppling.
//                      {…, webb: {endpoint, keys}}  webbläsare (Android): token = sha256(endpoint) i hex, se Web Push nedan
//   POST /avregistrera {token}
//   POST /skicka       {hemlig, text, title?, hash?, till?, admin?, foraldrar?}   (kräver ADMIN_HEMLIG); hash = sidan
//                      appen öppnar när man trycker på notisen, t.ex. /boka/2026-W45. till = [kid, …] bara de
//                      kontona, admin = bara Haris telefoner, foraldrar = alla utom telefoner som bara är Haris.
//   GET  /                                      {ok, telefoner, inloggade, haris}
//
// KV (bindningen CAP): tok:<pushkod> med metadata {namn, t, kid, admin}. Inget annat sparas.
// Carl 2026-11-13: "vi har olika login på telefonerna" – notisen ska gå till rätt förälder.
// Hemligheter: APNS_KEY (Apples .p8) och ADMIN_HEMLIG. Variabler: APNS_KEY_ID, TEAM_ID, TOPIC, APNS_HOST (bara test).

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
const svar = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...CORS } });
const TOKEN_RE = /^[0-9a-f]{64,200}$/i;
const ren = (v, n = 24) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);

// Apples token (ES256-JWT, giltig en timme – ny var 50:e minut)
let jwt = null, jwtT = 0;
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function apnsJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  if (jwt && now - jwtT < 50 * 60) return jwt;
  const pem = String(env.APNS_KEY || '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const huvud = enc({ alg: 'ES256', kid: env.APNS_KEY_ID }), kropp = enc({ iss: env.TEAM_ID, iat: now });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${huvud}.${kropp}`));
  jwt = `${huvud}.${kropp}.${b64u(sig)}`; jwtT = now;
  return jwt;
}
// badge = siffran på appikonen (familjens olästa notiser, Carl 2026-12-07). Utan text blir det en tyst push som bara
// ändrar siffran, t.ex. till 0 när föräldern läst notiserna.
async function skicka(env, token, text, title, extra = {}) {
  const { badge, ...ovrigt } = extra;
  const aps = text ? { alert: { title, body: text }, sound: 'default' } : {};
  if (Number.isInteger(badge)) aps.badge = badge;
  const host = env.APNS_HOST || 'https://api.push.apple.com';
  const r = await fetch(`${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt(env)}`, 'apns-topic': env.TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400), 'content-type': 'application/json',
    },
    body: JSON.stringify({ aps, ...ovrigt }),
  });
  if (r.status !== 200) {
    const fel = await r.json().catch(() => ({}));
    if (r.status === 410 || /BadDeviceToken|DeviceTokenNotForTopic|Unregistered/.test(fel.reason || '')) await env.CAP.delete(`tok:${token}`);
    return { status: r.status, reason: fel.reason || '' };
  }
  return { status: 200 };
}
// ---------- webbnotiser (Haris 2026-11-30: "hur gör vi med android telefoner som vill ha notiser?") ----------
// Android har ingen app i butiken. Föräldrarna använder webbappen, och Chrome tar emot notiser via Web Push även när
// sidan är stängd. Webbläsarens prenumeration {endpoint, keys: {p256dh, auth}} sparas som tok:<sha256(endpoint)> med
// metadata webb: true, så att den räknas, kopplas till konto och väljs ut precis som en iPhones pushkod. Notisen
// krypteras enligt RFC 8291 (aes128gcm) och signeras med VAPID (RFC 8292). Hemlighet: VAPID_JWK (privata nyckeln som
// JWK), variabel: VAPID_PUBLIC (samma publika nyckel står i js/notiser.js).
const WEBB_VARDAR = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const fromB64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const hexAv = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const enc8 = (s) => new TextEncoder().encode(s);
const slaIhop = (...delar) => { const ut = new Uint8Array(delar.reduce((n, d) => n + d.length, 0)); let i = 0; for (const d of delar) { ut.set(d, i); i += d.length; } return ut; };
async function hmac(nyckel, data) {
  const k = await crypto.subtle.importKey('raw', nyckel, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
// giltig prenumeration → {endpoint, keys} eller null; token = sha256(endpoint) i hex
export async function webbPrenumeration(s) {
  try {
    const u = new URL(String(s?.endpoint || ''));
    if (u.protocol !== 'https:' || !WEBB_VARDAR.test(u.hostname) || u.href.length > 600) return null;
    const p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
    if (fromB64u(p256dh).length !== 65 || fromB64u(auth).length !== 16) return null;
    return { endpoint: u.href, keys: { p256dh, auth }, token: hexAv(await crypto.subtle.digest('SHA-256', enc8(u.href))) };
  } catch { return null; }
}
const vapidJwt = {};
async function vapid(env, endpoint) {
  const aud = new URL(endpoint).origin, now = Math.floor(Date.now() / 1000);
  if (vapidJwt[aud] && now - vapidJwt[aud].t < 3600) return vapidJwt[aud].jwt;
  const jwk = JSON.parse(env.VAPID_JWK);
  const key = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'], ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o) => b64u(enc8(JSON.stringify(o)));
  const huvud = enc({ typ: 'JWT', alg: 'ES256' }), kropp = enc({ aud, exp: now + 12 * 3600, sub: 'https://cap-push.8bitcat.io' });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc8(`${huvud}.${kropp}`));
  vapidJwt[aud] = { jwt: `${huvud}.${kropp}.${b64u(sig)}`, t: now };
  return vapidJwt[aud].jwt;
}
// RFC 8291: krypterar data till prenumerationens nycklar (en post, aes128gcm)
export async function webbKryptera(sub, data) {
  const ua = fromB64u(sub.keys.p256dh), authHemlig = fromB64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const delad = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(authHemlig, delad);
  const ikm = await hmac(prkKey, slaIhop(enc8('WebPush: info'), new Uint8Array([0]), ua, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, slaIhop(enc8('Content-Encoding: aes128gcm'), new Uint8Array([0, 1])))).slice(0, 16);
  const nonce = (await hmac(prk, slaIhop(enc8('Content-Encoding: nonce'), new Uint8Array([0, 1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const chiffer = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, slaIhop(enc8(data), new Uint8Array([2]))));
  const huvud = new Uint8Array(21); huvud.set(salt); new DataView(huvud.buffer).setUint32(16, 4096); huvud[20] = 65;
  return slaIhop(huvud, asPub, chiffer);
}
async function skickaWebb(env, token, sub, text, title, extra = {}) {
  if (!env.VAPID_JWK || !env.VAPID_PUBLIC) return { status: 0, reason: 'webbnotiser saknar nyckel' };
  const kropp = await webbKryptera(sub, JSON.stringify({ title, body: text, ...extra }));
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { authorization: `vapid t=${await vapid(env, sub.endpoint)}, k=${env.VAPID_PUBLIC}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' },
    body: kropp,
  });
  if (r.status === 404 || r.status === 410) await env.CAP.delete(`tok:${token}`);
  return r.status >= 200 && r.status < 300 ? { status: 200 } : { status: r.status, reason: (await r.text().catch(() => '')).slice(0, 120) };
}
// en telefon ur allaTelefoner (eller bara en pushkod): iPhone via APNs, webbläsare via Web Push
async function skickaTill(env, t, text, title, extra = {}) {
  if (!t.webb) return skicka(env, t.token, text, title, extra);
  const sub = await env.CAP.get(`tok:${t.token}`, 'json').catch(() => null);
  return sub?.endpoint ? skickaWebb(env, t.token, sub, text, title, extra) : { status: 0, reason: 'prenumerationen saknas' };
}

async function allaTelefoner(env) {
  const ut = []; let cursor;
  do {
    const sida = await env.CAP.list({ prefix: 'tok:', cursor });
    for (const k of sida.keys) ut.push({ token: k.name.slice(4), ...(k.metadata || {}) });
    cursor = sida.list_complete ? null : sida.cursor;
  } while (cursor);
  return ut;
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/') {
      const alla = await allaTelefoner(env);
      return svar({ ok: true, app: 'CAP', telefoner: alla.length, inloggade: alla.filter(t => t.kid).length, haris: alla.filter(t => t.admin).length, webb: alla.filter(t => t.webb).length });
    }
    if (req.method !== 'POST') return svar({ ok: false, fel: 'bara POST' }, 405);
    let d = {};
    try { d = await req.json(); } catch { return svar({ ok: false, fel: 'trasig JSON' }, 400); }

    if (url.pathname === '/registrera') {
      const token = String(d.token || '').toLowerCase();
      if (!TOKEN_RE.test(token)) return svar({ ok: false, fel: 'ogiltig pushkod' }, 400);
      // webbläsare: token är sha256 av endpoint, och prenumerationen sparas som värde
      const webb = d.webb ? await webbPrenumeration(d.webb) : null;
      if (d.webb && (!webb || webb.token !== token)) return svar({ ok: false, fel: 'ogiltig webbprenumeration' }, 400);
      const { value: gammalV, metadata: gammal } = await env.CAP.getWithMetadata(`tok:${token}`);
      const arWebb = !!webb || (!!gammal?.webb && !!gammalV && gammalV !== '1');
      const meta = { namn: ren(d.namn) || gammal?.namn || '', t: Date.now(), kid: gammal?.kid || null, admin: !!gammal?.admin, ...(arWebb ? { webb: true } : {}) };
      if (env.ADMIN_HEMLIG && String(d.hemlig || '') === env.ADMIN_HEMLIG) {
        if ('kid' in d) meta.kid = d.kid ? ren(d.kid, 24) : null;
        if ('admin' in d) meta.admin = !!d.admin;
      }
      // en webbläsare som kopplas om utan prenumerationen (t.ex. vid utloggning) behåller den sparade
      if (!webb && arWebb) { await env.CAP.put(`tok:${token}`, gammalV, { metadata: meta }); return svar({ ok: true }); }
      await env.CAP.put(`tok:${token}`, webb ? JSON.stringify({ endpoint: webb.endpoint, keys: webb.keys }) : '1', { metadata: meta });
      return svar({ ok: true });
    }
    if (url.pathname === '/avregistrera') {
      const token = String(d.token || '').toLowerCase();
      if (TOKEN_RE.test(token)) await env.CAP.delete(`tok:${token}`);
      return svar({ ok: true });
    }
    // Testknappen i appen: en notis till just den här telefonen (högst en var 20:e sekund)
    if (url.pathname === '/test') {
      const token = String(d.token || '').toLowerCase();
      if (!TOKEN_RE.test(token)) return svar({ ok: false, fel: 'ogiltig pushkod' }, 400);
      const { value: finns, metadata: meta } = await env.CAP.getWithMetadata(`tok:${token}`);
      if (!finns) return svar({ ok: false, fel: 'telefonen är inte registrerad' }, 404);
      if (await env.CAP.get(`test:${token}`)) return svar({ ok: false, fel: 'vänta en stund' }, 429);
      await env.CAP.put(`test:${token}`, '1', { expirationTtl: 60 });
      const res = await skickaTill(env, { token, webb: !!meta?.webb }, `Testnotis från CAP 👋 ${new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' })}`, 'CAP');
      return svar({ ok: res.status === 200, status: res.status, reason: res.reason || '' });
    }
    if (url.pathname === '/skicka') {
      if (!env.ADMIN_HEMLIG || String(d.hemlig || '') !== env.ADMIN_HEMLIG) return svar({ ok: false, fel: 'fel lösen' }, 403);
      const text = ren(d.text, 180), title = ren(d.title, 40) || 'CAP';
      if (!text) return svar({ ok: false, fel: 'tom text' }, 400);
      const hash = /^\/[\w/-]{1,60}$/.test(String(d.hash || '')) ? d.hash : '';
      const kids = Array.isArray(d.till) ? new Set(d.till.map(x => ren(x, 24))) : null;
      const till = (await allaTelefoner(env)).filter(t => kids ? kids.has(t.kid) : d.admin ? t.admin : d.foraldrar ? !(t.admin && !t.kid) : true);
      // antal = {klientId: olästa} från cap-api; varje telefon får sin familjs siffra på appikonen
      const antal = d.antal && typeof d.antal === 'object' ? d.antal : {};
      const badge = (t) => { const n = t.kid != null ? Number(antal[t.kid]) : NaN; return Number.isFinite(n) ? { badge: Math.max(0, Math.min(99, Math.floor(n))) } : {}; };
      const jobb = Promise.all(till.map((t) => skickaTill(env, t, text, title, { ...(hash ? { hash } : {}), ...badge(t) }).catch((e) => ({ status: 0, reason: String(e) }))));
      if (d.vanta) { const res = await jobb; return svar({ ok: true, skickade: till.length, svar: res }); }
      ctx.waitUntil(jobb);
      return svar({ ok: true, skickade: till.length });
    }
    // Siffran på appikonen när föräldern läst notiserna: tyst push till familjens iPhones (webbläsare sätter siffran själva)
    if (url.pathname === '/badge') {
      if (!env.ADMIN_HEMLIG || String(d.hemlig || '') !== env.ADMIN_HEMLIG) return svar({ ok: false, fel: 'fel lösen' }, 403);
      const kids = new Set((Array.isArray(d.till) ? d.till : []).map(x => ren(x, 24)).filter(Boolean));
      const antal = Math.max(0, Math.min(99, Math.floor(Number(d.antal) || 0)));
      const till = (await allaTelefoner(env)).filter(t => t.kid && kids.has(t.kid) && !t.webb);
      const jobb = Promise.all(till.map((t) => skicka(env, t.token, '', '', { badge: antal }).catch((e) => ({ status: 0, reason: String(e) }))));
      if (d.vanta) return svar({ ok: true, skickade: till.length, svar: await jobb });
      ctx.waitUntil(jobb);
      return svar({ ok: true, skickade: till.length });
    }
    return svar({ ok: false, fel: 'okänd adress' }, 404);
  },
};
